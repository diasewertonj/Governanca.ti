import { describe, expect, it } from "vitest";
import {
  celulasCsv,
  esc,
  htmlFicha,
  htmlRelatorioLista,
  linhasCsvFicha,
  nomeArquivo,
  resumoLista,
  tabelaLista,
  tabelasFicha,
} from "./exportarMonitor.ts";
import {
  atualizacaoAtrasada,
  bateriaFraca,
  nomeDaConta,
  resumoAtualizacoes,
  semBitlocker,
  tamanhoGb,
  tempoLigado,
  type DispositivoMonitor,
  type FichaMaquina,
} from "./monitoramento.ts";
import { fichaDemo, montarDemoMonitor } from "../data/demoMonitoramento.ts";

const AGORA = new Date("2026-12-15T12:00:00Z").getTime();
const regras = { windowsDias: 45, bateriaMinPct: 60 };
const base = (o: Partial<DispositivoMonitor>): DispositivoMonitor => ({
  id: "d",
  nodeId: "n",
  nome: "PC-1",
  vigilancia: "pessoal",
  vigilanciaManual: false,
  online: true,
  ...o,
});

describe("formatação do monitoramento ampliado", () => {
  it("tempo ligado em dias, horas e minutos", () => {
    expect(tempoLigado("2026-12-12T08:00:00Z", AGORA)).toBe("3 d 4 h");
    expect(tempoLigado("2026-12-15T06:40:00Z", AGORA)).toBe("5 h 20 min");
    expect(tempoLigado("2026-12-15T11:48:00Z", AGORA)).toBe("12 min");
    expect(tempoLigado(undefined, AGORA)).toBe("");
    expect(tempoLigado("2027-01-01T00:00:00Z", AGORA)).toBe("");
  });

  it("tamanho em GB e TB; nome da conta sem o prefixo", () => {
    expect(tamanhoGb(238.46)).toBe("238 GB");
    expect(tamanhoGb(31.04)).toBe("31,0 GB");
    expect(tamanhoGb(2048)).toBe("2,0 TB");
    expect(tamanhoGb(undefined)).toBe("");
    expect(nomeDaConta("AzureAD\\ana.souza")).toBe("ana.souza");
    expect(nomeDaConta("ana")).toBe("ana");
  });

  it("filtros: sem BitLocker, atualização atrasada e bateria fraca", () => {
    expect(semBitlocker(base({ bitlockerEstado: "desligado" }))).toBe(true);
    expect(semBitlocker(base({ bitlockerEstado: "suspenso" }))).toBe(false);
    expect(semBitlocker(base({}))).toBe(false);
    expect(
      atualizacaoAtrasada(
        { ultimaAtualizacaoWindows: "2026-10-01" },
        45,
        AGORA,
      ),
    ).toBe(true);
    expect(
      atualizacaoAtrasada(
        { ultimaAtualizacaoWindows: "2026-12-01" },
        45,
        AGORA,
      ),
    ).toBe(false);
    expect(atualizacaoAtrasada({}, 45, AGORA)).toBe(false);
    expect(bateriaFraca({ bateriaSaudePct: 55 }, 60)).toBe(true);
    expect(bateriaFraca({ bateriaSaudePct: 60 }, 60)).toBe(false);
    expect(bateriaFraca({}, 60)).toBe(false);
  });

  it("resumo de atualizações para a lista", () => {
    expect(
      resumoAtualizacoes(
        { atualizacoesPendentes: 0, ultimaAtualizacaoWindows: "2026-12-10" },
        45,
        AGORA,
      ),
    ).toEqual({ texto: "Em dia", atrasada: false });
    expect(
      resumoAtualizacoes(
        { atualizacoesPendentes: 14, ultimaAtualizacaoWindows: "2026-09-01" },
        45,
        AGORA,
      ),
    ).toEqual({ texto: "14 pendentes · última há +45 dias", atrasada: true });
    expect(resumoAtualizacoes({}, 45, AGORA).texto).toBe("");
  });
});

describe("exportação da lista de máquinas", () => {
  const maquinas = [
    base({
      id: "a",
      nome: "NB-1",
      so: "Windows 11",
      bitlockerEstado: "desligado",
      atualizacoesPendentes: 3,
      ultimaAtualizacaoWindows: "2026-09-01",
      bateriaSaudePct: 48,
      usuarioAtual: "AzureAD\\carlos",
      usuarioVinculo: "outro",
      tipoEquipamento: "notebook",
    }),
    base({
      id: "b",
      nome: "PC-2",
      online: false,
      ultimoContato: "2026-12-14T10:00:00Z",
      bitlockerEstado: "protegido",
      bateriaSaudePct: 90,
    }),
  ];
  const info = (d: DispositivoMonitor) => ({
    empresa: "Matriz",
    tag: d.id === "a" ? "#001" : "",
    pessoa: "Ana",
  });

  it("uma linha por máquina, cabeçalho coerente e rótulos em português", () => {
    const t = tabelaLista(maquinas, info, regras, true, AGORA);
    expect(t.linhas).toHaveLength(2);
    expect(t.linhas.every((l) => l.length === t.cabecalho.length)).toBe(true);
    const i = (c: string) => t.cabecalho.indexOf(c);
    expect(t.linhas[0][i("BitLocker")]).toBe("Desligado");
    expect(t.linhas[0][i("Vínculo do usuário")]).toBe("Não é o responsável");
    expect(t.linhas[0][i("Atualização atrasada")]).toBe("Sim");
    expect(t.linhas[0][i("Bateria fraca")]).toBe("Sim");
    expect(t.linhas[0][i("Tipo")]).toBe("Notebook");
    expect(t.linhas[1][i("Situação")]).toBe("Offline");
    expect(t.linhas[1][i("Bateria fraca")]).toBe("Não");
    expect(t.cabecalho).toContain("Empresa");
    expect(
      tabelaLista(maquinas, info, regras, false, AGORA).cabecalho,
    ).not.toContain("Empresa");
  });

  it("resumo conta só o que foi passado (a lista já filtrada)", () => {
    const r = Object.fromEntries(resumoLista(maquinas, regras, AGORA));
    expect(r).toMatchObject({
      Máquinas: 2,
      Online: 1,
      Offline: 1,
      "Sem BitLocker": 1,
      "Atualização atrasada": 1,
      "Bateria fraca": 1,
      "Usuário não é o responsável": 1,
    });
    expect(
      Object.fromEntries(resumoLista([maquinas[1]], regras, AGORA)),
    ).toMatchObject({ Máquinas: 1, "Sem BitLocker": 0 });
  });

  it("relatório em PDF: resumo no topo, tabela e filtros; texto é escapado", () => {
    const t = tabelaLista(
      [base({ nome: "<b>PC</b>" })],
      info,
      regras,
      false,
      AGORA,
    );
    const html = htmlRelatorioLista(
      resumoLista([], regras, AGORA),
      t,
      "Máquinas monitoradas",
      "Sem BitLocker",
      new Date(AGORA),
    );
    expect(html).toContain("Filtros: Sem BitLocker");
    expect(html).toContain('class="resumo"');
    expect(html).toContain("&lt;b&gt;PC&lt;/b&gt;");
    expect(html).not.toContain("<b>PC</b>");
    expect(htmlRelatorioLista([], t, "x", "", new Date(AGORA))).toContain(
      "Sem filtros",
    );
  });

  it("CSV: números com vírgula decimal; nome de arquivo seguro", () => {
    expect(celulasCsv([[1.5, "a", undefined, 3]])).toEqual([
      ["1,5", "a", undefined, "3"],
    ]);
    expect(
      nomeArquivo("ficha", "NB-0142 São João", new Date(2026, 11, 5)),
    ).toBe("ficha-nb-0142-sao-joao-2026-12-05");
    expect(nomeArquivo("maquinas", undefined, new Date(2026, 0, 9))).toBe(
      "maquinas-2026-01-09",
    );
    expect(esc('a&b "c"')).toBe("a&amp;b &quot;c&quot;");
  });
});

describe("exportação da ficha da máquina", () => {
  const d = base({
    nome: "NB-1",
    fabricante: "Dell",
    modelo: "Latitude",
    serie: "X1",
    cpu: "i7",
    ramGb: 16,
    ip: "10.0.0.5",
    so: "Windows 11",
  });
  const f: FichaMaquina = {
    id: "d",
    hardware: {
      video: ["Intel UHD"],
      monitores: [],
      particoes: [
        { unidade: "C:", totalGb: 500, usadoGb: 400, sistemaArquivos: "NTFS" },
      ],
      placaMae: "Dell 0XYZ",
      ultimoBoot: "2026-12-12T08:00:00Z",
    },
    bitlocker: [{ unidade: "C:", estado: "desligado", pct: 0 }],
    antivirus: { nome: "Defender", ativo: true, atualizado: false },
    atualizacoes: { pendentes: 2, ultimaInstalada: "2026-09-01" },
    bateria: { cargaPct: 70, saudePct: 50 },
    usuarios: [
      {
        conta: "AzureAD\\ana",
        atual: true,
        tipo: "entra",
        vinculo: "responsavel",
        colaboradorNome: "Ana",
      },
      {
        conta: "CORP\\beto",
        atual: false,
        em: "2026-12-01T10:00:00Z",
        tipo: "dominio",
        vinculo: "sem_vinculo",
      },
    ],
    programas: [
      {
        nome: "Chrome",
        versao: "120",
        editor: "Google",
        instaladoEm: "2026-01-02",
      },
    ],
  };

  it("uma tabela por aba, na ordem da tela", () => {
    const t = tabelasFicha(
      d,
      f,
      { tag: "#1", nomeAtivo: "Notebook" },
      regras,
      AGORA,
    );
    expect(t.map((x) => x.nome)).toEqual([
      "Hardware",
      "Segurança",
      "Usuários",
      "Programas",
      "Atualizações",
      "Bateria",
    ]);
    const hw = Object.fromEntries(t[0].linhas.map((l) => [l[0], l[1]]));
    expect(hw["Fabricante"]).toBe("Dell");
    expect(hw["Partição C:"]).toContain("500 GB");
    expect(hw["Partição C:"]).toContain("(80%)");
    expect(hw["Tempo ligada"]).toBe("3 d 4 h");
    expect(t[1].linhas).toEqual([
      ["BitLocker", "C:", "Desligado", "0%"],
      ["Antivírus", "Defender", "Ativo", "Desatualizado"],
    ]);
    expect(t[2].linhas[0].slice(0, 4)).toEqual([
      "AzureAD\\ana",
      "Logado agora",
      "Entra ID",
      "É o responsável",
    ]);
    expect(t[3].linhas).toEqual([["Chrome", "120", "Google", "02/01/2026"]]);
    expect(t[4].linhas.at(-1)).toEqual([
      "Situação",
      "Atrasada (mais de 45 dias)",
    ]);
    expect(t[5].linhas.at(-1)).toEqual(["Situação", "Fraca (limite 60%)"]);
  });

  it("sem dados do agente: abas vazias e PDF avisa em vez de quebrar", () => {
    const vazia: FichaMaquina = {
      id: "d",
      hardware: { video: [], monitores: [], particoes: [] },
      bitlocker: [],
      atualizacoes: {},
      bateria: {},
      usuarios: [],
      programas: [],
    };
    const t = tabelasFicha(base({}), vazia, {}, regras, AGORA);
    expect(t.every((x) => x.linhas.length === 0)).toBe(true);
    expect(htmlFicha(base({}), t, {}, new Date(AGORA))).toContain(
      "Sem informação desta aba",
    );
  });

  it("CSV único: aba, item, valor e detalhes", () => {
    const { cabecalho, linhas } = linhasCsvFicha(
      tabelasFicha(d, f, {}, regras, AGORA),
    );
    expect(cabecalho).toEqual(["Aba", "Item", "Valor", "Detalhes"]);
    expect(linhas).toContainEqual([
      "Programas",
      "Chrome",
      "120",
      "Google · 02/01/2026",
    ]);
    expect(linhas).toContainEqual([
      "Segurança",
      "BitLocker",
      "C:",
      "Desligado · 0%",
    ]);
  });

  it("PDF da ficha: cabeçalho da máquina e todas as seções", () => {
    const html = htmlFicha(
      d,
      tabelasFicha(d, f, { tag: "#1", empresa: "Matriz" }, regras, AGORA),
      { tag: "#1", empresa: "Matriz" },
      new Date(AGORA),
    );
    expect(html).toContain("<h1>NB-1</h1>");
    for (const aba of [
      "Hardware",
      "Segurança",
      "Usuários",
      "Programas",
      "Atualizações",
      "Bateria",
    ])
      expect(html).toContain(`<h2>${aba}</h2>`);
  });
});

describe("demonstração do monitoramento ampliado", () => {
  const painel = montarDemoMonitor(AGORA);
  const por = (id: string) => painel.dispositivos.find((d) => d.id === id)!;

  it("cobre os casos pedidos: bateria fraca, sem BitLocker, usuário que não é o responsável, atualização atrasada", () => {
    expect(bateriaFraca(por("md-nb1"), painel.config.bateriaMinPct)).toBe(true);
    expect(semBitlocker(por("md-opt"))).toBe(true);
    expect(por("md-nb3").usuarioTipo).toBe("entra");
    expect(por("md-nb3").usuarioVinculo).toBe("outro");
    expect(
      atualizacaoAtrasada(por("md-opt"), painel.config.windowsDias, AGORA),
    ).toBe(true);
  });

  it("a ficha de exemplo traz as abas preenchidas e exporta sem erro", () => {
    const d = por("md-nb1");
    const f = fichaDemo(d, AGORA);
    expect(f.programas.length).toBeGreaterThan(5);
    expect(f.usuarios[0]).toMatchObject({
      atual: true,
      tipo: "entra",
      vinculo: "responsavel",
    });
    expect(f.hardware.particoes.length).toBeGreaterThan(0);
    expect(
      tabelasFicha(d, f, {}, painel.config, AGORA).every(
        (t) => t.linhas.length > 0,
      ),
    ).toBe(true);
    expect(fichaDemo(por("md-rt"), AGORA).programas).toEqual([]);
  });
});
