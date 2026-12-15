# Tema Nexus para o MeshCentral

Deixa as telas de acesso remoto (Área de trabalho, Terminal e Arquivos) com a cara do Nexus, **sem fork**: usa só a pasta oficial de personalização `meshcentral-web`.

O que muda nas telas abertas pelo Nexus (`viewmode` 11, 12 e 13):

- topo escuro com nome da máquina, status (online/offline) e grupo; abas para alternar entre as 3 telas;
- botões **Abrir no Nexus** (volta para a tela do Nexus de onde o técnico veio) e **Encerrar** (fecha as sessões e a aba);
- barra de botões em português;
- painel lateral com dados da máquina (sistema, IP, grupo, agente, tempo de sessão);
- Terminal: comandos rápidos (disco, usuários logados, DNS, gpupdate...), diferentes para Windows e Linux;
- Arquivos: atalhos de pastas (C:, Usuários, Temporários...).

As outras telas do MeshCentral (lista de dispositivos, login, conta) não mudam.

## Como o tema é carregado

O MeshCentral 1.3.x já inclui, em toda página, `styles/custom.css` e `scripts/custom.js`, e procura primeiro em `meshcentral-web/public/`. Basta colocar os dois arquivos lá. **Não precisa mexer no `config.json`** nem trocar nenhum `.handlebars`.

## Instalar

Estrutura: `meshcentral-tema/public/styles/custom.css` e `meshcentral-tema/public/scripts/custom.js`.

**Docker** (pasta `meshcentral-web` montada em `/opt/meshcentral/meshcentral-web`):

```powershell
Copy-Item -Recurse -Force meshcentral-tema\public <pasta-dados>\meshcentral-web\
docker restart <container-do-meshcentral>
```

**VPS** (instalação com npm): a pasta `meshcentral-web` fica ao lado de `node_modules`:

```bash
cp -r meshcentral-tema/public /opt/meshcentral/meshcentral-web/
sudo systemctl restart meshcentral
```

Reinicie sempre: a pasta `public` só é detectada quando o MeshCentral sobe. Depois, dê Ctrl+F5 no navegador.

## Conferir

Abra uma máquina pelo Nexus (botões Área de trabalho, Terminal, Arquivos) ou direto:
`https://SEU-MESH/?gotonode=<id>&viewmode=11&hide=31&nexus=<url-https-do-nexus-codificada>` (12 = terminal, 13 = arquivos). Sem `nexus=`, o botão "Abrir no Nexus" não aparece.

## Depois de atualizar o MeshCentral

O tema depende de elementos da página `views/default.handlebars`. Antes/depois de atualizar:

```powershell
node meshcentral-tema/conferir-atualizacao.mjs --container meshcentral-teste
# ou: node meshcentral-tema/conferir-atualizacao.mjs /caminho/node_modules/meshcentral
```

Ele avisa se algum elemento sumiu (PROBLEMA) ou se a página mudou desde a versão testada (AVISO). Se só mudou, abra as 3 telas, confira e rode de novo com `--gravar` para registrar a nova versão em `versao-testada.json`.

## Limites conhecidos

- O MeshCentral não expõe CPU/memória/disco em tempo real nessas telas; o painel mostra só dados cadastrais. Uso de recursos fica no Monitoramento do Nexus.
- Chamado vinculado e nome do usuário/setor da ficha não existem no MeshCentral; ficam no Nexus (botão "Abrir no Nexus").
- A tradução cobre os botões e textos mais usados; textos raros (mensagens de erro) continuam em inglês.
