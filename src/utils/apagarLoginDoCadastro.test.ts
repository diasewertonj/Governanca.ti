import { describe, expect, it, vi } from 'vitest';
import { apagarLoginDoCadastro, type AdminDeLogin } from '../../supabase/functions/_shared/apagarLogin.ts';

const inicio = Date.parse('2026-12-28T12:00:00Z');
const novo = { created_at: '2026-12-28T12:00:01Z', last_sign_in_at: null as string | null };

function admin({ usuario = novo, livre = true, erroApagar = null as string | null } = {}) {
  const deleteUser = vi.fn(async () => ({ error: erroApagar ? { message: erroApagar } : null }));
  const cliente: AdminDeLogin = {
    auth: { admin: { getUserById: async () => ({ data: { user: usuario }, error: null }), deleteUser } },
    rpc: async () => ({ data: livre, error: null }),
  };
  return { cliente, deleteUser };
}

describe('desfazer cadastro sem apagar o login de outra pessoa', () => {
  const casos = [
    ['login criado agora e sem uso: apaga', {}, 'apagado', 1],
    ['login que já existia (convite reenviado): preserva', { usuario: { ...novo, created_at: '2026-12-01T00:00:00Z' } }, 'preservado', 0],
    ['login que já entrou: preserva', { usuario: { ...novo, last_sign_in_at: '2026-12-28T12:00:02Z' } }, 'preservado', 0],
    ['login ligado a outra pessoa, responsável ou plataforma: preserva', { livre: false }, 'preservado', 0],
    ['falha ao apagar: avisa', { erroApagar: 'indisponível' }, 'falhou', 1],
  ] as const;
  for (const [nome, opcoes, resultado, chamadas] of casos) {
    it(nome, async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { cliente, deleteUser } = admin(opcoes);
      expect(await apagarLoginDoCadastro(cliente, 'u', 'c', inicio)).toBe(resultado);
      expect(deleteUser).toHaveBeenCalledTimes(chamadas);
    });
  }
});
