import React from 'react';
import { useApp } from '../../context/AppContext.tsx';
import type { SoftwareLicense } from '../../types/index.ts';
import { diasAte, formatDate } from '../../utils/formatters.ts';
import { dataLimiteCancelamento, fonteCustoLicenca } from '../../utils/financeiro.ts';


/**
 * Seção 6 · "Criar lembrete" da renovação do software (cobrança própria): no prazo
 * para cancelar, se houver aviso prévio; senão 30 dias antes. Pelo contrato, o
 * lembrete é o do contrato. Só a T.I.
 */
export const LembreteLicenca: React.FC<{ licenca: SoftwareLicense }> = ({ licenca }) => {
  const { lembretes, contratos, employees } = useApp();
  const fonte = fonteCustoLicenca(licenca, contratos);
  if (fonte.forma !== 'propria' || !fonte.renovacao) return null;
  const fim = fonte.renovacao;
  const limite = dataLimiteCancelamento(fim, licenca.pagamento?.avisoCancelamentoDias);

  return (
    <div className="cartao flex flex-wrap items-center justify-between gap-2 p-4">
      <span className="text-slate-700">
        {diasAte(fim) < 0 ? 'Renovou/venceu em ' : 'Renova em '}
        <span className="font-semibold text-slate-900">{formatDate(fim)}</span>
        {limite && ` · cancelar até ${formatDate(limite)}`}
      </span>
      <span className="texto-aux">
        {lembretes.some((l) => l.status === 'aberto' && l.licencaId === licenca.id)
          ? `Lembrete automático ativo para ${employees.find((e) => e.id === licenca.responsavelId)?.nome || 'a T.I.'} (acompanha a renovação).`
          : 'O lembrete é criado automaticamente ao salvar a licença.'}
      </span>
    </div>
  );
};
