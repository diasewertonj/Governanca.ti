import { afterEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
const h = React.createElement;
import { renderToStaticMarkup } from 'react-dom/server';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { definirRegistrador, registrarErro } from '../../utils/registrarErro.ts';

afterEach(() => {
  definirRegistrador(null);
  vi.restoreAllMocks();
});

function telaDeErro(props: Partial<React.ComponentProps<typeof ErrorBoundary>> = {}) {
  const b = new ErrorBoundary({ area: 'teste', children: h('p', null, 'conteúdo'), ...props });
  b.state = ErrorBoundary.getDerivedStateFromError();
  return renderToStaticMarkup(h(React.Fragment, null, b.render()));
}

describe('ErrorBoundary', () => {
  it('sem erro mostra o conteúdo normal', () => {
    const b = new ErrorBoundary({ area: 'teste', children: h('p', null, 'conteúdo') });
    expect(renderToStaticMarkup(h(React.Fragment, null, b.render()))).toBe('<p>conteúdo</p>');
  });

  it('com erro mostra a mensagem em português, Recarregar e Voltar ao início', () => {
    const html = telaDeErro();
    expect(html).toContain('Algo deu errado');
    expect(html).toContain('Recarregar');
    expect(html).toContain('Voltar ao início');
    expect(html).toContain('role="alert"');
  });

  it('não expõe detalhe técnico do erro ao usuário', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = new ErrorBoundary({ area: 'teste', children: null });
    b.componentDidCatch(new Error('TypeError: x is undefined at Foo.tsx:42'), { componentStack: '\n at Foo' });
    b.state = { comErro: true };
    const html = renderToStaticMarkup(h(React.Fragment, null, b.render()));
    expect(html).not.toContain('Foo.tsx');
    expect(html).not.toContain('undefined');
  });

  it('registra o erro com a área e a pilha de componentes', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const externo = vi.fn();
    definirRegistrador(externo);
    const erro = new Error('quebrou');
    new ErrorBoundary({ area: 'tela:assets', children: null }).componentDidCatch(erro, { componentStack: '\n at AssetsView' });
    expect(externo).toHaveBeenCalledWith(erro, { area: 'tela:assets', componentes: '\n at AssetsView' });
  });
});

describe('registrarErro', () => {
  it('sempre vai para o console, mesmo sem registrador externo', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    registrarErro(new Error('x'), { area: 'global' });
    expect(log).toHaveBeenCalled();
  });

  it('falha do registrador externo não derruba a tela', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    definirRegistrador(() => {
      throw new Error('serviço fora do ar');
    });
    expect(() => registrarErro(new Error('x'))).not.toThrow();
  });
});
