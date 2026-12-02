// IA: POST /ia/qualidade-uva (contrato do backend, seção 24).
import test from 'node:test';
import assert from 'node:assert/strict';

let n = 0;
async function load(responder) {
  const calls = [];
  globalThis.localStorage = { getItem: () => 'jwt', setItem() {}, removeItem() {} };
  globalThis.window = { dispatchEvent() {} };
  globalThis.fetch = async (url, opts) => {
    calls.push({ path: new URL(url).pathname, method: opts.method, body: opts.body && JSON.parse(opts.body) });
    const r = responder();
    return new Response(JSON.stringify(r?.erro ? { message: r.message } : r), { status: r?.erro ?? 200 });
  };
  const { AgroAPI } = await import('../src/api/client.js?uva' + ++n);
  AgroAPI.configure({ baseUrl: 'https://api.test' });
  AgroAPI.config.mock = false;
  return { api: AgroAPI, calls };
}
const BASE = { variety: 'Thompson', ph: '3,5', brix: '18', berry: '16' };

test('envia só os campos preenchidos, como números', async () => {
  const c = await load(() => ({ quality_score: 3.21, quality_category: 'High' }));
  const r = await c.api.ia.qualidadeUva({ ...BASE, cluster: '', sun: '8', soil: '0', rain: '' });
  assert.deepEqual([c.calls[0].method, c.calls[0].path], ['POST', '/ia/qualidade-uva']);
  assert.deepEqual(c.calls[0].body, { variety: 'Thompson', acidity_ph: 3.5, sugar_content_brix: 18, berry_size_mm: 16, sun_exposure_hours: 8, soil_moisture_percent: 0 });
  assert.deepEqual(r, { score: 3.21, categoria: 'High' });
});

test('valores fora da faixa não chegam à API', async () => {
  const c = await load(() => ({}));
  for (const [k, v, msg] of [['variety', '', /variedade/i], ['ph', '15', /pH/], ['brix', 'abc', /Brix/], ['berry', '0', /baga/i], ['sun', '25', /sol/i], ['soil', '101', /solo/i], ['rain', '-1', /chuva/i], ['cluster', '0', /cacho/i]]) {
    await assert.rejects(c.api.ia.qualidadeUva({ ...BASE, [k]: v }), msg, k);
  }
  assert.equal(c.calls.length, 0);
});

test('erros do serviço chegam com a mensagem do backend', async () => {
  const c = await load(() => ({ erro: 503, message: 'Serviço de qualidade da uva indisponível' }));
  await assert.rejects(c.api.ia.qualidadeUva(BASE), /indisponível/);
});
