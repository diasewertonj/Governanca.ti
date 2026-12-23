/**
 * Janela padrão (seção 8): fundo, largura (p/m/g/ficha), cabeçalho com ícone,
 * título, subtítulo, ações e fechar; corpo com rolagem; rodapé opcional
 * (excluir à esquerda; Cancelar/Salvar à direita).
 *
 * Navegação por caminho (seção 8.8): janelas m, g e ficha abertas umas a partir
 * das outras viram níveis de uma janela só — aparece a de cima, com "← Voltar"
 * (fecha só ela; o Esc faz o mesmo), o caminho clicável e o X que fecha tudo.
 * Janelas p (cadastro rápido, motivo) ficam por cima, fora do caminho.
 */
import React from 'react';
import { X } from 'lucide-react';
import { IconeDado, iconeDoDado } from './iconesDado.ts';
import { BotaoVoltar, Caminho, useNivelNavegacao } from './navegacao.tsx';
import { useFocoJanela } from './foco.ts';

/** Os 4 tamanhos padrão do sistema (17/12): p = cadastro rápido/motivo (lg),
 *  m = formulário médio (4xl), g = formulário grande em etapas (6xl),
 *  ficha = ficha 360 (7xl). Não criar largura avulsa por tela. */
export type TamanhoJanela = 'p' | 'm' | 'g' | 'ficha';

export const Janela: React.FC<{
  titulo: React.ReactNode;
  subtitulo?: React.ReactNode;
  icone?: React.ReactNode;
  tamanho?: TamanhoJanela;
  acoes?: React.ReactNode;
  rodape?: React.ReactNode;
  /** Fecha esta janela (no caminho: volta ao nível anterior) */
  onFechar: () => void;
  children: React.ReactNode;
  /** Abas ou faixa logo abaixo do cabeçalho (fixas, não rolam) */
  faixa?: React.ReactNode;
  idTitulo?: string;
  /** Nome no caminho quando o título não é texto simples */
  rotuloCaminho?: string;
  /** false = fica por cima, fora do caminho (padrão: só as pequenas) */
  noCaminho?: boolean;
  /** Seção 19: fichas de pessoa mostram as iniciais num avatar no lugar do ícone */
  avatar?: string;
  /** Ação da janela inteira (Imprimir, Relatório): sempre no topo, à direita, ao lado do fechar */
  acaoTopo?: React.ReactNode;
  /** Lote 3 (4c): altura mínima só onde ela evita pulo entre abas. Padrão: ficha
   *  (360 completa) e janela com faixa de abas têm; janela g de conteúdo único
   *  acompanha o conteúdo, sem faixa vazia embaixo. Force com true/false se a
   *  janela tiver abas internas (fora da faixa) ou conteúdo sempre curto. */
  alturaMinima?: boolean;
}> = ({ titulo, subtitulo, icone, tamanho = 'm', acoes, rodape, onFechar, children, faixa, idTitulo = 'janela-titulo', rotuloCaminho, noCaminho, avatar, acaoTopo, alturaMinima }) => {
  const comAlturaMinima = alturaMinima ?? (tamanho === 'ficha' || !!faixa);
  const iniciais = avatar
    ? avatar
        .split(/\s+/)
        .filter(Boolean)
        .filter((_, i, a) => i === 0 || i === a.length - 1)
        .map((p) => p[0])
        .join('')
        .toUpperCase()
    : '';
  const rotulo = rotuloCaminho || (typeof titulo === 'string' ? titulo : 'Janela');
  const nav = useNivelNavegacao(rotulo, onFechar, noCaminho ?? tamanho !== 'p');
  const temAnterior = nav.noCaminho && nav.indice > 0;
  // Foco entra na janela, Tab não sai dela e, ao fechar, volta ao botão que a abriu
  const foco = useFocoJanela(nav.topo);

  return (
    <div className={`janela-fundo modal-tela ${nav.topo ? '' : 'hidden'}`}>
      <div role="dialog" aria-modal="true" aria-labelledby={idTitulo} className={`janela janela-${tamanho} ${comAlturaMinima ? 'janela-altura-minima' : ''} outline-none`} {...foco}>
        <div className="janela-cabecalho">
          {/* Linha de cima: ícone, título e subtítulo ocupam tudo; o fechar fica ao lado */}
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {temAnterior && <BotaoVoltar onClick={onFechar} anterior={nav.niveis[nav.indice - 1]?.rotulo} />}
            {avatar ? (
              <span className="avatar avatar-lg" aria-hidden="true">
                {iniciais}
              </span>
            ) : (
              icone && <div className="janela-icone">{icone}</div>
            )}
            <div className="min-w-0">
              {temAnterior && <Caminho niveis={nav.niveis} indice={nav.indice} voltarAte={nav.voltarAte} />}
              <h2 id={idTitulo} className="janela-titulo line-clamp-2 break-words">
                {titulo}
              </h2>
              {/* 23/12: subtítulo igual ao nível anterior do caminho (ex.: "Dar baixa" da ficha) não se
                  repete: some quando o caminho aparece e, no celular (sem caminho), vai inteiro */}
              {subtitulo &&
                (temAnterior && subtitulo === nav.niveis[nav.indice - 1]?.rotulo ? (
                  <p className="texto-aux break-words sm:hidden">{subtitulo}</p>
                ) : (
                  <p className="texto-aux line-clamp-2 break-words">{subtitulo}</p>
                ))}
            </div>
          </div>
          {/* Decisão do dono: fechar sempre no canto de cima; as ações sempre numa linha própria,
              abaixo do título e alinhadas à esquerda (igual em qualquer largura) */}
          {acaoTopo && <div className="no-print flex items-center gap-2 self-start">{acaoTopo}</div>}
          {temAnterior ? (
            <button type="button" aria-label="Fechar tudo" title="Fechar tudo" onClick={() => void nav.fecharTudo?.()} className="btn-icone self-start">
              <X className="ico-lg" />
            </button>
          ) : (
            <button type="button" aria-label="Fechar" onClick={onFechar} className="btn-icone self-start">
              <X className="ico-lg" />
            </button>
          )}
          {acoes && <div className="flex w-full flex-wrap items-center gap-2">{acoes}</div>}
        </div>
        {/* Seção 19: abas da ficha sublinhadas, coladas ao cabeçalho (sem faixa cinza à parte) */}
        {faixa && <div className="janela-faixa">{faixa}</div>}
        <div className="janela-corpo">{children}</div>
        {rodape && <div className="janela-rodape">{rodape}</div>}
      </div>
    </div>
  );
};

/**
 * Seção 19: resumo compacto — rótulo e valor na mesma linha, em colunas; o que
 * está vazio não aparece (nada de "—" ocupando espaço). Use dentro de `<dl className="resumo">`.
 */
export const DadoLinha: React.FC<{ rotulo: string; children?: React.ReactNode; largo?: boolean; naoMostrar?: boolean }> = ({ rotulo, children, largo, naoMostrar }) => {
  if (naoMostrar || children === null || children === undefined || children === '' || children === '—' || children === false) return null;
  return (
    <div className={`flex min-w-0 items-baseline gap-2 ${largo ? 'sm:col-span-full' : ''}`}>
      <dt className="texto-aux inline-flex w-40 shrink-0 items-baseline gap-1.5 leading-tight">
        <IconeDado rotulo={rotulo} className="h-3.5 w-3.5 shrink-0 translate-y-0.5 text-slate-400" reservar />
        <span>{rotulo}</span>
      </dt>
      <dd className="min-w-0 break-words text-slate-900">{children}</dd>
    </div>
  );
};

/**
 * Rótulo em cima, valor embaixo (resumos das fichas). Seção 19: campo vazio
 * ("—", vazio ou nulo) não aparece; `mostrarVazio` mantém o "—" quando a falta
 * do dado é a informação.
 */
export const Dado: React.FC<{ rotulo: string; children?: React.ReactNode; className?: string; mostrarVazio?: boolean }> = ({
  rotulo,
  children,
  className = '',
  mostrarVazio = false,
}) => {
  const vazio = children === null || children === undefined || children === '' || children === '—' || children === false;
  if (vazio && !mostrarVazio) return null;
  return (
    <div className={`flex min-w-0 items-start gap-2.5 ${className}`}>
      {/* 22/12 (reteste): sem ícone para o rótulo, nada de quadrado cinza vazio */}
      {iconeDoDado(rotulo) && (
        <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500" aria-hidden="true">
          <IconeDado rotulo={rotulo} className="h-3.5 w-3.5" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <dt className="texto-aux">{rotulo}</dt>
        <dd className="font-semibold break-words text-slate-900">{vazio ? '—' : children}</dd>
      </div>
    </div>
  );
};
