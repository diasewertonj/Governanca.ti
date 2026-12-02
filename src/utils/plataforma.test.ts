import { describe, expect, it } from 'vitest';
import { menuDoPapel, vistasDoPapel } from './navegacao.ts';
import { avisoDaConta, dominioSugerido, textoEvento, usoDoLimite, type MinhaConta } from '../services/plataformaDb.ts';

const conta = (p: Partial<MinhaConta>): MinhaConta => ({ contaId: 'c', contaNome: 'C', planoNome: 'Essencial', situacao: 'ativa', ...p });

describe('13.4 · item Plataforma no menu', () => {
  it('só o dono da plataforma vê o item, em grupo próprio no fim', () => {
    const grupos = menuDoPapel('ti_admin', { adminConta: true, plataforma: true });
    expect(grupos[grupos.length - 1]).toEqual({ titulo: 'Plataforma', itens: [expect.objectContaining({ vista: 'plataforma', rotulo: 'Plataforma' })] });
    expect(vistasDoPapel('ti_admin', { plataforma: true })).toContain('plataforma');
    expect(vistasDoPapel('ti_admin', { adminConta: true })).not.toContain('plataforma');
    expect(vistasDoPapel('colaborador')).not.toContain('plataforma');
  });
});

describe('13.4 · aviso da situação da conta', () => {
  it('conta ativa ou teste longe do fim não avisa', () => {
    expect(avisoDaConta(conta({}))).toBeNull();
    expect(avisoDaConta(conta({ situacao: 'teste', diasRestantes: 12 }))).toBeNull();
    expect(avisoDaConta(null)).toBeNull();
  });
  it('teste perto do fim, vencido e suspensa', () => {
    expect(avisoDaConta(conta({ situacao: 'teste', diasRestantes: 1 }))?.texto).toContain('termina amanhã');
    expect(avisoDaConta(conta({ situacao: 'teste', diasRestantes: 0 }))?.texto).toContain('termina hoje');
    expect(avisoDaConta(conta({ situacao: 'teste_vencido' }))).toMatchObject({ tom: 'atencao' });
    expect(avisoDaConta(conta({ situacao: 'suspensa', motivo: 'Pagamento em atraso' }))).toEqual({
      tom: 'problema',
      texto: 'Conta suspensa: Pagamento em atraso. Fale com o suporte do Nexus para reativar.',
    });
  });
  it('uso × limite', () => {
    expect(usoDoLimite(3, 10)).toBe('3 de 10');
    expect(usoDoLimite(1200, null)).toBe('1.200 · ilimitado');
  });
});

describe('13.4b · domínio sugerido e histórico', () => {
  it('domínio vem do e-mail, exceto provedor público', () => {
    expect(dominioSugerido('Ana@Empresa.com.br')).toBe('empresa.com.br');
    expect(dominioSugerido('ana@gmail.com')).toBe('');
    expect(dominioSugerido('ana@hotmail.com.br')).toBe('');
    expect(dominioSugerido('sem-arroba')).toBe('');
  });
  it('texto do histórico', () => {
    expect(textoEvento('plano_mudou', { de: 'essencial', para: 'profissional' })).toBe('Plano: essencial → profissional');
    expect(textoEvento('login_bloqueado', { email: 'a@b.com' })).toBe('Login bloqueado: a@b.com');
  });
});