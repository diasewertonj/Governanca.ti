/**
 * Achado 21: campo de preço da cotação/compra com o formato explícito — em reais, vírgula nos
 * centavos ("Ex.: 4.500,00"; 4500 vira 4.500,00) — e um aviso para conferir valor muito alto
 * (quem digita 500000 pensando em centavos vê "Confira: R$ 500.000,00").
 */
import React, { useId } from 'react';
import { CampoMoeda } from '../ui/Campos.tsx';
import { conferirPreco } from '../../utils/compras.ts';

export const CampoPreco: React.FC<{ id: string; valor?: number; onMudar: (v: number | undefined) => void; className?: string }> = ({
  id,
  valor,
  onMudar,
  className = 'campo campo-sm',
}) => {
  const idAviso = useId();
  const aviso = conferirPreco(valor);
  return (
    <>
      <CampoMoeda
        id={id}
        className={className}
        valor={valor}
        onMudar={onMudar}
        placeholder="Ex.: 4.500,00"
        title="Em reais, com vírgula nos centavos (ex.: 4.500,00)"
        aria-describedby={aviso ? idAviso : undefined}
      />
      {aviso && (
        <p id={idAviso} role="status" className="mt-1 text-sm text-amber-800">
          {aviso}
        </p>
      )}
    </>
  );
};
