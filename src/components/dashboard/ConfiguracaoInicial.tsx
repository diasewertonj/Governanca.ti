/**
 * Seção 64 · Início › "Configuração inicial: N de M" (Administrador da T.I.).
 * Mostra só o que falta, na ordem lógica (utils/configuracaoInicial.ts),
 * cada item leva à tela certa. Item nascido pronto (setores semeados,
 * termos do modelo, dados vindos do cadastro) não infla a conta: na
 * primeira vez que o administrador vê o cartão, os itens já feitos viram a
 * "base" gravada nas configurações e saem do N de M.
 * "Completar cadastros" tem lugar permanente e discreto nesta faixa (admin
 * e suporte): não some quando a configuração conclui — vira uma linha só,
 * com a contagem. Em empresa zerada não diz "em dia" (não há cadastro).
 */
import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, ClipboardCheck, ListChecks } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import {
  baseDaConfiguracao,
  empresaZerada,
  itensConfiguracaoInicial,
  resumoConfiguracao,
  rotuloCompletarCadastros,
} from '../../utils/configuracaoInicial.ts';
import { pendenciasDeCadastro } from '../../utils/pendenciasCadastro.ts';
import { Janela } from '../ui/Janela.tsx';
import { CompletarCadastros } from './CompletarCadastros.tsx';

export const ConfiguracaoInicial: React.FC<{ onNavigate: (v: string) => void }> = ({ onNavigate }) => {
  const { settings, updateSettings, departments, employees, assets, fornecedores, licenses, contratos, currentRole } = useApp();
  const [cadastrosAbertos, setCadastrosAbertos] = useState(false);
  const isAdmin = currentRole === 'ti_admin';

  const itens = itensConfiguracaoInicial({ settings, departments, employees, assets });
  const base = settings.baseConfiguracaoInicial;

  // Primeira vez do administrador com a coluna no banco: grava a base (o que
  // já nasceu pronto). Espera as pessoas carregarem (o administrador está
  // nelas) para não fotografar a empresa vazia durante a carga. Uma tentativa
  // por empresa nesta tela: se a gravação falhar, não fica tentando em laço.
  const baseTentada = useRef('');
  const chaveEmpresa = `${settings.razaoSocial}|${settings.cnpj}`;
  useEffect(() => {
    if (!isAdmin || base !== null || employees.length === 0) return;
    if (baseTentada.current === chaveEmpresa) return;
    baseTentada.current = chaveEmpresa;
    updateSettings({ baseConfiguracaoInicial: baseDaConfiguracao(itens) });
    // itens muda a cada render; a fotografia é a desta primeira vez
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, base, employees.length, chaveEmpresa]);

  if (!isAdmin && currentRole !== 'ti_suporte') return null;

  const { feitos, total, faltam, concluida } = resumoConfiguracao(itens, base);
  const cadastros = pendenciasDeCadastro({ fornecedores, licencas: licenses, contratos, ativos: assets, pessoas: employees }).reduce(
    (s, g) => s + g.itens.length,
    0
  );
  const zerada = empresaZerada({ employees, assets, fornecedores, licenses, contratos });
  // Lugar permanente de "Completar cadastros": sempre alcançável, mesmo com tudo em dia
  const botaoCadastros = (
    <button
      type="button"
      onClick={() => setCadastrosAbertos(true)}
      title="Cadastros com dados principais faltando (fornecedores, softwares, equipamentos e acessos)"
      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-sm text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
    >
      <ClipboardCheck className={`ico-sm ${cadastros ? 'text-amber-600' : 'text-slate-400'}`} aria-hidden="true" />
      {rotuloCompletarCadastros(cadastros, zerada)}
    </button>
  );
  const janelaCadastros = cadastrosAbertos && (
    <Janela titulo="Completar cadastros" subtitulo="Cada item abre a ficha para completar os dados principais" icone={<ClipboardCheck />} tamanho="g" onFechar={() => setCadastrosAbertos(false)}>
      <CompletarCadastros naTela />
    </Janela>
  );

  // Suporte não vê a configuração inicial, mas mantém o acesso permanente aos cadastros
  if (!isAdmin || concluida)
    return (
      <section className="cartao px-3 py-2.5" aria-label="Completar cadastros">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {isAdmin && (
            <span className="flex items-center gap-2 text-sm text-slate-500">
              <ListChecks className="ico-sm text-slate-400" aria-hidden="true" />
              Configuração inicial concluída
            </span>
          )}
          {botaoCadastros}
        </div>
        {janelaCadastros}
      </section>
    );

  return (
    <section className="cartao px-3 py-2.5" aria-labelledby="inicio-configuracao">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h2 id="inicio-configuracao" className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <ListChecks className="ico-sm text-slate-500" aria-hidden="true" />
          Configuração inicial: {feitos} de {total}
        </h2>
        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
          <div className="h-full rounded-full bg-slate-500" style={{ width: `${total ? (feitos / total) * 100 : 100}%` }} />
        </div>
        <ul className="flex flex-wrap items-center gap-1">
          {faltam.map((i) => (
            <li key={i.chave}>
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
          <li>{botaoCadastros}</li>
        </ul>
      </div>
      {janelaCadastros}
    </section>
  );
};
