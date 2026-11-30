/**
 * Escolha do(s) ativo(s) de um passo de equipamento. Uma peça ("Notebook", "Mouse") ou
 * kit ("Kit teclado e mouse": uma lista por peça). Cada lista mostra primeiro os ativos
 * do tipo certo e deixa o resto em "Outros"; no kit, ao escolher a 1ª peça, a 2ª já vem
 * com a tag seguinte (se estiver livre).
 */
import React from 'react';
import type { Asset } from '../../types/index.ts';
import { ativosParaPeca, pecasDoPasso, sugerirPecaSeguinte } from '../../utils/perifericos.ts';

interface Props {
  titulo: string;
  assets: Asset[];
  /** Um id por peça (vazio = ainda não escolhida) */
  valor: string[];
  onChange: (ids: string[]) => void;
  className?: string;
  /** Texto extra na opção (ex.: "chegou do pedido") e prioridade no topo */
  destaque?: (a: Asset) => string | undefined;
}

export const EscolhaEquipamento: React.FC<Props> = ({ titulo, assets, valor, onChange, className = 'campo', destaque }) => {
  const pecas = pecasDoPasso(titulo);
  const kit = pecas.length > 1;

  const mudar = (indice: number, id: string) => {
    const novo = pecas.map((_, i) => valor[i] || '');
    novo[indice] = id;
    // Kit: escolhida a 1ª peça, sugere as demais pela tag seguinte (só preenche o que está vazio)
    const escolhido = assets.find((a) => a.id === id);
    if (kit && escolhido) {
      pecas.forEach((p, i) => {
        if (i === indice || novo[i]) return;
        const livres = assets.filter((a) => !novo.includes(a.id));
        const s = sugerirPecaSeguinte(livres, escolhido, p);
        if (s) novo[i] = s.id;
      });
    }
    onChange(novo);
  };

  const rotulo = (a: Asset) => `${a.tag} · ${a.nome}${a.modelo && !a.nome.includes(a.modelo) ? ` ${a.modelo}` : ''}${destaque?.(a) ? ` · ${destaque(a)}` : ''}`;
  const ordenar = (lista: Asset[]) => (destaque ? [...lista].sort((a, b) => (destaque(a) ? 0 : 1) - (destaque(b) ? 0 : 1)) : lista);

  return (
    <>
      {pecas.map((p, i) => {
        // A mesma peça não aparece em duas listas do kit
        const usadosNasOutras = valor.filter((id, j) => j !== i && id);
        const { sugeridos, outros } = ativosParaPeca(
          assets.filter((a) => !usadosNasOutras.includes(a.id)),
          p
        );
        const nada = sugeridos.length + outros.length === 0;
        return (
          <select
            key={p.rotulo}
            aria-label={kit ? `${p.rotulo} entregue` : 'Equipamento entregue'}
            value={valor[i] || ''}
            onChange={(e) => mudar(i, e.target.value)}
            className={className}
          >
            <option value="">{nada ? 'Nada disponível no estoque' : kit ? `${p.rotulo}: escolha no estoque…` : 'Escolha no estoque…'}</option>
            {outros.length > 0 && p.padrao ? (
              <>
                <optgroup label={sugeridos.length ? `${p.rotulo} disponíveis` : `Nenhum ${p.rotulo.toLowerCase()} disponível`}>
                  {ordenar(sugeridos).map((a) => (
                    <option key={a.id} value={a.id}>
                      {rotulo(a)}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Outros disponíveis">
                  {ordenar(outros).map((a) => (
                    <option key={a.id} value={a.id}>
                      {rotulo(a)}
                    </option>
                  ))}
                </optgroup>
              </>
            ) : (
              ordenar([...sugeridos, ...outros]).map((a) => (
                <option key={a.id} value={a.id}>
                  {rotulo(a)}
                </option>
              ))
            )}
          </select>
        );
      })}
    </>
  );
};
