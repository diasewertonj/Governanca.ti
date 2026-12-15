# Tema Nexus para o MeshCentral

Deixa o MeshCentral com a cara do Nexus, **sem fork**: usa só a pasta oficial de personalização `meshcentral-web` (arquivos `styles/custom.css` e `scripts/custom.js`, que o MeshCentral 1.3.x já carrega em toda página).

## O que muda

| Tela | O que muda |
|---|---|
| **Login** | Fundo escuro com brilho azul, marca "N" e "Acesso remoto", cartão arredondado, campos e botão azul Nexus, ícone (favicon) do Nexus, título "Entrar". |
| **Painel principal** (dispositivos, grupos, menus, abas do topo, tabelas, menus de contexto, rolagem) | Cores, bordas, cantos e fonte do Nexus; escuro por padrão (botão de modo noturno do MeshCentral continua trocando para o claro, que também é Nexus). |
| **Janelas** (inclui "Ação do dispositivo") | Fundo, cabeçalho, campos e botões no padrão Nexus; botão de confirmar em azul. |
| **Área de trabalho / Terminal / Arquivos** (`viewmode` 11, 12, 13) | Topo com máquina, status e abas; botões **Abrir no Nexus** e **Encerrar**; painel lateral recolhível (260 px); na área de trabalho, barra com Conectar, Controlar, Só ver, Monitor, Qualidade, Ctrl+Alt+Del, Copiar/Colar texto, Tela cheia, Gravar, Ajustes e latência. |

Português: o MeshCentral tem tradução `pt-br` nativa. O tema só traduz o que ela não cobre (rótulos soltos dos arquivos e do terminal).

### Barra da área de trabalho: cada botão chama a função nativa

Conectar/Desconectar (`connectbutton1`/`disconnectbutton1`), Controlar/Só ver (`DeskControl` + `toggleKvmControl`), Monitor (o seletor nativo é movido para a barra), Qualidade (`desktopsettings.quality` + `SendCompressionLevel`: automática 40, alta 75, rápida 20), Ctrl+Alt+Del (`desktop.m.sendcad`), Copiar/Colar texto (`deskClipboardInFunction`/`deskClipboardOutFunction`), Tela cheia (`deskToggleFull`), Gravar (`deskRecordSession`, só aparece se o servidor permitir), Ajustes (`showDesktopSettings`). A barra nativa de cima e a de baixo ficam escondidas (continuam existindo). O MeshCentral não informa quadros por segundo; só latência. No terminal e em arquivos a barra nativa continua (restilizada) e os atalhos ficam no painel lateral.

### Painel lateral

- **Máquina**: sistema, nome, IP, usuário/setor/local (do Nexus), grupo, agente, tempo de sessão.
- **Uso agora**: barras de CPU, memória e disco, **se o Nexus mandar** (veja abaixo).
- **Ações rápidas** (área de trabalho): Reiniciar (pede confirmação; ação de energia do MeshCentral), Bloquear tela, Gerenciador de tarefas (processos), Enviar mensagem.
- **Comandos rápidos** (terminal) e **Atalhos de pastas** (arquivos).
- **Chamado**: `#código · título`, se o Nexus mandar.
- O botão **Dados da máquina** abre/fecha o painel; a escolha fica guardada no navegador. O painel sempre monta, mesmo sem dados do equipamento (mostra o que tiver).

### Dados que só o Nexus tem (fragmento da URL)

O Nexus abre `https://MESH/?gotonode=<id>&viewmode=11&hide=31&nexus=<url>#nx=<base64 de JSON>`. O que vem depois do `#` **não vai para o servidor**. JSON aceito: `{nome, modelo, pessoa, setor, local, so, ip, cpu, ram, disco, chamado: {codigo, titulo}}` (cpu/ram/disco em %). Gerado por `linkMesh()` / `dadosMeshDe()` em `src/utils/monitoramento.ts`. Sem o fragmento, o tema usa só o que o MeshCentral sabe da máquina.

## Idioma padrão em português

O MeshCentral não tem "idioma padrão do servidor"; ele escolhe pelo `?lang=` da URL, depois pelo idioma salvo na conta (Minha conta › idioma) e por fim pelo navegador. Para forçar português para todos, o `custom.js` redireciona **uma vez** para `?lang=pt-br` quando a URL não traz `lang`, e guarda a escolha no navegador. Para usar outro idioma, abra uma vez com `?lang=en` (ou outro código); a escolha passa a valer naquele navegador. Cada pessoa também pode escolher em **Minha conta**.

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

Reinicie sempre (a pasta `public` só é detectada quando o MeshCentral sobe) e dê Ctrl+F5 no navegador.

## Opções sugeridas para o `config.json` (o dono aplica; o tema não mexe nele)

Dentro de `"domains": { "": { ... } }`:

```json
"title": "Nexus",
"title2": "Acesso remoto",
"footer": "Nexus · Governança de T.I.",
"welcomeText": "Acesso remoto aos equipamentos da sua empresa. Entre com o usuário e a senha que o suporte informou.",
"nightMode": 1,
"showLanguageSelect": false
```

- `title` / `title2`: nome e subtítulo no topo e na aba do navegador (hoje: "Nexus - Acesso remoto (teste)").
- `footer`: texto do rodapé (aceita HTML simples).
- `welcomeText`: texto da página de entrada (o tema o deixa discreto).
- `nightMode`: `1` força o modo escuro para todos (sem botão para trocar); `2` força o claro; sem a linha, o tema começa escuro e cada pessoa pode trocar.
- `showLanguageSelect`: `true` mostra o seletor de idioma no login.
- Logo própria: `"titlePicture": "logo-nexus.png"` (topo do painel) e `"loginPicture": "logo-nexus.png"` (login), com o arquivo na pasta `meshcentral-data`. A imagem do login aparece acima do título; se ela já trouxer o logotipo, apague o bloco `.nx-login-brand` no `custom.js` para não repetir o "N".
- Não use `siteStyle` 2 ou 3: o tema foi feito para a interface padrão (1).

## Trocar a logo / o "N"

O "N" azul é desenhado em texto (login, topo das telas remotas e ícone da aba). Para trocar: no `custom.js` altere `NOME_FAV` (ícone) e o trecho `nx-login-brand`; no `custom.css` as classes `.nx-logo-lg` (login) e `#nx-top .nx-logo` (telas remotas).

## Conferir

Abra uma máquina pelo Nexus (botões Área de trabalho, Terminal, Arquivos) ou direto:
`https://SEU-MESH/?gotonode=<id>&viewmode=11&hide=31&nexus=<url-https-do-nexus-codificada>#nx=<base64>` (12 = terminal, 13 = arquivos). Sem `nexus=`, o botão "Abrir no Nexus" não aparece. O tema não tem como ser testado sem login no MeshCentral; confira as telas depois de instalar.

## Depois de atualizar o MeshCentral

O tema depende de elementos de `views/default.handlebars` e `views/login.handlebars`. Antes/depois de atualizar:

```powershell
node meshcentral-tema/conferir-atualizacao.mjs --container meshcentral-teste
# ou: node meshcentral-tema/conferir-atualizacao.mjs /caminho/node_modules/meshcentral
```

Ele avisa se algum elemento sumiu (PROBLEMA) ou se a página mudou desde a versão testada (AVISO). Se só mudou, abra login, painel e as 3 telas, confira e rode de novo com `--gravar` para registrar a nova versão em `versao-testada.json`.

## Limites conhecidos

- O MeshCentral não expõe CPU/memória/disco em tempo real nessas telas; as barras vêm do Nexus (monitoramento) no momento em que o link é aberto.
- "Reiniciar" usa a ação de energia 3 do MeshCentral (reiniciar); confira no primeiro uso.
- Pontos do painel principal que usam cores fixas no `style.css` do MeshCentral podem sobrar claros no modo escuro; ajuste em `custom.css` conforme aparecerem.
- A tradução cobre os textos mais usados; mensagens raras de erro continuam em inglês.
