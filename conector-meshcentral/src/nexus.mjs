// Envio para a edge function monitor-receber do Nexus.
import { emLotesPorTamanho } from './mapear.mjs';

export function criarEnvio(cfg, log = console) {
  const destino = `${cfg.nexusUrl}/functions/v1/monitor-receber`;

  async function postar(corpo) {
    const headers = { 'Content-Type': 'application/json', 'x-conector-chave': cfg.nexusChave };
    if (cfg.nexusApikey) headers.apikey = cfg.nexusApikey;
    const r = await fetch(destino, { method: 'POST', headers, body: JSON.stringify(corpo), signal: AbortSignal.timeout(30000) });
    const resposta = await r.json().catch(() => ({}));
    if (r.status === 401) throw new Error('Nexus recusou a chave do conector (gere outra em Configurações › Monitoramento)');
    if (!r.ok) throw new Error(`Nexus respondeu ${r.status}: ${resposta.erro || 'erro'}`);
    return resposta;
  }

  return {
    /** Retrato completo (com leituras de disco/antivírus) */
    async retrato(dispositivos) {
      let ultimo = null;
      for (const lote of emLotesPorTamanho(dispositivos)) ultimo = await postar({ tipo: 'snapshot', dispositivos: lote });
      log.info?.(`retrato: ${dispositivos.length} dispositivos · alertas abertos ${ultimo?.abertos ?? '?'}`);
      return ultimo;
    },
    /** Conexões/desconexões dos agentes */
    async eventos(eventos) {
      if (!eventos.length) return null;
      const r = await postar({ tipo: 'evento', eventos });
      log.info?.(`eventos: ${eventos.length}`);
      return r;
    },
    /** Batida de 1 minuto: o Nexus roda as regras (tolerâncias vencem mesmo sem evento novo) */
    batida: () => postar({ tipo: 'batida' }),
  };
}
