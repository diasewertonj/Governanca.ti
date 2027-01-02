/**
 * Seção 9.3 · Campos que ajudam sem travar (padrão 8.6: classes `campo`, `ajuda`).
 *  - CampoMascara: CNPJ, CEP, telefone, chave NF-e, IMEI, MAC, ICCID — formata ao
 *    digitar e, ao sair do campo, só AVISA se o dado não bater (salva assim mesmo).
 *  - CampoCnpj / CampoCep: o mesmo, com busca (BrasilAPI / ViaCEP) para preencher.
 *  - CampoMoeda: R$ com milhar e centavos ("6.850,00"); devolve número.
 *  - CampoSugestoes: texto livre com lista de sugestões (fabricantes, tipos...).
 */
import React, { useId, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { MASCARAS, aplicarMascara, avisoMascara, digitandoMoeda, textoDaMoeda, valorDaMoeda, type TipoMascara } from '../../utils/mascaras.ts';
import { buscarCep, buscarCnpj, type DadosCep, type DadosCnpj } from '../../services/consultas.ts';

type PropsInput = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>;

export const CampoMascara: React.FC<
  PropsInput & {
    tipo: TipoMascara;
    value: string;
    onChange: (v: string) => void;
    /** Botão ao lado (ex.: Buscar) */
    depois?: React.ReactNode;
    /** Mensagem extra abaixo (ex.: resultado da busca) */
    nota?: React.ReactNode;
  }
> = ({ tipo, value, onChange, depois, nota, className = 'campo', onBlur, ...resto }) => {
  const def = MASCARAS[tipo];
  const [tocado, setTocado] = useState(false);
  const aviso = tocado ? avisoMascara(tipo, value) : null;
  const idAviso = useId();
  const input = (
    <input
      {...resto}
      type={tipo === 'telefone' ? 'tel' : 'text'}
      inputMode={def.inputMode}
      autoComplete="off"
      spellCheck={false}
      placeholder={resto.placeholder ?? def.placeholder}
      value={value}
      onChange={(e) => onChange(aplicarMascara(tipo, e.target.value))}
      onBlur={(e) => {
        setTocado(true);
        onBlur?.(e);
      }}
      aria-describedby={aviso ? idAviso : undefined}
      className={`${className} font-mono`}
    />
  );
  return (
    <>
      {depois ? (
        <div className="flex gap-2">
          {input}
          {depois}
        </div>
      ) : (
        input
      )}
      {aviso && (
        <p id={idAviso} className="ajuda text-amber-800">
          {aviso}
        </p>
      )}
      {nota}
    </>
  );
};

/** CNPJ com "Buscar": preenche razão social, telefone, e-mail e endereço (só o que estiver vazio, a critério de quem chama) */
export const CampoCnpj: React.FC<PropsInput & { value: string; onChange: (v: string) => void; onAchado: (d: DadosCnpj) => void }> = ({
  value,
  onChange,
  onAchado,
  ...resto
}) => {
  const [estado, setEstado] = useState<{ buscando?: boolean; msg?: string; ok?: boolean }>({});
  const buscar = async () => {
    setEstado({ buscando: true });
    try {
      const d = await buscarCnpj(value);
      if (!d) return setEstado({ msg: 'CNPJ não encontrado na Receita. Confira o número ou preencha à mão.' });
      onAchado(d);
      setEstado({ ok: true, msg: `Encontrado: ${d.razaoSocial}${d.situacao && d.situacao !== 'ATIVA' ? ` (situação: ${d.situacao.toLowerCase()})` : ''}. Confira os campos preenchidos.` });
    } catch (err) {
      setEstado({ msg: (err as Error).message });
    }
  };
  return (
    <CampoMascara
      {...resto}
      tipo="cnpj"
      value={value}
      onChange={(v) => {
        onChange(v);
        if (estado.msg) setEstado({});
      }}
      depois={
        <button type="button" onClick={buscar} disabled={estado.buscando || value.replace(/[^0-9A-Za-z]/g, '').length !== 14} className="btn btn-secundario shrink-0" title="Buscar dados do CNPJ na Receita (BrasilAPI)">
          <Search /> {estado.buscando ? 'Buscando…' : 'Buscar'}
        </button>
      }
      nota={estado.msg ? <p className={`ajuda ${estado.ok ? 'text-emerald-800' : 'text-amber-800'}`}>{estado.msg}</p> : undefined}
    />
  );
};

/** CEP que busca o endereço sozinho ao completar 8 dígitos (e no botão) */
export const CampoCep: React.FC<PropsInput & { value: string; onChange: (v: string) => void; onAchado: (d: DadosCep) => void }> = ({
  value,
  onChange,
  onAchado,
  ...resto
}) => {
  const [estado, setEstado] = useState<{ buscando?: boolean; msg?: string; ok?: boolean }>({});
  const buscar = async (cep: string) => {
    setEstado({ buscando: true });
    try {
      const d = await buscarCep(cep);
      if (!d) return setEstado({ msg: 'CEP não encontrado. Confira ou preencha o endereço à mão.' });
      onAchado(d);
      setEstado({ ok: true, msg: `Endereço encontrado: ${[d.endereco, d.cidade, d.uf].filter(Boolean).join(', ')}.` });
    } catch (err) {
      setEstado({ msg: (err as Error).message });
    }
  };
  return (
    <CampoMascara
      {...resto}
      tipo="cep"
      value={value}
      onChange={(v) => {
        const completou = v.replace(/\D/g, '').length === 8 && value.replace(/\D/g, '').length !== 8;
        onChange(v);
        if (completou) void buscar(v);
        else if (estado.msg) setEstado({});
      }}
      depois={
        <button type="button" onClick={() => buscar(value)} disabled={estado.buscando || value.replace(/\D/g, '').length !== 8} className="btn btn-secundario shrink-0" title="Buscar endereço pelo CEP (ViaCEP)">
          <Search /> {estado.buscando ? 'Buscando…' : 'Buscar'}
        </button>
      }
      nota={estado.msg ? <p className={`ajuda ${estado.ok ? 'text-emerald-800' : 'text-amber-800'}`}>{estado.msg}</p> : undefined}
    />
  );
};

/** R$ com milhar e centavos; vazio = undefined */
/**
 * Número inteiro com mínimo. Deixa apagar para digitar outro (antes o mínimo voltava na hora e "5" virava "15");
 * vazio ou fora do limite, ao sair do campo volta o último valor aceito.
 */
export const CampoInteiro: React.FC<Omit<PropsInput, 'value' | 'onChange' | 'type'> & { valor: number; min?: number; max?: number; onMudar: (v: number) => void }> = ({
  valor,
  min = 1,
  max,
  onMudar,
  ...props
}) => {
  const [digitando, setDigitando] = useState<string | null>(null);
  return (
    <input
      {...props}
      type="number"
      min={min}
      max={max}
      step={1}
      value={digitando ?? valor}
      onChange={(e) => {
        setDigitando(e.target.value);
        const n = Math.floor(Number(e.target.value));
        if (e.target.value !== '' && n >= min) onMudar(max ? Math.min(max, n) : n);
      }}
      onBlur={() => setDigitando(null)}
    />
  );
};

export const CampoMoeda: React.FC<
  Omit<PropsInput, 'min' | 'step'> & { valor?: number; onMudar: (v: number | undefined) => void; /** "R$" (padrão), "US$", "€" */ simbolo?: string }
> = ({ valor, onMudar, simbolo = 'R$', className = 'campo', onBlur, ...resto }) => {
  // Texto em edição; null = mostra o valor recebido formatado
  const [texto, setTexto] = useState<string | null>(null);
  const exibido = texto ?? textoDaMoeda(valor);
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 texto-aux" aria-hidden="true">
        {simbolo}
      </span>
      <input
        {...resto}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={exibido}
        placeholder={resto.placeholder ?? '0,00'}
        onChange={(e) => {
          const novo = e.target.value;
          const colado = novo.length - exibido.length > 1;
          const t = digitandoMoeda(novo, colado);
          setTexto(t);
          onMudar(valorDaMoeda(t));
        }}
        onBlur={(e) => {
          setTexto(null);
          onBlur?.(e);
        }}
        className={`${className} ${simbolo.length > 2 ? 'pl-10' : 'pl-8'} text-right font-mono`}
      />
    </div>
  );
};

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Texto livre com sugestões: fabricantes, tipos, modelos, capacidades...
 * Lista própria no tema do sistema (a lista nativa do navegador fica preta no tema escuro);
 * aceita qualquer valor digitado. Setas, Enter e Esc funcionam.
 */
export const CampoSugestoes: React.FC<PropsInput & { value: string; onChange: (v: string) => void; sugestoes: string[] }> = ({
  value,
  onChange,
  sugestoes,
  className = 'campo',
  onFocus,
  onBlur,
  onKeyDown,
  ...resto
}) => {
  const idLista = useId();
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(-1);
  const termo = semAcento(value.trim());
  // Valor igual a uma sugestão (ou vazio): mostra todas; senão, só as que contêm o texto
  const exato = sugestoes.some((s) => semAcento(s) === termo);
  const lista = [...new Set(sugestoes)].filter((s) => !termo || exato || semAcento(s).includes(termo)).slice(0, 60);
  const escolher = (s: string) => {
    onChange(s);
    setAberto(false);
    setAtivo(-1);
  };
  return (
    <div className="relative">
      <input
        {...resto}
        type="text"
        role="combobox"
        aria-expanded={aberto && lista.length > 0}
        aria-controls={idLista}
        aria-autocomplete="list"
        autoComplete="off"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setAberto(true);
          setAtivo(-1);
        }}
        onFocus={(e) => {
          setAberto(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setAberto(false);
          onBlur?.(e);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && lista.length) {
            e.preventDefault();
            setAberto(true);
            setAtivo((a) => Math.min(lista.length - 1, a + 1));
          } else if (e.key === 'ArrowUp' && lista.length) {
            e.preventDefault();
            setAtivo((a) => Math.max(0, a - 1));
          } else if (e.key === 'Enter' && aberto && ativo >= 0 && lista[ativo]) {
            e.preventDefault();
            escolher(lista[ativo]);
          } else if (e.key === 'Escape' && aberto) {
            e.stopPropagation();
            setAberto(false);
          }
          onKeyDown?.(e);
        }}
        className={sugestoes.length > 0 ? `${className} pr-8` : className}
      />
      {/* Setinha: indica que o campo tem opções (clicar nela cai no campo e abre a lista) */}
      {sugestoes.length > 0 && (
        <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      )}
      {aberto && lista.length > 0 && (
        <ul
          id={idLista}
          role="listbox"
          // Fora da ordem do Tab: o Chrome põe listas com rolagem na ordem do Tab; o Tab caía
          // aqui, o campo perdia o foco, a lista fechava e o foco ia para o <body> (saía da janela)
          tabIndex={-1}
          className="absolute left-0 right-0 top-full z-50 mt-1 max-h-60 overflow-auto rounded-lg border border-slate-200 bg-white py-1 text-left shadow-lg"
        >
          {lista.map((s, n) => (
            <li
              key={s}
              role="option"
              aria-selected={n === ativo}
              // mousedown: escolhe antes de o campo perder o foco
              onMouseDown={(e) => {
                e.preventDefault();
                escolher(s);
              }}
              onMouseEnter={() => setAtivo(n)}
              className={`cursor-pointer px-3 py-1.5 text-slate-700 ${n === ativo ? 'bg-slate-100' : ''} ${semAcento(s) === termo ? 'font-semibold' : ''}`}
            >
              {s}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
