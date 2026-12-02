// F1: lotes, propriedades e culturas, no formato do backend (ver CONTRATO-BACKEND.md).
import test from 'node:test';
import assert from 'node:assert/strict';

let n = 0;
async function load(responses = []) {
  const calls = [];
  globalThis.localStorage = { getItem: () => 'jwt', setItem() {}, removeItem() {} };
  globalThis.window = { dispatchEvent() {} };
  globalThis.fetch = async (url, opts) => {
    // estes testes simulam o backend anterior à rota de propriedades
    if (String(url).endsWith('/propriedades')) return new Response('{}', { status: 404 });
    calls.push({ url: String(url), method: opts.method, body: opts.body && JSON.parse(opts.body) });
    const r = responses.shift();
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status ?? 200 });
  };
  const { AgroAPI } = await import('../src/api/client.js?l' + ++n);
  AgroAPI.configure({ baseUrl: 'https://api.test' });
  AgroAPI.config.mock = false;
  return { api: AgroAPI, calls };
}

const PROP = { id: 8, empresa_id: 2, nome: 'Fazenda Azul', municipio: 'Petrolina', estado: 'PE', latitude: -9.4, longitude: -40.5, area_total: 120, status: 'ativo' };
const POLY = [[-9.39, -40.5], [-9.39, -40.49], [-9.4, -40.49]];
const LOTE = {
  id: 3, propriedade_id: 8, nome: 'Lote Norte', area: 12.5, poligono: POLY, status: 'ativo', propriedade: PROP,
  dispositivos: [{ id: 1 }, { id: 2 }],
  culturas: [
    { id: 20, cultura_id: 9, status: 'inativo', data_plantio: '2025-01-01T00:00:00.000Z', cultura: { id: 9, nome: 'Melão' }, colheitas: [] },
    { id: 21, cultura_id: 4, status: 'ativo', data_plantio: '2026-07-12T00:00:00.000Z', cultura: { id: 4, nome: 'Uva', variedade: 'Vitória' },
      colheitas: [{ id: 2, data_prevista: '2026-12-05T00:00:00.000Z', data_realizada: null }, { id: 1, data_prevista: '2025-01-01T00:00:00.000Z', data_realizada: '2025-01-02T00:00:00.000Z' }] }
  ]
};

test('catálogo vem de GET /lotes com cultura ativa, datas, área e polígono [lat,lng]', async () => {
  const c = await load([{ body: [LOTE] }]);
  const { talhoes } = await c.api.talhoes.catalogo();
  assert.equal(c.calls[0].url, 'https://api.test/lotes');
  const t = talhoes[0];
  assert.deepEqual(
    [t.id, t.apiId, t.farmId, t.nome, t.cultura, t.culturaId, t.variedade, t.plantio, t.colheita, t.area, t.nSens],
    ['L-3', 3, 8, 'Lote Norte', 'Uva', 4, 'Vitória', '12 jul 26', '05 dez 26', 12.5, 2]);
  assert.deepEqual(t.pts, POLY);
});

test('o que o backend não fornece fica nulo, nunca inventado', async () => {
  const c = await load([{ body: [LOTE] }]);
  const t = (await c.api.talhoes.catalogo()).talhoes[0];
  for (const k of ['hum', 'temp', 'solo', 'ph', 'prio', 'saude', 'est']) assert.equal(t[k], null, k);
});

test('lote sem polígono válido não ganha desenho inventado', async () => {
  const c = await load([{ body: [{ ...LOTE, poligono: null }, { ...LOTE, id: 4, poligono: [[1, 2]] }] }]);
  for (const t of (await c.api.talhoes.catalogo()).talhoes) assert.deepEqual(t.pts, []);
});

test('propriedades são derivadas dos lotes, sem repetir', async () => {
  const c = await load([{ body: [LOTE, { ...LOTE, id: 4 }, { ...LOTE, id: 5, status: 'inativo', propriedade_id: 9, propriedade: { ...PROP, id: 9, nome: 'B', latitude: null, longitude: null } }] }]);
  const { fazendas } = await c.api.talhoes.catalogo();
  assert.deepEqual(fazendas.map(f => f.id), [8, 9]);
  assert.deepEqual([fazendas[0].nome, fazendas[0].mun, fazendas[0].uf, fazendas[0].area, fazendas[0].prod], ['Fazenda Azul', 'Petrolina', 'PE', 120, '—']);
  assert.equal(fazendas[1].lat, undefined);
});

test('cadastro de lote envia o DTO do backend e nada além', async () => {
  const c = await load([{ body: LOTE }]);
  const saved = await c.api.talhoes.create({ nome: 'Lote Norte', culturaId: 4, area: 12.3456, pts: POLY, plantio: '12/07/2026', colheita: '' }, 8);
  assert.equal(c.calls[0].url, 'https://api.test/lotes');
  assert.equal(c.calls[0].method, 'POST');
  assert.deepEqual(c.calls[0].body, { nome: 'Lote Norte', propriedade_id: 8, cultura_id: 4, area: 12.35, poligono: POLY, data_plantio: '2026-07-12', situacao: 'ativo' });
  assert.equal(saved.id, 'L-3');
});

test('cadastro sem cultura ou data de plantio não chega à API', async () => {
  const c = await load();
  const base = { nome: 'X', culturaId: 4, area: 1, pts: POLY, plantio: '12/07/2026' };
  await assert.rejects(c.api.talhoes.create({ ...base, culturaId: undefined }, 8), /cultura/i);
  await assert.rejects(c.api.talhoes.create({ ...base, plantio: 'a definir' }, 8), /plantio/i);
  await assert.rejects(c.api.talhoes.create({ ...base, colheita: 'amanhã' }, 8), /colheita/i);
  assert.equal(c.calls.length, 0);
});

test('edição usa PATCH e envia só nome e previsão de colheita', async () => {
  const c = await load([{ body: LOTE }]);
  await c.api.talhoes.update({ apiId: 3, id: 'L-3', nome: 'Novo', cultura: 'Uva', plantio: '12 jul 26', colheita: '10 dez 26' });
  assert.equal(c.calls[0].url, 'https://api.test/lotes/3');
  assert.equal(c.calls[0].method, 'PATCH');
  assert.deepEqual(c.calls[0].body, { nome: 'Novo', previsao_colheita: '2026-12-10' });
});

test('cadastro de cultura não envia traço no lugar de campo vazio', async () => {
  const c = await load([{ body: { id: 1, nome: 'Acerola' } }]);
  await c.api.culturas.create({ nome: 'Acerola', variedade: '—', temp: '22 – 30 °C', umid: '—', ciclo: '—', desc: '—' });
  assert.deepEqual(c.calls[0].body, { nome: 'Acerola', temperatura_min: 22, temperatura_max: 30 });
});

test('cultura sem dados opcionais mostra traço', async () => {
  const c = await load([{ body: [{ id: 1, nome: 'Uva', variedade: null, descricao: null, temperatura_min: null }] }]);
  const [u] = await c.api.culturas.list();
  assert.deepEqual([u.variedade, u.desc, u.temp, u.umid, u.ciclo], ['', '', '—', '—', '—']);
});

test('no modo API o estado começa sem dados de demonstração', async () => {
  const { initialData } = await import('../src/state/catalog.js');
  for (const [k, v] of Object.entries(initialData(false))) {
    if (Array.isArray(v)) assert.deepEqual(v, [], k); else assert.equal(v, null, k);
  }
  assert.ok(initialData(true).fazendas.length > 0 && initialData(true).sel === 'T-02');
});

test('catálogo aplica a seleção na primeira propriedade; vazio continua vazio', async () => {
  const { catalogPatch } = await import('../src/state/catalog.js');
  const p = catalogPatch({ fazendas: [{ id: 9 }, { id: 8 }], talhoes: [{ id: 'L-3', farmId: 8 }] }, { farm: 5, sel: 'T-02' });
  assert.deepEqual([p.farm, p.alertFarm, p.sel, p.monT, p.catalog], [0, 0, null, null, 'ok']);
  const keep = catalogPatch({ fazendas: [{ id: 9 }, { id: 8 }], talhoes: [{ id: 'L-3', farmId: 8 }] }, { farm: 1, fazendas: [{ id: 9 }, { id: 8 }], sel: 'L-3' });
  assert.deepEqual([keep.farm, keep.sel], [1, 'L-3']);
  const empty = catalogPatch({ fazendas: [], talhoes: [] }, {});
  assert.deepEqual([empty.fazendas, empty.talhoes], [[], []]);
});

test('talhão sem leitura é "Sem dados", não "Crítico"', async () => {
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  const { stOf } = await import('../src/state/model.js');
  (await import('../src/api/client.js')).default.config.mock = true;
  assert.deepEqual(stOf({ solo: null, temp: null }), ['Sem dados', 'mute']);
  assert.deepEqual(stOf({ solo: 30, temp: 25 }), ['Crítico', 'crit']);
});

test('média, máximo e mínimo ignoram valores ausentes', async () => {
  const { avgOf, maxOf, minOf } = await import('../src/lib/format.js');
  assert.deepEqual([avgOf([null, 10, 20]), maxOf([null, -3]), minOf([null, 5])], [15, -3, 5]);
  assert.deepEqual([avgOf([null]), maxOf([]), minOf([undefined])], [null, null, null]);
});
