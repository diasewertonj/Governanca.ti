/**
 * Fonte única dos dados do relatório de chamados: o período pedido vem do
 * banco somando todas as empresas em que o login é da T.I.
 * (relatorioChamadosDb); na demonstração, são os chamados da empresa na tela.
 * A tela Relatório de chamados e o cartão do hub de Relatórios (Lote 3,
 * item 2) leem daqui e resumem com utils/relatorioChamados › resumir —
 * nenhum número de chamados é somado à parte.
 */
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { relatorioChamadosDb } from '../../services/relatorioChamadosDb.ts';
import { mensagemDeErro } from '../../services/supabaseDb.ts';
import { prazosEfetivos } from '../../utils/sla.ts';
import type { ChamadoRelatorio } from '../../utils/relatorioChamados.ts';

/** Chamados abertos entre inicio e fim (AAAA-MM-DD); dados null = carregando */
export function useDadosRelatorioChamados(datas: { inicio: string; fim: string }): { dados: ChamadoRelatorio[] | null; erro: string } {
  const { tickets, settings, isSupabaseConnected, employees, empresas } = useApp();
  const atual = empresas.find((e) => e.atual);
  const chave = `${datas.inicio}|${datas.fim}`;
  const valido = !!datas.inicio && !!datas.fim && datas.inicio <= datas.fim;
  const [remoto, setRemoto] = useState<{ chave: string; dados: ChamadoRelatorio[]; erro: string } | null>(null);
  useEffect(() => {
    if (!isSupabaseConnected || !valido) return;
    let vivo = true;
    const [inicio, fim] = chave.split('|');
    relatorioChamadosDb(inicio, fim).then(
      (l) => vivo && setRemoto({ chave, dados: l, erro: '' }),
      (e: unknown) => vivo && setRemoto({ chave, dados: [], erro: mensagemDeErro(e) })
    );
    return () => {
      vivo = false;
    };
  }, [chave, valido, isSupabaseConnected]);

  const demo = useMemo<ChamadoRelatorio[] | null>(() => {
    if (isSupabaseConnected) return null;
    const prazos = prazosEfetivos(settings.sla);
    const emailDe = new Map(employees.map((e) => [e.id, e.email?.toLowerCase()]));
    return tickets
      .filter((t) => t.dataCriacao.slice(0, 10) >= datas.inicio && t.dataCriacao.slice(0, 10) <= datas.fim)
      .map((t) => ({
        id: t.id,
        codigo: t.codigo,
        titulo: t.titulo,
        empresaId: atual?.id || 'demo',
        empresaNome: atual?.nome || settings.nomeFantasia || 'Empresa',
        tipo: t.tipo,
        categoria: t.categoria,
        prioridade: t.prioridade,
        status: t.status,
        dataCriacao: t.dataCriacao,
        primeiraRespostaEm: t.primeiraRespostaEm,
        resolvidoEm: t.resolucao?.resolvidoEm || t.dataResolucao,
        tecnicoNome: t.tecnicoResponsavelNome,
        tecnicoEmail: t.tecnicoResponsavelId ? emailDe.get(t.tecnicoResponsavelId) : undefined,
        avaliacao: t.avaliacao?.nota,
        reaberturas: t.reaberturas || 0,
        prazos,
        eventos: [],
      }));
  }, [isSupabaseConnected, tickets, settings.sla, settings.nomeFantasia, employees, atual?.id, atual?.nome, datas.inicio, datas.fim]);

  const dados = isSupabaseConnected ? (remoto?.chave === chave ? remoto.dados : valido ? null : []) : demo;
  const erro = isSupabaseConnected && remoto?.chave === chave ? remoto.erro : '';
  return { dados, erro };
}
