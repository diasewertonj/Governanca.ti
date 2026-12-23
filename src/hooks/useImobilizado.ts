/**
 * 09/12 · Carga dos locais, do Imobilizado e da visão contábil da T.I.
 * Com banco: lê pelas funções/tabelas novas. Sem banco (demonstração): dados de exemplo em memória.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured } from '../services/supabase.ts';
import { mensagemDeErro } from '../services/supabaseDb.ts';
import {
  PADRAO_TAG_IMOBILIZADO,
  criarLocalDb,
  lerPadraoTagImobilizadoDb,
  listarAtivosContabeisDb,
  listarImobilizadoDb,
  listarLocaisDb,
  listarUnidadesParaLocaisDb,
} from '../services/imobilizadoDb.ts';
import { DEMO_IMOBILIZADO, DEMO_LOCAIS } from '../data/demoImobilizado.ts';
import { useApp } from '../context/AppContext.tsx';
import type { AtivoContabil, Imobilizado, LocalFisico } from '../types/index.ts';
import type { RegraTag } from '../utils/patrimonio.ts';

const demo = !isSupabaseConfigured;
// Demonstração: o que se cadastra fica até recarregar a página
let demoLocais = [...DEMO_LOCAIS];
let demoItens = [...DEMO_IMOBILIZADO];
let demoPadrao: RegraTag = PADRAO_TAG_IMOBILIZADO;

/** 23/12: avisa todas as telas abertas (lista, ficha avulsa, leitor) que itens foram gravados */
export const EVENTO_IMOBILIZADO_ALTERADO = 'nexus:imobilizado-alterado';
export const avisarImobilizadoAlterado = (itens: Imobilizado[]) =>
  window.dispatchEvent(new CustomEvent<Imobilizado[]>(EVENTO_IMOBILIZADO_ALTERADO, { detail: itens }));

export function useLocais() {
  const [locais, setLocais] = useState<LocalFisico[]>(demo ? demoLocais : []);
  const [unidades, setUnidades] = useState<{ id: string; nome: string }[]>(demo ? [{ id: 'uni-1', nome: 'Matriz' }] : []);
  const [erro, setErro] = useState<string | null>(null);
  // 14/12: criados nesta tela; a carga que chega depois não os apaga da lista (evita corrida com a seleção)
  const criados = useRef<LocalFisico[]>([]);

  useEffect(() => {
    if (demo) return;
    let vivo = true;
    Promise.all([listarLocaisDb(), listarUnidadesParaLocaisDb()])
      .then(([l, u]) => {
        if (!vivo) return;
        setLocais([...l, ...criados.current.filter((c) => !l.some((x) => x.id === c.id))]);
        setUnidades(u);
      })
      .catch((e) => vivo && setErro(mensagemDeErro(e)));
    return () => {
      vivo = false;
    };
  }, []);

  /** Cria (ou reaproveita o de mesmo nome) e devolve o local */
  const criar = useCallback(
    async (nome: string, unidadeId?: string): Promise<LocalFisico> => {
      const limpo = nome.trim();
      if (demo) {
        const existente = demoLocais.find((l) => l.nome.toLowerCase() === limpo.toLowerCase() && (l.unidadeId || '') === (unidadeId || ''));
        if (existente) return existente;
        const novo: LocalFisico = { id: `loc-${crypto.randomUUID()}`, nome: limpo, unidadeId, unidadeNome: unidades.find((u) => u.id === unidadeId)?.nome, ativo: true };
        demoLocais = [...demoLocais, novo];
        setLocais(demoLocais);
        return novo;
      }
      const id = await criarLocalDb(limpo, unidadeId);
      const novo: LocalFisico = { id, nome: limpo, unidadeId, unidadeNome: unidades.find((u) => u.id === unidadeId)?.nome, ativo: true };
      criados.current = [...criados.current, novo];
      setLocais((ls) => (ls.some((l) => l.id === id) ? ls : [...ls, novo]));
      return novo;
    },
    [unidades]
  );

  return { locais, unidades, criar, erro };
}

export function useImobilizado() {
  const [itens, setItens] = useState<Imobilizado[] | null>(demo ? demoItens : null);
  const [padrao, setPadraoEstado] = useState<RegraTag>(demo ? demoPadrao : PADRAO_TAG_IMOBILIZADO);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (demo) return;
    let vivo = true;
    Promise.all([listarImobilizadoDb(), lerPadraoTagImobilizadoDb()])
      .then(([lista, p]) => {
        if (!vivo) return;
        setItens(lista);
        setPadraoEstado(p);
      })
      .catch((e) => {
        if (!vivo) return;
        setErro(mensagemDeErro(e));
        setItens([]);
      });
    return () => {
      vivo = false;
    };
  }, []);

  /** Junta/atualiza itens gravados (demonstração: guarda em memória) */
  const aplicar = useCallback((novos: Imobilizado[]) => {
    setItens((atual) => {
      const mapa = new Map((atual || []).map((i) => [i.id, i]));
      novos.forEach((n) => mapa.set(n.id, n));
      const lista = [...mapa.values()].sort((a, b) => a.tag.localeCompare(b.tag, 'pt-BR', { numeric: true }));
      if (demo) demoItens = lista;
      return lista;
    });
  }, []);

  // 23/12: item gravado em outra janela (ficha aberta pelo leitor, cadastro com o código lido)
  useEffect(() => {
    const ouvir = (e: Event) => aplicar((e as CustomEvent<Imobilizado[]>).detail || []);
    window.addEventListener(EVENTO_IMOBILIZADO_ALTERADO, ouvir);
    return () => window.removeEventListener(EVENTO_IMOBILIZADO_ALTERADO, ouvir);
  }, [aplicar]);

  const setPadrao = useCallback((p: RegraTag) => {
    if (demo) demoPadrao = p;
    setPadraoEstado(p);
  }, []);

  return { itens, padrao, setPadrao, aplicar, erro };
}

/** Equipamentos de T.I. com dados de compra (sem banco: os equipamentos da demonstração) */
export function useAtivosContabeis() {
  const { assets } = useApp();
  const [lista, setLista] = useState<AtivoContabil[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    if (demo) return;
    let vivo = true;
    listarAtivosContabeisDb()
      .then((l) => vivo && setLista(l))
      .catch((e) => {
        if (!vivo) return;
        setErro(mensagemDeErro(e));
        setLista([]);
      });
    return () => {
      vivo = false;
    };
  }, []);
  if (demo) {
    return {
      ativos: assets.map(
        (a): AtivoContabil => ({
          id: a.id,
          tag: a.tag,
          nome: a.nome,
          categoria: a.categoria,
          marca: a.marca,
          modelo: a.modelo,
          setorId: a.setorId,
          status: a.status,
          fiscal: { ...a.fiscal, suporteContato: undefined },
          grupoDepreciacao: a.grupoDepreciacao,
          baixas: a.baixas || [],
          notas: (a.anexos || []).filter((x) => x.categoria === 'nota_fiscal').map((x) => ({ nome: x.nome, caminho: x.caminho })),
        })
      ),
      erro: null,
    };
  }
  return { ativos: lista, erro };
}
