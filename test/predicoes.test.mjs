// Predições: contrato docs/CONTRATO_PREDICOES.md do data-platform (commit 48e5c42).
import test from 'node:test';
import assert from 'node:assert/strict';

let n = 0;
async function load(responder) {
  const calls = [];
  globalThis.localStorage = { getItem: () => 'jwt', setItem() {}, removeItem() {} };
  globalThis.window = { dispatchEvent() {} };
  globalThis.fetch = async (url, opts) => {
    const u = new URL(url);
    calls.push({ path: u.pathname, query: Object.fromEntries(u.searchParams), auth: opts.headers.Authorization });
    const r = responder(u);
    return new Response(JSON.stringify(r?.status ? { message: r.message } : r), { status: r?.status ?? 200 });
  };
  const { AgroAPI } = await import('../src/api/client.js?p' + ++n);
  AgroAPI.configure({ baseUrl: 'https://api.test' });
  AgroAPI.config.mock = false;
  return { api: AgroAPI, calls };
}
const rules = () => import('../src/state/predictions.js');

// o $queryRaw do Prisma entrega datas como ISO completo e numeric como texto
const TALHAO = { talhao_codigo: 'T-01', cultura: 'Manga', variedade: 'Palmer', produtividade_prevista: '28.40', produtividade_p05: '26', produtividade_p95: '31', variacao_safra_anterior_pct: '-4.2', colheita_inicio: '2026-12-08T00:00:00.000Z', colheita_fim: '2026-12-19T00:00:00.000Z', confianca_colheita_pct: 73, gerado_em: '2026-11-25T09:00:00.000Z' };
const JANELA = { talhao_codigo: 'T-01', colheita_inicio: '2026-12-08', colheita_fim: '2026-12-19', exportacao_inicio: '2026-12-15', exportacao_fim: '2026-12-29', destino: 'Destino A', motivo: 'm', confianca: 73 };

test('previsões por talhão viram números e datas de calendário, com token', async () => {
  const c = await load(() => [TALHAO]);
  const [t] = await c.api.predicoes.talhoes();
  assert.deepEqual(c.calls[0], { path: '/predicoes/talhoes', query: {}, auth: 'Bearer jwt' });
  assert.deepEqual([t.codigo, t.talhaoId, t.prod, t.prodMin, t.prodMax, t.variacao, t.colheitaInicio, t.colheitaFim, t.confianca], ['T-01', null, 28.4, 26, 31, -4.2, '2026-12-08', '2026-12-19', 73]);
});

test('janelas mantêm as datas reais, sem contar dias a partir de uma data fixa', async () => {
  const c = await load(() => [JANELA]);
  const [j] = await c.api.predicoes.janelas();
  assert.equal(c.calls[0].path, '/predicoes/janelas');
  assert.deepEqual([j.colheitaInicio, j.exportacaoFim, j.destino, j.confianca], ['2026-12-08', '2026-12-29', 'Destino A', 73]);
});

test('campo ausente continua ausente', async () => {
  const c = await load(() => [{ talhao_codigo: 'T-02', produtividade_prevista: null }]);
  const [t] = await c.api.predicoes.talhoes();
  assert.deepEqual([t.prod, t.variacao, t.colheitaInicio, t.confianca], [null, null, null, null]);
});

test('fatores, modelo e vigor aceitam o formato do queryRaw', async () => {
  const c = await load(u => (u.pathname.endsWith('fatores') ? [{ fator: 'Histórico', peso_pct: '57' }] : u.pathname.endsWith('modelo') ? [{ n_safras: '197', n_sensores: '36', treinado_em: '2026-11-25T08:00:00.000Z' }] : { medido: [{ data: '2026-11-20T00:00:00.000Z', vigor: '0.59', observado: true }], previsto: [{ data: '2026-12-01', vigor_previsto: 0.61, vigor_p05: 0.55, vigor_p95: 0.66 }] }));
  assert.deepEqual(await c.api.predicoes.fatores(), [{ fator: 'Histórico', peso: 57 }]);
  assert.deepEqual(await c.api.predicoes.modelo(), { safras: 197, sensores: 36, treinadoEm: '2026-11-25T08:00:00.000Z' });
  const v = await c.api.predicoes.vigor('T-01');
  assert.equal(c.calls[2].path, '/predicoes/vigor/T-01');
  assert.deepEqual([v.medido[0], v.previsto[0]], [{ data: '2026-11-20', vigor: 0.59 }, { data: '2026-12-01', vigor: 0.61, min: 0.55, max: 0.66 }]);
});

test('risco em formato inesperado é erro, nunca "risco baixo"', async () => {
  const ruim = await load(() => ({ nivel: 'Alto' }));
  await assert.rejects(ruim.api.predicoes.risco(), /formato/i);
  const bom = await load(() => ({ talhoes: [{ talhao_codigo: 'T-01', nivel: 'Alto', motivo: 'calor' }] }));
  assert.deepEqual(await bom.api.predicoes.risco(), [{ codigo: 'T-01', talhaoId: null, nivel: 'Alto', motivo: 'calor' }]);
});

test('lote leva o codigo quando o backend informar', async () => {
  const c = await load(() => [{ id: 3, codigo: 'T-01', propriedade_id: 8, nome: 'x', status: 'ativo', culturas: [] }, { id: 4, propriedade_id: 8, nome: 'y', status: 'ativo', culturas: [] }]);
  assert.deepEqual((await c.api.talhoes.catalogo()).talhoes.map(t => t.codigo), ['T-01', null]);
});

const lots = [{ id: 'L-3', apiId: 3, codigo: null }, { id: 'L-4', apiId: 4, codigo: 'BV-01' }, { id: 'L-5', apiId: 5, codigo: null }];

test('predição só se liga ao talhão por talhao_id ou pelo codigo do lote', async () => {
  const { linkPredictions } = await rules();
  const row = (codigo, talhaoId = null) => ({ codigo, talhaoId });
  const links = linkPredictions({ talhoes: [row('T-01', 3), row('BV-01'), row('T-05'), row('L-5')], janelas: [{ codigo: 'T-01', talhaoId: null, destino: 'A' }] }, lots);
  assert.deepEqual([...links.keys()].sort(), ['L-3', 'L-4']);
  assert.equal(links.get('L-3').codigo, 'T-01');
  assert.equal(links.get('L-3').janela.destino, 'A');
  assert.equal(links.get('L-4').janela, null);
});

test('sem vínculo não há palpite por ordem ou nome', async () => {
  const { linkPredictions } = await rules();
  assert.equal(linkPredictions({ talhoes: [{ codigo: 'T-01', talhaoId: null }], janelas: [] }, [lots[0], lots[2]]).size, 0);
});

test('risco da propriedade é o pior entre os talhões vinculados', async () => {
  const { farmRisk } = await rules();
  const risk = [{ codigo: 'T-01', nivel: 'Moderado' }, { codigo: 'BV-01', nivel: 'Alto' }, { codigo: 'TI-9', nivel: 'Alto' }];
  assert.equal(farmRisk(risk, ['T-01', 'BV-01']).nivel, 'Alto');
  assert.equal(farmRisk(risk, ['T-01']).nivel, 'Moderado');
  assert.equal(farmRisk(risk, ['T-07']).nivel, 'Baixo');
  assert.equal(farmRisk(risk, []), null);
  assert.equal(farmRisk(null, ['T-01']), null);
});

test('linha do tempo começa hoje e corta janelas passadas', async () => {
  const { timeline } = await rules();
  const t = timeline([{ colheitaInicio: '2026-11-30', colheitaFim: '2026-12-10', exportacaoInicio: '2026-12-10', exportacaoFim: '2027-01-24' }, { colheitaInicio: '2026-11-01', colheitaFim: '2026-11-10', exportacaoInicio: null, exportacaoFim: null }], '2026-11-25');
  assert.deepEqual(t.rows[0].colheita, { left: 8.33, width: 16.67 });
  assert.equal(t.rows[0].exportacao.left + t.rows[0].exportacao.width, 100);
  assert.deepEqual([t.rows[1].colheita, t.rows[1].exportacao], [null, null]);
  assert.equal(t.axis[0], '2026-11-25');
  assert.equal(t.axis.at(-1), '2027-01-24');
});

test('curva de vigor respeita o tempo entre as datas e une medido e previsto', async () => {
  const { vigorSeries } = await rules();
  const s = vigorSeries({ medido: [{ data: '2026-11-01', vigor: 0.5 }, { data: '2026-11-03', vigor: 0.6 }], previsto: [{ data: '2026-11-10', vigor: 0.7, min: 0.65, max: 0.75 }] });
  assert.equal(s.dates.length, 10);
  assert.deepEqual([s.real[0], s.real[1], s.real[2], s.forecast[2], s.forecast[9], s.low[9], s.high[2], s.marker], [0.5, null, 0.6, 0.6, 0.7, 0.65, 0.6, 2]);
  assert.equal(vigorSeries({ medido: [], previsto: [] }), null);
});

test('estado inicial das predições é vazio', async () => {
  const { initialData } = await import('../src/state/catalog.js');
  for (const mock of [true, false]) assert.deepEqual([initialData(mock).apiPred, initialData(mock).apiVigor], [null, null]);
});
