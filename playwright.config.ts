// Teste automático (E2E) do Nexus — roda só contra o Supabase LOCAL.
// Antes: npm run e2e:preparar  (sobe o Supabase no Docker e grava a carga fictícia)
import { defineConfig, devices } from '@playwright/test';

// E2E_PORTA: outra versão do app no ar ao mesmo tempo, com o mesmo banco
const PORTA = Number(process.env.E2E_PORTA || 3100);

export default defineConfig({
  testDir: './e2e/testes',
  outputDir: './e2e/resultados',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // Os fluxos mexem nos mesmos dados (estoque, pedidos): um de cada vez, na ordem dos arquivos
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { outputFolder: 'e2e/relatorio', open: 'never' }]],
  use: {
    baseURL: `http://localhost:${PORTA}`,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    trace: 'retain-on-failure',
    // Clique/preenchimento que não acha o elemento falha em 15 s (não espera o teste inteiro)
    actionTimeout: 15_000,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx vite --mode e2e --port ${PORTA} --strictPort`,
    url: `http://localhost:${PORTA}/app/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
