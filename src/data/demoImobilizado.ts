/** 09/12 · Dados de demonstração do Imobilizado e dos locais (modo sem banco) */
import type { Imobilizado, LocalFisico } from '../types/index.ts';

export const DEMO_LOCAIS: LocalFisico[] = [
  { id: 'loc-recepcao', nome: 'Recepção', unidadeId: 'uni-1', unidadeNome: 'Matriz', ativo: true },
  { id: 'loc-reuniao', nome: 'Sala de reunião', unidadeId: 'uni-1', unidadeNome: 'Matriz', ativo: true },
  { id: 'loc-lab', nome: 'Laboratório', unidadeId: 'uni-1', unidadeNome: 'Matriz', ativo: true },
  { id: 'loc-almox', nome: 'Almoxarifado', unidadeId: 'uni-1', unidadeNome: 'Matriz', ativo: true },
  { id: 'loc-copa', nome: 'Copa', unidadeId: 'uni-1', unidadeNome: 'Matriz', ativo: true },
];

const base = { fotos: [] as string[], vidaUtilAnos: 10, criadoEm: '2025-01-10T12:00:00Z' };

export const DEMO_IMOBILIZADO: Imobilizado[] = [
  { ...base, id: 'imb-1', tag: 'IMB-0001', descricao: 'Cadeira giratória', tipo: 'moveis', fabricante: 'Cavaletti', localId: 'loc-reuniao', estado: 'bom', situacao: 'em_uso', valorUnitario: 650, dataCompra: '2025-03-10', fornecedorNome: 'Móveis Brasil Ltda', numeroNf: '4581', loteId: 'lote-demo-1' },
  { ...base, id: 'imb-2', tag: 'IMB-0002', descricao: 'Cadeira giratória', tipo: 'moveis', fabricante: 'Cavaletti', localId: 'loc-reuniao', estado: 'bom', situacao: 'em_uso', valorUnitario: 650, dataCompra: '2025-03-10', fornecedorNome: 'Móveis Brasil Ltda', numeroNf: '4581', loteId: 'lote-demo-1' },
  { ...base, id: 'imb-3', tag: 'IMB-0003', descricao: 'Mesa de reunião 8 lugares', tipo: 'moveis', localId: 'loc-reuniao', estado: 'regular', situacao: 'em_uso', valorUnitario: 2400, dataCompra: '2022-06-01', fornecedorNome: 'Móveis Brasil Ltda', numeroNf: '3120' },
  { ...base, id: 'imb-4', tag: 'IMB-0004', descricao: 'Sofá 3 lugares', tipo: 'moveis', localId: 'loc-recepcao', estado: 'ruim', situacao: 'em_uso', observacao: 'Tecido rasgado no braço' },
  { ...base, id: 'imb-5', tag: 'IMB-0005', descricao: 'Centrífuga de bancada', tipo: 'laboratorio', fabricante: 'Eppendorf', localId: 'loc-lab', estado: 'bom', situacao: 'em_uso', valorUnitario: 18500, dataCompra: '2024-02-20', fornecedorNome: 'LabSul Equipamentos', numeroNf: '99812', garantiaAte: '2026-02-20' },
  { ...base, id: 'imb-6', tag: 'IMB-0006', descricao: 'Geladeira duplex', tipo: 'maquinas', fabricante: 'Brastemp', localId: 'loc-copa', estado: 'bom', situacao: 'em_uso', valorUnitario: 3200, dataCompra: '2023-09-05', numeroNf: '7780' },
  { ...base, id: 'imb-7', tag: 'IMB-0007', descricao: 'Armário de aço 2 portas', tipo: 'moveis', localId: 'loc-almox', estado: 'regular', situacao: 'guardado' },
  {
    ...base,
    id: 'imb-8',
    tag: 'IMB-0008',
    descricao: 'Bebedouro industrial',
    tipo: 'maquinas',
    localId: 'loc-almox',
    estado: 'ruim',
    situacao: 'baixado',
    valorUnitario: 1800,
    dataCompra: '2019-04-15',
    numeroNf: '1502',
    baixa: { data: '2026-10-20', motivo: 'defeito', destino: 'venda', valorVenda: 150 },
  },
];
