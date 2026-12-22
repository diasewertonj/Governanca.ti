import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext.tsx';
import { EVENTO_MATERIAIS, temMaterialVisivel } from '../services/materiaisDb.ts';
import { isSupabaseConfigured } from '../services/supabase';
import { conhecimentoSoComMaterial } from '../utils/navegacao.ts';

/** Uma consulta por login e papel, dividida entre o menu e a proteção de telas */
const cache = new Map<string, Promise<boolean>>();

/**
 * 22/12 (pedido do dono): fora da T.I., o grupo Conhecimento só aparece quando
 * há material que a pessoa pode ver (a RLS decide: publicado para a empresa ou
 * de autoria dela). Devolve null enquanto consulta e undefined quando não se aplica
 * (T.I., que vê sempre, e demonstração sem banco).
 */
export function useTemMaterial(): boolean | null | undefined {
  const { currentRole, currentUser } = useApp();
  const consulta = isSupabaseConfigured && conhecimentoSoComMaterial(currentRole) && currentUser?.id ? `${currentUser.id}:${currentRole}` : null;
  const [estado, setEstado] = useState<{ chave: string; valor: boolean } | null>(null);
  const [versao, setVersao] = useState(0);

  useEffect(() => {
    const mudou = () => {
      cache.clear();
      setVersao((v) => v + 1);
    };
    window.addEventListener(EVENTO_MATERIAIS, mudou);
    return () => window.removeEventListener(EVENTO_MATERIAIS, mudou);
  }, []);

  useEffect(() => {
    if (!consulta) return;
    let vivo = true;
    let promessa = cache.get(consulta);
    if (!promessa) {
      // Se a consulta falhar, mostra o grupo (melhor sobrar do que esconder material)
      promessa = temMaterialVisivel().catch(() => true);
      cache.set(consulta, promessa);
    }
    void promessa.then((valor) => vivo && setEstado({ chave: consulta, valor }));
    return () => {
      vivo = false;
    };
  }, [consulta, versao]);

  if (!consulta) return undefined;
  return estado?.chave === consulta ? estado.valor : null;
}
