// Monitoramento ampliado: hardware, segurança, usuários, atualizações, programas e bateria.
// Duas fontes:
//  1) passiva: o que o MeshCentral já guarda do agente (sysinfo) — sem custo, em todo retrato (ampliadoDoSysinfo);
//  2) ativa: um script curto rodado no agente pela API "runcommands" do MeshCentral (sem terminal interativo,
//     o mesmo canal do "Executar comando" do painel). Leve a cada retrato; completo a cada 6 h (programas,
//     atualizações e dados fixos de hardware). Quem não responde no prazo fica de fora, sem erro.
// A chave de recuperação do BitLocker NUNCA é coletada. Campos indisponíveis ficam de fora (nulos).
// Testado em test/ampliado.test.mjs (node --test).

const GB = 1024 ** 3;
const texto = (v, max = 200) => {
  if (v == null) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
};
const num = (v) =>
  v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);
const arred = (n, c = 1) =>
  n == null ? null : Math.round(n * 10 ** c) / 10 ** c;
const limpar = (o) => {
  const s = {};
  for (const [k, v] of Object.entries(o)) {
    if (
      v == null ||
      (Array.isArray(v) && !v.length) ||
      (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length)
    )
      continue;
    s[k] = v;
  }
  return s;
};
const dataIso = (v) => {
  if (v == null || v === "") return null;
  const s = String(v).trim();
  // 20240315 (InstallDate do registro do Windows)
  const m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(typeof v === "number" && v < 1e12 ? v * 1000 : s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};
const instanteIso = (v) => {
  if (v == null || v === "") return null;
  const d = new Date(typeof v === "number" && v < 1e12 ? v * 1000 : v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

/** Intervalo do coletor completo (programas, atualizações, hardware fixo) */
export const COMPLETO_MS = 6 * 60 * 60 * 1000;

// --- Tipo do equipamento --------------------------------------------------------------------------
const CHASSI_PORTATIL = [8, 9, 10, 11, 12, 14, 18, 21, 30, 31, 32];
const CHASSI_SERVIDOR = [17, 22, 23, 25, 28];

/** notebook | desktop | servidor | null (quando nada indica) */
export function tipoEquipamento({ chassi, produtoTipo, temBateria } = {}) {
  const lista = (
    Array.isArray(chassi) ? chassi : chassi != null ? [chassi] : []
  )
    .map(Number)
    .filter(Number.isFinite);
  if (Number(produtoTipo) > 1 || lista.some((c) => CHASSI_SERVIDOR.includes(c)))
    return "servidor";
  if (lista.some((c) => CHASSI_PORTATIL.includes(c)) || temBateria === true)
    return "notebook";
  if (lista.length || Number(produtoTipo) === 1 || temBateria === false)
    return "desktop";
  return null;
}

// --- Conta do usuário -----------------------------------------------------------------------------
/** "AzureAD\\Ana" / "CORP\\ana" / "PC01\\ana" -> texto limpo; vazio vira null */
export const conta = (v) => {
  const s = texto(v, 200);
  return s &&
    !/^(nt authority|window manager|font driver host|umfd-|dwm-)/i.test(s)
    ? s
    : null;
};

// --- Parte passiva: sysinfo do MeshCentral ---------------------------------------------------------
const estadoBitlocker = (v) => {
  // protectionStatus: 0 desligado, 1 ligado, 2 desconhecido; conversionStatus: 0 decifrado, 1 cifrado, 2 cifrando...
  const prot = num(v?.protectionStatus ?? v?.ProtectionStatus);
  const conv = num(v?.conversionStatus ?? v?.ConversionStatus);
  if (prot == null) return null;
  if (prot === 1) return "protegido";
  if (prot === 0) return conv === 0 || conv == null ? "desligado" : "suspenso";
  return null;
};

/** Partições do Windows (volumes) ou Linux (volumes) -> [{ unidade, total_gb, usado_gb, sistema_arquivos }] */
export function particoes(sys) {
  const saida = [];
  const win = sys?.hardware?.windows?.volumes;
  if (win && typeof win === "object") {
    for (const [letra, v] of Object.entries(win)) {
      const total = num(v?.size);
      const livre = num(v?.sizeremaining);
      if (!(total > 0) || livre == null || livre > total) continue;
      if (/^(cd|dvd)/i.test(String(v?.volumetype || ""))) continue;
      saida.push({
        unidade: texto(letra, 20),
        rotulo: texto(v?.name, 60),
        total_gb: arred(total / GB),
        usado_gb: arred((total - livre) / GB),
        sistema_arquivos: texto(v?.filesystem ?? v?.fs, 20),
      });
    }
  }
  const lin = sys?.hardware?.linux?.volumes;
  if (!saida.length && Array.isArray(lin)) {
    for (const v of lin) {
      const total = num(v?.size);
      const usado = num(v?.used);
      if (
        !(total > 0) ||
        usado == null ||
        !v?.mount_point ||
        /^\/(proc|sys|dev|run|snap|boot\/efi)/.test(v.mount_point)
      )
        continue;
      saida.push({
        unidade: texto(v.mount_point, 60),
        total_gb: arred((total * 1024) / GB),
        usado_gb: arred((usado * 1024) / GB),
        sistema_arquivos: texto(v?.filesystem ?? v?.fs, 20),
      });
    }
  }
  return saida.slice(0, 30);
}

/** BitLocker pelos volumes do sysinfo, quando o agente informa (senão vem do script) */
export function bitlockerDoSysinfo(sys) {
  const win = sys?.hardware?.windows?.volumes;
  if (!win || typeof win !== "object") return [];
  const lista = [];
  for (const [letra, v] of Object.entries(win)) {
    const estado = estadoBitlocker(v);
    if (estado)
      lista.push({
        unidade: texto(letra, 20),
        estado,
        pct: num(v?.percentage ?? v?.encryptionPercentage),
      });
  }
  return lista;
}

/** Antivírus: nome, ativo, atualizado (Central de Segurança do Windows via MeshCentral) */
export function antivirusDoNode(node) {
  const av = Array.isArray(node?.av)
    ? node.av.find((a) => a?.enabled === true) || node.av[0]
    : null;
  const ativo =
    node?.wsc?.antiVirus === "OK"
      ? true
      : node?.wsc?.antiVirus === "PROBLEM"
        ? false
        : av
          ? av.enabled === true
          : null;
  const nome = texto(av?.product);
  const atualizado =
    av && typeof av.updated === "boolean"
      ? av.updated
      : node?.wsc?.antiVirus === "OK"
        ? true
        : null;
  return limpar({ nome, ativo, atualizado });
}

/** Bateria do sysinfo (quando o agente informa capacidades) */
export function bateriaDoSysinfo(sys) {
  const b = sys?.hardware?.windows?.battery;
  const item = Array.isArray(b) ? b[0] : b && typeof b === "object" ? b : null;
  if (!item) return {};
  const cheia = num(item.FullChargeCapacity ?? item.fullChargedCapacity);
  const projeto = num(item.DesignCapacity ?? item.designedCapacity);
  const saude =
    cheia > 0 && projeto > 0
      ? Math.min(100, arred((cheia / projeto) * 100))
      : null;
  return limpar({
    carga_pct: num(item.EstimatedChargeRemaining),
    saude_pct: saude,
  });
}

/** Tudo que o MeshCentral já sabe, em formato { hardware, seguranca, bateria } (vazio = nada) */
export function ampliadoDoSysinfo(node, sys) {
  const w = sys?.hardware?.windows;
  const id = sys?.hardware?.identifiers || {};
  const boot = instanteIso(w?.osinfo?.LastBootUpTime);
  const bateria = bateriaDoSysinfo(sys);
  const temBat = Array.isArray(w?.battery)
    ? w.battery.length > 0
    : w?.battery
      ? true
      : null;
  const placa = [id.board_vendor, id.board_name]
    .map((x) => texto(x, 80))
    .filter(Boolean)
    .join(" ");
  const bl = bitlockerDoSysinfo(sys);
  const av = antivirusDoNode(node);
  const hardware = limpar({
    so_versao: texto(node?.osdesc)
      ? [texto(node.osdesc), texto(w?.osinfo?.Version, 40)]
          .filter(Boolean)
          .join(" · ")
      : null,
    arquitetura:
      texto(w?.osinfo?.OSArchitecture, 20) ||
      (node?.osdesc && /64/.test(node.osdesc) ? "x64" : null),
    ultimo_boot: boot,
    tipo: tipoEquipamento({ chassi: id.chassis_type, temBateria: temBat }),
    placa_mae: texto(placa),
    bios: texto(
      [id.bios_vendor, id.bios_version].filter(Boolean).join(" "),
      120,
    ),
    agente_versao: texto(node?.agent?.ver, 40),
    particoes: particoes(sys),
  });
  return limpar({
    hardware,
    seguranca: limpar({ bitlocker: bl, antivirus: av }),
    bateria,
  });
}

// --- Scripts rodados no agente (runcommands) -------------------------------------------------------
const MARCA = "###NEXUS###";

// O agente roda o PowerShell com "-command -" e escreve o script na entrada padrão: cada linha é lida como
// no console, e instruções que continuam na linha seguinte (blocos abertos, elseif/else/catch numa linha nova)
// quebram ou ficam esperando. Por isso cada linha abaixo é uma instrução completa (test/ampliado.test.mjs confere)
// e as linhas vão separadas por linha em branco. Saída em UTF-8 para acentos nos nomes de programas.
const PS_LEVE = String.raw`
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$ErrorActionPreference='SilentlyContinue'
$o=@{hardware=@{};usuarios=@{};seguranca=@{};bateria=@{}}
$os=Get-CimInstance Win32_OperatingSystem
$cs=Get-CimInstance Win32_ComputerSystem
if($os){$o.hardware.ultimo_boot=$os.LastBootUpTime.ToUniversalTime().ToString('o');$o.hardware.so_versao=($os.Caption+' '+$os.Version+' (build '+$os.BuildNumber+')');$o.hardware.arquitetura=$os.OSArchitecture;$o.hardware.produto_tipo=[int]$os.ProductType}
$o.hardware.fuso=(Get-TimeZone).Id
if($cs -and $cs.UserName){$o.usuarios.atual=$cs.UserName}
$bl=@()
foreach($v in @(Get-BitLockerVolume)){if($v.VolumeType -ne 'OperatingSystem' -and $v.VolumeType -ne 'Data'){continue};$st='desligado';if("$($v.ProtectionStatus)" -eq 'On' -or "$($v.ProtectionStatus)" -eq '1'){$st='protegido'}elseif("$($v.VolumeStatus)" -notmatch 'Decrypted'){$st='suspenso'};$bl+=@{unidade=$v.MountPoint;estado=$st;pct=[int]$v.EncryptionPercentage}}
$o.seguranca.bitlocker=$bl
$av=@(Get-CimInstance -Namespace root\SecurityCenter2 -ClassName AntiVirusProduct)
if($av.Count){$a=$av|Where-Object{(($_.productState -shr 12) -band 0xF) -eq 1}|Select-Object -First 1;if(-not $a){$a=$av[0]};$o.seguranca.antivirus=@{nome=$a.displayName;ativo=((($a.productState -shr 12) -band 0xF) -eq 1);atualizado=((($a.productState -shr 4) -band 0xF) -eq 0)}}
$b=Get-CimInstance Win32_Battery|Select-Object -First 1
if($b){$o.bateria.carga_pct=[int]$b.EstimatedChargeRemaining;$f=(Get-CimInstance -Namespace root\wmi -ClassName BatteryFullChargedCapacity|Select-Object -First 1).FullChargedCapacity;$d=(Get-CimInstance -Namespace root\wmi -ClassName BatteryStaticData|Select-Object -First 1).DesignedCapacity;if($f -gt 0 -and $d -gt 0){$o.bateria.saude_pct=[math]::Min(100,[math]::Round(100*$f/$d,1))};$o.hardware.tem_bateria=$true}else{$o.hardware.tem_bateria=$false}
`;

const PS_COMPLETO_EXTRA = String.raw`
$en=Get-CimInstance Win32_SystemEnclosure
if($en){$o.hardware.chassi=@($en.ChassisTypes)}
$bi=Get-CimInstance Win32_BIOS
if($bi){$o.hardware.bios=($bi.Manufacturer+' '+$bi.SMBIOSBIOSVersion).Trim();if($bi.ReleaseDate){$o.hardware.bios_data=$bi.ReleaseDate.ToString('yyyy-MM-dd')}}
$bb=Get-CimInstance Win32_BaseBoard
if($bb){$o.hardware.placa_mae=($bb.Manufacturer+' '+$bb.Product).Trim()}
$o.hardware.video=@(Get-CimInstance Win32_VideoController|Where-Object{$_.Name}|ForEach-Object{$_.Name}|Select-Object -Unique)
$o.hardware.monitores=@(Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorID|ForEach-Object{$n=-join ($_.UserFriendlyName|Where-Object{$_ -ne 0}|ForEach-Object{[char]$_});$m=-join ($_.ManufacturerName|Where-Object{$_ -ne 0}|ForEach-Object{[char]$_});(($m+' '+$n).Trim())}|Where-Object{$_})
$us=@()
foreach($p in @(Get-CimInstance Win32_UserProfile|Where-Object{-not $_.Special -and $_.LastUseTime}|Sort-Object LastUseTime -Descending|Select-Object -First 6)){try{$c=(New-Object Security.Principal.SecurityIdentifier($p.SID)).Translate([Security.Principal.NTAccount]).Value}catch{$c=$null};if($c){$us+=@{conta=$c;em=$p.LastUseTime.ToUniversalTime().ToString('o')}}}
$o.usuarios.ultimos=$us
$pend=$null;$ult=$null
try{$sess=New-Object -ComObject Microsoft.Update.Session;$se=$sess.CreateUpdateSearcher();$pend=$se.Search('IsInstalled=0 and IsHidden=0').Updates.Count;$h=$se.QueryHistory(0,60)|Where-Object{$_.ResultCode -eq 2}|Sort-Object Date -Descending|Select-Object -First 1;if($h){$ult=$h.Date.ToUniversalTime().ToString('yyyy-MM-dd')}}catch{}
try{$hf=Get-HotFix|Where-Object{$_.InstalledOn}|Sort-Object InstalledOn -Descending|Select-Object -First 1;if($hf){$d=$hf.InstalledOn.ToString('yyyy-MM-dd');if(-not $ult -or $d -gt $ult){$ult=$d}}}catch{}
$o.atualizacoes=@{pendentes=$pend;ultima_instalada=$ult}
$o.programas=@('HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*','HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*')|ForEach-Object{Get-ItemProperty $_}|Where-Object{$_.DisplayName -and -not $_.SystemComponent -and -not $_.ParentKeyName}|ForEach-Object{@{nome=$_.DisplayName;versao=$_.DisplayVersion;editor=$_.Publisher;instalado_em=$_.InstallDate}}
`;

const PS_FIM = String.raw`
Write-Output ('${MARCA}'+($o|ConvertTo-Json -Depth 6 -Compress))
`;

/** Uma instrução por linha, separadas por linha em branco (o "-command -" executa cada uma ao ler) */
const linhaALinha = (s) =>
  s
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\r\n\r\n");

export const SCRIPT_WINDOWS_LEVE = linhaALinha(PS_LEVE + PS_FIM);
export const SCRIPT_WINDOWS_COMPLETO = linhaALinha(
  PS_LEVE + PS_COMPLETO_EXTRA + PS_FIM,
);

const SH_LEVE = String.raw`
echo "##up $(cut -d' ' -f1 /proc/uptime 2>/dev/null)"
echo "##tz $(cat /etc/timezone 2>/dev/null || timedatectl show -p Timezone --value 2>/dev/null)"
who 2>/dev/null | awk '{print "##who\t" $1 "\t" $3 " " $4}'
`;
const D = "$";
const SH_COMPLETO = String.raw`
echo "##chassi $(cat /sys/class/dmi/id/chassis_type 2>/dev/null)"
echo "##bateria $(cat /sys/class/power_supply/BAT0/capacity 2>/dev/null)"
last -n 6 -w 2>/dev/null | awk 'NF>3 && $1!="reboot" && $1!="wtmp" {print "##last\t" $1}'
if command -v dpkg-query >/dev/null 2>&1; then
  echo "##upd $(apt list --upgradable 2>/dev/null | tail -n +2 | wc -l)"
  dpkg-query -W -f='##pkg\t${D}{Package}\t${D}{Version}\t${D}{Maintainer}\n' 2>/dev/null
elif command -v rpm >/dev/null 2>&1; then
  rpm -qa --qf '##pkg\t%{NAME}\t%{VERSION}-%{RELEASE}\t%{VENDOR}\n' 2>/dev/null
fi
`;
export const SCRIPT_LINUX_LEVE = SH_LEVE;
export const SCRIPT_LINUX_COMPLETO = SH_LEVE + SH_COMPLETO;

/** Qual família de sistema? windows | linux | null (macOS e outros ficam só com a parte passiva) */
export function familiaSO(so) {
  const s = String(so || "");
  if (/windows/i.test(s)) return "windows";
  if (
    /linux|ubuntu|debian|fedora|centos|red hat|rhel|suse|mint|rocky|alma/i.test(
      s,
    )
  )
    return "linux";
  return null;
}

// --- Saída dos scripts -> formato do Nexus ---------------------------------------------------------
const lista = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

/** Saída do PowerShell (linha ###NEXUS###{json}) -> { hardware, seguranca, usuarios, atualizacoes, bateria, programas } */
export function mapearSaidaWindows(saida) {
  const linha = String(saida ?? "")
    .split(/\r?\n/)
    .find((l) => l.includes(MARCA));
  if (!linha) return null;
  let j;
  try {
    j = JSON.parse(linha.slice(linha.indexOf(MARCA) + MARCA.length));
  } catch {
    return null;
  }
  const h = j.hardware || {};
  const bl = lista(j.seguranca?.bitlocker)
    .filter(
      (x) => x && ["protegido", "desligado", "suspenso"].includes(x.estado),
    )
    .map((x) => ({
      unidade: texto(x.unidade, 20),
      estado: x.estado,
      pct: num(x.pct),
    }));
  const av = j.seguranca?.antivirus;
  const programas = lista(j.programas)
    .filter((p) => p && texto(p.nome))
    .map((p) =>
      limpar({
        nome: texto(p.nome, 200),
        versao: texto(p.versao, 100),
        editor: texto(p.editor, 150),
        instalado_em: dataIso(p.instalado_em),
      }),
    )
    .slice(0, 600);
  const ultimos = lista(j.usuarios?.ultimos)
    .map((u) => ({ conta: conta(u?.conta), em: instanteIso(u?.em) }))
    .filter((u) => u.conta)
    .slice(0, 6);
  const tipo = tipoEquipamento({
    chassi: h.chassi,
    produtoTipo: h.produto_tipo,
    temBateria: typeof h.tem_bateria === "boolean" ? h.tem_bateria : null,
  });
  return limpar({
    hardware: limpar({
      so_versao: texto(h.so_versao),
      arquitetura: texto(h.arquitetura, 20),
      ultimo_boot: instanteIso(h.ultimo_boot),
      fuso: texto(h.fuso, 80),
      tipo,
      bios: texto(h.bios, 120),
      bios_data: dataIso(h.bios_data),
      placa_mae: texto(h.placa_mae, 120),
      video: lista(h.video)
        .map((x) => texto(x, 120))
        .filter(Boolean)
        .slice(0, 4),
      monitores: lista(h.monitores)
        .map((x) => texto(x, 120))
        .filter(Boolean)
        .slice(0, 8),
    }),
    seguranca: limpar({
      bitlocker: bl,
      antivirus:
        av && typeof av === "object"
          ? limpar({
              nome: texto(av.nome, 120),
              ativo: typeof av.ativo === "boolean" ? av.ativo : null,
              atualizado:
                typeof av.atualizado === "boolean" ? av.atualizado : null,
            })
          : null,
    }),
    usuarios: limpar({ atual: conta(j.usuarios?.atual), ultimos }),
    atualizacoes: limpar({
      pendentes: num(j.atualizacoes?.pendentes),
      ultima_instalada: dataIso(j.atualizacoes?.ultima_instalada),
    }),
    bateria: limpar({
      carga_pct: num(j.bateria?.carga_pct),
      saude_pct: num(j.bateria?.saude_pct),
    }),
    programas: programas.length ? programas : null,
  });
}

/** Saída do shell no Linux -> mesmo formato (o que não der fica de fora) */
export function mapearSaidaLinux(saida, agora = new Date()) {
  const linhas = String(saida ?? "").split(/\r?\n/);
  if (!linhas.some((l) => l.startsWith("##"))) return null;
  const campo = (nome) =>
    linhas
      .find((l) => l.startsWith(`##${nome} `))
      ?.slice(nome.length + 3)
      .trim() || null;
  const up = num(campo("up"));
  const bootIso =
    up != null ? new Date(agora.getTime() - up * 1000).toISOString() : null;
  const logados = linhas
    .filter((l) => l.startsWith("##who\t"))
    .map((l) => l.split("\t")[1]);
  const ultimos = [
    ...new Set(
      linhas
        .filter((l) => l.startsWith("##last\t"))
        .map((l) => l.split("\t")[1]),
    ),
  ]
    .slice(0, 6)
    .map((c) => ({ conta: c, em: null }));
  const chassi = num(campo("chassi"));
  const bateria = num(campo("bateria"));
  const upd = num(campo("upd"));
  const programas = linhas
    .filter((l) => l.startsWith("##pkg\t"))
    .map((l) => {
      const [, nome, versao, editor] = l.split("\t");
      return limpar({
        nome: texto(nome, 200),
        versao: texto(versao, 100),
        editor: texto(editor, 150),
      });
    })
    .filter((p) => p.nome)
    .slice(0, 600);
  return limpar({
    hardware: limpar({
      ultimo_boot: bootIso,
      fuso: campo("tz"),
      tipo: tipoEquipamento({
        chassi: chassi == null ? null : chassi,
        temBateria: bateria != null ? true : null,
      }),
    }),
    usuarios: limpar({ atual: conta(logados[0]), ultimos }),
    atualizacoes: limpar({ pendentes: upd }),
    bateria: limpar({ carga_pct: bateria }),
    programas: programas.length ? programas : null,
  });
}

// --- Juntar fontes ----------------------------------------------------------------------------------
/** Junta seções (a última fonte vence, campo a campo; listas vazias não apagam nada) */
export function juntarAmpliado(...fontes) {
  const saida = {};
  for (const f of fontes) {
    if (!f || typeof f !== "object") continue;
    for (const [secao, v] of Object.entries(f)) {
      if (v == null) continue;
      if (Array.isArray(v)) {
        if (v.length) saida[secao] = v;
      } else if (typeof v === "object") {
        const base =
          saida[secao] && !Array.isArray(saida[secao]) ? saida[secao] : {};
        const novo = { ...base };
        for (const [k, x] of Object.entries(v))
          if (x != null && !(Array.isArray(x) && !x.length)) novo[k] = x;
        if (Object.keys(novo).length) saida[secao] = novo;
      } else saida[secao] = v;
    }
  }
  return saida;
}

// --- Coletor ativo (runcommands) ----------------------------------------------------------------------
const PREFIXO_ID = "nexus-run:";

/**
 * Lê uma mensagem do MeshCentral (v1.3.x) e diz se é resposta de um runcommands nosso.
 * Conferido no código do servidor (meshuser.js, meshagent.js, agents/meshcore.js) e em teste real:
 *  - saída do agente (reply: true): { action: 'msg', type: 'runcommands', result: <stdout+stderr>, responseid, nodeid }
 *  - recusa do servidor:            { action: 'runcommands', responseid, result: 'Access denied' | 'Agent not connected' |
 *                                     'Invalid command type' | 'Invalid nodeid' | 'Invalid domain' }
 *  - o agente que ainda está rodando um comando ignora o novo SEM responder ("already busy").
 * -> { tipo: 'saida', responseid, saida, nodeid } | { tipo: 'recusa', responseid, motivo } | null
 */
export function interpretarRespostaComando(msg) {
  const id = msg?.responseid;
  if (typeof id !== "string" || !id.startsWith(PREFIXO_ID)) return null;
  if (msg.action === "msg" && msg.type === "runcommands")
    return {
      tipo: "saida",
      responseid: id,
      saida: typeof msg.result === "string" ? msg.result : "",
      nodeid: typeof msg.nodeid === "string" ? msg.nodeid : null,
    };
  if (msg.action === "runcommands")
    return {
      tipo: "recusa",
      responseid: id,
      // mensagens fixas do servidor; corta para não levar nada inesperado ao log
      motivo: texto(msg.result, 60) || "sem motivo",
    };
  return null;
}

const rotulo = (plano) =>
  `${texto(plano.nome, 60) || String(plano.node_id).slice(-8)} (${plano.completo ? "completo" : "leve"})`;

/**
 * Pede a saída do script a cada agente com limite de concorrência e prazo.
 * enviar(obj) manda ao MeshCentral; tratar(msg) deve receber toda mensagem que chegar.
 * Quem não responde no prazo fica de fora da rodada; se a resposta chegar depois, é guardada e
 * entra na rodada seguinte. Enquanto o agente ainda roda o comando anterior, não se pede outro
 * (ele descartaria em silêncio). Falhas e prazos vão para o log, sem a saída do comando.
 */
export function criarColetorComandos(
  enviar,
  {
    limite = 6,
    prazoLeveMs = 20000,
    prazoCompletoMs = 150000,
    ocupadoMaxMs = 20 * 60 * 1000,
    log = console,
    agora = () => Date.now(),
  } = {},
) {
  const pedidos = new Map(); // responseid -> { plano, em, resolver | null, timer }
  const atrasados = new Map(); // node_id -> { completo, dados }
  let seq = 0;

  const mapear = (plano, saida) =>
    plano.familia === "windows"
      ? mapearSaidaWindows(saida)
      : mapearSaidaLinux(saida);

  const emCurso = (nodeId) => {
    for (const [id, p] of pedidos) {
      if (p.plano.node_id !== nodeId) continue;
      if (agora() - p.em < ocupadoMaxMs) return true;
      pedidos.delete(id);
      log.warn?.(
        `comando ${rotulo(p.plano)}: sem resposta há mais de ${Math.round(ocupadoMaxMs / 60000)} min; desisti e vou pedir de novo`,
      );
    }
    return false;
  };

  function pedir(plano) {
    if (emCurso(plano.node_id)) {
      log.info?.(
        `comando ${rotulo(plano)}: o anterior ainda está rodando no agente; fica para a próxima rodada`,
      );
      return Promise.resolve(null);
    }
    const script =
      plano.familia === "windows"
        ? plano.completo
          ? SCRIPT_WINDOWS_COMPLETO
          : SCRIPT_WINDOWS_LEVE
        : plano.completo
          ? SCRIPT_LINUX_COMPLETO
          : SCRIPT_LINUX_LEVE;
    const id = `${PREFIXO_ID}${++seq}`;
    const prazo = plano.completo ? prazoCompletoMs : prazoLeveMs;
    return new Promise((resolve) => {
      const p = { plano, em: agora(), resolver: resolve, timer: null };
      p.timer = setTimeout(() => {
        p.resolver = null; // continua em curso: se a resposta vier depois, guarda para a próxima rodada
        log.warn?.(
          `comando ${rotulo(plano)}: sem resposta em ${Math.round(prazo / 1000)} s; se chegar depois, entra no próximo retrato`,
        );
        resolve(null);
      }, prazo);
      pedidos.set(id, p);
      // type 2 = PowerShell, 3 = shell (Linux/macOS); runAsUser 0 = conta do agente; sem terminal interativo
      enviar({
        action: "runcommands",
        nodeids: [plano.node_id],
        type: plano.familia === "windows" ? 2 : 3,
        cmds: script,
        runAsUser: 0,
        reply: true,
        responseid: id,
      });
    });
  }

  return {
    /** true se a mensagem era resposta de um comando nosso */
    tratar(msg) {
      const r = interpretarRespostaComando(msg);
      if (!r) return false;
      const p = pedidos.get(r.responseid);
      if (!p) return true; // já descartado
      pedidos.delete(r.responseid);
      clearTimeout(p.timer);
      let dados = null;
      if (r.tipo === "recusa")
        log.warn?.(
          `comando ${rotulo(p.plano)}: recusado pelo MeshCentral (${r.motivo})`,
        );
      else {
        dados = mapear(p.plano, r.saida);
        if (!dados || !Object.keys(dados).length) {
          dados = null;
          log.warn?.(
            `comando ${rotulo(p.plano)}: respondeu sem dados reconhecíveis (${r.saida.length} caracteres)`,
          );
        }
      }
      if (p.resolver) p.resolver(dados);
      else if (dados) {
        atrasados.set(p.plano.node_id, { completo: p.plano.completo, dados });
        log.info?.(
          `comando ${rotulo(p.plano)}: resposta atrasada guardada para o próximo retrato`,
        );
      }
      return true;
    },
    /** planos: [{ node_id, familia, completo, nome? }] -> { node_id: { completo, dados } } de quem respondeu */
    async coletar(planos) {
      const saida = {};
      for (const [id, r] of atrasados) saida[id] = r;
      atrasados.clear();
      const fila = planos.filter((p) => !saida[p.node_id]);
      const trabalhador = async () => {
        for (let p = fila.shift(); p !== undefined; p = fila.shift()) {
          const dados = await pedir(p);
          if (dados) saida[p.node_id] = { completo: p.completo, dados };
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(limite, fila.length) }, trabalhador),
      );
      if (planos.length) {
        const prog = Object.values(saida).reduce(
          (n, r) => n + (r.dados.programas?.length || 0),
          0,
        );
        log.info?.(
          `dados ampliados: ${Object.keys(saida).length} de ${planos.length} dispositivo(s) responderam${prog ? `, ${prog} programa(s)` : ""}`,
        );
      }
      return saida;
    },
  };
}

/**
 * Memória do conector: guarda o que o agente respondeu e decide quem precisa do coletor completo.
 * O completo (programas, atualizações, hardware fixo) só é enviado ao Nexus na rodada em que foi coletado.
 */
export function criarMemoria(agora = () => Date.now()) {
  const completoEm = new Map(); // node_id -> ms
  const ultimo = new Map(); // node_id -> dados do leve/completo mais recentes (sem programas)
  return {
    planos(dispositivos) {
      return dispositivos
        .filter((d) => d.online && familiaSO(d.so))
        .map((d) => ({
          node_id: d.node_id,
          ...(d.nome ? { nome: d.nome } : {}),
          familia: familiaSO(d.so),
          completo:
            !completoEm.has(d.node_id) ||
            agora() - completoEm.get(d.node_id) >= COMPLETO_MS,
        }));
    },
    /** Anexa "ampliado" a cada dispositivo: passivo + (último conhecido) + o que chegou agora */
    aplicar(dispositivos, respostas) {
      for (const [id, r] of Object.entries(respostas)) {
        if (r.completo) completoEm.set(id, agora());
        const resto = { ...r.dados };
        delete resto.programas;
        ultimo.set(id, juntarAmpliado(ultimo.get(id), resto));
      }
      return dispositivos.map((d) => {
        const r = respostas[d.node_id];
        const ampliado = juntarAmpliado(
          d.ampliado,
          ultimo.get(d.node_id),
          r?.dados,
        );
        return {
          ...d,
          ampliado: Object.keys(ampliado).length ? ampliado : undefined,
        };
      });
    },
  };
}
