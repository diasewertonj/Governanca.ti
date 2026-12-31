/**
 * Lote 2 · Frente A — importar pessoas ou equipamentos de planilha (CSV ou
 * Excel .xlsx), com modelo para baixar e prévia antes de gravar.
 * O planejamento e as regras ficam em utils/importacao.ts; aqui só a tela e
 * a gravação linha a linha pelo mesmo caminho do cadastro manual
 * (cadastrarColaborador/cadastrarAtivo): erro numa linha não descarta o
 * resto, duplicado pula e é listado, nada é sobrescrito.
 */
import React, { useState } from 'react';
import { Download, Printer, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import type { Asset } from '../../types/index.ts';
import { baixarCsv, paraCsv } from '../../utils/financeiro.ts';
import {
  COLUNAS_EQUIPAMENTOS,
  COLUNAS_PESSOAS,
  MODELO_EQUIPAMENTOS,
  MODELO_PESSOAS,
  contarPlano,
  ordemDeGravacaoPessoas,
  planejarEquipamentos,
  planejarPessoas,
  tabelaDeCsv,
  tabelaDeMatriz,
  type EquipamentoImportado,
  type LinhaPlanejada,
  type PessoaImportada,
  type PlanoImportacao,
  type TabelaLida,
} from '../../utils/importacao.ts';
import { Janela } from '../ui/Janela.tsx';
import { plural } from '../../utils/formatters.ts';

type TipoImportacao = 'pessoas' | 'equipamentos';

const TEXTO: Record<
  TipoImportacao,
  { titulo: string; subtitulo: string; modelo: string; ajuda: string; rotuloProntas: string }
> = {
  pessoas: {
    titulo: 'Importar colaboradores',
    subtitulo: 'Planilha CSV ou Excel (.xlsx) com prévia antes de gravar. Duplicado pula e é listado; nada é sobrescrito.',
    modelo: 'modelo-colaboradores.csv',
    ajuda:
      'Colunas obrigatórias: nome, email, cargo e setor_codigo (o código do setor, ex.: TI, ADM, OPS). Matrícula vazia ganha a próxima livre; gestor_email liga a pessoa ao gestor (do cadastro ou da própria planilha). Todo mundo entra ativo e como colaborador: perfil de equipe e login são depois, em Pessoas e acessos.',
    rotuloProntas: 'pessoa(s)',
  },
  equipamentos: {
    titulo: 'Importar equipamentos',
    subtitulo: 'Planilha CSV ou Excel (.xlsx) com prévia antes de gravar. Duplicado pula e é listado; nada é sobrescrito.',
    modelo: 'modelo-equipamentos.csv',
    ajuda:
      'Colunas obrigatórias: tipo e marca. Patrimônio vazio ganha a próxima tag pelo padrão da empresa; número de série é obrigatório (menos mouse, teclado e afins). responsavel_email entrega o equipamento para a pessoa (importe as pessoas antes); uso_geral = sim pede o local. Software/licença importa em Softwares e licenças.',
    rotuloProntas: 'equipamento(s)',
  },
};

const SELO_SITUACAO = {
  pronta: ['selo-ok', 'Entra'],
  duplicada: ['selo-info', 'Duplicada — pula'],
  erro: ['selo-problema', 'Erro — não entra'],
} as const;

interface Resultado {
  criados: number;
  falhas: { numero: number; resumo: string; erro: string }[];
  equipamentos: Asset[];
}

export const ImportarCadastros: React.FC<{
  tipo: TipoImportacao;
  onFechar: () => void;
  /** Equipamentos criados, para imprimir as etiquetas QR em lote */
  onEtiquetas?: (equipamentos: Asset[]) => void;
}> = ({ tipo, onFechar, onEtiquetas }) => {
  const { employees, departments, assets, fornecedores, settings, cadastrarColaborador, cadastrarAtivo } = useApp();
  const [arquivo, setArquivo] = useState('');
  const [plano, setPlano] = useState<PlanoImportacao<PessoaImportada | EquipamentoImportado> | null>(null);
  const [erro, setErro] = useState('');
  const [gravando, setGravando] = useState(false);
  const [progresso, setProgresso] = useState(0);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const texto = TEXTO[tipo];
  const contagem = plano ? contarPlano(plano.linhas) : { prontas: 0, duplicadas: 0, erros: 0 };

  const baixarModelo = () =>
    tipo === 'pessoas'
      ? baixarCsv(texto.modelo, paraCsv([...COLUNAS_PESSOAS], MODELO_PESSOAS))
      : baixarCsv(texto.modelo, paraCsv([...COLUNAS_EQUIPAMENTOS], MODELO_EQUIPAMENTOS));

  const planejar = (tabela: TabelaLida) =>
    tipo === 'pessoas'
      ? planejarPessoas(tabela, { employees, departments })
      : planejarEquipamentos(tabela, { assets, employees, departments, fornecedores, padraoTag: settings.padraoTag });

  const lerArquivo = async (f?: File) => {
    if (!f) return;
    setArquivo(f.name);
    setErro('');
    setPlano(null);
    setResultado(null);
    try {
      let tabela: TabelaLida;
      if (/\.xlsx$/i.test(f.name)) {
        // Leitor de Excel só carrega quando alguém importa .xlsx
        const { default: readXlsxFile } = await import('read-excel-file/browser');
        // worker: false — a CSP do site não libera worker de blob; planilha de cadastro lê na tela mesmo
        const abas = await readXlsxFile(f, { worker: false });
        if (!abas.length) throw new Error('A planilha não tem nenhuma aba com dados.');
        tabela = tabelaDeMatriz(abas[0].data);
      } else if (/\.(csv|txt)$/i.test(f.name)) {
        tabela = tabelaDeCsv(await f.text());
      } else {
        throw new Error('Arquivo não aceito: envie CSV ou Excel (.xlsx).');
      }
      const p = planejar(tabela);
      if (p.erroArquivo) setErro(p.erroArquivo);
      else if (!p.linhas.length) setErro('A planilha só tem o cabeçalho: nenhuma linha para importar.');
      else setPlano(p);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível ler o arquivo.');
    }
  };

  const gravar = async () => {
    if (!plano || gravando) return;
    setGravando(true);
    setErro('');
    const falhas: Resultado['falhas'] = [];
    const equipamentos: Asset[] = [];
    let criados = 0;
    let feitas = 0;
    setProgresso(0);

    if (tipo === 'pessoas') {
      const idPorEmail = new Map(employees.map((e) => [e.email.trim().toLowerCase(), e.id]));
      for (const l of ordemDeGravacaoPessoas(plano.linhas as LinhaPlanejada<PessoaImportada>[])) {
        const { gestorEmail, ...dados } = l.dados!;
        const { colaborador, erro: falha } = await cadastrarColaborador({
          ...dados,
          gestorId: gestorEmail ? idPorEmail.get(gestorEmail) : undefined,
        });
        if (colaborador) {
          criados++;
          idPorEmail.set(colaborador.email.toLowerCase(), colaborador.id);
        } else {
          falhas.push({ numero: l.numero, resumo: l.resumo, erro: falha || 'erro desconhecido' });
        }
        setProgresso(++feitas);
      }
    } else {
      for (const l of plano.linhas as LinhaPlanejada<EquipamentoImportado>[]) {
        if (l.situacao !== 'pronta' || !l.dados) continue;
        const { custodianteEmail: _email, ...dados } = l.dados;
        const { item, erro: falha } = await cadastrarAtivo(dados);
        if (item) {
          criados++;
          equipamentos.push(item);
        } else {
          falhas.push({ numero: l.numero, resumo: l.resumo, erro: falha || 'erro desconhecido' });
        }
        setProgresso(++feitas);
      }
    }
    setGravando(false);
    setResultado({ criados, falhas, equipamentos });
  };

  return (
    <Janela
      titulo={texto.titulo}
      subtitulo={texto.subtitulo}
      icone={<Upload className="ico" />}
      tamanho="g"
      noCaminho={false}
      // Gravando: fechar não interrompe, só esconderia o resultado
      onFechar={() => !gravando && onFechar()}
      rodape={
        resultado ? (
          <>
            {tipo === 'equipamentos' && resultado.equipamentos.length > 0 && onEtiquetas && (
              <button
                type="button"
                onClick={() => onEtiquetas(resultado.equipamentos)}
                className="btn btn-secundario"
              >
                <Printer /> Etiquetas QR dos importados ({resultado.equipamentos.length})
              </button>
            )}
            <button type="button" onClick={onFechar} className="btn btn-primario">
              Concluir
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={onFechar} disabled={gravando} className="btn btn-secundario">
              Cancelar
            </button>
            <button
              type="button"
              disabled={!contagem.prontas || gravando}
              onClick={() => void gravar()}
              className="btn btn-primario"
            >
              {gravando
                ? `Importando… ${progresso} de ${contagem.prontas}`
                : `Importar ${contagem.prontas || ''} ${contagem.prontas ? texto.rotuloProntas : ''}`.trim()}
            </button>
          </>
        )
      }
    >
      {resultado ? (
        <div className="space-y-3">
          <p className="text-slate-800">
            {resultado.criados} {texto.rotuloProntas} importado(s)
            {contagem.duplicadas ? `, ${contagem.duplicadas === 1 ? '1 duplicado pulado' : `${contagem.duplicadas} duplicados pulados`}` : ''}
            {contagem.erros ? `, ${plural(contagem.erros, 'linha')} com erro fora` : ''}.
          </p>
          {tipo === 'pessoas' && resultado.criados > 0 && (
            <p className="texto-aux">
              Quem for da equipe (T.I., RH, Compras) ainda precisa de perfil e login em Administração › Pessoas e acessos
              ("Criar acesso").
            </p>
          )}
          {resultado.falhas.length > 0 && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              <p className="font-semibold">Não foi possível gravar:</p>
              <ul className="list-disc pl-5">
                {resultado.falhas.map((f) => (
                  <li key={f.numero}>
                    Linha {f.numero} · {f.resumo}: {f.erro}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[16rem] flex-1">
              <label htmlFor={`importar-${tipo}`} className="rotulo">
                Arquivo CSV ou Excel (.xlsx)
              </label>
              <input
                id={`importar-${tipo}`}
                type="file"
                accept=".csv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(e) => {
                  void lerArquivo(e.target.files?.[0]);
                  e.target.value = '';
                }}
                className="campo"
              />
            </div>
            <button type="button" onClick={baixarModelo} className="btn btn-secundario">
              <Download /> Baixar modelo CSV
            </button>
          </div>
          <p className="ajuda">{texto.ajuda}</p>
          {arquivo && !erro && plano && (
            <p className="texto-aux" role="status">
              {arquivo}: {contagem.prontas} pronta(s) para entrar, {contagem.duplicadas} duplicada(s) que pulam,{' '}
              {contagem.erros} com erro. Confira a prévia — nada foi gravado ainda.
            </p>
          )}
          {plano && (
            <div className="cartao-tabela max-h-96 overflow-y-auto">
              <table className="tabela tabela-cartoes">
                <thead>
                  <tr>
                    <th className="num">Linha</th>
                    <th>{tipo === 'pessoas' ? 'Pessoa' : 'Equipamento'}</th>
                    <th>Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {plano.linhas.map((l) => (
                    <tr key={l.numero}>
                      <td data-label="Linha" className="num">
                        {l.numero}
                      </td>
                      <td data-label={tipo === 'pessoas' ? 'Pessoa' : 'Equipamento'}>
                        <span className="font-semibold text-slate-900">{l.resumo}</span>
                        {l.motivo && <span className="block texto-aux">{l.motivo}</span>}
                        {l.aviso && <span className="block text-amber-800">{l.aviso}</span>}
                      </td>
                      <td data-label="Situação">
                        <span className={`selo ${SELO_SITUACAO[l.situacao][0]}`}>{SELO_SITUACAO[l.situacao][1]}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {erro && (
            <p role="alert" className="erro">
              {erro}
            </p>
          )}
        </div>
      )}
    </Janela>
  );
};
