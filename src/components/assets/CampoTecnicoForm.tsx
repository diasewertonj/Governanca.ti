/** 07/12 · Um campo técnico do tipo do equipamento (portas do switch, lumens do projetor...) */
import React from 'react';
import { IconeDado } from '../ui/iconesDado.ts';
import { CampoSugestoes } from '../ui/Campos.tsx';
import type { CampoTecnico } from '../../utils/categoriasAtivo.ts';

export const CampoTecnicoForm: React.FC<{ campo: CampoTecnico; valor: string; onMudar: (v: string) => void }> = ({ campo, valor, onMudar }) => {
  const id = `ativo-tec-${campo.chave}`;
  const rotulo = `${campo.rotulo}${campo.unidade ? ` (${campo.unidade})` : ''}`;
  const opcoes = campo.tipo === 'simnao' ? ['Sim', 'Não'] : campo.opcoes || [];
  return (
    <div>
      <label htmlFor={id} className="rotulo">
        <IconeDado rotulo={rotulo} className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />{rotulo}
      </label>
      {opcoes.length > 0 ? (
        <select id={id} value={valor} onChange={(e) => onMudar(e.target.value)} className="campo">
          <option value="">Não informado</option>
          {/* Valor antigo fora da lista continua aparecendo */}
          {(valor && !opcoes.includes(valor) ? [...opcoes, valor] : opcoes).map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : campo.tipo === 'data' ? (
        <input id={id} type="date" value={valor} onChange={(e) => onMudar(e.target.value)} className="campo" />
      ) : (
        <CampoSugestoes
          id={id}
          value={valor}
          onChange={(v) => onMudar(campo.tipo === 'numero' ? v.replace(/[^\d.,]/g, '') : v)}
          sugestoes={campo.sugestoes || []}
          inputMode={campo.tipo === 'numero' ? 'numeric' : undefined}
          placeholder={campo.placeholder || (campo.sugestoes?.length ? `Ex.: ${campo.sugestoes[0]}` : undefined)}
          className={`campo${campo.mono ? ' font-mono' : ''}`}
        />
      )}
    </div>
  );
};
