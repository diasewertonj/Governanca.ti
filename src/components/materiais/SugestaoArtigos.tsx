// Sugestão de artigo ao abrir chamado, sem visual novo: texto simples no
// padrão do formulário. Só artigo publicado para toda a empresa (a regra
// está em sugerirArtigos); abrir o artigo pede confirmação do descarte do
// chamado em preenchimento, como qualquer troca de tela.
import { useEffect, useRef, useState } from 'react';
import { listarMateriais, type MaterialResumo } from '../../services/materiaisDb.ts';
import { sugerirArtigos } from '../../utils/materiaisConteudo.ts';

interface Props {
  textoChamado: string;
  onAbrirArtigo: (id: string) => void;
}

export const SugestaoArtigos: React.FC<Props> = ({ textoChamado, onAbrirArtigo }) => {
  const [materiais, setMateriais] = useState<MaterialResumo[]>([]);
  const buscou = useRef(false);

  useEffect(() => {
    // Só busca quando já há texto do chamado para comparar
    if (buscou.current || textoChamado.trim().length < 3) return;
    buscou.current = true;
    let cancelado = false;
    listarMateriais()
      .then((lista) => {
        if (!cancelado) setMateriais(lista);
      })
      .catch(() => {
        if (!cancelado) setMateriais([]);
      });
    return () => {
      cancelado = true;
    };
  }, [textoChamado]);

  const sugestoes = sugerirArtigos(materiais, textoChamado);
  if (!sugestoes.length) return null;
  return (
    <p className="texto-aux">
      Talvez ajude antes de abrir:{' '}
      {sugestoes.map((a, i) => (
        <span key={a.id}>
          {i > 0 && ' · '}
          <button type="button" onClick={() => onAbrirArtigo(a.id)} className="link">
            {a.titulo}
          </button>{' '}
          ({a.categoria})
        </span>
      ))}
    </p>
  );
};
