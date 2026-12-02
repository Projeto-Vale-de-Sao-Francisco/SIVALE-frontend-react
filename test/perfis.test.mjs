// Perfis e permissões por propriedade (contrato do backend, seções 3 a 7).
import test from 'node:test';
import assert from 'node:assert/strict';

let n = 0;
async function load(responses) {
  const calls = [];
  const store = new Map();
  globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };
  globalThis.window = { dispatchEvent() {} };
  globalThis.fetch = async (url, opts) => {
    calls.push({ path: new URL(url).pathname, auth: opts.headers.Authorization });
    const r = responses.shift();
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status ?? 200 });
  };
  const { AgroAPI } = await import('../src/api/client.js?perfis' + ++n);
  AgroAPI.configure({ baseUrl: 'https://api.test' });
  AgroAPI.config.mock = false;
  return { api: AgroAPI, calls, token: () => store.get('campovivo.token') ?? null };
}
const session = () => import('../src/state/session.js');

const AGRONOMO = ['lotes:consultar', 'devices:consultar', 'readings:consultar', 'alerts:consultar', 'dashboard:consultar', 'predicoes:consultar', 'alerts:visualizar', 'alerts:resolver'];
const PRODUTOR = ['lotes:consultar', 'lotes:editar', 'devices:consultar', 'readings:consultar', 'alerts:consultar', 'alerts:visualizar', 'dashboard:consultar', 'predicoes:consultar'];
const PROPRIETARIO = [...PRODUTOR, 'devices:editar', 'alerts:resolver'];
const GLOBAIS = ['culturas:consultar', 'mercado:consultar', 'mercado:atualizar', 'predicoes:consultar', 'ia:qualidade-uva'];
const me = (tipo, propriedades = [], extra = {}) => ({ id: 7, nome: 'Ana', email: 'ana@example.com', tipo, acessoGlobal: false, propriedades, permissoesGlobais: tipo === 'COMUM' ? [] : GLOBAIS, ...extra });
const vinculo = (id, papel, permissoes) => ({ id, nome: 'P' + id, papel, permissoes });
const ADMIN = { ...me('ADMIN'), acessoGlobal: true, permissoesGlobais: ['lotes:editar', 'users:administrar', 'culturas:editar', 'mercado:editar'] };

test('/auth/me preserva acesso global, propriedades e permissões', async () => {
  const c = await load([{ body: me('AGRONOMO', [vinculo(10, 'AGRONOMO', AGRONOMO)]) }]);
  localStorage.setItem('campovivo.token', 'jwt');
  const u = await c.api.auth.me();
  assert.deepEqual([u.tipo, u.acessoGlobal, u.propriedades[0].papel, u.propriedades[0].permissoes.length, u.permissoesGlobais.length], ['AGRONOMO', false, 'AGRONOMO', 8, 5]);
});

test('login consulta /auth/me antes de liberar as telas', async () => {
  const { signIn } = await session();
  const c = await load([{ body: { accessToken: 'jwt', user: { id: 7, nome: 'Ana', email: 'a@b.c', tipo: 'PRODUTOR' } } }, { body: me('PRODUTOR', [vinculo(10, 'PRODUTOR', PRODUTOR)]) }]);
  const patch = await signIn(c.api, 'a@b.c', 'x');
  assert.deepEqual(c.calls.map(x => x.path), ['/auth/login', '/auth/me']);
  assert.equal(c.calls[1].auth, 'Bearer jwt');
  assert.equal(patch.logged, true);
  assert.equal(patch.user.propriedades[0].id, 10);
});

test('falha em /auth/me depois do login não libera a sessão', async () => {
  const { signIn } = await session();
  const c = await load([{ body: { accessToken: 'jwt', user: { id: 7, tipo: 'PRODUTOR' } } }, { status: 500, body: { message: 'x' } }]);
  await assert.rejects(signIn(c.api, 'a@b.c', 'x'));
  assert.equal(c.token(), null);
});

test('ADMIN com acesso global tem tudo, mesmo sem vínculos', async () => {
  const { accessFor } = await session();
  const a = accessFor(ADMIN, 999);
  assert.ok(Object.values(a.acc).every(v => v === 2));
  assert.equal(a.caps.alertsResolver, true);
  assert.equal(a.state, 'ok');
});

test('papel na propriedade selecionada define o que pode ser feito', async () => {
  const { accessFor } = await session();
  const u = me('PROPRIETARIO', [vinculo(10, 'AGRONOMO', AGRONOMO), vinculo(11, 'PROPRIETARIO', PROPRIETARIO), vinculo(12, 'PRODUTOR', PRODUTOR)]);
  const ag = accessFor(u, 10), pr = accessFor(u, 11), pd = accessFor(u, 12);
  // tipo PROPRIETARIO com papel AGRONOMO recebe capacidades de agrônomo
  assert.deepEqual([ag.acc.tal, ag.acc.eq, ag.acc.al, ag.caps.alertsResolver, ag.papel], [1, 1, 2, true, 'AGRONOMO']);
  assert.deepEqual([pr.acc.tal, pr.acc.eq, pr.acc.al, pr.caps.alertsResolver], [2, 2, 2, true]);
  assert.deepEqual([pd.acc.tal, pd.acc.eq, pd.acc.al, pd.caps.alertsResolver], [2, 1, 2, false]);
  for (const a of [ag, pr, pd]) assert.deepEqual([a.acc.adm, a.acc.mk, a.acc.ia, a.acc.faz, a.acc.overview, a.acc.mon], [0, 1, 1, 1, 1, 1]);
});

test('permissões de uma propriedade não valem em outra', async () => {
  const { accessFor } = await session();
  const a = accessFor(me('PROPRIETARIO', [vinculo(11, 'PROPRIETARIO', PROPRIETARIO)]), 99);
  assert.deepEqual([a.acc.tal, a.acc.eq, a.acc.al, a.acc.mapa, a.acc.mon, a.acc.overview], [0, 0, 0, 0, 0, 0]);
  assert.deepEqual([a.acc.mk, a.acc.ia, a.acc.faz], [1, 1, 1]);
});

test('conta classificada sem vínculos só tem as consultas globais', async () => {
  const { accessFor } = await session();
  const a = accessFor(me('AGRONOMO'), null);
  assert.equal(a.state, 'sem-vinculo');
  assert.deepEqual(Object.entries(a.acc).filter(([, v]) => v).map(([k]) => k).sort(), ['faz', 'ia', 'mk']);
});

test('COMUM fica aguardando classificação, sem nenhuma tela operacional', async () => {
  const { accessFor } = await session();
  const a = accessFor(me('COMUM', [vinculo(10, 'PROPRIETARIO', PROPRIETARIO)]), 10);
  assert.equal(a.state, 'pendente');
  assert.ok(Object.values(a.acc).every(v => v === 0));
});

test('backend antigo, sem acessoGlobal: aviso de versão e o mesmo acesso de antes', async () => {
  const { accessFor } = await session();
  const adm = accessFor({ id: 1, tipo: 'ADMIN' }, 1), outro = accessFor({ id: 2, tipo: 'COMUM' }, 1);
  assert.deepEqual([adm.state, adm.acc.adm, adm.acc.tal], ['legado', 2, 2]);
  assert.deepEqual([outro.state, outro.acc.adm, outro.acc.tal, outro.acc.mon], ['legado', 0, 1, 1]);
});

test('rótulos dos perfis', async () => {
  const { roleLabel } = await session();
  assert.deepEqual(['ADMIN', 'PROPRIETARIO', 'PRODUTOR', 'AGRONOMO', 'COMUM', 'OUTRO'].map(roleLabel), ['Administrador', 'Proprietário', 'Produtor', 'Agrônomo', 'Aguardando classificação', 'OUTRO']);
});
