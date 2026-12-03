// Seção 30 · Landing page pública (/). O sistema fica em /app/.
import { createRoot } from 'react-dom/client';
import './landing.css';
import { Landing, temaInicialLanding } from './Landing.tsx';
import { destinoNoSistema } from './redirecionar.ts';
import { PaginaLegal, ROTAS_LEGAIS } from './legal/PaginaLegal.tsx';
import { traduzirValidacaoNativa } from '../utils/validacaoPt.ts';

traduzirValidacaoNativa();

// Endereços antigos (etiqueta QR já impressa, link de senha, janela de processo) vão para o sistema
const destino = destinoNoSistema(window.location.search, window.location.hash);
if (destino) window.location.replace(destino);
else {
  document.documentElement.classList.toggle('dark', temaInicialLanding() === 'escuro');
  // Seção 47: /termos, /privacidade e /dpa no mesmo pacote da landing
  const doc = ROTAS_LEGAIS[window.location.pathname.replace(/\/+$/, '')];
  createRoot(document.getElementById('landing')!).render(doc ? <PaginaLegal doc={doc} /> : <Landing />);
}
