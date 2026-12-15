/**
 * Monitoramento ampliado: exportar a ficha de uma máquina (PDF imprimível, Excel com uma planilha por aba, CSV)
 * e a lista de máquinas do Monitoramento (Excel e CSV respeitando os filtros; PDF em formato de relatório).
 * Só monta tabelas e HTML (testado em exportarMonitor.test.ts); o download usa os mesmos auxiliares do inventário.
 */
import {
  ROTULO_BITLOCKER,
  ROTULO_TIPO_CONTA,
  ROTULO_TIPO_EQUIPAMENTO,
  ROTULO_VINCULO,
  atualizacaoAtrasada,
  bateriaFraca,
  nomeDaConta,
  semBitlocker,
  tamanhoGb,
  tempoLigado,
  type DispositivoMonitor,
  type FichaMaquina,
  type RegrasMonitor,
} from "./monitoramento.ts";

type Celula = string | number | undefined;
export interface Tabela {
  nome: string;
  cabecalho: string[];
  linhas: Celula[][];
}

/** Dados da ficha do equipamento e da empresa (vêm da tela) */
export interface InfoMaquina {
  empresa?: string;
  tag?: string;
  nomeAtivo?: string;
  pessoa?: string;
  setor?: string;
  local?: string;
}

const dia = (iso?: string) =>
  iso
    ? new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(
        "pt-BR",
      )
    : "";
const diaHora = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";
const sim = (v?: boolean) => (v === true ? "Sim" : v === false ? "Não" : "");

/** Nome de arquivo seguro: "ficha-nb-0142-2026-12-15" */
export function nomeArquivo(
  base: string,
  nome?: string,
  agora: Date = new Date(),
): string {
  const limpo = (nome || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  const d = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}-${String(agora.getDate()).padStart(2, "0")}`;
  return [base, limpo, d].filter(Boolean).join("-");
}

// --- Lista de máquinas -------------------------------------------------------------------------------
const situacao = (d: DispositivoMonitor) =>
  d.online ? "Online" : d.online === false ? "Offline" : "Sem leitura";

export function tabelaLista(
  maquinas: DispositivoMonitor[],
  info: (d: DispositivoMonitor) => InfoMaquina,
  regras: Pick<RegrasMonitor, "windowsDias" | "bateriaMinPct">,
  comEmpresa = false,
  agora: number = Date.now(),
): Tabela {
  const cabecalho = [
    "Máquina",
    ...(comEmpresa ? ["Empresa"] : []),
    "Patrimônio",
    "Pessoa",
    "Setor",
    "Local",
    "Tipo",
    "Sistema",
    "Situação",
    "Último contato",
    "Usuário logado",
    "Vínculo do usuário",
    "BitLocker",
    "Atualizações pendentes",
    "Última atualização do Windows",
    "Atualização atrasada",
    "Bateria (saúde %)",
    "Bateria fraca",
    "Memória (%)",
    "Disco (%)",
  ];
  const linhas = maquinas.map((d): Celula[] => {
    const i = info(d);
    return [
      d.nome,
      ...(comEmpresa ? [i.empresa || ""] : []),
      i.tag || "",
      i.pessoa || "",
      i.setor || "",
      i.local || "",
      d.tipoEquipamento ? ROTULO_TIPO_EQUIPAMENTO[d.tipoEquipamento] : "",
      d.so || "",
      situacao(d),
      d.online ? "Agora" : diaHora(d.ultimoContato),
      d.usuarioAtual || "",
      d.usuarioVinculo ? ROTULO_VINCULO[d.usuarioVinculo] : "",
      d.bitlockerEstado ? ROTULO_BITLOCKER[d.bitlockerEstado] : "",
      d.atualizacoesPendentes,
      dia(d.ultimaAtualizacaoWindows),
      d.ultimaAtualizacaoWindows
        ? sim(atualizacaoAtrasada(d, regras.windowsDias, agora))
        : "",
      d.bateriaSaudePct,
      d.bateriaSaudePct != null
        ? sim(bateriaFraca(d, regras.bateriaMinPct))
        : "",
      d.ramPct,
      d.discoPct,
    ];
  });
  return { nome: "Máquinas", cabecalho, linhas };
}

/** Números do topo do relatório (respeitam os filtros: vêm da lista já filtrada) */
export function resumoLista(
  maquinas: DispositivoMonitor[],
  regras: Pick<RegrasMonitor, "windowsDias" | "bateriaMinPct">,
  agora: number = Date.now(),
): [string, number][] {
  return [
    ["Máquinas", maquinas.length],
    ["Online", maquinas.filter((d) => d.online).length],
    ["Offline", maquinas.filter((d) => d.online === false).length],
    ["Sem BitLocker", maquinas.filter(semBitlocker).length],
    [
      "Atualização atrasada",
      maquinas.filter((d) => atualizacaoAtrasada(d, regras.windowsDias, agora))
        .length,
    ],
    [
      "Bateria fraca",
      maquinas.filter((d) => bateriaFraca(d, regras.bateriaMinPct)).length,
    ],
    [
      "Usuário não é o responsável",
      maquinas.filter((d) => d.usuarioVinculo === "outro").length,
    ],
  ];
}

// --- Ficha da máquina ----------------------------------------------------------------------------------
/** Uma tabela por aba da ficha (Hardware, Segurança, Usuários, Programas, Atualizações, Bateria) */
export function tabelasFicha(
  d: DispositivoMonitor,
  f: FichaMaquina,
  info: InfoMaquina,
  regras: Pick<RegrasMonitor, "windowsDias" | "bateriaMinPct">,
  agora: number = Date.now(),
): Tabela[] {
  const h = f.hardware;
  const tipo = f.tipoEquipamento || h.tipo;
  const campo = (c: string, v?: Celula): Celula[] => [
    c,
    v === undefined || v === "" ? "" : v,
  ];
  const hardware: Celula[][] = [
    campo(
      "Equipamento",
      [info.tag, info.nomeAtivo].filter(Boolean).join(" · "),
    ),
    campo("Fabricante", d.fabricante),
    campo("Modelo", d.modelo),
    campo("Número de série", d.serie),
    campo("Tipo", tipo ? ROTULO_TIPO_EQUIPAMENTO[tipo] : ""),
    campo("Sistema operacional", h.soVersao || d.so),
    campo("Arquitetura", h.arquitetura),
    campo("Processador", d.cpu),
    campo("Memória (GB)", d.ramGb),
    campo("Placa-mãe", h.placaMae),
    campo(
      "BIOS",
      [h.bios, h.biosData && dia(h.biosData)].filter(Boolean).join(" · "),
    ),
    campo("Placa de vídeo", h.video.join(" · ")),
    campo("Monitores", h.monitores.join(" · ")),
    campo("Endereço IP", d.ip),
    campo("Endereço MAC", d.mac),
    campo("Fuso horário", h.fuso),
    campo("Versão do agente", h.agenteVersao),
    campo("Ligada desde", diaHora(f.ligadoDesde || h.ultimoBoot)),
    campo("Tempo ligada", tempoLigado(f.ligadoDesde || h.ultimoBoot, agora)),
    ...h.particoes.map((p) =>
      campo(
        `Partição ${p.unidade}`,
        `${tamanhoGb(p.totalGb)} · ${tamanhoGb(p.usadoGb)} usados (${p.totalGb > 0 ? Math.round((p.usadoGb / p.totalGb) * 100) : 0}%)${p.sistemaArquivos ? ` · ${p.sistemaArquivos}` : ""}`,
      ),
    ),
  ].filter((l) => l[1] !== "");

  const seguranca: Celula[][] = [
    ...f.bitlocker.map((b): Celula[] => [
      "BitLocker",
      b.unidade,
      ROTULO_BITLOCKER[b.estado] || b.estado,
      b.pct != null ? `${b.pct}%` : "",
    ]),
    ...(f.antivirus
      ? [
          [
            "Antivírus",
            f.antivirus.nome || "",
            f.antivirus.ativo === undefined
              ? ""
              : f.antivirus.ativo
                ? "Ativo"
                : "Desligado",
            f.antivirus.atualizado === undefined
              ? ""
              : f.antivirus.atualizado
                ? "Atualizado"
                : "Desatualizado",
          ] as Celula[],
        ]
      : []),
  ];

  const usuarios: Celula[][] = f.usuarios.map((u) => [
    u.conta,
    u.atual ? "Logado agora" : "Anterior",
    u.tipo ? ROTULO_TIPO_CONTA[u.tipo] : "",
    u.vinculo ? ROTULO_VINCULO[u.vinculo] : "",
    u.colaboradorNome || "",
    u.atual ? "" : diaHora(u.em),
  ]);

  const programas: Celula[][] = f.programas.map((p) => [
    p.nome,
    p.versao || "",
    p.editor || "",
    dia(p.instaladoEm),
  ]);

  const atrasada = atualizacaoAtrasada(
    { ultimaAtualizacaoWindows: f.atualizacoes.ultimaInstalada },
    regras.windowsDias,
    agora,
  );
  const atualizacoes: Celula[][] = [
    campo("Atualizações pendentes", f.atualizacoes.pendentes),
    campo("Última instalada", dia(f.atualizacoes.ultimaInstalada)),
    campo(
      "Situação",
      f.atualizacoes.ultimaInstalada
        ? atrasada
          ? `Atrasada (mais de ${regras.windowsDias} dias)`
          : "Em dia"
        : "",
    ),
  ].filter((l) => l[1] !== "");

  const bateria: Celula[][] = [
    campo("Carga atual (%)", f.bateria.cargaPct),
    campo("Saúde (%)", f.bateria.saudePct),
    campo(
      "Situação",
      f.bateria.saudePct != null
        ? f.bateria.saudePct < regras.bateriaMinPct
          ? `Fraca (limite ${regras.bateriaMinPct}%)`
          : "Boa"
        : "",
    ),
  ].filter((l) => l[1] !== "");

  return [
    { nome: "Hardware", cabecalho: ["Campo", "Valor"], linhas: hardware },
    {
      nome: "Segurança",
      cabecalho: ["Item", "Disco / produto", "Situação", "Detalhe"],
      linhas: seguranca,
    },
    {
      nome: "Usuários",
      cabecalho: [
        "Conta",
        "Situação",
        "Tipo",
        "Vínculo",
        "Colaborador",
        "Último acesso",
      ],
      linhas: usuarios,
    },
    {
      nome: "Programas",
      cabecalho: ["Programa", "Versão", "Editor", "Instalado em"],
      linhas: programas,
    },
    {
      nome: "Atualizações",
      cabecalho: ["Campo", "Valor"],
      linhas: atualizacoes,
    },
    { nome: "Bateria", cabecalho: ["Campo", "Valor"], linhas: bateria },
  ];
}

/** CSV único da ficha: Aba; Item; Valor; Detalhes (uma linha por informação, de todas as abas) */
export function linhasCsvFicha(tabelas: Tabela[]): {
  cabecalho: string[];
  linhas: Celula[][];
} {
  const linhas: Celula[][] = [];
  for (const t of tabelas)
    for (const l of t.linhas)
      linhas.push([
        t.nome,
        l[0],
        l[1],
        l
          .slice(2)
          .filter((x) => x !== "" && x !== undefined)
          .join(" · "),
      ]);
  return { cabecalho: ["Aba", "Item", "Valor", "Detalhes"], linhas };
}

// --- PDF (HTML para imprimir) ------------------------------------------------------------------------------
export const esc = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const ESTILO = `
  body{font:12px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;color:#0f172a;margin:24px auto;max-width:900px;padding:0 16px}
  h1{font-size:20px;margin:2px 0} h2{font-size:14px;margin:18px 0 6px;border-bottom:1px solid #cbd5e1;padding-bottom:3px}
  .meta{color:#475569} table{border-collapse:collapse;width:100%;margin-top:4px}
  th{text-align:left;color:#475569;font-weight:600;border-bottom:1px solid #cbd5e1;padding:3px 8px 3px 0;vertical-align:top}
  td{padding:3px 8px 3px 0;border-bottom:1px solid #f1f5f9;vertical-align:top}
  .resumo{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
  .caixa{border:1px solid #cbd5e1;border-radius:6px;padding:6px 12px;min-width:110px}
  .caixa b{display:block;font-size:18px}
  .vazio{color:#64748b;font-style:italic}
  @page{size:A4;margin:14mm}
  @media print{body{margin:0;max-width:none;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact} h2{break-after:avoid} tr{break-inside:avoid}}
`;

const htmlTabela = (t: Tabela) =>
  t.linhas.length === 0
    ? '<p class="vazio">Sem informação desta aba (o agente ainda não enviou).</p>'
    : `<table><thead><tr>${t.cabecalho.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${t.linhas
        .map(
          (l) =>
            `<tr>${t.cabecalho.map((_, i) => `<td>${esc(l[i] ?? "")}</td>`).join("")}</tr>`,
        )
        .join("")}</tbody></table>`;

/** Ficha completa da máquina, uma seção por aba */
export function htmlFicha(
  d: DispositivoMonitor,
  tabelas: Tabela[],
  info: InfoMaquina,
  agora: Date = new Date(),
): string {
  const meta = [
    info.tag && `${info.tag} · ${info.nomeAtivo || ""}`,
    info.empresa,
    info.pessoa && `${info.pessoa}${info.setor ? ` · ${info.setor}` : ""}`,
    info.local,
    situacao(d),
  ]
    .filter(Boolean)
    .join(" · ");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Ficha · ${esc(d.nome)}</title><style>${ESTILO}</style></head><body>
<div class="meta">Monitoramento · ficha da máquina · gerada em ${esc(agora.toLocaleString("pt-BR"))}</div>
<h1>${esc(d.nome)}</h1>
<div class="meta">${esc([d.fabricante, d.modelo, d.serie && `série ${d.serie}`, d.so].filter(Boolean).join(" · "))}</div>
<div class="meta">${esc(meta)}</div>
${tabelas.map((t) => `<h2>${esc(t.nome)}</h2>${htmlTabela(t)}`).join("\n")}
</body></html>`;
}

/** Relatório da lista: resumo no topo + tabela (paisagem) */
export function htmlRelatorioLista(
  resumo: [string, number][],
  tabela: Tabela,
  titulo: string,
  filtros: string,
  agora: Date = new Date(),
): string {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>${ESTILO}
  body{max-width:none} table{font-size:10px} @page{size:A4 landscape;margin:10mm}</style></head><body>
<div class="meta">Monitoramento · relatório de máquinas · gerado em ${esc(agora.toLocaleString("pt-BR"))}</div>
<h1>${esc(titulo)}</h1>
<div class="meta">${esc(filtros ? `Filtros: ${filtros}` : "Sem filtros (todas as máquinas)")}</div>
<div class="resumo">${resumo.map(([r, v]) => `<div class="caixa">${esc(r)}<b>${v}</b></div>`).join("")}</div>
${htmlTabela(tabela)}
</body></html>`;
}

/** Abre o relatório numa janela e chama a impressão (salvar em PDF); igual ao relatório do chamado */
export function imprimirHtml(html: string): boolean {
  const janela = window.open("", "_blank");
  if (!janela) return false;
  janela.opener = null;
  janela.document.write(html);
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

/** Números viram texto com vírgula decimal (o CSV do sistema formata número com 2 casas) */
export const celulasCsv = (linhas: Celula[][]): Celula[][] =>
  linhas.map((l) =>
    l.map((x) => (typeof x === "number" ? String(x).replace(".", ",") : x)),
  );

/** Texto curto do usuário para a lista: "ana.souza" (sem o prefixo AzureAD\) */
export const usuarioCurto = (conta?: string) => nomeDaConta(conta);
