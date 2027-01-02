import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Building2, Save, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import type { Fornecedor } from '../../types/index.ts';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { confirmarDescarte } from '../comum/BarraAlteracoes.tsx';
import { CLASSE_CAMPO, CLASSE_ROTULO } from '../comum/campos.ts';
import { resumoVinculos, temVinculos, vinculosDoFornecedor } from '../../utils/contratos.ts';
import { nomesParecidos } from '../../utils/financeiro.ts';
import { confirmar } from '../ui/dialogo.tsx';
import { Janela } from '../ui/Janela.tsx';
import { CampoCep, CampoCnpj, CampoMascara } from '../ui/Campos.tsx';
import { formatarTelefone } from '../../utils/mascaras.ts';
import { validarFornecedor } from '../../utils/fornecedores.ts';
import type { DadosCep, DadosCnpj } from '../../services/consultas.ts';

interface FornecedorFormModalProps {
  /** Quando informado, edita este fornecedor */
  fornecedor?: Fornecedor;
  onClose: () => void;
  /** Chamado depois de salvar (ex.: o formulário de contrato seleciona o fornecedor novo) */
  onSalvo?: (f: Fornecedor) => void;
  /** Seção 6: nome já sugerido (ex.: fabricante, texto antigo na conciliação) */
  nomeInicial?: string;
}

/** Fase 8: cadastro de fornecedor (só a T.I.). Excluir só para ti_admin e sem vínculos. */
export const FornecedorFormModal: React.FC<FornecedorFormModalProps> = ({ fornecedor, onClose, onSalvo, nomeInicial }) => {
  const { fornecedores, contratos, assets, licenses, currentRole, cadastrarFornecedor, editarFornecedor, alterarFornecedor, excluirFornecedor } = useApp();

  const [nome, setNome] = useState(fornecedor?.nome ?? nomeInicial ?? '');
  const [cnpj, setCnpj] = useState(fornecedor?.cnpj ?? '');
  const [contato, setContato] = useState(fornecedor?.contato ?? '');
  const [telefone, setTelefone] = useState(fornecedor?.telefone ?? '');
  const [email, setEmail] = useState(fornecedor?.email ?? '');
  const [site, setSite] = useState(fornecedor?.site ?? '');
  const [endereco, setEndereco] = useState(fornecedor?.endereco ?? '');
  const [cidade, setCidade] = useState(fornecedor?.cidade ?? '');
  const [uf, setUf] = useState(fornecedor?.uf ?? '');
  const [cep, setCep] = useState(fornecedor?.cep ?? '');
  const [tipo, setTipo] = useState(fornecedor?.tipo ?? '');
  const [banco, setBanco] = useState(fornecedor?.banco ?? '');
  const [agencia, setAgencia] = useState(fornecedor?.agencia ?? '');
  const [conta, setConta] = useState(fornecedor?.conta ?? '');
  const [chavePix, setChavePix] = useState(fornecedor?.chavePix ?? '');
  const [observacoes, setObservacoes] = useState(fornecedor?.observacoes ?? '');
  const [ativo, setAtivo] = useState(fornecedor?.ativo ?? true);
  const [erro, setErro] = useState('');

  // Aviso ao fechar com alterações não salvas
  const valores = JSON.stringify([nome, cnpj, contato, telefone, email, site, endereco, cidade, uf, cep, tipo, banco, agencia, conta, chavePix, observacoes, ativo]);
  const [valoresIniciais] = useState(valores);
  const itensPendentes =
    valores !== valoresIniciais ? [fornecedor ? `Edição do fornecedor ${fornecedor.nome} não salva` : 'Fornecedor novo não cadastrado'] : [];
  useRegistrarPendencias(fornecedor ? `fornecedor:${fornecedor.id}` : 'novo-fornecedor', itensPendentes);

  const fechar = () => {
    void confirmarDescarte(itensPendentes).then((ok) => ok && onClose());
  };

  // 9.3: CNPJ achado na Receita preenche só o que ainda está vazio
  const preencherDoCnpj = (d: DadosCnpj) => {
    // Razão social: o nome fantasia às vezes é só a unidade ("DIRECAO GERAL"); a pessoa ajusta se quiser
    setNome((v) => (v.trim() ? v : d.razaoSocial || d.nomeFantasia || ''));
    setTelefone((v) => (v.trim() ? v : d.telefone ? formatarTelefone(d.telefone) : ''));
    setEmail((v) => (v.trim() ? v : d.email || ''));
    setEndereco((v) => (v.trim() ? v : d.endereco || ''));
    setCidade((v) => (v.trim() ? v : d.cidade || ''));
    setUf((v) => (v.trim() ? v : d.uf || ''));
    setCep((v) => (v.trim() ? v : d.cep || ''));
  };

  // 31/12: o CEP também preenche só o que está vazio (o número a pessoa acrescenta)
  const preencherDoCep = (d: DadosCep) => {
    setEndereco((v) => (v.trim() ? v : [d.endereco, d.bairro].filter(Boolean).join(', ')));
    setCidade((v) => (v.trim() ? v : d.cidade || ''));
    setUf((v) => (v.trim() ? v : d.uf || ''));
  };

  const vinculos = fornecedor ? vinculosDoFornecedor(fornecedor.id, { contratos, ativos: assets, licencas: licenses }) : null;
  const parecidos = fornecedor ? [] : nomesParecidos(nome, fornecedores);

  const [salvando, setSalvando] = useState(false);
  // Lote 1: só fecha depois do banco confirmar
  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    // O portal ainda propaga eventos pela árvore do React: não deixa o "submit" chegar ao formulário de fora
    e.stopPropagation();
    if (salvando) return;
    // Lote 2: validação única (utils/fornecedores.ts), a mesma no cadastro e
    // no "Novo fornecedor" da cotação e do software: duplicado não nasce em silêncio.
    const invalido = validarFornecedor(fornecedores, { nome, cnpj }, fornecedor?.id);
    if (invalido) return setErro(invalido);

    const dados = {
      nome: nome.trim(),
      cnpj: cnpj.trim() || undefined,
      contato: contato.trim() || undefined,
      telefone: telefone.trim() || undefined,
      email: email.trim() || undefined,
      site: site.trim() || undefined,
      endereco: endereco.trim() || undefined,
      cidade: cidade.trim() || undefined,
      uf: uf.trim().toUpperCase() || undefined,
      cep: cep.trim() || undefined,
      tipo: tipo.trim() || undefined,
      banco: banco.trim() || undefined,
      agencia: agencia.trim() || undefined,
      conta: conta.trim() || undefined,
      chavePix: chavePix.trim() || undefined,
      observacoes: observacoes.trim() || undefined,
      ativo,
    };
    setErro('');
    setSalvando(true);
    if (fornecedor) {
      const falha = await editarFornecedor(fornecedor.id, dados);
      setSalvando(false);
      if (falha) return setErro(`Não foi possível salvar: ${falha}`);
      onSalvo?.({ ...fornecedor, ...dados });
    } else {
      const { item: novo, erro: falha } = await cadastrarFornecedor(dados);
      setSalvando(false);
      if (!novo) return setErro(`Não foi possível cadastrar: ${falha || 'erro desconhecido'}`);
      onSalvo?.(novo);
    }
    onClose();
  };

  const excluir = async () => {
    if (!fornecedor || !vinculos) return;
    if (temVinculos(vinculos)) {
      if (!fornecedor.ativo) {
        setErro(`O fornecedor está vinculado a ${resumoVinculos(vinculos)} e não pode ser excluído.`);
        return;
      }
      const desativar = await confirmar({
        titulo: `${fornecedor.nome} não pode ser excluído`,
        mensagem: `Ele está vinculado a ${resumoVinculos(vinculos)}.\n\nDesativar o fornecedor? Ele sai das listas de escolha, mas o histórico continua. Dá para desfazer: edite o fornecedor e marque "Fornecedor ativo".`,
        confirmar: 'Desativar',
        cancelar: 'Voltar',
      });
      if (desativar) {
        alterarFornecedor(fornecedor.id, { ativo: false });
        onClose();
      }
      return;
    }
    if (!(await confirmar(`Excluir o fornecedor ${fornecedor.nome}?\n\nO cadastro sai das listas. Não dá para desfazer.`))) return;
    const r = excluirFornecedor(fornecedor.id);
    if (r.success) onClose();
    else setErro(r.message || 'Não foi possível excluir o fornecedor.');
  };

  // Em portal: abre por cima de outro formulário ou ficha (licença, ativo, contrato) sem ficar dentro dele
  return createPortal(
    <Janela
      tamanho="m"
      titulo={fornecedor ? `Editar fornecedor ${fornecedor.nome}` : 'Novo fornecedor'}
      subtitulo={vinculos ? `Vínculos: ${resumoVinculos(vinculos)}` : 'Cadastro usado em contratos, equipamentos e softwares'}
      icone={<Building2 className="ico" />}
      idTitulo="fornecedor-form-titulo"
      onFechar={fechar}
      rodape={
        <>
          {fornecedor && currentRole === 'ti_admin' ? (
            <button type="button" onClick={excluir} className="btn btn-perigo">
              <Trash2 aria-hidden="true" /> Excluir
            </button>
          ) : (
            <span />
          )}
          <div className="ml-auto flex items-center gap-2">
            <button type="button" onClick={fechar} className="btn btn-secundario">
              Cancelar
            </button>
            <button type="submit" form="form-fornecedor" disabled={salvando} className="btn btn-primario">
              <Save aria-hidden="true" />
              {salvando ? 'Salvando…' : 'Salvar'}
            </button>
          </div>
        </>
      }
    >
      <form id="form-fornecedor" onSubmit={salvar} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="forn-nome" className={CLASSE_ROTULO}>
              Nome *
            </label>
            <input
              id="forn-nome"
              type="text"
              required
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex.: Dell Computadores do Brasil Ltda"
              className={CLASSE_CAMPO}
            />
            {/* Seção 6: aviso de fornecedor parecido antes de criar repetido */}
            {parecidos.length > 0 && (
              <p className="ajuda text-amber-800">Parecido com: {parecidos.map((f) => f.nome).join(', ')}. Confira se não é o mesmo.</p>
            )}
          </div>
          <div>
            <label htmlFor="forn-cnpj" className={CLASSE_ROTULO}>
              CNPJ
            </label>
            <CampoCnpj id="forn-cnpj" value={cnpj} onChange={setCnpj} onAchado={preencherDoCnpj} className={CLASSE_CAMPO} />
            <p className="ajuda">Opcional para empresa estrangeira. "Buscar" preenche nome, telefone e e-mail que estiverem vazios.</p>
          </div>
          <div>
            <label htmlFor="forn-contato" className={CLASSE_ROTULO}>
              Contato
            </label>
            <input
              id="forn-contato"
              type="text"
              value={contato}
              onChange={(e) => setContato(e.target.value)}
              placeholder="Ex.: Ana (gerente de contas)"
              className={CLASSE_CAMPO}
            />
          </div>
          <div>
            <label htmlFor="forn-telefone" className={CLASSE_ROTULO}>
              Telefone
            </label>
            <CampoMascara id="forn-telefone" tipo="telefone" value={telefone} onChange={setTelefone} placeholder="Ex.: 0800 970 3355" className={CLASSE_CAMPO} />
          </div>
          <div>
            <label htmlFor="forn-email" className={CLASSE_ROTULO}>
              E-mail
            </label>
            <input
              id="forn-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="contato@fornecedor.com.br"
              className={CLASSE_CAMPO}
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="forn-site" className={CLASSE_ROTULO}>
              Site
            </label>
            <input
              id="forn-site"
              type="text"
              value={site}
              onChange={(e) => setSite(e.target.value)}
              placeholder="Ex.: https://www.fornecedor.com.br"
              className={CLASSE_CAMPO}
            />
          </div>
          <div>
              <label htmlFor="forn-cep" className={CLASSE_ROTULO}>CEP</label>
              <CampoCep id="forn-cep" value={cep} onChange={setCep} onAchado={preencherDoCep} className={CLASSE_CAMPO} />
            </div>
            <div className="grid grid-cols-[1fr_5rem] gap-3">
              <div>
                <label htmlFor="forn-cidade" className={CLASSE_ROTULO}>Cidade</label>
                <input id="forn-cidade" type="text" value={cidade} onChange={(e) => setCidade(e.target.value)} className={CLASSE_CAMPO} />
              </div>
              <div>
                <label htmlFor="forn-uf" className={CLASSE_ROTULO}>UF</label>
                <input id="forn-uf" type="text" maxLength={2} value={uf} onChange={(e) => setUf(e.target.value.toUpperCase())} placeholder="SP" className={CLASSE_CAMPO} />
              </div>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="forn-endereco" className={CLASSE_ROTULO}>Endereço</label>
              <input id="forn-endereco" type="text" value={endereco} onChange={(e) => setEndereco(e.target.value)} placeholder="Rua, número, bairro" className={CLASSE_CAMPO} />
              <p className="ajuda">O CEP traz a rua e o bairro; acrescente o número.</p>
            </div>
          <div>
            <label htmlFor="forn-tipo" className={CLASSE_ROTULO}>Tipo de fornecedor</label>
            <select id="forn-tipo" value={tipo} onChange={(e) => setTipo(e.target.value)} className={CLASSE_CAMPO}>
              <option value="">Não informado</option>
              <option value="software">Software / assinaturas</option>
              <option value="hardware">Hardware / equipamentos</option>
              <option value="servicos">Serviços</option>
              <option value="internet_telefonia">Internet / telefonia</option>
              <option value="outro">Outro</option>
            </select>
          </div>
          <div>
            <label htmlFor="forn-pix" className={CLASSE_ROTULO}>Chave Pix</label>
            <input id="forn-pix" type="text" value={chavePix} onChange={(e) => setChavePix(e.target.value)} placeholder="Para pagamento" className={CLASSE_CAMPO} />
          </div>
          <div>
            <label htmlFor="forn-banco" className={CLASSE_ROTULO}>Banco</label>
            <input id="forn-banco" type="text" value={banco} onChange={(e) => setBanco(e.target.value)} className={CLASSE_CAMPO} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="forn-agencia" className={CLASSE_ROTULO}>Agência</label>
              <input id="forn-agencia" type="text" value={agencia} onChange={(e) => setAgencia(e.target.value)} className={CLASSE_CAMPO} />
            </div>
            <div>
              <label htmlFor="forn-conta" className={CLASSE_ROTULO}>Conta</label>
              <input id="forn-conta" type="text" value={conta} onChange={(e) => setConta(e.target.value)} className={CLASSE_CAMPO} />
            </div>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="forn-obs" className={CLASSE_ROTULO}>
              Observações
            </label>
            <textarea
              id="forn-obs"
              rows={3}
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Ex.: atende só a região Sul; pedir orçamento com 5 dias de antecedência."
              className={CLASSE_CAMPO}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="inline-flex items-center gap-2 font-semibold text-slate-700">
              <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-blue-600" />
              Fornecedor ativo
            </label>
            <p className="ajuda">Inativo sai das listas de escolha de contratos, equipamentos e softwares; o histórico continua.</p>
          </div>
        </div>

        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
      </form>
    </Janela>,
    document.body
  );
};
