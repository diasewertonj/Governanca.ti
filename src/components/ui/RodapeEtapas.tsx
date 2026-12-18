/**
 * Rodapé de cadastro em etapas: no cadastro novo, "Continuar" até a última etapa e só ali o
 * botão de gravar ("Cadastrar"); "Voltar" para a anterior. Na edição, gravar fica disponível
 * em qualquer etapa. As abas continuam clicáveis; a validação final leva à etapa com problema.
 */
import React from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';

interface Props<T extends string> {
  etapas: T[];
  atual: T;
  onMudar: (e: T) => void;
  /** Edição: gravar em qualquer etapa */
  editando: boolean;
  salvando: boolean;
  /** Id do <form> que o botão final envia */
  formId: string;
  rotuloFinal: string;
  onCancelar: () => void;
  /** Botões extras à esquerda (ex.: Excluir) */
  extra?: React.ReactNode;
  /** Validação da etapa atual antes de Continuar; false = fica na etapa */
  onContinuar?: (atual: T) => boolean;
}

export function RodapeEtapas<T extends string>({ etapas, atual, onMudar, editando, salvando, formId, rotuloFinal, onCancelar, extra, onContinuar }: Props<T>) {
  const i = etapas.indexOf(atual);
  const ultima = i === etapas.length - 1;
  return (
    <>
      {extra}
      <button type="button" onClick={onCancelar} className="btn btn-secundario">
        Cancelar
      </button>
      {/* Voltar fica junto do Continuar, à direita (antes ficava solto no meio) */}
      <span className="ml-auto flex flex-wrap items-center justify-end gap-2">
        {i > 0 && !editando && (
          <button type="button" onClick={() => onMudar(etapas[i - 1])} className="btn btn-secundario">
            <ArrowLeft aria-hidden="true" /> Voltar
          </button>
        )}
        {/* key distinta: sem remontar, o clique em Continuar troca o type do MESMO
            botão para submit e o navegador envia o formulário na última etapa,
            salvando sem a pessoa ver a etapa final (achado 17/12) */}
        {editando || ultima ? (
          <button key="gravar" type="submit" form={formId} disabled={salvando} className="btn btn-primario">
            {salvando ? 'Salvando…' : rotuloFinal}
          </button>
        ) : (
          <button key="continuar" type="button" onClick={() => { if (!onContinuar || onContinuar(atual)) onMudar(etapas[i + 1]); }} className="btn btn-primario">
            Continuar <ArrowRight aria-hidden="true" />
          </button>
        )}
      </span>
    </>
  );
}
