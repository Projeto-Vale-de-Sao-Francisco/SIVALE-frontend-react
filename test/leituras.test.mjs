// F1: dispositivos, leituras e alertas no formato do backend (ver CONTRATO-BACKEND.md).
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
  const { AgroAPI } = await import('../src/api/client.js?r' + ++n);
  AgroAPI.configure({ baseUrl: 'https://api.test' });
  AgroAPI.config.mock = false;
  return { api: AgroAPI, calls };
}

const TALHAO = { id: 3, nome: 'Lote Norte', propriedade_id: 8 };
const DEVICE = { id: 5, codigo: 'ESP-01', modelo: 'ESP32', status: 'ativo', talhao_id: 3, data_instalacao: '2026-03-10T00:00:00.000Z', talhao: TALHAO, sensores: [{ id: 50, tipo: 'temperatura_umidade' }] };
const medicao = (id, sensor, data_hora, extra = {}) => ({ id, sensor_id: sensor, data_hora, temperatura: 28, umidade: 60, umidade_solo: null, ...extra, sensor: { id: sensor, dispositivo: { id: 5, codigo: 'ESP-01', talhao_id: 3, talhao: TALHAO } } });

test('dispositivo vira sensor sem bateria, sinal nem coordenadas inventados', async () => {
  const c = await load(() => [DEVICE, { ...DEVICE, id: 6, codigo: 'ESP-02', status: 'inativo' }]);
  const [a, b] = await c.api.sensores.list();
  assert.equal(c.calls[0].path, '/devices');
  assert.deepEqual([a.id, a.apiId, a.talId, a.farmId, a.tipo, a.off, a.inst], ['ESP-01', 5, 'L-3', 8, 'temperatura_umidade', false, '10/03/2026']);
  assert.equal(b.off, true);
  for (const k of ['bat', 'sinal', 'lat', 'lng', 'fw']) assert.equal(a[k], null, k);
});

test('cadastro de sensor usa o DTO camelCase do backend', async () => {
  const c = await load(() => DEVICE);
  await c.api.sensores.create({ id: 'ESP-09', modelo: 'ESP32', tipo: 'umidade_solo', talApiId: 3, inst: '25/11/2026', status: 'Ativo' });
  assert.deepEqual([c.calls[0].method, c.calls[0].path], ['POST', '/devices']);
  assert.deepEqual(c.calls[0].body, { codigo: 'ESP-09', modelo: 'ESP32', talhaoId: 3, tipoSensor: 'umidade_solo', unidadeMedida: '%', status: 'ativo', dataInstalacao: '2026-11-25' });
});

test('última leitura do talhão: valor mais recente de cada medida, sem pH', async () => {
  const latest = [
    { sensorId: 50, dispositivo: { codigo: 'ESP-01', talhao_id: 3 }, ultimaLeitura: { data_hora: '2026-11-25T10:00:00.000Z', temperatura: 30, umidade: 55, umidade_solo: null } },
    { sensorId: 51, dispositivo: { codigo: 'ESP-02', talhao_id: 3 }, ultimaLeitura: { data_hora: '2026-11-25T09:00:00.000Z', temperatura: 22, umidade: null, umidade_solo: 41 } },
    { sensorId: 52, dispositivo: { codigo: 'ESP-03', talhao_id: 4 }, ultimaLeitura: null }
  ];
  const c = await load(() => latest);
  const { telemetryByTalhao } = await import('../src/state/telemetry.js');
  const rows = await c.api.leituras.ultimas();
  assert.equal(c.calls[0].path, '/readings/latest');
  const t = telemetryByTalhao(rows);
  assert.deepEqual(t['L-3'], { temp: 30, hum: 55, solo: 41, ph: null, lidoEm: '2026-11-25T10:00:00.000Z' });
  assert.equal(t['L-4'], undefined);
});

test('histórico usa parâmetros camelCase e vem em ordem cronológica', async () => {
  const c = await load(() => [medicao(2, 50, '2026-11-25T11:00:00.000Z'), medicao(1, 50, '2026-11-25T10:00:00.000Z', { umidade_solo: 40 })]);
  const r = await c.api.leituras.historico({ talhaoId: 3, codigoDispositivo: '', dataInicio: '2026-11-24T00:00:00.000Z', dataFim: '2026-11-25T12:00:00.000Z' });
  assert.equal(c.calls[0].path, '/readings');
  assert.deepEqual(c.calls[0].query, { talhaoId: '3', dataInicio: '2026-11-24T00:00:00.000Z', dataFim: '2026-11-25T12:00:00.000Z', limit: '1000' });
  assert.deepEqual(r.rows.map(x => [x.data, x.sensor, x.talId, x.solo, x.ph]), [['2026-11-25T10:00:00.000Z', 'ESP-01', 'L-3', 40, null], ['2026-11-25T11:00:00.000Z', 'ESP-01', 'L-3', null, null]]);
  assert.equal(r.truncated, false);
});

test('histórico avisa quando bate no limite de 1000', async () => {
  const c = await load(() => Array.from({ length: 1000 }, (_, i) => medicao(i, 50, '2026-11-25T10:00:00.000Z')));
  assert.equal((await c.api.leituras.historico({ talhaoId: 3 })).truncated, true);
});

test('exportação divide a janela até trazer todas as leituras, sem repetir', async () => {
  const t0 = Date.parse('2026-11-01T00:00:00.000Z');
  const all = Array.from({ length: 2500 }, (_, i) => medicao(i, 50, new Date(t0 + i * 60000).toISOString()));
  const c = await load(u => {
    const a = Date.parse(u.searchParams.get('dataInicio')), b = Date.parse(u.searchParams.get('dataFim'));
    return all.filter(m => Date.parse(m.data_hora) >= a && Date.parse(m.data_hora) <= b).reverse().slice(0, 1000);
  });
  const r = await c.api.leituras.todas({ talhaoId: 3, dataInicio: new Date(t0).toISOString(), dataFim: new Date(t0 + 2500 * 60000).toISOString() });
  assert.equal(r.rows.length, 2500);
  assert.equal(new Set(r.rows.map(x => x.key)).size, 2500);
  assert.ok(r.rows[0].data < r.rows[2499].data);
  assert.equal(r.truncated, false);
});

test('exportação não esconde corte quando mais de 1000 leituras têm o mesmo instante', async () => {
  const c = await load(() => Array.from({ length: 1000 }, (_, i) => medicao(i, 50, '2026-11-25T10:00:00.000Z')));
  const r = await c.api.leituras.todas({ talhaoId: 3, dataInicio: '2026-11-25T10:00:00.000Z', dataFim: '2026-11-25T10:00:00.001Z' });
  assert.equal(r.truncated, true);
});

test('alerta ativo é lido com nível, talhão, propriedade e visualização', async () => {
  const c = await load(() => [{ id: 7, tipo: 'UMIDADE_BAIXA', nivel: 'CRITICO', titulo: 'Umidade abaixo', descricao: 'd', data_hora: new Date().toISOString(), visualizado: true, status: 'ativo', medicao: { sensor: { dispositivo: { talhao: TALHAO } } } },
    { id: 8, tipo: 'TEMPERATURA_BAIXA', nivel: 'ALERTA', titulo: 't', data_hora: new Date().toISOString(), visualizado: false, medicao: { sensor: { dispositivo: { talhao: TALHAO } } } }]);
  const [a, b] = await c.api.alertas.list();
  assert.deepEqual(c.calls[0].query, { status: 'ativo' });
  assert.deepEqual([a.key, a.sev, a.icon, a.tal, a.farmId, a.acked], [7, 'crit', 'humidity_low', 'L-3 · Lote Norte', 8, true]);
  assert.deepEqual([b.sev, b.icon, b.desc, b.acked], ['warn', 'device_thermostat', '', false]);
});

test('reconhecer alerta marca como visualizado, sem resolver', async () => {
  const c = await load(() => ({}));
  await c.api.alertas.reconhecer(7);
  assert.deepEqual([c.calls[0].method, c.calls[0].path], ['PATCH', '/alerts/7/view']);
});

test('situação na API segue a faixa da cultura e ignora o solo', async () => {
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  const { statusByCulture } = await import('../src/state/telemetry.js');
  const lim = { tempMin: 20, tempMax: 30, humMin: 45, humMax: null };
  assert.deepEqual(statusByCulture({ temp: 25, hum: 50, solo: 2 }, lim), ['Normal', 'ok']);
  assert.deepEqual(statusByCulture({ temp: 31, hum: 50 }, lim), ['Fora da faixa', 'warn']);
  assert.deepEqual(statusByCulture({ temp: 25, hum: 40 }, lim), ['Fora da faixa', 'warn']);
  assert.deepEqual(statusByCulture({ temp: 25, hum: 50 }, undefined), ['Sem parâmetros', 'mute']);
  assert.deepEqual(statusByCulture({ temp: null, hum: null }, lim), ['Sem dados', 'mute']);
});

test('lote leva os limites climáticos da cultura', async () => {
  const c = await load(() => [{ id: 3, propriedade_id: 8, nome: 'x', status: 'ativo', culturas: [{ status: 'ativo', cultura: { id: 4, nome: 'Uva', temperatura_min: 20, temperatura_max: 30, umidade_min: null, umidade_max: 65 } }] }]);
  assert.deepEqual((await c.api.talhoes.catalogo()).talhoes[0].lim, { tempMin: 20, tempMax: 30, humMin: null, humMax: 65 });
});

test('CSV exportado contém exatamente as leituras recebidas e deixa vazio o que falta', async () => {
  const { readingsCsv } = await import('../src/state/telemetry.js');
  const csv = readingsCsv([{ sensor: 'ESP-01', talId: 'L-3', data: '2026-11-25T10:00:00.000Z', temp: 28.5, hum: 60, solo: null }, { sensor: '=1+1', talId: 'L-3', data: 'x', temp: -2, hum: null, solo: 40 }], { 'L-3': 'Uva, Vitória' });
  assert.deepEqual(csv.split('\n'), ['sensor,talhao,cultura,data_hora,temperatura,umidade,umidade_solo_pct', 'ESP-01,L-3,"Uva, Vitória",2026-11-25T10:00:00.000Z,28.5,60,', "'=1+1,L-3,\"Uva, Vitória\",x,-2,,40"]);
});
