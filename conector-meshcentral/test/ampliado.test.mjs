import test from "node:test";
import assert from "node:assert/strict";
import {
  tipoEquipamento,
  particoes,
  bitlockerDoSysinfo,
  ampliadoDoSysinfo,
  mapearSaidaWindows,
  mapearSaidaLinux,
  juntarAmpliado,
  familiaSO,
  criarMemoria,
  criarColetorComandos,
  COMPLETO_MS,
  SCRIPT_WINDOWS_COMPLETO,
  SCRIPT_LINUX_COMPLETO,
} from "../src/ampliado.mjs";
import { emLotesPorTamanho } from "../src/mapear.mjs";

test("tipo do equipamento: chassi, bateria e servidor", () => {
  assert.equal(tipoEquipamento({ chassi: [10] }), "notebook");
  assert.equal(tipoEquipamento({ chassi: [3], temBateria: false }), "desktop");
  assert.equal(tipoEquipamento({ chassi: [3], produtoTipo: 3 }), "servidor");
  assert.equal(tipoEquipamento({ chassi: [23] }), "servidor");
  assert.equal(tipoEquipamento({ temBateria: true }), "notebook");
  assert.equal(tipoEquipamento({}), null);
});

test("partições do Windows e do Linux; BitLocker do sysinfo", () => {
  const sys = {
    hardware: {
      windows: {
        volumes: {
          "C:": {
            size: String(500 * 1024 ** 3),
            sizeremaining: String(100 * 1024 ** 3),
            filesystem: "NTFS",
            protectionStatus: 1,
            conversionStatus: 1,
          },
          "D:": {
            size: String(100 * 1024 ** 3),
            sizeremaining: String(100 * 1024 ** 3),
            protectionStatus: 0,
            conversionStatus: 0,
          },
        },
      },
    },
  };
  assert.deepEqual(
    particoes(sys).map((p) => [p.unidade, p.total_gb, p.usado_gb]),
    [
      ["C:", 500, 400],
      ["D:", 100, 0],
    ],
  );
  assert.deepEqual(
    bitlockerDoSysinfo(sys).map((b) => [b.unidade, b.estado]),
    [
      ["C:", "protegido"],
      ["D:", "desligado"],
    ],
  );
  const lin = {
    hardware: {
      linux: {
        volumes: [
          { mount_point: "/", size: 1048576, used: 524288 },
          { mount_point: "/proc", size: 1, used: 1 },
        ],
      },
    },
  };
  assert.deepEqual(
    particoes(lin).map((p) => [p.unidade, p.total_gb, p.usado_gb]),
    [["/", 1, 0.5]],
  );
});

test("passivo: sem dados do agente fica vazio, sem erro", () => {
  assert.deepEqual(ampliadoDoSysinfo({}, undefined), {});
  const r = ampliadoDoSysinfo(
    { osdesc: "Windows 11 Pro", agent: { ver: 42 }, wsc: { antiVirus: "OK" } },
    { hardware: { identifiers: { chassis_type: "10" } } },
  );
  assert.equal(r.hardware.tipo, "notebook");
  assert.equal(r.hardware.agente_versao, "42");
  assert.equal(r.seguranca.antivirus.ativo, true);
});

test("saída do PowerShell vira o formato do Nexus; chave de recuperação e lixo ficam de fora", () => {
  const j = {
    hardware: {
      ultimo_boot: "2026-12-10T08:00:00.0000000Z",
      so_versao: "Microsoft Windows 11 Pro 10.0.22631 (build 22631)",
      arquitetura: "64 bits",
      fuso: "E. South America Standard Time",
      produto_tipo: 1,
      chassi: [10],
      bios: "Dell 1.2.3",
      bios_data: "2024-01-02",
      placa_mae: "Dell 0XYZ",
      video: ["Intel UHD"],
      monitores: ["DEL Dell P2422H"],
      tem_bateria: true,
    },
    usuarios: {
      atual: "AzureAD\\AnaSouza",
      ultimos: [
        { conta: "NT AUTHORITY\\SYSTEM", em: "2026-12-01T00:00:00Z" },
        { conta: "CORP\\beto", em: "2026-12-02T00:00:00Z" },
      ],
    },
    seguranca: {
      bitlocker: [
        { unidade: "C:", estado: "suspenso", pct: 100, chave: "NAO-DEVE-SAIR" },
        { unidade: "D:", estado: "qualquer" },
      ],
      antivirus: { nome: "Defender", ativo: true, atualizado: false },
    },
    atualizacoes: { pendentes: 4, ultima_instalada: "2026-11-20" },
    bateria: { carga_pct: 88, saude_pct: 54.5 },
    programas: [
      {
        nome: "Chrome",
        versao: "120",
        editor: "Google",
        instalado_em: "20240315",
      },
      { nome: "  " },
      { nome: "7-Zip" },
    ],
  };
  const r = mapearSaidaWindows(`ruído\r\n###NEXUS###${JSON.stringify(j)}\r\n`);
  assert.equal(r.hardware.tipo, "notebook");
  assert.equal(r.hardware.bios_data, "2024-01-02");
  assert.equal(r.usuarios.atual, "AzureAD\\AnaSouza");
  assert.deepEqual(
    r.usuarios.ultimos.map((u) => u.conta),
    ["CORP\\beto"],
  );
  assert.deepEqual(r.seguranca.bitlocker, [
    { unidade: "C:", estado: "suspenso", pct: 100 },
  ]);
  assert.equal(JSON.stringify(r).includes("NAO-DEVE-SAIR"), false);
  assert.deepEqual(r.atualizacoes, {
    pendentes: 4,
    ultima_instalada: "2026-11-20",
  });
  assert.equal(r.bateria.saude_pct, 54.5);
  assert.deepEqual(
    r.programas.map((p) => [p.nome, p.instalado_em]),
    [
      ["Chrome", "2024-03-15"],
      ["7-Zip", undefined],
    ],
  );
  assert.equal(mapearSaidaWindows("sem marca"), null);
  assert.equal(mapearSaidaWindows("###NEXUS###{quebrado"), null);
});

test("saída do Linux: uptime, usuários e pacotes; o que falta fica de fora", () => {
  const agora = new Date("2026-12-15T12:00:00Z");
  const saida = [
    "##up 3600",
    "##tz America/Sao_Paulo",
    "##who\tana\t2026-12-15 08:00",
    "##chassi 3",
    "##bateria ",
    "##last\tana",
    "##last\tbeto",
    "##last\tana",
    "##upd 7",
    "##pkg\tbash\t5.2\tDebian",
    "##pkg\t\t1\t",
  ].join("\n");
  const r = mapearSaidaLinux(saida, agora);
  assert.equal(r.hardware.ultimo_boot, "2026-12-15T11:00:00.000Z");
  assert.equal(r.hardware.tipo, "desktop");
  assert.equal(r.usuarios.atual, "ana");
  assert.deepEqual(
    r.usuarios.ultimos.map((u) => u.conta),
    ["ana", "beto"],
  );
  assert.equal(r.atualizacoes.pendentes, 7);
  assert.equal(r.programas.length, 1);
  assert.equal(r.bateria, undefined);
  assert.equal(mapearSaidaLinux("nada", agora), null);
});

test("juntar: a última fonte vence campo a campo; vazios não apagam", () => {
  const r = juntarAmpliado(
    { hardware: { tipo: "desktop", bios: "x" }, programas: [1] },
    { hardware: { tipo: "notebook", bios: null }, programas: [] },
    null,
  );
  assert.deepEqual(r, {
    hardware: { tipo: "notebook", bios: "x" },
    programas: [1],
  });
});

test("família do sistema e scripts sem segredos", () => {
  assert.equal(familiaSO("Windows 11 Pro"), "windows");
  assert.equal(familiaSO("Ubuntu 22.04"), "linux");
  assert.equal(familiaSO("macOS 14"), null);
  assert.ok(!/RecoveryPassword|KeyProtector/i.test(SCRIPT_WINDOWS_COMPLETO));
  assert.ok(SCRIPT_WINDOWS_COMPLETO.includes("###NEXUS###"));
  assert.ok(SCRIPT_LINUX_COMPLETO.includes("Package}"));
});

test("memória: completo na 1ª vez e a cada 6 h; programas só vão na rodada em que foram coletados", () => {
  let t = 1_000_000;
  const mem = criarMemoria(() => t);
  const disp = [
    {
      node_id: "n1",
      so: "Windows 11",
      online: true,
      ampliado: { hardware: { tipo: "desktop" } },
    },
    { node_id: "n2", so: "Windows 11", online: false },
    { node_id: "n3", so: "macOS", online: true },
  ];
  assert.deepEqual(mem.planos(disp), [
    { node_id: "n1", familia: "windows", completo: true },
  ]);
  const r1 = mem.aplicar(disp, {
    n1: {
      completo: true,
      dados: { hardware: { bios: "B" }, programas: [{ nome: "A" }] },
    },
  });
  assert.equal(r1[0].ampliado.hardware.bios, "B");
  assert.equal(r1[0].ampliado.hardware.tipo, "desktop");
  assert.equal(r1[0].ampliado.programas.length, 1);
  assert.equal(r1[1].ampliado, undefined);
  t += 5 * 60000;
  assert.equal(mem.planos(disp)[0].completo, false);
  const r2 = mem.aplicar(disp, {
    n1: { completo: false, dados: { bateria: { saude_pct: 80 } } },
  });
  assert.equal(r2[0].ampliado.programas, undefined);
  assert.equal(r2[0].ampliado.hardware.bios, "B");
  assert.equal(r2[0].ampliado.bateria.saude_pct, 80);
  t += COMPLETO_MS;
  assert.equal(mem.planos(disp)[0].completo, true);
});

test("coletor de comandos: envia runcommands, correlaciona a resposta e dá prazo", async () => {
  const enviados = [];
  let coletor;
  coletor = criarColetorComandos(
    (o) => {
      enviados.push(o);
      if (o.nodeids[0] === "n1")
        setTimeout(
          () =>
            coletor.tratar({
              action: "runcommands",
              responseid: o.responseid,
              result: `###NEXUS###${JSON.stringify({ bateria: { saude_pct: 70 } })}`,
            }),
          5,
        );
    },
    { prazoLeveMs: 60, prazoCompletoMs: 60 },
  );
  assert.equal(coletor.tratar({ action: "outra" }), false);
  const r = await coletor.coletar([
    { node_id: "n1", familia: "windows", completo: false },
    { node_id: "n2", familia: "windows", completo: true },
  ]);
  assert.deepEqual(Object.keys(r), ["n1"]);
  assert.equal(r.n1.dados.bateria.saude_pct, 70);
  assert.equal(enviados[0].type, 2);
  assert.equal(enviados[0].reply, true);
});

test("lotes por tamanho respeitam o limite", () => {
  const itens = Array.from({ length: 10 }, (_, i) => ({
    i,
    x: "a".repeat(100),
  }));
  const lotes = emLotesPorTamanho(itens, 350);
  assert.ok(lotes.length > 1);
  assert.equal(lotes.flat().length, 10);
  assert.deepEqual(emLotesPorTamanho([]), [[]]);
});
