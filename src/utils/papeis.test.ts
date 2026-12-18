import { describe, expect, it } from 'vitest';
import { PAPEIS, ampliaAcesso } from './papeis.ts';
import type { UserRole } from '../types/index.ts';

describe('ampliaAcesso: confirmação só quando amplia (Lote 2 · Frente B)', () => {
  it('subir na hierarquia amplia, descer reduz, igual não muda', () => {
    expect(ampliaAcesso('colaborador', 'rh')).toBe(true);
    expect(ampliaAcesso('compras', 'ti_suporte')).toBe(true);
    expect(ampliaAcesso('ti_suporte', 'ti_admin')).toBe(true);
    expect(ampliaAcesso('ti_admin', 'ti_suporte')).toBe(false);
    expect(ampliaAcesso('rh', 'colaborador')).toBe(false);
    for (const p of PAPEIS) expect(ampliaAcesso(p, p)).toBe(false);
  });

  it('lateral do mesmo nível (RH ↔ Compras) é ambíguo e conta como ampliação', () => {
    expect(ampliaAcesso('rh', 'compras')).toBe(true);
    expect(ampliaAcesso('compras', 'rh')).toBe(true);
  });

  it('permissões por empresa: sem acesso → papel amplia; papel → sem acesso reduz', () => {
    for (const p of PAPEIS) {
      expect(ampliaAcesso(null, p)).toBe(true);
      expect(ampliaAcesso(p, null)).toBe(false);
    }
    expect(ampliaAcesso(null, null)).toBe(false);
  });

  it('matriz completa: só reduz quando o nível cai de verdade', () => {
    const esperado: Record<UserRole, Record<UserRole, boolean>> = {
      ti_admin: { ti_admin: false, ti_suporte: false, rh: false, compras: false, colaborador: false },
      ti_suporte: { ti_admin: true, ti_suporte: false, rh: false, compras: false, colaborador: false },
      rh: { ti_admin: true, ti_suporte: true, rh: false, compras: true, colaborador: false },
      compras: { ti_admin: true, ti_suporte: true, rh: true, compras: false, colaborador: false },
      colaborador: { ti_admin: true, ti_suporte: true, rh: true, compras: true, colaborador: false },
    };
    for (const de of PAPEIS) for (const para of PAPEIS) expect(ampliaAcesso(de, para), `${de} → ${para}`).toBe(esperado[de][para]);
  });
});
