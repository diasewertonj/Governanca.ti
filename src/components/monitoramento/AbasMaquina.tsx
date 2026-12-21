/**
 * Monitoramento ampliado · detalhe da máquina em abas por assunto (Modelo A):
 * Hardware, Segurança, Usuários, Programas, Atualizações e Bateria. O botão Exportar gera o PDF da ficha
 * completa (imprimível), o Excel (uma planilha por aba) ou o CSV.
 */
import React, { useMemo, useState } from "react";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { useFichaMaquina } from "../../hooks/useMonitoramento.ts";
import {
  baixarCsv,
  baixarExcel,
  paraCsv,
  paraExcelAbas,
} from "../../utils/financeiro.ts";
import {
  celulasCsv,
  htmlFicha,
  imprimirHtml,
  linhasCsvFicha,
  nomeArquivo,
  tabelasFicha,
  type InfoMaquina,
} from "../../utils/exportarMonitor.ts";
import {
  ROTULO_BITLOCKER,
  ROTULO_TIPO_CONTA,
  ROTULO_TIPO_EQUIPAMENTO,
  ROTULO_VINCULO,
  SELO_BITLOCKER,
  SELO_VINCULO,
  atualizacaoAtrasada,
  nomeDaConta,
  tamanhoGb,
  tempoLigado,
  type ConfigMonitor,
  type DispositivoMonitor,
  type FichaMaquina,
} from "../../utils/monitoramento.ts";
import { avisar } from "../ui/dialogo.tsx";
import { Abas } from "../ui/Abas.tsx";
import { Busca } from "../ui/Tela.tsx";
import { BarraUso } from "./BarraUso.tsx";

type AbaId =
  | "hardware"
  | "seguranca"
  | "usuarios"
  | "programas"
  | "atualizacoes"
  | "bateria";
const MAX_PROGRAMAS_NA_TELA = 300;

const Campos: React.FC<{ itens: [string, React.ReactNode][] }> = ({
  itens,
}) => {
  const com = itens.filter(
    ([, v]) => v !== undefined && v !== null && v !== "",
  );
  if (!com.length) return null;
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3 xl:grid-cols-4">
      {com.map(([r, v]) => (
        <div key={r} className="min-w-0">
          <dt className="texto-aux text-xs">{r}</dt>
          <dd className="break-words font-medium text-slate-900">{v}</dd>
        </div>
      ))}
    </dl>
  );
};

const SemDados: React.FC = () => (
  <p className="texto-aux">
    O agente ainda não enviou estes dados. Eles chegam no próximo retrato do
    conector (de 5 em 5 minutos; programas e atualizações a cada 6 horas).
  </p>
);

export const AbasMaquina: React.FC<{
  d: DispositivoMonitor;
  info: InfoMaquina;
  config: ConfigMonitor;
  /** Barras de memória e CPU em uso (ficam acima das abas, como no restante da tela) */
  uso?: React.ReactNode;
}> = ({ d, info, config, uso }) => {
  const { ficha, erro, carregando } = useFichaMaquina(d);
  const [aba, setAba] = useState<AbaId>("hardware");
  const [menu, setMenu] = useState(false);
  const [buscaProg, setBuscaProg] = useState("");
  const [agora] = useState(() => Date.now());

  const exportar = async (formato: "pdf" | "excel" | "csv") => {
    setMenu(false);
    if (!ficha) return;
    const tabelas = tabelasFicha(d, ficha, info, config, agora);
    const nome = nomeArquivo("ficha", d.nome);
    if (formato === "pdf") {
      if (!imprimirHtml(htmlFicha(d, tabelas, info)))
        await avisar({
          titulo: "Janela bloqueada",
          mensagem: "Permita janelas deste site para gerar o PDF.",
        });
    } else if (formato === "excel") {
      baixarExcel(
        `${nome}.xls`,
        paraExcelAbas(
          tabelas.map((t) => ({
            nome: t.nome,
            cabecalho: t.cabecalho,
            linhas: t.linhas,
          })),
        ),
      );
    } else {
      const { cabecalho, linhas } = linhasCsvFicha(tabelas);
      baixarCsv(
        `${nome}.csv`,
        paraCsv(
          cabecalho,
          celulasCsv(linhas) as (string | number | undefined)[][],
        ),
      );
    }
  };

  const programas = useMemo(() => {
    const termo = buscaProg.trim().toLowerCase();
    const todos = ficha?.programas ?? [];
    return termo
      ? todos.filter((p) =>
          [p.nome, p.versao, p.editor]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(termo)),
        )
      : todos;
  }, [ficha, buscaProg]);

  const abas = [
    { id: "hardware" as const, rotulo: "Hardware" },
    { id: "seguranca" as const, rotulo: "Segurança" },
    {
      id: "usuarios" as const,
      rotulo: "Usuários",
      contador: ficha?.usuarios.length,
    },
    {
      id: "programas" as const,
      rotulo: "Programas",
      contador: ficha?.programas.length,
    },
    { id: "atualizacoes" as const, rotulo: "Atualizações" },
    { id: "bateria" as const, rotulo: "Bateria" },
  ];

  const conteudo = (f: FichaMaquina) => {
    const h = f.hardware;
    const tipo = f.tipoEquipamento || h.tipo;
    const boot = f.ligadoDesde || h.ultimoBoot;
    if (aba === "hardware")
      return (
        <div className="space-y-3">
          <Campos
            itens={[
              ["Tipo", tipo ? ROTULO_TIPO_EQUIPAMENTO[tipo] : ""],
              [
                "Sistema",
                [h.soVersao || d.so, h.arquitetura].filter(Boolean).join(" · "),
              ],
              ["Processador", d.cpu],
              ["Memória", d.ramGb ? `${d.ramGb} GB` : ""],
              ["Placa-mãe", h.placaMae],
              [
                "BIOS",
                [
                  h.bios,
                  h.biosData &&
                    new Date(`${h.biosData}T12:00:00`).toLocaleDateString(
                      "pt-BR",
                    ),
                ]
                  .filter(Boolean)
                  .join(" · "),
              ],
              ["Placa de vídeo", h.video.join(" · ")],
              ["Monitores", h.monitores.join(" · ")],
              ["IP", d.ip],
              ["MAC", d.mac],
              [
                "Ligada há",
                boot
                  ? `${tempoLigado(boot, agora)} (desde ${new Date(boot).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })})`
                  : "",
              ],
              ["Fuso horário", h.fuso],
              ["Agente", h.agenteVersao ? `versão ${h.agenteVersao}` : ""],
            ]}
          />
          {h.particoes.length > 0 && (
            <div>
              <p className="rotulo">Discos</p>
              <ul className="space-y-2 text-sm">
                {h.particoes.map((p) => {
                  const pct = p.totalGb > 0 ? (p.usadoGb / p.totalGb) * 100 : 0;
                  return (
                    <li key={p.unidade}>
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="font-medium text-slate-900">
                          {p.unidade}
                          {p.rotulo ? ` · ${p.rotulo}` : ""}
                        </span>
                        <span className="texto-aux text-xs">
                          {tamanhoGb(p.usadoGb)} de {tamanhoGb(p.totalGb)}
                          {p.sistemaArquivos ? ` · ${p.sistemaArquivos}` : ""}
                        </span>
                      </span>
                      <BarraUso
                        pct={pct}
                        rotulo={`Uso do disco ${p.unidade}`}
                        abre={config.discoAbrePct}
                        fecha={config.discoFechaPct}
                      />
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {!h.placaMae && !h.bios && !h.particoes.length && !boot && (
            <SemDados />
          )}
        </div>
      );
    if (aba === "seguranca")
      return (
        <div className="space-y-3 text-sm">
          <div>
            <p className="rotulo">BitLocker</p>
            {f.bitlocker.length ? (
              <ul className="space-y-1">
                {f.bitlocker.map((b) => (
                  <li
                    key={b.unidade}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <span className="font-medium text-slate-900">
                      {b.unidade}
                    </span>
                    <span
                      className={`selo ${SELO_BITLOCKER[b.estado] || "selo-neutro"}`}
                    >
                      {ROTULO_BITLOCKER[b.estado] || b.estado}
                    </span>
                    {b.pct != null && b.estado !== "desligado" && (
                      <span className="texto-aux">{b.pct}% criptografado</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="texto-aux">Sem leitura de BitLocker.</p>
            )}
          </div>
          <div>
            <p className="rotulo">Antivírus</p>
            {f.antivirus ? (
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-slate-900">
                  {f.antivirus.nome || "Antivírus"}
                </span>
                {f.antivirus.ativo !== undefined && (
                  <span
                    className={`selo ${f.antivirus.ativo ? "selo-ok" : "selo-atencao"}`}
                  >
                    {f.antivirus.ativo ? "Ativo" : "Desligado"}
                  </span>
                )}
                {f.antivirus.atualizado !== undefined && (
                  <span
                    className={`selo ${f.antivirus.atualizado ? "selo-ok" : "selo-atencao"}`}
                  >
                    {f.antivirus.atualizado ? "Atualizado" : "Desatualizado"}
                  </span>
                )}
              </p>
            ) : (
              <p className="texto-aux">Sem leitura de antivírus.</p>
            )}
          </div>
        </div>
      );
    if (aba === "usuarios")
      return f.usuarios.length ? (
        <ul className="space-y-3 text-sm">
          {f.usuarios.map((u) => (
            <li key={`${u.conta}-${u.atual}`} className="space-y-1">
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-slate-900" title={u.conta}>
                  {nomeDaConta(u.conta)}
                </span>
                {u.atual ? (
                  <span className="selo selo-ok">Logado agora</span>
                ) : (
                  <span className="texto-aux">
                    {u.em
                      ? `último acesso ${new Date(u.em).toLocaleDateString("pt-BR")}`
                      : "anterior"}
                  </span>
                )}
              </p>
              <p className="flex flex-wrap items-center gap-2">
                {u.tipo && (
                  <span className="selo selo-neutro">
                    {ROTULO_TIPO_CONTA[u.tipo]}
                  </span>
                )}
                {u.vinculo && (
                  <span className={`selo ${SELO_VINCULO[u.vinculo]}`}>
                    {ROTULO_VINCULO[u.vinculo]}
                  </span>
                )}
                {u.colaboradorNome && (
                  <span className="texto-aux">{u.colaboradorNome}</span>
                )}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <SemDados />
      );
    if (aba === "programas")
      return f.programas.length ? (
        <div className="space-y-2">
          <Busca
            valor={buscaProg}
            onMudar={setBuscaProg}
            placeholder="Buscar programa, versão, editor…"
            id="busca-programas"
          />
          <div className="max-h-80 overflow-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="texto-aux border-b border-slate-100 text-left">
                  <th className="py-1 pr-2 font-medium">Programa</th>
                  <th className="py-1 pr-2 font-medium">Versão</th>
                  <th className="py-1 font-medium">Instalado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {programas.slice(0, MAX_PROGRAMAS_NA_TELA).map((p, i) => (
                  <tr key={`${p.nome}-${i}`}>
                    <td className="py-1 pr-2">
                      <span className="font-medium text-slate-900">
                        {p.nome}
                      </span>
                      {p.editor && (
                        <span className="texto-aux block text-xs">
                          {p.editor}
                        </span>
                      )}
                    </td>
                    <td className="py-1 pr-2">{p.versao || "—"}</td>
                    <td className="py-1 whitespace-nowrap">
                      {p.instaladoEm
                        ? new Date(
                            `${p.instaladoEm.slice(0, 10)}T12:00:00`,
                          ).toLocaleDateString("pt-BR")
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {programas.length === 0 && (
              <p className="texto-aux py-2">Nenhum programa encontrado.</p>
            )}
            {programas.length > MAX_PROGRAMAS_NA_TELA && (
              <p className="texto-aux py-2">
                Mostrando {MAX_PROGRAMAS_NA_TELA} de {programas.length}. Use a
                busca para achar o resto (a exportação leva todos).
              </p>
            )}
          </div>
        </div>
      ) : (
        <SemDados />
      );
    if (aba === "atualizacoes") {
      const a = f.atualizacoes;
      const atrasada = atualizacaoAtrasada(
        { ultimaAtualizacaoWindows: a.ultimaInstalada },
        config.windowsDias,
        agora,
      );
      return a.pendentes == null && !a.ultimaInstalada ? (
        <SemDados />
      ) : (
        <div className="space-y-3">
          <Campos
            itens={[
              [
                "Pendentes",
                a.pendentes != null ? (
                  <span className={a.pendentes > 0 ? "text-amber-700" : ""}>
                    {a.pendentes === 0 ? "Nenhuma" : a.pendentes}
                  </span>
                ) : (
                  ""
                ),
              ],
              [
                "Última instalada",
                a.ultimaInstalada
                  ? new Date(
                      `${a.ultimaInstalada.slice(0, 10)}T12:00:00`,
                    ).toLocaleDateString("pt-BR")
                  : "",
              ],
            ]}
          />
          {a.ultimaInstalada && (
            <span className={`selo ${atrasada ? "selo-atencao" : "selo-ok"}`}>
              {atrasada
                ? `Atrasada (mais de ${config.windowsDias} dias)`
                : "Em dia"}
            </span>
          )}
        </div>
      );
    }
    // bateria
    const b = f.bateria;
    if (b.saudePct == null && b.cargaPct == null)
      return (
        <p className="texto-aux">
          {tipo === "desktop" || tipo === "servidor" || d.bateria === false
            ? "Equipamento sem bateria."
            : "Sem leitura de bateria."}
        </p>
      );
    return (
      <div className="space-y-3 text-sm">
        {b.cargaPct != null && (
          <div>
            <p className="texto-aux mb-1 text-xs">Carga atual</p>
            <BarraUso
              pct={b.cargaPct}
              rotulo="Carga da bateria"
              abre={101}
              fecha={101}
            />
          </div>
        )}
        {b.saudePct != null && (
          <div>
            <p className="texto-aux mb-1 flex items-center gap-2 text-xs">
              Saúde da bateria
              <span
                className={`selo ${b.saudePct < config.bateriaMinPct ? "selo-atencao" : "selo-ok"}`}
              >
                {b.saudePct < config.bateriaMinPct
                  ? `Fraca (limite ${config.bateriaMinPct}%)`
                  : "Boa"}
              </span>
            </p>
            <BarraUso
              pct={100 - b.saudePct}
              rotulo="Desgaste da bateria"
              abre={101}
              fecha={101}
            />
            <p className="texto-aux mt-1 text-xs">
              Capacidade atual: {Math.round(b.saudePct)}% da original.
            </p>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3 border-t border-slate-100 pt-3">
      {uso}
      <div className="flex flex-wrap items-center gap-2">
        <Abas
          itens={abas}
          ativa={aba}
          onMudar={setAba}
          rotulo={`Dados de ${d.nome}`}
          className="min-w-0 flex-1"
        />
        <div className="relative">
          <button
            type="button"
            disabled={!ficha}
            onClick={() => setMenu(!menu)}
            aria-expanded={menu}
            className="btn btn-sm btn-secundario"
          >
            <Download /> Exportar
          </button>
          {menu && (
            <div
              className="absolute right-0 z-10 mt-1 w-44 rounded-lg border bg-white p-1 shadow-lg"
              style={{ borderColor: "var(--cor-borda)" }}
            >
              <button
                type="button"
                onClick={() => void exportar("pdf")}
                className="btn btn-sm btn-discreto w-full justify-start"
              >
                <FileText /> PDF (imprimir)
              </button>
              <button
                type="button"
                onClick={() => void exportar("excel")}
                className="btn btn-sm btn-discreto w-full justify-start"
              >
                <FileSpreadsheet /> Excel
              </button>
              <button
                type="button"
                onClick={() => void exportar("csv")}
                className="btn btn-sm btn-discreto w-full justify-start"
              >
                <Download /> CSV
              </button>
            </div>
          )}
        </div>
      </div>
      {erro ? (
        <p className="erro">{erro}</p>
      ) : carregando || !ficha ? (
        <p className="texto-aux">Carregando…</p>
      ) : (
        conteudo(ficha)
      )}
    </div>
  );
};
