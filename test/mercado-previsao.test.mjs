// Mercado analítico: /mercado/referencias, /mercado/previsao e /mercado/modelo (contrato, seção 25).
import test from 'node:test';
import assert from 'node:assert/strict';

let n = 0;
async function load(responder) {
  const calls = [];
  globalThis.localStorage = { getItem: () => 'jwt', setItem() {}, removeItem() {} };
  globalThis.window = { dispatchEvent() {} };
  globalThis.fetch = async url => {
    const u = new URL(url);
    calls.push({ path: u.pathname, query: Object.fromEntries(u.searchParams) });
    const r = responder(u);
    return new Response(JSON.stringify(r?.erro ? { message: r.message } : r), { status: r?.erro ?? 200 });
  };
  const { AgroAPI } = await import('../src/api/client.js?mkp' + ++n);
  AgroAPI.configure({ baseUrl: 'https://api.test' });
  AgroAPI.config.mock = false;
  return { api: AgroAPI, calls };
}
const ORIGEM = { sistema: 'Databricks', precos_simulados: true, aviso: 'Preços simulados.' };

test('previsão por cultura: referências, previsões e métricas com o aviso de origem', async () => {
  const c = await load(u => ({
    origem: ORIGEM, unidades: { precos: 'BRL/kg' },
    dados: u.pathname.endsWith('referencias') ? [{ cultura: 'Manga', praca: 'Petrolina (PE)', data: '2026-11-30', preco_atual: '3.95', variacao_30d_pct: 0, variacao_90d_pct: null, minima_90d: 3.2, maxima_90d: 4.1, preco_previsto_30d: 3.75, origem_preco: 'simulado' }]
      : u.pathname.endsWith('previsao') ? [{ cultura: 'Manga', praca: 'Petrolina (PE)', horizonte_dias: 7, data_base: '2026-11-30', data_alvo: '2026-12-07', preco_atual: 3.95, preco_previsto: 3.8, preco_p05: 3.5, preco_p95: 4.1, variacao_prevista_pct: -3.8, gerado_em: '2026-11-30T08:47:00Z' }]
        : [{ modelo: 'm', horizonte_dias: 7, mape: 6.3, mape_ingenuo: 7.8, acerto_direcao: 0.7, cobertura_90: 0.9, treinado_em: '2026-11-30T08:37:00Z' }]
  }));
  const r = await c.api.mercado.previsao('Manga');
  assert.deepEqual(c.calls.map(x => [x.path, x.query.cultura]).sort(), [['/mercado/modelo', undefined], ['/mercado/previsao', 'Manga'], ['/mercado/referencias', 'Manga']]);
  assert.equal(r.aviso, 'Preços simulados.');
  assert.deepEqual([r.referencias[0].preco, r.referencias[0].var90, r.referencias[0].origem], [3.95, null, 'simulado']);
  assert.deepEqual([r.previsao[0].horizonte, r.previsao[0].alvo, r.previsao[0].previsto, r.previsao[0].min, r.previsao[0].max], [7, '2026-12-07', 3.8, 3.5, 4.1]);
  assert.deepEqual([r.modelo[0].mape, r.modelo[0].mapeIngenuo, r.modelo[0].acerto, r.modelo[0].cobertura], [6.3, 7.8, 0.7, 0.9]);
});

test('backend sem as rotas (404) devolve null; 503 vira erro', async () => {
  assert.equal(await (await load(() => ({ erro: 404, message: 'x' }))).api.mercado.previsao('Manga'), null);
  await assert.rejects((await load(() => ({ erro: 503, message: 'Dados analíticos de mercado indisponíveis no momento' }))).api.mercado.previsao('Manga'), /indisponíveis/);
});
