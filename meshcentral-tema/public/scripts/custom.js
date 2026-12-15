/* Tema Nexus para o MeshCentral.
   Carregado automaticamente pelo MeshCentral (meshcentral-web/public/scripts/custom.js) em todas as paginas.
   1) Em todas as paginas: idioma padrao portugues, icone Nexus, tema escuro por padrao, marca "N" no login.
   2) Em viewmode 11 (area de trabalho), 12 (terminal) e 13 (arquivos): topo Nexus, barra de ferramentas, painel lateral
      com dados da maquina (os do Nexus chegam no fragmento da URL: #nx=<base64 de JSON>).
   Usa apenas globais da interface do MeshCentral 1.3.x; se algo faltar, o tema simplesmente nao aparece. */
(function () {
  'use strict';
  var params = new URLSearchParams(location.search);
  var LOGO_SIMBOLO = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='26 16 108 118'><polygon points='80,22 126,48.5 126,101.5 80,128 34,101.5 34,48.5' fill='none' stroke='#2563eb' stroke-width='7' stroke-linejoin='round'/><line x1='80' y1='75' x2='80' y2='36' stroke='#2563eb' stroke-width='6' stroke-linecap='round'/><line x1='80' y1='75' x2='113' y2='94' stroke='#2563eb' stroke-width='6' stroke-linecap='round'/><line x1='80' y1='75' x2='47' y2='94' stroke='#2563eb' stroke-width='6' stroke-linecap='round'/><circle cx='80' cy='75' r='14' fill='#14b8a6'/><circle cx='80' cy='36' r='9' fill='#2563eb'/><circle cx='113' cy='94' r='9' fill='#2563eb'/><circle cx='47' cy='94' r='9' fill='#2563eb'/></svg>";
  var LOGO_COMPLETA = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 520 160' role='img' aria-label='Nexus'><polygon points='80,22 126,48.5 126,101.5 80,128 34,101.5 34,48.5' fill='none' stroke='#2563eb' stroke-width='7' stroke-linejoin='round'/><line x1='80' y1='75' x2='80' y2='36' stroke='#2563eb' stroke-width='6' stroke-linecap='round'/><line x1='80' y1='75' x2='113' y2='94' stroke='#2563eb' stroke-width='6' stroke-linecap='round'/><line x1='80' y1='75' x2='47' y2='94' stroke='#2563eb' stroke-width='6' stroke-linecap='round'/><circle cx='80' cy='75' r='14' fill='#14b8a6'/><circle cx='80' cy='36' r='9' fill='#2563eb'/><circle cx='113' cy='94' r='9' fill='#2563eb'/><circle cx='47' cy='94' r='9' fill='#2563eb'/><text x='160' y='100' font-family='Plus Jakarta Sans, Segoe UI, Arial, sans-serif' font-size='72' font-weight='700' fill='#ffffff' letter-spacing='-1'>nexus</text></svg>";
  var NOME_FAV = 'data:image/svg+xml,' + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 160 160'><polygon points='80,14 136,46 136,114 80,146 24,114 24,46' fill='#ffffff' stroke='#2563eb' stroke-width='12' stroke-linejoin='round'/><line x1='80' y1='80' x2='80' y2='34' stroke='#2563eb' stroke-width='10' stroke-linecap='round'/><line x1='80' y1='80' x2='120' y2='103' stroke='#2563eb' stroke-width='10' stroke-linecap='round'/><line x1='80' y1='80' x2='40' y2='103' stroke='#2563eb' stroke-width='10' stroke-linecap='round'/><circle cx='80' cy='80' r='18' fill='#14b8a6'/><circle cx='80' cy='34' r='12' fill='#2563eb'/><circle cx='120' cy='103' r='12' fill='#2563eb'/><circle cx='40' cy='103' r='12' fill='#2563eb'/></svg>");
  

  // ---------- 1. Idioma padrao: portugues (a traducao pt-br e nativa do MeshCentral) ----------
  // Ordem: ?lang= na URL (e guarda a escolha) > escolha guardada > portugues. Para ficar em ingles: abra uma vez com ?lang=en.
  try {
    var lp = params.get('lang');
    if (lp) { localStorage.setItem('nxLang', lp); }
    else if (/(^|\/)(login)?$/.test(location.pathname) || /\/default$/.test(location.pathname)) {
      var pref = localStorage.getItem('nxLang') || 'pt-br';
      var u0 = new URL(location.href); u0.searchParams.set('lang', pref);
      if (!window.__nxLang) { window.__nxLang = 1; location.replace(u0.toString()); return; }
    }
    // tema escuro por padrao (o botao de modo noturno do MeshCentral continua funcionando)
    if (localStorage.getItem('_nightMode') === null) localStorage.setItem('_nightMode', '1');
  } catch (e) { /* sem armazenamento: segue como esta */ }

  // ---------- 2. Icone e marca ----------
  function iconeNexus() {
    document.querySelectorAll('link[rel="shortcut icon"],link[rel="icon"]').forEach(function (l) { l.parentNode.removeChild(l); });
    var l = document.createElement('link'); l.rel = 'icon'; l.type = 'image/svg+xml'; l.href = NOME_FAV; document.head.appendChild(l);
  }
  function marcaLogin() {
    var cel = document.getElementById('logincell');
    if (!cel || cel.querySelector('.nx-login-brand')) return;
    var b = document.createElement('div'); b.className = 'nx-login-brand';
    var t1 = (document.querySelector('#masthead .title') || {}).textContent || 'Nexus', t2 = (document.querySelector('#masthead .title2') || {}).textContent || 'Acesso remoto';
    b.innerHTML = '<div class="nx-logo-full">' + LOGO_COMPLETA + '</div><div class="nx-login-t2"></div>';
    b.querySelector('.nx-login-t2').textContent = t2.trim() || 'Acesso remoto';
    cel.insertBefore(b, cel.firstChild);
    var lp = document.getElementById('loginpanel'), ant = lp && lp.previousElementSibling;
    if (ant && ant !== b && !ant.classList.contains('nx-login-brand') && (ant.querySelector('sup') || /Nexus/i.test(ant.textContent))) ant.style.setProperty('display', 'none', 'important');
    var f = document.createElement('div'); f.className = 'nx-login-foot'; f.textContent = 'Nexus · Governança de T.I.';
    cel.appendChild(f);
    document.title = document.title.replace(/ - Login$/i, ' · Entrar');
  }
  function aoCarregar() {
    iconeNexus();
    if (document.body && document.body.classList.contains('login')) marcaLogin();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', aoCarregar); else aoCarregar();

  // ---------- 2b. Painel principal: marcas de SO, estado e tipo de cartao (so CSS desenha os icones) ----------
  function osDe(t, ag) {
    t = String(t || '').toLowerCase();
    if (/windows/.test(t)) return 'windows'; if (/android/.test(t)) return 'android';
    if (/mac ?os|darwin|os x/.test(t)) return 'mac'; if (/ubuntu/.test(t)) return 'ubuntu'; if (/debian/.test(t)) return 'debian';
    if (/linux|fedora|centos|red ?hat|rhel|suse|arch|alpine|mint|raspbian/.test(t)) return 'linux';
    if (ag === 4 || ag === 3) return 'windows'; if (ag === 29 || ag === 16) return 'mac'; if (ag === 6 || ag === 5) return 'linux';
    return '';
  }
  function setAttr(e, k, v) { if (!e) return; if (v) { if (e.getAttribute(k) !== v) e.setAttribute(k, v); } else if (e.hasAttribute(k)) e.removeAttribute(k); }
  function noPorId(id) { try { return (0, eval)('getNodeFromId')(id); } catch (e) { return null; } }
  function marcarPainel() {
    var b = document.body; if (!b || b.classList.contains('login') || b.classList.contains('nx')) return;
    document.querySelectorAll('.bar18').forEach(function (r) {
      var ic = r.querySelector('.deviceBarIcon'); var m = ic && /gotoDevice\('([^']+)'/.exec(ic.getAttribute('onmouseup') || ''); if (!m) return;
      var n = noPorId(m[1]); if (!n) return;
      setAttr(r, 'data-os', osDe(n.osdesc, n.agent && n.agent.id)); r.setAttribute('data-on', (n.conn & 1) || (n.conn & 2) || (n.conn & 4) || (n.conn & 8) || (n.conn & 16) ? '1' : '0');
    });
    var cn; try { cn = (0, eval)('currentNode'); } catch (e) { cn = null; }
    var so = cn ? osDe(cn.osdesc, cn.agent && cn.agent.id) : '';
    document.querySelectorAll('#p10deviceName,#p17deviceName,#p18deviceName,#p16deviceName,#p15deviceName').forEach(function (e) { setAttr(e, 'data-os', so); });
    document.querySelectorAll('#p10html td.style7').forEach(function (td) {
      if (/operating system|sistema operacional/i.test(td.textContent)) setAttr(td.nextElementSibling, 'data-os', so);
    });
    document.querySelectorAll('#p17info2 .DevSt').forEach(function (d) {
      var t = d.textContent.toLowerCase(), k = 'info';
      if (/operating|sistema/.test(t)) { k = 'os'; setAttr(d, 'data-os', so); }
      else if (/agent|agente/.test(t)) k = 'agent'; else if (/network|rede|adapter/.test(t)) k = 'net';
      else if (/memor/.test(t)) k = 'mem'; else if (/storage|disk|armazen|drive/.test(t)) k = 'disk';
      else if (/bios|board|placa|process|cpu/.test(t)) k = 'cpu'; else if (/antiv|secur|segur|firewall/.test(t)) k = 'shield';
      setAttr(d, 'data-ic', k);
    });
    var OPT = { 'All Logs': 'Todos os registros', 'Agent Logs': 'Registros do agente', 'Relay Logs': 'Registros de relay', 'Manual Logs': 'Registros manuais', 'Run Command Logs': 'Registros de comandos', 'Batch Upload Logs': 'Registros de envio em lote', 'Change Node Logs': 'Registros de alteracao de dispositivo', 'Remove Node Logs': 'Registros de remocao de dispositivo', 'No limit': 'Sem limite' };
    document.querySelectorAll('#p3filterevents option, #p3limitdropdown option, #p16filterevents option, #p31filterevents option, #p16limitdropdown option, #p31limitdropdown option').forEach(function (o) {
      var v = OPT[o.text.trim()]; if (!v) { var m = /^Last (\d+)$/.exec(o.text.trim()); if (m) v = '\u00DAltimos ' + m[1]; }
      if (v) o.text = v;
    });
    var BTN = { 'Show server configuration': 'Ver configuração do servidor' };
    document.querySelectorAll('#p6 input[type=button], #p6 button, #p6 a').forEach(function (b) {
      var k = (b.value || b.textContent || '').trim(); if (BTN[k]) { if (b.tagName === 'INPUT') b.value = BTN[k]; else b.textContent = BTN[k]; }
    });
    document.querySelectorAll('#p3events td.style10, #p16events td.style10, #p31events td.style10').forEach(function (td) {
      if (td.getAttribute('data-nx')) return; td.setAttribute('data-nx', '1');
      var n = td.firstChild; if (!n || n.nodeType !== 3) return; var i = n.nodeValue.indexOf(' - '); if (i < 1 || i > 24) return;
      var sp = document.createElement('span'); sp.className = 'nx-ev-t'; sp.textContent = n.nodeValue.slice(0, i);
      n.nodeValue = n.nodeValue.slice(i + 3); td.insertBefore(sp, n);
    });
  }
  function iniciarPainel() {
    if (!document.body) return setTimeout(iniciarPainel, 80);
    setInterval(function () { try { marcarPainel(); } catch (e) { } }, 1500);
    new MutationObserver(function () { clearTimeout(iniciarPainel.t); iniciarPainel.t = setTimeout(function () { try { marcarPainel(); } catch (e) { } }, 200); }).observe(document.body, { childList: true, subtree: true });
  }
  iniciarPainel();
  var modo = parseInt(params.get('viewmode'), 10);
  if (modo !== 11 && modo !== 12 && modo !== 13) return;

  // ---------- 3. Telas de acesso remoto ----------
  // Link de volta para a ficha no Nexus (opcional): &nexus=<url https codificada>
  var nexusUrl = params.get('nexus') || '';
  if (!/^https:\/\//i.test(nexusUrl)) nexusUrl = '';

  // Dados que so o Nexus tem: #nx=<base64 de JSON {nome,modelo,pessoa,setor,local,so,ip,cpu,ram,disco,chamado:{codigo,titulo}}>
  var chaveNx = 'nx:' + (params.get('gotonode') || '');
  var NX = (function () {
    var bruto = null, m = /(?:^|[#&])nx=([^&]+)/.exec(location.hash || '');
    try {
      if (m) { bruto = JSON.parse(decodeURIComponent(escape(atob(decodeURIComponent(m[1]))))); sessionStorage.setItem(chaveNx, JSON.stringify(bruto)); }
      else { var s = sessionStorage.getItem(chaveNx); if (s) bruto = JSON.parse(s); }
    } catch (e) { bruto = null; }
    return (bruto && typeof bruto === 'object') ? bruto : {};
  })();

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
    'Back': 'Voltar', 'Human Readable': 'Tamanhos legíveis', 'GoTo': 'Ir para', 'Open': 'Abrir', 'Fecho eclair': 'Compactar (zip)', 'Zip': 'Compactar (zip)', 'Unzip': 'Descompactar', 'Upload Files': 'Enviar arquivos', 'Open in new tab': 'Abrir em nova aba', 'Edit': 'Editar', 'Create': 'Criar', 'Home': 'Início', 'Refresh the file list': 'Atualizar a lista'
  };
  function trad(s) { var k = s.trim(); return PT[k] ? s.replace(k, PT[k]) : s; }
  function traduzir(raiz) {
    if (!raiz) return;
    var w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, null), n, lote = [];
    while ((n = w.nextNode())) { if (n.nodeValue && n.nodeValue.trim()) lote.push(n); }
    lote.forEach(function (t) { var v = trad(t.nodeValue); if (v !== t.nodeValue) t.nodeValue = v; });
    raiz.querySelectorAll('input[type=button],input[type=submit]').forEach(function (e) { var v = PT[(e.value || '').trim()]; if (v) e.value = v; });
    raiz.querySelectorAll('[title]').forEach(function (e) { var v = PT[(e.title || '').trim()]; if (v) e.title = v; });
    raiz.querySelectorAll('option').forEach(function (e) { var v = PT[(e.text || '').trim()]; if (v) e.text = v; });
  }
  function traduzirTudo() { ['p11', 'p12', 'p13', 'dialog'].forEach(function (id) { traduzir(document.getElementById(id)); }); }

  // ---------- Dados da maquina ----------
  function g(nome) { try { return (0, eval)(nome); } catch (e) { return undefined; } } // le "var" globais da interface
  var tituloOriginal = (document.title || '').split(' - ')[0];
  var curto = params.get('gotonode') || '';
  function no() {
    var n = g('currentNode'); if (n) return n;
    // modo hide=31: currentNode so existe depois do gotoDevice; procura na lista pelo id curto da URL
    var lista = g('nodes');
    if (curto && lista && lista.length) { for (var k = 0; k < lista.length; k++) { var x = lista[k]; if (x && x._id && x._id.split('/').pop() === curto) return x; } }
    return null;
  }
  function ehWindows(n) {
    var so = (NX.so || (n && n.osdesc) || '').toLowerCase();
    if (so) return so.indexOf('windows') >= 0;
    try { return !!g('isWindowsNode') && !!n && g('isWindowsNode')(n); } catch (e) { return true; }
  }
  function online(n) { return !!(n && ((n.conn & 1) || (n.conn & 2) || (n.conn & 4) || (n.conn & 8) || (n.conn & 16))); }
  function grupo(n) { try { var m = g('meshes'); return (n && m && n.meshid && m[n.meshid] && m[n.meshid].name) || ''; } catch (e) { return ''; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function tempo(ms) { var m = Math.floor(ms / 60000); return (m >= 60 ? Math.floor(m / 60) + ' h ' : '') + (m % 60) + ' min'; }
  function num(v) { v = parseFloat(v); return isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : null; }
  function el(id) { return document.getElementById(id); }
  function visivel(id) { var e = el(id); return !!e && e.style.display !== 'none' && e.offsetParent !== null; }
  function chamar(nome) { try { var f = g(nome); if (typeof f === 'function') { f.apply(null, Array.prototype.slice.call(arguments, 1)); return true; } } catch (e) { } return false; }

  // ---------- Acoes ----------
  function ir(destino) {
    // troca de tela recarregando com o viewmode novo (o fragmento #nx= vai junto)
    if (destino === modo) return;
    var u = new URL(location.href); u.searchParams.set('viewmode', String(destino)); location.href = u.toString();
  }
  function parar(nome) { try { var o = g(nome); if (o && o.Stop) o.Stop(); } catch (e) { } }
  function encerrar() {
    parar('desktop'); parar('terminal'); parar('files');
    try { window.close(); } catch (e) { }
    setTimeout(function () { if (nexusUrl) location.href = nexusUrl; else try { g('goBack')(); } catch (e) { } }, 150);
  }
  // Teclas especiais: espelha a lista nativa (#deskkeys) e envia pelo botão nativo "Enviar" (#DeskWD)
  function espelharTeclas(st) {
    var nat = document.getElementById('deskkeys'); if (!nat) return;
    if (st.options.length - 1 === nat.options.length) return;
    st.innerHTML = '<option value="">Teclas…</option>';
    Array.prototype.forEach.call(nat.options, function (o) { var x = document.createElement('option'); x.value = o.value; x.textContent = o.text.replace(/Win\+/g, 'Windows + ').replace(/\bDel\b/g, 'Delete'); st.appendChild(x); });
  }
  function enviarTecla(achar) {
    var nat = document.getElementById('deskkeys'), env = document.getElementById('DeskWD');
    if (!nat || !env) return false;
    var o = Array.prototype.find.call(nat.options, achar); if (!o) return false;
    if (env.disabled) { alert('Conecte a área de trabalho primeiro.'); return true; }
    nat.value = o.value; env.click(); return true;
  }
  function enviarComando(cmd, semEnter) {
    var fim = semEnter ? '' : '\r';
    var t = g('terminal');
    if (t && t.sendText && (t.State === 3 || t.state === 3)) { t.sendText(cmd + fim); return; }
    // sem acesso às variáveis internas: "cola" o comando no terminal (xterm) e aperta Enter
    var ta = document.querySelector('.xterm-helper-textarea');
    if (!ta) { alert('Conecte o terminal antes de usar os comandos rápidos.'); return; }
    try {
      var dt = new DataTransfer(); dt.setData('text/plain', cmd + fim);
      ta.focus(); ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    } catch (e) { alert('Não foi possível enviar o comando.'); }
  }  function abrirPasta(caminho) {
    // usa o "Ir para" nativo pela tela (as variáveis internas da interface não ficam acessíveis com minify)
    var bt = document.querySelector('[onclick*="p13gotofolder()"]');
    if (!bt || bt.disabled) { alert('Conecte o acesso a arquivos antes de usar os atalhos.'); return; }
    bt.click();
    setTimeout(function () {
      var inp = document.getElementById('p13folderinput'), ok = document.getElementById('idx_dlgOkButton');
      if (!inp || !ok) return;
      inp.value = caminho; ok.click();
    }, 60);
  }  function reiniciar() {
    var n = no();
    if (!n) { alert('Equipamento ainda não carregado.'); return; }
    if (!confirm('Reiniciar ' + (NX.nome || n.name || 'o equipamento') + ' agora? Quem estiver usando perde o trabalho não salvo.')) return;
    try { g('meshserver').send({ action: 'poweraction', nodeids: [n._id], actiontype: 3 }); } catch (e) { alert('Não foi possível enviar o comando.'); }
  }
  var ACOES = {
    reiniciar: reiniciar,
    bloquear: function () { chamar('deviceLockFunction'); },
    tarefas: function () { chamar('toggleDeskTools'); },
    mensagem: function () { chamar('deviceToastFunction'); }
  };

  // Comandos rápidos por categoria. [rótulo, comando, editar?] — "editar" cola sem Enter para o técnico trocar o NOME antes.
  // Windows: compatível com o terminal padrão (cmd); o que é PowerShell vai por "powershell -NoProfile -Command".
  var PS = function (c) { return 'powershell -NoProfile -Command "' + c + '"'; };
  var CMD_WIN = [
    ['Sistema', [
      ['Resumo do sistema', 'systeminfo | findstr /B /C:"Nome do SO" /C:"OS Name" /C:"Tempo de Inicializa" /C:"System Boot" /C:"Mem" /C:"Total Physical"'],
      ['Espaço em disco', PS("Get-PSDrive -PSProvider FileSystem | Format-Table Name,@{n='Usado(GB)';e={[math]::Round($_.Used/1GB,1)}},@{n='Livre(GB)';e={[math]::Round($_.Free/1GB,1)}}")],
      ['Processos que mais usam memória', PS('Get-Process | Sort-Object WS -Descending | Select-Object -First 10 Name,Id,@{n=\'MB\';e={[int]($_.WS/1MB)}} | Format-Table')],
      ['Últimos reinícios', PS("Get-WinEvent -FilterHashtable @{LogName='System';Id=6005} -MaxEvents 5 | Format-Table TimeCreated")]]],
    ['Rede', [
      ['Configuração de rede', 'ipconfig /all'], ['Testar internet', 'ping -n 4 8.8.8.8'], ['Testar DNS', 'nslookup google.com'],
      ['Liberar DNS', 'ipconfig /flushdns'], ['Portas abertas', 'netstat -ano | findstr LISTENING'], ['Rota até a internet', 'tracert -d -h 15 8.8.8.8']]],
    ['Usuários', [
      ['Usuários logados', 'query user'], ['Contas locais', 'net user'], ['Quem sou eu', 'whoami'],
      ['Grupos locais', 'net localgroup'], ['Detalhes de um usuário', 'net user NOME', true]]],
    ['Senha', [
      ['Trocar senha (local)', 'net user NOME *', true], ['Trocar senha (domínio)', 'net user NOME * /domain', true],
      ['Exigir troca no próximo login', 'net user NOME /logonpasswordchg:yes', true], ['Desbloquear conta', 'net user NOME /active:yes', true]]],
    ['Manutenção', [
      ['Atualizar políticas (gpupdate)', 'gpupdate /force'], ['Reiniciar spooler de impressão', 'net stop spooler && net start spooler'],
      ['Verificar arquivos do sistema', 'sfc /scannow'], ['Reiniciar em 5 min (avisa o usuário)', 'shutdown /r /t 300 /c "Reinício agendado pela T.I. Salve seu trabalho."'],
      ['Cancelar reinício agendado', 'shutdown /a']]]
  ];
  var CMD_LIN = [
    ['Sistema', [
      ['Resumo do sistema', 'uname -a; head -4 /etc/os-release; uptime'], ['Espaço em disco', 'df -h'], ['Memória', 'free -h'],
      ['Processos que mais usam memória', 'ps aux --sort=-%mem 2>/dev/null | head -11 || top -b -n1 | head -20'],
      ['Últimos reinícios', 'last -x reboot 2>/dev/null | head -5 || journalctl --list-boots 2>/dev/null | tail -5']]],
    ['Rede', [
      ['Configuração de rede', 'ip -br a 2>/dev/null || hostname -I'], ['Rotas', 'ip route 2>/dev/null || cat /proc/net/route'],
      ['DNS em uso', 'cat /etc/resolv.conf'], ['Testar internet', 'ping -c 4 8.8.8.8'], ['Testar DNS', 'getent hosts google.com'],
      ['Portas abertas', 'ss -tulpn 2>/dev/null || netstat -tulpn']]],
    ['Usuários', [
      ['Usuários logados', 'who 2>/dev/null || w'], ['Contas de pessoas', "awk -F: '$3>=1000 && $3<65534 {print $1}' /etc/passwd"],
      ['Últimos logins', 'last -n 10 2>/dev/null'], ['Quem sou eu', 'id'], ['Detalhes de um usuário', 'id NOME', true]]],
    ['Senha', [
      ['Trocar senha', 'passwd NOME', true], ['Exigir troca no próximo login', 'passwd -e NOME', true],
      ['Bloquear conta', 'usermod -L NOME', true], ['Desbloquear conta', 'usermod -U NOME', true]]],
    ['Serviços', [
      ['Serviços com falha', 'systemctl --failed 2>/dev/null'], ['Erros recentes do sistema', 'journalctl -p err -n 20 --no-pager 2>/dev/null'],
      ['Reiniciar um serviço', 'systemctl restart NOME', true], ['Situação de um serviço', 'systemctl status NOME --no-pager', true]]]
  ];  var PASTAS_WIN = [['Disco C:', 'C:/'], ['Usuários', 'C:/Users'], ['Temporários', 'C:/Windows/Temp'], ['Arquivos de programas', 'C:/Program Files'], ['Logs do Windows', 'C:/Windows/Logs']];
  var PASTAS_LIN = [['Raiz', '/'], ['Pasta pessoal (home)', '/home'], ['Logs', '/var/log'], ['Temporários', '/tmp']];

  // ---------- Interface ----------
  var topo, barra, lateral, inicio = Date.now(), assinatura = '', erroPainel = false;
  var QUALIDADES = { auto: 40, alta: 75, rapida: 20 };

  function botao(id, rotulo, cls) { return '<button class="nx-b ' + (cls || '') + '" id="' + id + '" type="button">' + rotulo + '</button>'; }

  function montar() {
    document.body.classList.add('nx');
    topo = document.createElement('div'); topo.id = 'nx-top';
    topo.innerHTML = '<div class="nx-logo">' + LOGO_SIMBOLO + '</div><div class="nx-maq"><b id="nx-nome">Equipamento</b><span id="nx-sub"></span></div>' +
      '<div class="nx-tabs"><a data-m="11">Área de trabalho</a><a data-m="12">Terminal</a><a data-m="13">Arquivos</a></div><div class="nx-sp"></div>' +
      botao('nx-painel', 'Dados da máquina') + (nexusUrl ? botao('nx-abrir', 'Abrir no Nexus') : '') + botao('nx-fim', 'Encerrar', 'nx-r');
    document.body.insertBefore(topo, document.body.firstChild);
    topo.querySelectorAll('.nx-tabs a').forEach(function (a) { a.onclick = function () { ir(parseInt(a.getAttribute('data-m'), 10)); }; });
    el('nx-fim').onclick = encerrar;
    var ab = el('nx-abrir'); if (ab) ab.onclick = function () { window.open(nexusUrl, '_blank', 'noopener'); };
    el('nx-painel').onclick = function () { alternarPainel(); };

    if (modo === 11) montarBarra();

    lateral = document.createElement('aside'); lateral.id = 'nx-side';
    document.body.appendChild(lateral);
    lateral.addEventListener('click', function (e) {
      var s = e.target.closest('[data-cmd]'); if (s) { enviarComando(s.getAttribute('data-cmd'), s.hasAttribute('data-edit')); return; }
      s = e.target.closest('[data-dir]'); if (s) { abrirPasta(s.getAttribute('data-dir')); return; }
      s = e.target.closest('[data-acao]'); if (s && ACOES[s.getAttribute('data-acao')]) ACOES[s.getAttribute('data-acao')]();
    });
    var aberto = true; try { aberto = localStorage.getItem('nxPainel') !== '0'; } catch (e) { }
    aplicarPainel(aberto);
  }
  function aplicarPainel(aberto) {
    document.body.classList.toggle('nx-side', aberto);
    var b = el('nx-painel'); if (b) b.classList.toggle('nx-on', aberto);
    try { localStorage.setItem('nxPainel', aberto ? '1' : '0'); } catch (e) { }
    window.dispatchEvent(new Event('resize')); setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 200);
  }
  function alternarPainel() { aplicarPainel(!document.body.classList.contains('nx-side')); }

  // Barra da area de trabalho: cada botao chama a funcao nativa equivalente; os controles nativos ficam escondidos
  function montarBarra() {
    document.body.classList.add('nx-desk');
    barra = document.createElement('div'); barra.id = 'nx-bar';
    barra.innerHTML = botao('nx-conn', 'Conectar', 'nx-p') + '<span class="nx-sep"></span>' +
      botao('nx-ctl', 'Controlar') + botao('nx-ver', 'Só ver') + '<span class="nx-sep"></span><span id="nx-mon"></span>' +
      '<select id="nx-qual" title="Qualidade da imagem"><option value="auto">Qualidade automática</option><option value="alta">Qualidade alta</option><option value="rapida">Qualidade rápida</option></select>' +
      '<span class="nx-sep"></span>' + botao('nx-cad', 'Ctrl+Alt+Del') + '<select id="nx-teclas" class="nx-sel" title="Enviar teclas especiais"><option value="">Teclas…</option></select>' + botao('nx-copiar', 'Copiar texto') + botao('nx-colar', 'Colar texto') +
      botao('nx-full', 'Tela cheia') + botao('nx-grav', 'Gravar') + botao('nx-ajustes', 'Ajustes') +
      '<span class="nx-sp"></span><span id="nx-lat"></span>';
    topo.parentNode.insertBefore(barra, topo.nextSibling);
    var mon = el('DeskMonitorSelectionSpan'); if (mon) el('nx-mon').appendChild(mon);
    el('nx-conn').onclick = function () { var d = visivel('disconnectbutton1span') ? el('disconnectbutton1') : el('connectbutton1'); if (d) d.click(); };
    el('nx-ctl').onclick = function () { definirControle(true); };
    el('nx-ver').onclick = function () { definirControle(false); };
    el('nx-cad').onclick = function () {
      // pela lista nativa de teclas (as variáveis internas não ficam acessíveis com minify)
      if (enviarTecla(function (o) { return /alt.?del/i.test(o.text); })) return;
      try { var d = g('desktop'); if (d && (d.State === 3 || d.state === 3)) d.m.sendcad(); else alert('Conecte a área de trabalho primeiro.'); } catch (e) { }
    };
    var st = el('nx-teclas');
    if (st) {
      st.onfocus = st.onmousedown = function () { espelharTeclas(st); };
      st.onchange = function () { var v = st.value; st.value = ''; if (v !== '') enviarTecla(function (o) { return o.value === v; }); };
    }
    el('nx-copiar').onclick = function () { chamar('deskClipboardInFunction'); };
    el('nx-colar').onclick = function () { chamar('deskClipboardOutFunction'); };
    el('nx-full').onclick = function (ev) { chamar('deskToggleFull', ev); };
    el('nx-grav').onclick = function () { chamar('deskRecordSession'); };
    el('nx-ajustes').onclick = function () { chamar('showDesktopSettings'); };
    el('nx-qual').onchange = function () { aplicarQualidade(this.value); };
  }
  function definirControle(ligado) {
    var c = el('DeskControl'); if (!c || c.checked === ligado) return;
    c.checked = ligado; chamar('toggleKvmControl');
  }
  function aplicarQualidade(v) {
    try {
      var ds = g('desktopsettings'); if (!ds) return;
      ds.quality = QUALIDADES[v] || 40;
      try { localStorage.setItem('desktopsettings', JSON.stringify(ds)); } catch (e) { }
      var d = g('desktop');
      if (d && d.contype === 1 && d.State !== 0 && d.m && d.m.SendCompressionLevel) d.m.SendCompressionLevel(ds.agentencoding, ds.quality, ds.scaling, ds.framerate);
    } catch (e) { }
  }
  function atualizarBarra() {
    if (!barra) return;
    var conectado = visivel('disconnectbutton1span');
    var cn = el('nx-conn'); cn.textContent = conectado ? 'Desconectar' : 'Conectar'; cn.classList.toggle('nx-p', !conectado); cn.classList.toggle('nx-r', conectado);
    var c = el('DeskControl'), ctl = !c || c.checked;
    el('nx-ctl').classList.toggle('nx-on', ctl); el('nx-ver').classList.toggle('nx-on', !ctl);
    var rec = el('DeskRecordButton'); el('nx-grav').style.display = (rec && rec.style.display !== 'none') ? '' : 'none';
    var lat = (el('DeskLatency') || {}).textContent || '', st = (el('deskstatus') || {}).textContent || '';
    el('nx-lat').textContent = [st.trim(), lat.trim() ? 'Latência ' + lat.trim().replace(/^[^\d]*/, '') : ''].filter(Boolean).join(' · ');
  }

  function barraUso(rotulo, valor, limAviso, limCrit) {
    var v = num(valor); if (v === null) return '';
    return esc(rotulo) + ' ' + v + '%<div class="nx-mbar"><i class="' + (v >= (limCrit || 95) ? 'c' : v >= (limAviso || 80) ? 'w' : '') + '" style="width:' + v + '%"></i></div>';
  }

  function atualizar() {
    if (!topo) return;
    var n = no(), v = modoAtual(), on = online(n);
    var nome = NX.nome || (n && n.name) || tituloOriginal || 'Equipamento';
    el('nx-nome').textContent = NX.modelo ? nome + ' · ' + NX.modelo : nome;
    var partes = [NX.pessoa, NX.setor, NX.local].filter(Boolean);
    if (!partes.length && grupo(n)) partes = [grupo(n)];
    el('nx-sub').innerHTML = '<span class="nx-dot' + (on ? ' on' : '') + '"></span>' + (n ? (on ? 'Online' : 'Offline') : 'Conectando…') + (partes.length ? ' · ' + partes.map(esc).join(' · ') : '');
    topo.querySelectorAll('.nx-tabs a').forEach(function (a) { a.classList.toggle('on', parseInt(a.getAttribute('data-m'), 10) === v); });
    document.title = nome + ' · ' + NOMES[v] + ' · Nexus';
    atualizarBarra();

    var win = ehWindows(n), so = NX.so || (n && n.osdesc) || '', ip = NX.ip || (n && n.ip) || '';
    var chave = [v, win, so, ip, nome, grupo(n), n && n.agent && n.agent.ver, JSON.stringify(NX)].join('|');
    if (chave === assinatura) return;
    assinatura = chave;
    var h = '<h4>Máquina</h4><div class="nx-kv">' +
      '<span>Sistema</span><div>' + esc(so || '—') + '</div>' +
      '<span>Nome</span><div>' + esc((n && n.host) || nome) + '</div>' +
      '<span>IP</span><div>' + esc(ip || '—') + '</div>' +
      (NX.pessoa ? '<span>Usuário</span><div>' + esc(NX.pessoa) + '</div>' : '') +
      (NX.setor ? '<span>Setor</span><div>' + esc(NX.setor) + '</div>' : '') +
      (NX.local ? '<span>Local</span><div>' + esc(NX.local) + '</div>' : '') +
      (grupo(n) ? '<span>Grupo</span><div>' + esc(grupo(n)) + '</div>' : '') +
      (n && n.agent && n.agent.ver ? '<span>Agente</span><div>' + esc(n.agent.ver) + '</div>' : '') +
      '<span>Sessão</span><div id="nx-tempo">0 min</div></div>';
    var uso = barraUso('CPU', NX.cpu) + barraUso('Memória', NX.ram) + barraUso('Disco', NX.disco, 85, 95);
    if (uso) h += '<h4>Uso agora</h4>' + uso;
    if (v === 11) {
      h += '<h4>Ações rápidas</h4><div class="nx-quick"><span class="nx-perigo" data-acao="reiniciar">Reiniciar</span><span data-acao="bloquear">Bloquear tela</span>' +
        '<span data-acao="tarefas">Gerenciador de tarefas</span><span data-acao="mensagem">Enviar mensagem</span></div>';
    } else if (v === 12) {
      h += '<h4>Comandos rápidos</h4><div class="nx-mut nx-dica-cmd">' + (win ? 'Windows (prompt de comando)' : 'Linux') + ' · ✎ = edite o NOME antes de apertar Enter</div>' + (win ? CMD_WIN : CMD_LIN).map(function (g2) { return '<h5>' + esc(g2[0]) + '</h5><div class="nx-quick">' + g2[1].map(function (c) { return '<span data-cmd="' + esc(c[1]) + '"' + (c[2] ? ' data-edit="1" title="Cola sem executar: troque NOME e aperte Enter"' : ' title="' + esc(c[1]) + '"') + '>' + (c[2] ? '✎ ' : '') + esc(c[0]) + '</span>'; }).join('') + '</div>'; }).join('') +
        '<h4>Atenção</h4><div class="nx-aviso">Os comandos rodam direto no equipamento. Para equipamentos sempre ligados, combine uma janela de manutenção antes de reiniciar serviços.</div>';
    } else {
      h += '<h4>Atalhos de pastas</h4><div class="nx-quick">' + (win ? PASTAS_WIN : PASTAS_LIN).map(function (c) { return '<span data-dir="' + esc(c[1]) + '">' + esc(c[0]) + '</span>'; }).join('') + '</div>' +
        '<h4>Dica</h4><div class="nx-mut">Arraste arquivos para a lista para enviá-los ao equipamento.</div>';
    }
    if (NX.chamado && (NX.chamado.codigo || NX.chamado.titulo)) {
      h += '<h4>Chamado</h4><div>' + esc((NX.chamado.codigo ? '#' + String(NX.chamado.codigo).replace(/^#/, '') + ' · ' : '') + (NX.chamado.titulo || '')) + '<br><span class="nx-vazio">Anotar no chamado ao encerrar</span></div>';
    }
    lateral.innerHTML = h;
  }
  function modoAtual() { var v = parseInt(g('xxcurrentView'), 10); return (v === 11 || v === 12 || v === 13) ? v : modo; }

  // Arquivos: uma barra só — o caminho clicável do MeshCentral (Raiz / pasta / …) movido para cá,
  // com um botão para digitar um caminho e ir direto
  function caminhoDoTexto(txt) {
    var partes = (txt || '').split('/').map(function (s) { return s.trim(); }).filter(Boolean);
    if (partes.length && /^(raiz|root)$/i.test(partes[0])) partes.shift();
    if (!partes.length) return '/';
    return /^[a-z]:$/i.test(partes[0]) ? partes[0] + '\\' + partes.slice(1).join('\\') : '/' + partes.join('/');
  }
  function barraCaminho() {
    if (modo !== 13) return;
    var ref = document.getElementById('p13currentpath'); if (!ref) return;
    var cx = el('nx-caminho');
    if (!cx) {
      var linha = ref.parentNode;
      cx = document.createElement('form'); cx.id = 'nx-caminho'; cx.className = 'nx-caminho';
      cx.innerHTML = '<span class="nx-mut">Caminho</span><input type="text" spellcheck="false" aria-label="Caminho da pasta"><button type="submit" class="nx-b">Ir</button><span class="nx-migalhas" hidden></span>';
      cx.querySelector('.nx-migalhas').appendChild(ref); // o caminho nativo continua sendo atualizado, só fica escondido
      cx.onsubmit = function (e) { e.preventDefault(); var v = cx.querySelector('input').value.trim(); if (v) abrirPasta(v); };
      linha.parentNode.insertBefore(cx, linha);
      if (!linha.textContent.trim()) linha.style.display = 'none';
    }
    var inp = cx.querySelector('input');
    if (document.activeElement !== inp) inp.value = caminhoDoTexto(ref.textContent);
  }
  // As três telas ocupam a mesma caixa: do fim do topo/barra do Nexus até o pé da janela (e até o painel
  // lateral, quando aberto). Dentro dela, a área principal encolhe/cresce até não sobrar rolagem.
  function ajustarAltura() {
    var P = document.getElementById('p' + modo); if (!P || !P.offsetParent && getComputedStyle(P).position !== 'fixed') return;
    var t = 0; ['nx-top', 'nx-bar'].forEach(function (id) { var x = el(id); if (x && x.offsetHeight) t = Math.max(t, x.getBoundingClientRect().bottom); });
    var dir = document.body.classList.contains('nx-side') ? 260 : 0;
    var s = P.style;
    s.setProperty('position', 'fixed', 'important'); s.setProperty('top', Math.round(t) + 'px', 'important'); s.setProperty('left', '0', 'important');
    s.setProperty('right', dir + 'px', 'important'); s.setProperty('bottom', '0', 'important'); s.setProperty('overflow', 'hidden', 'important');
    s.setProperty('margin', '0', 'important'); s.setProperty('width', 'auto', 'important'); s.setProperty('height', 'auto', 'important');
    document.documentElement.style.overflow = 'hidden'; document.body.style.overflow = 'hidden';
    var id = modo === 11 ? 'deskarea3x' : modo === 12 ? 'termarea3x' : 'p13filetable';
    var e = document.getElementById(id); if (!e) return;
    var excesso = P.scrollHeight - P.clientHeight; // >0 = está passando; <0 nunca acontece com scrollHeight, então mede a folga pelo fim do último filho
    var ultimo = P.lastElementChild, folga = 0;
    if (excesso <= 0 && ultimo) folga = P.getBoundingClientRect().bottom - ultimo.getBoundingClientRect().bottom;
    var h = Math.max(150, Math.floor(e.offsetHeight - excesso + (folga > 2 ? folga - 2 : 0)));
    // célula de tabela não encolhe abaixo do conteúdo (o terminal tem altura fixa de linhas): o conteúdo interno passa a rolar dentro da caixa
    Array.prototype.forEach.call(e.children, function (c) { c.style.setProperty('max-height', h + 'px', 'important'); c.style.setProperty('overflow', 'auto', 'important'); });
    e.style.setProperty('overflow', 'hidden', 'important');
    if (Math.abs(e.offsetHeight - h) > 2) {
      e.style.setProperty('height', h + 'px', 'important'); e.style.setProperty('max-height', h + 'px', 'important');
      if (modo === 13) e.style.overflowY = 'auto';
      clearTimeout(ajustarAltura.t); ajustarAltura.t = setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 60);
    }
  }
  window.addEventListener('resize', function () { clearTimeout(ajustarAltura.r); ajustarAltura.r = setTimeout(function () { try { ajustarAltura(); ajustarAltura(); } catch (e) { } }, 120); });
  function ciclo() {
    try { atualizar(); erroPainel = false; } catch (e) {
      // o painel nunca fica vazio: mostra o minimo e tenta de novo
      if (!erroPainel && lateral) { erroPainel = true; lateral.innerHTML = '<h4>Máquina</h4><div class="nx-vazio">Carregando dados…</div>'; assinatura = ''; }
    }
    try { barraCaminho(); } catch (e) { }
    try { ajustarAltura(); } catch (e) { }
    traduzirTudo(); var t = el('nx-tempo'); if (t) t.textContent = tempo(Date.now() - inicio);
  }

  function telaDeLogin() { return !!(document.getElementById('logincell') || (document.body && document.body.classList.contains('login'))); }
  function iniciar() {
    if (!document.body) return setTimeout(iniciar, 50);
    // antes do login a moldura (topo, barra e dados da máquina) não aparece; a página recarrega após entrar
    if (telaDeLogin()) return;
    montar(); ciclo();
    setInterval(ciclo, 1500);
    new MutationObserver(function () { clearTimeout(iniciar.t); iniciar.t = setTimeout(traduzirTudo, 120); }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
