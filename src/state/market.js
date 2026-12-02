// Visões do mercado a partir dos registros do banco.
// Uma série é sempre um único destino, moeda e unidade: preços diferentes não se misturam.

export const serieKey = r => [r.mercado, r.moeda, r.unidade].join('|');
const variation = (from, to) => (from && to && from !== to && from.precoNum ? +(((to.precoNum / from.precoNum) - 1) * 100).toFixed(4) : null);

export function marketView(rows, { culturaId, serie, days, now = Date.now() }) {
  const bySerie = new Map();
  rows.filter(r => r.culturaId === culturaId)
    .sort((a, b) => a.dataISO.localeCompare(b.dataISO))
    .forEach(r => { const k = serieKey(r); if (!bySerie.has(k)) bySerie.set(k, []); bySerie.get(k).push(r); });

  // última referência de cada série, com a variação sobre o registro anterior dela
  const references = [...bySerie].map(([key, list]) => ({ ...list[list.length - 1], key, change: variation(list[list.length - 2], list[list.length - 1]) }))
    .sort((a, b) => b.dataISO.localeCompare(a.dataISO));
  const selected = bySerie.has(serie) ? serie : references[0]?.key ?? null;
  const points = (bySerie.get(selected) || []).filter(r => Date.parse(r.dataISO) >= now - days * 86400000);
  const prices = points.map(r => r.precoNum);

  return {
    options: references.map(r => ({ v: r.key, label: r.mercado + ' · ' + r.moeda + '/' + r.unidade })),
    serie: selected,
    references,
    points,
    last: points[points.length - 1] ?? null,
    min: prices.length ? Math.min(...prices) : null,
    max: prices.length ? Math.max(...prices) : null,
    change: variation(points[0], points[points.length - 1])
  };
}
