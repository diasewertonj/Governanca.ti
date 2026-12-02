import React from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { podeAbrirFicha } from '../../utils/vinculos.ts';

/**
 * Nome de uma pessoa que abre a ficha 360 dela (solicitante, técnico, quem
 * resolveu, autor da mensagem). Segue a regra de podeAbrirFicha: quem não pode
 * abrir vê só o nome em negrito.
 */
export const NomePessoa: React.FC<{ id?: string; nome: string; className?: string; title?: string }> = ({
  id,
  nome,
  className = '',
  title,
}) => {
  const { currentRole, currentUser, abrirFicha } = useApp();
  const pode = !!id && podeAbrirFicha(currentRole, 'colaborador', { meuId: currentUser?.id, colaboradorId: id });
  if (!pode) {
    return (
      <span className={`font-semibold text-slate-900 ${className}`} title={title}>
        {nome}
      </span>
    );
  }
  return (
    <button type="button" onClick={() => abrirFicha({ tipo: 'colaborador', id: id as string })} className={`link text-left ${className}`} title={title}>
      {nome}
    </button>
  );
};
