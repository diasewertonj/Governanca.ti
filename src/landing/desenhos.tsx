/**
 * Seção 73 · Ícones e desenhos da landing: hexágono do logo + traço fino, com dados inventados.
 * São textos de SVG fixos deste arquivo (nada vem de fora) e funções, para o /app não carregar nada disso.
 */
import React from 'react';

const ICONES = {
  escudo: '<path d="M12 3l7 3v5c0 4.6-3 8.4-7 10-4-1.6-7-5.4-7-10V6z"/><path d="m9 12 2 2 4-4.5"/>',
  pessoa: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.9-3.6 3.7-5.5 7-5.5s6.1 1.9 7 5.5"/>',
  pessoas: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 20c.7-3.2 2.9-5 5.5-5s4.8 1.8 5.5 5M16 5.4a3.2 3.2 0 0 1 0 5.9M17.8 15.4c1.6.7 2.5 2.2 2.9 4.6"/>',
  rede: '<circle cx="12" cy="5" r="2.4"/><circle cx="5" cy="19" r="2.4"/><circle cx="19" cy="19" r="2.4"/><path d="M10.8 7 6.4 16.8M13.2 7l4.4 9.8M7.4 19h9.2"/>',
  note: '<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2.5 19.5h19"/>',
  chave: '<circle cx="8" cy="15" r="4.5"/><path d="m11.2 11.8 8.3-8.3M17 6l3 3M14 9l2.5 2.5"/>',
  ticket: '<path d="M4 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2.5 2.5 0 0 0 0 5v1a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1a2.5 2.5 0 0 0 0-5z"/><path d="M13 6v2M13 11v2M13 16v2"/>',
  doc: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 13l1.8 1.8L15.5 11"/>',
  barras: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
  lista: '<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M10 8h4M9.5 13l1.7 1.7L14.5 11M9.5 18l1.7 1.7 3.3-3.7"/>',
  relogio: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  caixa: '<path d="M12 3 4 7v10l8 4 8-4V7z"/><path d="m4 7 8 4 8-4M12 11v10"/>',
  qr: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2h-2zM18 14h2M14 18v2M18 18h2v2h-2z"/>',
  fone: '<rect x="7" y="2.5" width="10" height="19" rx="2.2"/><path d="M11 18.5h2"/>',
  carrinho: '<path d="M3 4h2.4l2.2 11h10l2-8H6.4"/><circle cx="9" cy="19" r="1.5"/><circle cx="16.5" cy="19" r="1.5"/>',
  importar: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M4 20h16"/>',
  sino: '<path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15zM10 21h4"/>',
  cadeado: '<rect x="4" y="10" width="16" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  ok: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  okc: '<circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 4.5-5.5"/>',
  duvida: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.8-.9 1.7M12 17.2h.01"/>',
  predio: '<path d="M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3"/>',
};
export type NomeIcone = keyof typeof ICONES;

export const Ic: React.FC<{ n: NomeIcone; pequeno?: boolean }> = ({ n, pequeno }) => (
  <svg className={pequeno ? 'ic p' : 'ic'} viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONES[n] }} />
);

/** Ponto i (0 a 5) de um hexágono em pé */
const ponto = (i: number, x: number, y: number, r: number) => {
  const a = (Math.PI / 3) * i - Math.PI / 2;
  return { x: x + r * Math.cos(a), y: y + r * Math.sin(a) };
};
/** hexágono */
const hx = (x: number, y: number, r: number, classe = 'fc', estilo = '') => {
  const pontos = [0, 1, 2, 3, 4, 5].map((i) => ponto(i, x, y, r)).map((p) => p.x.toFixed(1) + ',' + p.y.toFixed(1));
  return '<polygon class="' + classe + '" style="' + estilo + '" points="' + pontos.join(' ') + '"/>';
};
/** ícone dentro do desenho */
const gi = (n: NomeIcone, x: number, y: number, tam: number, classe = 'ln', traco = 2.4) =>
  '<g class="' + classe + '" transform="translate(' + (x - tam / 2) + ' ' + (y - tam / 2) + ') scale(' + tam / 24 + ')" style="stroke-width:' + ((traco * 24) / tam).toFixed(2) + '">' + ICONES[n] + '</g>';
/** texto */
const tx = (x: number, y: number, tam: number, texto: string | number, classe = '', ancora = 'middle') =>
  '<text class="' + classe.replace(/^tx ?/, '') + '" x="' + x + '" y="' + y + '" font-size="' + tam + '" text-anchor="' + ancora + '">' + texto + '</text>';
/** selo de verificado */
const visto = (x: number, y: number, r = 24) =>
  '<circle class="fc tl" cx="' + x + '" cy="' + y + '" r="' + r + '" style="stroke-width:2.4"/><path class="tl" style="stroke-width:3.4" d="M' + (x - r * 0.4) + ' ' + y + 'l' + r * 0.28 + ' ' + r * 0.28 + ' ' + r * 0.52 + '-' + r * 0.58 + '"/>';
const fundo = () => hx(320, 240, 214, 'ld', 'stroke-dasharray:3 10');
const cena = (conteudo: string, viewBox = '62 80 516 312') => ({ conteudo, viewBox });

const LIGADOS: [NomeIcone, string][] = [['note', 'Equipamento'], ['chave', 'Licença'], ['doc', 'Contrato'], ['barras', 'Custo'], ['ticket', 'Chamado'], ['fone', 'Linha']];
const nos = () => LIGADOS.map(([n, r], i) => ({ n, r, ...ponto(i, 320, 240, 172) }));

const DESENHOS = {
  // abertura: a pessoa no centro, ligada a tudo o que está com ela
  painel: () => cena(hx(320, 240, 172, 'ld') +
      nos().map((p, i) => '<path class="lm fluxo" style="animation-delay:-' + i * .4 + 's" d="M320 240L' + p.x.toFixed(1) + ' ' + p.y.toFixed(1) + '"/>').join('')
    +
      nos().map((p) => hx(p.x, p.y, 54) +
      gi(p.n, p.x, p.y - 8, 34) +
      tx(p.x, p.y + 27, 12.5, p.r)).join('')
    +
      hx(320, 240, 74, 'fc tl', 'stroke-width:3') +
      gi('pessoa', 320, 230, 62, 'ln', 2.8) +
      tx(320, 280, 14, 'Ana Souza', 'tx forte'), '78 0 484 480'),
  // etiqueta de patrimônio com QR Code
  patrimonio: () => cena(fundo() + '<rect class="fc" x="150" y="130" width="270" height="176" rx="12"/><rect class="ld" x="166" y="146" width="238" height="144" rx="6"/><path class="ln" style="fill:rgba(21,51,111,.68)" d="M122 326h326l20 24H102Z"/><path class="ld dash" d="M404 180h44"/><rect class="fc tl" x="426" y="104" width="126" height="158" rx="12" style="stroke-width:2.4"/><circle class="tl" cx="489" cy="122" r="5"/>'
    + '<g class="fo" transform="translate(449 138)">' + ['11101111', '10100101', '11101101', '00011010', '11010011', '01101110', '11100101', '10101011'].map((l, y) => [...l].map((v, x) => v === '1' ? '<rect class="fq" x="' + x * 10 + '" y="' + y * 10 + '" width="8.6" height="8.6" rx="1.5"/>' : '').join('')).join('') + '</g>' +
      tx(489, 247, 17, 'PAT-1042', 'tx forte') +
      gi('note', 285, 206, 62, 'lm', 2.4) +
      tx(285, 266, 13, 'com Lucas Souza')),
  // assentos em uso e livres
  acessos: () => cena(fundo() + '<rect class="fc" x="122" y="96" width="396" height="288" rx="16"/><path class="ld" d="M122 146H518"/>' +
      gi('chave', 152, 121, 26, 'lm') +
      tx(176, 126, 15, 'Microsoft 365', 'tx forte', 'start') +
      tx(494, 126, 14, '11 de 15', 'tx', 'end')
    +
      Array.from({ length: 15 }, (_, i) => { const x = 174 + (i % 5) * 73, y = 192 + Math.floor(i / 5) * 64, u = i < 11; return hx(x, y, 28, u ? 'fc' : 'tl dash', u ? 'stroke:#63a0e6' : 'stroke-width:2.2') + (u ? gi('pessoa', x, y, 26, 'ln', 2) : ''); }).join('') +
      tx(494, 370, 14, '4 livres', 'tx verde', 'end')),
  // conversa com prazo
  chamados: () => cena(fundo() + '<path class="fc" d="M126 104h250a16 16 0 0 1 16 16v70a16 16 0 0 1-16 16H176l-34 28v-28h-16a16 16 0 0 1-16-16v-70a16 16 0 0 1 16-16Z"/>' +
      gi('pessoa', 146, 155, 38, 'ln') + '<path class="ln" style="opacity:.85" d="M184 142h168"/><path class="ld" d="M184 166h110"/><path class="fc" style="stroke:#63a0e6" d="M270 256h210a16 16 0 0 1 16 16v64a16 16 0 0 1-16 16h-12v28l-34-28H270a16 16 0 0 1-16-16v-64a16 16 0 0 1 16-16Z"/><path class="lm" d="M280 292h150M280 318h96"/><circle class="ld" cx="474" cy="150" r="56" style="stroke-width:10"/><circle class="tl" cx="474" cy="150" r="56" style="stroke-width:10;stroke-dasharray:246 352" transform="rotate(-90 474 150)"/>' +
      tx(474, 148, 24, '2h', 'tx forte') +
      tx(474, 168, 12.5, 'no prazo') +
      visto(180, 316, 30) +
      tx(180, 366, 13, 'resolvido')),
  // do RH à T.I.
  pessoas: () => cena(fundo() + '<path class="ld" d="M120 156H520"/><path class="tl" style="stroke-width:3" d="M120 156H386"/>' + ([['pessoa', 'RH pede', 120], ['note', 'Entrega', 253], ['doc', 'Termo', 386], ['cadeado', 'Acesso', 520]] as [NomeIcone, string, number][]).map(([n, r, x], i) => hx(x, 156, 46, i < 3 ? 'fc tl' : 'fc') +
      gi(n, x, 156, 34) +
      tx(x, 226, 14, r, i < 3 ? 'tx forte' : 'tx')).join('') + '<rect class="fc" x="150" y="256" width="340" height="126" rx="14"/>' + [0, 1].map((i) => '<path class="tl" style="stroke-width:3" d="M176 ' + (290 + i * 34) + 'l6 6 11-13"/><path class="ln" style="opacity:.8" d="M210 ' + (290 + i * 34) + 'h' + (170 - i * 40) + '"/>').join('') + '<circle class="ld" cx="184" cy="356" r="8"/><path class="ld" d="M210 356h140"/>' + '<path class="lm" style="stroke-width:3" d="M400 346c12-30 20-30 16-8s8 14 16 0 12-4 26-4"/>'),
  // máquinas e alerta que vira chamado
  rede: () => cena(fundo() + [['NOTE-COM-014', 'online', 1], ['NOTE-FIN-002', 'online', 1], ['SRV-ARQUIVOS', 'offline', 0]].map(([n, e, ok], i) => { const y = 100 + i * 98; return '<rect class="fc" x="102" y="' + y + '" width="286" height="80" rx="13" style="' + (ok ? '' : 'stroke:#fbbf24') + '"/>' +
      gi(i === 2 ? 'caixa' : 'note', 138, y + 40, 34) +
      tx(168, y + 34, 15, n, 'tx forte', 'start') + '<circle cx="173" cy="' + (y + 54) + '" r="5" fill="' + (ok ? '#2dd4bf' : '#fbbf24') + '"/>' +
      tx(185, y + 59, 13, e, 'tx', 'start') + '<path class="' + (ok ? 'tl' : 'ld') + '" d="M300 ' + (y + 42) + (ok ? 'h14l8-18 12 32 8-14h22' : 'h64') + '"/>'; }).join('') + '<path class="tl fluxo" style="stroke:#fbbf24" d="M388 336h50q36 0 36-36v-14"/>' +
      hx(474, 232, 56, 'fc', 'stroke:#fbbf24;stroke-width:2.4') +
      gi('ticket', 474, 224, 44) +
      tx(474, 260, 12, 'chamado') +
      tx(474, 158, 13, 'aberto sozinho')),
  // nota fiscal, gasto e projeção
  custos: () => cena(fundo() + '<path class="fc" d="M112 98h150v262l-18-14-19 14-19-14-19 14-19-14-19 14-19-14-18 14Z"/>' +
      tx(132, 130, 14, 'Nota fiscal', 'tx forte', 'start') + '<path class="ln" style="opacity:.8" d="M132 158h108M132 182h84"/><path class="ld" d="M132 206h96M132 230h70"/>' +
      tx(132, 302, 17, 'R$ 3.870', 'tx verde', 'start') + '<path class="ld dash" d="M262 230h34"/><path class="ld" d="M300 350h240"/>' +
      [[70, 1], [104, 1], [92, 1], [146, 1], [168, 0], [190, 0]].map(([h, r], i) => '<rect class="' + (r ? 'fm' : 'tl dash') + '" x="' + (308 + i * 39) + '" y="' + (350 - h) + '" width="26" height="' + h + '" rx="4" style="' + (r ? 'opacity:.85' : '') + '"/>').join('') +
      tx(375, 376, 13, 'gasto') +
      tx(496, 376, 13, 'projeção', 'tx verde') + '<path class="tl" style="stroke-width:3" d="M321 262l39-34 39 12 39-54 39-22 39-24"/>'),
  // calendário com aviso antes do vencimento
  aviso: () => cena(fundo() + '<rect class="fc" x="150" y="92" width="340" height="296" rx="18"/><path class="ld" d="M150 150H490"/><path class="ln" style="stroke-width:3" d="M222 76v32M418 76v32"/>' +
      tx(320, 128, 17, 'Contrato da internet', 'tx forte')
    +
      Array.from({ length: 28 }, (_, i) => { const x = 184 + (i % 7) * 45.4, y = 184 + Math.floor(i / 7) * 52; return i === 9 ? hx(x, y, 24, 'fc tl', 'stroke-width:3') +
      tx(x, y + 5, 15, 10, 'tx forte') : i === 26 ? hx(x, y, 24, 'fc', 'stroke:#fbbf24;stroke-width:2.6') +
      tx(x, y + 5, 15, 27, 'tx forte') : tx(x, y + 5, 14, i + 1); }).join('')
    + '<path class="tl fluxo" d="M302 246q90 32 114 74"/>' +
      hx(500, 118, 44, 'fc tl', 'stroke-width:2.6') +
      gi('sino', 500, 118, 40) +
      tx(274, 424, 13.5, 'aviso no dia 10', 'tx verde') +
      tx(424, 424, 13.5, 'vence dia 27'), '110 50 440 392'),
  // 14 dias
  teste: () => cena(Array.from({ length: 14 }, (_, i) => { const x = 104 + (i % 7) * 72, y = 128 + Math.floor(i / 7) * 82 ; return hx(x, y, 34, i < 13 ? 'fc' : 'fc tl', i < 13 ? '' : 'stroke-width:3') +
      tx(x, y + 6, 17, i + 1, i < 13 ? 'tx' : 'tx forte'); }).join('') + '<path class="ld" d="M104 280H536"/><path class="tl fluxo" d="M104 280H536"/>' +
      tx(104, 308, 14, 'cria a conta', 'tx', 'start') +
      tx(536, 308, 14, 'decide com calma', 'tx', 'end'), '50 76 540 250'),
};
export type NomeDesenho = keyof typeof DESENHOS;

/** Desenho num quadro azul-marinho. Sem `rotulo`, é só enfeite (o texto ao lado já diz tudo). */
export const Arte: React.FC<{ n: NomeDesenho; rotulo?: string; className?: string }> = ({ n, rotulo, className = '' }) => {
  const { conteudo, viewBox } = DESENHOS[n]();
  return (
    <div className={`arte ${className}`} {...(rotulo ? { role: 'img', 'aria-label': rotulo } : { 'aria-hidden': true })}>
      <svg viewBox={viewBox} aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: conteudo }} />
    </div>
  );
};

/** Logo do cabeçalho e do rodapé */
export const Marca: React.FC = () => (
  <span className="marca">
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <rect x="1.75" y="1.75" width="44.5" height="44.5" rx="10.25" fill="#0a1528" stroke="rgba(56,189,248,.35)" strokeWidth="1.5" />
      <g transform="translate(24 24) scale(.285) translate(-80 -75)" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M80 22l46 26.5v53L80 128l-46-26.5v-53z" stroke="#3b82f6" strokeWidth="8" />
        <path d="M80 75V36M80 75l33 19M80 75l-33 19" stroke="#3b82f6" strokeWidth="7" />
        <circle cx="80" cy="75" r="15" fill="#2dd4bf" />
        <circle cx="80" cy="36" r="10" fill="#38bdf8" />
        <circle cx="113" cy="94" r="10" fill="#38bdf8" />
        <circle cx="47" cy="94" r="10" fill="#38bdf8" />
      </g>
    </svg>
    <span>
      <b>Nexus</b>
      <small>Governança de T.I.</small>
    </span>
  </span>
);
