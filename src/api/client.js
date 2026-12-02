/* Cliente da API do Campo Vivo (ES module).
 * Configure pelo .env (VITE_API_URL / VITE_USE_MOCK) ou edite CONFIG.
 * Se os nomes dos campos da sua API forem diferentes, ajuste só os adaptadores em MAP.
 * Modo padrão: API real. Demonstração (VITE_USE_MOCK=true): nenhuma chamada de rede; a interface usa dados ilustrativos.
 *
 * Geometria: a interface e a API usam pares [lat, lng]. GeoJSON (lon, lat) só aparece na exportação.
 */

const env = import.meta.env || {};

/** A demonstração só liga quando pedida: configuração ausente nunca mostra dado inventado. */
export const useMock = value => value === 'true';

export const CONFIG = {
  baseUrl: env.VITE_API_URL || 'http://localhost:3000',
  mock: useMock(env.VITE_USE_MOCK),
  timeoutMs: 15000,
  refreshMs: 30000, // intervalo de atualização das últimas leituras e alertas
  tokenKey: 'campovivo.token'
};

/** Unidade da umidade do solo: a demonstração usa kPa; o backend envia percentual. */
export const soloUnit = () => (CONFIG.mock ? 'kPa' : '%');

// ---------- HTTP ----------
export class ApiError extends Error {
  constructor(status, message, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

let token = null;
// visitante: o token fica só em memória (some ao recarregar a página) e não é revogado no backend
let visitorToken = false;
try { token = localStorage.getItem(CONFIG.tokenKey); } catch (e) { /* storage indisponível */ }
function setToken(t, { persist = true } = {}) {
  token = t;
  visitorToken = !!t && !persist;
  try { t && persist ? localStorage.setItem(CONFIG.tokenKey, t) : localStorage.removeItem(CONFIG.tokenKey); } catch (e) { /* ignore */ }
}
const VISITOR_ERR = { 404: 'O acesso de visitante ainda não está disponível neste servidor.', 503: 'O acesso de visitante está indisponível no momento.', 429: 'Muitas tentativas de acesso de visitante. Aguarde um minuto e tente de novo.' };
// POST /auth/visitante: sem Authorization e com corpo vazio; escopo e identidade vêm só do backend
const issueVisitor = () => request('POST', '/auth/visitante', {}, undefined, { anonymous: true }).then(
  d => {
    if (!d || !d.accessToken || !d.user || d.user.visitante !== true) throw new ApiError(0, 'Resposta de acesso de visitante inválida.');
    return d;
  },
  e => { throw new ApiError(e.status, VISITOR_ERR[e.status] || e.message, e.body); });

async function request(method, path, body, query, { anonymous = false } = {}) {
  const sent = anonymous ? null : token;
  const url = new URL(CONFIG.baseUrl.replace(/\/$/, '') + path);
  if (query) Object.entries(query).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v); });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CONFIG.timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      headers: Object.assign({ 'Content-Type': 'application/json', Accept: 'application/json' }, sent ? { Authorization: 'Bearer ' + sent } : {}),
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal
    });
    // só encerra a sessão se o token recusado ainda é o atual (evita avisos repetidos e respostas atrasadas)
    if (res.status === 401 && sent && sent === token) { setToken(null); window.dispatchEvent(new CustomEvent('campovivo:unauthorized')); }
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) {
      const msg = data && (data.message || data.erro); // o NestJS pode devolver uma lista
      throw new ApiError(res.status, (Array.isArray(msg) ? msg.join(' · ') : msg) || 'Erro ' + res.status, data);
    }
    return data;
  } catch (e) {
    if (e.name === 'AbortError') throw new ApiError(0, 'A API não respondeu a tempo.');
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, 'Não foi possível conectar à API.');
  } finally {
    clearTimeout(timer);
  }
}
const mock = v => new Promise(r => setTimeout(() => r(v), 250));
const unwrap = d => (d && Array.isArray(d.data) ? d.data : d); // aceita [..] ou { data: [..] }

// ---------- utilidades de formato ----------
const num = v => { if (v === undefined || v === null || v === '' || v === '—') return null; const n = parseFloat(String(v).replace(/\./g, '').replace(',', '.')); return isNaN(n) ? null : n; };
const numDot = v => { if (v === undefined || v === null || v === '' || v === '—') return null; const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? null : n; };
const range = (a, b, u) => (a == null || b == null ? '—' : a + ' – ' + b + u);
const parseRange = s => { const m = String(s || '').match(/(-?\d+[.,]?\d*)\D+(-?\d+[.,]?\d*)/); return m ? [numDot(m[1]), numDot(m[2])] : [null, null]; };
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
// datas de plantio/colheita são dias de calendário: ler o texto evita voltar um dia no fuso do Brasil
const fmtDate = iso => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + ' ' + MES[+m[2] - 1] + ' ' + m[1].slice(2) : 'a definir'; };
const fmtDateBR = iso => { if (!iso) return '—'; const d = new Date(iso); return isNaN(d) ? iso : d.toLocaleDateString('pt-BR'); };
const parseDateBR = s => {
  const iso = String(s || '').match(/^\d{4}-\d{2}-\d{2}$/);
  if (iso) return iso[0];
  const m = String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
  const m2 = String(s || '').match(/(\d{1,2})\s+([a-zç]{3})\s+(\d{2,4})/i);
  if (m2) { const mi = MES.indexOf(m2[2].toLowerCase()); if (mi >= 0) return (m2[3].length === 2 ? '20' + m2[3] : m2[3]) + '-' + String(mi + 1).padStart(2, '0') + '-' + m2[1].padStart(2, '0'); }
  return null;
};
export const relTime = iso => { const d = new Date(iso); if (isNaN(d)) return ''; const m = Math.round((Date.now() - d) / 60000); return m < 1 ? 'agora' : m < 60 ? 'há ' + m + ' min' : m < 1440 ? 'há ' + Math.round(m / 60) + ' h' : fmtDateBR(iso); };
const hhmm = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toTimeString().slice(0, 8); };

// ---------- geometria (GeoJSON [lon,lat] <-> interface [lat,lng]) ----------
const toLatLng = ring => ring.map(([lon, lat]) => [lat, lon]);
const toGeoRing = pts => pts.concat([pts[0]]).map(([lat, lng]) => [+lng.toFixed(7), +lat.toFixed(7)]);

// ---------- formatos comuns do backend ----------
const dayBR = iso => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : '—'; };
const money = n => (n == null ? '—' : Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 }));
/** Decimal digitado: "1.234,50", "1234,5" ou "12.5". Devolve texto com ponto, ou null se ilegível. */
const decimal = v => { const s = String(v ?? '').trim(); const n = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s; return /^\d+(\.\d+)?$/.test(n) ? n : null; };
const required = (value, message) => { const v = typeof value === 'string' ? value.trim() : value; if (!v || v === '—') throw new ApiError(0, message); return v; };
const optionalNumber = (value, label) => {
  const v = String(value ?? '').trim();
  if (!v || v === '—') return undefined;
  const d = decimal(v);
  if (d === null) throw new ApiError(0, label + ' deve ser um número.');
  return Number(d);
};
const compact = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const ROLE_LABEL = { ADMIN: 'Administrador', PROPRIETARIO: 'Proprietário', PRODUTOR: 'Produtor', AGRONOMO: 'Agrônomo', COMUM: 'Aguardando classificação' };

// ---------- predições: o $queryRaw entrega numeric como texto e datas como ISO completo ----------
const numberOr = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const calendarDay = v => (/^\d{4}-\d{2}-\d{2}/.test(String(v || '')) ? String(v).slice(0, 10) : null);
const predKey = r => ({ codigo: r.talhao_codigo, talhaoId: numberOr(r.talhao_id) });
const firstRow = d => (Array.isArray(d) ? d[0] : d) || null;
const getPred = (path, map) => () => (CONFIG.mock ? mock(null) : request('GET', '/predicoes/' + path).then(map));
const rowsOf = d => {
  const list = unwrap(d);
  if (!Array.isArray(list)) throw new ApiError(0, 'Resposta de predições em formato inesperado.');
  return list;
};

// ---------- lotes (talhões) do backend ----------
const text = v => (v === undefined || v === null || v === '—' || v === '' ? undefined : v);
const isPair = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
const validPoly = p => (Array.isArray(p) && p.length >= 3 && p.every(isPair) ? p : []); // [lat, lng]
const isActive = x => String(x.status || '').toLowerCase() === 'ativo';
const coord = v => (Number.isFinite(v) ? v : undefined);

/** Data opcional digitada na tela: vazia é ignorada, ilegível é erro. */
const optionalDay = (value, label) => {
  if (!text(value) || value === 'a definir') return undefined;
  const day = parseDateBR(value);
  if (!day) throw new ApiError(0, label + ' inválida. Use dd/mm/aaaa.');
  return day;
};

const toFarm = p => ({ id: p.id, empresaId: p.empresa_id ?? null, nome: p.nome, mun: p.municipio, uf: p.estado, area: Number(p.area_total) || 0, prod: (p.empresa && (p.empresa.nome_fantasia || p.empresa.razao_social)) || '—', lat: coord(p.latitude), lng: coord(p.longitude), status: p.status });

/** Propriedades de GET /propriedades; em backend sem essa rota, derivadas dos lotes (sem lote, não aparecem). */
const toCatalog = (lotes, props) => ({
  fazendas: props ? props.map(toFarm) : [...new Map(lotes.filter(l => l.propriedade).map(l => [l.propriedade.id, toFarm(l.propriedade)])).values()],
  talhoes: lotes.map(l => MAP.talhao.toUI(l))
});

// ---------- adaptadores API <-> interface ----------
// /auth/me traz também acessoGlobal, propriedades e permissoesGlobais; o login traz só o básico
const toUser = u => (u ? { id: u.id ?? u.sub, nome: u.nome, email: u.email, tipo: u.tipo, ...(u.visitante ? { visitante: true, somenteLeitura: true } : {}), ...(u.acessoGlobal !== undefined ? { acessoGlobal: !!u.acessoGlobal, propriedades: (u.propriedades || []).map(p => ({ id: p.id, nome: p.nome, papel: p.papel, permissoes: p.permissoes || [] })), permissoesGlobais: u.permissoesGlobais || [] } : {}) } : null);

const SEV = { CRITICO: 'crit', ALERTA: 'warn' };
const alertIcon = tipo => (/^TEMPERATURA/.test(tipo) ? 'device_thermostat' : /^UMIDADE/.test(tipo) ? 'humidity_low' : 'warning');

export const MAP = {
  // o CPF não é levado para a tela; o backend não informa último acesso
  usuario: {
    toUI: p => ({ id: p.id, nome: p.nome, email: p.email, tel: p.telefone, perfil: ROLE_LABEL[p.tipo] || p.tipo, tipo: p.tipo, escopo: p.vinculo || '—', status: p.status === 'ATIVO' ? 'Ativo' : 'Inativo', desde: dayBR(p.createdAt) }),
    toAPI: u => ({
      nome: required(u.nome, 'Informe o nome.'), cpf: required(u.cpf, 'Informe o CPF.'), email: required(u.email, 'Informe o e-mail.'),
      telefone: required(u.tel, 'Informe o telefone.'), senha: required(u.senha, 'Informe a senha.') && u.senha,
      tipo: ROLE_LABEL[u.perfil || 'COMUM'] ? u.perfil || 'COMUM' : (() => { throw new ApiError(0, 'Perfil inválido.'); })(), vinculo: required(u.escopo, 'Informe o vínculo.'), status: u.status === 'INATIVO' ? 'INATIVO' : 'ATIVO'
    })
  },
  produtor: {
    toUI: p => ({ id: p.id, nome: p.razao_social, doc: p.cpf_cnpj, tel: p.telefone, email: p.email, cidade: p.cidade, uf: p.estado, resp: p.responsavel }),
    toAPI: u => ({ razao_social: u.nome, cpf_cnpj: u.doc, telefone: u.tel, email: u.email, cidade: u.cidade, estado: u.uf, responsavel: u.resp })
  },
  propriedade: {
    toUI: p => ({ id: p.id, nome: p.nome, mun: p.municipio, uf: p.estado, area: +p.area_total || 0, prod: p.produtor_nome || '—', talhoes: p.qtd_talhoes || 0, culturas: (p.culturas || []).join(', ') || 'Sem talhões cadastrados', sens: p.qtd_sensores || 0, saude: p.indice_saude != null ? p.indice_saude + '%' : '—', status: p.status || 'Ativa', lat: p.latitude, lng: p.longitude }),
    toAPI: u => ({ nome: u.nome, produtor_nome: u.prod, municipio: u.mun, estado: u.uf, latitude: numDot(u.lat), longitude: numDot(u.lng), area_total: num(u.area), status: u.status })
  },
  cultura: {
    toUI: p => ({ id: p.id, nome: p.nome, variedade: p.variedade || '', temp: range(p.temperatura_min, p.temperatura_max, ' °C'), umid: range(p.umidade_min, p.umidade_max, '%'), ciclo: p.ciclo_medio_dias ? p.ciclo_medio_dias + ' dias' : '—', desc: p.descricao || '' }),
    toAPI: u => { const t = parseRange(u.temp), h = parseRange(u.umid); return { nome: u.nome, variedade: text(u.variedade), temperatura_min: t[0] ?? undefined, temperatura_max: t[1] ?? undefined, umidade_min: h[0] ?? undefined, umidade_max: h[1] ?? undefined, ciclo_medio_dias: num(u.ciclo) ?? undefined, descricao: text(u.desc) }; }
  },
  talhao: {
    toUI: p => {
      const plantio = (p.culturas || []).find(isActive) || (p.culturas || [])[0] || {};
      const cultura = plantio.cultura || {};
      const colheita = (plantio.colheitas || []).find(h => !h.data_realizada);
      return {
        // id é o rótulo usado pela interface; apiId é a chave técnica do backend
        // id = rótulo na tela (código do talhão, ou L-<id> sem código); ref = chave de ligação com sensores, leituras e alertas
        id: p.codigo || 'L-' + p.id, ref: 'L-' + p.id, apiId: p.id, codigo: p.codigo ?? null, farmId: p.propriedade_id, nome: p.nome, situacao: p.status,
        culturaId: plantio.cultura_id ?? cultura.id, cultura: cultura.nome || 'Sem cultura', variedade: cultura.variedade || '',
        plantio: fmtDate(plantio.data_plantio), colheita: fmtDate(colheita && colheita.data_prevista), colheitaISO: (colheita && colheita.data_prevista) || null,
        pts: validPoly(p.poligono), area: p.area ?? null, nSens: (p.dispositivos || []).length,
        lim: { tempMin: cultura.temperatura_min ?? null, tempMax: cultura.temperatura_max ?? null, humMin: cultura.umidade_min ?? null, humMax: cultura.umidade_max ?? null },
        // o backend não fornece estes dados aqui: ficam nulos (a tela mostra "sem dados")
        hum: null, temp: null, solo: null, ph: null, prio: null, saude: null, est: null, reason: ''
      };
    },
    toAPI: (u, propriedadeId) => {
      if (!propriedadeId) throw new ApiError(0, 'Selecione uma propriedade.');
      if (!u.culturaId) throw new ApiError(0, 'Selecione a cultura do talhão.');
      const plantio = parseDateBR(u.plantio);
      if (!plantio) throw new ApiError(0, 'Informe a data do plantio (dd/mm/aaaa).');
      const colheita = optionalDay(u.colheita, 'Previsão de colheita');
      return { nome: u.nome, propriedade_id: propriedadeId, cultura_id: u.culturaId, area: +Number(u.area).toFixed(2), poligono: u.pts, data_plantio: plantio, ...(colheita ? { previsao_colheita: colheita } : {}), situacao: 'ativo' };
    },
    // o backend não permite trocar cultura nem data de plantio de um lote existente
    toPatch: u => { const colheita = optionalDay(u.colheita, 'Previsão de colheita'); return { nome: u.nome, ...(colheita ? { previsao_colheita: colheita } : {}) }; }
  },
  // dispositivo do backend. "off" é o status cadastrado (inativo), não falha de comunicação
  sensor: {
    toUI: p => ({
      id: p.codigo, apiId: p.id, talId: 'L-' + p.talhao_id, farmId: p.talhao && p.talhao.propriedade_id, tipo: (p.sensores || [])[0]?.tipo || p.modelo,
      off: !isActive(p), status: p.status, inst: fmtDate(p.data_instalacao).replace(/^(\d{2}) (\w{3}) (\d{2})$/, (_, d, mes, a) => d + '/' + String(MES.indexOf(mes) + 1).padStart(2, '0') + '/20' + a),
      // última medição registrada pelo dispositivo; não indica que ele está online
      ultimaComunicacao: p.ultima_comunicacao ?? null,
      bat: null, sinal: null, lat: null, lng: null, fw: null
    }),
    toAPI: u => {
      if (!u.talApiId) throw new ApiError(0, 'Selecione o talhão do sensor.');
      const inst = optionalDay(u.inst, 'Data de instalação');
      return { codigo: u.id, modelo: u.modelo, talhaoId: u.talApiId, tipoSensor: u.tipo, unidadeMedida: u.tipo === 'umidade_solo' ? '%' : '°C, %', status: String(u.status || 'ativo').toLowerCase(), ...(inst ? { dataInstalacao: inst } : {}) };
    }
  },
  leitura: {
    toUI: m => {
      const d = m.sensor?.dispositivo || {};
      return { key: m.id, data: m.data_hora, hora: hhmm(m.data_hora).slice(0, 5), sensor: d.codigo, talId: 'L-' + d.talhao_id, temp: m.temperatura ?? null, hum: m.umidade ?? null, solo: m.umidade_solo ?? null, ph: null };
    },
    // item de GET /readings/latest: um por sensor, com ou sem leitura
    latest: s => {
      const m = s.ultimaLeitura || {};
      return { sensorId: s.sensorId, sensor: s.dispositivo?.codigo, talId: 'L-' + s.dispositivo?.talhao_id, data: m.data_hora || null, temp: m.temperatura ?? null, hum: m.umidade ?? null, solo: m.umidade_solo ?? null, ph: null };
    }
  },
  alerta: {
    toUI: p => {
      const t = p.medicao?.sensor?.dispositivo?.talhao || {};
      return { key: p.id, sev: SEV[p.nivel] || 'info', icon: alertIcon(p.tipo || ''), title: p.titulo, desc: p.descricao || '', talId: 'L-' + t.id, farmId: t.propriedade_id, tal: [t.codigo || 'L-' + t.id, t.nome].filter(Boolean).join(' · '), quando: p.data_hora, hora: relTime(p.data_hora), acked: !!p.visualizado };
    }
  },
  mercado: {
    toUI: p => ({
      id: p.id, culturaId: p.cultura_id, cultura: p.cultura?.nome || '—', mercado: p.mercado_destino, pais: p.pais_destino, precoNum: Number(p.preco), preco: money(p.preco),
      moeda: p.moeda, unidade: p.unidade_medida, dataISO: p.data_referencia, data: dayBR(p.data_referencia), demanda: p.demanda_estimada == null ? '—' : String(p.demanda_estimada)
    }),
    toAPI: u => {
      if (!u.culturaId) throw new ApiError(0, 'Selecione a cultura.');
      const preco = decimal(u.preco);
      if (preco === null || !(Number(preco) > 0)) throw new ApiError(0, 'Informe um preço maior que zero.');
      const moeda = String(u.moeda || '').trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(moeda)) throw new ApiError(0, 'A moeda deve ter 3 letras (ex.: BRL, USD, EUR).');
      const data = parseDateBR(u.data);
      if (!data) throw new ApiError(0, 'Informe a data de referência (dd/mm/aaaa).');
      return compact({ cultura_id: u.culturaId, mercado_destino: required(u.mercado, 'Informe o mercado de destino.'), pais_destino: required(u.pais, 'Informe o país de destino.'), preco, moeda, unidade_medida: required(u.unidade, 'Informe a unidade de medida.'), data_referencia: data, demanda_estimada: optionalNumber(u.demanda, 'A demanda estimada') });
    }
  },
  auditoria: {
    toUI: p => { const d = new Date(p.data_hora); return { t: isNaN(d) ? p.data_hora : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', ''), icon: 'history', who: p.usuario_nome, acao: p.operacao, alvo: p.recurso, ip: p.ip || '—' }; }
  },

};

const list = (path, mapper) => q => (CONFIG.mock ? mock(null) : request('GET', path, undefined, q).then(d => (unwrap(d) || []).map(mapper)));
const create = (path, m) => (ui, ...extra) => (CONFIG.mock ? mock(Object.assign({ id: 'tmp-' + Date.now() }, ui)) : request('POST', path, m.toAPI(ui, ...extra)).then(m.toUI));

// ---------- cadastros (empresas, propriedades): campos da tela -> DTO do backend ----------
const blank = v => v === undefined || v === null || String(v).trim() === '' || v === '—';
const realNumber = (v, label, check) => {
  const n = Number(String(v).trim().replace(',', '.'));
  if (!Number.isFinite(n) || (check && !check(n))) throw new ApiError(0, label);
  return n;
};
const FIELDS = {
  empresa: [
    ['nome', 'razao_social', { req: 'Informe a razão social.' }],
    ['fantasia', 'nome_fantasia', {}],
    ['doc', 'cpf_cnpj', { req: 'Informe o CPF ou CNPJ.', conv: v => { const d = String(v).replace(/\D/g, ''); if (d.length !== 11 && d.length !== 14) throw new ApiError(0, 'Informe um CPF ou CNPJ com 11 ou 14 dígitos.'); return d; } }],
    ['tel', 'telefone', {}],
    ['email', 'email', {}],
    ['tipo', 'tipo', { req: 'Informe o tipo da empresa.' }],
    ['status', 'status', { req: 'Informe o status.' }]
  ],
  propriedade: [
    ['empresaId', 'empresa_id', { req: 'Selecione a empresa.', conv: v => realNumber(v, 'Empresa inválida.', n => Number.isInteger(n) && n > 0), admin: true }],
    ['nome', 'nome', { req: 'Informe o nome da propriedade.' }],
    ['mun', 'municipio', { req: 'Informe o município.' }],
    ['uf', 'estado', { req: 'Informe o estado.' }],
    ['lat', 'latitude', { conv: v => realNumber(v, 'A latitude deve ser um número entre -90 e 90.', n => n >= -90 && n <= 90) }],
    ['lng', 'longitude', { conv: v => realNumber(v, 'A longitude deve ser um número entre -180 e 180.', n => n >= -180 && n <= 180) }],
    ['area', 'area_total', { req: 'Informe a área total.', conv: v => realNumber(v, 'A área total deve ser um número maior que zero.', n => n > 0) }],
    ['status', 'status', { req: 'Informe o status.' }]
  ]
};
const fieldValue = (o, v) => (o.conv ? o.conv(v) : String(v).trim());
/** Cadastro: obrigatórios validados; opcionais vazios ficam de fora. */
const buildCreate = (kind, ui) => compact(Object.fromEntries(FIELDS[kind].map(([k, api, o]) => {
  if (blank(ui[k])) { if (o.req) throw new ApiError(0, o.req); return [api, undefined]; }
  return [api, fieldValue(o, ui[k])];
})));
/** Edição: só o que mudou; opcional apagado vira null. */
const buildPatch = (kind, ui, before, { admin = true } = {}) => {
  const out = {};
  FIELDS[kind].forEach(([k, api, o]) => {
    if (String(ui[k] ?? '').trim() === String(before[k] ?? '').trim() || (o.admin && !admin)) return;
    if (blank(ui[k])) { if (o.req) throw new ApiError(0, o.req); out[api] = null; } else out[api] = fieldValue(o, ui[k]);
  });
  if (!Object.keys(out).length) throw new ApiError(0, 'Nenhuma alteração para salvar.');
  return out;
};
const orNull404 = e => { if (e.status === 404) return null; throw e; };
const PAPEIS = ['PROPRIETARIO', 'PRODUTOR', 'AGRONOMO'];
const toEmpresa = p => ({ id: p.id, nome: p.razao_social, fantasia: p.nome_fantasia || '', doc: p.cpf_cnpj, tel: p.telefone || '', email: p.email || '', tipo: p.tipo, status: p.status });
const toMembro = v => ({ id: v.id, usuarioId: v.usuario_id, nome: v.usuario?.nome || 'Usuário ' + v.usuario_id, papel: v.papel_vinculo, ativo: String(v.status).toLowerCase() === 'ativo', desde: dayBR(v.data_vinculo) });

const PAGE = 100, MAX_PAGES = 20;
/** Lê uma rota paginada ({ data, meta }). truncated = há mais do que o limite de páginas. */
async function allPages(path, mapper) {
  if (CONFIG.mock) return mock(null);
  const rows = [];
  let page = 1, pages = 1;
  do {
    const d = await request('GET', path, undefined, { page, limit: PAGE });
    rows.push(...(unwrap(d) || []).map(mapper));
    pages = d?.meta?.totalPages ?? 1;
  } while (++page <= Math.min(pages, MAX_PAGES));
  return { rows, truncated: pages > MAX_PAGES };
}
const createChecked = (path, m) => ui => (CONFIG.mock ? mock(Object.assign({ id: 'tmp-' + Date.now() }, ui)) : Promise.resolve().then(() => request('POST', path, m.toAPI(ui))).then(m.toUI));

const READINGS_MAX = 1000, EXPORT_PAGES = 200;
const readingsPage = q => request('GET', '/readings', undefined, { ...q, limit: READINGS_MAX }).then(d => (unwrap(d) || []).map(MAP.leitura.toUI));
const byTime = list => [...list].sort((a, b) => a.data.localeCompare(b.data) || a.key - b.key);

export const AgroAPI = {
  config: CONFIG,
  configure(opts) { Object.assign(CONFIG, Object.fromEntries(Object.entries(opts || {}).filter(([, v]) => v !== undefined && v !== ''))); return CONFIG; },
  get isMock() { return CONFIG.mock; },
  ApiError,

  auth: {
    login: (email, senha) => (CONFIG.mock
      ? mock({ token: 'demo', usuario: { nome: null, email } })
      : request('POST', '/auth/login', { email, senha }, undefined, { anonymous: true }).then(
        d => {
          if (!d || !d.accessToken || !d.user) throw new ApiError(0, 'Resposta de login sem token ou usuário.');
          setToken(d.accessToken);
          return { token: d.accessToken, usuario: toUser(d.user) };
        },
        e => { throw e.status === 401 ? new ApiError(401, 'E-mail ou senha incorretos.', e.body) : e; })),
    // visitante: sai só descartando o token local (o logout no backend revogaria a sessão de todos os visitantes)
    logout: () => { const p = CONFIG.mock || !token || visitorToken ? Promise.resolve() : request('POST', '/auth/logout').catch(() => {}); setToken(null); return p; },
    visitor: () => (CONFIG.mock
      ? Promise.reject(new ApiError(0, 'O acesso de visitante só existe com a API real.'))
      : issueVisitor().then(d => { setToken(d.accessToken, { persist: false }); return { expiresIn: Number(d.expiresIn) || 900, usuario: toUser(d.user) }; })),
    // renova emitindo outro token; descartado se a sessão de visitante já terminou nesse meio-tempo
    renewVisitor: () => {
      const before = token;
      return issueVisitor().then(d => {
        if (!visitorToken || token !== before) return null;
        setToken(d.accessToken, { persist: false });
        return { expiresIn: Number(d.expiresIn) || 900 };
      });
    },
    get isVisitor() { return visitorToken; },
    me: () => (CONFIG.mock ? mock(null) : request('GET', '/auth/me').then(d => toUser(d && d.user ? d.user : d))),
    // descarta o token local sem chamar o backend (ex.: perfil não pôde ser carregado)
    discard: () => setToken(null),
    get token() { return token; }
  },
  usuarios: { list: () => allPages('/users', MAP.usuario.toUI), create: createChecked('/users/admin', MAP.usuario) },
  produtores: { list: list('/produtores', MAP.produtor.toUI), create: create('/produtores', MAP.produtor) },
  empresas: {
    // null = backend sem a rota de empresas
    list: () => (CONFIG.mock ? mock(null) : request('GET', '/empresas').then(d => (unwrap(d) || []).map(toEmpresa), orNull404)),
    create: ui => CONFIG.mock ? mock(ui) : Promise.resolve().then(() => request('POST', '/empresas', buildCreate('empresa', ui))).then(toEmpresa),
    update: (id, ui, before) => CONFIG.mock ? mock(ui) : Promise.resolve().then(() => request('PATCH', '/empresas/' + encodeURIComponent(id), buildPatch('empresa', ui, before))).then(toEmpresa)
  },
  propriedades: {
    create: ui => CONFIG.mock ? mock(Object.assign({ id: 'tmp-' + Date.now() }, ui)) : Promise.resolve().then(() => request('POST', '/propriedades', buildCreate('propriedade', ui))),
    // empresa_id só é enviado por ADMIN
    update: (id, ui, before, opts) => CONFIG.mock ? mock(ui) : Promise.resolve().then(() => request('PATCH', '/propriedades/' + encodeURIComponent(id), buildPatch('propriedade', ui, before, opts)))
  },
  ia: {
    // amostra informada pela pessoa; nada é lido de sensores nem gravado
    qualidadeUva: ui => Promise.resolve().then(() => {
      const opt = (v, key, label, check) => (blank(v) ? undefined : realNumber(v, label, check));
      if (blank(ui.variety)) throw new ApiError(0, 'Informe a variedade.');
      const body = compact({
        variety: String(ui.variety).trim(),
        acidity_ph: realNumber(ui.ph, 'O pH deve ser um número entre 0 e 14.', n => n >= 0 && n <= 14),
        sugar_content_brix: realNumber(ui.brix, 'O teor de açúcar (°Brix) deve ser um número entre 0 e 100.', n => n >= 0 && n <= 100),
        berry_size_mm: realNumber(ui.berry, 'O tamanho da baga deve ser um número maior que zero.', n => n > 0),
        cluster_weight_g: opt(ui.cluster, 0, 'O peso do cacho deve ser um número maior que zero.', n => n > 0),
        sun_exposure_hours: opt(ui.sun, 0, 'As horas de sol devem estar entre 0 e 24.', n => n >= 0 && n <= 24),
        soil_moisture_percent: opt(ui.soil, 0, 'A umidade do solo deve estar entre 0 e 100.', n => n >= 0 && n <= 100),
        rainfall_mm: opt(ui.rain, 0, 'A chuva deve ser um número maior ou igual a zero.', n => n >= 0)
      });
      return CONFIG.mock ? mock(null) : request('POST', '/ia/qualidade-uva', body);
    }).then(d => (d ? { score: numberOr(d.quality_score), categoria: d.quality_category } : null))
  },
  equipe: {
    list: propId => request('GET', '/propriedades/' + encodeURIComponent(propId) + '/equipe').then(d => (unwrap(d) || []).map(toMembro)),
    add: (propId, usuarioId, papel) => Promise.resolve().then(() => {
      const uid = Number(String(usuarioId).trim());
      if (!Number.isInteger(uid) || uid < 1) throw new ApiError(0, 'Informe o ID do usuário (número).');
      if (!PAPEIS.includes(papel)) throw new ApiError(0, 'Papel inválido.');
      return request('POST', '/propriedades/' + encodeURIComponent(propId) + '/equipe', { usuario_id: uid, papel_vinculo: papel });
    }).then(toMembro),
    update: (propId, usuarioId, patch) => request('PATCH', '/propriedades/' + encodeURIComponent(propId) + '/equipe/' + encodeURIComponent(usuarioId), patch).then(toMembro),
    // inativa o vínculo; não exclui
    remove: (propId, usuarioId) => request('DELETE', '/propriedades/' + encodeURIComponent(propId) + '/equipe/' + encodeURIComponent(usuarioId)).then(toMembro)
  },
  culturas: { list: list('/culturas', MAP.cultura.toUI), create: create('/culturas', MAP.cultura) },
  talhoes: {
    // { fazendas, talhoes } a partir de GET /lotes; null na demonstração
    catalogo: () => (CONFIG.mock ? mock(null) : Promise.all([
      request('GET', '/lotes').then(d => unwrap(d) || []),
      // 404 = backend anterior à rota de propriedades
      request('GET', '/propriedades').then(d => unwrap(d) || [], e => { if (e.status === 404) return null; throw e; })
    ]).then(([lotes, props]) => toCatalog(lotes, props))),
    create: (ui, farmId) => (CONFIG.mock ? mock(Object.assign({}, ui)) : Promise.resolve().then(() => request('POST', '/lotes', MAP.talhao.toAPI(ui, farmId))).then(MAP.talhao.toUI)),
    update: t => (CONFIG.mock ? mock(t) : Promise.resolve().then(() => request('PATCH', '/lotes/' + encodeURIComponent(t.apiId), MAP.talhao.toPatch(t))).then(MAP.talhao.toUI)),
    // o backend não tem DELETE de lote; a ação só existe na demonstração
    remove: () => (CONFIG.mock ? mock(true) : Promise.reject(new ApiError(0, 'A API não permite excluir talhões.')))
  },
  sensores: {
    list: () => (CONFIG.mock ? mock(null) : request('GET', '/devices').then(d => (unwrap(d) || []).map(MAP.sensor.toUI))),
    create: ui => (CONFIG.mock ? mock(Object.assign({}, ui)) : Promise.resolve().then(() => request('POST', '/devices', MAP.sensor.toAPI(ui))).then(MAP.sensor.toUI))
  },
  leituras: {
    ultimas: () => (CONFIG.mock ? mock(null) : request('GET', '/readings/latest').then(d => (unwrap(d) || []).map(MAP.leitura.latest))),
    // { rows (mais antigas primeiro), truncated }. /readings usa camelCase e não pagina (máximo 1000)
    historico: q => (CONFIG.mock ? mock(null) : readingsPage(q).then(list => ({ rows: byTime(list), truncated: list.length >= READINGS_MAX }))),
    // exportação pela rota paginada /readings/historico. legacy = backend sem essa rota (usar todas)
    exportar: async q => {
      const found = new Map();
      let page = 1, pages = 1;
      try {
        do {
          const d = await request('GET', '/readings/historico', undefined, { ...q, page, limit: READINGS_MAX });
          (unwrap(d) || []).forEach(m => { const r = MAP.leitura.toUI(m); found.set(r.key, r); });
          pages = d?.meta?.totalPages ?? 1;
        } while (++page <= Math.min(pages, EXPORT_PAGES));
      } catch (e) {
        if (e.status === 404 && page === 1) return { rows: [], truncated: false, legacy: true };
        throw e;
      }
      return { rows: byTime([...found.values()]), truncated: pages > EXPORT_PAGES, legacy: false };
    },
    // todas as leituras do período: divide a janela de tempo enquanto a resposta vier cheia
    todas: async ({ dataInicio, dataFim, ...q }) => {
      const found = new Map();
      let truncated = false, calls = 0;
      const walk = async (a, b) => {
        if (++calls > 500) { truncated = true; return; }
        const list = await readingsPage({ ...q, dataInicio: new Date(a).toISOString(), dataFim: new Date(b).toISOString() });
        const full = list.length >= READINGS_MAX;
        if (full && b - a > 1) {
          const mid = Math.floor((a + b) / 2);
          await walk(a, mid);
          await walk(mid + 1, b);
          return;
        }
        if (full) truncated = true;
        list.forEach(r => found.set(r.key, r));
      };
      await walk(Date.parse(dataInicio), Date.parse(dataFim));
      return { rows: byTime([...found.values()]), truncated };
    }
  },
  dashboard: {
    // total de leituras da propriedade, de hoje (meia-noite local) e da última hora.
    // resumo = contagens do contrato ampliado; null em backend que ainda não as envia
    leituras: async propriedadeId => {
      if (CONFIG.mock) return mock(null);
      const now = Date.now(), midnight = new Date(now);
      midnight.setHours(0, 0, 0, 0);
      const get = since => request('GET', '/dashboard/resumo', undefined, { propriedade_id: propriedadeId, data_inicio: since });
      const [all, hoje, ultimaHora] = await Promise.all([get(), get(midnight.toISOString()), get(new Date(now - 3600000).toISOString())]);
      const extended = all && all.total_sensores !== undefined;
      return {
        propriedadeId, total: all?.total_leituras ?? null, hoje: hoje?.total_leituras ?? null, ultimaHora: ultimaHora?.total_leituras ?? null,
        resumo: extended ? {
          talhoes: numberOr(all.total_talhoes), talhoesAtivos: numberOr(all.talhoes_ativos), dispositivos: numberOr(all.total_dispositivos), dispositivosAtivos: numberOr(all.dispositivos_ativos),
          sensores: numberOr(all.total_sensores), sensoresAtivos: numberOr(all.sensores_ativos), alertasAtivos: numberOr(all.alertas_ativos),
          porCriticidade: (all.alertas_por_criticidade || []).map(x => ({ nivel: x.criticidade, total: numberOr(x.total) })), mediaSolo: numberOr(all.medias?.umidade_solo)
        } : null
      };
    },
    // snapshot da plataforma de dados por talhão; null em backend sem a rota
    indicadores: propriedadeId => (CONFIG.mock ? mock(null) : request('GET', '/dashboard/indicadores', undefined, { propriedade_id: propriedadeId }).then(
      d => rowsOf(d).map(r => ({
        codigo: r.talhao_codigo, indice: numberOr(r.indice_condicoes_adequadas_7d), horasTemp: numberOr(r.horas_temp_fora_faixa_7d), horasUmid: numberOr(r.horas_umid_fora_faixa_7d),
        temp: numberOr(r.temp_media_7d), solo: numberOr(r.umidade_solo_7d), evolucao: numberOr(r.evolucao_condicoes_pp), tendencia: r.tendencia || null,
        diasColheita: numberOr(r.dias_ate_colheita_cadastro), atualizadoEm: r.atualizado_em ?? null
      })),
      e => { if (e.status === 404) return null; throw e; }))
  },
  alertas: {
    list: () => (CONFIG.mock ? mock(null) : request('GET', '/alerts', undefined, { status: 'ativo' }).then(d => (unwrap(d) || []).map(MAP.alerta.toUI))),
    // "reconhecer" = marcar como visualizado; resolver é outra ação do backend
    reconhecer: id => (CONFIG.mock ? mock(true) : request('PATCH', '/alerts/' + encodeURIComponent(id) + '/view')),
    resolver: id => (CONFIG.mock ? mock(true) : request('PATCH', '/alerts/' + encodeURIComponent(id) + '/resolve'))
  },
  mercado: {
    list: () => allPages('/mercado', MAP.mercado.toUI),
    create: createChecked('/mercado', MAP.mercado),
    // preços e previsões publicados pela plataforma de dados (simulados). null = backend sem as rotas
    previsao: cultura => (CONFIG.mock ? mock(null) : Promise.all([
      request('GET', '/mercado/referencias', undefined, { cultura }),
      request('GET', '/mercado/previsao', undefined, { cultura }),
      request('GET', '/mercado/modelo')
    ]).then(([ref, prev, mod]) => ({
      aviso: ref?.origem?.aviso || prev?.origem?.aviso || 'Preços simulados pela plataforma de dados.',
      referencias: rowsOf(ref?.dados).map(r => ({ praca: r.praca, data: calendarDay(r.data), preco: numberOr(r.preco_atual), var30: numberOr(r.variacao_30d_pct), var90: numberOr(r.variacao_90d_pct), min: numberOr(r.minima_90d), max: numberOr(r.maxima_90d), previsto30: numberOr(r.preco_previsto_30d), origem: r.origem_preco || null })),
      previsao: rowsOf(prev?.dados).map(r => ({ praca: r.praca, horizonte: numberOr(r.horizonte_dias), base: calendarDay(r.data_base), alvo: calendarDay(r.data_alvo), atual: numberOr(r.preco_atual), previsto: numberOr(r.preco_previsto), min: numberOr(r.preco_p05), max: numberOr(r.preco_p95), variacao: numberOr(r.variacao_prevista_pct), geradoEm: r.gerado_em ?? null })),
      modelo: rowsOf(mod?.dados).map(r => ({ horizonte: numberOr(r.horizonte_dias), mape: numberOr(r.mape), mapeIngenuo: numberOr(r.mape_ingenuo), acerto: numberOr(r.acerto_direcao), cobertura: numberOr(r.cobertura_90), treinadoEm: r.treinado_em ?? null }))
    }), orNull404)),
    // grupos por cultura, moeda e unidade
    resumo: () => (CONFIG.mock ? mock(null) : request('GET', '/mercado/resumo').then(d => ((d && d.grupos) || []).map(g => ({ cultura: g.cultura?.nome || '—', moeda: g.moeda, unidade: g.unidade_medida, medio: Number(g.preco_medio), registros: g.quantidade_registros }))))
  },
  predicoes: {
    talhoes: getPred('talhoes', d => rowsOf(d).map(r => ({
      ...predKey(r), prod: numberOr(r.produtividade_prevista), prodMin: numberOr(r.produtividade_p05), prodMax: numberOr(r.produtividade_p95), variacao: numberOr(r.variacao_safra_anterior_pct),
      colheitaInicio: calendarDay(r.colheita_inicio), colheitaFim: calendarDay(r.colheita_fim), confianca: numberOr(r.confianca_colheita_pct), geradoEm: r.gerado_em ?? null
    }))),
    janelas: getPred('janelas', d => rowsOf(d).map(r => ({
      ...predKey(r), colheitaInicio: calendarDay(r.colheita_inicio), colheitaFim: calendarDay(r.colheita_fim), exportacaoInicio: calendarDay(r.exportacao_inicio), exportacaoFim: calendarDay(r.exportacao_fim),
      destino: r.destino || '', motivo: r.motivo || '', confianca: numberOr(r.confianca)
    }))),
    fatores: getPred('fatores', d => rowsOf(d).map(r => ({ fator: r.fator, peso: numberOr(r.peso_pct) }))),
    modelo: getPred('modelo', d => { const r = firstRow(d); return r && { safras: numberOr(r.n_safras), sensores: numberOr(r.n_sensores), treinadoEm: r.treinado_em ?? null }; }),
    // o contrato não fixa o formato; aqui se espera { talhoes: [...] } com os que não estão em risco baixo
    risco: getPred('risco', d => {
      if (!d || !Array.isArray(d.talhoes)) throw new ApiError(0, 'Resposta de risco em formato inesperado.');
      return d.talhoes.map(r => ({ ...predKey(r), nivel: r.nivel, motivo: r.motivo || '' }));
    }),
    vigor: codigo => (CONFIG.mock ? mock(null) : request('GET', '/predicoes/vigor/' + encodeURIComponent(codigo)).then(d => ({
      medido: ((d && d.medido) || []).map(r => ({ data: calendarDay(r.data), vigor: numberOr(r.vigor) })).filter(r => r.data),
      previsto: ((d && d.previsto) || []).map(r => ({ data: calendarDay(r.data), vigor: numberOr(r.vigor_previsto), min: numberOr(r.vigor_p05), max: numberOr(r.vigor_p95) })).filter(r => r.data)
    })))
  },
  auditoria: { list: list('/auditoria', MAP.auditoria.toUI) },
  aplicacao: { status: () => (CONFIG.mock ? mock(null) : request('GET', '/monitoramento/aplicacao')) },

  _internals: { request, MAP, toGeoRing, toLatLng }
};

export default AgroAPI;
