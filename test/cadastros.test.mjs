// Empresas, propriedades e equipes (contrato do backend, seções 14 a 16).
import test from 'node:test';
import assert from 'node:assert/strict';

let n = 0;
async function load(responder) {
  const calls = [];
  globalThis.localStorage = { getItem: () => 'jwt', setItem() {}, removeItem() {} };
  globalThis.window = { dispatchEvent() {} };
  globalThis.fetch = async (url, opts) => {
    const u = new URL(url);
    calls.push({ path: u.pathname, method: opts.method, body: opts.body && JSON.parse(opts.body) });
    const r = responder(u, opts);
    return new Response(JSON.stringify(r?.erro ? { message: r.message } : r ?? {}), { status: r?.erro ?? 200 });
  };
  const { AgroAPI } = await import('../src/api/client.js?cad' + ++n);
  AgroAPI.configure({ baseUrl: 'https://api.test' });
  AgroAPI.config.mock = false;
  return { api: AgroAPI, calls };
}

const EMP = { id: 1, razao_social: 'Empresa Real', nome_fantasia: null, cpf_cnpj: '11222333000181', telefone: null, email: null, tipo: 'produtora', status: 'ativo' };

test('empresas: lista e mapeia; backend sem a rota devolve null', async () => {
  const c = await load(() => [EMP]);
  const [e] = await c.api.empresas.list();
  assert.deepEqual([e.id, e.nome, e.fantasia, e.doc, e.tel, e.tipo, e.status], [1, 'Empresa Real', '', '11222333000181', '', 'produtora', 'ativo']);
  assert.equal(await (await load(() => ({ erro: 404, message: 'x' }))).api.empresas.list(), null);
});

test('empresas: cadastro envia o DTO e recusa documento inválido sem chamar a API', async () => {
  const c = await load(() => EMP);
  await c.api.empresas.create({ nome: ' Empresa Real ', fantasia: '—', doc: '11.222.333/0001-81', tel: '—', email: 'A@B.COM', tipo: 'produtora', status: 'ativo' });
  assert.deepEqual([c.calls[0].method, c.calls[0].path], ['POST', '/empresas']);
  assert.deepEqual(c.calls[0].body, { razao_social: 'Empresa Real', cpf_cnpj: '11222333000181', tipo: 'produtora', status: 'ativo', email: 'A@B.COM' });
  await assert.rejects(c.api.empresas.create({ nome: 'X', doc: '123', tipo: 't', status: 's' }), /CPF ou CNPJ/);
  assert.equal(c.calls.length, 1);
});

test('empresas: edição envia só o que mudou, e vazio em campo opcional vira null', async () => {
  const c = await load(() => EMP);
  const antes = { nome: 'Empresa Real', fantasia: 'Marca', doc: '11222333000181', tel: '87', email: '', tipo: 'produtora', status: 'ativo' };
  await c.api.empresas.update(1, { ...antes, fantasia: '', status: 'inativo' }, antes);
  assert.deepEqual([c.calls[0].method, c.calls[0].path, c.calls[0].body], ['PATCH', '/empresas/1', { nome_fantasia: null, status: 'inativo' }]);
  await assert.rejects(c.api.empresas.update(1, antes, antes), /nenhuma alteração/i);
});

test('propriedades: cadastro com números JSON e coordenadas opcionais', async () => {
  const c = await load(() => ({ id: 10, empresa_id: 1, nome: 'F', municipio: 'M', estado: 'PE', area_total: 20, status: 'ativo', latitude: null, longitude: null }));
  await c.api.propriedades.create({ empresaId: '1', nome: 'F', mun: 'M', uf: 'PE', lat: '', lng: '-40,5', area: '20', status: 'ativo' });
  assert.deepEqual(c.calls[0].body, { empresa_id: 1, nome: 'F', municipio: 'M', estado: 'PE', area_total: 20, status: 'ativo', longitude: -40.5 });
  await assert.rejects(c.api.propriedades.create({ empresaId: '1', nome: 'F', mun: 'M', uf: 'PE', area: '0', status: 'ativo' }), /área/i);
  await assert.rejects(c.api.propriedades.create({ empresaId: '1', nome: 'F', mun: 'M', uf: 'PE', area: '2', lat: '95', status: 'ativo' }), /latitude/i);
});

test('propriedades: proprietário nunca envia empresa_id; coordenada limpa vira null', async () => {
  const c = await load(() => ({}));
  const antes = { empresaId: '1', nome: 'F', mun: 'M', uf: 'PE', lat: '-9', lng: '-40', area: '20', status: 'ativo' };
  await c.api.propriedades.update(10, { ...antes, empresaId: '2', nome: 'G', lat: '' }, antes, { admin: false });
  assert.deepEqual([c.calls[0].method, c.calls[0].path, c.calls[0].body], ['PATCH', '/propriedades/10', { nome: 'G', latitude: null }]);
  await c.api.propriedades.update(10, { ...antes, empresaId: '2' }, antes, { admin: true });
  assert.deepEqual(c.calls[1].body, { empresa_id: 2 });
});

const VINC = { id: 1003, usuario_id: 3, propriedade_id: 10, papel_vinculo: 'PRODUTOR', data_vinculo: '2026-01-01T00:00:00.000Z', status: 'inativo', usuario: { id: 3, nome: 'Pessoa' } };

test('equipe: lista, adiciona, altera e inativa pelas rotas da propriedade', async () => {
  const c = await load((u, o) => (o.method === 'GET' ? [VINC] : VINC));
  const [m] = await c.api.equipe.list(10);
  assert.deepEqual([m.usuarioId, m.nome, m.papel, m.ativo, m.desde], [3, 'Pessoa', 'PRODUTOR', false, '01/01/2026']);
  await c.api.equipe.add(10, '3', 'AGRONOMO');
  await c.api.equipe.update(10, 3, { status: 'ativo' });
  await c.api.equipe.remove(10, 3);
  assert.deepEqual(c.calls.map(x => [x.method, x.path, x.body]), [
    ['GET', '/propriedades/10/equipe', undefined],
    ['POST', '/propriedades/10/equipe', { usuario_id: 3, papel_vinculo: 'AGRONOMO' }],
    ['PATCH', '/propriedades/10/equipe/3', { status: 'ativo' }],
    ['DELETE', '/propriedades/10/equipe/3', undefined]
  ]);
  await assert.rejects(c.api.equipe.add(10, 'abc', 'PRODUTOR'), /ID do usuário/);
  await assert.rejects(c.api.equipe.add(10, '3', 'ADMIN'), /papel/i);
});

test('quem pode gerenciar', async () => {
  const { canManageTeam, isAdmin } = await import('../src/state/session.js');
  const user = { tipo: 'PRODUTOR', acessoGlobal: false, propriedades: [{ id: 10, papel: 'PROPRIETARIO', permissoes: [] }, { id: 11, papel: 'PRODUTOR', permissoes: [] }] };
  assert.deepEqual([canManageTeam(user, 10), canManageTeam(user, 11), canManageTeam({ acessoGlobal: true }, 99), isAdmin(user), isAdmin({ acessoGlobal: true })], [true, false, true, false, true]);
});
