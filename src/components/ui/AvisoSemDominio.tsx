import React from 'react';
import { useApp } from '../../context/AppContext.tsx';

/** Sem domínio configurado, o acesso pode ser criado com qualquer e-mail: avisa quem vai criar */
export const AvisoSemDominio: React.FC = () => {
  const { settings } = useApp();
  if (settings.dominiosEmail?.length) return null;
  return (
    <p className="texto-aux">
      Sem domínio de e-mail configurado, o acesso aceita qualquer e-mail. Configure em Empresa e configurações › Dados e logo.
    </p>
  );
};
