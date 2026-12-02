import { useApp } from '../state/store.jsx';
import { DataTable } from '../components/ui/index.jsx';
import { f1, cultColor } from '../lib/format.js';
import { talArea } from '../lib/geo.js';

const STAGES = ['Poda / indução', 'Floração', 'Frutificação', 'Maturação', 'Colheita'];

export default function Harvest() {
  const { M, api } = useApp();
  const { T } = M;
  const cultivos = T.map(t => ({ ...t, area: f1(talArea(t)) + ' ha', safra: !api.isMock ? '—' : t.cultura === 'Melão' ? '2026/2' : 'Safra 2º sem.', pct: t.est == null ? null : Math.round(((t.est + 0.5) / 5) * 100) + '%' }));
  return (
    <div className="stack" data-screen-label="Colheita">
      <span className="sub" style={{ fontSize: 13 }}>{(api.isMock ? 'Safra 2026/27 · ' : '') + T.length + ' cultivos'}</span>

      <div className="card clip">
        <DataTable minW={900} rows={cultivos} rowKey={r => r.id} empty="Nenhum cultivo nesta propriedade."
          cols={[
            { k: 'id', label: 'Talhão', w: 'minmax(170px,1.3fr)', main: true, render: c => <span className="tblock"><b style={{ fontWeight: 600 }}>{c.id} · {c.nome}</b><small style={{ fontSize: 11.5, color: 'var(--muted2)' }}>{c.area}</small></span> },
            { k: 'cultura', label: 'Cultura', w: '120px', render: c => <span className="row" style={{ gap: 6 }}><i className="cdot" style={{ background: cultColor(c.cultura) }} />{c.cultura}{c.variedade ? ' · ' + c.variedade : ''}</span> },
            { k: 'safra', label: 'Safra', w: '100px', render: c => <span className="c-muted">{c.safra}</span> },
            { k: 'plantio', label: 'Plantio', w: '100px', render: c => <span className="c-muted">{c.plantio}</span> },
            { k: 'colheita', label: 'Colheita', w: '100px', render: c => <span className="c-muted">{c.colheita}</span> },
            { k: 'est', label: 'Estágio', w: '220px', wide: true, render: c => (c.est == null ? <span className="c-muted">Sem dados</span> :
              <span style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <span style={{ display: 'flex', gap: 3 }}>{STAGES.map((_, i) => <span key={i} style={{ flex: 1, height: 6, borderRadius: 3, background: i < c.est ? '#2F8F46' : i === c.est ? '#EE6A1F' : '#E7E9E3' }} />)}</span>
                <span style={{ fontSize: 12, fontWeight: 500 }}>{STAGES[c.est]}</span>
              </span>
            ) },
            { k: 'pct', label: 'Andamento', w: '140px', wide: true, render: c => c.pct == null ? <span className="c-muted">—</span> : <span className="row"><span className="bar"><i style={{ width: c.pct, background: '#2F8F46' }} /></span><b className="tnum" style={{ fontSize: 12, fontWeight: 600 }}>{c.pct}</b></span> }
          ]} />
      </div>
    </div>
  );
}
