/**
 * Menu "⋯" padrão (seção 8.6): quando uma linha teria mais de 3 ícones de ação,
 * as ações secundárias ficam aqui. Fecha ao escolher, ao clicar fora e com Esc.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';

export interface AcaoMenu {
  rotulo: string;
  icone?: React.ReactNode;
  onClick: () => void;
  perigo?: boolean;
  oculto?: boolean;
}

/** Posição fixa do menu junto do botão: abaixo, ou acima quando falta espaço embaixo (alinhado à direita) */
function posicaoDoMenu(botao: HTMLElement | null, quantas: number): React.CSSProperties {
  const r = botao?.getBoundingClientRect();
  if (!r) return {};
  const altura = quantas * 40 + 8;
  const abaixo = window.innerHeight - r.bottom;
  const right = Math.max(8, window.innerWidth - r.right);
  return abaixo < altura + 8 && r.top > abaixo ? { position: 'fixed', bottom: window.innerHeight - r.top + 4, right } : { position: 'fixed', top: r.bottom + 4, right };
}

export const MenuAcoes: React.FC<{ acoes: AcaoMenu[]; rotulo?: string }> = ({ acoes, rotulo = 'Mais ações' }) => {
  const [aberto, setAberto] = useState(false);
  // Achado 22/12 (Contrato › Gastos): o menu ficava cortado pela tabela/janela com rolagem.
  // Agora abre em posição fixa junto do botão (fora do corte) e para cima quando falta espaço embaixo.
  const [posicao, setPosicao] = useState<React.CSSProperties>({});
  const ref = useRef<HTMLDivElement>(null);
  const botaoRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const visiveis = acoes.filter((a) => !a.oculto);

  const quantas = visiveis.length;
  const abrir = () => {
    setPosicao(posicaoDoMenu(botaoRef.current, quantas));
    setAberto(true);
  };

  // Botão perto da borda esquerda (celular): alinhado à direita, o menu sairia da tela
  useLayoutEffect(() => {
    if (aberto && menuRef.current && menuRef.current.getBoundingClientRect().left < 8) setPosicao((p) => ({ ...p, right: undefined, left: 8 }));
  }, [aberto, posicao]);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setAberto(false);
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setAberto(false);
      }
    };
    // Posição fixa: ao rolar a tela ou mudar o tamanho, o menu acompanha o botão
    const acompanhar = () => setPosicao(posicaoDoMenu(botaoRef.current, quantas));
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', tecla, true);
    window.addEventListener('scroll', acompanhar, true);
    window.addEventListener('resize', acompanhar);
    return () => {
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', tecla, true);
      window.removeEventListener('scroll', acompanhar, true);
      window.removeEventListener('resize', acompanhar);
    };
  }, [aberto, quantas]);

  if (visiveis.length === 0) return null;
  return (
    <div ref={ref} className="relative inline-block">
      <button
        ref={botaoRef}
        type="button"
        className="btn-icone"
        title={rotulo}
        aria-label={rotulo}
        aria-haspopup="menu"
        aria-expanded={aberto}
        onClick={(e) => {
          e.stopPropagation();
          if (aberto) setAberto(false);
          else abrir();
        }}
      >
        <MoreHorizontal />
      </button>
      {aberto && (
        <div ref={menuRef} role="menu" style={posicao} className="z-[70] max-w-[calc(100vw-16px)] min-w-44 rounded-lg border border-slate-200 bg-white py-1 text-left shadow-lg">
          {visiveis.map((a) => (
            <button
              key={a.rotulo}
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.stopPropagation();
                setAberto(false);
                a.onClick();
              }}
              className={`flex w-full items-center gap-2 px-3 py-2 whitespace-nowrap ${
                a.perigo ? 'text-red-700 hover:bg-red-50' : 'text-slate-700 hover:bg-slate-50'
              } [&_svg]:h-3.5 [&_svg]:w-3.5`}
            >
              {a.icone}
              {a.rotulo}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
