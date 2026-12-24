import { useEffect, useSyncExternalStore } from 'react';
import { RefreshCw } from 'lucide-react';
import { supabase } from '../../services/supabase.ts';
import {
  MENSAGEM_TROCOU_EMPRESA,
  conferirEmpresa,
  empresaDaTela,
  escutarOutrasAbas,
  ouvirTrocaDeEmpresa,
  trocouEmOutraAba,
} from '../../services/empresaDaTela.ts';

/** A5-02: avisa a aba que ficou na empresa antiga (outra aba avisa na hora; outro aparelho, ao voltar o foco) */
export function AvisoTrocaEmpresa() {
  const trocou = useSyncExternalStore(ouvirTrocaDeEmpresa, trocouEmOutraAba, () => false);

  useEffect(() => {
    escutarOutrasAbas();
    const aoVoltar = () => {
      if (document.visibilityState !== 'visible' || !supabase || !empresaDaTela()) return;
      void supabase.rpc('empresa_atual').then(({ data }) => conferirEmpresa(data as string | null));
    };
    document.addEventListener('visibilitychange', aoVoltar);
    window.addEventListener('focus', aoVoltar);
    return () => {
      document.removeEventListener('visibilitychange', aoVoltar);
      window.removeEventListener('focus', aoVoltar);
    };
  }, []);

  if (!trocou) return null;
  return (
    <div role="alert" className="fixed inset-x-0 top-0 z-[200] flex flex-wrap items-center justify-center gap-3 border-b border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900 shadow-lg">
      <span>{MENSAGEM_TROCOU_EMPRESA}</span>
      <button type="button" className="btn btn-sm btn-primario" onClick={() => window.location.reload()}>
        <RefreshCw /> Recarregar
      </button>
    </div>
  );
}
