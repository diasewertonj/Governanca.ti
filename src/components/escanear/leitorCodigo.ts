/**
 * 23/12 · Leitor de QR e código de barras (câmera).
 * barcode-detector (ponyfill da Barcode Detection API) com ZXing-C++ em WebAssembly: o mesmo
 * leitor no iPhone/Safari, no Android e no computador. Carrega só quando a câmera abre.
 * SEGURANÇA: o .wasm é servido pelo próprio site (arquivo do build, importado com ?url);
 * a biblioteca, por padrão, buscaria numa CDN externa — aqui isso é trocado antes de iniciar.
 */
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';

export interface Detector {
  detect(fonte: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}

/** QR, Code 128, Code 39, EAN-13, EAN-8, UPC-A, UPC-E e DataMatrix (os comuns em etiquetas de patrimônio) */
export const FORMATOS = ['qr_code', 'code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'data_matrix'] as const;

let pronto: Promise<Detector> | null = null;

export function criarDetector(): Promise<Detector> {
  pronto ??= (async () => {
    const { BarcodeDetector, prepareZXingModule } = await import('barcode-detector/ponyfill');
    await prepareZXingModule({
      overrides: {
        // Só o arquivo do próprio site; nunca a CDN padrão da biblioteca
        locateFile: (caminho: string, prefixo: string) => (caminho.endsWith('.wasm') ? new URL(wasmUrl, window.location.href).href : prefixo + caminho),
      },
      fireImmediately: true,
    });
    return new BarcodeDetector({ formats: [...FORMATOS] });
  })().catch((e: unknown) => {
    pronto = null;
    throw e;
  });
  return pronto;
}

export type FalhaCamera = 'sem_permissao' | 'sem_camera' | 'sem_https' | 'ocupada' | 'leitor';

/** Erro do getUserMedia (ou do leitor) em uma das falhas conhecidas */
export function tipoDeFalha(e: unknown): FalhaCamera {
  const nome = (e as { name?: string })?.name || '';
  if (nome === 'NotAllowedError' || nome === 'SecurityError') return 'sem_permissao';
  if (nome === 'NotFoundError' || nome === 'OverconstrainedError' || nome === 'DevicesNotFoundError') return 'sem_camera';
  if (nome === 'NotReadableError' || nome === 'AbortError') return 'ocupada';
  if (nome === 'SemHttps') return 'sem_https';
  return 'leitor';
}

export const MENSAGEM_FALHA: Record<FalhaCamera, string> = {
  sem_permissao: 'Sem permissão para usar a câmera. Libere nas configurações do navegador ou digite o código.',
  sem_camera: 'Nenhuma câmera encontrada neste aparelho. Digite o código ou use um leitor USB.',
  sem_https: 'A câmera só funciona em conexão segura (https). Digite o código.',
  ocupada: 'A câmera está em uso por outro aplicativo. Feche-o e tente de novo, ou digite o código.',
  leitor: 'Não foi possível iniciar o leitor. Digite o código.',
};
