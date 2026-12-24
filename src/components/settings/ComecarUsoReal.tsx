/**
 * Seção 64: Empresa e configurações › Sistema › Dados da demonstração (só o admin da T.I.; com banco, só o responsável pela conta).
 * Sem banco: restaurar os dados de exemplo deste navegador. Com banco: a virada IniciarUsoReal.
 */
import React, { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { confirmar } from '../ui/dialogo.tsx';
import { IniciarUsoReal } from './IniciarUsoReal.tsx';

export const ComecarUsoReal: React.FC = () => {
  const { currentRole, isSupabaseConnected, souAdminDaConta, resetToInitialData } = useApp();
  const [feito, setFeito] = useState(false);
  // Com banco, a virada é só do responsável pela conta (a regra está no banco)
  if (currentRole !== 'ti_admin' || (isSupabaseConnected && !souAdminDaConta)) return null;
  if (isSupabaseConnected) return <IniciarUsoReal />;

  const restaurar = async () => {
    if (!(await confirmar('Restaurar os dados de exemplo da demonstração?\n\nOs dados deste navegador são trocados pelos de exemplo. Não dá para desfazer.'))) return;
    resetToInitialData();
    setFeito(true);
  };
  return (
    <div className="cartao flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4">
      <div>
        <h3 className="secao-titulo">Dados da demonstração</h3>
        <p className="ajuda">{feito ? 'Dados de exemplo restaurados neste navegador.' : 'Volta os dados de exemplo deste navegador ao estado inicial.'}</p>
      </div>
      <button type="button" onClick={restaurar} className="btn btn-secundario btn-sm">
        <RotateCcw /> Restaurar dados de exemplo
      </button>
    </div>
  );
};
