/**
 * Seção 30 · Landing page do Nexus (/). Pública, leve (não carrega o sistema), tema claro ou
 * escuro (escolha guardada neste navegador; sem escolha, segue o sistema operacional) e
 * "Entrar" levando a /app/. Visual em visual.css e desenhos.tsx (seção 73). O formulário de contato grava a dúvida
 * pela API do banco (tabela contatos_site: qualquer um envia, só o administrador lê).
 */
import React, { useEffect, useState } from 'react';
import { LogIn, Menu, Moon, Sun, X } from 'lucide-react';

import { LoginRapido } from './LoginRapido.tsx';
import { Planos } from './Planos.tsx';
import { Faq } from './Faq.tsx';
import { Funcionalidades } from './Funcionalidades.tsx';
import { Rodape } from './Rodape.tsx';
import { Arte, Ic, Marca, type NomeDesenho, type NomeIcone } from './desenhos.tsx';
import { VERSAO_TERMOS } from './publico.ts';
import { cnpjValido } from '../utils/mascaras.ts';
import { CampoMascara } from '../components/ui/Campos.tsx';
import { CHAVE_TEMA_SITE, temaDoSite } from '../utils/tema.ts';

const URL_BANCO = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const CHAVE_PUBLICA = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
// 22/12: a chave e a regra ficam em utils/tema.ts (o login do /app usa o mesmo tema do site)
const CHAVE_TEMA = CHAVE_TEMA_SITE;

type Tema = 'claro' | 'escuro';
export const temaInicialLanding = (): Tema => temaDoSite();

export const LogoNexus: React.FC<{ className?: string; textoBranco?: boolean }> = ({ className = 'h-9 w-auto', textoBranco }) => (
  <svg viewBox="0 0 520 160" className={className} role="img" aria-label="Nexus">
    <polygon points="80,22 126,48.5 126,101.5 80,128 34,101.5 34,48.5" fill="none" stroke="#2563eb" strokeWidth="7" strokeLinejoin="round" />
    <line x1="80" y1="75" x2="80" y2="36" stroke="#2563eb" strokeWidth="6" strokeLinecap="round" />
    <line x1="80" y1="75" x2="113" y2="94" stroke="#2563eb" strokeWidth="6" strokeLinecap="round" />
    <line x1="80" y1="75" x2="47" y2="94" stroke="#2563eb" strokeWidth="6" strokeLinecap="round" />
    <circle cx="80" cy="75" r="14" fill="#14b8a6" />
    <circle cx="80" cy="36" r="9" fill="#2563eb" />
    <circle cx="113" cy="94" r="9" fill="#2563eb" />
    <circle cx="47" cy="94" r="9" fill="#2563eb" />
    <text x="160" y="100" fontFamily="Plus Jakarta Sans, Segoe UI, Arial, sans-serif" fontSize="72" fontWeight="700" className={textoBranco ? 'fill-white' : 'fill-slate-900 dark:fill-white'} letterSpacing="-1">
      nexus
    </text>
  </svg>
);

/** Revela os blocos ao rolar (uma vez) */
function useRevelar() {
  useEffect(() => {
    const itens = document.querySelectorAll('.revelar');
    if (!('IntersectionObserver' in window)) {
      itens.forEach((el) => el.classList.add('visivel'));
      return;
    }
    const obs = new IntersectionObserver(
      (entradas) =>
        entradas.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('visivel');
            obs.unobserve(e.target);
          }
        }),
      { threshold: 0.05 }
    );
    itens.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, []);
}

const PROBLEMAS: { icone: NomeIcone; titulo: string; texto: string; solucao: string }[] = [
  { icone: 'note', titulo: 'Quem está com o quê?', texto: 'Inventário em planilha, sem histórico de entrega e devolução.', solucao: 'Cada equipamento com responsável, QR Code e termo assinado.' },
  { icone: 'chave', titulo: 'Licença paga sem uso?', texto: 'Assentos sobrando e ninguém sabe quanto custam por mês.', solucao: 'Assentos livres à vista e custo por software e por pessoa.' },
  { icone: 'doc', titulo: 'O contrato renovou sozinho?', texto: 'O prazo para cancelar passou e ninguém foi avisado.', solucao: 'Aviso antes do vencimento e do prazo de cancelamento.' },
  { icone: 'lista', titulo: 'Desligamento esquecido?', texto: 'Acesso aberto e notebook não devolvido depois que a pessoa saiu.', solucao: 'Checklist do RH à T.I. que recolhe tudo e bloqueia o acesso.' },
  { icone: 'ticket', titulo: 'Chamado perdido no WhatsApp?', texto: 'Pedido sem registro, sem prazo e sem quem respondeu.', solucao: 'Chamados com prazo, conversa e histórico de cada atendimento.' },
  { icone: 'barras', titulo: 'Fechamento sem números?', texto: 'O financeiro pede o valor do inventário e ninguém sabe.', solucao: 'Custos com nota fiscal, projeção e valor do inventário prontos.' },
];

const FATOS: [NomeIcone, string, string][] = [
  ['importar', 'Importa licenças', 'do Microsoft 365 e do Google Workspace'],
  ['qr', 'Patrimônio com QR Code', 'conferência pelo celular'],
  ['doc', 'Excel e PDF', 'relatórios prontos para exportar'],
  ['predio', 'Uma ou várias empresas', 'tudo com um login só'],
];

const NA_FICHA: [NomeIcone, string, string][] = [
  ['note', 'Notebook Dell · PAT-1055', 'Termo assinado'],
  ['chave', 'Microsoft 365 Business', 'Assento em uso'],
  ['fone', 'Linha (11) 9 8765-0000', 'Com a pessoa'],
  ['ticket', 'Chamado do monitor', 'No prazo'],
];

const VIDA: [NomeIcone, string, string][] = [
  ['carrinho', 'Pedido', 'o setor pede e o gestor aprova'],
  ['doc', 'Compra', 'com cotação e nota fiscal'],
  ['qr', 'Inventário', 'recebe patrimônio e QR Code'],
  ['pessoa', 'Entrega', 'a pessoa assina o termo'],
  ['ticket', 'Suporte', 'chamados ficam no histórico'],
  ['caixa', 'Devolução', 'volta ao estoque no desligamento'],
];

const MODULOS: { desenho: NomeDesenho; titulo: string; texto: string; liga: string }[] = [
  { desenho: 'patrimonio', titulo: 'Equipamentos', texto: 'Inventário com QR Code, custódia, garantia, manutenções e conferência física pelo celular.', liga: 'Pessoas · Chamados · Compras' },
  { desenho: 'acessos', titulo: 'Softwares e licenças', texto: 'Assentos em uso e livres, renovações e importação do Microsoft 365 e do Google Workspace.', liga: 'Pessoas · Contratos · Custos' },
  { desenho: 'chamados', titulo: 'Chamados', texto: 'Prazo em horário comercial, conversa com o colaborador, nota interna e avaliação.', liga: 'Equipamentos · Pessoas' },
  { desenho: 'pessoas', titulo: 'Admissão e desligamento', texto: 'Checklist do RH à T.I.: contas, equipamentos, termo e devolução, com registro de quem fez.', liga: 'Pessoas · Equipamentos · Licenças' },
  { desenho: 'rede', titulo: 'Monitoramento e acesso remoto', texto: 'Máquinas online e offline, alertas com regras para não virar ruído e acesso remoto integrado (com servidor próprio da sua T.I.); o alerta grave abre o chamado.', liga: 'Equipamentos · Chamados' },
  { desenho: 'custos', titulo: 'Custos da T.I.', texto: 'Gastos com nota fiscal, orçamento por setor, projeção e valor do inventário para a contabilidade.', liga: 'Compras · Contratos · Licenças' },
];

const MAIS: [NomeIcone, string, string][] = [
  ['doc', 'Fornecedores e contratos', 'vigência, prazo para cancelar, reajuste e faturas previstas'],
  ['carrinho', 'Pedidos de compra', 'cotação, aprovação do gestor, nota fiscal e recebimento'],
  ['pessoas', 'Pessoas', 'ficha 360, termos assinados e custo do que está com cada uma'],
  ['predio', 'Várias empresas', 'cada empresa isolada, todas com um login só'],
];

const PASSOS: { icone: NomeIcone; titulo: string; texto: string }[] = [
  { icone: 'importar', titulo: 'Traga o que já existe', texto: 'Importe as licenças do Microsoft 365 e do Google e cadastre fornecedores, contratos e equipamentos com atalhos.' },
  { icone: 'pessoas', titulo: 'Ligue às pessoas', texto: 'Entregue equipamentos, atribua licenças e linhas pela ficha de cada pessoa, com termo e histórico.' },
  { icone: 'sino', titulo: 'Receba os avisos', texto: 'Faturas, vencimentos, prazos de chamado e pendências aparecem como aviso no sistema, com o custo de cada coisa.' },
];

const PUBLICOS: { icone: NomeIcone; titulo: string; texto: string; itens: string[] }[] = [
  { icone: 'predio', titulo: 'Empresas com T.I. própria', texto: 'De 10 a algumas centenas de pessoas, com RH e Compras no mesmo fluxo e o número certo para o financeiro.', itens: ['Comece pelo inventário que você já tem', 'Termo assinado em cada entrega', 'Custo da T.I. por setor e do que está com cada pessoa'] },
  { icone: 'pessoas', titulo: 'Prestadoras de serviço de T.I.', texto: 'Suporte terceirizado, outsourcing e consultorias, com cada cliente numa empresa separada.', itens: ['Troque de cliente no topo da tela', 'Chamados com prazo para provar o atendimento', 'Relatório de inventário e custos para entregar ao cliente'] },
  { icone: 'rede', titulo: 'Grupos e holdings', texto: 'Várias empresas do mesmo dono com uma T.I. central e dados isolados.', itens: ['Um login para todas as empresas', 'Dados de cada empresa separados', 'Mesmos processos em todo o grupo'] },
];

const GARANTIAS: [NomeIcone, string, string][] = [
  ['okc', 'Sem cartão', 'e sem falar com vendedor'],
  ['relogio', 'Cerca de um minuto', 'para criar a conta'],
  ['escudo', 'Nada é apagado', 'depois do teste, fica só para leitura até a assinatura'],
];

const SECOES: [string, string, string?][] = [
  ['#modulos', 'Módulos'],
  ['#funcionalidades', 'Por dentro'],
  ['#como-funciona', 'Como funciona', 'opcional'],
  ['/guia', 'Guia rápido', 'opcional'],
  ['#planos', 'Planos'],
  ['#contato', 'Contato', 'opcional'],
];

const Seta = () => (
  <span className="seta" aria-hidden="true">
    →
  </span>
);

const Titulo: React.FC<{ etiqueta: string; apoio?: string; children: React.ReactNode }> = ({ etiqueta, apoio, children }) => (
  <div className="revelar">
    <p className="etiqueta">{etiqueta}</p>
    <h2 className="grande">{children}</h2>
    {apoio && <p className="apoio">{apoio}</p>}
  </div>
);

const Sucesso: React.FC<{ titulo: string; children: React.ReactNode }> = ({ titulo, children }) => (
  <div className="sucesso" role="status">
    <Ic n="okc" />
    <div>
      <b>{titulo}</b>
      <p>{children}</p>
    </div>
  </div>
);

const Contato: React.FC = () => {
  const [d, setD] = useState({ nome: '', empresa: '', email: '', telefone: '', mensagem: '', site: '' });
  const [estado, setEstado] = useState<'livre' | 'enviando' | 'ok' | 'erro'>('livre');
  const [erro, setErro] = useState('');
  const set = (k: keyof typeof d) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setD((p) => ({ ...p, [k]: e.target.value }));

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    // Campo escondido preenchido = robô
    if (d.site) return setEstado('ok');
    if (d.nome.trim().length < 2 || !/^\S+@\S+\.\S+$/.test(d.email.trim())) return setErro('Informe seu nome e um e-mail válido.');
    if (!URL_BANCO || !CHAVE_PUBLICA) return setErro('Envio indisponível agora. Tente novamente mais tarde.');
    setErro('');
    setEstado('enviando');
    try {
      const r = await fetch(`${URL_BANCO}/rest/v1/contatos_site`, {
        method: 'POST',
        headers: { apikey: CHAVE_PUBLICA, Authorization: `Bearer ${CHAVE_PUBLICA}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({
          nome: d.nome.trim(),
          empresa: d.empresa.trim() || null,
          email: d.email.trim().toLowerCase(),
          telefone: d.telefone.trim() || null,
          mensagem: d.mensagem.trim() || null,
        }),
      });
      if (!r.ok) throw new Error(String(r.status));
      setEstado('ok');
    } catch {
      setEstado('erro');
      setErro('Não foi possível enviar agora. Tente de novo em instantes.');
    }
  };

  if (estado === 'ok')
    return <Sucesso titulo="Recebemos sua mensagem.">Vamos responder pelo e-mail que você informou.</Sucesso>;

  return (
    <form onSubmit={enviar} className="formulario" noValidate>
      <label className="rotulo">
        Nome *
        <input value={d.nome} onChange={set('nome')} required className="campo" autoComplete="name" />
      </label>
      <label className="rotulo">
        Empresa
        <input value={d.empresa} onChange={set('empresa')} className="campo" autoComplete="organization" />
      </label>
      <label className="rotulo">
        E-mail *
        <input type="email" value={d.email} onChange={set('email')} required className="campo" autoComplete="email" />
      </label>
      <label className="rotulo">
        Telefone
        <CampoMascara tipo="telefone" value={d.telefone} onChange={(v) => setD((p) => ({ ...p, telefone: v }))} className="campo" autoComplete="tel" />
      </label>
      <label className="rotulo toda">
        Conte um pouco (quantas pessoas, se cuida da T.I. de outras empresas…)
        <textarea value={d.mensagem} onChange={set('mensagem')} rows={3} maxLength={2000} className="campo" />
      </label>
      <input value={d.site} onChange={set('site')} tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      {erro && <p className="erro toda" role="alert">{erro}</p>}
      <div className="toda">
        <button
          type="submit"
          disabled={estado === 'enviando'}
          className="botao cheio"
        >
          {estado === 'enviando' ? 'Enviando…' : 'Enviar dúvida'} <Seta />
        </button>
        <p className="miudo">Usamos seus dados só para responder este contato.</p>
      </div>
    </form>
  );
};

/** 13.4: teste grátis de 14 dias. A função de servidor cria a conta, a empresa e o login; a senha é definida pelo e-mail */
const TesteGratis: React.FC = () => {
  const [d, setD] = useState({ nome: '', empresa: '', email: '', cnpj: '', telefone: '', site: '' });
  const [aceite, setAceite] = useState(false);
  const [estado, setEstado] = useState<'livre' | 'enviando' | 'ok'>('livre');
  const [erro, setErro] = useState('');
  const set = (k: keyof typeof d) => (e: React.ChangeEvent<HTMLInputElement>) => setD((p) => ({ ...p, [k]: e.target.value }));

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (d.site) return setEstado('ok');
    if (d.nome.trim().length < 2 || !d.empresa.trim() || !/^\S+@\S+\.\S+$/.test(d.email.trim())) return setErro('Informe seu nome, o nome da empresa e um e-mail válido.');
    if (d.cnpj.trim() && !cnpjValido(d.cnpj)) return setErro('CNPJ inválido: confira os 14 números.');
    if (!aceite) return setErro('Para criar a conta, aceite os Termos de uso e a Política de privacidade.');
    if (!URL_BANCO || !CHAVE_PUBLICA) return setErro('Cadastro indisponível agora. Tente novamente mais tarde.');
    setErro('');
    setEstado('enviando');
    try {
      const r = await fetch(`${URL_BANCO}/functions/v1/cadastrar-conta`, {
        method: 'POST',
        headers: { apikey: CHAVE_PUBLICA, Authorization: `Bearer ${CHAVE_PUBLICA}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome: d.nome.trim(),
          empresa: d.empresa.trim(),
          email: d.email.trim().toLowerCase(),
          cnpj: d.cnpj.trim() || null,
          telefone: d.telefone.trim() || null,
          site: d.site,
          aceite_termos: VERSAO_TERMOS,
        }),
      });
      const corpo = (await r.json().catch(() => ({}))) as { erro?: string };
      if (!r.ok) throw new Error(corpo.erro || 'Não foi possível criar a conta agora. Tente de novo em instantes.');
      setEstado('ok');
    } catch (err) {
      setEstado('livre');
      setErro(err instanceof Error && err.message !== 'Failed to fetch' ? err.message : 'Não foi possível criar a conta agora. Tente de novo em instantes.');
    }
  };

  if (estado === 'ok')
    return (
      <Sucesso titulo="Conta criada. Confira seu e-mail.">
        Mandamos um link para {d.email.trim() || 'você'} definir a senha. Depois disso você entra direto no Nexus, com 14 dias para testar tudo.
      </Sucesso>
    );

  return (
    <form onSubmit={enviar} className="formulario" noValidate>
      <label className="rotulo">
        Seu nome *
        <input value={d.nome} onChange={set('nome')} required className="campo" autoComplete="name" />
      </label>
      <label className="rotulo">
        E-mail de trabalho *
        <input type="email" value={d.email} onChange={set('email')} required className="campo" autoComplete="email" />
      </label>
      <label className="rotulo">
        Empresa *
        <input value={d.empresa} onChange={set('empresa')} required className="campo" autoComplete="organization" />
      </label>
      <label className="rotulo">
        CNPJ (opcional)
        <CampoMascara tipo="cnpj" value={d.cnpj} onChange={(v) => setD((p) => ({ ...p, cnpj: v }))} className="campo" />
      </label>
      <label className="rotulo">
        Telefone (opcional)
        <CampoMascara tipo="telefone" value={d.telefone} onChange={(v) => setD((p) => ({ ...p, telefone: v }))} className="campo" autoComplete="tel" />
      </label>
      <input value={d.site} onChange={set('site')} tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      <label className="aceite toda">
        <input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} required />
        <span>
          Li e aceito os{' '}
          <a href="/termos" target="_blank" rel="noopener">
            Termos de uso
          </a>{' '}
          (com o{' '}
          <a href="/dpa" target="_blank" rel="noopener">
            Acordo de tratamento de dados
          </a>
          ) e a{' '}
          <a href="/privacidade" target="_blank" rel="noopener">
            Política de privacidade
          </a>
          . *
        </span>
      </label>
      {erro && <p className="erro toda" role="alert">{erro}</p>}
      <div className="toda">
        <button
          type="submit"
          disabled={estado === 'enviando'}
          className="botao cheio"
        >
          {estado === 'enviando' ? 'Criando sua conta…' : 'Começar teste grátis'} <Seta />
        </button>
        <p className="miudo">14 dias grátis, sem cartão. Depois do teste, os dados ficam guardados e o sistema fica só para leitura até a assinatura.</p>
      </div>
    </form>
  );
};

export const Landing: React.FC = () => {
  const [tema, setTema] = useState<Tema>(() => (document.documentElement.classList.contains('dark') ? 'escuro' : 'claro'));
  useRevelar();
  // Login por cima da página (o código do login só carrega ao abrir)
  const [login, setLogin] = useState(() => window.location.hash === '#entrar');
  const [menuAberto, setMenuAberto] = useState(false);
  const alternarTema = () => {
    const novo: Tema = tema === 'escuro' ? 'claro' : 'escuro';
    setTema(novo);
    document.documentElement.classList.toggle('dark', novo === 'escuro');
    try {
      localStorage.setItem(CHAVE_TEMA, novo);
    } catch {
      // sem armazenamento: vale só nesta visita
    }
  };

  const botaoTema = (
    <button type="button" onClick={alternarTema} className="redondo" aria-label={tema === 'escuro' ? 'Usar tema claro' : 'Usar tema escuro'} title={tema === 'escuro' ? 'Tema claro' : 'Tema escuro'}>
      {tema === 'escuro' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
    </button>
  );
  return (
    <>
      <div className="lp pagina">
        <header className="topo">
          <div className="miolo">
            <a href="/" aria-label="Nexus — início">
              <Marca />
            </a>
            <nav aria-label="Principal" className="itens">
              {SECOES.map(([href, rotulo, classe]) => (
                <a key={href} href={href} className={classe}>
                  {rotulo}
                </a>
              ))}
            </nav>
            <button type="button" onClick={() => setLogin(true)} className="botao menor entrar">
              <LogIn className="h-4 w-4" /> Entrar
            </button>
            <a href="#teste-gratis" className="botao cheio menor teste">
              Teste grátis
            </a>
            {botaoTema}
            <button type="button" onClick={() => setMenuAberto((v) => !v)} aria-expanded={menuAberto} aria-label={menuAberto ? 'Fechar menu de seções' : 'Abrir menu de seções'} className="redondo abre-menu">
              {menuAberto ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
          {menuAberto && (
            <nav aria-label="Seções" className="menu-celular">
              {[...SECOES, ['#teste-gratis', 'Teste grátis']].map(([href, rotulo]) => (
                <a key={href} href={href} onClick={() => setMenuAberto(false)}>
                  {rotulo}
                </a>
              ))}
            </nav>
          )}
        </header>

        <main>
          <section className="abertura">
            <div className="miolo">
              <div className="revelar">
                <p className="publico">Para T.I. enxuta, RH e prestadoras de serviço</p>
                <h1>
                  Saiba onde está cada equipamento, licença e <em>acesso da sua empresa.</em>
                </h1>
                <p className="resumo">
                  O Nexus liga <strong>pessoas, patrimônio, licenças, contratos, chamados e custos</strong> numa ficha só, da admissão à devolução do notebook, com a
                  T.I. e o RH vendo a mesma informação.
                </p>
                <p className="assina">
                  <b>14 dias grátis</b> · Sem cartão. Sem falar com vendedor.
                </p>
                <div className="botoes">
                  <a href="#teste-gratis" className="botao cheio">
                    Começar teste grátis <Seta />
                  </a>
                  <a href="#contato" className="botao">
                    Tirar uma dúvida
                  </a>
                </div>
              </div>
              <Arte n="painel" className="revelar" rotulo="Uma pessoa no centro, ligada a equipamento, licença, contrato, custo, chamado e linha" />
            </div>
          </section>

          <div className="fatos f-base">
            <ul className="miolo quatro">
              {FATOS.map(([icone, titulo, texto]) => (
                <li key={titulo}>
                  <Ic n={icone} />
                  <div>
                    <b>{titulo}</b>
                    <p>{texto}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <section className="secao f-tom">
            <div className="miolo">
              <div className="avisa">
                <Titulo etiqueta="O que o Nexus resolve" apoio="Contrato, licença, garantia e prazo de chamado ficam à vista da T.I. e do RH, com tempo para agir.">
                  Antes de virar prejuízo, <em>o Nexus avisa.</em>
                </Titulo>
                <Arte n="aviso" className="revelar" rotulo="Calendário com aviso no dia 10 para um contrato que vence no dia 27" />
              </div>
              <div className="tres">
                {PROBLEMAS.map((p) => (
                  <div key={p.titulo} className="cartao revelar">
                    <span className="hex">
                      <Ic n={p.icone} />
                    </span>
                    <h3>{p.titulo}</h3>
                    <p>{p.texto}</p>
                    <p className="bom">
                      <Ic n="ok" pequeno /> {p.solucao}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="secao f-base">
            <div className="miolo">
              <div className="painel ficha revelar">
                <div>
                  <p className="etiqueta">Ficha 360 de cada pessoa</p>
                  <h2 className="grande">
                    Abra uma pessoa e veja <em>tudo o que está com ela.</em>
                  </h2>
                  <p className="apoio">Entregue equipamento e atribua licença sem sair da ficha. O termo é gerado e assinado no sistema, e o desligamento recolhe tudo, passo a passo.</p>
                  <div className="botoes">
                    <a href="#teste-gratis" className="botao cheio">
                      Testar com os meus dados <Seta />
                    </a>
                  </div>
                </div>
                <div className="pessoa">
                  <div className="quem">
                    <span className="hex">AS</span>
                    <div>
                      <b>Ana Souza</b>
                      <small>Analista financeira · Financeiro</small>
                    </div>
                    <span className="ativa">Ativa</span>
                  </div>
                  <ul>
                    {NA_FICHA.map(([icone, item, situacao]) => (
                      <li key={item}>
                        <Ic n={icone} /> {item} <span>{situacao}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="custo">
                    Custo mensal do que está com ela <b>R$ 412,50</b>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section id="modulos" className="secao f-tom">
            <div className="miolo">
              <Titulo etiqueta="Módulos" apoio="O contrato gera a fatura prevista, a admissão entrega o notebook e o desligamento libera a licença. É essa ligação que a planilha não faz.">
                Um cadastro <em>alimenta o outro.</em>
              </Titulo>
              <div className="painel vida revelar">
                <div className="cabeca">
                  <h3>A vida de um notebook no Nexus</h3>
                  <p>PAT-1042 · cada etapa alimenta a próxima</p>
                </div>
                <ol>
                  {VIDA.map(([icone, titulo, texto]) => (
                    <li key={titulo}>
                      <span className="hex">
                        <i>
                          <Ic n={icone} />
                        </i>
                      </span>
                      <b>{titulo}</b>
                      <p>{texto}</p>
                    </li>
                  ))}
                </ol>
              </div>
              <div className="modulos">
                {MODULOS.map((m) => (
                  <article key={m.titulo} className="modulo revelar">
                    <Arte n={m.desenho} />
                    <h3>{m.titulo}</h3>
                    <p>{m.texto}</p>
                    <span className="liga">Liga com {m.liga}</span>
                  </article>
                ))}
              </div>
              <ul className="mais quatro">
                {MAIS.map(([icone, titulo, texto]) => (
                  <li key={titulo}>
                    <Ic n={icone} />
                    <div>
                      <b>{titulo}</b>
                      <p>{texto}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <Funcionalidades />

          <section id="como-funciona" className="secao f-tom">
            <div className="miolo">
              <Titulo etiqueta="Como começar" apoio="Três passos, sem parar a rotina da equipe.">
                Comece pelo que já tem. <em>Os avisos vêm depois.</em>
              </Titulo>
              <ol className="tres em-coluna">
                {PASSOS.map((p, i) => (
                  <li key={p.titulo} className="cartao passo revelar">
                    <div className="cima">
                      <span className="hex">{i + 1}</span>
                      <Ic n={p.icone} />
                    </div>
                    <h3>{p.titulo}</h3>
                    <p>{p.texto}</p>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          <section className="secao f-base">
            <div className="miolo">
              <Titulo etiqueta="Para quem é" apoio="Da equipe de uma pessoa só à prestadora que cuida da T.I. de vários clientes.">
                Feito para quem cuida da T.I., <em>sozinho ou para várias empresas.</em>
              </Titulo>
              <div className="tres em-coluna">
                {PUBLICOS.map((c) => (
                  <div key={c.titulo} className="painel grupo revelar">
                    <span className="hex">
                      <Ic n={c.icone} />
                    </span>
                    <h3>{c.titulo}</h3>
                    <p>{c.texto}</p>
                    <ul className="marcas">
                      {c.itens.map((x) => (
                        <li key={x}>
                          <Ic n="ok" pequeno /> {x}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Seção 47: planos */}
          <section id="planos" className="secao planos">
            <div className="miolo">
              <Titulo etiqueta="Planos" apoio="Sem divisão por funcionalidade, com preço por pessoa gerenciada. Um plano é para quem cuida de uma empresa só; o outro reúne várias empresas ou clientes na mesma conta.">
                Sistema completo <em>nos dois planos.</em>
              </Titulo>
              <Planos />
            </div>
          </section>

          {/* 13.4: teste grátis */}
          <section id="teste-gratis" className="secao f-tom">
            <div className="miolo conversa">
              <div>
                <Titulo etiqueta="Teste grátis" apoio="Crie sua conta e use o Nexus completo com os seus dados.">
                  Comece seu teste grátis <em>de 14 dias.</em>
                </Titulo>
                <ul className="garantias">
                  {GARANTIAS.map(([icone, titulo, texto]) => (
                    <li key={titulo}>
                      <Ic n={icone} />
                      <span>
                        <b>{titulo}</b> · {texto}
                      </span>
                    </li>
                  ))}
                </ul>
                <Arte n="teste" rotulo="Quatorze dias de teste, da criação da conta à decisão" />
              </div>
              <TesteGratis />
            </div>
          </section>

          {/* Seção 47: perguntas frequentes */}
          <section id="perguntas" className="secao f-base">
            <div className="miolo">
              <Titulo etiqueta="Perguntas frequentes">
                Dúvidas comuns, <em>respostas claras.</em>
              </Titulo>
              <Faq />
            </div>
          </section>

          <section id="contato" className="secao f-tom">
            <div className="miolo conversa">
              <Titulo etiqueta="Contato" apoio="Tire sua dúvida por aqui, ou comece direto pelo teste grátis, sem precisar falar com a gente.">
                Prefere <em>conversar antes?</em>
              </Titulo>
              <Contato />
            </div>
          </section>
        </main>
      </div>
      <Rodape />
      {login && <LoginRapido onFechar={() => setLogin(false)} />}
    </>
  );
};
