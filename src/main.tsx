import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/comum/ErrorBoundary.tsx';
import { ouvirErrosGlobais } from './utils/registrarErro.ts';
import './index.css';
import { traduzirValidacaoNativa } from './utils/validacaoPt.ts';
import { acompanharSistema, aplicarTema, lerTema } from './utils/tema.ts';
import { acompanharTabelasLargas } from './utils/tabelasLargas.ts';

traduzirValidacaoNativa();
// Seção 22: tema claro, escuro ou automático (no automático acompanha o sistema)
aplicarTema(lerTema());
acompanharSistema();
acompanharTabelasLargas();

// Versão nova publicada com a aba aberta: as partes da versão antiga deixam de existir e a
// tela quebra (ex.: "Refused to apply style… MIME type text/plain"). Recarrega uma vez sozinho.
window.addEventListener('vite:preloadError', (e) => {
  const chave = 'nexus_recarregou_versao';
  try {
    const ultima = Number(sessionStorage.getItem(chave) || 0);
    if (Date.now() - ultima < 30000) return; // já tentou agora: evita recarregar em laço
    sessionStorage.setItem(chave, String(Date.now()));
  } catch {
    /* sem armazenamento: recarrega mesmo assim */
  }
  e.preventDefault();
  window.location.reload();
});

// 17/12: erro de tela não vira tela branca; todo erro passa por registrarErro
ouvirErrosGlobais();
createRoot(document.getElementById('root')!).render(
  <ErrorBoundary area="global" telaCheia>
    <App />
  </ErrorBoundary>
);
