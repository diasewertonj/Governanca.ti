import React, { useState } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { IconeDado } from '../ui/iconesDado.ts';
import { TicketPriority, TicketAttachment } from '../../types/index.ts';
import { X, Paperclip, Send, Laptop, KeyRound, MessageSquareText, Upload } from 'lucide-react';
import { COR_ASSUNTO, TituloSecao } from '../ui/CartaoInfo.tsx';
import {
  enviarAnexoDb,
  formatarTamanho,
  mensagemDeErro,
  removerArquivosDb,
  TIPOS_ARQUIVO_ACEITOS,
  validarArquivo,
} from '../../services/supabaseDb.ts';
import { confirmarDescarte } from '../comum/BarraAlteracoes.tsx';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { Janela } from '../ui/Janela.tsx';
import { CampoPessoa } from '../ui/CampoPessoa.tsx';
import { arquivosColados, arrastandoArquivo } from '../../utils/arquivosColados.ts';
import { CATEGORIAS_CHAMADO } from '../../utils/atendimento.ts';
import { useRecursos } from '../../context/RecursosContext.tsx';
import { ondeFica } from '../../utils/usoGeral.ts';
import { SugestaoArtigos } from '../materiais/SugestaoArtigos.tsx';
import { pedirNavegacao } from '../../utils/navegacao.ts';
import { plural } from '../../utils/formatters.ts';

// Anexo escolhido, ainda só no navegador (Fase 5: sobe apenas ao enviar o chamado)
interface AnexoPendente {
  id: string;
  nome: string;
  tamanho: string;
  arquivo: File;
}

interface NewTicketModalProps {
  onClose: () => void;
  /** Fase 10: aberto pelo painel do equipamento — já vem escolhido */
  ativoInicial?: string;
}

export const NewTicketModal: React.FC<NewTicketModalProps> = ({ onClose, ativoInicial }) => {
  const {
    currentUser,
    currentRole,
    supabaseUser,
    departments,
    employees,
    assets,
    licenses,
    createTicket,
    setSelectedTicketIdForDetail,
  } = useApp();
  const { unidades } = useRecursos();
  const isTI = currentRole === 'ti_admin' || currentRole === 'ti_suporte';
  // Fase 10: a T.I. pode registrar o chamado em nome de outra pessoa (telefone, presencial)
  const [solicitanteId, setSolicitanteId] = useState(currentUser?.id ?? '');
  const [trocandoAtivo, setTrocandoAtivo] = useState(!ativoInicial);
  const [enviandoAnexo, setEnviandoAnexo] = useState(false);
  const [erroAnexo, setErroAnexo] = useState<string | null>(null);
  const [enviandoChamado, setEnviandoChamado] = useState(false);

  const [titulo, setTitulo] = useState('');
  const [categoria, setCategoria] = useState('Hardware / Equipamento');
  const [prioridade, setPrioridade] = useState<TicketPriority>('media');
  // Fase 9: equipamento e software são vínculos separados (dá para informar os dois)
  const [ativoSel, setAtivoSel] = useState(ativoInicial ?? '');
  const [softwareSel, setSoftwareSel] = useState('');
  const [descricao, setDescricao] = useState('');
  const [anexos, setAnexos] = useState<AnexoPendente[]>([]);

  // Fase 5: chamado em preenchimento conta como alteração não salva
  const preenchido = titulo.trim() !== '' || descricao.trim() !== '' || anexos.length > 0;
  const itensPendentes = preenchido
    ? [`Chamado novo não enviado${anexos.length ? ` (${plural(anexos.length, 'anexo')})` : ''}`]
    : [];
  useRegistrarPendencias('novo-chamado', itensPendentes);

  const fechar = () => {
    if (enviandoChamado) return;
    void confirmarDescarte(itensPendentes).then((ok) => ok && onClose());
  };

  if (!currentUser) return null;

  // Quem pede: o próprio usuário ou, para a T.I., a pessoa escolhida
  const solicitante = (isTI && employees.find((e) => e.id === solicitanteId)) || currentUser;
  const emNomeDeOutro = solicitante.id !== currentUser.id;
  const userDepartment = departments.find((d) => d.id === solicitante.setorId);
  const pessoasAtivas = employees.filter((e) => e.status !== 'desligado').sort((a, b) => a.nome.localeCompare(b.nome));

  // Equipamentos em posse do solicitante (o vindo do painel entra mesmo se a lista mudar)
  const myCustodyAssets = assets.filter(
    (a) => (a.custodianteId === solicitante.id && a.status !== 'descartado') || (a.id === ativoInicial && !a.usoGeral)
  );
  // 07/12: equipamentos de uso geral (impressora, projetor, TV da sala): qualquer pessoa abre chamado deles
  const ativosUsoGeral = assets
    .filter((a) => a.usoGeral && a.status !== 'descartado')
    .sort((a, b) => ondeFica(a, unidades).localeCompare(ondeFica(b, unidades), 'pt-BR') || a.nome.localeCompare(b.nome, 'pt-BR'));
  const ativoEscolhido = assets.find((a) => a.id === ativoSel);

  // Softwares alocados para o solicitante
  const myLicenses = licenses.filter((l) => l.colaboradoresIds.includes(solicitante.id));
  const otherLicenses = licenses.filter((l) => !l.colaboradoresIds.includes(solicitante.id));

  const trocarSolicitante = (id: string) => {
    setSolicitanteId(id);
    // Equipamento e software são da pessoa: escolhe de novo
    setAtivoSel('');
    setSoftwareSel('');
    setTrocandoAtivo(true);
  };

  // Fase 5: escolher arquivo só valida tipo/tamanho; o envio ao Storage
  // acontece ao clicar em "Enviar Chamado" (cancelar não deixa arquivo órfão)
  const handleSelecionarArquivos = (e: React.ChangeEvent<HTMLInputElement>) => {
    const arquivos = Array.from(e.target.files || []);
    e.target.value = '';
    juntarArquivos(arquivos);
  };

  /** Mesmo caminho para arquivo escolhido, print colado (Ctrl+V) ou arrastado */
  const juntarArquivos = (arquivos: File[]) => {
    if (arquivos.length === 0 || enviandoChamado) return;
    const validos: AnexoPendente[] = [];
    const erros: string[] = [];
    for (const arquivo of arquivos) {
      const erro = validarArquivo(arquivo);
      if (erro) erros.push(erro);
      else validos.push({ id: crypto.randomUUID(), nome: arquivo.name, tamanho: formatarTamanho(arquivo.size), arquivo });
    }
    setErroAnexo(erros.length ? erros.join(' ') : null);
    setAnexos((prev) => [...prev, ...validos]);
  };

  /** Sobe os anexos; se algum falhar, apaga os que já subiram e devolve null */
  const enviarAnexos = async (): Promise<TicketAttachment[] | null> => {
    const enviados: TicketAttachment[] = [];
    for (const a of anexos) {
      try {
        enviados.push(await enviarAnexoDb(a.arquivo, supabaseUser?.id));
      } catch (err) {
        setErroAnexo(`Não foi possível enviar "${a.nome}": ${mensagemDeErro(err)}. O chamado não foi aberto.`);
        await removerArquivosDb(enviados.flatMap((x) => (x.caminho ? [x.caminho] : []))).catch(() => undefined);
        return null;
      }
    }
    return enviados;
  };

  const handleRemoveAttachment = (attId: string) => {
    setAnexos(anexos.filter((a) => a.id !== attId));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titulo.trim() || !descricao.trim()) return setErroAnexo('Escreva o título e a descrição do chamado.');
    setErroAnexo(null);

    const ativoId = ativoSel || undefined;
    const softwareId = softwareSel || undefined;
    const softwareNome = softwareId ? licenses.find((l) => l.id === softwareId)?.nome : undefined;

    if (enviandoChamado || enviandoAnexo) return;
    setEnviandoChamado(true);
    setEnviandoAnexo(anexos.length > 0);
    const anexosEnviados = await enviarAnexos();
    setEnviandoAnexo(false);
    if (!anexosEnviados) {
      setEnviandoChamado(false);
      return;
    }
    const created = await createTicket({
      tipo: 'suporte',
      solicitanteId: solicitante.id,
      solicitanteNome: solicitante.nome,
      solicitanteEmail: solicitante.email,
      solicitanteCargo: solicitante.cargo,
      solicitanteSetorNome: userDepartment?.nome || 'Setor',
      ativoId,
      softwareId,
      softwareNome,
      titulo: titulo.trim(),
      categoria,
      prioridade,
      status: 'aberto',
      descricao: descricao.trim(),
      anexos: anexosEnviados,
    });
    setEnviandoChamado(false);
    if (!created) {
      // Chamado recusado: apaga os anexos que subiram (o modal fica aberto para tentar de novo)
      await removerArquivosDb(anexosEnviados.flatMap((x) => (x.caminho ? [x.caminho] : []))).catch(() => undefined);
      return;
    }
    setAnexos([]);

    onClose();
    setSelectedTicketIdForDetail(created.id);
  };

  const idForm = 'novo-chamado-form';

  return (
    <Janela
      titulo={ativoInicial ? 'Reportar defeito' : 'Abrir chamado'}
      tamanho="m"
      onFechar={fechar}
      idTitulo="novo-chamado-titulo"
      rodape={
        <>
          <span />
          <span className="flex gap-2">
            <button type="button" onClick={fechar} className="btn btn-secundario">
              Cancelar
            </button>
            <button type="submit" form={idForm} disabled={enviandoChamado || enviandoAnexo} className="btn btn-primario">
              <Send aria-hidden="true" />
              {enviandoChamado ? 'Abrindo...' : 'Abrir chamado'}
            </button>
          </span>
        </>
      }
    >
      <form
        id={idForm}
        onSubmit={handleSubmit}
        onPaste={(e) => {
          const colados = arquivosColados(e.clipboardData);
          if (colados.length === 0) return;
          e.preventDefault();
          juntarArquivos(colados);
        }}
        onDragOver={(e) => arrastandoArquivo(e.dataTransfer) && e.preventDefault()}
        onDrop={(e) => {
          if (!arrastandoArquivo(e.dataTransfer)) return;
          e.preventDefault();
          juntarArquivos(Array.from(e.dataTransfer.files));
        }}
        className="space-y-4"
      >
        {/* Preenchimento automático do solicitante */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-sm font-semibold text-white" style={{ background: COR_ASSUNTO.pessoa }} aria-hidden="true">
              {solicitante.nome.trim().split(/\s+/).filter(Boolean).map((p, i, a) => (i === 0 || i === a.length - 1 ? p[0] : '')).join('').toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-slate-900">
                {solicitante.nome} <span className="font-normal text-slate-500">({solicitante.matricula})</span>
              </p>
              <p className="text-slate-600">
                {solicitante.cargo} · {userDepartment?.nome || 'Setor'}
              </p>
              {emNomeDeOutro && <p className="text-blue-800">Registrado pela T.I. em nome desta pessoa</p>}
            </div>
          </div>
          {isTI && (
            <div className="w-full sm:w-64">
              <label htmlFor="novo-chamado-solicitante" className="sr-only">
                Solicitante
              </label>
              <CampoPessoa
                id="novo-chamado-solicitante"
                value={solicitante.id}
                onChange={trocarSolicitante}
                pessoas={pessoasAtivas}
                apoio={(p) => [p.id === currentUser.id ? 'eu' : '', p.cargo].filter(Boolean).join(' · ')}
                className="campo campo-sm"
              />
            </div>
          )}
        </div>

        <TituloSecao icone={MessageSquareText} cor={COR_ASSUNTO.prazo}>O problema</TituloSecao>
        <div>
          <label htmlFor="novo-chamado-titulo-campo" className="rotulo"><IconeDado rotulo="Título resumido do chamado" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Título resumido do chamado</label>
          <input
            id="novo-chamado-titulo-campo"
            type="text"
            required
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            placeholder="Ex.: Teclado falhando"
            className="campo"
          />
        </div>

        <div>
          <label htmlFor="novo-chamado-descricao" className="rotulo"><IconeDado rotulo="Descrição detalhada do problema" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Descrição detalhada do problema</label>
          <textarea
            id="novo-chamado-descricao"
            required
            rows={4}
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder="Descreva quando o problema começou, se há mensagens de erro na tela e os passos para reproduzir a falha..."
            className="campo"
          />
        </div>

        {/* Lote 2: artigo publicado para a empresa que combina com o problema */}
        <SugestaoArtigos
          textoChamado={`${titulo} ${descricao}`}
          onAbrirArtigo={(id) => {
            void confirmarDescarte(itensPendentes).then((ok) => {
              if (!ok) return;
              onClose();
              pedirNavegacao(`materiais#${id}`);
            });
          }}
        />

        {/* Fase 9: equipamento e software afetados (opcionais; dá para informar os dois) */}
        <TituloSecao icone={Laptop} cor={COR_ASSUNTO.equipamento} className="!mt-6">O que foi afetado</TituloSecao>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="novo-chamado-ativo" className="rotulo">
              <Laptop className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" aria-hidden="true" />Equipamento afetado <span className="font-normal text-slate-500">(se houver)</span>
            </label>
            {/* Fase 10: vindo do painel do equipamento, ele já está escolhido (dá para trocar) */}
            {!trocandoAtivo && ativoEscolhido ? (
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 break-words">
                  <span className="font-semibold text-slate-900">{ativoEscolhido.tag}</span> · {ativoEscolhido.nome}
                </span>
                <button type="button" onClick={() => setTrocandoAtivo(true)} className="link shrink-0">
                  Trocar
                </button>
              </div>
            ) : (
              <select
                id="novo-chamado-ativo"
                value={ativoSel}
                onChange={(e) => {
                  setAtivoSel(e.target.value);
                  if (e.target.value && !softwareSel) setCategoria('Hardware / Equipamento');
                }}
                className="campo"
              >
                <option value="">— nenhum —</option>
                {myCustodyAssets.length > 0 && (
                  <optgroup label={emNomeDeOutro ? 'Com esta pessoa' : 'Com você'}>
                    {myCustodyAssets.map((asset) => (
                      <option key={asset.id} value={asset.id}>
                        {asset.tag} · {asset.nome} ({asset.marca})
                      </option>
                    ))}
                  </optgroup>
                )}
                {ativosUsoGeral.length > 0 && (
                  <optgroup label="Uso geral (salas, impressoras, rede)">
                    {ativosUsoGeral.map((asset) => (
                      <option key={asset.id} value={asset.id}>
                        {asset.nome} · {ondeFica(asset, unidades) || 'uso geral'} ({asset.tag})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            )}
            {trocandoAtivo && myCustodyAssets.length === 0 && ativosUsoGeral.length === 0 && (
              <p className="ajuda">
                {emNomeDeOutro ? 'Nenhum equipamento com esta pessoa.' : 'Nenhum equipamento sob sua responsabilidade.'}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="novo-chamado-software" className="rotulo">
              <KeyRound className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" aria-hidden="true" />Software / licença afetado <span className="font-normal text-slate-500">(se houver)</span>
            </label>
            <select
              id="novo-chamado-software"
              value={softwareSel}
              onChange={(e) => {
                setSoftwareSel(e.target.value);
                if (e.target.value && !ativoSel) setCategoria('Softwares & Licenças');
              }}
              className="campo"
            >
              <option value="">— nenhum —</option>
              {myLicenses.length > 0 && (
                <optgroup label={emNomeDeOutro ? 'Licenças desta pessoa' : 'Minhas licenças'}>
                  {myLicenses.map((lic) => (
                    <option key={lic.id} value={lic.id}>
                      {lic.nome} ({lic.fornecedor})
                    </option>
                  ))}
                </optgroup>
              )}
              {otherLicenses.length > 0 && (
                <optgroup label="Outros softwares da empresa">
                  {otherLicenses.map((lic) => (
                    <option key={lic.id} value={lic.id}>
                      {lic.nome} ({lic.fornecedor})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
          <p className="ajuda sm:col-span-2">Informar o equipamento e o software afetados ajuda a T.I. a saber do que se trata.</p>

          <div>
            <label htmlFor="novo-chamado-categoria" className="rotulo"><IconeDado rotulo="Categoria do problema" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Categoria do problema</label>
            <select id="novo-chamado-categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)} className="campo">
              {CATEGORIAS_CHAMADO.map((c) => (
                <option key={c.valor} value={c.valor}>
                  {c.rotulo}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="novo-chamado-prioridade" className="rotulo"><IconeDado rotulo="Prioridade" className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle text-slate-400" />Prioridade</label>
            <select
              id="novo-chamado-prioridade"
              value={prioridade}
              onChange={(e) => setPrioridade(e.target.value as TicketPriority)}
              className="campo"
            >
              <option value="baixa">Baixa (Dúvida ou solicitação sem impacto)</option>
              <option value="media">Média (Impacto parcial no trabalho diário)</option>
              <option value="alta">Alta (Impossibilita atividades principais)</option>
              <option value="critica">Urgente (Bloqueio total / Falha crítica de máquina)</option>
            </select>
          </div>
        </div>

        {/* Anexos de arquivos / prints de erro */}
        <div className="space-y-2">
          <TituloSecao icone={Paperclip} className="!mt-6">Anexos</TituloSecao>
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-3">
            <Upload className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
            <span className="min-w-0 flex-1 text-sm text-slate-600">Cole o print com Ctrl+V, arraste os arquivos para cá ou escolha no computador</span>
            <label className={`btn btn-sm btn-secundario cursor-pointer ${enviandoAnexo ? 'pointer-events-none opacity-50' : ''}`}>
              <Paperclip aria-hidden="true" />
              Escolher arquivos
              <input
                type="file"
                multiple
                accept={TIPOS_ARQUIVO_ACEITOS.join(',')}
                onChange={handleSelecionarArquivos}
                className="sr-only"
              />
            </label>
            <span className="ajuda !mt-0">PDF, PNG, JPG, WEBP ou TXT · até 10 MB cada</span>
          </div>
          {erroAnexo && <p className="erro">{erroAnexo}</p>}

          {anexos.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {anexos.map((att) => (
                <span key={att.id} className="selo selo-neutro">
                  <Paperclip aria-hidden="true" />
                  <span>{att.nome}</span>
                  <span className="text-slate-500">({att.tamanho})</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveAttachment(att.id)}
                    title="Remover anexo"
                    aria-label={`Remover o anexo ${att.nome}`}
                    className="btn-icone btn-icone-perigo !p-0.5"
                  >
                    <X />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      </form>
    </Janela>
  );
};
