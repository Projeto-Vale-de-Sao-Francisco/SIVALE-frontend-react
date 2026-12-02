// Valores derivados do estado, usados por várias telas.
import { ACC, NAV, ROLES, mockAlerts } from '../data/mock.js';
import { talArea } from '../lib/geo.js';
import AgroAPI, { soloUnit } from '../api/client.js';
import { telemetryByTalhao, statusByCulture } from './telemetry.js';
import { accessFor, roleLabel } from './session.js';

export function live(S, t, i, tele) {
  if (!AgroAPI.isMock) return { hum: null, temp: null, solo: null, ph: null, lidoEm: null, ...(tele && tele[t.ref || t.id]), lim: t.lim };
  const k = S.tick;
  return {
    hum: t.hum + Math.sin(k * 0.9 + i) * 1.4,
    temp: t.temp + Math.sin(k * 0.7 + i * 2) * 0.4,
    solo: t.solo + Math.sin(k * 0.5 + i) * 0.8,
    ph: t.ph + Math.sin(k * 0.3 + i) * 0.04
  };
}

export const stOf = l => (!AgroAPI.isMock ? statusByCulture(l, l.lim) : l.solo == null && l.temp == null ? ['Sem dados', 'mute'] : l.solo != null && l.solo < 35 ? ['Crítico', 'crit'] : l.temp > 31 ? ['Atenção', 'warn'] : ['Normal', 'ok']);

export function buildModel(S) {
  const farm = S.fazendas[S.farm] || S.fazendas[0] || { id: null, nome: S.catalog === 'loading' ? 'Carregando…' : S.catalog === 'error' ? 'Dados indisponíveis' : 'Sem propriedade', mun: '—', uf: '', area: 0, prod: '—' };
  const T = S.talhoes.filter(t => t.farmId === farm.id);
  const tele = AgroAPI.isMock ? null : telemetryByTalhao(S.apiLatest || []);
  const lives = T.map((t, i) => live(S, t, i, tele));
  const lifeOf = id => { const i = T.findIndex(t => t.id === id); return i < 0 ? null : lives[i]; };

  // sensores da propriedade atual, com o talhão anexado
  // última leitura de cada dispositivo (pode haver mais de um sensor por dispositivo)
  const lastOf = {};
  (S.apiLatest || []).forEach(r => { if (r.data && !(lastOf[r.sensor]?.data >= r.data)) lastOf[r.sensor] = r; });
  const srcSens = AgroAPI.isMock ? S.sensors : (S.apiSensors || []).map(x => ({ ...x, leitura: lastOf[x.id] || null }));
  const sens = srcSens
    .filter(x => x.farmId == null || x.farmId === farm.id)
    .map(x => ({ ...x, tal: T.find(t => (t.ref || t.id) === x.talId) }))
    .filter(x => x.tal);
  const online = sens.filter(x => !x.off).length;

  // alertas
  const alertFarmObj = S.fazendas[S.alertFarm] || farm;
  const alertsOf = f => (AgroAPI.isMock ? mockAlerts(f.id) : (S.apiAlerts || []).filter(a => a.farmId === f.id));
  const alertsReady = AgroAPI.isMock || S.apiAlerts !== null;
  const sensorsReady = AgroAPI.isMock || S.apiSensors !== null;
  const isAcked = a => !!S.acked[a.key] || !!a.acked;
  const aBase = alertsOf(alertFarmObj);
  const alertOpenN = aBase.filter(a => !isAcked(a)).length;
  const allAlerts = S.fazendas.flatMap(alertsOf);
  const totalOpen = allAlerts.filter(a => !isAcked(a)).length;
  const notifAlerts = alertsOf(farm);

  // perfil e acesso
  // API: o acesso vem de /auth/me e do papel na propriedade selecionada
  const access = AgroAPI.isMock ? { state: 'ok', acc: ACC[S.role] || ACC.comum, caps: { alertsResolver: S.role === 'admin' }, papel: null } : accessFor(S.user, farm.id);
  const tipo = S.user && S.user.tipo;
  const role = AgroAPI.isMock
    ? ROLES.find(r => r.v === S.role) || { v: 'comum', label: 'Usuário', nome: 'Usuário' }
    : access.visitor
      ? { v: 'VISITANTE', label: 'Visitante · somente leitura', nome: 'Visitante' }
      : { v: tipo, label: roleLabel(tipo) + (access.papel && access.papel !== tipo ? ' · ' + roleLabel(access.papel) + ' nesta propriedade' : ''), nome: roleLabel(tipo) };
  const acc = access.acc;
  const nav = NAV.filter(([k]) => acc[k]);
  const userName = (S.user && S.user.nome) || (AgroAPI.isMock ? role.nome : (S.user && S.user.email) || role.label);

  // fazendas com contagens calculadas a partir dos dados (corrige números fixos do protótipo)
  const fazendasView = S.fazendas.map(f => {
    const ts = S.talhoes.filter(t => t.farmId === f.id);
    const sensN = AgroAPI.isMock ? S.sensors.filter(x => x.farmId === f.id).length : ts.reduce((a, t) => a + (t.nSens || 0), 0);
    const health = ts.map(t => t.saude).filter(v => v != null);
    const avg = health.length ? Math.round(health.reduce((a, v) => a + v, 0) / health.length) : null;
    return { ...f, talhoes: ts.length, sens: sensN, culturas: ts.length ? [...new Set(ts.map(t => t.cultura))].join(', ') : 'Sem talhões cadastrados', saude: avg != null ? avg + '%' : '—' };
  });

  const area = talArea;

  return { access, alertsOf, alertsReady, sensorsReady, soloUnit: soloUnit(), farm, T, lives, lifeOf, sens, online, aBase, alertOpenN, totalOpen, notifAlerts, isAcked, role, acc, nav, userName, fazendasView, area, alertFarmObj };
}
