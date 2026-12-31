/**
 * Fim sugerido do período pago: um mês depois de "de", menos um dia. Quando o mês
 * seguinte não tem o dia (29 a 31), para no último dia dele em vez de transbordar.
 */
export const umMesDepois = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  const dia = d.getDate();
  d.setMonth(d.getMonth() + 1);
  // transbordou: dia 0 é o último do mês anterior; senão, a véspera do mesmo dia
  d.setDate(d.getDate() === dia ? dia - 1 : 0);
  return d.toISOString().slice(0, 10);
};
