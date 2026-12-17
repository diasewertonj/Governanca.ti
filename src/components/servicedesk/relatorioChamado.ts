// Fase 10: relatório do chamado para imprimir ou salvar em PDF (janela do navegador).
// Admissão e desligamento saem como resumo final do processo (relatorioProcesso.ts);
// os demais chamados, com dados, resolução e atendimento. A folha não leva o
// cabeçalho/rodapé do navegador (data, "about:blank", página).
import type { Asset, Employee, Ticket } from '../../types/index.ts';
import { formatDateTime, rotuloPrioridade } from '../../utils/formatters.ts';
import { ROTULO_TIPO_CHAMADO, mensagensDaConversa, ROTULO_PAPEL } from '../../utils/conversa.ts';
import {
  formatarTempo,
  rotuloSituacao,
  ROTULO_CAUSA,
  ROTULO_MOTIVO_CANCELAMENTO,
  ROTULO_TIPO_SOLUCAO,
} from '../../utils/atendimento.ts';
import { ROTULO_ESTADO_SLA, type SituacaoSla } from '../../utils/sla.ts';
import { htmlRelatorioProcesso, type DadosRelatorioProcesso } from '../processos/relatorioProcesso.ts';

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const texto = (s?: string) => (s ? esc(s).replace(/\n/g, '<br>') : '');

/** Dados extras para o relatório de admissão/desligamento */
export type DadosProcessoRelatorio = DadosRelatorioProcesso & { equipamento?: Asset };

/** Monta o HTML do relatório (notas internas só entram para a T.I.) */
export function htmlRelatorio(
  t: Ticket,
  employees: Employee[],
  incluirNotas: boolean,
  sla?: SituacaoSla | null,
  processo?: DadosProcessoRelatorio
): string {
  if ((t.tipo === 'onboarding' || t.tipo === 'offboarding') && processo) return htmlRelatorioProcesso(t, employees, processo);

  const nome = (id?: string) => employees.find((e) => e.id === id)?.nome || '';
  const r = t.resolucao;
  const c = t.cancelamento;
  const mensagens = mensagensDaConversa(t, incluirNotas);

  const linha = (rotulo: string, valor?: string) =>
    valor ? `<tr><th>${esc(rotulo)}</th><td>${valor}</td></tr>` : '';

  // A folha não leva o cabeçalho/rodapé do navegador (@page sem margem); a margem
  // vem de dentro: espaços repetidos em cada página (thead/tfoot) e nas laterais.
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(t.codigo)} · ${esc(t.titulo)}</title>
<style>
  body{font:13px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:#0f172a;margin:32px auto;max-width:780px;padding:0 16px}
  h1{font-size:20px;margin:4px 0 2px} h2{font-size:14px;margin:22px 0 6px;border-bottom:1px solid #cbd5e1;padding-bottom:4px}
  .meta{color:#475569;font-size:12px} table{border-collapse:collapse;width:100%} th{text-align:left;color:#475569;font-weight:600;width:170px;vertical-align:top;padding:3px 8px 3px 0} td{padding:3px 0;vertical-align:top}
  .caixa{border:1px solid #cbd5e1;border-radius:6px;padding:10px 12px} .ok{border-color:#6ee7b7;background:#ecfdf5}
  .msg{margin:8px 0;padding:8px 10px;border-left:3px solid #cbd5e1} .nota{border-color:#f59e0b;background:#fffbeb}
  table.folha,table.folha>tbody>tr>td{border:0;padding:0}
  .respiro{height:14mm}
  @page{size:A4;margin:0}
  @media screen{.respiro{display:none}}
  @media print{body{margin:0;max-width:none;padding:0 16mm;-webkit-print-color-adjust:exact;print-color-adjust:exact} h2{break-after:avoid} .caixa,.msg,tr{break-inside:avoid}}
</style></head><body>
<table class="folha"><thead><tr><td><div class="respiro"></div></td></tr></thead><tfoot><tr><td><div class="respiro"></div></td></tr></tfoot><tbody><tr><td>
<div class="meta">${esc(t.codigo)} · ${esc(ROTULO_TIPO_CHAMADO[t.tipo])} · ${esc(t.categoria)}</div>
<h1>${esc(t.titulo)}</h1>
<div class="meta">Emitido em ${esc(formatDateTime(new Date().toISOString()))}</div>

<h2>Dados do chamado</h2>
<table>
${linha('Situação', esc(rotuloSituacao(t)))}
${linha('Prioridade', esc(rotuloPrioridade(t.prioridade)))}
${linha('Aberto por', `${esc(t.solicitanteNome)} (${esc(t.solicitanteSetorNome)}) em ${esc(formatDateTime(t.dataCriacao))}`)}
${linha('Técnico', esc(t.tecnicoResponsavelNome || 'não atribuído'))}
${linha('Equipamento', processo?.equipamento ? esc(`${processo.equipamento.tag} · ${processo.equipamento.nome}`) : undefined)}
${linha('Software', t.softwareNome ? esc(t.softwareNome) : undefined)}
${linha('Reaberturas', t.reaberturas ? String(t.reaberturas) : undefined)}
${linha('Prazo de solução', sla ? `${esc(ROTULO_ESTADO_SLA[sla.solucao.estado])} (até ${esc(formatDateTime(sla.solucao.vence.toISOString()))})` : undefined)}
${linha('1ª resposta', sla ? (sla.resposta.respondidaEm ? `${sla.resposta.atrasada ? 'fora do prazo' : 'no prazo'}, ${esc(formatDateTime(sla.resposta.respondidaEm.toISOString()))}` : 'sem resposta registrada') : undefined)}
</table>

<h2>Problema relatado</h2>
<div class="caixa">${texto(t.descricao)}</div>

${
  r
    ? `<h2>Resolução</h2><div class="caixa ok"><table>
${linha('Causa', esc(ROTULO_CAUSA[r.causa]))}
${linha('Tipo de solução', esc(ROTULO_TIPO_SOLUCAO[r.tipo]))}
${linha('Solução aplicada', texto(r.solucao))}
${linha('Próximo passo', texto(r.proximoPasso))}
${linha('Tempo gasto', r.tempoMin !== undefined ? esc(formatarTempo(r.tempoMin)) : undefined)}
${linha('Registrada por', r.resolvidoPor ? `${esc(nome(r.resolvidoPor))}${r.resolvidoEm ? ` em ${esc(formatDateTime(r.resolvidoEm))}` : ''}` : undefined)}
${linha('Avaliação de quem abriu', t.avaliacao ? `${t.avaliacao.nota} de 5${t.avaliacao.comentario ? ` — ${esc(t.avaliacao.comentario)}` : ''}` : undefined)}
</table></div>`
    : ''
}
${
  c
    ? `<h2>Cancelamento</h2><div class="caixa"><table>
${linha('Motivo', esc(ROTULO_MOTIVO_CANCELAMENTO[c.motivo]))}
${linha('Detalhe', texto(c.detalhe))}
${linha('Cancelado por', c.canceladoPor ? esc(nome(c.canceladoPor)) : undefined)}
</table></div>`
    : ''
}

<h2>Atendimento</h2>
${
  mensagens.length
    ? mensagens
        .map(
          (m) => `<div class="msg${m.ehNotaInterna ? ' nota' : ''}"><strong>${esc(m.autorNome)}</strong>
 · ${esc(ROTULO_PAPEL[m.autorRole] || '')} · ${esc(formatDateTime(m.data))}${m.ehNotaInterna ? ' · <em>nota interna</em>' : ''}<br>${texto(m.texto)}</div>`
        )
        .join('')
    : '<p class="meta">Sem mensagens.</p>'
}
</td></tr></tbody></table>
</body></html>`;
}

export function imprimirRelatorio(
  t: Ticket,
  employees: Employee[],
  incluirNotas: boolean,
  sla?: SituacaoSla | null,
  processo?: DadosProcessoRelatorio
) {
  const janela = window.open('', '_blank');
  if (!janela) return;
  janela.opener = null;
  janela.document.write(htmlRelatorio(t, employees, incluirNotas, sla, processo));
  janela.document.close();
  // A política de segurança do site não permite script dentro do relatório: imprime daqui,
  // depois que a página monta (imprimir na hora às vezes sai em branco ou sem formatação)
  janela.focus();
  window.setTimeout(() => {
    try {
      janela.print();
    } catch {
      /* janela fechada antes de imprimir */
    }
  }, 300);
}
