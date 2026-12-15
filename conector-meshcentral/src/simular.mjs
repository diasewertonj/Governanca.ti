// Modo --simular: dados falsos para testar o Nexus sem MeshCentral.
// 6 dispositivos; a cada retrato um deles cai ou volta e o disco do PC-FINANCEIRO sobe.

export function criarSimulacao(agora = () => new Date()) {
  const base = [
    { node_id: 'node//simSrv01', nome: 'SRV-ARQUIVOS', hostname: 'SRV-ARQUIVOS', grupo: 'Simulação', so: 'Windows Server 2022', ip: '10.0.0.10', cpu: 'Intel Xeon E-2314', ram_gb: 32, disco_pct: 61, antivirus_ok: true },
    { node_id: 'node//simFw01', nome: 'FW-01', hostname: 'FW-01', grupo: 'Simulação', so: 'pfSense 2.7', ip: '10.0.0.1', ram_gb: 4 },
    { node_id: 'node//simPcRec', nome: 'PC-RECEPCAO', hostname: 'PC-RECEPCAO', grupo: 'Simulação', so: 'Windows 11 Pro', ip: '10.0.1.30', cpu: 'Intel Core i3-12100T', ram_gb: 8, disco_pct: 48, antivirus_ok: true },
    { node_id: 'node//simPcFin', nome: 'PC-FINANCEIRO', hostname: 'PC-FINANCEIRO', grupo: 'Simulação', so: 'Windows 11 Pro', ip: '10.0.1.40', cpu: 'Intel Core i5-12400', ram_gb: 16, disco_pct: 86, antivirus_ok: true },
    { node_id: 'node//simNb01', nome: 'NB-0142', hostname: 'NB-0142', grupo: 'Simulação', so: 'Windows 11 Pro', ip: '192.168.0.14', cpu: 'Intel Core i7-1365U', ram_gb: 16, disco_pct: 70, antivirus_ok: true, fabricante: 'Dell Inc.', modelo: 'Latitude 7440', serie: '5JH8K73', bateria: true, disco_gb: 476.9 },
    // Máquina nova, sem ficha, com todos os dados (para o "Criar equipamento com esses dados")
    { node_id: 'node//simNovo', nome: 'PC-COMPRAS-02', hostname: 'PC-COMPRAS-02', grupo: 'Simulação', so: 'Windows 11 Pro', ip: '10.0.1.52', cpu: 'Intel Core i5-13500T', ram_gb: 16, disco_pct: 22, antivirus_ok: true, fabricante: 'LENOVO', modelo: 'ThinkCentre M70q Gen 4', serie: 'MJ0KX2PL', mac: '8C:16:45:3A:9B:02', bateria: false, disco_gb: 476.9 },
    { node_id: 'node//simLinux', nome: 'pc-teste-linux', hostname: 'pc-teste-linux', grupo: 'Simulação', so: 'Debian GNU/Linux 12 (bookworm)', ip: '172.23.0.1', ram_gb: 2 },
  ];
  const online = new Map(base.map((d) => [d.node_id, true]));
  let rodada = 0;
  // Memória/CPU de cada rodada; o PC-FINANCEIRO fica com a memória alta (abre "Memória alta" após 3 retratos)
  const uso = (d) => {
    const onda = Math.round(Math.sin(rodada + d.nome.length) * 6);
    if (d.node_id === 'node//simPcFin') return { memoria_pct: 93 + (rodada % 3), cpu_pct: 70 + onda };
    if (d.node_id === 'node//simSrv01') return { memoria_pct: 62 + onda, cpu_pct: 25 + Math.abs(onda) };
    return { memoria_pct: 40 + onda + (d.ram_gb <= 4 ? 20 : 0), cpu_pct: 10 + Math.abs(onda) * 2 };
  };

  return {
    retrato() {
      rodada++;
      const fin = base.find((d) => d.node_id === 'node//simPcFin');
      fin.disco_pct = Math.min(97, fin.disco_pct + 2);
      return base.map((d) => ({
        ...d,
        ...(online.get(d.node_id) ? uso(d) : {}),
        online: online.get(d.node_id),
        ultimo_contato: agora().toISOString(),
      }));
    },
    /** Liga/desliga um dispositivo por rodada (o notebook vai e volta, como um reinício) */
    eventos() {
      const alvo = base[(rodada + 2) % base.length];
      const novo = !online.get(alvo.node_id);
      online.set(alvo.node_id, novo);
      return [{ node_id: alvo.node_id, tipo: novo ? 'conectou' : 'desconectou', em: agora().toISOString() }];
    },
  };
}
