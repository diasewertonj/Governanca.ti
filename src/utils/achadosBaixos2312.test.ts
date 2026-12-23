// Achados baixos do reteste 23/12: aviso do pedido abre o pedido e "Tipo" do item no pedido.
import { describe, expect, it } from 'vitest';
import { ROTULO_TIPO_ITEM } from './compras.ts';
import { rotuloTipoDoItem } from './itemPedido.ts';
import { novidades, pendenciasDesdeVisita } from './notificacoes.ts';

describe('achados baixos 23/12', () => {
  it('aviso de pedido do gestor abre a ficha do próprio pedido (não a lista)', () => {
    const agora = { chamados: [], pedidosParaMim: [{ id: 'p1', codigo: 'PC-1', titulo: 'Notebook', status: 'aguardando' }] };
    const eu = { id: 'g1', papel: 'colaborador' as const };
    const [n] = pendenciasDesdeVisita(null, agora, eu, '2026-12-23T10:00:00Z');
    expect(n.acao).toEqual({ tipo: 'pedido', id: 'p1' });
    const [vivo] = novidades({ chamados: [], termosParaAssinar: [], pedidosParaMim: [] }, { ...agora, termosParaAssinar: [] }, eu, '2026-12-23T10:00:00Z');
    expect(vivo.acao).toEqual({ tipo: 'pedido', id: 'p1' });
  });

  it('item "Mouse" aparece como Periférico, não como "Equipamento"', () => {
    expect(rotuloTipoDoItem({ tipo: 'equipamento', descricao: 'Mouse Logitech M90', categoriaAtivo: 'periferico' }, ROTULO_TIPO_ITEM)).toBe('Periférico');
    // categoria padrão "hardware" (ou sem categoria, para quem não é da equipe): lê do tipo escolhido na descrição
    expect(rotuloTipoDoItem({ tipo: 'equipamento', descricao: 'Mouse Logitech M90', categoriaAtivo: 'hardware' }, ROTULO_TIPO_ITEM)).toBe('Periférico');
    expect(rotuloTipoDoItem({ tipo: 'equipamento', descricao: 'Mouse sem fio' }, ROTULO_TIPO_ITEM)).toBe('Periférico');
    expect(rotuloTipoDoItem({ tipo: 'equipamento', descricao: 'Notebook Dell', categoriaAtivo: 'hardware' }, ROTULO_TIPO_ITEM)).toBe('Computador ou servidor');
    expect(rotuloTipoDoItem({ tipo: 'servico', descricao: 'Instalação' }, ROTULO_TIPO_ITEM)).toBe('Serviço');
    expect(rotuloTipoDoItem({ tipo: 'licenca', descricao: 'Microsoft 365' }, ROTULO_TIPO_ITEM)).toBe('Software / licença');
  });
});
