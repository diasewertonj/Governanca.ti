import { describe, expect, it } from 'vitest';
import { passosAReverter } from './atendimento.ts';
import { acaoDeReversao, REVERSAO_SO_REGISTRA, saidaDoImpasse } from './reversao.ts';

describe('A1-02: reversão do processo cancelado', () => {
  it('e-mail, arquivos e tarefas feitos entram na lista; termo e pendentes não', () => {
    const itens = (['tarefa', 'email', 'dados_drive', 'termo'] as const).map((tipo) => ({ tipo, status: 'feito', titulo: tipo }));
    expect(passosAReverter([...itens, { tipo: 'conta', status: 'pendente', titulo: 'x' }]).map((i) => i.tipo)).toEqual(['tarefa', 'email', 'dados_drive']);
  });

  it('só oferece saída nas mensagens do impasse', () => {
    expect(saidaDoImpasse('O login no Nexus ainda está ativo: use "Inativar cadastro"')).toBe('inativar');
    expect(saidaDoImpasse('O cadastro ainda está ativo: use "Inativar cadastro".')).toBe('inativar');
    for (const m of ['Há outro processo desta pessoa depois deste: ajuste pela ficha.', 'A pessoa já está desligada: não há o que devolver a ela.', 'A licença não existe mais.'])
      expect(saidaDoImpasse(m)).toBe('ajustado');
    expect(saidaDoImpasse('Sem conexão')).toBeNull();
    expect(saidaDoImpasse('Esta pessoa já existia: remova o acesso dela em Pessoas e acessos e depois reverta.')).toBeNull();
    expect(saidaDoImpasse('Esta pessoa já existia antes desta admissão: o cadastro não é inativado por aqui.')).toBeNull();
  });

  it('diz o que desfazer', () => {
    expect(acaoDeReversao({ tipo: 'tarefa', titulo: 'Bloquear acessos' })).toMatch(/desbloquear/);
    expect(acaoDeReversao({ tipo: 'email', titulo: 'Caixa', destino: 'redirecionar' }, 'Clara')).toBe('tirar o encaminhamento para Clara');
    expect(acaoDeReversao({ tipo: 'encerrar_recurso', titulo: 'Mouse' }, undefined, true)).toMatch(/^entregar o acessório de novo \(a observação da ficha/);
    expect(acaoDeReversao({ tipo: 'tarefa', titulo: 'Bloquear acesso à VPN' })).toMatch(/desbloquear/);
    expect(REVERSAO_SO_REGISTRA.has('email')).toBe(true);
    expect(REVERSAO_SO_REGISTRA.has('devolver_equipamento')).toBe(false);
  });
});
