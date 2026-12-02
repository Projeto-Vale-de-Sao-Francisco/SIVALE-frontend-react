// Preços e previsões publicados pela plataforma de dados (/mercado/referencias, /previsao, /modelo).
// Os preços são simulados: o aviso da API aparece sempre junto dos números.
import { useApp } from '../state/store.jsx';
import { Icon, DataTable, Loader, Seg } from '../components/ui/index.jsx';
import { f1 } from '../lib/format.js';

const CULTURAS = ['Manga', 'Uva', 'Goiaba', 'Melão'];
const brl = v => (v == null ? '—' : 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const pct = v => (v == null ? '—' : (v > 0 ? '+' : '') + f1(v) + '%');
const share = v => (v == null ? '—' : f1(v * 100, 0) + '%');
const day = d => (d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '—');

export default function MarketForecast() {
  const { S, A, set } = useApp();
  const cultura = S.mkAnaCult || 'Manga';
  const data = S.apiMkPrev?.cultura === cultura ? S.apiMkPrev : null;
  const loader = <Loader load={() => A.loadMarketForecast(cultura)} when={cultura} />;
  const head = (
    <div className="card-h pad">
      <div className="tblock"><h3 className="ttl">Previsão de preços · modelo de dados</h3><span className="sub">Valores em BRL/kg publicados pela plataforma de dados</span></div>
      <Seg items={CULTURAS.map(v => ({ v, label: v }))} value={cultura} onChange={v => set({ mkAnaCult: v })} />
    </div>
  );
  if (!data || data.loading) return <div className="card clip">{loader}{head}<span className="empty">Carregando previsões…</span></div>;
  if (!data.result) return <div className="card clip">{loader}{head}<span className="empty">Previsões de mercado indisponíveis{data.error ? ': ' + data.error : ': o backend ainda não oferece este serviço.'}</span></div>;
  const r = data.result;
  return (
    <div className="card clip">
      {loader}{head}
      <div className="notice warn" style={{ margin: '0 20px 12px' }}><Icon n="science" />{r.aviso}</div>
      <DataTable minW={860} rows={r.referencias} rowKey={x => x.praca + x.data} empty="Nenhuma referência publicada para esta cultura."
        cols={[
          { k: 'praca', label: 'Praça', w: 'minmax(180px,1.4fr)', main: true, render: x => <span className="tblock"><b style={{ fontWeight: 600 }}>{x.praca}</b><small className="c-muted">{day(x.data)}{x.origem ? ' · ' + x.origem.replace(/_/g, ' ') : ''}</small></span> },
          { k: 'preco', label: 'Preço atual', w: '120px', render: x => <b className="tnum">{brl(x.preco)}</b> },
          { k: 'var30', label: '30 dias', w: '90px', render: x => <span className="tnum">{pct(x.var30)}</span> },
          { k: 'var90', label: '90 dias', w: '90px', render: x => <span className="tnum">{pct(x.var90)}</span> },
          { k: 'faixa', label: 'Mín – máx (90 dias)', w: '170px', render: x => <span className="c-muted tnum">{brl(x.min)} – {brl(x.max)}</span> },
          { k: 'previsto30', label: 'Previsto em 30 dias', w: '150px', render: x => <span className="tnum">{brl(x.previsto30)}</span> }
        ]} />
      <div className="card-h pad" style={{ paddingTop: 18 }}><h3 className="ttl" style={{ fontSize: 14 }}>Previsões por horizonte</h3><span className="sub" style={{ fontSize: 12 }}>Mediana prevista e intervalo de 90%</span></div>
      <DataTable minW={860} rows={r.previsao} rowKey={x => x.praca + x.horizonte + x.alvo} empty="Nenhuma previsão publicada para esta cultura."
        cols={[
          { k: 'praca', label: 'Praça', w: 'minmax(180px,1.4fr)', main: true, render: x => <b style={{ fontWeight: 600 }}>{x.praca}</b> },
          { k: 'horizonte', label: 'Horizonte', w: '100px', render: x => (x.horizonte == null ? '—' : x.horizonte + ' dias') },
          { k: 'alvo', label: 'Data prevista', w: '120px', render: x => <span className="c-muted">{day(x.alvo)}</span> },
          { k: 'previsto', label: 'Previsão', w: '120px', render: x => <b className="tnum">{brl(x.previsto)}</b> },
          { k: 'faixa', label: 'Intervalo de 90%', w: '170px', render: x => <span className="c-muted tnum">{brl(x.min)} – {brl(x.max)}</span> },
          { k: 'variacao', label: 'Variação', w: '100px', render: x => <span className="tnum">{pct(x.variacao)}</span> }
        ]} />
      <div className="card-h pad" style={{ paddingTop: 18 }}><h3 className="ttl" style={{ fontSize: 14 }}>Desempenho do modelo</h3><span className="sub" style={{ fontSize: 12 }}>Medido pela plataforma de dados no teste do modelo</span></div>
      <div className="stack" style={{ gap: 10, padding: '0 20px 20px' }}>
        {r.modelo.map(m => (
          <div key={m.horizonte} style={{ display: 'grid', gridTemplateColumns: '90px repeat(auto-fit,minmax(min(100%,150px),1fr))', gap: 8, alignItems: 'stretch' }}>
            <span style={{ fontSize: 13, fontWeight: 600, alignSelf: 'center' }}>{m.horizonte} dias</span>
            <div className="soft-box"><span className="k">Erro médio</span><span className="v" style={{ fontSize: 16 }}>{m.mape == null ? '—' : f1(m.mape) + '%'}</span></div>
            <div className="soft-box"><span className="k">Erro sem modelo</span><span className="v" style={{ fontSize: 16 }}>{m.mapeIngenuo == null ? '—' : f1(m.mapeIngenuo) + '%'}</span></div>
            <div className="soft-box"><span className="k">Acerto da direção</span><span className="v" style={{ fontSize: 16 }}>{share(m.acerto)}</span></div>
            <div className="soft-box"><span className="k">Cobertura do intervalo</span><span className="v" style={{ fontSize: 16 }}>{share(m.cobertura)}</span></div>
          </div>
        ))}
        {!r.modelo.length && <span className="empty">Métricas do modelo indisponíveis.</span>}
      </div>
    </div>
  );
}
