import { describe, expect, it } from 'vitest';
import { agruparPorLocal, ondeFica, rotuloSituacao } from './usoGeral.ts';
import { statusAposManutencao } from './cicloVida.ts';
import { ativosParaPeca } from './perifericos.ts';
import { COLUNAS_EQUIPAMENTO } from './exportarInventario.ts';
import type { Asset } from '../types/index.ts';

const unidades = [{ id: 'u1', nome: 'Matriz' }];
const item = (tag: string, local: string, extra: Partial<Asset> = {}) =>
  ({ id: tag, tag, nome: `Item ${tag}`, modelo: '', categoria: 'periferico', localizacaoFisica: local, status: 'em_uso', usoGeral: true, ...extra }) as Asset;

describe('07/12 · equipamento de uso geral', () => {
  it('situação em palavras: em operação e em estoque no uso geral; em uso e disponível com pessoa', () => {
    expect(rotuloSituacao({ status: 'em_uso', usoGeral: true })).toBe('Em operação');
    expect(rotuloSituacao({ status: 'disponivel', usoGeral: true })).toBe('Em estoque');
    expect(rotuloSituacao({ status: 'em_uso' })).toBe('Em uso');
    expect(rotuloSituacao({ status: 'disponivel' })).toBe('Disponível');
    expect(rotuloSituacao({ status: 'manutencao', usoGeral: true })).toBe('Em manutenção');
    expect(rotuloSituacao({ status: 'descartado', usoGeral: true })).toBe('Baixado');
  });

  it('onde fica: local e unidade', () => {
    expect(ondeFica({ localizacaoFisica: 'Sala 2', unidadeId: 'u1' }, unidades)).toBe('Sala 2 · Matriz');
    expect(ondeFica({ localizacaoFisica: 'Recepção' }, unidades)).toBe('Recepção');
  });

  it('agrupa por local (sem diferenciar maiúsculas), do maior grupo para o menor, contando a manutenção', () => {
    const grupos = agruparPorLocal(
      [item('#3', 'Sala 2', { unidadeId: 'u1' }), item('#1', 'sala 2', { unidadeId: 'u1', status: 'manutencao' }), item('#2', 'Rack')],
      unidades
    );
    expect(grupos.map((g) => [g.local, g.itens.map((i) => i.tag), g.emManutencao, g.unidade])).toEqual([
      ['Sala 2', ['#1', '#3'], 1, 'Matriz'],
      ['Rack', ['#2'], 0, undefined],
    ]);
  });

  it('depois da manutenção, o de uso geral volta a operar (em uso), mesmo sem pessoa', () => {
    expect(statusAposManutencao({ usoGeral: true })).toBe('em_uso');
    expect(statusAposManutencao({})).toBe('disponivel');
  });

  it('não aparece para entregar a uma pessoa no checklist', () => {
    const { sugeridos } = ativosParaPeca([item('#9', 'Sala', { status: 'disponivel' }), item('#8', 'TI', { status: 'disponivel', usoGeral: false })], {} as never);
    expect(sugeridos.map((a) => a.tag)).toEqual(['#8']);
  });

  it('exportação mostra "Uso geral · local" no lugar da pessoa', () => {
    const col = COLUNAS_EQUIPAMENTO.find((c) => c.chave === 'pessoa')!;
    expect(col.valor(item('#1', 'Sala 2'), { pessoas: [] } as never)).toBe('Uso geral · Sala 2');
  });
});
