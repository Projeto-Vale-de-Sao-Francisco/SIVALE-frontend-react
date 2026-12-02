// Predições de IA com os dados do backend (/predicoes), no mesmo layout da tela de demonstração.
// A estrutura é sempre a mesma; sem dados, cada bloco mostra o próprio estado. Nada é preenchido por conta própria.
import { useState } from 'react';
import { useApp } from '../state/store.jsx';
import { DataTable, LineChart, Loader } from '../components/ui/index.jsx';
import { f1, cultColor } from '../lib/format.js';
import { linkPredictions, farmRisk, timeline, vigorSeries } from '../state/predictions.js';
import GrapeQuality from './GrapeQuality.jsx';

const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const day = d => (d ? d.slice(8, 10) + ' ' + MES[+d.slice(5, 7) - 1] : '—');
const range = (a, b) => (a && b ? day(a) + ' – ' + day(b) : '—');
const pct = v => (v == null ? '—' : f1(v, 0) + '%');
const tons = v => (v == null ? '—' : f1(v, 1) + ' t/ha');
const signed = v => (v == null ? '' : (v > 0 ? '+' : '') + f1(v) + '%');
const trend = v => (v == null ? '#6B7068' : v >= 0 ? '#2B7A3D' : '#B3321F');
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const localToday = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };
const RISK_COLOR = { Baixo: '#2B7A3D', Moderado: '#B9561A', Alto: '#B3321F' };
const ago = iso => { const h = Math.round((Date.now() - Date.parse(iso)) / 3600000); return h < 1 ? 'há menos de 1 h' : h < 48 ? 'há ' + h + ' h' : 'em ' + new Date(iso).toLocaleDateString('pt-BR'); };

/** Meses do gráfico, como na tela antiga ("Set · Out · Nov · hoje · Dez"). */
const monthAxis = (dates, today) => [...new Set(dates.map(d => d.slice(0, 7)))].map(m => cap(MES[+m.slice(5, 7) - 1]) + (m === today.slice(0, 7) ? ' · hoje' : ''));

export default function PredictionsReal() {
  const { S, M, A } = useApp();
  const [focusId, setFocusId] = useState(null);
  const data = S.apiPred;
  const loading = !data || data.loading;
  const failed = !loading && !data.talhoes && !data.janelas;
  const ok = !loading && !failed;

  const links = ok ? linkPredictions(data, M.T) : new Map();
  const items = M.T.filter(t => links.has(t.id)).map(t => ({ t, ...links.get(t.id) }));
  const focus = items.find(x => x.t.id === focusId) || items[0];
  // datas de colheita e confiança vêm de qualquer uma das duas rotas
  const windows = items.map(x => {
    const j = x.janela, p = x.talhao;
    return { ...x, colheitaInicio: j?.colheitaInicio ?? p?.colheitaInicio ?? null, colheitaFim: j?.colheitaFim ?? p?.colheitaFim ?? null, exportacaoInicio: j?.exportacaoInicio ?? null, exportacaoFim: j?.exportacaoFim ?? null, destino: j?.destino || '—', motivo: j?.motivo || '', confianca: p?.confianca ?? j?.confianca ?? null };
  });
  const today = localToday();
  const upcoming = windows.filter(w => w.colheitaFim && w.colheitaFim >= today).sort((a, b) => a.colheitaInicio.localeCompare(b.colheitaInicio))[0];
  const line = timeline(windows, today);
  const risk = ok ? farmRisk(data.risco, items.map(x => x.codigo)) : null;
  const generated = ok ? (data.talhoes || []).map(r => r.geradoEm).filter(Boolean).sort().at(-1) : null;
  const model = ok ? data.modelo : null;
  const unlinked = M.T.length - items.length;

  const vigor = focus && S.apiVigor?.codigo === focus.codigo ? S.apiVigor : null;
  const series = vigor?.data ? vigorSeries(vigor.data) : null;

  // mensagem única para os blocos vazios
  const emptyMsg = loading ? 'Carregando predições…'
    : failed ? 'Predições indisponíveis: o backend não respondeu às rotas de predição.' + (data.error ? ' ' + data.error : '')
      : 'Nenhuma predição para os talhões de ' + M.farm.nome + '. Os talhões precisam ter código cadastrado.';

  const prod = focus?.talhao;
  const kpis = [
    { label: 'Produtividade prevista' + (focus ? ' · ' + focus.t.cultura.toLowerCase() : ''), val: tons(prod?.prod), sub: prod?.variacao != null ? signed(prod.variacao) + ' sobre a safra anterior' : 'Sem comparação com a safra anterior', c: trend(prod?.variacao) },
    { label: 'Janela ideal de colheita', val: upcoming ? range(upcoming.colheitaInicio, upcoming.colheitaFim) : '—', sub: upcoming ? upcoming.t.id + ' ' + upcoming.t.cultura + (upcoming.confianca != null ? ' · confiança ' + pct(upcoming.confianca) : '') : 'Sem janela prevista', c: '#6B7068' },
    { label: 'Janela de exportação', val: upcoming ? range(upcoming.exportacaoInicio, upcoming.exportacaoFim) : '—', sub: upcoming ? upcoming.destino : 'Sem janela prevista', c: '#6B7068' },
    { label: 'Risco climático · 7 dias', val: risk ? risk.nivel : '—', sub: !risk ? (ok && !items.length ? 'Talhões sem código cadastrado' : 'Indisponível') : risk.rows.length ? risk.rows.map(r => (items.find(x => x.codigo === r.codigo)?.t.id) + ': ' + r.motivo).join(' · ') : 'Todos os talhões em risco baixo', c: risk ? RISK_COLOR[risk.nivel] || '#6B7068' : '#6B7068' }
  ];

  return (
    <div className="stack" data-screen-label="Predições de IA">
      <Loader load={A.loadPredictions} when={M.farm.id} />
      {focus && <Loader load={() => A.loadVigor(focus.codigo)} when={focus.codigo} />}

      <div className="grid-kpi">
        {kpis.map(k => <div key={k.label} className="kpi" style={{ gap: 10 }}><span className="sub">{k.label}</span><span style={{ fontSize: 24, fontWeight: 600, letterSpacing: '-0.02em' }}>{k.val}</span><span style={{ fontSize: 12, color: k.c }}>{k.sub}</span></div>)}
      </div>

      <div className="grid-2">
        <div className="card pad">
          <div className="card-h">
            <div className="tblock"><h3 className="ttl">Comportamento do cultivo{focus ? ' · ' + focus.t.id + ' ' + focus.t.cultura + (focus.t.variedade ? ' ' + focus.t.variedade : '') : ''}</h3><span className="sub">Índice de vigor medido e projeção do modelo · clique na tabela para trocar</span></div>
            <div className="legend"><span><i className="sw line" style={{ background: '#2F8F46' }} />Medido</span><span><i className="sw line" style={{ background: '#EE6A1F' }} />Previsto</span><span><i className="sw" style={{ width: 12, background: '#FCE3D2' }} />Intervalo 90%</span></div>
          </div>
          {series ? (
            <>
              <div style={{ height: 220 }}><LineChart h={220} min={0} max={1} marker={series.marker ?? undefined} fmt={v => 'Vigor ' + f1(v, 2)} labels={i => day(series.dates[i])} series={[{ v: series.real, color: '#2F8F46', area: true }, { v: series.forecast, color: '#EE6A1F', dash: true, band: [series.low, series.high] }]} /></div>
              <div className="axis">{monthAxis(series.dates, today).map(a => <span key={a}>{a}</span>)}</div>
            </>
          ) : <div className="empty" style={{ height: 220, display: 'grid', placeItems: 'center' }}>{focus ? (!vigor || vigor.loading ? 'Carregando curva de vigor…' : 'Curva de vigor indisponível.') : emptyMsg}</div>}
        </div>
        <div className="card pad">
          <h3 className="ttl">Fatores do modelo</h3>
          {(model !== undefined && ok ? data.fatores || [] : []).map(x => (
            <div key={x.fator} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="between" style={{ fontSize: 13 }}><span>{x.fator}</span><b style={{ fontWeight: 600 }}>{pct(x.peso)}</b></div>
              <div className="bar" style={{ flex: 'none', height: 8, borderRadius: 4 }}><i style={{ width: (x.peso || 0) + '%', background: '#2F8F46', borderRadius: 4 }} /></div>
            </div>
          ))}
          {!(ok && data.fatores?.length) && <span className="empty">{loading ? 'Carregando…' : 'Fatores indisponíveis.'}</span>}
          <div style={{ marginTop: 'auto', background: 'var(--dark)', color: '#F2F3EF', borderRadius: 12, padding: '12px 14px', fontSize: 13, lineHeight: 1.45 }}>
            <span className="ai-tag" style={{ marginRight: 6 }}>IA</span>
            {model && model.safras != null && model.sensores != null ? `Modelo treinado com ${model.safras} safras e leituras de ${model.sensores} sensores.` : 'Dados do treino indisponíveis.'}
            {' '}Clima real; leituras, safras e vigor do histórico são simulados.
            {generated ? ' Última atualização ' + ago(generated) + '.' : ''}
          </div>
        </div>
      </div>

      <div className="card clip">
        <div className="card-h pad"><h3 className="ttl">Previsão por talhão</h3>{ok && !!unlinked && !!items.length && <span className="sub" style={{ fontSize: 12 }}>{unlinked} talhão(ões) sem predição</span>}</div>
        <DataTable minW={720} rows={windows} rowKey={r => r.t.id} empty={emptyMsg} onRow={r => setFocusId(r.t.id)} rowStyle={r => (focus && r.t.id === focus.t.id ? { background: '#F4F8F2' } : undefined)}
          cols={[
            { k: 'id', label: 'Talhão', w: 'minmax(170px,1.3fr)', main: true, render: r => <b style={{ fontWeight: 600 }}>{r.t.id} · {r.t.nome}</b> },
            { k: 'cultura', label: 'Cultura', w: '100px', render: r => r.t.cultura },
            { k: 'prod', label: 'Produtividade', w: '150px', render: r => <span className="tnum"><b>{tons(r.talhao?.prod)}</b> <span style={{ color: trend(r.talhao?.variacao), fontSize: 12 }}>{signed(r.talhao?.variacao)}</span></span> },
            { k: 'janela', label: 'Janela de colheita', w: '160px', render: r => <span className="c-muted">{range(r.colheitaInicio, r.colheitaFim)}</span> },
            { k: 'conf', label: 'Confiança', w: '150px', render: r => (r.confianca == null ? <span className="c-muted">—</span> : <span className="row"><span className="bar"><i style={{ width: r.confianca + '%', background: '#2F7BC4' }} /></span><b style={{ fontSize: 12, fontWeight: 600 }}>{pct(r.confianca)}</b></span>) }
          ]} />
      </div>

      <div className="card pad">
        <div className="card-h" style={{ alignItems: 'flex-start' }}>
          <div className="tblock"><h3 className="ttl">Janela recomendada de colheita e exportação</h3><span className="sub">Modelo da plataforma de dados com clima, cultura, histórico do talhão e vigor</span></div>
          <div className="legend"><span><i className="sw" style={{ width: 14, height: 8, background: '#2F8F46' }} />Colheita</span><span><i className="sw" style={{ width: 14, height: 8, background: '#EE8A1F' }} />Exportação</span></div>
        </div>
        {!windows.length ? <span className="empty">{emptyMsg}</span> : (
          <div style={{ overflowX: 'auto' }}>
            <div style={{ minWidth: 640, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(170px,230px) 1fr', gap: 16 }}><span /><div className="axis" style={{ fontSize: 11 }}>{line.axis.map(a => <span key={a}>{day(a)}</span>)}</div></div>
              {windows.map((w, i) => (
                <div key={w.t.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(170px,230px) 1fr', gap: 16, alignItems: 'center', padding: '10px 0', borderTop: '1px solid var(--line2)' }}>
                  <div className="tblock"><span className="row" style={{ gap: 7, fontSize: 13, fontWeight: 600 }}><i className="cdot" style={{ background: cultColor(w.t.cultura) }} />{w.t.id} · {w.t.cultura}{w.t.variedade ? ' · ' + w.t.variedade : ''}</span><span style={{ fontSize: 11.5, color: 'var(--muted)', lineHeight: 1.35 }}>{w.motivo}</span></div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div style={{ position: 'relative', height: 36, borderRadius: 8, background: 'repeating-linear-gradient(90deg,#F7F8F5 0,#F7F8F5 calc(20% - 1px),#ECEEE8 calc(20% - 1px),#ECEEE8 20%)' }}>
                      {line.rows[i].colheita && <span style={{ position: 'absolute', top: 5, height: 11, left: line.rows[i].colheita.left + '%', width: line.rows[i].colheita.width + '%', borderRadius: 4, background: '#2F8F46' }} />}
                      {line.rows[i].exportacao && <span style={{ position: 'absolute', top: 20, height: 11, left: line.rows[i].exportacao.left + '%', width: line.rows[i].exportacao.width + '%', borderRadius: 4, background: '#EE8A1F' }} />}
                    </div>
                    <span style={{ fontSize: 11.5, color: 'var(--ink2)' }}>Colheita <b>{range(w.colheitaInicio, w.colheitaFim)}</b> · Exportação <b>{range(w.exportacaoInicio, w.exportacaoFim)}</b> · {w.destino}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <GrapeQuality />
    </div>
  );
}
