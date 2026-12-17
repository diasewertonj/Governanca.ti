// Configuração e setores padrão: usados também com o banco (setores iniciais, configuração antes de carregar).
// Ficam fora de initialData.ts para que o pacote de produção não leve os dados da demonstração.
import type { CompanySettings, Department } from '../types/index.ts';

export const INITIAL_COMPANY_SETTINGS: CompanySettings = {
  razaoSocial: 'Nexus Tecnologia e Inovação S.A.',
  nomeFantasia: 'Nexus Corp',
  cnpj: '12.345.678/0001-90',
  endereco: 'Avenida Paulista, 1800 - 14º Andar - Bela Vista',
  cidadeUF: 'São Paulo - SP',
  cep: '01310-200',
  emailTI: 'suporte.ti@nexuscorp.com.br',
  telefoneTI: '+55 (11) 3280-4000 (Ramal 402)',
  logoUrl: '',
  textoTermoEntrega:
    'Pelo presente Termo de Responsabilidade e Entrega de Equipamentos, o colaborador abaixo qualificado declara ter recebido da empresa, a título de empréstimo para uso exclusivamente profissional, os equipamentos e periféricos relacionados neste documento, em perfeito estado de funcionamento e conservação. Compromete-se a zelar pelo patrimônio, comunicar imediatamente qualquer anomalia técnica, extravio ou sinistro ao setor de T.I. e restituí-los integralmente no término do contrato de trabalho ou quando formalmente solicitado.',
  textoTermoDevolucao:
    'Pelo presente Termo de Devolução e Baixa Patrimonial, a empresa confirma o recebimento dos equipamentos e periféricos anteriormente cedidos ao colaborador, após competente inspeção física e técnica realizada pela equipe de T.I., conferindo plena quitação quanto à custódia dos itens aqui discriminados.',
  camposPersonalizados: [
    { id: 'cf-1', categoria: 'hardware', key: 'processador', label: 'Processador / Chipset', tipo: 'text' },
    { id: 'cf-2', categoria: 'hardware', key: 'memoriaRam', label: 'Memória RAM (GB)', tipo: 'number' },
    { id: 'cf-3', categoria: 'hardware', key: 'armazenamento', label: 'Armazenamento / SSD', tipo: 'text' },
    { id: 'cf-4', categoria: 'hardware', key: 'macAddress', label: 'Endereço MAC Wi-Fi', tipo: 'text' },
    { id: 'cf-5', categoria: 'software', key: 'portalUrl', label: 'URL do Portal de Gestão', tipo: 'text' },
    { id: 'cf-6', categoria: 'telefonia', key: 'numeroLinha', label: 'Número da Linha / DDD', tipo: 'text' },
  ],
};

export const INITIAL_DEPARTMENTS: Department[] = [
  {
    id: 'dep-1',
    nome: 'Tecnologia da Informação',
    codigo: 'TI',
    descricao: 'Infraestrutura, governança, segurança da informação e suporte aos usuários',
    ativo: true,
  },
  {
    id: 'dep-2',
    nome: 'Recursos Humanos',
    codigo: 'RH',
    descricao: 'Gestão de pessoas, recrutamento, benefícios e departamento pessoal',
    ativo: true,
  },
  {
    id: 'dep-3',
    nome: 'Engenharia de Software & Produto',
    codigo: 'ENG',
    descricao: 'Desenvolvimento de software, arquitetura de sistemas e DevOps',
    ativo: true,
  },
  {
    id: 'dep-4',
    nome: 'Vendas & Negócios',
    codigo: 'COM',
    descricao: 'Equipe comercial, prospecção e relacionamento com clientes corporativos',
    ativo: true,
  },
  {
    id: 'dep-5',
    nome: 'Financeiro & Controladoria',
    codigo: 'FIN',
    descricao: 'Gastos, notas fiscais, recebimentos e conciliação',
    ativo: true,
  },
  {
    id: 'dep-6',
    nome: 'Design & UX',
    codigo: 'DSG',
    descricao: 'Design de produto, pesquisa de usabilidade e identidade de marca',
    ativo: true,
  },
];
