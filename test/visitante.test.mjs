// Acesso visitante (POST /auth/visitante): token só em memória, somente leitura,
// sem alertas, IoT, cadastros, equipe ou administração.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

let n = 0;
async function load(responses = [], saved = null) {
  const store = new Map(saved ? [['campovivo.token', saved]] : []);
  const calls = [], events = [];
  globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };
  globalThis.window = { dispatchEvent: e => events.push(e.type) };
  globalThis.fetch = async (url, opts) => {
    calls.push({ method: opts.method, path: new URL(url).pathname, auth: opts.headers.Authorization, body: opts.body });
    const r = responses.shift() || { status: 500 };
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status ?? 200 });
  };
  const { AgroAPI } = await import('../src/api/client.js?visitante' + ++n);
  AgroAPI.configure({ baseUrl: 'https://api.test' });
  AgroAPI.config.mock = false;
  return { api: AgroAPI, calls, events, saved: () => store.get('campovivo.token') ?? null };
}
const session = () => import('../src/state/session.js');

const CONSULTA = ['lotes:consultar', 'devices:consultar', 'readings:consultar', 'dashboard:consultar', 'predicoes:consultar'];
const VIS_USER = { id: 4, nome: 'Visitante SIVALE', email: 'teste@example.com', tipo: 'COMUM', visitante: true };
const emitido = (token = 'vjwt') => ({ body: { accessToken: token, tokenType: 'Bearer', expiresIn: 900, user: VIS_USER, somenteLeitura: true, propriedadesPermitidas: [3, 4, 5] } });
const ME = (extra = {}) => ({ ...VIS_USER, visitante: true, somenteLeitura: true, acessoGlobal: false, permissoesGlobais: [], propriedades: [3, 4, 5].map(id => ({ id, nome: 'P' + id, papel: 'VISITANTE', permissoes: CONSULTA })), ...extra });

test('emissão: POST /auth/visitante com corpo vazio e sem Authorization', async () => {
  const c = await load([emitido()], 'token-antigo');
  const r = await c.api.auth.visitor();
  assert.deepEqual([c.calls[0].method, c.calls[0].path, c.calls[0].auth, c.calls[0].body], ['POST', '/auth/visitante', undefined, '{}']);
  assert.equal(r.expiresIn, 900);
  assert.equal(r.usuario.visitante, true);
});

test('token de visitante fica só em memória e vai como Bearer nas consultas', async () => {
  const c = await load([emitido(), { body: ME() }]);
  await c.api.auth.visitor();
  assert.equal(c.saved(), null, 'não pode ir para o localStorage');
  assert.equal(c.api.auth.isVisitor, true);
  await c.api.auth.me();
  assert.equal(c.calls[1].auth, 'Bearer vjwt');
});

test('serviço desligado, ausente ou limitado vira mensagem clara e não abre sessão', async () => {
  for (const [status, msg] of [[503, /indisponível no momento/], [404, /ainda não está disponível/], [429, /Aguarde um minuto/]]) {
    const c = await load([{ status, body: { message: 'x' } }]);
    await assert.rejects(c.api.auth.visitor(), msg);
    assert.equal(c.api.auth.token, null);
  }
});

test('resposta sem visitante=true não é aceita como acesso de visitante', async () => {
  const c = await load([{ body: { accessToken: 'x', user: { ...VIS_USER, visitante: false } } }]);
  await assert.rejects(c.api.auth.visitor(), /inválida/);
  assert.equal(c.api.auth.token, null);
});

test('sair como visitante só descarta o token (não chama /auth/logout)', async () => {
  const c = await load([emitido()]);
  await c.api.auth.visitor();
  await c.api.auth.logout();
  assert.equal(c.calls.length, 1);
  assert.equal(c.api.auth.token, null);
  assert.equal(c.api.auth.isVisitor, false);
});

test('renovação troca o token; renovação que chega depois de sair é descartada', async () => {
  const c = await load([emitido('v1'), emitido('v2'), emitido('v3')]);
  await c.api.auth.visitor();
  assert.equal((await c.api.auth.renewVisitor()).expiresIn, 900);
  assert.equal(c.api.auth.token, 'v2');
  assert.equal(c.calls[1].auth, undefined, 'renovação também é sem Authorization');
  const late = c.api.auth.renewVisitor();
  await c.api.auth.logout();
  assert.equal(await late, null);
  assert.equal(c.api.auth.token, null);
});

test('401 com token de visitante encerra a sessão', async () => {
  const c = await load([emitido(), { status: 401 }]);
  await c.api.auth.visitor();
  await assert.rejects(c.api.auth.me());
  assert.equal(c.api.auth.token, null);
  assert.deepEqual(c.events, ['campovivo:unauthorized']);
});

test('signInVisitor confirma o perfil em /auth/me antes de liberar as telas', async () => {
  const { signInVisitor } = await session();
  const c = await load([emitido(), { body: ME() }]);
  const p = await signInVisitor(c.api);
  assert.equal(p.logged, true);
  assert.equal(p.user.visitante, true);
  assert.equal(p.expiresIn, 900);

  const d = await load([emitido(), { body: { ...ME(), visitante: false } }]);
  await assert.rejects(signInVisitor(d.api), /não confirmou/);
  assert.equal(d.api.auth.token, null);
});

test('acesso do visitante: só consulta, sem alertas, IoT, cadastros ou administração', async () => {
  const { accessFor, canManageTeam } = await session();
  // mesmo que o backend devolvesse permissões de escrita, a interface não oferece edição
  const user = ME({ propriedades: [{ id: 3, nome: 'P3', papel: 'VISITANTE', permissoes: [...CONSULTA, 'lotes:editar', 'alerts:consultar', 'alerts:resolver'] }] });
  const a = accessFor(user, 3);
  assert.equal(a.state, 'ok');
  assert.equal(a.visitor, true);
  assert.deepEqual(a.acc, { overview: 1, mapa: 1, mon: 1, faz: 1, tal: 1, col: 1, ia: 1, eq: 0, al: 0, mk: 1, adm: 0 });
  assert.equal(a.caps.alertsResolver, false);
  assert.equal(canManageTeam(user, 3), false);
  // propriedade fora das liberadas: nada além do que é global
  const fora = accessFor(user, 99).acc;
  assert.deepEqual([fora.overview, fora.mapa, fora.mon, fora.tal], [0, 0, 0, 0]);
});

test('conta COMUM comum continua aguardando classificação', async () => {
  const { accessFor } = await session();
  assert.equal(accessFor({ ...ME(), visitante: undefined }, 3).state, 'pendente');
});

// ---------- telas ----------
const root = fileURLToPath(new URL('..', import.meta.url));
const stub = f => fileURLToPath(new URL('./stubs/' + f, import.meta.url));
const server = await createServer({
  root, configFile: false, appType: 'custom', logLevel: 'silent', plugins: [react()],
  server: { middlewareMode: true, hmr: false },
  resolve: { alias: [{ find: /^leaflet$/, replacement: stub('leaflet.js') }, { find: /^react-leaflet$/, replacement: stub('react-leaflet.js') }] }
});
after(() => server.close());
const ssr = p => server.ssrLoadModule(p);

async function render(path, { mock = false, patch = {}, named } = {}) {
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.window = { location: { hash: '' }, matchMedia: () => ({ matches: false }), addEventListener() {}, removeEventListener() {} };
  const { default: AgroAPI } = await ssr('/src/api/client.js');
  const store = await ssr('/src/state/store.jsx');
  const { buildModel } = await ssr('/src/state/model.js');
  const { initialData } = await ssr('/src/state/catalog.js');
  const mod = await ssr(path);
  const Component = named ? mod[named] : mod.default;
  AgroAPI.config.mock = mock;
  const Probe = () => {
    const base = store.useApp();
    const S = { ...base.S, ...initialData(mock), fazendas: [{ id: 3, nome: 'Fazenda Santa Helena', mun: 'Petrolina', uf: 'PE', area: 10, prod: '—' }], catalog: 'ok', apiSensors: [], apiLatest: [], ...patch };
    return h(store.Ctx.Provider, { value: { ...base, S, M: buildModel(S) } }, h(Component));
  };
  return renderToStaticMarkup(h(store.AppProvider, null, h(Probe))).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}
const VIS = { logged: true, user: ME() };

test('login oferece "Entrar como visitante" só com a API real', async () => {
  assert.match(await render('/src/screens/Login.jsx'), /Entrar como visitante.*somente leitura/);
  assert.doesNotMatch(await render('/src/screens/Login.jsx', { mock: true }), /visitante/);
});

test('cabeçalho do visitante: perfil "Visitante · somente leitura" e sem sino de alertas', async () => {
  const html = await render('/src/components/layout/Layout.jsx', { patch: VIS, named: 'Header' });
  assert.match(html, /Visitante · somente leitura/);
  assert.match(html, /Fazenda Santa Helena/);
  // o ícone do sino é renderizado como o texto "notifications"
  assert.doesNotMatch(html, /notifications|Aguardando classificação/);
});

test('menu do visitante não mostra Alertas, Equipamentos nem Administração', async () => {
  const { buildModel } = await ssr('/src/state/model.js');
  const { initialData } = await ssr('/src/state/catalog.js');
  const { default: AgroAPI } = await ssr('/src/api/client.js');
  AgroAPI.config.mock = false;
  const M = buildModel({ ...initialData(false), fazendas: [{ id: 3, nome: 'F', mun: '', uf: '' }], farm: 0, alertFarm: 0, acked: {}, readAll: {}, talhoes: [], apiSensors: [], apiLatest: [], apiAlerts: null, role: 'comum', ...VIS });
  assert.deepEqual(M.nav.map(n => n[0]), ['overview', 'mapa', 'mon', 'faz', 'tal', 'col', 'ia', 'mk']);
});

test('Fazendas do visitante: sem empresas, equipe, edição ou nova propriedade', async () => {
  const html = await render('/src/screens/Farms.jsx', { patch: VIS });
  assert.match(html, /Fazenda Santa Helena/);
  assert.doesNotMatch(html, /Empresas|Equipe|Editar|Adicionar propriedade/);
});

test('Mercado do visitante: só a previsão publicada, sem registros cadastrados', async () => {
  const html = await render('/src/screens/Market.jsx', { patch: VIS });
  assert.match(html, /Previsão de preços/);
  assert.doesNotMatch(html, /Dados de mercado indisponíveis|Novo registro/);
});

test('controle: para ADMIN o sino de alertas continua no cabeçalho', async () => {
  const html = await render('/src/components/layout/Layout.jsx', { patch: { logged: true, apiAlerts: [], user: { id: 1, nome: 'Admin', tipo: 'ADMIN', acessoGlobal: true, propriedades: [], permissoesGlobais: [] } }, named: 'Header' });
  assert.match(html, /notifications/);
});
