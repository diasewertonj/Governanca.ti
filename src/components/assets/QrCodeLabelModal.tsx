import React, { useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import { Asset } from '../../types/index.ts';
import { Printer, Download, ShieldCheck } from 'lucide-react';
import { Janela } from '../ui/Janela.tsx';
import { useApp } from '../../context/AppContext.tsx';
import { plural } from '../../utils/formatters.ts';

/** Uma etiqueta patrimonial (o mesmo adesivo de sempre, 80x45mm na impressão) */
/** Reteste 23/12: a mesma etiqueta serve ao imobilizado (tipo, conteúdo do QR e rodapé próprios) */
interface OpcoesEtiqueta {
  tipo?: string;
  conteudoQr?: string;
  rodape?: string;
}

const EtiquetaQr: React.FC<{ asset: Asset; empresa: string; canvasRef?: React.RefObject<HTMLCanvasElement | null> } & OpcoesEtiqueta> = ({
  asset,
  empresa,
  canvasRef,
  tipo = 'Equipamento',
  conteudoQr,
  rodape = 'Inventário TI · Uso Obrigatório',
}) => {
  const refInterna = useRef<HTMLCanvasElement | null>(null);
  const ref = canvasRef || refInterna;
  const assetUrl = conteudoQr || `${window.location.origin}/app/#asset/${asset.id}`;

  useEffect(() => {
    if (ref.current) {
      QRCode.toCanvas(
        ref.current,
        assetUrl,
        {
          width: 140,
          margin: 1,
          color: {
            dark: '#0f172a',
            light: '#ffffff',
          },
        },
        (error) => {
          if (error) console.error('Erro ao gerar QR Code:', error);
        }
      );
    }
  }, [assetUrl, ref]);

  return (
    <div className="print-label-sticker w-full max-w-sm bg-white border border-slate-300 rounded-lg p-4 shadow-xs">
      <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-200">
        <div className="flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-blue-600" />
          <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
            {empresa} · Patrimônio
          </span>
        </div>
        <span className="font-mono text-sm font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
          {asset.tag}
        </span>
      </div>

      <div className="flex items-center gap-4">
        <div className="shrink-0 bg-white p-1 rounded border border-slate-200">
          <canvas ref={ref} className="w-28 h-28 block" />
        </div>

        <div className="flex-1 min-w-0 space-y-1">
          <div>
            <span className="text-[10px] uppercase font-semibold text-slate-400 block">{tipo}</span>
            <p className="text-xs font-medium text-slate-900 truncate">{asset.nome}</p>
          </div>
          {(asset.marca || asset.modelo) && (
            <div>
              <span className="text-[10px] uppercase font-semibold text-slate-400 block">Marca / Modelo</span>
              <p className="text-xs text-slate-700 truncate">{[asset.marca, asset.modelo].filter(Boolean).join(' ')}</p>
            </div>
          )}
          {asset.serialNumber?.trim() && (
            <div>
              <span className="text-[10px] uppercase font-semibold text-slate-400 block">Número de Série</span>
              <p className="font-mono text-xs text-slate-800 truncate">{asset.serialNumber}</p>
            </div>
          )}
        </div>
      </div>

      <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400">
        <span>{rodape}</span>
        <span className="truncate">Propriedade de {empresa}</span>
      </div>
    </div>
  );
};

const useEmpresaEtiqueta = () => {
  const { settings } = useApp();
  // Nome da empresa das Configurações (antes era fixo "Nexus Corp"/"Nexus Tech")
  return settings.nomeFantasia || settings.razaoSocial || 'Empresa';
};

interface QrCodeLabelModalProps {
  asset: Asset;
  onClose: () => void;
}

export const QrCodeLabelModal: React.FC<QrCodeLabelModalProps> = ({ asset, onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const empresa = useEmpresaEtiqueta();

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadImage = () => {
    if (canvasRef.current) {
      const url = canvasRef.current.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `etiqueta-${asset.tag.replace('#', '')}.png`;
      a.click();
    }
  };

  return (
    <Janela
      tamanho="p"
      icone={<Printer className="h-4 w-4" />}
      titulo="Etiqueta patrimonial de T.I."
      subtitulo="QR Code para auditoria e leitura com leitor/celular"
      onFechar={onClose}
      rodape={
        <div className="no-print flex items-center justify-end gap-2">
          <button type="button" onClick={handleDownloadImage} className="btn btn-secundario">
            <Download />
            Baixar imagem PNG
          </button>
          <button type="button" onClick={handlePrint} className="btn btn-primario">
            <Printer />
            Imprimir etiqueta
          </button>
        </div>
      }
    >
      {/* Pré-visualização da etiqueta física */}
      <div className="flex flex-col items-center">
          <EtiquetaQr asset={asset} empresa={empresa} canvasRef={canvasRef} />

          <p className="mt-3 text-xs text-slate-500 text-center">
            Formato otimizado para etiquetas adesivas 80x45mm ou papel térmico.
          </p>
      </div>
    </Janela>
  );
};

/**
 * Lote 2 · Etiquetas QR em lote: o mesmo adesivo repetido, uma etiqueta por
 * página 80x45mm na impressão (a regra @page etiqueta já existia). Serve
 * para a lista atual de Equipamentos e para os recém-importados.
 */
export const QrCodeLabelsModal: React.FC<{ assets: Asset[]; onClose: () => void }> = ({ assets, onClose }) => {
  const empresa = useEmpresaEtiqueta();
  return (
    <Janela
      tamanho="g"
      icone={<Printer className="h-4 w-4" />}
      titulo={`Etiquetas patrimoniais (${assets.length})`}
      subtitulo="QR Code para auditoria e leitura com leitor/celular — na impressão sai uma etiqueta 80x45mm por página"
      onFechar={onClose}
      rodape={
        <div className="no-print flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-secundario">
            Fechar
          </button>
          <button type="button" onClick={() => window.print()} className="btn btn-primario">
            <Printer />
            Imprimir {plural(assets.length, 'etiqueta')}
          </button>
        </div>
      }
    >
      <div className="grid max-h-[65vh] grid-cols-1 justify-items-center gap-4 overflow-y-auto sm:grid-cols-2">
        {assets.map((a) => (
          <EtiquetaQr key={a.id} asset={a} empresa={empresa} />
        ))}
      </div>
    </Janela>
  );
};

/** Reteste 23/12: etiqueta do imobilizado (móveis, eletros…): mesmo adesivo, QR com o patrimônio */
export const EtiquetaImobilizadoModal: React.FC<{
  item: { id: string; tag: string; descricao: string; fabricante?: string };
  onClose: () => void;
}> = ({ item, onClose }) => {
  const empresa = useEmpresaEtiqueta();
  const comoAtivo = { id: item.id, tag: item.tag, nome: item.descricao, marca: item.fabricante || '', modelo: '', serialNumber: '' } as unknown as Asset;
  return (
    <Janela
      tamanho="p"
      icone={<Printer className="h-4 w-4" />}
      titulo="Etiqueta patrimonial"
      subtitulo="QR Code com o patrimônio, para conferência do imobilizado"
      onFechar={onClose}
      rodape={
        <div className="no-print flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-secundario">
            Fechar
          </button>
          <button type="button" onClick={() => window.print()} className="btn btn-primario">
            <Printer />
            Imprimir etiqueta
          </button>
        </div>
      }
    >
      <div className="flex flex-col items-center">
        <EtiquetaQr asset={comoAtivo} empresa={empresa} tipo="Item" conteudoQr={item.tag} rodape="Imobilizado · Patrimônio" />
      </div>
    </Janela>
  );
};