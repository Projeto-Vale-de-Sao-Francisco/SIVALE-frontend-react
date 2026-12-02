// Regras sobre leituras reais. Nada aqui preenche valor ausente.

/** Por talhão: o valor mais recente de cada medida. lidoEm = horário da leitura mais nova. */
export function telemetryByTalhao(rows) {
  const out = {};
  [...rows].filter(r => r.data).sort((a, b) => b.data.localeCompare(a.data)).forEach(r => {
    const t = out[r.talId] || (out[r.talId] = { temp: null, hum: null, solo: null, ph: null, lidoEm: r.data });
    for (const k of ['temp', 'hum', 'solo']) if (t[k] == null && r[k] != null) t[k] = r[k];
  });
  return out;
}

const outside = (v, lo, hi) => v != null && ((lo != null && v < lo) || (hi != null && v > hi));
const comparable = (v, lo, hi) => v != null && (lo != null || hi != null);

/** Compara temperatura e umidade do ar com a faixa da cultura. O backend não define faixa de solo. */
export function statusByCulture(l, lim) {
  if (l.temp == null && l.hum == null && l.solo == null) return ['Sem dados', 'mute'];
  if (!lim || !(comparable(l.temp, lim.tempMin, lim.tempMax) || comparable(l.hum, lim.humMin, lim.humMax))) return ['Sem parâmetros', 'mute'];
  return outside(l.temp, lim.tempMin, lim.tempMax) || outside(l.hum, lim.humMin, lim.humMax) ? ['Fora da faixa', 'warn'] : ['Normal', 'ok'];
}

/** Célula de CSV: texto que começaria uma fórmula na planilha é neutralizado. */
export const csvCell = v => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(v);
  const s = /^[=+\-@]/.test(v) ? "'" + v : String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

export const readingsCsv = (rows, cultureByTalhao) => ['sensor,talhao,cultura,data_hora,temperatura,umidade,umidade_solo_pct']
  .concat(rows.map(r => [r.sensor, r.talId, cultureByTalhao[r.talId], r.data, r.temp, r.hum, r.solo].map(csvCell).join(',')))
  .join('\n');
