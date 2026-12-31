/**
 * Escolher uma pessoa digitando parte do nome, do cargo ou da matrícula (31/12),
 * no lugar da lista comum, que obrigava a rolar todos os nomes. Mesmo visual e
 * teclado do CampoSugestoes, mas só aceita alguém da lista: devolve o id.
 */
import React, { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { filtrarPessoas, type PessoaDaLista } from '../../utils/buscaPessoa.ts';

export const CampoPessoa: React.FC<{
  id?: string;
  value: string;
  onChange: (id: string) => void;
  pessoas: PessoaDaLista[];
  /** Texto da opção "ninguém"; sem ele, é preciso escolher alguém */
  vazio?: string;
  /** Texto de apoio ao lado do nome (padrão: o cargo) */
  apoio?: (p: PessoaDaLista) => string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  'aria-label'?: string;
}> = ({ id, value, onChange, pessoas, vazio, apoio = (p) => p.cargo || '', placeholder = 'Digite o nome…', required, disabled, className = 'campo', 'aria-label': ariaLabel }) => {
  const idLista = useId();
  // null = mostrando a escolha; texto = a pessoa está buscando
  const [texto, setTexto] = useState<string | null>(null);
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(-1);
  const escolhida = pessoas.find((p) => p.id === value);
  const { lista, total } = filtrarPessoas(pessoas, texto || '', apoio);
  const opcoes = [
    ...(vazio !== undefined && !texto?.trim() ? [{ id: '', nome: vazio, apoio: '' }] : []),
    ...lista.map((p) => ({ id: p.id, nome: p.nome, apoio: apoio(p) })),
  ];
  const fechar = () => {
    setAberto(false);
    setTexto(null);
    setAtivo(-1);
  };
  const escolher = (novoId: string) => {
    onChange(novoId);
    fechar();
  };
  const mover = (n: number) => {
    setAberto(true);
    setAtivo(n);
    document.getElementById(`${idLista}-${n}`)?.scrollIntoView({ block: 'nearest' });
  };
  return (
    <div className="relative">
      <input
        id={id}
        type="text"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={aberto}
        aria-controls={idLista}
        aria-autocomplete="list"
        aria-activedescendant={aberto && ativo >= 0 ? `${idLista}-${ativo}` : undefined}
        autoComplete="off"
        required={required}
        disabled={disabled}
        value={texto ?? escolhida?.nome ?? ''}
        placeholder={vazio ?? placeholder}
        onChange={(e) => {
          setTexto(e.target.value);
          setAberto(true);
          setAtivo(-1);
        }}
        onFocus={(e) => {
          setAberto(true);
          // Nome selecionado: digitar já troca a busca, sem precisar apagar
          e.target.select();
        }}
        onClick={() => setAberto(true)}
        onBlur={fechar}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && opcoes.length) {
            e.preventDefault();
            mover(Math.min(opcoes.length - 1, ativo + 1));
          } else if (e.key === 'ArrowUp' && opcoes.length) {
            e.preventDefault();
            mover(Math.max(0, ativo - 1));
          } else if (e.key === 'Enter' && aberto && (ativo >= 0 || texto !== null)) {
            // Buscando: Enter escolhe (o destacado ou o único), nunca envia o formulário
            e.preventDefault();
            if (ativo >= 0 && opcoes[ativo]) escolher(opcoes[ativo].id);
            else if (opcoes.length === 1) escolher(opcoes[0].id);
          } else if (e.key === 'Escape' && aberto) {
            e.stopPropagation();
            fechar();
          }
        }}
        className={`${className} pr-8`}
      />
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      {aberto && (
        <ul
          id={idLista}
          role="listbox"
          aria-label="Pessoas"
          // Fora da ordem do Tab (mesmo motivo do CampoSugestoes)
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()}
          className="absolute left-0 right-0 top-full z-50 mt-1 max-h-60 overflow-auto rounded-lg border border-slate-200 bg-white py-1 text-left shadow-lg"
        >
          {opcoes.map((o, n) => (
            <li
              key={o.id || 'vazio'}
              id={`${idLista}-${n}`}
              role="option"
              aria-selected={o.id === value}
              onClick={() => escolher(o.id)}
              className={`cursor-pointer px-3 py-1.5 text-sm hover:bg-slate-100 ${n === ativo ? 'bg-slate-100' : ''} ${o.id === value ? 'font-semibold' : ''} ${o.id ? 'text-slate-900' : 'text-slate-600'}`}
            >
              {o.nome}
              {o.apoio && <span className="block text-xs font-normal text-slate-500">{o.apoio}</span>}
            </li>
          ))}
          {opcoes.length === 0 && (
            <li role="presentation" className="px-3 py-1.5 text-sm text-slate-500">Ninguém encontrado com esse nome.</li>
          )}
          {total > lista.length && (
            <li role="presentation" className="px-3 py-1.5 text-xs text-slate-500">Mostrando {lista.length} de {total}. Digite para achar.</li>
          )}
        </ul>
      )}
    </div>
  );
};
