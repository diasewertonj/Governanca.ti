# Nexus — Governança de T.I. e RH

Sistema para a T.I. e o RH de uma empresa (ou de quem cuida da T.I. de várias empresas): inventário de equipamentos, softwares e licenças, contratos e faturas, chamados, admissão e desligamento guiados, compras, custos da T.I., monitoramento das máquinas e termos de responsabilidade, com trilha de auditoria.

- **Site:** React 19 + Vite + Tailwind 4, hospedado na Vercel (landing pública + aplicação)
- **Banco, login e arquivos:** Supabase (Postgres com RLS, Auth, Storage privado e Edge Functions)
- **Sem servidor próprio:** o navegador fala direto com o Supabase. Toda regra de acesso está **no banco** (RLS, triggers e funções); a interface só esconde o que o perfil não usa.
- **Multiempresa:** cada conta tem uma empresa principal e pode gerenciar outras; os dados são separados por `empresa_id` com RLS restritiva.

## Módulos

| Área | O que tem |
|---|---|
| Minha área | painel, meus equipamentos, meus chamados, meus termos, Meu perfil |
| Inventário | hardware por categoria (notebooks, rede, audiovisual, impressão…), equipamentos de uso geral por local, softwares e licenças (assentos, atribuições), linhas telefônicas, estoque de acessórios, imobilizado (visão contábil), etiquetas com QR Code, exportação |
| Fornecedores e contratos | fornecedores, contratos com itens, renovação, faturas previstas geradas automaticamente, anexos |
| Atendimento | chamados com prazo (SLA), fila da T.I., ficha do equipamento no chamado, relatório de chamados |
| Pessoas | colaboradores, admissão e desligamento com checklist guiado, termos de entrega/devolução com aceite eletrônico, LGPD (anonimização) |
| Compras | pedido de compra com orçamentos, aprovação do gestor, recebimento ligado ao inventário |
| Custos da T.I. | visão financeira, custos por área, projeção, relatórios |
| Monitoramento | máquinas e alertas recebidos do conector MeshCentral (`conector-meshcentral/` → edge function `monitor-receber`) |
| Conhecimento | materiais e manual (`npm run manual:pdf` gera o PDF) |
| Administração | pessoas e acessos, empresa, unidades, catálogo, prazos, domínios de e-mail, implantação (começar o uso real), minha assinatura |
| Plataforma | painel do dono da plataforma: contas, planos e empresas (só para o perfil de plataforma) |

## Perfis

| Perfil | Vê | Faz |
|---|---|---|
| `colaborador` | os próprios dados, equipamentos, termos e chamados | abre chamados e pedidos de compra e responde neles |
| `rh` | colaboradores, ativos (sem segredos), termos, admissões e desligamentos | cadastra colaboradores e abre admissões/desligamentos |
| `compras` | pedidos de compra e fornecedores | cota, compra e acompanha a entrega |
| `ti_suporte` | inventário, chamados, notas internas e segredos | ativos, licenças, custódia, termos, chamados (não aprova compras) |
| `ti_admin` | tudo da empresa | também perfis, setores, configurações, valores e anonimização (LGPD) |

O gestor de um setor aprova as compras da sua área. O responsável pela conta administra acessos e assinatura; nenhuma outra conta toma o controle de uma empresa (a plataforma só age em último caso). Perfil desligado, login sem perfil e visitante sem login não veem nada.

## Rodar localmente

```bash
npm install
npm run dev        # http://localhost:3000
```

Sem o arquivo `.env.local`, o `npm run dev` abre em **modo demonstração** (dados fictícios só no navegador; login `admin.ti@nexuscorp.com.br` / `nexus@2026`). Os dados da demonstração ficam num pedaço à parte do pacote (`import()` sob demanda): só são baixados quando a demo abre e não pesam no carregamento com o banco.

Para usar um Supabase, copie `.env.example` para `.env.local` e preencha **só** a URL e a chave pública (anon/publishable).

## Testes e verificações

| Comando | O que faz |
|---|---|
| `npm run typecheck` | TypeScript em modo `strict` (tipos do banco em `src/types/database.types.ts`) |
| `npm run lint` | ESLint com regras de TypeScript e de hooks do React |
| `npm test` | testes unitários (Vitest) |
| `npm run test:db` | cenários de banco (RLS, triggers, RPCs) num Postgres descartável — precisa do Docker |
| `npm run check` | typecheck, lint, unitários e build |
| `npm run e2e:preparar` + `npm run test:e2e` | testes de ponta a ponta (Playwright) num Supabase **local** com carga fictícia; `npm run e2e:parar` desliga |

No GitHub Actions:

- **CI** (`.github/workflows/ci.yml`), em todo push e pull request: tipos, lint, unitários, testes do conector MeshCentral, build, testes de banco e `deno check` das edge functions (`supabase/functions`).
- **E2E** (`.github/workflows/e2e.yml`): roda toda madrugada na `main` (03:00 de Brasília) e quando disparado à mão (Actions › E2E › Run workflow). Nunca usa o Supabase de produção. O relatório fica nos artefatos da execução.

## Banco de dados

Um banco novo é montado assim, nesta ordem:

1. `supabase-schema.sql`: linha de base histórica. **Sozinho, ele é inseguro.**
2. Todas as migrations de `supabase/migrations/`, em ordem de nome. Todas podem ser rodadas mais de uma vez (o `test:db` aplica cada uma duas vezes para provar isso).

### Numeração das migrations

O nome é `AAAAMMDDhhmmss_descricao.sql` e a ordem de aplicação é a ordem do nome. **Continue a sequência já usada**: pegue o último prefixo da pasta (hoje em 2027, por exemplo `20270119000000_…`) e use o próximo (`20270120000000_…`). **Nunca use a data de hoje**: ela cairia antes das migrations existentes e a mudança rodaria fora de ordem. Nunca repita um prefixo já usado: o `supabase db push` registra cada migration pelo prefixo.

### Tipos do banco

`src/types/database.types.ts` é gerado — não editar à mão. Depois de mudar o banco, gere de novo a partir das migrations (Supabase local, `supabase gen types typescript --local`, ou um Postgres com as migrations aplicadas e `--db-url`) e formate o arquivo gerado. Assim o código chama tabelas e funções novas sem `as never`.

### Edge Functions

| Função | Para quê |
|---|---|
| `criar-acesso-nexus` | cria o login do colaborador com senha provisória (só T.I.) |
| `cadastrar-conta` | cadastro de uma conta nova pela landing |
| `iniciar-uso-real` | apaga a base de teste para começar o uso real |
| `dados-do-link` | lê nome/preço de um produto a partir do link (pedido de compra) |
| `monitor-receber` | recebe os dados do conector do monitoramento |

Publicação: workflow `deploy-supabase.yml` (migrations com `supabase db push` e funções alteradas com `supabase functions deploy`). A chave `service_role` fica só no servidor do Supabase.

## Configuração do Supabase (painel)

- **Authentication → URL Configuration:** *Site URL* e *Redirect URLs* com o domínio do site (links de convite e recuperação de senha).
- **Authentication → Sign In / Providers:** cadastro aberto **desligado**; contas novas entram pela função `cadastrar-conta` e pessoas pela T.I. em Pessoas e acessos.

## Regras de interface

- **Um nome por tela**, igual no menu e no título: `src/utils/navegacao.ts` é a fonte única dos títulos e do menu de cada perfil. Tela nova = incluir lá.
- **Nada grava sozinho:** edição fica pendente até **Salvar alterações**; **Cancelar** volta ao original (`BarraAlteracoes` + `useRegistrarPendencias`). Exclusões e ações que tiram acesso pedem confirmação.
- **Celular e tablet:** abaixo de 1024px o menu vira gaveta e janelas grandes abrem em tela cheia; listas viram cartões abaixo de 768px.
- **Acessibilidade:** texto mínimo de 12px, contraste AA, foco visível pelo teclado, área de toque de 40px.

## Estrutura

```
src/
  context/                    estado e ações (AppContext, Compras, Recursos, Notificações)
  services/                   Supabase: leitura/gravação por tabela, Storage e RPCs
  components/                 telas por área (assets, servicedesk, rh, compras, custos, monitoramento, plataforma…)
  landing/                    site público, guia/manual e textos legais
  data/                       dados da demonstração (carregados sob demanda) e padrões
  types/database.types.ts     gerado a partir do banco, não editar à mão
supabase/
  migrations/                 mudanças do banco (fonte da verdade)
  functions/                  edge functions (Deno)
  tests/                      apoio (stubs de auth/storage e dados) e cenários de banco
e2e/                          testes de ponta a ponta (Playwright)
conector-meshcentral/         conector que envia os dados das máquinas ao monitoramento
scripts/                      test-db, preparo do E2E, manual em PDF, auditoria visual
```
