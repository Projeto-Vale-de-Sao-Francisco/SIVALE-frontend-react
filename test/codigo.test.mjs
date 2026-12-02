// Talhão com código (T-01): o código vira o rótulo; as ligações seguem pelo id numérico do backend.
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.window = { dispatchEvent() {} };
const { AgroAPI } = await import('../src/api/client.js?codigo');
AgroAPI.config.mock = false;
const MAP = AgroAPI._internals.MAP;
const lote = (id, codigo) => MAP.talhao.toUI({ id, codigo, propriedade_id: 3, nome: 'Talhão Norte', status: 'ativo', culturas: [{ status: 'ativo', cultura: { nome: 'Manga', temperatura_max: 30 } }] });

test('rótulo é o código; sem código continua L-<id>', () => {
  assert.deepEqual([lote(6, 'T-01').id, lote(6, 'T-01').ref, lote(7, null).id, lote(7, null).ref], ['T-01', 'L-6', 'L-7', 'L-7']);
});

test('alerta mostra o código do talhão', () => {
  const a = MAP.alerta.toUI({ id: 1, nivel: 'CRITICO', tipo: 'TEMPERATURA_ALTA', titulo: 't', data_hora: new Date().toISOString(), medicao: { sensor: { dispositivo: { talhao: { id: 6, codigo: 'T-01', nome: 'Talhão Norte', propriedade_id: 3 } } } } });
  assert.equal(a.tal, 'T-01 · Talhão Norte');
});

test('sensor e última leitura se ligam ao talhão com código', async () => {
  const { buildModel } = await import('../src/state/model.js');
  const { initialData } = await import('../src/state/catalog.js');
  const sensor = MAP.sensor.toUI({ id: 3, codigo: 'SN-101', status: 'ativo', talhao_id: 6, talhao: { propriedade_id: 3 }, sensores: [{ tipo: 'temperatura_umidade' }] });
  const leitura = MAP.leitura.latest({ sensorId: 3, dispositivo: { codigo: 'SN-101', talhao_id: 6 }, ultimaLeitura: { data_hora: '2026-12-02T00:59:30.000Z', temperatura: 28.3, umidade: 64 } });
  const M = buildModel({ ...initialData(false), fazendas: [{ id: 3, nome: 'Santa Helena' }], farm: 0, alertFarm: 0, talhoes: [lote(6, 'T-01')], apiSensors: [sensor], apiLatest: [leitura], apiAlerts: [], catalog: 'ok', user: { acessoGlobal: true }, acked: {} });
  assert.equal(M.sens[0].tal.id, 'T-01');
  assert.deepEqual([M.lives[0].temp, M.lives[0].hum], [28.3, 64]);
});
