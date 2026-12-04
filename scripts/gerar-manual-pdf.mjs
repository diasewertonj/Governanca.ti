// Mini Manual: gera public/manual-nexus.pdf a partir da página /manual.
// Uso: com o servidor de desenvolvimento rodando (ex.: porta 3010),
//   npm run manual:pdf            (padrão http://localhost:3010/manual)
//   npm run manual:pdf -- <url>
/* global document */
import { chromium } from '@playwright/test';

const url = process.argv[2] || 'http://localhost:3010/manual';
const destino = 'public/manual-nexus.pdf';

const navegador = await chromium.launch();
const pagina = await navegador.newPage();
await pagina.emulateMedia({ media: 'print', colorScheme: 'light' });
await pagina.goto(url, { waitUntil: 'networkidle' });
await pagina.evaluate(() => document.documentElement.classList.remove('dark'));
await pagina.pdf({
  path: destino,
  format: 'A4',
  printBackground: true,
  preferCSSPageSize: true,
  displayHeaderFooter: true,
  headerTemplate: '<span></span>',
  footerTemplate:
    '<div style="width:100%;font-size:8px;color:#64748b;padding:0 14mm;display:flex;justify-content:space-between"><span>Nexus · Manual de uso por perfil</span><span><span class="pageNumber"></span>/<span class="totalPages"></span></span></div>',
});
await navegador.close();
console.log(`PDF gerado em ${destino}`);