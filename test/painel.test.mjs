// Painel: /dashboard/resumo ampliado e /dashboard/indicadores (contrato do backend, seção 22).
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
  const { AgroAPI } = await import('../src/api/client.js?painel' + ++n);
  AgroAPI.configure({ baseUrl: 'https://api.test' });
  AgroAPI.config.mock = false;
  return { api: AgroAPI, calls };
}

const RESUMO = { total_leituras: 500, sensores_ativos: 3, total_propriedades: 1, total_talhoes: 4, talhoes_ativos: 3, total_dispositivos: 5, dispositivos_ativos: 4, total_sensores: 6, alertas_ativos: 3, alertas_por_criticidade: [{ criticidade: 'CRITICO', total: 2 }, { criticidade: 'ALERTA', total: 1 }], medias: { temperatura: 25, umidade: 50, umidade_solo: 0 } };

test('resumo ampliado traz inventário, alertas e média do solo em uma consulta sem período', async () => {
  const c = await load(u => (u.searchParams.get('data_inicio') ? { total_leituras: 7 } : RESUMO));
  const r = await c.api.dashboard.leituras(8);
  assert.deepEqual([r.total, r.hoje, r.ultimaHora], [500, 7, 7]);
  assert.deepEqual(r.resumo, { talhoes: 4, talhoesAtivos: 3, dispositivos: 5, dispositivosAtivos: 4, sensores: 6, sensoresAtivos: 3, alertasAtivos: 3, porCriticidade: [{ nivel: 'CRITICO', total: 2 }, { nivel: 'ALERTA', total: 1 }], mediaSolo: 0 });
});

test('backend antigo, sem os campos novos: resumo ampliado fica ausente', async () => {
  const c = await load(() => ({ total_leituras: 10, sensores_ativos: 2, medias: { temperatura: 1, umidade: 2 } }));
  const r = await c.api.dashboard.leituras(8);
  assert.equal(r.resumo, null);
  assert.equal(r.total, 10);
});

const IND = { talhao_codigo: 'T-01', indice_condicoes_adequadas_7d: '80.5', horas_temp_fora_faixa_7d: '10', horas_umid_fora_faixa_7d: 0, temp_media_7d: 25.5, umidade_solo_7d: null, evolucao_condicoes_pp: -2.5, tendencia: 'piorando', dias_ate_colheita_cadastro: 11, atualizado_em: '2026-11-27T09:00:00.123Z' };

test('indicadores por talhão da propriedade, com números e nulos preservados', async () => {
  const c = await load(() => [IND]);
  const [i] = await c.api.dashboard.indicadores(8);
  assert.deepEqual(c.calls[0], { path: '/dashboard/indicadores', query: { propriedade_id: '8' } });
  assert.deepEqual([i.codigo, i.indice, i.horasTemp, i.horasUmid, i.solo, i.evolucao, i.tendencia, i.diasColheita, i.atualizadoEm], ['T-01', 80.5, 10, 0, null, -2.5, 'piorando', 11, '2026-11-27T09:00:00.123Z']);
});

test('backend sem /dashboard/indicadores (404) devolve null; outros erros aparecem', async () => {
  assert.equal(await (await load(() => ({ erro: 404, message: 'x' }))).api.dashboard.indicadores(8), null);
  await assert.rejects((await load(() => ({ erro: 503, message: 'Dados analíticos indisponíveis no momento' }))).api.dashboard.indicadores(8), /indisponíveis/);
});
