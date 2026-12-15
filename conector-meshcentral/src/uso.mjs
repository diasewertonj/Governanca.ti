// Uso atual de memória e CPU das máquinas online.
// O MeshCentral não guarda isso: só o agente sabe. Pedimos pelo mesmo canal do painel web:
//   { action: 'msg', type: 'cpuinfo', nodeid, tag }  ->  { action: 'msg', type: 'cpuinfo', nodeid, tag,
//     cpu: { cpus: [...], total: % | null }, memory: { total, free, percentConsumed, percentFree }, thermals }
// O agente calcula a CPU pela diferença entre duas leituras: a primeira resposta pode vir com total null,
// então repetimos uma vez depois de alguns segundos. Não precisa de direito de console/terminal.

const pct = (n) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(Math.min(100, Math.max(0, n)) * 10) / 10 : null);

/** Resposta cpuinfo -> { memoria_pct, cpu_pct } (null onde o agente não informou) */
export function mapearUso(msg) {
  const mem = msg?.memory;
  let memoria = pct(mem?.percentConsumed);
  if (memoria == null && Number(mem?.total) > 0 && Number.isFinite(Number(mem?.free)))
    memoria = pct((1 - Number(mem.free) / Number(mem.total)) * 100);
  return { memoria_pct: memoria, cpu_pct: pct(msg?.cpu?.total) };
}

/**
 * Coletor de uso: pede aos agentes com limite de concorrência e prazo; quem não responde fica de fora.
 * enviar(obj) manda ao MeshCentral; tratar(msg) deve receber toda mensagem que chegar.
 */
export function criarColetor(enviar, { limite = 8, prazoMs = 15000, pausaCpuMs = 2500 } = {}) {
  const pendentes = new Map(); // nodeid -> { aoResposta }

  function pedir(nodeid) {
    return new Promise((resolve) => {
      let ultimo = null;
      let tentativas = 1;
      let fim = false;
      const terminar = () => {
        if (fim) return;
        fim = true;
        clearTimeout(limiteTimer);
        clearTimeout(repetir);
        pendentes.delete(nodeid);
        resolve(ultimo && (ultimo.memoria_pct != null || ultimo.cpu_pct != null) ? ultimo : null);
      };
      const pergunta = () => enviar({ action: 'msg', type: 'cpuinfo', nodeid, tag: `nexus:${nodeid}` });
      let repetir = null;
      const limiteTimer = setTimeout(terminar, prazoMs);
      pendentes.set(nodeid, {
        aoResposta(msg) {
          const novo = mapearUso(msg);
          ultimo = { memoria_pct: novo.memoria_pct ?? ultimo?.memoria_pct ?? null, cpu_pct: novo.cpu_pct ?? ultimo?.cpu_pct ?? null };
          if (ultimo.cpu_pct == null && tentativas < 2) {
            tentativas++;
            repetir = setTimeout(pergunta, pausaCpuMs);
          } else terminar();
        },
      });
      pergunta();
    });
  }

  return {
    /** true se a mensagem era uma resposta de uso */
    tratar(msg) {
      if (msg?.action !== 'msg' || msg.type !== 'cpuinfo') return false;
      pendentes.get(msg.nodeid)?.aoResposta(msg);
      return true;
    },
    /** { node_id: { memoria_pct, cpu_pct } } de quem respondeu */
    async coletar(nodeIds) {
      const fila = [...new Set(nodeIds)];
      const saida = {};
      const trabalhador = async () => {
        for (let id = fila.shift(); id !== undefined; id = fila.shift()) {
          const uso = await pedir(id);
          if (uso) saida[id] = uso;
        }
      };
      await Promise.all(Array.from({ length: Math.min(limite, fila.length) }, trabalhador));
      return saida;
    },
  };
}

/** Acrescenta memoria_pct / cpu_pct aos dispositivos online que responderam */
export function comUso(dispositivos, uso) {
  return dispositivos.map((d) => (uso[d.node_id] ? { ...d, ...uso[d.node_id] } : d));
}
