// Relatório final da admissão ou do desligamento (imprimir ou salvar em PDF).
// É um resumo para mostrar ou arquivar: dados da pessoa em grade compacta, o que
// foi entregue/recolhido agrupado, pendências, termo e assinaturas. Sem o passo a
// passo de quem mudou o quê e sem a conversa (isso fica no sistema).
import type { Asset, Employee, ProcessoItem, ResponsibilityTerm, SoftwareLicense, Ticket } from '../../types/index.ts';
import { formatDate, formatDateTime } from '../../utils/formatters.ts';
import { ACAO_DO_TIPO, destinoTrocado, detalheDoPasso } from '../../utils/processos.ts';
import { rotuloSituacao } from '../../utils/atendimento.ts';
import { situacaoTermo, termoCancelado } from '../../utils/termos.ts';

export interface DadosRelatorioProcesso {
  itens: ProcessoItem[];
  setores: { id: string; nome: string }[];
  assets?: Pick<Asset, 'id' | 'tag' | 'nome'>[];
  licenses?: Pick<SoftwareLicense, 'id' | 'nome'>[];
  termos?: ResponsibilityTerm[];
  empresa?: { nome?: string; logoUrl?: string };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const texto = (s?: string) => (s ? esc(s).replace(/\n/g, '<br>') : '');

/** Grupos do que foi feito, na ordem em que aparecem no documento */
const GRUPOS_ADMISSAO: { titulo: string; tipos: ProcessoItem['tipo'][] }[] = [
  { titulo: 'Equipamentos', tipos: ['equipamento'] },
  { titulo: 'Acessórios', tipos: ['acessorio'] },
  { titulo: 'Contas e acessos', tipos: ['cadastro', 'conta', 'grupo_email', 'acesso_nexus'] },
  { titulo: 'Licenças', tipos: ['licenca'] },
  { titulo: 'Linhas', tipos: ['entregar_linha'] },
  { titulo: 'Outras tarefas', tipos: ['tarefa', 'termo'] },
];
const GRUPOS_DESLIGAMENTO: { titulo: string; tipos: ProcessoItem['tipo'][] }[] = [
  { titulo: 'Equipamentos devolvidos', tipos: ['devolver_equipamento'] },
  { titulo: 'Contas e acessórios encerrados', tipos: ['encerrar_recurso'] },
  { titulo: 'Licenças liberadas', tipos: ['liberar_licenca'] },
  { titulo: 'Linhas', tipos: ['liberar_linha'] },
  { titulo: 'Arquivos e e-mail', tipos: ['dados_drive', 'email'] },
  { titulo: 'Outras tarefas', tipos: ['tarefa', 'termo', 'acesso_nexus'] },
];

export function htmlRelatorioProcesso(t: Ticket, employees: Employee[], dados: DadosRelatorioProcesso): string {
  const admissao = t.tipo === 'onboarding';
  const ob = t.onboarding;
  const off = t.offboarding;
  const nome = (id?: string) => employees.find((e) => e.id === id)?.nome || '';
  const setor = (id?: string) => dados.setores.find((s) => s.id === id)?.nome || '';
  const pessoa = employees.find((e) => e.id === (t.colaboradorId || off?.colaboradorId));
  // Itens "termo" de processos antigos ficam de fora: o termo aparece no cartão do topo
  const itens = dados.itens.filter((i) => i.tipo !== 'termo').sort((a, b) => a.ordem - b.ordem);
  const feitos = itens.filter((i) => i.status === 'feito');
  const pendentes = itens.filter((i) => i.status === 'pendente');
  const naoAplica = itens.filter((i) => i.status === 'nao_se_aplica');
  const concluidos = feitos.length + naoAplica.length;
  const pct = itens.length ? Math.round((concluidos / itens.length) * 100) : 0;
  const termo = (dados.termos || []).filter((x) => x.chamadoId === t.id).find((x) => !termoCancelado(x));
  const sitTermo = termo ? situacaoTermo(termo) : undefined;
  const encerrado = t.status === 'resolvido';

  // ---- Campos em grade compacta (rótulo pequeno em cima, valor embaixo) ----
  const campo = (rotulo: string, valor?: string, largo = false) =>
    valor ? `<div class="campo${largo ? ' largo' : ''}"><span>${esc(rotulo)}</span><strong>${valor}</strong></div>` : '';
  const chips = (lista?: string[]) => (lista && lista.length ? lista.map((x) => `<i class="chip">${esc(x)}</i>`).join(' ') : undefined);

  const dadosPessoa = [
    campo('Nome', esc(pessoa?.nome || ob?.nomeColaborador || '')),
    campo('Cargo', esc(pessoa?.cargo || ob?.cargo || '')),
    campo('Setor', esc(setor(pessoa?.setorId || ob?.setorId))),
    campo('E-mail', esc(pessoa?.email || ob?.emailColaborador || '')),
    campo('Gestor', ob?.gestorId ? esc(nome(ob.gestorId)) : undefined),
    admissao
      ? campo('Início', ob?.dataAdmissao ? esc(formatDate(ob.dataAdmissao)) : undefined)
      : campo('Último dia', off?.dataDesligamento ? esc(formatDate(off.dataDesligamento)) : undefined),
  ].join('');

  const pedido = admissao
    ? [
        campo('Equipamento', ob?.tipoComputador?.trim() ? esc(ob.tipoComputador) : undefined),
        campo('Kit', chips(ob?.perifericos)),
        campo('Acessos', chips(ob?.acessosSoftwares), true),
        campo('Grupos de e-mail', chips(ob?.gruposEmail), true),
        campo('Observações do RH', texto(ob?.observacoes), true),
      ].join('')
    : [
        campo('E-mail', off ? (off.redirecionarEmail ? `Redirecionar para ${esc(nome(off.redirecionarEmailParaId) || 'outra pessoa')}` : 'Encerrar') : undefined),
        campo('Arquivos', off ? (off.transferirDrive ? `Transferir para ${esc(nome(off.transferirDriveParaId) || 'outra pessoa')}` : 'Não transferir') : undefined),
        campo('Recolhimento', texto(off?.recolhimentoInstrucoes), true),
        campo('Observações do RH', texto(off?.observacoes), true),
      ].join('');

  // ---- O que foi feito, agrupado ----
  const linhaFeita = (i: ProcessoItem) => {
    const troca = destinoTrocado(i, off);
    // 22/12: T.I. escolheu outra pessoa que não a sugerida pelo RH: as duas aparecem
    const det = detalheDoPasso(i, { assets: dados.assets, licenses: dados.licenses, nomeDe: nome })
      .filter((d) => d !== i.titulo)
      .map((d) => (troca && d.startsWith('Destino:') ? `RH sugeriu ${nome(troca.sugeridoId) || 'outra pessoa'} · T.I. ${troca.verbo} ${nome(troca.realId) || 'outra pessoa'}` : d));
    // Equipamento: o detalhe já traz tag e nome; nos demais, o nome do passo vem primeiro
    const principal = (i.tipo === 'equipamento' || i.tipo === 'devolver_equipamento') && det.length ? det.shift()! : i.titulo;
    if (i.tipo === 'cadastro') return `<li><b>Cadastro no sistema</b></li>`;
    return `<li><b>${esc(principal)}</b>${det.length ? `<span>${det.map(esc).join(' · ')}</span>` : ''}</li>`;
  };
  const grupos = (admissao ? GRUPOS_ADMISSAO : GRUPOS_DESLIGAMENTO)
    .map((g) => ({ ...g, lista: feitos.filter((i) => g.tipos.includes(i.tipo)) }))
    .filter((g) => g.lista.length);
  const outrosFeitos = feitos.filter((i) => !(admissao ? GRUPOS_ADMISSAO : GRUPOS_DESLIGAMENTO).some((g) => g.tipos.includes(i.tipo)));
  if (outrosFeitos.length) grupos.push({ titulo: 'Outros', tipos: [], lista: outrosFeitos });

  const blocoFeito = grupos.length
    ? `<div class="grupos">${grupos
        .map((g) => `<div class="grupo"><h3>${esc(g.titulo)}</h3><ul>${g.lista.map(linhaFeita).join('')}</ul></div>`)
        .join('')}</div>`
    : '<p class="vazio">Nenhum passo concluído ainda.</p>';

  const blocoPendente = pendentes.length
    ? `<h2>Pendências <small>${pendentes.length}</small></h2><ul class="lista-simples">${pendentes
        .map((i) => `<li><b>${esc(i.titulo)}</b><span>${esc(ACAO_DO_TIPO[i.tipo] || '')}${i.lembreteEm ? ` · previsto para ${esc(formatDate(i.lembreteEm))}` : ''}</span></li>`)
        .join('')}</ul>`
    : '';
  const blocoNaoAplica = naoAplica.length
    ? `<h2>Não se aplica <small>${naoAplica.length}</small></h2><ul class="lista-simples">${naoAplica
        .map((i) => `<li><b>${esc(i.titulo)}</b><span>${esc(i.observacao || '')}</span></li>`)
        .join('')}</ul>`
    : '';

  // Termo num cartão só (sem seção própria): situação + documento e data da assinatura
  const nomeTermo = admissao ? 'Termo de entrega' : 'Recibo de devolução';
  const detalheTermo = termo
    ? [termo.codigo, termo.dataAssinatura ? `assinado em ${formatDate(termo.dataAssinatura)}` : ''].filter(Boolean).join(' · ')
    : '';

  const titulo = admissao ? 'Resumo da admissão' : 'Resumo do desligamento';
  const nomePessoa = pessoa?.nome || ob?.nomeColaborador || '';
  const empresa = dados.empresa?.nome?.trim();
  const logo = dados.empresa?.logoUrl;

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)} · ${esc(nomePessoa)} · ${esc(t.codigo)}</title>
<style>
  :root{--tinta:#0f172a;--suave:#64748b;--linha:#e2e8f0;--marca:#1e3a8a;--fundo:#f8fafc}
  *{box-sizing:border-box}
  body{font:12.5px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--tinta);margin:24px auto;max-width:800px;padding:0 20px}
  header{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding-bottom:12px;border-bottom:3px solid var(--marca)}
  .emp{display:flex;align-items:center;gap:10px;font-weight:600;color:var(--suave)} .emp img{max-height:36px;max-width:140px;object-fit:contain}
  .doc{text-align:right} .doc .cod{font-size:11px;color:var(--suave)}
  h1{font-size:20px;margin:14px 0 2px;letter-spacing:-.01em} .sub{color:var(--suave);margin:0}
  .resumo{display:grid;grid-template-columns:1.2fr .9fr 1.4fr;gap:10px;margin:14px 0 4px}
  .card{border:1px solid var(--linha);border-radius:8px;padding:8px 12px;background:var(--fundo)}
  .card span{display:block;font-size:10.5px;text-transform:uppercase;letter-spacing:.04em;color:var(--suave)}
  .card strong{display:block;font-size:14px;line-height:1.3} .card small{display:block;font-size:11px;color:var(--suave);margin-top:2px}
  .card strong.pendente{color:#b45309} .card strong.ok{color:#047857}
  .barra{height:6px;border-radius:3px;background:var(--linha);margin-top:6px;overflow:hidden} .barra i{display:block;height:100%;background:#059669}
  h2{font-size:13px;margin:18px 0 8px;color:var(--marca);text-transform:uppercase;letter-spacing:.05em;display:flex;align-items:center;gap:6px}
  h2::after{content:"";flex:1;border-bottom:1px solid var(--linha)} h2 small{font-size:11px;color:var(--suave);font-weight:600}
  .grade{display:grid;grid-template-columns:repeat(3,1fr);gap:8px 16px}
  .campo span{display:block;font-size:10.5px;text-transform:uppercase;letter-spacing:.04em;color:var(--suave)}
  .campo strong{font-weight:600} .campo.largo{grid-column:span 3}
  .chip{display:inline-block;font-style:normal;font-weight:500;font-size:11.5px;border:1px solid var(--linha);border-radius:10px;padding:0 7px;margin:1px 2px 1px 0;background:#fff}
  .grupos{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;align-items:start}
  .grupo{border:1px solid var(--linha);border-radius:8px;padding:8px 12px}
  .grupo h3{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--suave);margin:0 0 4px}
  ul{list-style:none;margin:0;padding:0} .grupo li,.lista-simples li{padding:3px 0;border-top:1px dashed var(--linha)} .grupo li:first-child{border-top:0}
  li b{font-weight:600} li span{display:block;color:var(--suave);font-size:11.5px}
  .lista-simples{columns:2;column-gap:20px} .lista-simples li{break-inside:avoid}
  .vazio{color:var(--suave);font-style:italic;margin:0}
  .selo{font-style:normal;font-size:11px;font-weight:600;padding:1px 8px;border-radius:9px;border:1px solid var(--linha)}
  .selo.ok{color:#047857;border-color:#6ee7b7;background:#ecfdf5} .selo.pendente{color:#b45309;border-color:#fcd34d;background:#fffbeb}
  .notas{border-left:3px solid var(--marca);background:var(--fundo);padding:8px 12px;border-radius:0 6px 6px 0}
  .assinaturas{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:36px;break-inside:avoid}
  .assinaturas div{border-top:1px solid var(--tinta);padding-top:4px;text-align:center;font-size:11.5px;color:var(--suave)}
  footer{margin-top:22px;padding-top:8px;border-top:1px solid var(--linha);font-size:10.5px;color:var(--suave);display:flex;justify-content:space-between}
  table.folha,table.folha>tbody>tr>td{border:0;padding:0;border-collapse:collapse;width:100%}
  .respiro{height:12mm}
  @page{size:A4;margin:0}
  @media screen{.respiro{display:none}}
  @media print{body{margin:0;max-width:none;padding:0 14mm;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    h2{break-after:avoid} .grupo,.card,.campo,.assinaturas,li{break-inside:avoid}}
</style></head><body>
<table class="folha"><thead><tr><td><div class="respiro"></div></td></tr></thead><tfoot><tr><td><div class="respiro"></div></td></tr></tfoot><tbody><tr><td>
<header>
  <div class="emp">${logo ? `<img src="${esc(logo)}" alt="">` : ''}${empresa ? `<span>${esc(empresa)}</span>` : ''}</div>
  <div class="doc"><div><b>${esc(titulo)}</b></div><div class="cod">${esc(t.codigo)} · emitido em ${esc(formatDateTime(new Date().toISOString()))}</div></div>
</header>

<h1>${esc(nomePessoa)}</h1>
<p class="sub">${esc([pessoa?.cargo || ob?.cargo, setor(pessoa?.setorId || ob?.setorId)].filter(Boolean).join(' · '))}</p>

<div class="resumo">
  <div class="card"><span>Checklist</span><strong>${concluidos} de ${itens.length} passos concluídos</strong><div class="barra"><i style="width:${pct}%"></i></div></div>
  <div class="card"><span>Situação</span><strong>${esc(rotuloSituacao(t))}</strong></div>
  <div class="card"><span>${nomeTermo}</span><strong class="${sitTermo?.tom || 'pendente'}">${esc(sitTermo?.rotulo || 'Não gerado')}</strong>${detalheTermo ? `<small>${esc(detalheTermo)}</small>` : ''}</div>
</div>

<h2>${admissao ? 'Pessoa admitida' : 'Pessoa desligada'}</h2>
<div class="grade">${dadosPessoa}${campo('Pedido por', `${esc(nome(t.solicitanteId) || t.solicitanteNome)} · ${esc(formatDate(t.dataCriacao))}`)}${campo(
    'Responsável T.I.',
    esc(t.tecnicoResponsavelNome || '')
  )}${campo(encerrado ? 'Concluído em' : 'Atualizado em', esc(formatDate(t.resolucao?.resolvidoEm || t.dataAtualizacao)))}</div>

${pedido ? `<h2>Pedido do RH</h2><div class="grade">${pedido}</div>` : ''}

<h2>${admissao ? 'Entregue e configurado' : 'Recolhido e encerrado'}</h2>
${blocoFeito}
${blocoPendente}
${blocoNaoAplica}
${t.anotacoesProcesso?.trim() ? `<h2>Anotações</h2><div class="notas">${texto(t.anotacoesProcesso)}</div>` : ''}

<div class="assinaturas"><div>Responsável T.I.${t.tecnicoResponsavelNome ? ` — ${esc(t.tecnicoResponsavelNome)}` : ''}</div><div>${admissao ? 'Colaborador(a)' : 'RH'}${admissao && nomePessoa ? ` — ${esc(nomePessoa)}` : ''}</div></div>
<footer><span>${esc(titulo)} · ${esc(t.codigo)}</span><span>Gerado pelo Nexus</span></footer>
</td></tr></tbody></table>
</body></html>`;
}
