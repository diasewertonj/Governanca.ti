/** 14/12 · Silenciar um alerta, equipamento ou local: 1 dia, 7 dias ou até uma data (manutenção) */
import React, { useState } from 'react';
import { BellOff } from 'lucide-react';
import { Janela } from '../ui/Janela.tsx';
import { ateDoSilencio, type PrazoSilencio } from '../../utils/monitoramento.ts';
import { mensagemDeErro } from '../../services/supabaseDb.ts';

export const JanelaSilenciar: React.FC<{
  alvo: string;
  onSilenciar: (ate: Date, motivo: string) => Promise<unknown>;
  onFechar: () => void;
}> = ({ alvo, onSilenciar, onFechar }) => {
  const [prazo, setPrazo] = useState<PrazoSilencio>('1d');
  const [data, setData] = useState('');
  const [motivo, setMotivo] = useState('Manutenção');
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const ate = ateDoSilencio(prazo, data);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ate) return setErro('Escolha uma data futura.');
    setSalvando(true);
    try {
      await onSilenciar(ate, motivo.trim());
      onFechar();
    } catch (x) {
      setErro(mensagemDeErro(x));
      setSalvando(false);
    }
  };

  return (
    <Janela
      titulo="Silenciar"
      subtitulo={alvo}
      icone={<BellOff />}
      tamanho="p"
      onFechar={onFechar}
      idTitulo="silenciar-titulo"
      rodape={
        <>
          <button type="button" onClick={onFechar} className="btn btn-secundario">
            Cancelar
          </button>
          <button type="submit" form="form-silenciar" disabled={salvando || !ate} className="btn btn-primario">
            Silenciar
          </button>
        </>
      }
    >
      <form id="form-silenciar" onSubmit={salvar} className="space-y-3">
        <div role="radiogroup" aria-label="Por quanto tempo" className="flex flex-wrap gap-2">
          {(
            [
              ['1d', '1 dia'],
              ['7d', '7 dias'],
              ['data', 'Até a data'],
            ] as const
          ).map(([v, r]) => (
            <button key={v} type="button" role="radio" aria-checked={prazo === v} onClick={() => setPrazo(v)} className={`btn btn-sm ${prazo === v ? 'btn-primario' : 'btn-secundario'}`}>
              {r}
            </button>
          ))}
        </div>
        {prazo === 'data' && (
          <label className="block">
            <span className="rotulo">Até</span>
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} className="campo" required />
          </label>
        )}
        <label className="block">
          <span className="rotulo">Motivo</span>
          <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} className="campo" placeholder="Ex.: manutenção programada" />
        </label>
        <p className="ajuda">Enquanto silenciado, nada abre alerta; o histórico continua registrando.</p>
        {erro && <p className="erro">{erro}</p>}
      </form>
    </Janela>
  );
};
