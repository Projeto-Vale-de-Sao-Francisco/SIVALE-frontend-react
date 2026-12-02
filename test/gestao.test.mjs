// F1: resumo do painel, mercado, logística e usuários no formato do backend.
import test from 'node:test';
import assert from 'node:assert/strict';

let n = 0;
async function load(responder) {
  const calls = [];
  globalThis.localStorage = { getItem: () => 'jwt', setItem() {}, removeItem() {} };
  globalThis.window = { dispatchEvent() {} };
  globalThis.fetch = async (url, opts) => {
    const u = new URL(url);
    calls.push({ path: u.pathname, query: Object.fromEntries(u.searchParams), method: opts.method, body: opts.body && JSON.parse(opts.body) });
    return new Response(JSON.stringify(responder(u, opts) ?? {}), { status: 200 });
  };
  const { AgroAPI } = await import('../src/api/client.js?g' + ++n);
  AgroAPI.configure({ baseUrl: 'https://api.test' });
  AgroAPI.config.mock = false;
  return { api: AgroAPI, calls };
}
const paged = items => u => { const page = +u.searchParams.get('page'), limit = +u.searchParams.get('limit'); return { data: items.slice((page - 1) * limit, page * limit), meta: { page, limit, total: items.length, totalPages: Math.ceil(items.length / limit) } }; };

test('resumo do painel: total, hoje e última hora vêm de três consultas filtradas', async () => {
  const c = await load(u => ({ total_leituras: !u.searchParams.get('data_inicio') ? 500 : Date.now() - Date.parse(u.searchParams.get('data_inicio')) <= 3601000 ? 4 : 40 }));
  const now = new Date(); now.setHours(15, 0, 0, 0);
  const real = Date.now; Date.now = () => now.getTime();
  try {
    const r = await c.api.dashboard.leituras(8);
    assert.deepEqual(r, { propriedadeId: 8, total: 500, hoje: 40, ultimaHora: 4, resumo: null });
  } finally { Date.now = real; }
  assert.deepEqual(c.calls.map(x => [x.path, x.query.propriedade_id]), Array(3).fill(['/dashboard/resumo', '8']));
  assert.equal(new Date(c.calls[1].query.data_inicio).getHours(), 0);
});

const VALOR = { id: 1, cultura_id: 4, cultura: { id: 4, nome: 'Uva' }, mercado_destino: 'Roterdã', pais_destino: 'Países Baixos', preco: '12.5', moeda: 'EUR', unidade_medida: 'kg', data_referencia: '2026-11-15T00:00:00.000Z', demanda_estimada: 1200 };

test('mercado lê todas as páginas e preserva moeda, unidade e data', async () => {
  const c = await load(paged(Array.from({ length: 230 }, (_, i) => ({ ...VALOR, id: i + 1 }))));
  const r = await c.api.mercado.list();
  assert.equal(r.rows.length, 230);
  assert.equal(r.truncated, false);
  assert.deepEqual(c.calls.map(x => x.query.page), ['1', '2', '3']);
  const x = r.rows[0];
  assert.deepEqual([x.culturaId, x.cultura, x.mercado, x.pais, x.precoNum, x.preco, x.moeda, x.unidade, x.data, x.demanda], [4, 'Uva', 'Roterdã', 'Países Baixos', 12.5, '12,50', 'EUR', 'kg', '15/11/2026', '1200']);
});

test('cadastro de mercado envia o DTO do backend', async () => {
  const c = await load(() => VALOR);
  await c.api.mercado.create({ culturaId: 4, mercado: 'Roterdã', pais: 'Países Baixos', preco: '1.234,50', moeda: 'eur', unidade: 'kg', data: '15/11/2026', demanda: '—' });
  assert.deepEqual(c.calls[0].body, { cultura_id: 4, mercado_destino: 'Roterdã', pais_destino: 'Países Baixos', preco: '1234.50', moeda: 'EUR', unidade_medida: 'kg', data_referencia: '2026-11-15' });
});

test('cadastro de mercado incompleto não chega à API', async () => {
  const c = await load(() => VALOR);
  const ok = { culturaId: 4, mercado: 'm', pais: 'p', preco: '1,5', moeda: 'EUR', unidade: 'kg', data: '15/11/2026' };
  for (const [campo, valor, msg] of [['preco', 'abc', /preço/i], ['preco', '0', /preço/i], ['moeda', 'R$', /moeda/i], ['data', 'ontem', /data/i], ['pais', '—', /país/i], ['demanda', 'Alta', /demanda/i]]) {
    await assert.rejects(c.api.mercado.create({ ...ok, [campo]: valor }), msg, campo);
  }
  assert.equal(c.calls.length, 0);
});

test('série de mercado nunca mistura moeda ou unidade', async () => {
  const { marketView } = await import('../src/state/market.js');
  const r = (data, precoNum, moeda = 'EUR', mercado = 'Roterdã') => ({ culturaId: 4, mercado, pais: 'x', moeda, unidade: 'kg', dataISO: data, precoNum });
  const rows = [r('2026-11-20T00:00:00.000Z', 12), r('2026-11-01T00:00:00.000Z', 10), r('2026-11-10T00:00:00.000Z', 50, 'BRL'), r('2025-01-01T00:00:00.000Z', 8), r('2026-11-02T00:00:00.000Z', 3, 'EUR', 'Londres')];
  const v = marketView(rows, { culturaId: 4, serie: null, days: 90, now: Date.parse('2026-11-25T00:00:00.000Z') });
  assert.equal(v.options.length, 3);
  assert.equal(v.serie, 'Roterdã|EUR|kg');
  assert.deepEqual(v.points.map(p => p.precoNum), [10, 12]);
  assert.deepEqual([v.last.precoNum, v.min, v.max, v.change], [12, 10, 12, 20]);
  const ref = v.references.find(x => x.key === 'Roterdã|EUR|kg');
  assert.deepEqual([ref.precoNum, ref.change], [12, 20]);
});

test('período sem registros fica vazio, sem inventar variação', async () => {
  const { marketView } = await import('../src/state/market.js');
  const v = marketView([{ culturaId: 4, mercado: 'm', moeda: 'EUR', unidade: 'kg', dataISO: '2025-01-01T00:00:00.000Z', precoNum: 8 }], { culturaId: 4, serie: 'outra', days: 30, now: Date.parse('2026-11-25T00:00:00.000Z') });
  assert.deepEqual([v.points, v.last, v.min, v.change], [[], null, null, null]);
  assert.equal(v.references[0].change, null);
  assert.deepEqual(marketView([], { culturaId: 4, days: 30, now: 0 }).references, []);
});

test('resumo de mercado mantém moeda e unidade por grupo', async () => {
  const c = await load(() => ({ grupos: [{ cultura: { id: 4, nome: 'Uva' }, moeda: 'EUR', unidade_medida: 'kg', preco_medio: '11.333333', quantidade_registros: 3 }] }));
  assert.deepEqual(await c.api.mercado.resumo(), [{ cultura: 'Uva', moeda: 'EUR', unidade: 'kg', medio: 11.333333, registros: 3 }]);
  assert.equal(c.calls[0].path, '/mercado/resumo');
});

test('logística não faz parte do app: sem cliente, sem estado e sem dados iniciais', async () => {
  const c = await load(() => []);
  assert.equal(c.api.logistica, undefined);
  assert.equal(c.api.rotas, undefined);
  assert.equal(c.api._internals.MAP.logistica, undefined);
  const { initialData } = await import('../src/state/catalog.js');
  for (const mock of [true, false]) for (const k of ['logInfos', 'apiLogistica']) assert.equal(k in initialData(mock), false, k);
});

const USER = { id: 1, nome: 'Pessoa', cpf: '11122233344', email: 'p@x.com', telefone: '87999999999', tipo: 'COMUM', vinculo: 'Fazenda', status: 'INATIVO', createdAt: '2026-11-01T12:00:00.000Z' };

test('usuários vêm de /users paginado, sem CPF nem último acesso', async () => {
  const c = await load(paged([USER, { ...USER, id: 2, tipo: 'ADMIN', status: 'ATIVO' }]));
  const { rows } = await c.api.usuarios.list();
  assert.equal(c.calls[0].path, '/users');
  assert.deepEqual([rows[0].nome, rows[0].perfil, rows[0].escopo, rows[0].status, rows[0].desde], ['Pessoa', 'Aguardando classificação', 'Fazenda', 'Inativo', '01/11/2026']);
  assert.equal(rows[1].perfil, 'Administrador');
  assert.equal('cpf' in rows[0], false);
  assert.equal('ult' in rows[0], false);
});

test('cadastro de usuário usa /users/admin com tipo e status do backend', async () => {
  const c = await load(() => USER);
  await c.api.usuarios.create({ nome: 'Pessoa', cpf: '111.222.333-44', email: 'p@x.com', tel: '(87) 99999-9999', senha: 'abc12345', perfil: 'COMUM', escopo: 'Fazenda', status: 'ATIVO' });
  assert.deepEqual([c.calls[0].method, c.calls[0].path], ['POST', '/users/admin']);
  assert.deepEqual(c.calls[0].body, { nome: 'Pessoa', cpf: '111.222.333-44', email: 'p@x.com', telefone: '(87) 99999-9999', senha: 'abc12345', tipo: 'COMUM', vinculo: 'Fazenda', status: 'ATIVO' });
  await assert.rejects(c.api.usuarios.create({ nome: 'P', cpf: '—', email: 'p@x.com' }), /CPF/);
  await assert.rejects(c.api.usuarios.create({ nome: 'P', cpf: '1', email: 'p@x.com', tel: '1', escopo: 'x', senha: 'abc12345', perfil: 'GERENTE' }), /perfil/i);
  await assert.rejects(c.api.usuarios.create({ nome: 'P', cpf: '1', email: 'p@x.com', tel: '1', escopo: 'x', senha: '' }), /senha/i);
  assert.equal(c.calls.length, 1);
});
