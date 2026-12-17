/**
 * 17/12 · Erro numa tela não vira mais tela branca. Mostra "Algo deu errado" com Recarregar e
 * Voltar ao início, sem detalhe técnico; o erro vai para registrarErro (console hoje, Sentry depois).
 * Uso: um global no main.tsx e um em volta do conteúdo de cada tela (com key da tela, para
 * zerar ao trocar de tela).
 */
import React from 'react';
import { registrarErro } from '../../utils/registrarErro.ts';

interface Props {
  children: React.ReactNode;
  /** Nome da área, só para o registro */
  area: string;
  /** Voltar ao início sem recarregar (ex.: navegar para o painel). Sem ele, vai para a página inicial. */
  onVoltarInicio?: () => void;
  /** Global: ocupa a tela inteira */
  telaCheia?: boolean;
}

interface Estado {
  comErro: boolean;
}

export class ErrorBoundary extends React.Component<Props, Estado> {
  state: Estado = { comErro: false };

  static getDerivedStateFromError(): Estado {
    return { comErro: true };
  }

  componentDidCatch(erro: unknown, info: React.ErrorInfo) {
    registrarErro(erro, { area: this.props.area, componentes: info.componentStack ?? undefined });
  }

  private recarregar = () => {
    window.location.reload();
  };

  private voltarInicio = () => {
    if (this.props.onVoltarInicio) {
      this.setState({ comErro: false });
      this.props.onVoltarInicio();
      return;
    }
    window.location.assign('/');
  };

  render() {
    if (!this.state.comErro) return this.props.children;
    const caixa = (
      <div role="alert" className="cartao mx-auto max-w-md p-6 text-center space-y-3">
        <h2 className="text-lg font-semibold">Algo deu errado</h2>
        <p className="texto-aux">
          Esta tela teve um problema e não pôde ser mostrada. Nada do que já estava salvo foi perdido. Recarregue a página ou
          volte ao início; se continuar, avise a T.I.
        </p>
        <div className="flex flex-wrap justify-center gap-2 pt-1">
          <button type="button" className="btn btn-primario" onClick={this.recarregar}>
            Recarregar
          </button>
          <button type="button" className="btn btn-secundario" onClick={this.voltarInicio}>
            Voltar ao início
          </button>
        </div>
      </div>
    );
    if (!this.props.telaCheia) return <div className="py-10 px-3">{caixa}</div>;
    return <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">{caixa}</div>;
  }
}
