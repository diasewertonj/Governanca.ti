/**
 * 23/12 · Escanear etiqueta: o que a busca do topo e o leitor procuram, e quem pode vincular.
 * Equipamentos: os do AppContext (já filtrados pela RLS para o perfil).
 * Imobilizado: só para quem cuida dele (Compras e o dono da conta), lido sob demanda uma vez
 * por empresa (trocar de empresa lê de novo).
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { isSupabaseConfigured } from '../../services/supabase.ts';
import { listarImobilizadoDb, listarLocaisDb } from '../../services/imobilizadoDb.ts';
import { DEMO_IMOBILIZADO, DEMO_LOCAIS } from '../../data/demoImobilizado.ts';
import { recortesPatrimonio } from '../../utils/navegacao.ts';
import { EVENTO_IMOBILIZADO_ALTERADO } from '../../hooks/useImobilizado.ts';
import type { Imobilizado, LocalFisico } from '../../types/index.ts';

type Estado = { empresa: string | null; itens: Imobilizado[]; locais: LocalFisico[] };
const VAZIO: Estado = { empresa: null, itens: [], locais: [] };
let estado: Estado = VAZIO;
let carga: { empresa: string; promessa: Promise<void> } | null = null;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());

function carregar(empresa: string, forcar = false): Promise<void> {
  if (carga && carga.empresa === empresa && !forcar) return carga.promessa;
  if (estado.empresa !== empresa) {
    estado = VAZIO;
    avisar();
  }
  const promessa = (async () => {
    const [itens, locais] = isSupabaseConfigured ? await Promise.all([listarImobilizadoDb(), listarLocaisDb()]) : [DEMO_IMOBILIZADO, DEMO_LOCAIS];
    if (carga?.empresa !== empresa) return;
    estado = { empresa, itens, locais };
    avisar();
  })().catch(() => {
    // Sem acesso ou falha: a busca segue só com os equipamentos
    if (carga?.empresa === empresa) carga = null;
  });
  carga = { empresa, promessa };
  return promessa;
}

/** Troca um item gravado (vincular/cadastrar) sem reler tudo */
export function aplicarImobilizado(item: Imobilizado) {
  const existe = estado.itens.some((i) => i.id === item.id);
  estado = { ...estado, itens: existe ? estado.itens.map((i) => (i.id === item.id ? item : i)) : [...estado.itens, item] };
  avisar();
}

const assinar = (f: () => void) => {
  ouvintes.add(f);
  return () => {
    ouvintes.delete(f);
  };
};
const ler = () => estado;

export function useEscaneaveis(ativar = true) {
  const { assets, currentRole, souAdminDaConta, empresas } = useApp();
  const podeImobilizado = recortesPatrimonio(currentRole, { adminConta: souAdminDaConta }).imobilizado;
  const podeEditarAtivos = currentRole === 'ti_admin' || currentRole === 'ti_suporte';
  const snap = useSyncExternalStore(assinar, ler);
  const empresa = empresas.find((e) => e.atual)?.id || 'unica';
  useEffect(() => {
    if (ativar && podeImobilizado) void carregar(empresa);
  }, [ativar, podeImobilizado, empresa]);
  // Item gravado em qualquer tela (ficha, cadastro, vincular) entra na busca na hora
  useEffect(() => {
    if (!podeImobilizado) return;
    const ouvir = (e: Event) => ((e as CustomEvent<Imobilizado[]>).detail || []).forEach(aplicarImobilizado);
    window.addEventListener(EVENTO_IMOBILIZADO_ALTERADO, ouvir);
    return () => window.removeEventListener(EVENTO_IMOBILIZADO_ALTERADO, ouvir);
  }, [podeImobilizado]);
  const recarregar = useCallback(() => (podeImobilizado ? carregar(empresa, true) : Promise.resolve()), [podeImobilizado, empresa]);
  const daEmpresa = podeImobilizado && snap.empresa === empresa;
  return {
    ativos: assets,
    imobilizados: daEmpresa ? snap.itens : [],
    locais: daEmpresa ? snap.locais : [],
    podeImobilizado,
    podeEditarAtivos,
    /** Vincular e cadastrar: T.I. nos equipamentos; Compras/dono no imobilizado */
    podeVincular: podeEditarAtivos || podeImobilizado,
    recarregar,
  };
}
