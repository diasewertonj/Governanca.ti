/**
 * Início do RH → Admissões e desligamentos já com o formulário escolhido aberto
 * (sem o clique extra na lista). Vale só para a próxima abertura da tela.
 */
export type FormularioRh = 'onboarding' | 'offboarding';

let pedido: FormularioRh | null = null;

export function pedirFormularioRh(tipo: FormularioRh) {
  pedido = tipo;
}

/** Formulário pedido (sem limpar: o StrictMode chama o inicializador duas vezes) */
export const formularioRhPedido = (): FormularioRh | null => pedido;

/** Chamado depois de montar a tela: nas próximas vezes ela abre na lista */
export function limparFormularioRh() {
  pedido = null;
}
