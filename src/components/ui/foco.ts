/**
 * Foco das janelas (achado 9 do teste E2E): ao abrir, o foco entra no primeiro campo
 * (ou na própria janela, se não houver campo); o Tab fica preso dentro dela; ao fechar,
 * o foco volta ao botão que a abriu. Usado por Janela, pela ficha do chamado e pelos
 * diálogos de confirmação — assim vale para todas as janelas do sistema.
 */
import { useEffect, useRef, useState } from 'react';
import type React from 'react';

const FOCAVEL =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const CAMPO = 'input:not([disabled]):not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]), select:not([disabled]), textarea:not([disabled])';

const visivel = (el: HTMLElement) => el.offsetParent !== null || el.getClientRects().length > 0;

export function elementosFocaveis(raiz: HTMLElement): HTMLElement[] {
  return [...raiz.querySelectorAll<HTMLElement>(FOCAVEL)].filter((el) => visivel(el) && !el.closest('[inert]'));
}

/** Busca já preenchida (ex.: quem pediu o chamado): focar abriria a lista por cima do resto */
const buscaPreenchida = (el: HTMLElement) => el.getAttribute('role') === 'combobox' && !!(el as HTMLInputElement).value;

/** Primeiro campo para digitar; sem campo, a própria janela recebe o foco */
function focarPrimeiro(raiz: HTMLElement) {
  const corpo = raiz.querySelector<HTMLElement>('.janela-corpo') || raiz;
  const campo = [...corpo.querySelectorAll<HTMLElement>(CAMPO)].find((el) => visivel(el) && !buscaPreenchida(el));
  (campo || raiz).focus({ preventScroll: true });
}

/**
 * @param ativo só a janela de cima (no caminho) cuida do foco; as de baixo ficam escondidas
 * @returns props para o elemento role="dialog" (precisa de `ref`)
 */
export function useFocoJanela(ativo: boolean, opcoes: { focarAoAbrir?: boolean } = {}) {
  const ref = useRef<HTMLDivElement>(null);
  const [abridor] = useState<HTMLElement | null>(() => (typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null));
  const ultimo = useRef<HTMLElement | null>(null);
  const jaFocou = useRef(false);
  const focarAoAbrir = opcoes.focarAoAbrir !== false;

  useEffect(() => {
    const raiz = ref.current;
    if (!ativo || !raiz) return;
    if (!jaFocou.current) {
      jaFocou.current = true;
      if (focarAoAbrir && !raiz.contains(document.activeElement)) focarPrimeiro(raiz);
    } else if (ultimo.current?.isConnected && visivel(ultimo.current)) {
      // Voltou a ser a janela de cima (a de cima fechou): devolve o foco ao que estava
      ultimo.current.focus({ preventScroll: true });
    }
  }, [ativo, focarAoAbrir]);

  // Ao fechar, o foco volta ao botão que abriu a janela
  useEffect(
    () => () => {
      if (abridor && abridor.isConnected && abridor !== document.body && visivel(abridor)) abridor.focus({ preventScroll: true });
    },
    [abridor]
  );

  return {
    ref,
    tabIndex: -1,
    onFocusCapture: (e: React.FocusEvent) => {
      if (e.target !== ref.current) ultimo.current = e.target as HTMLElement;
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key !== 'Tab' || !ref.current) return;
      const lista = elementosFocaveis(ref.current);
      if (lista.length === 0) {
        e.preventDefault();
        ref.current.focus();
        return;
      }
      const primeiro = lista[0];
      const final = lista[lista.length - 1];
      const atual = document.activeElement;
      if (e.shiftKey && (atual === primeiro || atual === ref.current)) {
        e.preventDefault();
        final.focus();
      } else if (!e.shiftKey && atual === final) {
        e.preventDefault();
        primeiro.focus();
      }
    },
  };
}
