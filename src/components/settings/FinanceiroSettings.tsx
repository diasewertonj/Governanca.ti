/**
 * Configurações › Custos (só o administrador grava): reajuste estimado e limite entre
 * imobilizado e despesa. O tempo de troca por tipo de equipamento fica na mesma aba
 * (SettingsView). Conta contábil, mapa de áreas, valor residual e custo de reposição
 * não aparecem mais; os dados já salvos continuam no banco.
 */
import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import type { PremissasFinanceiras } from '../../types/index.ts';
import { LIMITE_CAPITALIZACAO_PADRAO } from '../../utils/gestaoFinanceira.ts';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { CampoMoeda } from '../ui/Campos.tsx';
import { CLASSE_ROTULO } from '../comum/campos.ts';

export const FinanceiroSettings: React.FC = () => {
  const { settings, updateSettings, currentRole } = useApp();
  const podeEditar = currentRole === 'ti_admin';
  const salvas: PremissasFinanceiras = useMemo(() => settings.premissasFinanceiras || {}, [settings.premissasFinanceiras]);
  const [rascunho, setRascunho] = useState<PremissasFinanceiras>(salvas);
  const [salvo, setSalvo] = useState(false);
  const [erro, setErro] = useState('');

  // O que foi gravado mudou (carga do banco): a tela acompanha
  const base = JSON.stringify(salvas);
  const [baseVista, setBaseVista] = useState(base);
  if (baseVista !== base) {
    setBaseVista(base);
    setRascunho(salvas);
  }
  const alterado = JSON.stringify(rascunho) !== base;
  useRegistrarPendencias('premissas-financeiras', alterado ? ['Configurações de custos não salvas'] : []);

  const mudar = (p: Partial<PremissasFinanceiras>) => {
    setSalvo(false);
    setRascunho((r) => ({ ...r, ...p }));
  };

  const salvar = () => {
    const limite = rascunho.limiteCapitalizacao;
    const reajuste = rascunho.reajustePadraoPct;
    if (limite !== undefined && !(limite >= 0)) return setErro('O limite entre imobilizado e despesa não pode ser negativo.');
    if (reajuste !== undefined && !(reajuste >= 0 && reajuste <= 50)) return setErro('Use um reajuste de 0% a 50% ao ano.');
    setErro('');
    updateSettings({ premissasFinanceiras: rascunho });
    setSalvo(true);
  };

  return (
    <div className="cartao p-4 space-y-4">
      <div>
        <h3 className="secao-titulo">Custos da T.I.</h3>
        <p className="ajuda">Valem para a previsão do ano seguinte, o orçamento e o valor do inventário.</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 max-w-2xl">
        <div>
          <label htmlFor="prem-reajuste" className={CLASSE_ROTULO}>Reajuste estimado (%)</label>
          <input
            id="prem-reajuste"
            type="number"
            min={0}
            max={50}
            step="0.1"
            disabled={!podeEditar}
            value={rascunho.reajustePadraoPct ?? 5}
            onChange={(e) => mudar({ reajustePadraoPct: e.target.value === '' ? undefined : Number(e.target.value) })}
            className="campo"
          />
          <p className="ajuda">Reajuste anual aplicado quando o contrato não tem mês de reajuste. Padrão: 5%.</p>
        </div>
        <div>
          <label htmlFor="prem-limite" className={CLASSE_ROTULO}>Limite entre imobilizado e despesa (R$)</label>
          <CampoMoeda id="prem-limite" valor={rascunho.limiteCapitalizacao ?? LIMITE_CAPITALIZACAO_PADRAO} onMudar={(v) => mudar({ limiteCapitalizacao: v })} className="campo" />
          <p className="ajuda">Equipamento ou licença perpétua a partir deste valor conta como imobilizado; abaixo, como despesa.</p>
        </div>
      </div>

      {erro && <p role="alert" className="erro">{erro}</p>}
      {salvo && !alterado && <p className="text-emerald-700">Configurações salvas.</p>}
      {podeEditar && (
        <button type="button" onClick={salvar} disabled={!alterado} className="btn btn-primario">
          Salvar custos
        </button>
      )}
    </div>
  );
};
