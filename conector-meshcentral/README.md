# Conector MeshCentral → Nexus

Roda ao lado do MeshCentral. Lê os dispositivos (hardware, sistema, disco, antivírus) e as conexões
dos agentes e envia para o monitoramento do Nexus (edge function `monitor-receber`).
Os alertas, as regras e as telas ficam no Nexus; o MeshCentral só faz o acesso remoto.

## O que ele envia

- **Retrato** a cada 5 min: todos os dispositivos com as leituras (disco, antivírus etc.).
- **Memória e CPU** junto do retrato: o conector pede o uso atual ao agente de cada máquina online
  (`{ action: 'msg', type: 'cpuinfo', nodeid }`, até 8 ao mesmo tempo, prazo de 15 s; quem não responde segue
  sem esses valores). Não usa terminal nem comandos na máquina. O Nexus abre "Memória alta" com 3 leituras
  seguidas acima de 90% e fecha abaixo de 80% (configurável).
- **Eventos** na hora: agente conectou/desconectou (agrupados em 3 s).
- **Batida** a cada 60 s: o Nexus roda as regras (tolerâncias vencem mesmo sem evento novo).
  Se o banco tiver `pg_cron`, as regras também rodam sozinhas a cada minuto.

## Preparar

1. No MeshCentral, crie um usuário só para a integração, com acesso de leitura aos grupos de dispositivos
   (precisa do direito "detalhes do dispositivo"). Entre com ele e crie um **token de login**
   (Minha conta › Tokens de login). Guarde o usuário `~t:...` e a senha do token.
2. No Nexus, em **Configurações › Monitoramento**, informe o endereço do MeshCentral e clique em
   **Gerar chave do conector** (aparece uma vez).
3. Copie `.env.exemplo` para `.env` e preencha.

## Rodar no docker compose do MeshCentral

Acrescente ao `docker-compose.yml` (ajuste o caminho da pasta):

```yaml
#  conector-nexus:
#    build: ./conector-meshcentral
#    restart: unless-stopped
#    env_file: ./conector-meshcentral/.env
#    depends_on:
#      - meshcentral
```

Na mesma rede do compose, `MESH_URL` pode apontar para o serviço (ex.: `https://meshcentral:443`, com
`MESH_INSECURE=1` se o certificado for o autoassinado do MeshCentral).

## Testar sem MeshCentral

```bash
npm install
npm run simular   # envia 6 dispositivos falsos e liga/desliga um a cada 90 s
npm test          # testes do mapeamento (node --test)
```

## Observações

- O MeshCentral padrão não informa a data da última atualização do Windows: a regra
  "Windows sem atualizar" só dispara se esse dado vier do agente.
- O vínculo com a ficha é automático pelo **nome da máquina** do equipamento no Nexus; o que não casar
  aparece em Configurações › Monitoramento › Dispositivos sem ficha.
