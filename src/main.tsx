import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { aplicarDensidade, lerDensidade } from './utils/densidade.ts';
import { traduzirValidacaoNativa } from './utils/validacaoPt.ts';
import { acompanharSistema, aplicarTema, lerTema } from './utils/tema.ts';

// Seção 19: densidade das tabelas escolhida pelo usuário (salva no navegador)
aplicarDensidade(lerDensidade());
traduzirValidacaoNativa();
// Seção 22: tema claro, escuro ou automático (no automático acompanha o sistema)
aplicarTema(lerTema());
acompanharSistema();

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

createRoot(document.getElementById('root')!).render(<App />);
