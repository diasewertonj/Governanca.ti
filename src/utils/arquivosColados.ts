/** Print colado (Ctrl+V) ou arquivo arrastado para o chamado (31/12). */
type Transferencia = Pick<DataTransfer, 'files' | 'getData'>;

/**
 * Arquivos de um "colar". Texto copiado do Word ou do Excel traz junto uma imagem
 * dele mesmo: havendo texto, vale o texto. O print chega sempre como "image.png":
 * ganha um nome com a hora, para não ficarem todos iguais.
 */
export function arquivosColados(dados: Transferencia | null, agora = new Date()): File[] {
  if (!dados || dados.files.length === 0 || dados.getData('text/plain')) return [];
  const hora = [agora.getHours(), agora.getMinutes(), agora.getSeconds()].map((n) => String(n).padStart(2, '0')).join('-');
  return Array.from(dados.files).map((f, i) =>
    /^image\.\w+$/i.test(f.name) ? new File([f], `print-${hora}${i ? `-${i + 1}` : ''}.${f.name.split('.').pop()}`, { type: f.type }) : f
  );
}

/** O que está sendo arrastado é arquivo (e não texto ou link)? */
export const arrastandoArquivo = (dados: Pick<DataTransfer, 'types'>) => Array.from(dados.types).includes('Files');
