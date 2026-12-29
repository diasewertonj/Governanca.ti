import { plural } from './formatters.ts';

// Impressão simples de lista (licenças, contratos, fornecedores, custos):
// abre janela com tabela A4 e chama a impressão (salvar em PDF).
const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

export function htmlTabelaImpressao(titulo: string, empresa: string, cabecalho: string[], linhas: (string | number)[][], agora = new Date(), registros = linhas.length): string {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>
body{font-family:system-ui,sans-serif;color:#0f172a;margin:24px}h1{font-size:20px;margin:0 0 4px}
.meta{color:#64748b;font-size:12px;margin-bottom:16px}table{border-collapse:collapse;width:100%;font-size:12px}
th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left}th{background:#f1f5f9}
@page{size:A4 landscape;margin:12mm}</style></head><body>
<h1>${esc(titulo)}</h1><div class="meta">${esc(empresa)} · gerado em ${esc(agora.toLocaleString('pt-BR'))} · ${plural(registros, 'registro')}</div>
<table><thead><tr>${cabecalho.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>
<tbody>${linhas.map((l) => `<tr>${l.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>
</body></html>`;
}

/** `registros`: quantos itens anunciar quando a tabela leva linha de total */
export function imprimirTabela(titulo: string, empresa: string, cabecalho: string[], linhas: (string | number)[][], registros = linhas.length): boolean {
  const janela = window.open('', '_blank');
  if (!janela) return false;
  janela.opener = null;
  janela.document.write(htmlTabelaImpressao(titulo, empresa, cabecalho, linhas, new Date(), registros));
  janela.document.close();
  janela.focus();
  window.setTimeout(() => {
    try {
      janela.print();
    } catch {
      /* janela fechada antes de imprimir */
    }
  }, 300);
  return true;
}
