/**
 * 29/12: tabela mais larga que a tela (ex.: orçamento em 1280 px com o menu aberto) tinha as
 * últimas colunas e os botões cortados, sem como chegar neles. Quem não cabe ganha `data-rola`
 * e o CSS liga a rolagem lateral. Só nesse caso: a caixa que rola perde o cabeçalho fixo.
 */
const marcar = () => {
  document.querySelectorAll<HTMLElement>('.cartao-tabela').forEach((caixa) => {
    const naoCabe = [...caixa.querySelectorAll<HTMLElement>('table.tabela')].some((t) => t.offsetWidth > caixa.clientWidth + 1);
    if (naoCabe !== caixa.hasAttribute('data-rola')) caixa.toggleAttribute('data-rola', naoCabe);
  });
};

export function acompanharTabelasLargas() {
  let pedido = 0;
  const agendar = () => {
    if (!pedido)
      pedido = requestAnimationFrame(() => {
        pedido = 0;
        marcar();
      });
  };
  window.addEventListener('resize', agendar);
  // Tabelas entram e mudam de tamanho com os dados, os filtros, as abas e o menu recolhido
  new MutationObserver(agendar).observe(document.body, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  agendar();
}
