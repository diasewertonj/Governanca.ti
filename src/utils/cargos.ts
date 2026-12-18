/**
 * Lote 2 · Frente B — cargo no formulário do colaborador.
 * Não há cadastro de cargos: a fonte única é o cargo gravado nas pessoas
 * (colaboradores.cargo, texto). "Criar sem sair" aqui é escolher um cargo que
 * já existe (sugestões) ou digitar um novo, que passa a existir ao salvar a
 * pessoa. Para não fragmentar relatórios com grafias do mesmo cargo
 * ("analista de suporte" × "Analista de Suporte"), digitar uma grafia que só
 * difere em caixa/acento/espaço usa a grafia já existente (a mais usada).
 */
const comparavel = (cargo: string): string =>
  cargo
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** Cargos já usados pelas pessoas da empresa, um por grafia comparável (a mais frequente) */
export function cargosExistentes(pessoas: { cargo?: string; status?: string }[]): string[] {
  const contagem = new Map<string, Map<string, number>>();
  for (const p of pessoas) {
    if (p.status === 'desligado') continue;
    const cargo = (p.cargo || '').trim().replace(/\s+/g, ' ');
    if (!cargo) continue;
    const chave = comparavel(cargo);
    const grafias = contagem.get(chave) || new Map<string, number>();
    grafias.set(cargo, (grafias.get(cargo) || 0) + 1);
    contagem.set(chave, grafias);
  }
  return [...contagem.values()]
    .map((grafias) => [...grafias.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'))[0][0])
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

/** Grafia que fica gravada: a existente, se for o mesmo cargo; senão, o cargo novo digitado */
export function cargoCanonico(cargoBruto: string, existentes: string[]): string {
  const cargo = cargoBruto.trim().replace(/\s+/g, ' ');
  return existentes.find((c) => comparavel(c) === comparavel(cargo)) || cargo;
}
