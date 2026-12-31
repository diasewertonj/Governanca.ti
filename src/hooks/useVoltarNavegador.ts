/**
 * 31/12 · Botão Voltar do navegador (e o gesto de voltar do celular).
 * Antes, voltar saía do sistema e caía na tela de login. Agora:
 * - com uma janela aberta, fecha a janela de cima (pelo botão dela, que avisa se há algo não salvo);
 * - sem janela, volta para a tela anterior;
 * - na primeira tela, sai do sistema como em qualquer site.
 * A tela fica guardada no histórico da aba: recarregar a página mantém a pessoa onde estava.
 */
import { useEffect, useRef } from 'react';

interface EstadoTela {
  nexusTela: string;
  nexusIndice: number;
  /** Entrada só para o Voltar ter de onde sair quando há janela aberta na primeira tela */
  nexusGuarda?: boolean;
}

const lerEstado = (e: unknown): EstadoTela | null => {
  const s = e as Partial<EstadoTela> | null;
  return typeof s?.nexusTela === 'string' && typeof s.nexusIndice === 'number' ? (s as EstadoTela) : null;
};

/** Tela em que a aba estava antes de recarregar */
export const telaDoHistorico = (): string | null => lerEstado(window.history.state)?.nexusTela ?? null;

/** Fecha a janela de cima pelo botão dela; diz se havia alguma */
export function fecharJanelaDeCima(): boolean {
  const janelas = [...document.querySelectorAll<HTMLElement>('.modal-tela')].filter((j) => j.offsetParent !== null || j.getClientRects().length);
  const topo = janelas[janelas.length - 1];
  if (!topo) return false;
  // No caminho, volta um nível (botão Voltar); sem caminho, fecha a janela
  const fechar =
    topo.querySelector<HTMLButtonElement>('button[aria-label="Voltar"]') ||
    topo.querySelector<HTMLButtonElement>('button[aria-label^="Fechar"]:not([aria-label="Fechar tudo"]), button[aria-label^="fechar"]');
  fechar?.click();
  return true;
}

const temJanela = () => [...document.querySelectorAll<HTMLElement>('.modal-tela')].some((j) => j.getClientRects().length > 0);

export function useVoltarNavegador(op: {
  ativo: boolean;
  tela: string;
  /** Tela cheia aberta por cima da atual (processo): Voltar fecha ela primeiro */
  telaPorCima: boolean;
  fecharTelaPorCima: () => void;
  podeSair: () => Promise<boolean>;
  irPara: (tela: string) => void;
}) {
  const { ativo, tela } = op;
  const atual = useRef(op);
  useEffect(() => {
    atual.current = op;
  });
  const indice = useRef(0);

  // Cada troca de tela vira uma entrada no histórico (o endereço não muda)
  useEffect(() => {
    if (!ativo) return;
    const s = lerEstado(window.history.state);
    if (!s) {
      indice.current = 0;
      window.history.replaceState({ nexusTela: tela, nexusIndice: 0 }, '');
      return;
    }
    indice.current = s.nexusIndice;
    if (s.nexusTela === tela) return;
    indice.current = s.nexusIndice + 1;
    window.history.pushState({ nexusTela: tela, nexusIndice: indice.current }, '');
  }, [ativo, tela]);

  useEffect(() => {
    if (!ativo) return;
    let ignorar = false;

    // Primeira tela: no primeiro toque, cria a entrada que o Voltar vai consumir
    const guarda = () => {
      const s = lerEstado(window.history.state);
      if (!s || s.nexusIndice !== 0) return;
      window.history.replaceState({ ...s, nexusGuarda: true }, '');
      indice.current = 1;
      window.history.pushState({ nexusTela: s.nexusTela, nexusIndice: 1 }, '');
    };

    const aoMudar = (e: PopStateEvent) => {
      if (ignorar) {
        ignorar = false;
        return;
      }
      const s = lerEstado(e.state);
      if (!s) return;
      const delta = indice.current - s.nexusIndice;
      if (!delta) return;
      const ficar = () => {
        ignorar = true;
        window.history.go(delta);
      };
      // Pergunta na tela: responde primeiro
      if (document.querySelector('[role="alertdialog"]')) return ficar();
      const voltando = delta > 0;
      if (voltando && temJanela()) {
        ficar();
        fecharJanelaDeCima();
        return;
      }
      void atual.current.podeSair().then((ok) => {
        if (!ok) return ficar();
        if (voltando && atual.current.telaPorCima) {
          ficar();
          return atual.current.fecharTelaPorCima();
        }
        indice.current = s.nexusIndice;
        // Voltou à entrada de guarda da mesma tela: não havia nada a fechar, então sai
        if (voltando && s.nexusGuarda && s.nexusTela === atual.current.tela) return window.history.back();
        atual.current.irPara(s.nexusTela);
      });
    };

    window.addEventListener('pointerdown', guarda, true);
    window.addEventListener('keydown', guarda, true);
    window.addEventListener('popstate', aoMudar);
    return () => {
      window.removeEventListener('pointerdown', guarda, true);
      window.removeEventListener('keydown', guarda, true);
      window.removeEventListener('popstate', aoMudar);
    };
  }, [ativo]);
}
