// Lote 2 · Frente A — Configuração inicial (cartão do Início) e boas-vindas.
// Fonte única dos itens, da ordem e da contagem: o cartão e os testes passam
// por aqui, nenhuma tela conta por conta própria.
//
// Ordem lógica (cada passo depende do anterior): dados da empresa → setores
// (o cadastro de pessoas exige setor) → padrão da tag (o cadastro de
// equipamentos sugere a tag) → primeiro cadastro (importar ou cadastrar
// pessoas/equipamentos) → equipe (perfil + login de quem já foi cadastrado)
// → termos (só fazem sentido com equipamento para entregar).
//
// Item nascido pronto não infla: empresa nova nasce com setores semeados,
// termos copiados do modelo e, se o CNPJ veio no cadastro, dados da empresa
// preenchidos. Na primeira vez que o administrador vê o cartão, os itens já
// feitos são gravados como "base" (configuracoes_empresa.configuracao_inicial_base)
// e saem da conta — o N de M mede só o trabalho que faltava e foi feito depois.
// Se um item da base deixar de estar feito (apagou os setores), ele volta a
// contar como falta. Sem a coluna (SQL ainda não rodado) ou na demonstração,
// a base é ausente e a contagem é a de sempre.
import type { Asset, CompanySettings, Department, Employee } from '../types/index.ts';
import { comAba } from './navegacao.ts';
import { padraoValido } from './patrimonio.ts';
import { pessoasDaBase } from './pessoas.ts';

export type ChaveItemConfiguracao = 'dados' | 'setores' | 'tag' | 'primeiro' | 'equipe' | 'termos';

export interface ItemConfiguracao {
  chave: ChaveItemConfiguracao;
  titulo: string;
  detalhe: string;
  feito: boolean;
  /** Tela (com aba) para onde o item leva */
  ir: string;
}

export interface DadosConfiguracao {
  settings: Pick<CompanySettings, 'razaoSocial' | 'cnpj' | 'padraoTag' | 'docEntrega' | 'textoTermoEntrega'>;
  departments: Pick<Department, 'ativo'>[];
  employees: Employee[];
  assets: Pick<Asset, 'categoria'>[];
}

/**
 * Equipe feita só com pessoa ativa da base oficial E login criado: perfil
 * escolhido sem "Criar acesso" não entra no sistema, então não conclui o
 * item. Vale suporte/RH/Compras com login, ou um segundo administrador com
 * login (o primeiro é quem está configurando).
 */
export function equipeConfigurada(employees: Employee[]): boolean {
  const ativos = pessoasDaBase(employees);
  const comLogin = (e: Employee) => e.temLogin === true;
  return (
    ativos.some((e) => (e.role === 'ti_suporte' || e.role === 'rh' || e.role === 'compras') && comLogin(e)) ||
    ativos.filter((e) => e.role === 'ti_admin' && comLogin(e)).length > 1
  );
}

/** Os 6 itens na ordem lógica, com o critério de feito de cada um */
export function itensConfiguracaoInicial(d: DadosConfiguracao): ItemConfiguracao[] {
  const ativos = pessoasDaBase(d.employees);
  return [
    {
      chave: 'dados',
      titulo: 'Dados da empresa',
      detalhe: 'Razão social e CNPJ',
      feito: !!(d.settings.razaoSocial?.trim() && d.settings.cnpj?.trim()),
      ir: comAba('settings', 'empresa'),
    },
    {
      chave: 'setores',
      titulo: 'Setores',
      detalhe: 'Usados no cadastro de pessoas',
      feito: d.departments.filter((s) => s.ativo).length > 1,
      ir: comAba('settings', 'setores'),
    },
    {
      chave: 'tag',
      titulo: 'Padrão da tag',
      detalhe: 'Prefixo e dígitos do patrimônio',
      feito: padraoValido(d.settings.padraoTag),
      ir: comAba('settings', 'patrimonio'),
    },
    {
      chave: 'primeiro',
      titulo: 'Primeiro cadastro',
      detalhe: 'Importe ou cadastre colaboradores e equipamentos',
      // Software não é equipamento (mesma base da contagem do Lote 1)
      feito: ativos.some((e) => (e.role || 'colaborador') === 'colaborador') || d.assets.some((a) => a.categoria !== 'software'),
      ir: comAba('collaborators', 'importar'),
    },
    {
      chave: 'equipe',
      titulo: 'Equipe',
      detalhe: 'Suporte, RH ou Compras com perfil e login criados',
      feito: equipeConfigurada(d.employees),
      ir: 'pessoas_acessos',
    },
    {
      chave: 'termos',
      titulo: 'Termos',
      detalhe: 'Código, versão e texto do termo de entrega',
      feito: !!d.settings.docEntrega || !!d.settings.textoTermoEntrega?.trim(),
      ir: comAba('settings', 'documentos'),
    },
  ];
}

/** Itens já feitos quando o cartão é visto pela primeira vez (a base que não infla) */
export const baseDaConfiguracao = (itens: ItemConfiguracao[]): ChaveItemConfiguracao[] =>
  itens.filter((i) => i.feito).map((i) => i.chave);

export interface ResumoConfiguracao {
  feitos: number;
  total: number;
  faltam: ItemConfiguracao[];
  concluida: boolean;
}

/**
 * Contagem do cartão. Com base gravada, item nascido pronto e ainda feito
 * fica fora do numerador e do denominador; item da base que deixou de estar
 * feito volta como falta. Sem base (null = ainda não gravada, undefined =
 * coluna ausente/demonstração), conta todos os itens.
 */
export function resumoConfiguracao(itens: ItemConfiguracao[], base?: string[] | null): ResumoConfiguracao {
  const contaveis = base ? itens.filter((i) => !(base.includes(i.chave) && i.feito)) : itens;
  const faltam = contaveis.filter((i) => !i.feito);
  return {
    feitos: contaveis.length - faltam.length,
    total: contaveis.length,
    faltam,
    concluida: faltam.length === 0,
  };
}

/**
 * Empresa zerada: ninguém além de quem administra e nenhum cadastro que o
 * "Completar cadastros" confira. Nela, "em dia" seria mentira — não há
 * cadastro nenhum para estar em dia.
 */
export function empresaZerada(d: {
  employees: Employee[];
  assets: Pick<Asset, 'categoria'>[];
  fornecedores: unknown[];
  licenses: unknown[];
  contratos: unknown[];
}): boolean {
  return (
    pessoasDaBase(d.employees).length <= 1 &&
    !d.assets.some((a) => a.categoria !== 'software') &&
    d.fornecedores.length === 0 &&
    d.licenses.length === 0 &&
    d.contratos.length === 0
  );
}

/** Rótulo do botão permanente de "Completar cadastros" no cartão do Início */
export function rotuloCompletarCadastros(pendencias: number, zerada: boolean): string {
  if (pendencias > 0) return `Completar cadastros (${pendencias})`;
  return zerada ? 'Completar cadastros' : 'Completar cadastros · em dia';
}
