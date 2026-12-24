import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MENSAGEM_TROCOU_EMPRESA,
  comCabecalhoDaTela,
  comEmpresaDaTela,
  conferirEmpresa,
  criarFetchDaTela,
  ehGravacao,
  empresaDaTela,
  fixarEmpresaDaTela,
  soltarEmpresaDaTela,
  trocouEmOutraAba,
  trocouNestaAba,
} from './empresaDaTela.ts';

const URL_BANCO = 'https://x.supabase.co';
const rest = (c: string) => `${URL_BANCO}/rest/v1/${c}`;

beforeEach(() => soltarEmpresaDaTela());

describe('empresa da tela', () => {
  it('a primeira leitura fixa; outra empresa depois só marca a divergência', () => {
    fixarEmpresaDaTela('emp-a');
    fixarEmpresaDaTela('emp-b');
    expect(empresaDaTela()).toBe('emp-a');
    expect(trocouEmOutraAba()).toBe(true);
    expect(conferirEmpresa('emp-a')).toBe(true);
    expect(trocouEmOutraAba()).toBe(false);
  });

  it('põe empresa_id em insert, em lote (com columns) e no upsert das configurações', () => {
    expect(JSON.parse(comEmpresaDaTela(rest('ativos'), 'POST', '{"tag":"1"}', 'emp-a').corpo as string)).toEqual({ tag: '1', empresa_id: 'emp-a' });
    const lote = comEmpresaDaTela(`${rest('processo_itens')}?columns=%22nome%22`, 'POST', '[{"nome":"a"},{"nome":"b"}]', 'emp-a');
    expect(new URL(lote.url).searchParams.get('columns')).toBe('"nome","empresa_id"');
    expect(JSON.parse(lote.corpo as string).map((l: { empresa_id: string }) => l.empresa_id)).toEqual(['emp-a', 'emp-a']);
    const cfg = comEmpresaDaTela(`${rest('configuracoes_empresa')}?on_conflict=empresa_id`, 'POST', '{"cnpj":"1"}', 'emp-a');
    expect(JSON.parse(cfg.corpo as string).empresa_id).toBe('emp-a');
  });

  it('não mexe em update, função do banco nem sem empresa na tela', () => {
    expect(comEmpresaDaTela(rest('ativos'), 'PATCH', '{}', 'emp-a').corpo).toBe('{}');
    expect(comEmpresaDaTela(rest('rpc/salvar_contrato'), 'POST', '{}', 'emp-a').corpo).toBe('{}');
    expect(comEmpresaDaTela(rest('ativos'), 'POST', '{}', null).corpo).toBe('{}');
  });

  it('manda o cabeçalho da aba só para o banco, fora a troca de empresa e a plataforma', () => {
    const cab = (u: string) => new Headers(comCabecalhoDaTela(u, { apikey: 'k' }, 'emp-a')).get('x-nexus-empresa');
    expect(cab(rest('ativos'))).toBe('emp-a');
    expect(cab(rest('rpc/solicitar_compra'))).toBe('emp-a');
    expect(cab(rest('rpc/trocar_empresa'))).toBeNull();
    expect(cab(rest('rpc/plataforma_contas'))).toBeNull();
    expect(cab(`${URL_BANCO}/auth/v1/token`)).toBeNull();
    expect(cab(`${URL_BANCO}/functions/v1/criar-acesso-nexus`)).toBeNull();
    expect(JSON.parse(comEmpresaDaTela(`${URL_BANCO}/functions/v1/iniciar-uso-real`, 'POST', '{"confirmacao":"X"}', 'emp-a').corpo as string).empresa_id).toBe('emp-a');
  });

  it('separa gravação de leitura', () => {
    expect(ehGravacao(rest('ativos?id=eq.1'), 'DELETE')).toBe(true);
    expect(ehGravacao(rest('rpc/solicitar_compra'), 'POST')).toBe(true);
    expect(ehGravacao(rest('rpc/atualizar_meu_contato'), 'POST')).toBe(true);
    expect(ehGravacao(rest('rpc/ativos_visiveis'), 'POST')).toBe(false);
    expect(ehGravacao(rest('rpc/trocar_empresa'), 'POST')).toBe(false);
    expect(ehGravacao(rest('ativos'), 'GET')).toBe(false);
    expect(ehGravacao(`${URL_BANCO}/storage/v1/object/documentos/emp-a/x.pdf`, 'POST')).toBe(true);
    expect(ehGravacao(`${URL_BANCO}/storage/v1/object/sign/documentos/x`, 'POST')).toBe(false);
    expect(ehGravacao(`${URL_BANCO}/functions/v1/iniciar-uso-real`, 'POST')).toBe(true);
    expect(ehGravacao(`${URL_BANCO}/auth/v1/token`, 'POST')).toBe(false);
  });

  const banco = (atual: () => string, status = 201) =>
    vi.fn(async (url: RequestInfo | URL, _init?: RequestInit) =>
      String(url).endsWith('/rpc/empresa_atual') ? new Response(JSON.stringify(atual())) : new Response('{}', { status })
    );

  it('a troca feita nesta aba vira a da tela e é avisada às outras', () => {
    const enviadas: string[] = [];
    vi.stubGlobal('window', {});
    vi.stubGlobal(
      'BroadcastChannel',
      class {
        onmessage: ((e: MessageEvent) => void) | null = null;
        postMessage(m: string) {
          enviadas.push(m);
        }
      }
    );
    fixarEmpresaDaTela('emp-a');
    conferirEmpresa('emp-b');
    trocouNestaAba('emp-b');
    expect(empresaDaTela()).toBe('emp-b');
    expect(trocouEmOutraAba()).toBe(false);
    expect(enviadas).toEqual(['emp-b']);
    vi.unstubAllGlobals();
  });

  it('upload: o FormData vai intacto e sem o cabeçalho da aba', async () => {
    fixarEmpresaDaTela('emp-a');
    const base = banco(() => 'emp-a');
    const corpo = new FormData();
    await criarFetchDaTela(URL_BANCO, base)(`${URL_BANCO}/storage/v1/object/documentos/emp-a/x.pdf`, { method: 'POST', body: corpo, headers: { apikey: 'k' } });
    expect(base.mock.calls[1][1]!.body).toBe(corpo);
    expect(new Headers(base.mock.calls[1][1]!.headers).get('x-nexus-empresa')).toBeNull();
  });

  it('criar-acesso-nexus segue com o corpo inalterado; corpo que não é JSON também', async () => {
    fixarEmpresaDaTela('emp-a');
    const base = banco(() => 'emp-a');
    await criarFetchDaTela(URL_BANCO, base)(`${URL_BANCO}/functions/v1/criar-acesso-nexus`, { method: 'POST', body: '{"colaborador_id":"1"}' });
    expect(base.mock.calls[1][1]!.body).toBe('{"colaborador_id":"1"}');
    expect(comEmpresaDaTela(rest('ativos'), 'POST', 'a;b', 'emp-a').corpo).toBe('a;b');
    expect(comEmpresaDaTela(`${URL_BANCO}/functions/v1/iniciar-uso-real`, 'POST', 'x', 'emp-a').corpo).toBe('x');
  });

  it('recusa sem enviar quando o banco está em outra empresa, com a mensagem clara', async () => {
    fixarEmpresaDaTela('emp-a');
    const base = banco(() => 'emp-b');
    const r = await criarFetchDaTela(URL_BANCO, base)(rest('rpc/salvar_contrato'), { method: 'POST', body: '{}' });
    expect(r.ok).toBe(false);
    expect((await r.json()).message).toBe(MENSAGEM_TROCOU_EMPRESA);
    expect(base).toHaveBeenCalledTimes(1);
    expect(trocouEmOutraAba()).toBe(true);
  });

  it('mesma empresa: grava com o empresa_id', async () => {
    fixarEmpresaDaTela('emp-a');
    const base = banco(() => 'emp-a');
    await criarFetchDaTela(URL_BANCO, base)(rest('ativos'), { method: 'POST', body: '{"tag":"1"}' });
    expect(JSON.parse(base.mock.calls[1][1]!.body as string).empresa_id).toBe('emp-a');
    expect(new Headers(base.mock.calls[1][1]!.headers).get('x-nexus-empresa')).toBe('emp-a');
  });

  it('troca no meio do caminho: a recusa do banco vira a mesma mensagem', async () => {
    fixarEmpresaDaTela('emp-a');
    let chamadas = 0;
    const base = banco(() => (chamadas++ ? 'emp-b' : 'emp-a'), 403);
    const r = await criarFetchDaTela(URL_BANCO, base)(rest('ativos'), { method: 'POST', body: '{}' });
    expect((await r.json()).message).toBe(MENSAGEM_TROCOU_EMPRESA);
  });
});
