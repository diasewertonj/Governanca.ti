// Cliente do websocket do MeshCentral (control.ashx), com reconexão.
// Protocolo igual ao meshctrl.js oficial: login pelo cabeçalho x-meshauth (usuário + token de login),
// { action: 'getDeviceDetails', type: 'json' } para a lista com hardware e os eventos 'nodeconnect'.
import { cabecalhoMesh, urlControle } from './mapear.mjs';

export async function conectarMesh(cfg, { aoAbrir, aoMensagem, log = console }) {
  const { default: WebSocket } = await import('ws');
  let ws = null;
  let espera = 2000;
  let parado = false;

  const abrir = () => {
    if (parado) return;
    ws = new WebSocket(urlControle(cfg.meshUrl), {
      headers: { 'x-meshauth': cabecalhoMesh(cfg.meshUsuario, cfg.meshToken) },
      rejectUnauthorized: !cfg.meshInseguro,
    });
    ws.on('open', () => {
      espera = 2000;
      log.info?.('MeshCentral conectado');
      aoAbrir?.();
    });
    ws.on('message', (dados) => {
      let msg;
      try {
        msg = JSON.parse(dados.toString());
      } catch {
        return;
      }
      if (msg.action === 'close' && msg.cause) log.error?.(`MeshCentral fechou: ${msg.cause} ${msg.msg || ''}`);
      aoMensagem?.(msg);
    });
    ws.on('close', (codigo) => {
      if (parado) return;
      log.warn?.(`MeshCentral desconectado (${codigo}); nova tentativa em ${Math.round(espera / 1000)} s`);
      setTimeout(abrir, espera);
      espera = Math.min(espera * 2, 60000);
    });
    ws.on('error', (e) => log.error?.(`MeshCentral: ${e.message}`));
  };
  abrir();

  return {
    enviar(obj) {
      if (ws?.readyState === 1) ws.send(JSON.stringify(obj));
    },
    pedirDetalhes() {
      this.enviar({ action: 'getDeviceDetails', type: 'json', responseid: 'nexus' });
    },
    parar() {
      parado = true;
      ws?.close();
    },
  };
}
