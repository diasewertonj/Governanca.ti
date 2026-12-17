// Conector MeshCentral -> Nexus.
// Retrato completo a cada RETRATO_MIN (padrão 5 min), eventos de conexão na hora (agrupados em 3 s)
// e batida a cada BATIDA_SEG (padrão 60 s) para o Nexus rodar as regras dos alertas.
import { lerConfig } from './config.mjs';
import { criarEnvio } from './nexus.mjs';
import { mapearDetalhes, mapearEvento, pedeRetrato } from './mapear.mjs';
import { criarSimulacao } from './simular.mjs';
import { criarColetor, comUso } from './uso.mjs';
import { criarColetorComandos, criarMemoria } from './ampliado.mjs';

const simular = process.argv.includes('--simular');
const hora = () => new Date().toISOString().slice(11, 19);
const log = {
  info: (m) => console.log(`${hora()} ${m}`),
  warn: (m) => console.warn(`${hora()} ${m}`),
  error: (m) => console.error(`${hora()} ${m}`),
};

let cfg;
try {
  cfg = lerConfig({ simular });
} catch (e) {
  log.error(e.message);
  process.exit(1);
}
const nexus = criarEnvio(cfg, log);
const falhou = (onde) => (e) => log.error(`${onde}: ${e.message}`);

setInterval(() => nexus.batida().catch(falhou('batida')), cfg.batidaSeg * 1000);

if (simular) {
  log.info('Modo simulação: enviando dados falsos para o Nexus');
  const sim = criarSimulacao();
  const rodar = () => nexus.retrato(sim.retrato()).catch(falhou('retrato'));
  rodar();
  setInterval(rodar, cfg.retratoMin * 60000);
  setInterval(() => nexus.eventos(sim.eventos()).catch(falhou('eventos')), 90000);
} else {
  const { conectarMesh } = await import('./mesh.mjs');
  let fila = [];
  let timer = null;
  let retratoPendente = null;
  const descarregar = () => {
    timer = null;
    const lote = fila;
    fila = [];
    nexus.eventos(lote).catch(falhou('eventos'));
  };

  // Memória e CPU: só de quem está online; se o agente não responder no prazo, o retrato segue sem esses valores
  const coletor = criarColetor((o) => mesh.enviar(o));
  // Ampliado (hardware, BitLocker, usuários, programas, atualizações, bateria): script leve a cada retrato, completo a cada 6 h
  const comandos = criarColetorComandos((o) => mesh.enviar(o), { log });
  const memoria = criarMemoria();
  let coletando = false;
  const enviarRetrato = async (msg) => {
    let lista = mapearDetalhes(msg);
    if (!coletando) {
      coletando = true;
      try {
        const uso = await coletor.coletar(lista.filter((d) => d.online).map((d) => d.node_id));
        lista = comUso(lista, uso);
      } catch (e) {
        log.warn(`uso de memória/CPU: ${e.message}`);
      } finally {
        coletando = false;
      }
    }
    try {
      lista = memoria.aplicar(lista, await comandos.coletar(memoria.planos(lista)));
    } catch (e) {
      log.warn(`dados ampliados: ${e.message}`);
    }
    await nexus.retrato(lista);
  };

  const mesh = await conectarMesh(cfg, {
    log,
    aoAbrir: () => mesh.pedirDetalhes(),
    aoMensagem: (msg) => {
      if (coletor.tratar(msg) || comandos.tratar(msg)) return;
      if (msg.action === 'getDeviceDetails') {
        enviarRetrato(msg).catch(falhou('retrato'));
        return;
      }
      const ev = mapearEvento(msg);
      if (ev) {
        fila.push(ev);
        timer ??= setTimeout(descarregar, 3000);
      } else if (pedeRetrato(msg) && !retratoPendente) {
        // Dispositivo novo/renomeado/removido: retrato novo em 10 s (agrupa mudanças em sequência)
        retratoPendente = setTimeout(() => {
          retratoPendente = null;
          mesh.pedirDetalhes();
        }, 10000);
      }
    },
  });
  setInterval(() => mesh.pedirDetalhes(), cfg.retratoMin * 60000);

  const sair = () => {
    mesh.parar();
    process.exit(0);
  };
  process.on('SIGTERM', sair);
  process.on('SIGINT', sair);
}
