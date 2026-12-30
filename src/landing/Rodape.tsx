/**
 * Seção 47 · Rodapé da landing e das páginas legais: links legais, contato e o aviso de
 * armazenamento no navegador (sem banner: só itens necessários, sem rastreamento).
 */
import React from 'react';
import { Marca } from './desenhos.tsx';

const SECOES: [string, string][] = [
  ['/#modulos', 'Módulos'],
  ['/#funcionalidades', 'Por dentro'],
  ['/#planos', 'Planos'],
  ['/#perguntas', 'Perguntas frequentes'],
  ['/#contato', 'Contato'],
];
const DOCUMENTOS: [string, string][] = [
  ['/guia', 'Guia rápido'],
  ['/termos', 'Termos de uso'],
  ['/privacidade', 'Política de privacidade'],
  ['/dpa', 'Acordo de tratamento de dados'],
];

const Coluna: React.FC<{ titulo: string; links: [string, string][] }> = ({ titulo, links }) => (
  <nav aria-label={titulo}>
    <h2>{titulo}</h2>
    {links.map(([href, rotulo]) => (
      <a key={href} href={href}>
        {rotulo}
      </a>
    ))}
  </nav>
);

export const Rodape: React.FC = () => (
  <footer className="lp rodape">
    <div className="miolo">
      <div className="colunas">
        <div>
          <Marca />
          <p className="lema">Cada pessoa, equipamento e licença no lugar certo.</p>
          <p id="privacidade" className="cookies">
            Este site não usa cookies de publicidade nem de rastreamento: o navegador guarda só a sessão de login e as escolhas de tela, como o tema.{' '}
            <a href="/privacidade">Detalhes na Política de privacidade</a>.
          </p>
        </div>
        <Coluna titulo="Navegação" links={SECOES} />
        <Coluna titulo="Documentos" links={DOCUMENTOS} />
      </div>
      <div className="fim">
        <span>© {new Date().getFullYear()} Nexus</span>
        <a href="/app/">Entrar no sistema</a>
      </div>
    </div>
  </footer>
);
