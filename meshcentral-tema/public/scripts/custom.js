/* Tema Nexus para o MeshCentral: topo com maquina/status, "Abrir no Nexus", "Encerrar",
   barra em portugues, painel lateral, comandos rapidos (terminal) e atalhos de pastas (arquivos).
   Carregado automaticamente pelo MeshCentral (meshcentral-web/public/scripts/custom.js).
   So age quando a pagina abre em viewmode 11 (area de trabalho), 12 (terminal) ou 13 (arquivos).
   Usa apenas globais da interface do MeshCentral 1.3.x; se algo faltar, o tema simplesmente nao aparece. */
(function () {
  'use strict';
  var params = new URLSearchParams(location.search);
  var modo = parseInt(params.get('viewmode'), 10);
  if (modo !== 11 && modo !== 12 && modo !== 13) return;

  // Link de volta para a ficha no Nexus (opcional): &nexus=<url https codificada>
  var nexusUrl = params.get('nexus') || '';
  if (!/^https:\/\//i.test(nexusUrl)) nexusUrl = '';

  var NOMES = { 11: 'Área de trabalho', 12: 'Terminal', 13: 'Arquivos' };

  // ---------- Dicionario (texto exato -> portugues) ----------
  var PT = {
    'Connect': 'Conectar', 'Disconnect': 'Desconectar', 'AutoConnect': 'Conectar automático', 'Actions': 'Ações',
    'RDP Connect': 'Conectar por RDP', 'SSH Connect': 'Conectar por SSH', 'SFTP Connect': 'Conectar por SFTP', 'HW Connect': 'Conectar por hardware',
    'Disconnected': 'Desconectado', 'Connected': 'Conectado', 'Connecting...': 'Conectando...', 'Connecting': 'Conectando',
    'Settings...': 'Configurações...', 'Power Actions...': 'Ações de energia...', 'Send': 'Enviar', 'Clipboard': 'Área de transferência',
    'Type': 'Digitar', 'Input': 'Controle', 'Tools': 'Ferramentas', 'Refresh': 'Atualizar', 'Processes': 'Processos', 'Services': 'Serviços',
    'Name': 'Nome', 'Size': 'Tamanho', 'Date': 'Data', 'Upload': 'Enviar arquivo', 'Download': 'Baixar', 'New Folder': 'Nova pasta',
    'New File': 'Novo arquivo', 'Rename': 'Renomear', 'Delete': 'Excluir', 'Copy': 'Copiar', 'Paste': 'Colar', 'Move': 'Mover',
    'Zip': 'Compactar', 'Unzip': 'Descompactar', 'Search': 'Buscar', 'Select All': 'Selecionar tudo', 'Select None': 'Limpar seleção',
    'Go To Folder': 'Ir para a pasta', 'Go To Folder...': 'Ir para a pasta...', 'Cancel': 'Cancelar', 'OK': 'OK', 'Close': 'Fechar',
    'Yes': 'Sim', 'No': 'Não', 'Save': 'Salvar', 'Remote Desktop': 'Área de trabalho remota', 'Focus All': 'Foco em tudo',
    'Server is recording this session': 'O servidor está gravando esta sessão',
    'Perform power actions on the device': 'Ações de energia do equipamento',
    'Edit remote desktop settings': 'Editar configurações da área de trabalho',
    'Toggle tools view': 'Mostrar ou ocultar ferramentas', 'Session time': 'Tempo de sessão',
    'Desktop Session Latency': 'Latência da sessão', 'Refresh the desktop': 'Atualizar a tela',
    'Save a screenshot of the remote desktop': 'Salvar uma imagem da tela', 'Lock the remote computer': 'Bloquear o computador',
    'Remote input is locked': 'Controle remoto bloqueado', 'Remote input is unlocked': 'Controle remoto liberado',
    'Toggle mouse and keyboard input': 'Ligar ou desligar mouse e teclado',
    'Share the device with a guest': 'Compartilhar o equipamento com um convidado',
    'Open chat window to this computer': 'Abrir conversa com este computador',
    'Display a notification on the remote computer': 'Mostrar um aviso no computador',
    'Upload local clipboard to remote device': 'Enviar a área de transferência local',
    'Download remote clipboard to local clipboard': 'Trazer a área de transferência remota',
    'Run a script on this computer': 'Executar um script neste computador',
    'Open a web address on the remote computer': 'Abrir um endereço no computador',
    'Toggle remote desktop background': 'Ligar ou desligar o papel de parede remoto',
    'Record remote desktop session to file': 'Gravar a sessão em arquivo',
    'Full Screen. Hold shift to browser full screen.': 'Tela cheia',
    'Toggle View Mode': 'Alternar modo de visualização', 'Rotate Left': 'Girar à esquerda', 'Rotate Right': 'Girar à direita',
    'Back': 'Voltar'
  };
  function trad(s) { var k = s.trim(); return PT[k] ? s.replace(k, PT[k]) : s; }
  function traduzir(raiz) {
    if (!raiz) return;
    var w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, null), n, lote = [];
    while ((n = w.nextNode())) { if (n.nodeValue && n.nodeValue.trim()) lote.push(n); }
    lote.forEach(function (t) { var v = trad(t.nodeValue); if (v !== t.nodeValue) t.nodeValue = v; });
    raiz.querySelectorAll('input[type=button],input[type=submit]').forEach(function (e) { var v = PT[(e.value || '').trim()]; if (v) e.value = v; });
    raiz.querySelectorAll('[title]').forEach(function (e) { var v = PT[(e.title || '').trim()]; if (v) e.title = v; });
  }
  function traduzirTudo() { ['p11', 'p12', 'p13', 'dialog'].forEach(function (id) { traduzir(document.getElementById(id)); }); }

  // ---------- Dados da maquina ----------
  function g(nome) { try { return (0, eval)(nome); } catch (e) { return undefined; } } // le "var" globais da interface
  var tituloOriginal = (document.title || '').split(' - ')[0];
  function no() {
    var n = g('currentNode'); if (n) return n;
    // modo hide=31: currentNode pode não estar exposto; procura pelo id curto da URL
    var id = params.get('gotonode'), lista = g('nodes');
    if (id && lista && lista.length) { for (var k = 0; k < lista.length; k++) { var x = lista[k]; if (x && x._id && x._id.split('/').pop() === id) return x; } }
    return null;
  }
  function ehWindows(n) { try { return !!g('isWindowsNode') && g('isWindowsNode')(n); } catch (e) { return (n && n.osdesc || '').toLowerCase().indexOf('windows') >= 0; } }
  function online(n) { return !!(n && ((n.conn & 1) || (n.conn & 2) || (n.conn & 4) || (n.conn & 8) || (n.conn & 16))); }
  function grupo(n) { try { var m = g('meshes'); return (m && n.meshid && m[n.meshid] && m[n.meshid].name) || ''; } catch (e) { return ''; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function tempo(ms) { var m = Math.floor(ms / 60000); return (m >= 60 ? Math.floor(m / 60) + ' h ' : '') + (m % 60) + ' min'; }

  // ---------- Acoes ----------
  function ir(destino) {
    // troca de tela recarregando com o viewmode novo: funciona mesmo sem as variáveis internas da interface
    if (destino === modo) return;
    var u = new URL(location.href); u.searchParams.set('viewmode', String(destino)); location.href = u.toString();
  }
  function parar(nome) { try { var o = g(nome); if (o && o.Stop) o.Stop(); } catch (e) { } }
  function encerrar() {
    parar('desktop'); parar('terminal'); parar('files');
    try { window.close(); } catch (e) { }
    setTimeout(function () { if (nexusUrl) location.href = nexusUrl; else try { g('goBack')(); } catch (e) { } }, 150);
  }
  function enviarComando(cmd) {
    var t = g('terminal');
    if (!t || !t.sendText || t.State !== 3) { alert('Conecte o terminal antes de usar os comandos rápidos.'); return; }
    t.sendText(cmd + '\r');
  }
  function abrirPasta(caminho) {
    var f = g('files');
    if (!f || !f.sendText || f.State !== 3) { alert('Conecte o acesso a arquivos antes de usar os atalhos.'); return; }
    try { (0, eval)('p13targetpath = ' + JSON.stringify(caminho)); g('p13storeCurrentPath')(caminho); } catch (e) { }
    f.sendText({ action: 'ls', reqid: 1, path: caminho });
  }

  var CMD_WIN = [
    ['Espaço em disco', 'Get-PSDrive -PSProvider FileSystem | Select Name,@{n="Usado(GB)";e={[math]::Round($_.Used/1GB,1)}},@{n="Livre(GB)";e={[math]::Round($_.Free/1GB,1)}}'],
    ['Usuários logados', 'query user'], ['Liberar DNS', 'ipconfig /flushdns'], ['gpupdate /force', 'gpupdate /force'],
    ['Últimos reinícios', 'Get-WinEvent -FilterHashtable @{LogName="System";Id=6005} -MaxEvents 5 | Select TimeCreated'],
    ['Configuração de rede', 'ipconfig /all'], ['Reiniciar spooler', 'Restart-Service Spooler']
  ];
  var CMD_LIN = [
    ['Espaço em disco', 'df -h'], ['Usuários logados', 'who'], ['Memória', 'free -h'], ['Últimos reinícios', 'last -x reboot | head -5'],
    ['Configuração de rede', 'ip a'], ['Serviços com falha', 'systemctl --failed']
  ];
  var PASTAS_WIN = [['Disco C:', 'C:/'], ['Usuários', 'C:/Users'], ['Temporários', 'C:/Windows/Temp'], ['Arquivos de programas', 'C:/Program Files']];
  var PASTAS_LIN = [['Raiz', '/'], ['Pasta pessoal (home)', '/home'], ['Logs', '/var/log'], ['Temporários', '/tmp']];

  // ---------- Interface ----------
  var topo, lateral, ultimoNo = null, inicio = Date.now();

  function montar() {
    topo = document.createElement('div'); topo.id = 'nx-top';
    topo.innerHTML = '<div class="nx-logo">N</div><div class="nx-maq"><b id="nx-nome">Equipamento</b><span id="nx-sub"></span></div>' +
      '<div class="nx-tabs"><a data-m="11">Área de trabalho</a><a data-m="12">Terminal</a><a data-m="13">Arquivos</a></div><div class="nx-sp"></div>' +
      '<button class="nx-b" id="nx-painel" type="button">Dados da máquina</button>' +
      (nexusUrl ? '<button class="nx-b nx-p" id="nx-abrir" type="button">Abrir no Nexus</button>' : '') +
      '<button class="nx-b nx-r" id="nx-fim" type="button">Encerrar</button>';
    document.body.insertBefore(topo, document.body.firstChild);
    topo.querySelectorAll('.nx-tabs a').forEach(function (a) { a.onclick = function () { ir(parseInt(a.getAttribute('data-m'), 10)); }; });
    topo.querySelector('#nx-fim').onclick = encerrar;
    var ab = topo.querySelector('#nx-abrir'); if (ab) ab.onclick = function () { window.open(nexusUrl, '_blank', 'noopener'); };
    topo.querySelector('#nx-painel').onclick = function () { document.body.classList.toggle('nx-side'); window.dispatchEvent(new Event('resize')); };

    lateral = document.createElement('aside'); lateral.id = 'nx-side';
    document.body.appendChild(lateral);
    lateral.addEventListener('click', function (e) {
      var s = e.target.closest('[data-cmd]'); if (s) { enviarComando(s.getAttribute('data-cmd')); return; }
      s = e.target.closest('[data-dir]'); if (s) abrirPasta(s.getAttribute('data-dir'));
    });
    document.body.classList.add('nx', 'nx-side');
    window.dispatchEvent(new Event('resize'));
  }

  function atualizar() {
    var n = no(); if (!topo) return;
    if (!n) { if (tituloOriginal) topo.querySelector('#nx-nome').textContent = tituloOriginal; return; }
    var on = online(n), v = modoAtual();
    topo.querySelector('#nx-nome').textContent = n.name || 'Equipamento';
    topo.querySelector('#nx-sub').innerHTML = '<span class="nx-dot' + (on ? ' on' : '') + '"></span>' + (on ? 'Online' : 'Offline') + (grupo(n) ? ' · ' + esc(grupo(n)) : '');
    topo.querySelectorAll('.nx-tabs a').forEach(function (a) { a.classList.toggle('on', parseInt(a.getAttribute('data-m'), 10) === v); });
    document.title = (n.name || 'Equipamento') + ' · ' + NOMES[v] + ' · Nexus';
    if (ultimoNo === n._id + ':' + v && lateral.dataset.pronto) return;
    ultimoNo = n._id + ':' + v; lateral.dataset.pronto = '1';
    var win = ehWindows(n), h = '<h4>Máquina</h4><div class="nx-kv">' +
      '<span>Sistema</span><div>' + esc(n.osdesc || '—') + '</div>' +
      '<span>Nome</span><div>' + esc(n.host || n.name || '—') + '</div>' +
      '<span>IP</span><div>' + esc(n.ip || '—') + '</div>' +
      '<span>Grupo</span><div>' + esc(grupo(n) || '—') + '</div>' +
      (n.agent && n.agent.ver ? '<span>Agente</span><div>' + esc(n.agent.ver) + '</div>' : '') +
      '<span>Sessão</span><div id="nx-tempo">0 min</div></div>';
    if (v === 12) {
      h += '<h4>Comandos rápidos</h4><div class="nx-quick">' + (win ? CMD_WIN : CMD_LIN).map(function (c) { return '<span data-cmd="' + esc(c[1]) + '">' + esc(c[0]) + '</span>'; }).join('') + '</div>' +
        '<h4>Atenção</h4><div class="nx-aviso">Os comandos rodam direto no equipamento. Para equipamentos sempre ligados, combine uma janela de manutenção antes de reiniciar serviços.</div>';
    } else if (v === 13) {
      h += '<h4>Atalhos de pastas</h4><div class="nx-quick">' + (win ? PASTAS_WIN : PASTAS_LIN).map(function (c) { return '<span data-dir="' + esc(c[1]) + '">' + esc(c[0]) + '</span>'; }).join('') + '</div>' +
        '<h4>Dica</h4><div class="nx-mut">Arraste arquivos para a lista para enviá-los ao equipamento.</div>';
    } else {
      h += '<h4>Dica</h4><div class="nx-mut">Use "Ações" para reiniciar ou desligar, e "Digitar" para enviar texto ao equipamento.</div>';
    }
    lateral.innerHTML = h;
  }
  function modoAtual() { var v = parseInt(g('xxcurrentView'), 10); return (v === 11 || v === 12 || v === 13) ? v : modo; }

  function ciclo() { atualizar(); traduzirTudo(); var t = document.getElementById('nx-tempo'); if (t) t.textContent = tempo(Date.now() - inicio); }

  function iniciar() {
    if (!document.body) return setTimeout(iniciar, 50);
    montar(); ciclo();
    setInterval(ciclo, 1500);
    new MutationObserver(function () { clearTimeout(iniciar.t); iniciar.t = setTimeout(traduzirTudo, 120); }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
