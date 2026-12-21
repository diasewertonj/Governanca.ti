/**
 * Meu perfil (topo da tela "Meu perfil", junto dos equipamentos): dados do cadastro
 * só para leitura (quem muda é o RH/T.I.), telefone/ramal e foto editáveis pela
 * própria pessoa, troca de senha e os direitos da LGPD.
 */
import React, { useEffect, useRef, useState } from 'react';
import { supabase } from '../../services/supabase.ts';
import { Camera, KeyRound, Shield, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { MeusDadosModal } from '../lgpd/MeusDadosModal.tsx';
import { TrocarSenhaModal } from '../auth/TrocarSenhaModal.tsx';
import { RESPONSAVEL_CONTA, ROTULO_PAPEL } from '../../utils/papeis.ts';
import { formatDate } from '../../utils/formatters.ts';

/** Reduz a foto para 160px (JPEG) no navegador: fica pequena o bastante para o cadastro */
function reduzirFoto(arquivo: File): Promise<string> {
  return new Promise((ok, falha) => {
    const img = new Image();
    const url = URL.createObjectURL(arquivo);
    img.onload = () => {
      const lado = 160;
      const c = document.createElement('canvas');
      c.width = lado;
      c.height = lado;
      const ctx = c.getContext('2d');
      if (!ctx) return falha(new Error('sem canvas'));
      // Recorte quadrado no centro
      const m = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, lado, lado);
      URL.revokeObjectURL(url);
      ok(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      falha(new Error('imagem inválida'));
    };
    img.src = url;
  });
}

export const MeuPerfil: React.FC = () => {
  const { currentUser, currentRole, employees, departments, souAdminDaConta, isSupabaseConnected, salvarMeuContato } = useApp();
  const [telefone, setTelefone] = useState(currentUser?.telefone || '');
  const [foto, setFoto] = useState(currentUser?.avatarUrl || '');
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ tom: 'ok' | 'erro'; texto: string } | null>(null);
  const [showMeusDados, setShowMeusDados] = useState(false);
  const [trocarSenha, setTrocarSenha] = useState(false);
  const arquivo = useRef<HTMLInputElement>(null);
  const [gestorDoBanco, setGestorDoBanco] = useState<string | undefined>();
  const gestorId = currentUser?.gestorId;
  const gestorVisivel = Boolean(gestorId && employees.some((e) => e.id === gestorId));
  useEffect(() => {
    if (!gestorId || gestorVisivel || !isSupabaseConnected || !supabase) return;
    let vivo = true;
    void supabase.rpc('meu_gestor_nome').then(({ data }) => {
      if (vivo) setGestorDoBanco(data || undefined);
    });
    return () => {
      vivo = false;
    };
  }, [gestorId, gestorVisivel, isSupabaseConnected]);

  if (!currentUser) return null;

  const setor = departments.find((d) => d.id === currentUser.setorId)?.nome;
  // O colaborador não lê o cadastro do gestor (RLS): o nome vem de meu_gestor_nome()
  const gestor = employees.find((e) => e.id === currentUser.gestorId)?.nome || gestorDoBanco;
  const papel = ROTULO_PAPEL[(currentRole || 'colaborador') as keyof typeof ROTULO_PAPEL] || ROTULO_PAPEL.colaborador;
  const mudou = telefone.trim() !== (currentUser.telefone || '') || foto !== (currentUser.avatarUrl || '');

  const escolherFoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) {
      setAviso({ tom: 'erro', texto: 'Use uma imagem PNG, JPG ou WEBP.' });
      return;
    }
    try {
      setFoto(await reduzirFoto(f));
      setAviso(null);
    } catch {
      setAviso({ tom: 'erro', texto: 'Não foi possível ler esta imagem.' });
    }
  };

  const salvar = async () => {
    setSalvando(true);
    const erro = await salvarMeuContato(telefone, foto);
    setSalvando(false);
    setAviso(erro ? { tom: 'erro', texto: erro } : { tom: 'ok', texto: 'Perfil atualizado.' });
  };

  const dados: [string, string | undefined][] = [
    ['E-mail', currentUser.email],
    ['Matrícula', currentUser.matricula],
    ['Cargo', currentUser.cargo],
    ['Setor', setor],
    ['Gestor', gestor],
    ['Admissão', currentUser.dataAdmissao ? formatDate(currentUser.dataAdmissao) : undefined],
  ];

  return (
    <section aria-labelledby="meu-perfil-titulo" className="cartao p-4">
      <div className="flex flex-col gap-4 lg:flex-row">
        {/* Foto e nome */}
        <div className="flex items-start gap-3 lg:w-64 lg:shrink-0">
          <div className="relative shrink-0">
            {foto ? (
              <img src={foto} alt="" className="h-16 w-16 rounded-full object-cover" referrerPolicy="no-referrer" />
            ) : (
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-blue-100 text-xl font-semibold text-blue-800" aria-hidden="true">
                {currentUser.nome.charAt(0)}
              </span>
            )}
            <button
              type="button"
              onClick={() => arquivo.current?.click()}
              className="btn-icone absolute -right-1 -bottom-1 rounded-full border border-slate-200 bg-white p-1"
              title="Trocar foto"
              aria-label="Trocar foto"
            >
              <Camera className="ico-sm" />
            </button>
            <input ref={arquivo} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={escolherFoto} />
          </div>
          <div className="min-w-0">
            <h3 id="meu-perfil-titulo" className="truncate font-semibold text-slate-900">
              {currentUser.nome}
            </h3>
            <span className="mt-1 flex flex-wrap gap-1">
              <span className="selo selo-info">{papel}</span>
              {souAdminDaConta && <span className="selo selo-ok">{RESPONSAVEL_CONTA}</span>}
            </span>
            {foto && (
              <button type="button" onClick={() => setFoto('')} className="mt-2 flex items-center gap-1 text-sm text-slate-500 hover:text-red-700">
                <Trash2 className="ico-sm" aria-hidden="true" /> Tirar foto
              </button>
            )}
          </div>
        </div>

        {/* Cadastro (só leitura) */}
        <dl className="grid flex-1 grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2 xl:grid-cols-3">
          {dados.map(([rotulo, valor]) => (
            <div key={rotulo} className="min-w-0">
              <dt className="texto-aux">{rotulo}</dt>
              <dd className="truncate text-slate-900">{valor || '—'}</dd>
            </div>
          ))}
          <div className="min-w-0">
            <label htmlFor="meu-telefone" className="texto-aux block">
              Telefone ou ramal
            </label>
            <input
              id="meu-telefone"
              type="tel"
              value={telefone}
              maxLength={40}
              onChange={(e) => setTelefone(e.target.value)}
              placeholder="Ex.: (11) 99999-0000 ou ramal 210"
              className="campo mt-0.5 w-full"
            />
          </div>
        </dl>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
        {mudou && (
          <button type="button" onClick={() => void salvar()} disabled={salvando} className="btn btn-sm btn-primario">
            {salvando ? 'Salvando…' : 'Salvar alterações'}
          </button>
        )}
        {isSupabaseConnected && (
          <button type="button" onClick={() => setTrocarSenha(true)} className="btn btn-sm btn-secundario">
            <KeyRound aria-hidden="true" /> Trocar minha senha
          </button>
        )}
        <button type="button" onClick={() => setShowMeusDados(true)} className="btn btn-sm btn-secundario">
          <Shield aria-hidden="true" /> Meus dados (LGPD)
        </button>
        {aviso && (
          <p role="status" className={aviso.tom === 'erro' ? 'erro' : 'text-sm text-emerald-700'}>
            {aviso.texto}
          </p>
        )}
        <p className="texto-aux w-full sm:ml-auto sm:w-auto">Nome, cargo e setor quem muda é o RH. Para corrigir, use Meus dados (LGPD).</p>
      </div>

      {showMeusDados && <MeusDadosModal onClose={() => setShowMeusDados(false)} />}
      {trocarSenha && <TrocarSenhaModal onClose={() => setTrocarSenha(false)} />}
    </section>
  );
};
