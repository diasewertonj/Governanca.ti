/** Campo de senha com o botão "mostrar senha" (olho) dentro do campo */
import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'>;

export const CampoSenha: React.FC<Props> = ({ className = 'campo', ...resto }) => {
  const [ver, setVer] = useState(false);
  return (
    <div className="relative">
      <input {...resto} type={ver ? 'text' : 'password'} className={`${className} pr-10`} />
      <button
        type="button"
        onClick={() => setVer((v) => !v)}
        aria-label={ver ? 'Esconder senha' : 'Mostrar senha'}
        aria-pressed={ver}
        title={ver ? 'Esconder senha' : 'Mostrar senha'}
        className="btn-icone absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:text-slate-800"
      >
        {ver ? <EyeOff className="ico-sm" aria-hidden="true" /> : <Eye className="ico-sm" aria-hidden="true" />}
      </button>
    </div>
  );
};
