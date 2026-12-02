// Regras das predições (contrato /predicoes do time de dados).

const DAY = 86400000;
const time = day => Date.parse(day + 'T00:00:00Z');
const dayOf = ms => new Date(ms).toISOString().slice(0, 10);
const round = v => +v.toFixed(2);

/**
 * Liga cada predição a um talhão do backend. Só vale vínculo explícito:
 * talhao_id enviado pela API ou código igual ao codigo do lote. Nunca por ordem ou nome.
 * Devolve Map(id do talhão na tela -> { codigo, talhao, janela }).
 */
export function linkPredictions({ talhoes, janelas }, lots) {
  const all = [...(talhoes || []), ...(janelas || [])];
  const out = new Map();
  lots.forEach(lot => {
    const hit = all.find(r => (r.talhaoId != null && r.talhaoId === lot.apiId) || (lot.codigo && r.codigo === lot.codigo));
    if (!hit) return;
    const same = list => (list || []).find(r => r.codigo === hit.codigo) || null;
    out.set(lot.id, { codigo: hit.codigo, talhao: same(talhoes), janela: same(janelas) });
  });
  return out;
}

const LEVELS = ['Baixo', 'Moderado', 'Alto'];

/** Pior risco entre os talhões vinculados. A API lista só quem não está em risco baixo. */
export function farmRisk(risk, codes) {
  if (!risk || !codes.length) return null;
  const rows = risk.filter(r => codes.includes(r.codigo));
  const nivel = rows.reduce((worst, r) => (LEVELS.indexOf(r.nivel) > LEVELS.indexOf(worst) ? r.nivel : worst), 'Baixo');
  return { nivel, rows };
}

/** Posições (em %) das janelas numa linha do tempo que começa em today (AAAA-MM-DD). */
export function timeline(windows, today) {
  const start = time(today);
  const ends = windows.flatMap(w => [w.colheitaFim, w.exportacaoFim]).filter(Boolean).map(time);
  const end = Math.max(start + 30 * DAY, ...ends);
  const span = end - start;
  const bar = (a, b) => {
    if (!a || !b || time(b) <= start) return null;
    const from = Math.max(start, time(a));
    return { left: round(((from - start) / span) * 100), width: round(((time(b) - from) / span) * 100) };
  };
  return {
    rows: windows.map(w => ({ colheita: bar(w.colheitaInicio, w.colheitaFim), exportacao: bar(w.exportacaoInicio, w.exportacaoFim) })),
    axis: [0, 1, 2, 3, 4, 5].map(i => dayOf(start + Math.round((span / DAY) * (i / 5)) * DAY))
  };
}

/** Séries do gráfico de vigor, um ponto por dia para o eixo respeitar o tempo real. */
export function vigorSeries({ medido = [], previsto = [] }) {
  const dates = [...medido, ...previsto].map(p => p.data).filter(Boolean).sort();
  if (!dates.length) return null;
  const first = time(dates[0]);
  const length = Math.round((time(dates[dates.length - 1]) - first) / DAY) + 1;
  const blank = () => Array(length).fill(null);
  const at = day => Math.round((time(day) - first) / DAY);
  const real = blank(), forecast = blank(), low = blank(), high = blank();
  let marker = null;
  medido.forEach(p => { if (p.vigor == null) return; real[at(p.data)] = p.vigor; marker = Math.max(marker ?? 0, at(p.data)); });
  // a previsão parte do último valor medido
  if (marker != null && previsto.length) forecast[marker] = low[marker] = high[marker] = real[marker];
  previsto.forEach(p => { const i = at(p.data); forecast[i] = p.vigor; low[i] = p.min; high[i] = p.max; });
  return { dates: Array.from({ length }, (_, i) => dayOf(first + i * DAY)), real, forecast, low, high, marker };
}
