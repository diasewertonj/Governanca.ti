/** Mensagens da validação nativa do navegador em português (o padrão vem no idioma do navegador, em geral inglês) */
export function traduzirValidacaoNativa(): void {
  document.addEventListener(
    'invalid',
    (e) => {
      const el = e.target as HTMLInputElement;
      if (el.validity.valueMissing) el.setCustomValidity('Preencha este campo.');
      else if (el.validity.typeMismatch && el.type === 'email') el.setCustomValidity('Informe um e-mail válido.');
    },
    true,
  );
  document.addEventListener('input', (e) => (e.target as HTMLInputElement).setCustomValidity?.(''), true);
}
