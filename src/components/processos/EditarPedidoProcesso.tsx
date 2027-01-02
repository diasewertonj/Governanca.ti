/**
 * 22/12 (achados 12 e 42): o RH altera o pedido de admissão ou de desligamento já enviado.
 * O que a T.I. já usou no checklist (kit, acessos, redirecionar/transferir) ou no cadastro
 * da pessoa aparece travado, com o motivo; a mesma regra vale no banco
 * (editar_pedido_processo). A alteração vai para a conversa do processo.
 */
import React, { useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../../context/AppContext.tsx';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { confirmarDescarte } from '../comum/BarraAlteracoes.tsx';
import type { OffboardingData, OnboardingData, Ticket, TipoDesligamento, UserRole } from '../../types/index.ts';
import { ehColaboradorDaEmpresa } from '../../types/index.ts';
import { Janela } from '../ui/Janela.tsx';
import { CampoPessoa } from '../ui/CampoPessoa.tsx';
import { CampoData } from '../ui/CampoData.tsx';
import { ROTULO_PAPEL } from '../../utils/papeis.ts';
import { ROTULO_TIPO_DESLIGAMENTO, TIPOS_DESLIGAMENTO, camposTravados, diferencasPedido } from '../../utils/pedidoRh.ts';

const AVISO_CHECKLIST = 'A T.I. já montou o checklist com isto: peça a mudança pela conversa do processo.';
const AVISO_CADASTRO = 'O cadastro da pessoa já foi feito: corrija na ficha da pessoa.';

export const EditarPedidoProcesso: React.FC<{ ticket: Ticket; onClose: () => void }> = ({ ticket, onClose }) => {
  const { employees, departments, catalogo, processoItens, currentRole, editarPedidoProcesso } = useApp();
  const id = useId();
  const itens = processoItens.filter((i) => i.chamadoId === ticket.id);
  const travados = camposTravados(ticket, itens);
  const ehOnb = ticket.tipo === 'onboarding';
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const ob0 = ticket.onboarding;
  const off0 = ticket.offboarding;
  const [ob, setOb] = useState<OnboardingData | undefined>(ob0 ? { ...ob0, perifericos: [...ob0.perifericos], acessosSoftwares: [...ob0.acessosSoftwares] } : undefined);
  const [off, setOff] = useState<OffboardingData | undefined>(off0 ? { ...off0 } : undefined);
  const [grupos, setGrupos] = useState((ob0?.gruposEmail || []).join(', '));

  const atual = JSON.stringify([ob, off, grupos, motivo]);
  const [inicial] = useState(atual);
  const rascunho = atual !== inicial ? [`Alterações no pedido ${ticket.codigo} não salvas`] : [];
  useRegistrarPendencias(`pedido:${ticket.id}`, rascunho);
  const fechar = () => {
    if (!salvando) void confirmarDescarte(rascunho).then((ok) => ok && onClose());
  };

  // Gestor e destinatário podem estar de férias; desligado não
  const ativos = employees.filter((e) => e.status !== 'desligado' && ehColaboradorDaEmpresa(e));
  const quemSai = ticket.colaboradorId || off0?.colaboradorId;
  const pessoaSai = employees.find((e) => e.id === quemSai);
  const catalogoAtivo = catalogo.filter((c) => c.ativo).sort((a, b) => a.ordem - b.ordem);
  // Kit e acessos: itens do catálogo + o que já estava no pedido (licenças escolhidas, nomes livres)
  const opcoesKit = [...new Set([...catalogoAtivo.filter((c) => c.tipo === 'equipamento' || c.tipo === 'acessorio').map((c) => c.nome), ...(ob0?.perifericos || [])])];
  const opcoesAcesso = [...new Set([...catalogoAtivo.filter((c) => c.tipo === 'conta').map((c) => c.nome), ...(ob0?.acessosSoftwares || [])])];
  const papeis: UserRole[] = currentRole === 'ti_admin' ? ['colaborador', 'rh', 'ti_suporte', 'ti_admin'] : ['colaborador', 'rh'];

  const trava = (campo: string) => travados.has(campo);
  const aviso = (campo: string) =>
    trava(campo) ? (
      <p className="ajuda">{['tipoComputador', 'perifericos', 'acessosSoftwares', 'gruposEmail', 'redirecionarEmail', 'transferirDrive'].includes(campo) ? AVISO_CHECKLIST : AVISO_CADASTRO}</p>
    ) : null;
  const alternar = (lista: string[], nome: string) => (lista.includes(nome) ? lista.filter((x) => x !== nome) : [...lista, nome]);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    let diff: Record<string, unknown>;
    if (ehOnb && ob && ob0) {
      const gruposLista = grupos.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
      diff = diferencasPedido<OnboardingData>(ob0, {
        nomeColaborador: ob.nomeColaborador.trim(),
        emailColaborador: ob.emailColaborador.trim(),
        cargo: ob.cargo.trim(),
        setorId: ob.setorId,
        gestorId: ob.gestorId,
        dataAdmissao: ob.dataAdmissao,
        papelAcessoSugerido: ob.papelAcessoSugerido,
        tipoComputador: ob.tipoComputador.trim(),
        perifericos: ob.perifericos,
        acessosSoftwares: ob.acessosSoftwares,
        gruposEmail: gruposLista,
        observacoes: ob.observacoes?.trim(),
      }) as Record<string, unknown>;
      // Mudou o kit/acessos pelo formulário novo: vale o que está marcado
      if ('perifericos' in diff || 'acessosSoftwares' in diff) diff.selecaoDefinida = true;
      if (!ob.nomeColaborador.trim()) return setErro('Informe o nome completo.');
      if (!ob.setorId) return setErro('Escolha o setor.');
    } else if (off && off0) {
      if (off.redirecionarEmail && !off.redirecionarEmailParaId) return setErro('Escolha quem recebe os e-mails (ou desmarque).');
      if (off.transferirDrive && !off.transferirDriveParaId) return setErro('Escolha quem recebe os arquivos (ou desmarque).');
      diff = diferencasPedido<OffboardingData>(off0, {
        dataDesligamento: off.dataDesligamento,
        tipoDesligamento: off.tipoDesligamento,
        redirecionarEmail: off.redirecionarEmail,
        redirecionarEmailParaId: off.redirecionarEmail ? off.redirecionarEmailParaId : undefined,
        transferirDrive: off.transferirDrive,
        transferirDriveParaId: off.transferirDrive ? off.transferirDriveParaId : undefined,
        recolhimentoInstrucoes: off.recolhimentoInstrucoes.trim(),
        observacoes: off.observacoes?.trim(),
      }) as Record<string, unknown>;
    } else return;
    if (Object.keys(diff).length === 0) return setErro('Nada foi alterado no pedido.');
    setSalvando(true);
    const falha = await editarPedidoProcesso(ticket.id, diff, motivo);
    setSalvando(false);
    if (falha) setErro(falha);
    else onClose();
  };

  const rotulo = (texto: string, htmlFor: string) => (
    <label htmlFor={htmlFor} className="rotulo">
      {texto}
    </label>
  );

  return createPortal(
    <Janela
      tamanho="m"
      titulo={`Editar pedido de ${ehOnb ? 'admissão' : 'desligamento'} · ${ticket.codigo}`}
      onFechar={fechar}
      idTitulo={`${id}-titulo`}
      rodape={
        <>
          <span />
          <span className="flex gap-2">
            <button type="button" onClick={fechar} className="btn btn-secundario">
              Voltar
            </button>
            <button type="submit" form={`${id}-form`} disabled={salvando} className="btn btn-primario">
              {salvando ? 'Salvando…' : 'Salvar alterações do pedido'}
            </button>
          </span>
        </>
      }
    >
      <form id={`${id}-form`} onSubmit={enviar} className="space-y-4">
        <p className="ajuda">A T.I. vê a alteração na conversa do processo. O que ela já usou no checklist fica travado.</p>

        {ehOnb && ob && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              {rotulo('Nome completo', `${id}-nome`)}
              <input id={`${id}-nome`} className="campo" value={ob.nomeColaborador} disabled={trava('nomeColaborador')} onChange={(e) => setOb({ ...ob, nomeColaborador: e.target.value })} />
              {aviso('nomeColaborador')}
            </div>
            <div>
              {rotulo('E-mail corporativo', `${id}-email`)}
              <input id={`${id}-email`} type="email" className="campo" value={ob.emailColaborador} disabled={trava('emailColaborador')} onChange={(e) => setOb({ ...ob, emailColaborador: e.target.value })} />
            </div>
            <div>
              {rotulo('Cargo', `${id}-cargo`)}
              <input id={`${id}-cargo`} className="campo" value={ob.cargo} disabled={trava('cargo')} onChange={(e) => setOb({ ...ob, cargo: e.target.value })} />
            </div>
            <div>
              {rotulo('Setor', `${id}-setor`)}
              <select id={`${id}-setor`} className="campo" value={ob.setorId} disabled={trava('setorId')} onChange={(e) => setOb({ ...ob, setorId: e.target.value })}>
                <option value="">Escolha o setor…</option>
                {departments
                  .filter((d) => d.ativo || d.id === ob.setorId)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.nome}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              {rotulo('Gestor(a) direto(a)', `${id}-gestor`)}
              <CampoPessoa
                id={`${id}-gestor`}
                value={ob.gestorId || ''}
                disabled={trava('gestorId')}
                onChange={(v) => setOb({ ...ob, gestorId: v || undefined })}
                pessoas={ativos}
                apoio={(p) => [p.cargo, departments.find((d) => d.id === ativos.find((a) => a.id === p.id)?.setorId)?.nome].filter(Boolean).join(' · ')}
                vazio="Sem gestor definido"
              />
            </div>
            <div>
              {rotulo('Data de início', `${id}-inicio`)}
              {trava('dataAdmissao') ? (
                <input id={`${id}-inicio`} className="campo" value={ob.dataAdmissao.split('-').reverse().join('/')} disabled />
              ) : (
                <CampoData id={`${id}-inicio`} valor={ob.dataAdmissao} onMudar={(v) => setOb({ ...ob, dataAdmissao: v })} required />
              )}
            </div>
            <div>
              {rotulo('Acesso sugerido no Nexus', `${id}-acesso`)}
              <select
                id={`${id}-acesso`}
                className="campo"
                value={ob.papelAcessoSugerido || 'colaborador'}
                disabled={trava('papelAcessoSugerido')}
                onChange={(e) => setOb({ ...ob, papelAcessoSugerido: e.target.value as UserRole })}
              >
                {[...new Set([...papeis, ob.papelAcessoSugerido || 'colaborador'])].map((p) => (
                  <option key={p} value={p}>
                    {ROTULO_PAPEL[p]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              {rotulo('Observação sobre o equipamento', `${id}-equip`)}
              <input id={`${id}-equip`} className="campo" value={ob.tipoComputador} disabled={trava('tipoComputador')} onChange={(e) => setOb({ ...ob, tipoComputador: e.target.value })} />
            </div>
            <fieldset className="md:col-span-2" disabled={trava('perifericos')}>
              <legend className="rotulo">Kit de trabalho</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {opcoesKit.map((n) => (
                  <label key={n} className="flex items-center gap-2">
                    <input type="checkbox" checked={ob.perifericos.includes(n)} onChange={() => setOb({ ...ob, perifericos: alternar(ob.perifericos, n) })} />
                    {n}
                  </label>
                ))}
              </div>
              {aviso('perifericos')}
            </fieldset>
            <fieldset className="md:col-span-2" disabled={trava('acessosSoftwares')}>
              <legend className="rotulo">Acessos e softwares</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {opcoesAcesso.map((n) => (
                  <label key={n} className="flex items-center gap-2">
                    <input type="checkbox" checked={ob.acessosSoftwares.includes(n)} onChange={() => setOb({ ...ob, acessosSoftwares: alternar(ob.acessosSoftwares, n) })} />
                    {n}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="md:col-span-2">
              {rotulo('Grupos de e-mail (separados por vírgula)', `${id}-grupos`)}
              <input id={`${id}-grupos`} className="campo" value={grupos} disabled={trava('gruposEmail')} onChange={(e) => setGrupos(e.target.value)} />
            </div>
            <div className="md:col-span-2">
              {rotulo('Observações', `${id}-obs`)}
              <textarea id={`${id}-obs`} rows={2} className="campo" value={ob.observacoes || ''} onChange={(e) => setOb({ ...ob, observacoes: e.target.value })} />
            </div>
          </div>
        )}

        {!ehOnb && off && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <p className="md:col-span-2 texto-aux">Quem sai: {pessoaSai ? `${pessoaSai.nome} · ${pessoaSai.cargo}` : '—'} (não muda; para outra pessoa, cancele e abra outro pedido)</p>
            <div>
              {rotulo('Tipo de desligamento', `${id}-tipo`)}
              <select
                id={`${id}-tipo`}
                className="campo"
                value={off.tipoDesligamento || ''}
                onChange={(e) => setOff({ ...off, tipoDesligamento: (e.target.value || undefined) as TipoDesligamento | undefined })}
              >
                <option value="">Não informado</option>
                {TIPOS_DESLIGAMENTO.map((t) => (
                  <option key={t} value={t}>
                    {ROTULO_TIPO_DESLIGAMENTO[t]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              {rotulo('Último dia de trabalho', `${id}-ultimo`)}
              <CampoData id={`${id}-ultimo`} valor={off.dataDesligamento} min={pessoaSai?.dataAdmissao || undefined} onMudar={(v) => setOff({ ...off, dataDesligamento: v })} required />
            </div>
            <div className="space-y-2">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={off.redirecionarEmail} disabled={trava('redirecionarEmail')} onChange={(e) => setOff({ ...off, redirecionarEmail: e.target.checked })} />
                Redirecionar e-mails
              </label>
              {aviso('redirecionarEmail')}
              {off.redirecionarEmail && (
                <>
                  {rotulo('Quem recebe os e-mails', `${id}-mail`)}
                  <CampoPessoa
                    id={`${id}-mail`}
                    value={off.redirecionarEmailParaId || ''}
                    onChange={(v) => setOff({ ...off, redirecionarEmailParaId: v || undefined })}
                    pessoas={ativos.filter((p) => p.id !== quemSai)}
                  />
                </>
              )}
            </div>
            <div className="space-y-2">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={off.transferirDrive} disabled={trava('transferirDrive')} onChange={(e) => setOff({ ...off, transferirDrive: e.target.checked })} />
                Passar os arquivos (Drive/OneDrive) para outra pessoa
              </label>
              {aviso('transferirDrive')}
              {off.transferirDrive && (
                <>
                  {rotulo('Quem recebe os arquivos', `${id}-drive`)}
                  <CampoPessoa
                    id={`${id}-drive`}
                    value={off.transferirDriveParaId || ''}
                    onChange={(v) => setOff({ ...off, transferirDriveParaId: v || undefined })}
                    pessoas={ativos.filter((p) => p.id !== quemSai)}
                  />
                </>
              )}
            </div>
            <div className="md:col-span-2">
              {rotulo('Como o equipamento será recolhido', `${id}-recolhe`)}
              <input id={`${id}-recolhe`} className="campo" value={off.recolhimentoInstrucoes} onChange={(e) => setOff({ ...off, recolhimentoInstrucoes: e.target.value })} />
            </div>
            <div className="md:col-span-2">
              {rotulo('Observações', `${id}-obs`)}
              <textarea id={`${id}-obs`} rows={2} className="campo" value={off.observacoes || ''} onChange={(e) => setOff({ ...off, observacoes: e.target.value })} />
            </div>
          </div>
        )}

        <div>
          {rotulo('Motivo da alteração (opcional, vai para a conversa)', `${id}-motivo`)}
          <input id={`${id}-motivo`} className="campo" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: data combinada com o gestor" />
        </div>
        {erro && (
          <p role="alert" className="erro">
            {erro}
          </p>
        )}
      </form>
    </Janela>,
    document.body
  );
};
