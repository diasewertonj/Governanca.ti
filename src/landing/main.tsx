// Seção 30 · Landing page pública (/). O sistema fica em /app/.
import { createRoot } from 'react-dom/client';
import './landing.css';
import './visual.css';
import { Landing, temaInicialLanding } from './Landing.tsx';
import { destinoNoSistema } from './redirecionar.ts';
import { PaginaLegal, ROTAS_LEGAIS } from './legal/PaginaLegal.tsx';
import { PaginaGuia, ROTAS_GUIA } from './guia/PaginaGuia.tsx';
import { traduzirValidacaoNativa } from '../utils/validacaoPt.ts';

traduzirValidacaoNativa();

// Endereços antigos (etiqueta QR já impressa, link de senha, janela de processo) vão para o sistema
const destino = destinoNoSistema(window.location.search, window.location.hash);
if (destino) window.location.replace(destino);
else {
  document.documentElement.classList.toggle('dark', temaInicialLanding() === 'escuro');
  // Seção 47: /termos, /privacidade e /dpa no mesmo pacote da landing
  const rota = window.location.pathname.replace(/\/+$/, '');
  const doc = ROTAS_LEGAIS[rota];
  // Mini Manual: /guia (guia rápido) e /manual (por perfil, fonte do PDF)
  const guia = ROTAS_GUIA[rota];
  createRoot(document.getElementById('landing')!).render(doc ? <PaginaLegal doc={doc} /> : guia ? <PaginaGuia pagina={guia} /> : <Landing />);
}
