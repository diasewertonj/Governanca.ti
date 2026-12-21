/**
 * Lote 3 (item 1) · Patrimônio e contábil: uma tela, três abas, reusando as telas
 * que existiam — nenhum número é recalculado aqui.
 * - Inventário: Imobilizado (móveis e equipamentos que não são de T.I., com cadastro)
 *   e Equipamentos de T.I. (consulta contábil, só leitura), item a item.
 * - Valor contábil: valor do inventário (investido, imobilizado × despesa,
 *   adquiridos e baixados no ano).
 * - Relatório para contabilidade: relatório do período (resumo por grupo,
 *   movimento e pendências), com Excel e PDF.
 * Quem vê cada recorte é exatamente quem via a tela antiga (recortesPatrimonio).
 */
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { ABAS_PATRIMONIO, recortesPatrimonio, type AbaPatrimonio } from '../../utils/navegacao.ts';
import { CabecalhoTela } from '../ui/Tela.tsx';
import { Abas } from '../ui/Abas.tsx';
import { ImobilizadoView } from './ImobilizadoView.tsx';
import { ContabilTiView } from './ContabilTiView.tsx';
import { RelatorioContabilView } from './RelatorioContabilView.tsx';
import { ValorInventarioView } from '../custos/CustosViews.tsx';

const ROTULO_ABA: Record<AbaPatrimonio, string> = {
  inventario: 'Inventário',
  'valor-contabil': 'Valor contábil',
  'relatorio-contabilidade': 'Relatório para contabilidade',
};

export const PatrimonioContabilView: React.FC<{ abaInicial?: string }> = ({ abaInicial }) => {
  const { currentRole, souAdminDaConta } = useApp();
  const recortes = recortesPatrimonio(currentRole, { adminConta: souAdminDaConta });
  const [aba, setAba] = useState<AbaPatrimonio>(ABAS_PATRIMONIO.includes(abaInicial as AbaPatrimonio) ? (abaInicial as AbaPatrimonio) : 'inventario');

  return (
    <div className="space-y-3">
      <CabecalhoTela
        titulo="Patrimônio e contábil"
        subtitulo="Uma tela, três recortes do mesmo patrimônio: o inventário item a item, o valor e o relatório para a contabilidade"
        abas={
          <Abas<AbaPatrimonio>
            rotulo="Recortes do patrimônio"
            itens={ABAS_PATRIMONIO.map((id) => ({ id, rotulo: ROTULO_ABA[id] }))}
            ativa={aba}
            onMudar={setAba}
          />
        }
      />
      {aba === 'inventario' && (
        <>
          {recortes.imobilizado && <ImobilizadoView />}
          {recortes.equipamentosTi && <ContabilTiView />}
        </>
      )}
      {aba === 'valor-contabil' && recortes.valorInventario && <ValorInventarioView />}
      {aba === 'relatorio-contabilidade' && recortes.relatorio && <RelatorioContabilView />}
    </div>
  );
};
