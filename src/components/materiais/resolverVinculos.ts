// Rótulo atual do alvo de um vínculo, a partir das listas já carregadas.
// null = alvo não encontrado (apagado ou fora do que este papel enxerga):
// quem mostra troca a pílula por texto simples, sem fingir que abre a ficha.
import { useApp } from '../../context/AppContext.tsx';
import type { ResolverVinculo } from '../../utils/materiaisConteudo.ts';

export function useResolverVinculos(): ResolverVinculo {
  const { assets, employees, licenses } = useApp();
  return (tipo, alvoId) => {
    if (tipo === 'equipamento') {
      const a = assets.find((x) => x.id === alvoId);
      return a ? `${a.tag} · ${a.nome}` : null;
    }
    if (tipo === 'colaborador') return employees.find((x) => x.id === alvoId)?.nome ?? null;
    return licenses.find((x) => x.id === alvoId)?.nome ?? null;
  };
}

/** Botão "Copiar" nos blocos de código já renderizados (editor e leitura) */
export function ligarBotoesCopiar(raiz: HTMLElement | null) {
  raiz?.querySelectorAll('pre').forEach((pre) => {
    if (pre.querySelector('.material-copiar')) return;
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'material-copiar';
    botao.textContent = 'Copiar';
    botao.contentEditable = 'false';
    botao.addEventListener('click', () => {
      const codigo = pre.querySelector('code')?.textContent ?? pre.textContent ?? '';
      void navigator.clipboard?.writeText(codigo).then(() => {
        botao.textContent = 'Copiado';
        window.setTimeout(() => (botao.textContent = 'Copiar'), 2000);
      });
    });
    pre.appendChild(botao);
  });
}
