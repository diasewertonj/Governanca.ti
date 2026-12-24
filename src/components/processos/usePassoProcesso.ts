/**
 * Seção 9.2 · Registro de um passo do checklist, com os efeitos que ficam fora da
 * função do banco: licença da conta criada, linha entregue/devolvida e acessório que
 * sai do estoque para a pessoa. Usado na linha do passo (ação direta) e no
 * formulário completo ("Mais opções"), para as duas fazerem exatamente o mesmo.
 */
import { useApp } from '../../context/AppContext.tsx';
import { useRecursos } from '../../context/RecursosContext.tsx';
import { confirmar } from '../ui/dialogo.tsx';
import { isSupabaseConfigured } from '../../services/supabase.ts';
import type { DadosRegistroItem } from '../../services/supabaseDb.ts';
import type { ProcessoItem, StatusItemProcesso, Ticket } from '../../types/index.ts';
import { assentosLivres } from '../../utils/admissao.ts';
import { bloqueioDoEncerramento } from '../../utils/processos.ts';

export interface OpcoesRegistro {
  observacao?: string;
  dados?: DadosRegistroItem;
  /** Conta criada: ocupa um assento desta licença (se houver vaga) */
  licencaContaId?: string;
  /** Acessório: sai do estoque para a pessoa */
  estoque?: { itemId: string; quantidade: number; justificativa?: string };
  /** Linha: entregar (linhaId) ou devolver (destino) */
  linha?: { linhaId?: string; destino?: 'estoque' | 'cancelar' | 'transferir'; para?: string };
  /** Pessoa já ligada agora (cadastro): usada nos efeitos antes de o chamado ser relido */
  colaboradorId?: string;
}

export type ResultadoLogin =
  | { email: string; senha: string; redefinida?: boolean; aviso?: string }
  | { demo: true }
  | { jaTemAcesso: true }
  | { erro: string };

export function usePassoProcesso(ticket: Ticket) {
  const { registrarItemProcesso, allocateLicense, revokeLicense, licenses, acessoNexus, processoItens, recursos } = useApp();
  const { linhas, salvarLinha, movimentarEstoque } = useRecursos();

  const registrar = async (item: ProcessoItem, status: StatusItemProcesso, op: OpcoesRegistro = {}): Promise<string | null> => {
    // Dependência do desligamento (vale na linha do passo e no formulário completo):
    // dados da plataforma antes de encerrar a conta ou liberar a licença dela.
    if (status === 'feito') {
      const bloqueio = bloqueioDoEncerramento(
        item,
        processoItens.filter((i) => i.chamadoId === ticket.id),
        recursos,
        licenses
      );
      if (bloqueio) return bloqueio;
    }
    const colab = op.colaboradorId || op.dados?.colaborador_id || ticket.colaboradorId || ticket.offboarding?.colaboradorId;

    // Conta com licença escolhida e sem assento livre não registra: antes o passo
    // concluía e o assento simplesmente não era ocupado, sem nenhum erro.
    if (status === 'feito' && op.licencaContaId && colab) {
      const lic = licenses.find((l) => l.id === op.licencaContaId);
      if (lic && !lic.colaboradoresIds.includes(colab) && assentosLivres(lic) <= 0) {
        return `${lic.nome} está sem assento livre (${lic.assentosAlocados}/${lic.assentosTotais} em uso). Compre um assento, escolha outro plano ou registre a conta sem licença.`;
      }
    }

    // Acessório: a saída do estoque vem ANTES de marcar o passo. Se não houver saldo (ou o banco
    // recusar), o passo continua pendente; se o passo não gravar, a saída é devolvida ao estoque.
    const saidaEstoque = status === 'feito' && colab && item.tipo === 'acessorio' && op.estoque?.itemId ? op.estoque : null;
    if (saidaEstoque) {
      const motivo = [item.titulo, saidaEstoque.justificativa ? `justificativa: ${saidaEstoque.justificativa}` : ''].filter(Boolean).join(' — ');
      const falhaEst = await movimentarEstoque({
        itemId: saidaEstoque.itemId,
        tipo: 'saida',
        quantidade: saidaEstoque.quantidade,
        colaboradorId: colab,
        chamadoId: ticket.id,
        motivo,
      });
      if (falhaEst) return `O passo não foi marcado: ${falhaEst}`;
    }

    // Conta com licença: o assento é ocupado ANTES de marcar o passo (mesma ordem
    // do acessório/estoque). Se a alocação falhar, o passo continua pendente —
    // nunca conclui "feito" sem assento e só um aviso depois. Se o passo não
    // gravar, o assento é liberado de volta (estorno).
    const licConta =
      status === 'feito' && op.licencaContaId && colab ? licenses.find((l) => l.id === op.licencaContaId) : undefined;
    // Licença escolhida que não está na lista (ex.: acabou de ser criada e ainda
    // não recarregou): não registra sem assento em silêncio.
    if (status === 'feito' && op.licencaContaId && colab && !licConta) {
      return 'O passo não foi marcado: a licença escolhida ainda não apareceu na lista. Aguarde um instante e tente de novo, ou registre a conta sem licença.';
    }
    const alocarAssento = !!licConta && !!colab && !licConta.colaboradoresIds.includes(colab);
    if (alocarAssento && licConta && colab) {
      const erroAssento = await allocateLicense(licConta.id, colab);
      if (erroAssento) {
        if (saidaEstoque) {
          await movimentarEstoque({
            itemId: saidaEstoque.itemId,
            tipo: 'devolucao',
            quantidade: saidaEstoque.quantidade,
            colaboradorId: colab,
            chamadoId: ticket.id,
            motivo: `Estorno: o assento de ${licConta.nome} não foi alocado`,
          });
        }
        return `O passo não foi marcado: não foi possível alocar o assento de ${licConta.nome} (${erroAssento}). Escolha outro plano, compre um assento ou registre a conta sem licença.`;
      }
    }

    // O passo guarda qual licença ocupou (licenca_id): no modo demonstração fica
    // gravado no item; no banco, a função do passo "licenca" usa o mesmo campo.
    const dados = licConta ? { ...(op.dados || {}), licenca_id: licConta.id } : op.dados || {};
    const falha = await registrarItemProcesso(item.id, status, op.observacao, dados);
    if (falha) {
      if (alocarAssento && licConta && colab) {
        revokeLicense(licConta.id, colab, `Estorno: o passo "${item.titulo}" não foi gravado`);
      }
      if (saidaEstoque) {
        await movimentarEstoque({
          itemId: saidaEstoque.itemId,
          tipo: 'devolucao',
          quantidade: saidaEstoque.quantidade,
          colaboradorId: colab,
          chamadoId: ticket.id,
          motivo: `Estorno: o passo "${item.titulo}" não foi gravado`,
        });
      }
      return falha;
    }
    if (status !== 'feito') return null;
    if (!colab) return null;

    // Modo demonstração (sem banco): registrar_item_processo não existe, então o
    // efeito no assento dos passos de licença é feito aqui. Com banco, a função
    // aloca/revoga na mesma transação do passo — nada a fazer.
    if (!isSupabaseConfigured && item.tipo === 'licenca' && dados.licenca_id) {
      const lic = licenses.find((l) => l.id === dados.licenca_id);
      if (lic && !lic.colaboradoresIds.includes(colab)) {
        const erroAssento = await allocateLicense(lic.id, colab);
        if (erroAssento) return `Passo registrado, mas o assento da licença não foi alocado: ${erroAssento}`;
      }
    }
    if (!isSupabaseConfigured && item.tipo === 'liberar_licenca' && item.licencaId) {
      revokeLicense(item.licencaId, colab, 'Liberado no desligamento');
    }
    if (item.tipo === 'entregar_linha' && op.linha?.linhaId) {
      const l = linhas.find((x) => x.id === op.linha?.linhaId);
      if (l) {
        const r = await salvarLinha({ ...l, colaboradorId: colab });
        if (r.erro) return `Passo registrado, mas a linha não foi ligada à pessoa: ${r.erro}`;
      }
    }
    if (item.tipo === 'liberar_linha' && op.linha?.destino) {
      const l = linhas.find((x) => x.id === item.linhaId);
      if (l) {
        const r = await salvarLinha({
          ...l,
          colaboradorId: op.linha.destino === 'transferir' ? op.linha.para : undefined,
          status: op.linha.destino === 'cancelar' ? 'cancelada' : l.status,
        });
        if (r.erro) return `Passo registrado, mas a linha não foi atualizada: ${r.erro}`;
      }
    }
    return null;
  };

  /**
   * Login no Nexus com senha provisória. Marca o passo "Acesso ao Nexus" (se houver)
   * como feito. Na demonstração (sem banco) não cria login: só avisa e registra.
   * A1-01: quem já tem login NÃO tem a senha trocada; o passo fica pendente, com
   * "Concluir passo (já tem acesso)" e, à parte, "Redefinir senha".
   */
  const criarLogin = async (colaboradorId: string): Promise<ResultadoLogin> => {
    const passo = processoItens.find((i) => i.chamadoId === ticket.id && i.tipo === 'acesso_nexus' && i.status === 'pendente');
    if (!isSupabaseConfigured) {
      // colaborador_id: a pessoa acabou de ser ligada (o chamado em memória ainda não foi relido)
      if (passo) await registrarItemProcesso(passo.id, 'feito', 'Modo demonstração: login não criado (sem banco)', { colaborador_id: colaboradorId });
      return { demo: true };
    }
    const r = await acessoNexus(colaboradorId, 'criar', ticket.id);
    if ('erro' in r) return r.codigo === 'ja_tem_acesso' ? { jaTemAcesso: true } : r;
    // A senha aparece mesmo que o registro do passo falhe (a pessoa marca depois)
    if (passo) await registrarItemProcesso(passo.id, 'feito', `Login criado para ${r.email}`, {});
    return r;
  };

  /** Ação separada e confirmada: troca a senha de quem já tem login e conclui o passo */
  const redefinirSenha = async (item: ProcessoItem, colaboradorId: string, nome: string): Promise<ResultadoLogin | null> => {
    if (!isSupabaseConfigured) return { demo: true };
    const sim = await confirmar({
      titulo: `Redefinir a senha de ${nome}?`,
      mensagem: 'A senha atual deixa de valer. A senha provisória aparece na tela uma vez só.',
      confirmar: 'Redefinir senha',
      perigo: true,
    });
    if (!sim) return null;
    const r = await acessoNexus(colaboradorId, 'redefinir', ticket.id);
    if ('erro' in r) return r;
    const falha =
      item.status === 'pendente'
        ? await registrarItemProcesso(item.id, 'feito', `Acesso já existia; nova senha provisória gerada para ${r.email}`, {})
        : null;
    // A senha já mudou: aparece na tela mesmo que o passo não tenha sido registrado
    return { ...r, redefinida: true, aviso: falha ? `Senha gerada, passo não registrado: ${falha}` : undefined };
  };

  return { registrar, criarLogin, redefinirSenha };
}
