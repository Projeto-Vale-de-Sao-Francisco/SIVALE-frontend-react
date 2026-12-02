// Contrato novo: /propriedades, /readings/historico, resolver alertas e ultima_comunicacao.
import test from 'node:test';
import assert from 'node:assert/strict';

let n = 0;
async function load(responder) {
  const calls = [];
  globalThis.localStorage = { getItem: () => 'jwt', setItem() {}, removeItem() {} };
  globalThis.window = { dispatchEvent() {} };
  globalThis.fetch = async (url, opts) => {
    const u = new URL(url);
    calls.push({ path: u.pathname, query: Object.fromEntries(u.searchParams), method: opts.method });
    const r = responder(u, opts);
    return new Response(JSON.stringify(r?.status ? { message: r.message } : r), { status: r?.status ?? 200 });
  };
  const { AgroAPI } = await import('../src/api/client.js?f2' + ++n);
  AgroAPI.configure({ baseUrl: 'https://api.test' });
  AgroAPI.config.mock = false;
  return { api: AgroAPI, calls };
}

const PROP = (id, nome) => ({ id, empresa_id: 1, nome, municipio: 'Cidade', estado: 'PE', latitude: null, longitude: -40.5, area_total: 20, status: 'ativo', empresa: { id: 1, razao_social: 'Empresa Real', nome_fantasia: null } });
const LOTE = { id: 3, propriedade_id: 8, nome: 'Lote', status: 'ativo', propriedade: PROP(8, 'Com lote'), culturas: [] };

test('propriedades vêm de GET /propriedades, inclusive sem lote', async () => {
  const c = await load(u => (u.pathname === '/propriedades' ? [PROP(8, 'Com lote'), PROP(9, 'Sem lote')] : [LOTE]));
  const { fazendas, talhoes } = await c.api.talhoes.catalogo();
  assert.deepEqual(c.calls.map(x => x.path).sort(), ['/lotes', '/propriedades']);
  assert.deepEqual(fazendas.map(f => f.nome), ['Com lote', 'Sem lote']);
  assert.deepEqual([fazendas[1].prod, fazendas[1].lat, fazendas[1].lng], ['Empresa Real', undefined, -40.5]);
  assert.equal(talhoes.length, 1);
});

test('backend sem /propriedades (404): propriedades derivadas dos lotes', async () => {
  const c = await load(u => (u.pathname === '/propriedades' ? { status: 404, message: 'Cannot GET' } : [LOTE]));
  const { fazendas } = await c.api.talhoes.catalogo();
  assert.deepEqual(fazendas.map(f => f.nome), ['Com lote']);
});

test('outro erro em /propriedades não é escondido', async () => {
  const c = await load(u => (u.pathname === '/propriedades' ? { status: 500, message: 'falhou' } : [LOTE]));
  await assert.rejects(c.api.talhoes.catalogo(), /falhou/);
});

const MED = (id, data) => ({ id, sensor_id: 1, data_hora: data, temperatura: 25, umidade: 50, umidade_solo: 0, sensor: { id: 1, dispositivo: { id: 1, codigo: 'D-1', talhao_id: 3, talhao: { id: 3, propriedade_id: 8 } } }, alertas: [] });

test('exportação percorre /readings/historico página a página, sem repetir', async () => {
  const all = Array.from({ length: 2500 }, (_, i) => MED(i + 1, new Date(Date.UTC(2026, 10, 1) + i * 60000).toISOString())).reverse();
  const c = await load(u => {
    const page = +u.searchParams.get('page'), limit = +u.searchParams.get('limit');
    // a página 2 repete um item da 1 (inserção entre páginas)
    const data = all.slice((page - 1) * limit - (page === 2 ? 1 : 0), page * limit);
    return { data, meta: { page, limit, total: all.length, totalPages: Math.ceil(all.length / limit) } };
  });
  const r = await c.api.leituras.exportar({ propriedadeId: 8, dataInicio: '2026-11-01T00:00:00.000Z', dataFim: '2026-11-03T00:00:00.000Z' });
  assert.deepEqual(c.calls.map(x => x.query.page), ['1', '2', '3']);
  assert.deepEqual(c.calls[0].query, { propriedadeId: '8', dataInicio: '2026-11-01T00:00:00.000Z', dataFim: '2026-11-03T00:00:00.000Z', page: '1', limit: '1000' });
  assert.equal(r.rows.length, 2500);
  assert.ok(r.rows[0].data < r.rows[2499].data);
  assert.equal(r.rows[0].solo, 0);
  assert.equal(r.legacy, false);
});

test('backend sem /readings/historico (404): avisa para usar o caminho antigo', async () => {
  const c = await load(() => ({ status: 404, message: 'Cannot GET' }));
  const r = await c.api.leituras.exportar({ propriedadeId: 8, dataInicio: 'a', dataFim: 'b' });
  assert.deepEqual([r.legacy, r.rows], [true, []]);
});

test('resolver alerta usa PATCH /alerts/:id/resolve', async () => {
  const c = await load(() => ({ id: 7 }));
  await c.api.alertas.resolver(7);
  assert.deepEqual([c.calls[0].method, c.calls[0].path], ['PATCH', '/alerts/7/resolve']);
});

test('dispositivo traz a última comunicação registrada', async () => {
  const c = await load(() => [{ id: 1, codigo: 'D-1', status: 'ativo', talhao_id: 3, talhao: { propriedade_id: 8 }, sensores: [], ultima_comunicacao: '2026-11-01T12:00:00.000Z' }, { id: 2, codigo: 'D-2', status: 'ativo', talhao_id: 3, sensores: [], ultima_comunicacao: null }]);
  const [a, b] = await c.api.sensores.list();
  assert.deepEqual([a.ultimaComunicacao, b.ultimaComunicacao], ['2026-11-01T12:00:00.000Z', null]);
});
