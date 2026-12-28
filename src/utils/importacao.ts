// Lote 2 · Frente A — importação em lote de pessoas e equipamentos (CSV e
// Excel .xlsx), com prévia antes de gravar.
//
// Regras (decisões do dono, 18/12/2026):
// - Mesmo caminho e mesma validação do cadastro manual: quem grava é
//   cadastrarColaborador/cadastrarAtivo (AppContext); aqui só se planeja,
//   com os mesmos obrigatórios e padrões dos formulários (pessoa entra
//   ativa e como colaborador; equipamento entra no estoque ou entregue,
//   tag sugerida pelo padrão da empresa, garantia = aquisição + 12 meses).
// - Erro por linha não descarta o resto: cada linha sai pronta, duplicada
//   ou com erro, com o motivo, e só as prontas gravam.
// - Duplicado pula e é listado, nunca sobrescreve: e-mail/matrícula da
//   pessoa e patrimônio/série do equipamento (unicidade existente no banco
//   e na tela, erroDuplicadoAtivo) conferem contra o cadastro e contra as
//   linhas anteriores do próprio arquivo.
// - Setor é identificado pelo CÓDIGO (identidade desde o Lote 1); o nome
//   exato só resolve quando é único, e a prévia mostra o setor achado.
// - Pessoa importada entra na base oficial (ativa) sem perfil de equipe e
//   sem login: perfil e acesso continuam em Pessoas e acessos, então o
//   item Equipe da configuração inicial não fecha só com a importação.
import type { Asset, Department, Employee, Fornecedor } from '../types/index.ts';
import { CATEGORIAS_ATIVO, TIPOS_EQUIPAMENTO, type CategoriaEquipamento } from './categoriasAtivo.ts';
import { CHAVE, CHAVE_PROPRIEDADE, ehSmartphone, garantiaSugerida, nomeSugerido, serieOpcional, soSugerido, temNomeMaquina } from './especificacoes.ts';
import { isoLocal } from './formatters.ts';
import { lerCsv } from './importarLicencas.ts';
import { avisoSegundoAtivo } from './inventario.ts';
import { erroDuplicadoAtivo, padraoValido, proximaTag, tagsPeloPadrao, type PadraoTag } from './patrimonio.ts';
import { pessoaDaBase } from './pessoas.ts';
import { codigoSetor } from './setores.ts';

// ---------------------------------------------------------------------------
// Leitura da tabela (CSV ou células do .xlsx) → linhas com cabeçalho normalizado
// ---------------------------------------------------------------------------

export type CelulaPlanilha = string | number | boolean | Date | null | undefined;

export interface LinhaTabela {
  /** Número da linha no arquivo (cabeçalho = 1), para a pessoa achar no Excel */
  numero: number;
  valores: Record<string, string>;
}

export interface TabelaLida {
  colunas: string[];
  linhas: LinhaTabela[];
}

const semAcento = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase();

/** Nome de coluna comparável: "Setor (código)" e "setor_codigo" viram o mesmo */
export const chaveColuna = (s: string) => semAcento(s).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

/** Célula do .xlsx/CSV como texto: data vira AAAA-MM-DD, número perde o ".0" */
export function celulaTexto(v: CelulaPlanilha): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return '';
    // O Excel guarda a data sem fuso; o leitor entrega em UTC. Ler em UTC
    // evita a data andar um dia para trás no fuso do Brasil.
    const p = (n: number) => String(n).padStart(2, '0');
    return `${v.getUTCFullYear()}-${p(v.getUTCMonth() + 1)}-${p(v.getUTCDate())}`;
  }
  if (typeof v === 'boolean') return v ? 'sim' : 'não';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  return v.trim();
}

/** Matriz (CSV já lido ou aba do .xlsx) → tabela; a 1ª linha com texto é o cabeçalho */
export function tabelaDeMatriz(matriz: CelulaPlanilha[][]): TabelaLida {
  const textos = matriz.map((l) => l.map(celulaTexto));
  const iCab = textos.findIndex((l) => l.some((c) => c !== ''));
  if (iCab < 0) return { colunas: [], linhas: [] };
  const colunas = textos[iCab].map(chaveColuna);
  const linhas: LinhaTabela[] = [];
  for (let i = iCab + 1; i < textos.length; i++) {
    if (!textos[i].some((c) => c !== '')) continue;
    const valores: Record<string, string> = {};
    colunas.forEach((c, j) => {
      if (c && valores[c] === undefined) valores[c] = textos[i][j] || '';
    });
    linhas.push({ numero: i + 1, valores });
  }
  return { colunas: colunas.filter(Boolean), linhas };
}

/** CSV (separador ; ou ,, com aspas e BOM) — o mesmo leitor das licenças */
export const tabelaDeCsv = (texto: string): TabelaLida => tabelaDeMatriz(lerCsv(texto));

/** Valor da linha pelo primeiro apelido de coluna que existir */
const campo = (l: LinhaTabela, ...apelidos: string[]): string => {
  for (const a of apelidos) {
    const v = l.valores[a];
    if (v !== undefined && v.trim() !== '') return v.trim();
  }
  return '';
};

const temColuna = (t: TabelaLida, ...apelidos: string[]) => apelidos.some((a) => t.colunas.includes(a));

/**
 * Data da planilha → AAAA-MM-DD: aceita AAAA-MM-DD, DD/MM/AAAA, DD-MM-AAAA e
 * o número de série do Excel (célula de data sem formato). Data que não
 * existe no calendário (31/02) devolve null; campo vazio, undefined.
 */
export function dataDaPlanilha(s: string): string | null | undefined {
  const t = s.trim();
  if (!t) return undefined;
  const valida = (a: number, m: number, d: number): string | null => {
    const dt = new Date(Date.UTC(a, m - 1, d));
    if (dt.getUTCFullYear() !== a || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
    return `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (m) return valida(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(t);
  if (m) return valida(Number(m[3]), Number(m[2]), Number(m[1]));
  if (/^\d{5}(\.\d+)?$/.test(t)) {
    // Série do Excel: dias desde 30/12/1899
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(t)) * 86400000);
    return valida(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  return null;
}

/** Valor em reais da planilha: "1.234,56", "1234.56", "R$ 1.234,56" ou número */
export function valorDaPlanilha(s: string): number | null | undefined {
  const t = s.trim().replace(/^R\$\s*/i, '');
  if (!t) return undefined;
  const n = /,\d{1,2}$/.test(t) ? Number(t.replace(/\./g, '').replace(',', '.')) : Number(t.replace(/\s/g, ''));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

const simDaPlanilha = (s: string): boolean | null | undefined => {
  const t = semAcento(s);
  if (!t) return undefined;
  if (['sim', 's', 'true', '1', 'x', 'verdadeiro'].includes(t)) return true;
  if (['nao', 'n', 'false', '0', 'falso'].includes(t)) return false;
  return null;
};

// ---------------------------------------------------------------------------
// Resultado do planejamento (a prévia)
// ---------------------------------------------------------------------------

export type SituacaoLinhaImportacao = 'pronta' | 'duplicada' | 'erro';

export interface LinhaPlanejada<T> {
  numero: number;
  situacao: SituacaoLinhaImportacao;
  /** Por que pulou (duplicada) ou não entra (erro) */
  motivo?: string;
  /** Aviso que não impede gravar (ex.: pessoa já tem um computador) */
  aviso?: string;
  /** Resumo de uma linha para a prévia */
  resumo: string;
  dados?: T;
}

export interface PlanoImportacao<T> {
  linhas: LinhaPlanejada<T>[];
  /** Erro do arquivo inteiro (sem cabeçalho/coluna obrigatória): nada entra */
  erroArquivo?: string;
}

const resumoPlano = <T,>(linhas: LinhaPlanejada<T>[]) => ({
  prontas: linhas.filter((l) => l.situacao === 'pronta').length,
  duplicadas: linhas.filter((l) => l.situacao === 'duplicada').length,
  erros: linhas.filter((l) => l.situacao === 'erro').length,
});
export { resumoPlano as contarPlano };

/** Setor pelo código (identidade) ou, sem código, pelo nome exato único */
function resolverSetor(
  departments: Department[],
  texto: string
): { setor?: Department; erro?: string } {
  const t = texto.trim();
  if (!t) return {};
  const porCodigo = departments.find((d) => codigoSetor(d.codigo) === codigoSetor(t));
  if (porCodigo) {
    return porCodigo.ativo ? { setor: porCodigo } : { erro: `o setor ${porCodigo.nome} (${porCodigo.codigo}) está inativo` };
  }
  const porNome = departments.filter((d) => semAcento(d.nome) === semAcento(t));
  if (porNome.length === 1) {
    return porNome[0].ativo
      ? { setor: porNome[0] }
      : { erro: `o setor ${porNome[0].nome} (${porNome[0].codigo}) está inativo` };
  }
  if (porNome.length > 1) return { erro: `há mais de um setor chamado "${t}": use o código do setor` };
  return { erro: `setor "${t}" não existe: confira o código em Empresa e configurações › Setores` };
}

// ---------------------------------------------------------------------------
// Pessoas
// ---------------------------------------------------------------------------

/** Pessoa pronta para cadastrarColaborador; o gestor liga pelo e-mail na gravação */
export type PessoaImportada = Omit<Employee, 'id'> & { gestorEmail?: string };

export const COLUNAS_PESSOAS = [
  'nome',
  'email',
  'cargo',
  'setor_codigo',
  'matricula',
  'gestor_email',
  'data_admissao',
  'telefone',
] as const;

/** Modelo para baixar: cabeçalho + 2 exemplos (setores que já nascem na empresa) */
export const MODELO_PESSOAS: (string | number | undefined)[][] = [
  ['Ana Clara Ribeiro', 'ana.ribeiro@empresa.com.br', 'Analista de Suporte', 'TI', '', '', '02/01/2026', '(16) 99999-0000'],
  ['Bruno Santos', 'bruno.santos@empresa.com.br', 'Assistente Administrativo', 'ADM', '1007', 'ana.ribeiro@empresa.com.br', '', ''],
];

const APELIDOS_PESSOA = {
  nome: ['nome', 'nome_completo', 'colaborador', 'funcionario'],
  email: ['email', 'e_mail', 'email_corporativo', 'correio'],
  cargo: ['cargo', 'funcao', 'cargo_funcao'],
  setor: ['setor_codigo', 'codigo_setor', 'codigo_do_setor', 'setor'],
  matricula: ['matricula', 'registro'],
  gestor: ['gestor_email', 'email_gestor', 'email_do_gestor', 'gestor'],
  admissao: ['data_admissao', 'admissao', 'data_de_admissao'],
  telefone: ['telefone', 'ramal', 'telefone_ramal', 'celular'],
} as const;

const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Planeja a importação de pessoas contra o cadastro atual. Duplicado
 * (e-mail ou matrícula, no cadastro ou em linha anterior pronta) pula;
 * obrigatório faltando, e-mail inválido, setor desconhecido/inativo, data
 * inválida e gestor que não existe (nem no cadastro nem no arquivo) são
 * erro da linha. Matrícula vazia ganha a próxima livre, como no manual.
 */
export function planejarPessoas(
  tabela: TabelaLida,
  atual: { employees: Employee[]; departments: Department[]; hoje?: string }
): PlanoImportacao<PessoaImportada> {
  const faltamColunas = (['nome', 'email', 'cargo', 'setor'] as const).filter(
    (c) => !temColuna(tabela, ...APELIDOS_PESSOA[c])
  );
  if (!tabela.colunas.length || faltamColunas.length) {
    return {
      linhas: [],
      erroArquivo: `Não achei as colunas obrigatórias (${faltamColunas.join(', ') || 'nome, email, cargo, setor_codigo'}). Baixe o modelo, preencha sem trocar o cabeçalho e tente de novo.`,
    };
  }
  const hoje = atual.hoje || isoLocal(new Date());
  const emailsCadastro = new Map(atual.employees.map((e) => [e.email.trim().toLowerCase(), e]));
  const matriculasCadastro = new Set(atual.employees.map((e) => e.matricula.trim()).filter(Boolean));
  const emailsProntos = new Map<string, number>();
  const matriculasProntas = new Set<string>();
  // Próxima matrícula como no manual (NX-1000 + quantidade + 1), pulando as usadas
  let proximaMatricula = 1000 + atual.employees.length + 1;
  const matriculaLivre = () => {
    let m = `NX-${proximaMatricula}`;
    while (matriculasCadastro.has(m) || matriculasProntas.has(m)) m = `NX-${++proximaMatricula}`;
    proximaMatricula++;
    return m;
  };

  const linhas: LinhaPlanejada<PessoaImportada>[] = tabela.linhas.map((l) => {
    const nome = campo(l, ...APELIDOS_PESSOA.nome);
    const email = campo(l, ...APELIDOS_PESSOA.email).toLowerCase();
    const cargo = campo(l, ...APELIDOS_PESSOA.cargo);
    const setorTexto = campo(l, ...APELIDOS_PESSOA.setor);
    const resumo = [nome || '(sem nome)', email, cargo].filter(Boolean).join(' · ');
    const erro = (motivo: string): LinhaPlanejada<PessoaImportada> => ({ numero: l.numero, situacao: 'erro', motivo, resumo });
    const duplicada = (motivo: string): LinhaPlanejada<PessoaImportada> => ({
      numero: l.numero,
      situacao: 'duplicada',
      motivo,
      resumo,
    });

    if (!nome) return erro('falta o nome');
    if (!email) return erro('falta o e-mail');
    if (!EMAIL_OK.test(email)) return erro(`e-mail inválido: "${email}"`);
    if (!cargo) return erro('falta o cargo');
    if (!setorTexto) return erro('falta o código do setor');
    const { setor, erro: erroSetor } = resolverSetor(atual.departments, setorTexto);
    if (!setor) return erro(erroSetor || `setor "${setorTexto}" não existe`);

    const admissao = dataDaPlanilha(campo(l, ...APELIDOS_PESSOA.admissao));
    if (admissao === null) return erro(`data de admissão inválida: "${campo(l, ...APELIDOS_PESSOA.admissao)}" (use DD/MM/AAAA)`);

    const jaNoCadastro = emailsCadastro.get(email);
    if (jaNoCadastro) {
      return duplicada(
        `e-mail já cadastrado para ${jaNoCadastro.nome}${jaNoCadastro.status === 'desligado' ? ' (desligada: reative pela ficha, a importação não sobrescreve)' : ''}`
      );
    }
    if (emailsProntos.has(email)) return duplicada(`e-mail repetido no arquivo (linha ${emailsProntos.get(email)})`);

    const matriculaPedida = campo(l, ...APELIDOS_PESSOA.matricula);
    if (matriculaPedida && (matriculasCadastro.has(matriculaPedida) || matriculasProntas.has(matriculaPedida))) {
      return duplicada(`matrícula ${matriculaPedida} já está em uso`);
    }
    const matricula = matriculaPedida || matriculaLivre();
    emailsProntos.set(email, l.numero);
    matriculasProntas.add(matricula);

    const gestorEmail = campo(l, ...APELIDOS_PESSOA.gestor).toLowerCase() || undefined;
    return {
      numero: l.numero,
      situacao: 'pronta' as const,
      resumo: `${nome} · ${cargo} · ${setor.nome} (${setor.codigo})`,
      dados: {
        nome,
        email,
        cargo,
        setorId: setor.id,
        matricula,
        // Toda pessoa nova entra ativa e como colaborador, igual ao manual;
        // perfil de equipe e login são depois, em Pessoas e acessos
        status: 'ativo' as const,
        role: 'colaborador' as const,
        tipoVinculo: 'colaborador' as const,
        dataAdmissao: admissao || hoje,
        telefone: campo(l, ...APELIDOS_PESSOA.telefone) || undefined,
        gestorEmail,
      },
    };
  });

  // Gestor: precisa existir no cadastro (ativo) ou entrar neste arquivo, e
  // não pode formar ciclo (A gestor de B, B gestor de A)
  const prontasPorEmail = new Map(
    linhas.filter((l) => l.situacao === 'pronta' && l.dados).map((l) => [l.dados!.email, l])
  );
  for (const l of linhas) {
    if (l.situacao !== 'pronta' || !l.dados?.gestorEmail) continue;
    const g = l.dados.gestorEmail;
    const noCadastro = emailsCadastro.get(g);
    if (g === l.dados.email) {
      l.situacao = 'erro';
      l.motivo = 'a pessoa não pode ser gestora de si mesma';
      l.dados = undefined;
    } else if (noCadastro && !pessoaDaBase(noCadastro)) {
      l.situacao = 'erro';
      l.motivo = `gestor ${noCadastro.nome} não está ativo na empresa`;
      l.dados = undefined;
    } else if (!noCadastro && !prontasPorEmail.has(g)) {
      l.situacao = 'erro';
      l.motivo = `gestor ${g} não está no cadastro nem neste arquivo`;
      l.dados = undefined;
    }
  }
  // Ciclo entre linhas do arquivo: quem está no ciclo vira erro, o resto entra
  for (const l of linhas) {
    if (l.situacao !== 'pronta' || !l.dados?.gestorEmail) continue;
    const vistos = new Set<string>([l.dados.email]);
    let atualEmail: string | undefined = l.dados.gestorEmail;
    while (atualEmail && prontasPorEmail.has(atualEmail)) {
      if (vistos.has(atualEmail)) {
        l.situacao = 'erro';
        l.motivo = 'ciclo de gestores no arquivo (uma pessoa é gestora da outra, em círculo)';
        l.dados = undefined;
        break;
      }
      vistos.add(atualEmail);
      atualEmail = prontasPorEmail.get(atualEmail)?.dados?.gestorEmail;
    }
  }
  // Quem tinha como gestor uma linha que virou erro também não entra
  let mudou = true;
  while (mudou) {
    mudou = false;
    for (const l of linhas) {
      if (l.situacao !== 'pronta' || !l.dados?.gestorEmail) continue;
      const g = l.dados.gestorEmail;
      if (!emailsCadastro.has(g) && prontasPorEmail.get(g)?.situacao !== 'pronta') {
        l.situacao = 'erro';
        l.motivo = `gestor ${g} não entra nesta importação (veja a linha dele)`;
        l.dados = undefined;
        mudou = true;
      }
    }
  }
  return { linhas };
}

/**
 * Ordem de gravação das pessoas prontas: gestor antes de quem ele lidera,
 * para o gestorId já existir quando a pessoa é cadastrada (mesmo caminho
 * do manual, sem segunda passada de edição).
 */
export function ordemDeGravacaoPessoas(linhas: LinhaPlanejada<PessoaImportada>[]): LinhaPlanejada<PessoaImportada>[] {
  const prontas = linhas.filter((l) => l.situacao === 'pronta' && l.dados);
  const porEmail = new Map(prontas.map((l) => [l.dados!.email, l]));
  const ordem: LinhaPlanejada<PessoaImportada>[] = [];
  const feitas = new Set<string>();
  const visitar = (l: LinhaPlanejada<PessoaImportada>) => {
    if (feitas.has(l.dados!.email)) return;
    feitas.add(l.dados!.email);
    const gestor = l.dados!.gestorEmail ? porEmail.get(l.dados!.gestorEmail) : undefined;
    if (gestor) visitar(gestor);
    ordem.push(l);
  };
  prontas.forEach(visitar);
  return ordem;
}

// ---------------------------------------------------------------------------
// Equipamentos
// ---------------------------------------------------------------------------

/** Equipamento pronto para cadastrarAtivo; o custodiante liga pelo e-mail na gravação */
export type EquipamentoImportado = Omit<Asset, 'id'> & { custodianteEmail?: string };

export const COLUNAS_EQUIPAMENTOS = [
  'patrimonio',
  'tipo',
  'categoria',
  'marca',
  'modelo',
  'numero_serie',
  'nome',
  'setor_codigo',
  'responsavel_email',
  'local',
  'uso_geral',
  'valor_compra',
  'data_aquisicao',
  'data_garantia',
  'fornecedor',
  'numero_nf',
  'sistema_operacional',
  'observacoes',
] as const;

/** Modelo para baixar: patrimônio vazio = o sistema sugere a próxima tag */
export const MODELO_EQUIPAMENTOS: (string | number | undefined)[][] = [
  ['', 'Notebook', 'Computadores', 'Dell', 'Latitude 5430', 'ABC1234567', '', 'TI', 'ana.ribeiro@empresa.com.br', '', 'não', '4500,00', '10/01/2026', '', 'Loja de Informática', '12345', '', ''],
  ['', 'Monitor', 'Periféricos', 'LG', '24MP400', 'XYZ987654', '', 'ADM', '', 'Estoque de T.I.', 'não', '899,90', '', '', '', '', '', ''],
  ['', 'TV', 'Infraestrutura', 'Samsung', 'Crystal 55', 'TV5550001', '', 'ADM', '', 'Sala de reunião 2', 'sim', '2799,00', '', '', '', '', '', ''],
];

const APELIDOS_EQUIPAMENTO = {
  patrimonio: ['patrimonio', 'tag', 'patrimonio_tag', 'codigo_patrimonio'],
  tipo: ['tipo', 'tipo_equipamento', 'tipo_de_equipamento'],
  categoria: ['categoria'],
  marca: ['marca', 'fabricante'],
  modelo: ['modelo'],
  serie: ['numero_serie', 'numero_de_serie', 'serie', 'serial', 'serial_number'],
  nome: ['nome', 'descricao', 'equipamento'],
  setor: ['setor_codigo', 'codigo_setor', 'codigo_do_setor', 'setor'],
  responsavel: ['responsavel_email', 'email_responsavel', 'custodiante_email', 'com_quem_email', 'responsavel'],
  local: ['local', 'localizacao', 'localizacao_fisica', 'onde_fica'],
  usoGeral: ['uso_geral', 'uso_comum'],
  valor: ['valor_compra', 'valor_de_compra', 'valor', 'preco'],
  aquisicao: ['data_aquisicao', 'data_de_aquisicao', 'aquisicao', 'data_compra', 'data_da_compra'],
  garantia: ['data_garantia', 'garantia', 'fim_garantia', 'garantia_ate'],
  fornecedor: ['fornecedor'],
  nf: ['numero_nf', 'nf', 'nota_fiscal', 'numero_nota_fiscal'],
  so: ['sistema_operacional', 'so'],
  observacoes: ['observacoes', 'obs', 'observacao'],
} as const;

const CATEGORIA_POR_TEXTO: Record<string, CategoriaEquipamento> = {
  hardware: 'hardware',
  computadores: 'hardware',
  computador: 'hardware',
  telefonia: 'telefonia',
  celulares: 'telefonia',
  celulares_e_telefones: 'telefonia',
  periferico: 'periferico',
  perifericos: 'periferico',
  rede: 'rede',
  infraestrutura: 'rede',
  salas_e_tvs: 'rede',
  audiovisual: 'rede',
  impressao: 'rede',
};

const LOCAL_PADRAO = 'Estoque de T.I.';

/**
 * Planeja a importação de equipamentos contra o cadastro atual, com os
 * mesmos obrigatórios do formulário (tipo, marca, nome, patrimônio e
 * série — série só é opcional nos periféricos simples). Patrimônio vazio
 * ganha a próxima tag pelo padrão da empresa (ou pela maior tag + 1),
 * contando as linhas anteriores. Duplicado de patrimônio/série pula.
 */
export function planejarEquipamentos(
  tabela: TabelaLida,
  atual: {
    assets: Asset[];
    employees: Employee[];
    departments: Department[];
    fornecedores: Pick<Fornecedor, 'id' | 'nome' | 'ativo'>[];
    padraoTag?: PadraoTag | null;
    hoje?: string;
  }
): PlanoImportacao<EquipamentoImportado> {
  const faltamColunas = (['tipo', 'marca'] as const).filter((c) => !temColuna(tabela, ...APELIDOS_EQUIPAMENTO[c]));
  if (!tabela.colunas.length || faltamColunas.length) {
    return {
      linhas: [],
      erroArquivo: `Não achei as colunas obrigatórias (${faltamColunas.join(', ') || 'tipo, marca'}). Baixe o modelo, preencha sem trocar o cabeçalho e tente de novo.`,
    };
  }
  const hoje = atual.hoje || isoLocal(new Date());
  const padrao = padraoValido(atual.padraoTag) ? atual.padraoTag : null;
  // Setor padrão do manual: o da T.I. pelo nome, ou o primeiro cadastrado
  const setorPadrao =
    atual.departments.find((d) => /^(t\.?\s?i\.?|tecnologia)/i.test(d.nome.trim())) || atual.departments[0];
  // Pool de unicidade: cadastro + linhas prontas anteriores do arquivo
  const pool: Pick<Asset, 'id' | 'tag' | 'serialNumber'>[] = atual.assets.map((a) => ({
    id: a.id,
    tag: a.tag,
    serialNumber: a.serialNumber,
  }));
  // Linhas prontas anteriores, para o aviso do 2º item da mesma pessoa
  const planejados: Pick<Asset, 'id' | 'categoria' | 'nome' | 'tag' | 'custodianteId' | 'status' | 'customFields'>[] = [];

  const linhas: LinhaPlanejada<EquipamentoImportado>[] = tabela.linhas.map((l) => {
    const tipoTexto = campo(l, ...APELIDOS_EQUIPAMENTO.tipo);
    const marca = campo(l, ...APELIDOS_EQUIPAMENTO.marca);
    const modelo = campo(l, ...APELIDOS_EQUIPAMENTO.modelo);
    const resumoBase = [tipoTexto, marca, modelo].filter(Boolean).join(' ') || '(sem tipo/marca)';
    const erro = (motivo: string): LinhaPlanejada<EquipamentoImportado> => ({ numero: l.numero, situacao: 'erro', motivo, resumo: resumoBase });

    if (!tipoTexto) return erro('falta o tipo (ex.: Notebook, Monitor, Switch)');
    if (!marca) return erro('falta a marca');

    // Categoria: a da planilha, ou inferida do tipo quando ele é do catálogo
    const categoriaTexto = campo(l, ...APELIDOS_EQUIPAMENTO.categoria);
    let categoria: CategoriaEquipamento | undefined;
    if (categoriaTexto) {
      if (semAcento(categoriaTexto) === 'software') {
        return erro('software/licença não entra aqui: importe em Softwares e licenças');
      }
      categoria = CATEGORIA_POR_TEXTO[chaveColuna(categoriaTexto)];
      if (!categoria) {
        return erro(`categoria "${categoriaTexto}" não existe (use ${CATEGORIAS_ATIVO.map((c) => c.rotulo).join(', ')})`);
      }
    }
    const categoriasDoTipo = CATEGORIAS_ATIVO.map((c) => c.id).filter((id) =>
      TIPOS_EQUIPAMENTO[id].some((t) => semAcento(t) === semAcento(tipoTexto))
    );
    if (!categoria) {
      if (categoriasDoTipo.length === 1) categoria = categoriasDoTipo[0];
      else return erro(`não sei a categoria do tipo "${tipoTexto}": preencha a coluna categoria`);
    } else if (categoriasDoTipo.length && !categoriasDoTipo.includes(categoria)) {
      const dona = CATEGORIAS_ATIVO.find((c) => c.id === categoriasDoTipo[0]);
      return erro(`o tipo "${tipoTexto}" é de ${dona?.rotulo}, não da categoria informada`);
    }
    // Tipo do catálogo entra com a grafia do catálogo; tipo livre entra como veio (o "Outro" do manual)
    const tipo = TIPOS_EQUIPAMENTO[categoria].find((t) => semAcento(t) === semAcento(tipoTexto)) || tipoTexto;
    const nome = campo(l, ...APELIDOS_EQUIPAMENTO.nome) || nomeSugerido({ tipo, marca, modelo });
    if (!nome) return erro('falta o nome');

    const serie = campo(l, ...APELIDOS_EQUIPAMENTO.serie);
    if (!serie && !serieOpcional(categoria, tipo)) return erro('falta o número de série');

    const setorTexto = campo(l, ...APELIDOS_EQUIPAMENTO.setor);
    const { setor, erro: erroSetor } = resolverSetor(atual.departments, setorTexto);
    if (setorTexto && !setor) return erro(erroSetor || `setor "${setorTexto}" não existe`);
    const setorId = (setor || setorPadrao)?.id || '';

    const usoGeralPedido = simDaPlanilha(campo(l, ...APELIDOS_EQUIPAMENTO.usoGeral));
    if (usoGeralPedido === null) return erro(`uso_geral deve ser sim ou não (veio "${campo(l, ...APELIDOS_EQUIPAMENTO.usoGeral)}")`);
    // Infraestrutura nasce de uso geral no manual; a planilha pode dizer o contrário
    const usoGeral = usoGeralPedido ?? categoria === 'rede';
    const responsavelEmail = campo(l, ...APELIDOS_EQUIPAMENTO.responsavel).toLowerCase() || undefined;
    const local = campo(l, ...APELIDOS_EQUIPAMENTO.local);
    if (usoGeral && responsavelEmail) return erro('equipamento de uso geral fica num local, não com uma pessoa: tire o responsável ou o uso_geral');
    if (usoGeral && !local) return erro('equipamento de uso geral precisa do local (ex.: Sala de reunião 2)');

    let custodiante: Employee | undefined;
    if (responsavelEmail) {
      if (!EMAIL_OK.test(responsavelEmail)) return erro(`e-mail do responsável inválido: "${responsavelEmail}"`);
      custodiante = atual.employees.find((e) => e.email.trim().toLowerCase() === responsavelEmail);
      if (!custodiante) return erro(`responsável ${responsavelEmail} não está cadastrado: importe as pessoas antes`);
      if (!pessoaDaBase(custodiante)) return erro(`responsável ${custodiante.nome} não está ativo na empresa`);
    }

    const valor = valorDaPlanilha(campo(l, ...APELIDOS_EQUIPAMENTO.valor));
    if (valor === null) return erro(`valor de compra inválido: "${campo(l, ...APELIDOS_EQUIPAMENTO.valor)}"`);
    const aquisicao = dataDaPlanilha(campo(l, ...APELIDOS_EQUIPAMENTO.aquisicao));
    if (aquisicao === null) return erro(`data de aquisição inválida: "${campo(l, ...APELIDOS_EQUIPAMENTO.aquisicao)}" (use DD/MM/AAAA)`);
    const garantia = dataDaPlanilha(campo(l, ...APELIDOS_EQUIPAMENTO.garantia));
    if (garantia === null) return erro(`data de garantia inválida: "${campo(l, ...APELIDOS_EQUIPAMENTO.garantia)}" (use DD/MM/AAAA)`);
    // Sem data na planilha, fica em branco (como no cadastro manual): não entra no valor contábil
    const dataAquisicao = aquisicao || '';

    const tagPedida = campo(l, ...APELIDOS_EQUIPAMENTO.patrimonio);
    const tag = tagPedida || (padrao ? tagsPeloPadrao(pool, padrao, tipo, 1)[0] : proximaTag(pool));
    const duplicado = erroDuplicadoAtivo(pool, tag, serie);
    if (duplicado) {
      return { numero: l.numero, situacao: 'duplicada', motivo: duplicado.replace(/^Duplicado: /, ''), resumo: `${tag} · ${nome}` };
    }
    pool.push({ id: `linha-${l.numero}`, tag, serialNumber: serie });

    const fornecedorTexto = campo(l, ...APELIDOS_EQUIPAMENTO.fornecedor);
    const fornecedor = fornecedorTexto
      ? atual.fornecedores.find((f) => f.ativo && semAcento(f.nome) === semAcento(fornecedorTexto))
      : undefined;
    const soTexto = campo(l, ...APELIDOS_EQUIPAMENTO.so);
    const temSo = categoria === 'hardware' || ehSmartphone(categoria, tipo);
    const customFields: Record<string, string> = {
      [CHAVE.tipo]: tipo,
      [CHAVE_PROPRIEDADE]: 'Próprio',
      ...(temNomeMaquina(categoria, tipo, nome) ? { [CHAVE.nomeMaquina]: tag } : {}),
    };
    const aviso =
      [
        !dataAquisicao && 'Sem data de compra: fica fora do valor contábil até ser informada.',
        custodiante && avisoSegundoAtivo({ id: '', categoria, nome, customFields }, custodiante.id, [...atual.assets, ...planejados]),
      ]
        .filter(Boolean)
        .join(' ') || undefined;
    planejados.push({
      id: `linha-${l.numero}`,
      categoria,
      nome,
      tag,
      custodianteId: custodiante?.id,
      status: usoGeral || custodiante ? 'em_uso' : 'disponivel',
      customFields,
    });

    return {
      numero: l.numero,
      situacao: 'pronta' as const,
      aviso,
      resumo: `${tag} · ${nome}${custodiante ? ` → ${custodiante.nome}` : usoGeral ? ` · ${local}` : ' · Estoque de T.I.'}`,
      dados: {
        tag,
        nome,
        categoria,
        marca,
        modelo,
        serialNumber: serie,
        localizacaoFisica: custodiante ? `Home Office / Em posse de ${custodiante.nome}` : local || LOCAL_PADRAO,
        setorId,
        custodianteId: custodiante?.id,
        custodianteEmail: responsavelEmail,
        usoGeral: usoGeral || undefined,
        status: usoGeral || custodiante ? ('em_uso' as const) : ('disponivel' as const),
        dataEntregaAtual: custodiante ? hoje : undefined,
        sistemaOperacional: temSo ? soTexto || soSugerido(categoria, tipo, marca) || undefined : undefined,
        fiscal: {
          numeroNF: campo(l, ...APELIDOS_EQUIPAMENTO.nf),
          chaveAcesso44: '',
          valorCompra: valor || 0,
          fornecedor: fornecedor?.nome || fornecedorTexto,
          dataAquisicao,
          dataGarantia: garantia || garantiaSugerida(dataAquisicao),
        },
        fornecedorId: fornecedor?.id,
        customFields,
        observacoes: campo(l, ...APELIDOS_EQUIPAMENTO.observacoes) || undefined,
        historicoCustodia: custodiante
          ? [
              {
                id: `cust-importacao-${l.numero}`,
                colaboradorId: custodiante.id,
                colaboradorNome: custodiante.nome,
                dataEntrega: hoje,
                observacoes: 'Entrega registrada na importação de equipamentos',
              },
            ]
          : [],
        historicoManutencao: [],
      },
    };
  });
  return { linhas };
}
