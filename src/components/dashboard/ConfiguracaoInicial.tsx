/**
 * Seção 64 · Início › "Configuração inicial: N de 6" (só o Administrador da T.I.).
 * Substitui a tela Implantação: mostra só o que falta, cada item leva à tela certa, e numa
 * linha a contagem de "Completar cadastros" (abre a lista numa janela). Some quando tudo feito.
 */
import React, { useState } from 'react';
import { ChevronRight, ClipboardCheck, ListChecks } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { comAba } from '../../utils/navegacao.ts';
import { pendenciasDeCadastro } from '../../utils/pendenciasCadastro.ts';
import { padraoValido } from '../../utils/patrimonio.ts';
import { Janela } from '../ui/Janela.tsx';
import { CompletarCadastros } from './CompletarCadastros.tsx';

export const ConfiguracaoInicial: React.FC<{ onNavigate: (v: string) => void }> = ({ onNavigate }) => {
  const { settings, departments, employees, assets, fornecedores, licenses, contratos, currentRole } = useApp();
  const [cadastrosAbertos, setCadastrosAbertos] = useState(false);
  if (currentRole !== 'ti_admin') return null;

  const ativos = employees.filter((e) => e.status !== 'desligado');
  const itens: { titulo: string; detalhe: string; feito: boolean; ir: string }[] = [
    {
      titulo: 'Dados da empresa',
      detalhe: 'Razão social e CNPJ',
      feito: !!(settings.razaoSocial?.trim() && settings.cnpj?.trim()),
      ir: comAba('settings', 'empresa'),
    },
    { titulo: 'Padrão da tag', detalhe: 'Prefixo e dígitos do patrimônio', feito: padraoValido(settings.padraoTag), ir: comAba('settings', 'patrimonio') },
    { titulo: 'Setores', detalhe: 'Usados no cadastro de pessoas', feito: departments.filter((d) => d.ativo).length > 1, ir: comAba('settings', 'setores') },
    // Mesmo critério da antiga Implantação (documento salvo) ou o texto do termo preenchido
    {
      titulo: 'Termos',
      detalhe: 'Código, versão e texto do termo de entrega',
      feito: !!settings.docEntrega || !!settings.textoTermoEntrega?.trim(),
      ir: comAba('settings', 'documentos'),
    },
    {
      titulo: 'Equipe',
      detalhe: 'Suporte, RH ou Compras com perfil no sistema',
      feito: ativos.some((e) => e.role === 'ti_suporte' || e.role === 'rh' || e.role === 'compras') || ativos.filter((e) => e.role === 'ti_admin').length > 1,
      ir: 'pessoas_acessos',
    },
    {
      titulo: 'Primeiro cadastro',
      detalhe: 'Um colaborador ou um equipamento',
      feito: ativos.some((e) => (e.role || 'colaborador') === 'colaborador') || assets.length > 0,
      ir: 'collaborators',
    },
  ];
  const feitos = itens.filter((i) => i.feito).length;
  const cadastros = pendenciasDeCadastro({ fornecedores, licencas: licenses, contratos, ativos: assets, pessoas: employees }).reduce(
    (s, g) => s + g.itens.length,
    0
  );
  // so configuracoes basicas: concluidas as 6, o cartao some (pendencias de cadastro tem lugar proprio)
  if (feitos === itens.length) return null;
  const faltam = itens.filter((i) => !i.feito);

  return (
    <section className="cartao px-3 py-2.5" aria-labelledby="inicio-configuracao">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h2 id="inicio-configuracao" className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <ListChecks className="ico-sm text-slate-500" aria-hidden="true" />
          Configuração inicial: {feitos} de {itens.length}
        </h2>
        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
          <div className="h-full rounded-full bg-slate-500" style={{ width: `${(feitos / itens.length) * 100}%` }} />
        </div>
        <ul className="flex flex-wrap items-center gap-1">
          {faltam.map((i) => (
            <li key={i.titulo}>
              <button
                type="button"
                onClick={() => onNavigate(i.ir)}
                title={i.detalhe}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-sm text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
              >
                {i.titulo}
                <ChevronRight className="ico-sm text-slate-400" aria-hidden="true" />
              </button>
            </li>
          ))}
          {cadastros > 0 && (
            <li>
              <button
                type="button"
                onClick={() => setCadastrosAbertos(true)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-sm text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
              >
                <ClipboardCheck className="ico-sm text-amber-600" aria-hidden="true" />
                Completar cadastros ({cadastros})
              </button>
            </li>
          )}
        </ul>
      </div>
      {cadastrosAbertos && (
        <Janela titulo="Completar cadastros" subtitulo="Cada item abre a ficha para completar os dados principais" icone={<ClipboardCheck />} tamanho="g" onFechar={() => setCadastrosAbertos(false)}>
          <CompletarCadastros naTela />
        </Janela>
      )}
    </section>
  );
};
