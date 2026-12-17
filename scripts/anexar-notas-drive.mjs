#!/usr/bin/env node
/**
 * 17/12 · Anexa aos equipamentos os PDFs das notas fiscais que estavam no Google Drive.
 *
 * Na importação da planilha (15/12) cada equipamento recebeu em fiscal.arquivoNFDrive o id
 * do PDF no Drive. Este script pega os PDFs baixados numa pasta local e, para cada id,
 * sobe o arquivo no Storage (bucket "documentos", pasta <empresa>/ativos/<ativo>/) e cria
 * a linha em ativo_anexos (categoria nota_fiscal) — o mesmo caminho que a tela usa.
 * Uma nota que vale para vários equipamentos é enviada uma vez para cada um (apagar o anexo
 * de um não some com o dos outros).
 *
 * Por padrão só SIMULA (mostra o que faria). Grava somente com --executar.
 * Rodar de novo é seguro: equipamento que já tem anexo com o mesmo nome é pulado.
 *
 * Uso:
 *   $env:SUPABASE_URL = "https://<projeto>.supabase.co"
 *   $env:SUPABASE_SERVICE_ROLE_KEY = "<chave service_role>"
 *   node scripts/anexar-notas-drive.mjs --pasta "C:\notas" [--mapa mapa.csv] [--empresa emp-0006] [--executar]
 *
 * Mapeamento id do Drive -> arquivo (escolha um):
 *   - arquivos com o próprio id no nome: "<id>.pdf" (ou "<id> - qualquer coisa.pdf");
 *   - --mapa com um CSV "arquivoNFDrive;arquivo" (vírgula ou ponto e vírgula; cabeçalho opcional)
 *     ou um JSON { "<id>": "arquivo.pdf" }.
 */
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

const BUCKET = 'documentos';
const TAMANHO_MAXIMO = 10 * 1024 * 1024;
const ID_DRIVE = /^[A-Za-z0-9_-]{10,200}$/;

// ----------------------------------------------------------------------------- argumentos
function lerArgs(argv) {
  const a = { empresa: 'emp-0006', executar: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--executar') a.executar = true;
    else if (k === '--pasta') a.pasta = argv[++i];
    else if (k === '--mapa') a.mapa = argv[++i];
    else if (k === '--empresa') a.empresa = argv[++i];
    else if (k === '--ajuda' || k === '-h') a.ajuda = true;
    else throw new Error(`Argumento desconhecido: ${k}`);
  }
  return a;
}

const nomeSeguro = (nome) =>
  nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80);

/** id do Drive -> caminho do PDF na pasta */
function montarMapa(pasta, arquivoMapa) {
  const pdfs = readdirSync(pasta).filter((f) => f.toLowerCase().endsWith('.pdf'));
  const mapa = new Map();
  if (arquivoMapa) {
    const texto = readFileSync(arquivoMapa, 'utf8').replace(/^\uFEFF/, '');
    let pares;
    if (arquivoMapa.toLowerCase().endsWith('.json')) {
      pares = Object.entries(JSON.parse(texto));
    } else {
      pares = texto
        .split(/\r?\n/)
        .map((l) => l.split(/[;,]/).map((c) => c.trim().replace(/^"|"$/g, '')))
        .filter((c) => c.length >= 2 && ID_DRIVE.test(c[0]));
    }
    for (const [id, arquivo] of pares) {
      const caminho = join(pasta, basename(String(arquivo)));
      if (!existsSync(caminho)) console.warn(`  ! ${id}: arquivo "${arquivo}" não está na pasta`);
      else mapa.set(id, caminho);
    }
  }
  // Arquivos com o id no começo do nome completam o que o mapa não trouxe
  for (const f of pdfs) {
    const id = f.replace(/\.pdf$/i, '').split(/[\s.]/)[0];
    if (ID_DRIVE.test(id) && !mapa.has(id)) mapa.set(id, join(pasta, f));
  }
  return mapa;
}

function validarPdf(caminho) {
  const tam = statSync(caminho).size;
  if (tam > TAMANHO_MAXIMO) return `maior que 10 MB (${(tam / 1024 / 1024).toFixed(1)} MB)`;
  const cabeca = readFileSync(caminho).subarray(0, 5).toString('latin1');
  if (cabeca !== '%PDF-') return 'não parece um PDF';
  return null;
}

// ----------------------------------------------------------------------------- principal
async function main() {
  const args = lerArgs(process.argv.slice(2));
  if (args.ajuda || !args.pasta) {
    console.log('Uso: node scripts/anexar-notas-drive.mjs --pasta <pasta com PDFs> [--mapa mapa.csv|mapa.json] [--empresa emp-0006] [--executar]');
    process.exit(args.ajuda ? 0 : 1);
  }
  const url = process.env.SUPABASE_URL;
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !chave) throw new Error('Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (a chave service_role fica só no seu computador).');

  const pasta = resolve(args.pasta);
  const mapa = montarMapa(pasta, args.mapa && resolve(args.mapa));
  console.log(`Projeto: ${url}`);
  console.log(`Empresa: ${args.empresa} · PDFs mapeados: ${mapa.size} · modo: ${args.executar ? 'GRAVAR' : 'simulação (nada é gravado)'}`);

  const sb = createClient(url, chave, { auth: { persistSession: false } });

  const { data: ativos, error } = await sb
    .from('ativos')
    .select('id, tag, fiscal')
    .eq('empresa_id', args.empresa)
    .not('fiscal->>arquivoNFDrive', 'is', null);
  if (error) throw new Error(`Leitura dos equipamentos: ${error.message}`);

  const ids = ativos.map((a) => a.id);
  const { data: anexos, error: erroAnexos } = ids.length
    ? await sb.from('ativo_anexos').select('ativo_id, nome').in('ativo_id', ids).eq('categoria', 'nota_fiscal')
    : { data: [], error: null };
  if (erroAnexos) throw new Error(`Leitura dos anexos: ${erroAnexos.message}`);
  const jaTem = new Set(anexos.map((x) => `${x.ativo_id}|${x.nome}`));

  const total = { enviados: 0, pulados: 0, semArquivo: 0, erros: 0 };
  const semArquivo = new Set();
  for (const a of ativos) {
    const idDrive = String(a.fiscal?.arquivoNFDrive || '').trim();
    const caminhoLocal = mapa.get(idDrive);
    if (!caminhoLocal) {
      semArquivo.add(idDrive);
      total.semArquivo++;
      continue;
    }
    const nome = basename(caminhoLocal);
    if (jaTem.has(`${a.id}|${nome}`)) {
      total.pulados++;
      continue;
    }
    const problema = validarPdf(caminhoLocal);
    if (problema) {
      console.warn(`  ! ${a.tag}: ${nome} ${problema}`);
      total.erros++;
      continue;
    }
    const destino = `${args.empresa}/ativos/${a.id}/${randomUUID()}-${nomeSeguro(nome)}`;
    if (!args.executar) {
      console.log(`  ~ ${a.tag}: ${nome} -> ${destino}`);
      total.enviados++;
      continue;
    }
    const bytes = readFileSync(caminhoLocal);
    const up = await sb.storage.from(BUCKET).upload(destino, bytes, { contentType: 'application/pdf', upsert: false });
    if (up.error) {
      console.warn(`  ! ${a.tag}: falha ao enviar ${nome}: ${up.error.message}`);
      total.erros++;
      continue;
    }
    const ins = await sb.from('ativo_anexos').insert({
      ativo_id: a.id,
      empresa_id: args.empresa,
      categoria: 'nota_fiscal',
      nome,
      caminho: destino,
      tipo: 'application/pdf',
      tamanho: bytes.length,
    });
    if (ins.error) {
      // Sem a linha, o arquivo ficaria órfão no Storage
      await sb.storage.from(BUCKET).remove([destino]);
      console.warn(`  ! ${a.tag}: falha ao vincular ${nome}: ${ins.error.message}`);
      total.erros++;
      continue;
    }
    console.log(`  + ${a.tag}: ${nome}`);
    total.enviados++;
  }

  console.log('');
  console.log(`Equipamentos com nota no Drive: ${ativos.length}`);
  console.log(`${args.executar ? 'Anexados' : 'Seriam anexados'}: ${total.enviados} · já tinham: ${total.pulados} · sem PDF na pasta: ${total.semArquivo} · com erro: ${total.erros}`);
  if (semArquivo.size) console.log(`Ids do Drive sem PDF na pasta (${semArquivo.size}): ${[...semArquivo].join(', ')}`);
  if (!args.executar) console.log('Nada foi gravado. Confira a lista e rode de novo com --executar.');
  if (total.erros) process.exitCode = 1;
}

main().catch((e) => {
  console.error(`Erro: ${e.message}`);
  process.exit(1);
});
