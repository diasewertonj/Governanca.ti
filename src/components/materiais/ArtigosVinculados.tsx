// Vínculo material ↔ ficha no sentido inverso: a ficha (pessoa, equipamento
// ou licença) mostra os artigos que a citam. Só aparece se houver artigo que
// este papel pode ler — ficha sem artigo não ganha seção vazia.
import { useEffect, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { listarArtigosDoAlvo, type MaterialResumo } from '../../services/materiaisDb.ts';
import { ROTULO_AUDIENCIA, type TipoVinculo } from '../../utils/materiaisConteudo.ts';
import { pedirNavegacao } from '../../utils/navegacao.ts';

interface Props {
  tipo: Exclude<TipoVinculo, 'link'>;
  alvoId: string;
}

export const ArtigosVinculados: React.FC<Props> = ({ tipo, alvoId }) => {
  const [artigos, setArtigos] = useState<MaterialResumo[]>([]);

  useEffect(() => {
    let cancelado = false;
    listarArtigosDoAlvo(tipo, alvoId)
      .then((lista) => {
        if (!cancelado) setArtigos(lista);
      })
      .catch((e) => {
        // Não fingir "sem artigo" quando a consulta falhou
        console.error('Artigos vinculados:', e);
        if (!cancelado) setArtigos([]);
      });
    return () => {
      cancelado = true;
    };
  }, [tipo, alvoId]);

  if (!artigos.length) return null;
  return (
    <section className="cartao space-y-2 p-4">
      <h3 className="secao-titulo">Material de apoio ({artigos.length})</h3>
      <ul className="space-y-1.5">
        {artigos.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-2 text-sm">
            <BookOpen size={15} className="shrink-0 text-slate-400" />
            <button type="button" onClick={() => pedirNavegacao(`materiais#${a.id}`)} className="link text-left">
              {a.titulo}
            </button>
            <span className="texto-aux">
              {a.categoria}
              {!a.publicado ? ' · Rascunho' : a.audiencia === 'ti' ? ` · ${ROTULO_AUDIENCIA.ti}` : ''}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
};
