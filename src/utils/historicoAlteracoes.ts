// Descrição legível das mudanças de assento no histórico de alterações:
// colaboradores_ids muda a cada alocação/liberação, mas os ids crus não dizem
// nada — o histórico mostrava só "Alterado", sem o evento.

const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** "Assento alocado para Ana" / "Assento liberado de Bruno" a partir do antes → depois */
export function descreverMudancaAssentos(
  antes: unknown,
  depois: unknown,
  nomeDe: (id: string) => string
): string[] {
  const a = new Set(ids(antes));
  const d = new Set(ids(depois));
  return [
    ...[...d].filter((id) => !a.has(id)).map((id) => `Assento alocado para ${nomeDe(id)}`),
    ...[...a].filter((id) => !d.has(id)).map((id) => `Assento liberado de ${nomeDe(id)}`),
  ];
}
