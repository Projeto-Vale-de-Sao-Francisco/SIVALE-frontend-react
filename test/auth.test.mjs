// F0: login, sessão e perfis. Só o fetch, o localStorage e o window são substituídos.
import test from 'node:test';
import assert from 'node:assert/strict';

let n = 0;
async function load(responses = [], saved = null) {
  const store = new Map(saved ? [['campovivo.token', saved]] : []);
  const calls = [], events = [];
  globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };
  globalThis.window = { dispatchEvent: e => events.push(e.type) };
  globalThis.fetch = async (url, opts) => {
    calls.push({ url: String(url), ...opts });
    const r = responses.shift();
    if (r instanceof Error) throw r;
    return new Response(r.status === 204 ? null : JSON.stringify(r.body ?? {}), { status: r.status ?? 200 });
  };
  const { AgroAPI } = await import('../src/api/client.js?' + ++n);
  AgroAPI.configure({ baseUrl: 'https://api.test' });
  AgroAPI.config.mock = false;
  return { api: AgroAPI, calls, events, token: () => store.get('campovivo.token') ?? null };
}

const USER = { id: 7, nome: 'Chico', email: 'chico@example.com', tipo: 'COMUM' };

test('login envia email e senha e guarda o accessToken', async () => {
  const c = await load([{ body: { accessToken: 'jwt', user: USER } }]);
  const res = await c.api.auth.login('chico@example.com', 'x');
  assert.deepEqual(JSON.parse(c.calls[0].body), { email: 'chico@example.com', senha: 'x' });
  assert.equal(c.token(), 'jwt');
  assert.deepEqual(res.usuario, USER);
});

test('depois do login as requisições levam o Bearer', async () => {
  const c = await load([{ body: { accessToken: 'jwt', user: USER } }, { body: USER }]);
  await c.api.auth.login('chico@example.com', 'x');
  await c.api.auth.me();
  assert.equal(c.calls[1].headers.Authorization, 'Bearer jwt');
});

test('resposta de login sem accessToken é erro, não sessão', async () => {
  const c = await load([{ body: { user: USER } }]);
  await assert.rejects(c.api.auth.login('a@b.c', 'x'), /sem token/);
  assert.equal(c.token(), null);
});

test('401 no login não é "sessão expirada" e não leva token antigo', async () => {
  const c = await load([{ status: 401, body: { message: 'Unauthorized' } }], 'velho');
  await assert.rejects(c.api.auth.login('a@b.c', 'x'), /E-mail ou senha incorretos/);
  assert.equal(c.calls[0].headers.Authorization, undefined);
  assert.deepEqual(c.events, []);
});

test('401 com sessão limpa o token e avisa uma única vez', async () => {
  const c = await load([{ status: 401 }, { status: 401 }], 'jwt');
  await Promise.allSettled([c.api.auth.me(), c.api.auth.me()]);
  assert.equal(c.token(), null);
  assert.deepEqual(c.events, ['campovivo:unauthorized']);
});

test('lista de mensagens de validação vira um texto', async () => {
  const c = await load([{ status: 400, body: { message: ['email inválido', 'senha curta'] } }]);
  await assert.rejects(c.api.auth.login('a@b.c', 'x'), { message: 'email inválido · senha curta' });
});

test('me aceita o usuário direto da API', async () => {
  const c = await load([{ body: USER }], 'jwt');
  assert.deepEqual(await c.api.auth.me(), USER);
});

const session = () => import('../src/state/session.js');

test('só ADMIN vira administrador', async () => {
  const { roleFromTipo } = await session();
  assert.equal(roleFromTipo('ADMIN'), 'admin');
  for (const t of ['COMUM', 'OUTRO', '', undefined, 'admin ', 'Administrador']) assert.equal(roleFromTipo(t), 'comum', String(t));
});

test('perfil comum só consulta e não vê Administração', async () => {
  const { ACC, NAV } = await import('../src/data/mock.js');
  for (const [k] of NAV) assert.equal(ACC.comum[k], k === 'adm' ? 0 : 1, k);
});

test('sem token salvo não há o que restaurar', async () => {
  const c = await load();
  const { restoreSession } = await session();
  assert.equal(await restoreSession(c.api), null);
  assert.equal(c.calls.length, 0);
});

test('restaurar sessão valida em /auth/me antes de entrar', async () => {
  const c = await load([{ body: { ...USER, tipo: 'ADMIN' } }], 'jwt');
  const { restoreSession } = await session();
  const p = await restoreSession(c.api);
  assert.equal(c.calls[0].url, 'https://api.test/auth/me');
  assert.equal(p.logged, true);
  assert.equal(p.role, 'admin');
  assert.equal(p.user.nome, 'Chico');
});

test('token recusado ao restaurar não entra', async () => {
  const c = await load([{ status: 401 }], 'jwt');
  const { restoreSession } = await session();
  const p = await restoreSession(c.api);
  assert.notEqual(p.logged, true);
  assert.equal(c.token(), null);
  assert.match(p.loginErr, /sessão expirou/i);
});

test('API fora do ar ao restaurar não entra, mas mantém o token', async () => {
  const c = await load([new TypeError('offline')], 'jwt');
  const { restoreSession } = await session();
  const p = await restoreSession(c.api);
  assert.notEqual(p.logged, true);
  assert.equal(c.token(), 'jwt');
  assert.match(p.loginErr, /validar a sessão/i);
  assert.doesNotMatch(p.loginErr, /expirou/i);
});

test('e-mail de demonstração só existe no modo demonstração', async () => {
  const { loginEmailValue } = await session();
  assert.equal(loginEmailValue(null, 'demo@x.com', false), '');
  assert.equal(loginEmailValue(null, 'demo@x.com', true), 'demo@x.com');
  assert.equal(loginEmailValue('eu@x.com', 'demo@x.com', false), 'eu@x.com');
});
