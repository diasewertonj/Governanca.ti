/**
 * Seção 30 · Contatos do site (formulário "Quero conhecer" da landing). 13.4: ficam no painel da
 * Plataforma (só o dono); marca como atendido, apaga ou converte em conta. Sem o Supabase (demonstração), avisa que não há contatos.
 */
import React, { useEffect, useState } from 'react';
import { Building2, Check, Mail, Trash2 } from 'lucide-react';
import { supabase } from '../../services/supabase.ts';
import { lerTudo } from '../../services/lerTudo.ts';
import { confirmar } from '../ui/dialogo.tsx';
import { Vazio } from '../ui/Tela.tsx';

export interface ContatoSite {
  id: string;
  nome: string;
  empresa: string | null;
  email: string;
  telefone: string | null;
  mensagem: string | null;
  atendido: boolean;
  criado_em: string;
  conta_id?: string | null;
}

export const ContatosSite: React.FC<{ onConverter?: (c: ContatoSite) => void; versao?: number; onMudou?: () => void }> = ({ onConverter, versao = 0, onMudou }) => {
  const [lista, setLista] = useState<ContatoSite[] | null>(null);
  const [erro, setErro] = useState('');
  // falha de uma ação não esconde a lista; ocupado = id do contato em gravação
  const [erroAcao, setErroAcao] = useState('');
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [verAtendidos, setVerAtendidos] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    const sb = supabase;
    let vivo = true;
    void lerTudo(() => sb.from('contatos_site').select('*').order('criado_em', { ascending: false }).order('id'))
      .then(({ data, error }) => {
        if (!vivo) return;
        if (error) setErro(/contatos_site|PGRST205|42P01/i.test(`${error.code} ${error.message}`) ? 'Rode o SQL dos contatos do site para ver a lista.' : error.message);
        else setLista((data as unknown as ContatoSite[]) || []);
      });
    return () => {
      vivo = false;
    };
  }, [versao]);

  if (!supabase) return <Vazio>Os contatos do site aparecem aqui com o sistema conectado ao banco.</Vazio>;
  if (erro) return <p className="erro">{erro}</p>;
  if (!lista) return <p className="texto-aux">Carregando…</p>;

  const atender = async (c: ContatoSite) => {
    if (ocupado) return;
    setOcupado(c.id);
    setErroAcao('');
    const atendido = !c.atendido;
    const { error } = await supabase!.from('contatos_site').update({ atendido }).eq('id', c.id);
    setOcupado(null);
    if (error) return setErroAcao(error.message);
    setLista((l) => (l || []).map((x) => (x.id === c.id ? { ...x, atendido } : x)));
    onMudou?.();
  };
  const apagar = async (c: ContatoSite) => {
    if (!(await confirmar({ titulo: `Apagar o contato de ${c.nome}?`, mensagem: 'Não dá para desfazer.', confirmar: 'Apagar', cancelar: 'Voltar', perigo: true }))) return;
    setOcupado(c.id);
    setErroAcao('');
    const { error } = await supabase!.from('contatos_site').delete().eq('id', c.id);
    setOcupado(null);
    if (error) return setErroAcao(error.message);
    setLista((l) => (l || []).filter((x) => x.id !== c.id));
    onMudou?.();
  };

  const visiveis = lista.filter((c) => verAtendidos || !c.atendido);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="texto-aux">Pedidos do formulário "Quero conhecer" da página inicial. {lista.filter((c) => !c.atendido).length} sem atendimento.</p>
        <label className="inline-flex items-center gap-2 text-slate-700">
          <input type="checkbox" checked={verAtendidos} onChange={(e) => setVerAtendidos(e.target.checked)} /> Mostrar também os já atendidos
        </label>
      </div>
      {erroAcao && <p role="alert" className="erro">{erroAcao}</p>}
      {visiveis.length === 0 ? (
        <Vazio>Nenhum contato {verAtendidos ? '' : 'sem atendimento '}por enquanto.</Vazio>
      ) : (
        <div className="cartao-tabela">
          <table className="tabela tabela-cartoes">
            <thead>
              <tr>
                <th>Quando</th>
                <th>Quem</th>
                <th>Mensagem</th>
                <th className="col-acoes">Ações</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((c) => (
                <tr key={c.id} className={c.atendido ? 'opacity-60' : undefined}>
                  <td data-label="Quando" className="num">{new Date(c.criado_em).toLocaleString('pt-BR')}</td>
                  <td data-label="Quem">
                    <span className="font-semibold text-slate-900">{c.nome}</span>
                    {c.empresa && <span className="block text-slate-500">{c.empresa}</span>}
                    <a href={`mailto:${c.email}`} className="link inline-flex items-center gap-1">
                      <Mail className="ico-sm" aria-hidden="true" /> {c.email}
                    </a>
                    {c.telefone && <span className="block text-slate-500">{c.telefone}</span>}
                  </td>
                  <td data-label="Mensagem" className="whitespace-pre-line">{c.mensagem || '—'}</td>
                  <td data-label="Ações" className="col-acoes">
                    <span className="acoes-linha">
                      {onConverter && !c.conta_id && (
                        <button type="button" onClick={() => onConverter(c)} className="btn btn-sm btn-primario">
                          <Building2 /> Converter em conta
                        </button>
                      )}
                      {c.conta_id && <span className="selo selo-ok">Virou conta</span>}
                      <button type="button" onClick={() => atender(c)} disabled={ocupado === c.id} className="btn btn-sm btn-secundario">
                        <Check /> {c.atendido ? 'Reabrir' : 'Atendido'}
                      </button>
                      <button type="button" onClick={() => apagar(c)} disabled={ocupado === c.id} aria-label={`Apagar o contato de ${c.nome}`} title="Apagar" className="btn-icone btn-icone-perigo">
                        <Trash2 />
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
