import { describe, expect, it } from 'vitest';
import { menuDoPapel, vistasDoPapel } from './navegacao.ts';
import { avisoDaConta, dominioSugerido, textoEvento, usoDoLimite, valorEstimado, type MinhaConta } from '../services/plataformaDb.ts';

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
    expect(avisoDaConta(conta({ situacao: 'teste', diasRestantes: 1, souResponsavel: true }))?.texto).toContain('termina amanhã');
    expect(avisoDaConta(conta({ situacao: 'teste', diasRestantes: 0, souResponsavel: true }))?.texto).toContain('termina hoje');
    expect(avisoDaConta(conta({ situacao: 'teste', diasRestantes: 3, souResponsavel: true }))).toMatchObject({ tom: 'info', assinatura: true });
    expect(avisoDaConta(conta({ situacao: 'teste_vencido' }))).toMatchObject({ tom: 'atencao' });
    expect(avisoDaConta(conta({ situacao: 'suspensa', motivo: 'Pagamento em atraso' }))).toEqual({
      tom: 'problema',
      texto: 'Conta suspensa: Pagamento em atraso. Fale com o suporte do Nexus para reativar.',
    });
  });
  it('13.5: prazos e atraso só para o responsável; só leitura para todos', () => {
    expect(avisoDaConta(conta({ situacao: 'teste', diasRestantes: 1 }))).toBeNull();
    expect(avisoDaConta(conta({ situacao: 'teste', diasRestantes: 4, souResponsavel: true }))).toBeNull();
    expect(avisoDaConta(conta({ situacao: 'em_atraso', diasAtraso: 3 }))).toBeNull();
    expect(avisoDaConta(conta({ situacao: 'em_atraso', diasAtraso: 3, souResponsavel: true }))?.texto).toBe(
      'O pagamento venceu há 3 dias. Em 4 dias o sistema fica só para leitura.'
    );
    expect(avisoDaConta(conta({ situacao: 'atraso_so_leitura', diasAtraso: 9 }))?.texto).toContain('até o responsável pela conta regularizar');
    expect(avisoDaConta(conta({ situacao: 'atraso_so_leitura', diasAtraso: 9, souResponsavel: true }))).toMatchObject({ tom: 'problema', assinatura: true });
    expect(avisoDaConta(conta({ situacao: 'teste_vencido', souResponsavel: true }))?.assinatura).toBe(true);
  });
  it('13.5: valor estimado igual à regra do banco', () => {
    const plano = { preco_assento: 10, minimo_assentos: 5, volume_a_partir: null, volume_desconto: null };
    expect(valorEstimado(2, plano)).toEqual({ cobrados: 5, faixa: 10, valor: 50 });
    expect(valorEstimado(2, plano, 10).valor).toBe(45);
    expect(valorEstimado(5, { ...plano, volume_a_partir: 5, volume_desconto: 20 }, 10)).toEqual({ cobrados: 5, faixa: 8, valor: 36 });
  });
  it('13.5: histórico do pagamento', () => {
    expect(textoEvento('pagamento_registrado', { valor: 99.9, forma: 'pix', de: '2026-12-01', ate: '2026-12-31', origem: 'manual' })).toBe(
      'Pagamento registrado: R$ 99,90 (Pix), de 01/12/2026 até 31/12/2026'
    );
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