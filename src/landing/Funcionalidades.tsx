// Telas reais em abas. Prints tirados do modo demonstração (dados fictícios) em public/landing/.
import React, { useRef, useState } from 'react';
import { Ic } from './desenhos.tsx';

const base = import.meta.env.BASE_URL;

const TELAS = [
  { id: 'chamados', aba: 'Chamados', titulo: 'Atendimento com prazo à vista', alt: 'Ficha de um chamado com solicitante, técnico, prazo e item', itens: ['Solicitante, técnico, prazo e equipamento no topo', 'Conversa com o colaborador e notas internas separadas', 'Prazo em horário comercial, com aviso de atraso', 'Relatório do chamado e avaliação do atendimento'] },
  { id: 'equipamentos', aba: 'Equipamentos', titulo: 'Quem está com o quê, sempre', alt: 'Lista de equipamentos com patrimônio e responsável', itens: ['Patrimônio com QR Code e histórico de custódia', 'Garantia, compra e nota fiscal em um lugar', 'Chamados e manutenções de cada item', 'Termo de responsabilidade gerado na entrega'] },
  { id: 'softwares', aba: 'Licenças', titulo: 'Nenhum assento pago à toa', alt: 'Softwares com assentos em uso e livres', itens: ['Assentos em uso e livres de cada licença', 'Aviso antes da renovação', 'Importação do Microsoft 365 e do Google Workspace', 'Custo mensal por software e do que está com cada pessoa'] },
  { id: 'custos', aba: 'Custos', titulo: 'Os números que o financeiro pede', alt: 'Visão geral dos custos da T.I. no ano', itens: ['Gasto do ano com notas fiscais', 'Projeção do ano atual e do seguinte', 'Orçamento por setor', 'Exportações para planilha'] },
  { id: 'valor-inventario', aba: 'Valor do inventário', titulo: 'Pronto para a contabilidade', alt: 'Valor do inventário com adquiridos e baixados no ano', itens: ['Valor total do que a T.I. tem', 'Adquiridos e baixados no ano', 'Separação entre imobilizado e despesa', 'Exportação para enviar à contabilidade'] },
];

const EXTRAS = ['Perfis de acesso por função', 'Notificações em tempo real', 'Modo escuro', 'Funciona no celular', 'LGPD: "Meus dados" para cada pessoa'];

export function Funcionalidades() {
  const [atual, setAtual] = useState(0);
  const abas = useRef<(HTMLButtonElement | null)[]>([]);
  const teclado = (e: React.KeyboardEvent) => {
    const passo = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!passo) return;
    e.preventDefault();
    const novo = (atual + passo + TELAS.length) % TELAS.length;
    setAtual(novo);
    abas.current[novo]?.focus();
  };
  return (
    <section id="funcionalidades" className="secao f-base">
      <div className="miolo">
        <div className="revelar">
          <p className="etiqueta">Por dentro</p>
          <h2 className="grande">
            Veja o Nexus <em>funcionando.</em>
          </h2>
          <p className="apoio">Telas reais do sistema, com dados de exemplo.</p>
        </div>
        <div className="abas" role="tablist" aria-label="Telas do sistema" onKeyDown={teclado}>
          {TELAS.map((t, i) => (
            <button
              key={t.id}
              ref={(el) => {
                abas.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`aba-${t.id}`}
              aria-controls={`tela-${t.id}`}
              aria-selected={i === atual}
              tabIndex={i === atual ? 0 : -1}
              onClick={() => setAtual(i)}
            >
              {t.aba}
            </button>
          ))}
        </div>
        {TELAS.map((t, i) => (
          <div key={t.id} className="dentro" role="tabpanel" id={`tela-${t.id}`} aria-labelledby={`aba-${t.id}`} hidden={i !== atual}>
            <div className="painel">
              <img src={`${base}landing/${t.id}.jpg`} alt={t.alt} width={1920} height={1200} loading="lazy" />
            </div>
            <div className="cartao">
              <h3>{t.titulo}</h3>
              <ul className="marcas">
                {t.itens.map((x) => (
                  <li key={x}>
                    <Ic n="ok" pequeno /> {x}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ))}
        <ul className="extras" aria-label="Também no Nexus">
          {EXTRAS.map((x) => (
            <li key={x}>
              <Ic n="ok" pequeno /> {x}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
