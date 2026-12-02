import { useApp } from '../state/store.jsx';
import { Icon, DataTable, LineChart, DropdownRow, Unavailable } from '../components/ui/index.jsx';
import { f1, cultColor } from '../lib/format.js';
import { MARKET_BASE, MARKET_DESTS } from '../data/mock.js';
import { marketView } from '../state/market.js';
import MarketForecast from './MarketForecast.jsx';

const DAYS = { '30d': 30, '90d': 90, '12m': 365 };
const signed = v => (v == null ? '—' : (v > 0 ? '+' : '') + f1(v) + '%');
const trend = v => (v == null ? 'var(--muted)' : v >= 0 ? '#2B7A3D' : '#B3321F');
const price = (v, r) => (v == null || !r ? '—' : r.moeda + ' ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const shortDay = iso => iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(2, 4);

// registros cadastrados no banco: sem frete, líquido nem série estimada
function MarketReal() {
  const { S, M, set } = useApp();
  const data = S.apiMercado;
  const add = M.acc.mk === 2 && <button className="btn btn-orange" onClick={() => set({ modal: 'mercado', mf: {}, modalErr: '' })}><Icon n="add" />Novo registro</button>;
  if (!data) return <div className="stack" data-screen-label="Mercado"><Unavailable>Dados de mercado indisponíveis no momento.</Unavailable></div>;

  const cults = [...new Map(data.rows.map(r => [r.culturaId, r.cultura])).entries()];
  const culturaId = cults.some(c => c[0] === S.mkCultId) ? S.mkCultId : cults[0]?.[0] ?? null;
  const cultura = cults.find(c => c[0] === culturaId)?.[1];
  const v = marketView(data.rows, { culturaId, serie: S.mkDest, days: DAYS[S.mkPer] });
  const dests = v.references.find(r => r.key === v.serie);
  const defs = [
    { id: 'cult', label: 'Cultura', icon: 'nutrition', w: '170px', options: cults.map(([id, nome]) => ({ v: id, label: nome, dot: cultColor(nome) })), value: culturaId, onChange: id => set({ mkCultId: id }) },
    { id: 'dest', label: 'Mercado de destino', icon: 'public', w: '260px', options: v.options, value: v.serie, onChange: k => set({ mkDest: k }) },
    { id: 'per', label: 'Período', icon: 'calendar_month', w: '170px', options: [['30d', 'Últimos 30 dias'], ['90d', 'Últimos 90 dias'], ['12m', 'Últimos 12 meses']].map(x => ({ v: x[0], label: x[1] })), value: S.mkPer, onChange: p => set({ mkPer: p }) }
  ];
  const chartLabels = v.points.length ? [...new Set([0, Math.floor((v.points.length - 1) / 2), v.points.length - 1])].map(i => shortDay(v.points[i].dataISO)) : [];

  return (
    <div className="stack" data-screen-label="Mercado">
      {data.truncated && <div className="notice warn"><Icon n="info" />Há mais registros do que o painel carrega: a lista está incompleta.</div>}
      {!!data.rows.length && <DropdownRow defs={defs} />}
      {!!data.rows.length && (
        <div className="card pad">
          <div className="between wrap" style={{ alignItems: 'flex-end', gap: 16 }}>
            <div className="tblock" style={{ gap: 4 }}><span style={{ fontSize: 13, color: 'var(--muted)' }}>{cultura} · {dests?.mercado} · {v.last ? 'última referência em ' + shortDay(v.last.dataISO) : 'sem registros no período'}</span><span className="tnum" style={{ fontSize: 34, fontWeight: 600, letterSpacing: '-0.03em' }}>{price(v.last?.precoNum, v.last)}<span style={{ fontSize: 14, color: 'var(--muted)', letterSpacing: 0, marginLeft: 4, fontWeight: 500 }}>{v.last ? '/' + v.last.unidade : ''}</span></span></div>
            <div className="row" style={{ gap: 20, fontSize: 13 }}>
              <div className="tblock"><span style={{ color: 'var(--muted)', fontSize: 12 }}>Variação no período</span><b style={{ color: trend(v.change) }}>{signed(v.change)}</b></div>
              <div className="tblock"><span style={{ color: 'var(--muted)', fontSize: 12 }}>Mínima</span><b>{price(v.min, v.last)}</b></div>
              <div className="tblock"><span style={{ color: 'var(--muted)', fontSize: 12 }}>Máxima</span><b>{price(v.max, v.last)}</b></div>
            </div>
          </div>
          <div style={{ height: 240 }}><LineChart h={240} series={[{ v: v.points.map(p => p.precoNum), color: '#2F8F46', area: true }]} fmt={n => price(n, v.points[0])} labels={i => (v.points[i] ? shortDay(v.points[i].dataISO) : '')} /></div>
          <div className="axis">{chartLabels.map(a => <span key={a}>{a}</span>)}</div>
        </div>
      )}
      {!!data.rows.length && (
        <div className="card clip">
          <div className="card-h pad"><h3 className="ttl">Referências por praça · {cultura}</h3><span className="sub" style={{ fontSize: 12 }}>Último registro de cada destino, moeda e unidade</span></div>
          <DataTable minW={640} rows={v.references} rowKey={r => r.key} onRow={r => set({ mkDest: r.key })} rowStyle={r => (r.key === v.serie ? { background: '#F4F8F2' } : undefined)}
            cols={[
              { k: 'mercado', label: 'Praça', w: 'minmax(200px,1.5fr)', main: true, render: r => <b style={{ fontWeight: 600 }}>{r.mercado}</b> },
              { k: 'pais', label: 'País', w: '140px', render: r => <span className="c-muted">{r.pais}</span> },
              { k: 'preco', label: 'Preço', w: '170px', render: r => <span className="tnum">{price(r.precoNum, r)}/{r.unidade}</span> },
              { k: 'change', label: 'Variação', w: '110px', render: r => <b style={{ color: trend(r.change), fontWeight: 600 }}>{signed(r.change)}</b> },
              { k: 'data', label: 'Data', w: '120px', render: r => <span className="c-muted">{shortDay(r.dataISO)}</span> }
            ]} />
        </div>
      )}
      <div className="card clip">
        <div className="card-h pad"><h3 className="ttl">Dados de mercado cadastrados</h3>{add}</div>
        <DataTable minW={860} rows={data.rows} rowKey={r => r.id} empty="Nenhum registro de mercado cadastrado."
          cols={[
            { k: 'cultura', label: 'Cultura', w: 'minmax(110px,.8fr)', render: r => <span className="row" style={{ fontWeight: 600 }}><i className="cdot" style={{ background: cultColor(r.cultura) }} />{r.cultura}</span> },
            { k: 'mercado', label: 'Mercado de destino', w: 'minmax(190px,1.4fr)' },
            { k: 'preco', label: 'Preço', w: '110px', render: r => <b className="tnum" style={{ fontWeight: 600 }}>{r.preco}</b> },
            { k: 'moeda', label: 'Moeda', w: '100px', render: r => <span className="c-muted">{r.moeda}/{r.unidade}</span> },
            { k: 'data', label: 'Data de referência', w: '130px', render: r => <span className="c-muted">{r.data}</span> },
            { k: 'demanda', label: 'Demanda estimada', w: 'minmax(140px,1fr)', render: r => <span className="c-muted">{r.demanda}</span> }
          ]} />
      </div>
    </div>
  );
}

export default function Market() {
  const { S, M, set, api } = useApp();
  if (!api.isMock) return <div className="stack">{!M.access.visitor && <MarketReal />}<MarketForecast /></div>;
  const cults = Object.keys(MARKET_BASE);
  const mkCult = MARKET_BASE[S.mkCult] ? S.mkCult : cults[0];
  const [pb, pu] = MARKET_BASE[mkCult];
  const [dm] = MARKET_DESTS[S.mkDest] || [1];
  const cs = cults.indexOf(mkCult);
  const nP = { '30d': 30, '90d': 45, '12m': 12 }[S.mkPer];
  const ser = S.apiMkSerie && S.apiMkSerie.length > 1 ? S.apiMkSerie : Array.from({ length: nP }, (_, i) => pb * dm * (1 + 0.05 * Math.sin((i / nP) * 5 + cs) + 0.018 * Math.sin(i * 1.9 + cs * 2) + (i / nP - 0.5) * 0.04));
  const cur = ser[ser.length - 1], vr = (cur / ser[0] - 1) * 100;
  const money = v => 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const axis = { '30d': ['20 out', '27 out', '03 nov', '10 nov', 'Hoje'], '90d': ['21 ago', '20 set', '10 out', '30 out', 'Hoje'], '12m': ['Dez 25', 'Mar 26', 'Jun 26', 'Set 26', 'Nov 26'] }[S.mkPer];
  const rows = Object.entries(MARKET_DESTS).map(([k, [m, fr]], i) => { const p = pb * m * (1 + 0.01 * Math.sin(i + cs)), v = [1.2, 2.4, -0.8, 1.9, -1.6][(i + cs) % 5]; return { praca: k, preco: money(p), var: (v > 0 ? '+' : '') + f1(v) + '%', vc: v >= 0 ? '#2B7A3D' : '#B3321F', frete: fr ? money(fr) : '—', liq: money(p - fr), liqN: p - fr }; });
  const best = rows.reduce((a, b) => (b.liqN > a.liqN ? b : a), rows[0]);

  const defs = [
    { id: 'cult', label: 'Cultura', icon: 'nutrition', w: '170px', options: cults.map(v => ({ v, label: v, dot: cultColor(v) })), value: mkCult, onChange: v => set({ mkCult: v }) },
    { id: 'dest', label: 'Mercado de destino', icon: 'public', w: '240px', options: Object.keys(MARKET_DESTS).map(v => ({ v, label: v })), value: S.mkDest, onChange: v => set({ mkDest: v }) },
    { id: 'per', label: 'Período', icon: 'calendar_month', w: '170px', options: [['30d', 'Últimos 30 dias'], ['90d', 'Últimos 90 dias'], ['12m', 'Últimos 12 meses']].map(x => ({ v: x[0], label: x[1] })), value: S.mkPer, onChange: v => set({ mkPer: v }) }
  ];
  const labelOf = i => { const span = { '30d': 30, '90d': 90, '12m': 365 }[S.mkPer]; const d = new Date(Date.now() - ((ser.length - 1 - i) / Math.max(1, ser.length - 1)) * span * 86400000); return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: S.mkPer === '12m' ? '2-digit' : undefined }); };

  return (
    <div className="stack" data-screen-label="Mercado">
      <DropdownRow defs={defs} />
      <div className="card pad">
        <div className="between wrap" style={{ alignItems: 'flex-end', gap: 16 }}>
          <div className="tblock" style={{ gap: 4 }}><span style={{ fontSize: 13, color: 'var(--muted)' }}>{mkCult} · {S.mkDest} · referência atual</span><span className="tnum" style={{ fontSize: 34, fontWeight: 600, letterSpacing: '-0.03em' }}>{money(cur)}<span style={{ fontSize: 14, color: 'var(--muted)', letterSpacing: 0, marginLeft: 4, fontWeight: 500 }}>{pu}</span></span></div>
          <div className="row" style={{ gap: 20, fontSize: 13 }}>
            <div className="tblock"><span style={{ color: 'var(--muted)', fontSize: 12 }}>Variação</span><b style={{ color: vr >= 0 ? '#2B7A3D' : '#B3321F' }}>{(vr > 0 ? '+' : '') + f1(vr)}%</b></div>
            <div className="tblock"><span style={{ color: 'var(--muted)', fontSize: 12 }}>Mínima</span><b>{money(Math.min(...ser))}</b></div>
            <div className="tblock"><span style={{ color: 'var(--muted)', fontSize: 12 }}>Máxima</span><b>{money(Math.max(...ser))}</b></div>
          </div>
        </div>
        <div style={{ height: 240 }}><LineChart h={240} series={[{ v: ser, color: '#2F8F46', area: true }]} fmt={money} labels={labelOf} /></div>
        <div className="axis">{axis.map(a => <span key={a}>{a}</span>)}</div>
      </div>
      <div className="card clip">
        <div className="card-h pad"><h3 className="ttl">Referências por praça · {mkCult}</h3><span className="sub" style={{ fontSize: 12 }}>Melhor líquido: <b style={{ color: '#2B7A3D' }}>{best.praca}</b> · valores ilustrativos</span></div>
        <DataTable minW={640} rows={rows} rowKey={r => r.praca} onRow={r => set({ mkDest: r.praca })} rowStyle={r => (r.praca === S.mkDest ? { background: '#F4F8F2' } : undefined)}
          cols={[
            { k: 'praca', label: 'Praça', w: 'minmax(200px,1.5fr)', main: true, render: r => <b style={{ fontWeight: 600 }}>{r.praca}</b> },
            { k: 'preco', label: 'Preço', w: '140px', render: r => <span className="tnum">{r.preco}</span> },
            { k: 'var', label: 'Variação', w: '110px', render: r => <b style={{ color: r.vc, fontWeight: 600 }}>{r.var}</b> },
            { k: 'frete', label: 'Frete estimado', w: '130px', render: r => <span className="c-muted tnum">{r.frete}</span> },
            { k: 'liq', label: 'Líquido', w: '120px', render: r => <b className="tnum" style={{ fontWeight: 600 }}>{r.liq}</b> }
          ]} />
      </div>
      <div className="card clip">
        <div className="card-h pad"><h3 className="ttl">Dados de mercado cadastrados</h3>{M.acc.mk === 2 && <button className="btn btn-orange" onClick={() => set({ modal: 'mercado', mf: {}, modalErr: '' })}><Icon n="add" />Novo registro</button>}</div>
        <DataTable minW={860} rows={S.mercadoRegs} rowKey={(r, i) => r.id ?? i}
          cols={[
            { k: 'cultura', label: 'Cultura', w: 'minmax(110px,.8fr)', render: r => <span className="row" style={{ fontWeight: 600 }}><i className="cdot" style={{ background: cultColor(r.cultura) }} />{r.cultura}</span> },
            { k: 'mercado', label: 'Mercado de destino', w: 'minmax(190px,1.4fr)' },
            { k: 'preco', label: 'Preço médio', w: '110px', render: r => <b className="tnum" style={{ fontWeight: 600 }}>{r.preco}</b> },
            { k: 'moeda', label: 'Moeda', w: '100px', render: r => <span className="c-muted">{r.moeda}</span> },
            { k: 'data', label: 'Data de referência', w: '130px', render: r => <span className="c-muted">{r.data}</span> },
            { k: 'demanda', label: 'Demanda estimada', w: 'minmax(170px,1.2fr)', render: r => <span className="c-muted">{r.demanda}</span> }
          ]} />
      </div>
    </div>
  );
}
