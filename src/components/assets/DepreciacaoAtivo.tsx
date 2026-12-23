/**
 * Tempo de troca na ficha do equipamento: anos do tipo (regra fixa: padrão da Receita Federal) e o mês
 * em que a troca está prevista (data de compra + tempo de troca). A T.I. pode trocar o
 * tipo do equipamento (ex.: um servidor cadastrado como hardware).
 */
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import type { Asset, GrupoDepreciacao } from '../../types/index.ts';
import { ROTULO_GRUPO_DEPRECIACAO, anosDeVida, depreciacao, grupoDoAtivo, valorAtualDepreciado } from '../../utils/patrimonio.ts';
import { formatCurrency } from '../../utils/formatters.ts';
import { trocaPrevistaEm } from '../../utils/custosTi.ts';
import { Dado } from '../ui/Janela.tsx';

const mesAno = (mes?: string) => (mes ? `${mes.slice(5, 7)}/${mes.slice(0, 4)}` : '');

export const DepreciacaoAtivo: React.FC<{ asset: Asset; podeEditar: boolean }> = ({ asset, podeEditar }) => {
  const { settings, editarAtivo } = useApp();
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const automatico = grupoDoAtivo({ ...asset, grupoDepreciacao: undefined });
  const anos = anosDeVida(grupoDoAtivo(asset), settings.vidaUtil);
  const troca = trocaPrevistaEm(asset, settings.vidaUtil);
  const dep = depreciacao(asset, settings.vidaUtil);
  const valorAtual = valorAtualDepreciado(dep);

  const trocarGrupo = async (valor: string) => {
    setSalvando(true);
    const r = await editarAtivo(asset.id, { grupoDepreciacao: valor as GrupoDepreciacao | '' });
    setSalvando(false);
    setErro(r || '');
  };

  // 17/12: mora dentro da seção Compra do Resumo (sem caixa dentro de caixa)
  return (
    <div className="space-y-3 border-t border-slate-100 pt-3">
      <h4 className="secao-titulo">Tempo de troca</h4>
      <dl className="grid grid-cols-2 gap-3">
        <Dado rotulo="Tempo de troca do tipo">{anos ? `${anos} ${anos === 1 ? 'ano' : 'anos'}` : 'Este tipo não tem troca prevista'}</Dado>
        <Dado rotulo="Troca prevista em">
          {/* 22/12: equipamento baixado não tem "Editar": o texto não manda para um botão que não existe */}
          {troca
            ? mesAno(troca)
            : asset.status === 'descartado'
              ? 'Sem troca (equipamento baixado)'
              : anos
                ? podeEditar
                  ? 'Informe a data de compra (botão Editar, no topo da ficha) para calcular a troca'
                  : 'Sem data de compra: a troca não é calculada'
                : 'Sem troca prevista'}
        </Dado>
        <Dado rotulo="Valor atual (depreciado)">{valorAtual === null ? '—' : formatCurrency(valorAtual)}</Dado>
        <Dado rotulo="Depreciação acumulada">{dep.semDados ? '—' : formatCurrency(dep.acumulada)}</Dado>
      </dl>
      {dep.semDados && <p className="ajuda">Sem valor ou sem data de compra: a depreciação não é calculável e o valor atual fica “—” (não repete o custo de compra).</p>}
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor={`grupo-${asset.id}`} className="texto-aux">
            Tipo para o tempo de troca
          </label>
          <select
            id={`grupo-${asset.id}`}
            disabled={!podeEditar || salvando}
            value={asset.grupoDepreciacao || ''}
            onChange={(e) => void trocarGrupo(e.target.value)}
            className="campo campo-sm"
          >
            <option value="">
              Automático: {ROTULO_GRUPO_DEPRECIACAO[automatico]} ({anosDeVida(automatico, settings.vidaUtil) || 0} anos)
            </option>
            {(Object.keys(ROTULO_GRUPO_DEPRECIACAO) as GrupoDepreciacao[]).map((g) => (
              <option key={g} value={g}>
                {ROTULO_GRUPO_DEPRECIACAO[g]}
                {g !== 'nao_deprecia' ? ` (${anosDeVida(g, settings.vidaUtil)} anos)` : ''}
              </option>
            ))}
          </select>
        </div>
        <p className="ajuda">Anos por tipo pelo padrão da Receita Federal: computadores, celulares, servidores e periféricos 5 anos; móveis 10 anos.</p>
      </div>
      {erro && (
        <p role="alert" className="erro">
          {erro}
        </p>
      )}
    </div>
  );
};
