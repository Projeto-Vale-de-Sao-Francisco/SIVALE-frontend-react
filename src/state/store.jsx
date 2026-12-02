import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AgroAPI from '../api/client.js';
import * as D from '../data/mock.js';
import { buildModel } from './model.js';
import { initialData, catalogPatch } from './catalog.js';
import { EXPIRED_MSG, signedOut, signedIn, signIn, signInVisitor, isVisitor, restoreSession, loginEmailValue } from './session.js';

export const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

const SCREENS = D.NAV.map(n => n[0]);
const screenFromHash = () => {
  const h = (window.location.hash || '').replace(/^#\/?/, '');
  return SCREENS.includes(h) ? h : 'overview';
};

const initialState = () => ({
  screen: screenFromHash(),
  mapMode: 'telemetria', tick: 0, dataTick: 0, mkCultId: null,
  monMetric: 'temp', monPeriod: '24h', monCult: 'Todas', monSens: 'Todos',
  logged: false, role: AgroAPI.isMock ? 'admin' : 'comum', loginEmail: null, loginPwd: '', loginErr: '', loggingIn: false, user: null,
  restoring: !AgroAPI.isMock && !!AgroAPI.auth.token,
  ...initialData(AgroAPI.isMock), catalog: AgroAPI.isMock ? 'ok' : 'loading',
  draft: null, draftClosed: false, df: { nome: '', cultura: 'Manga', culturaId: null, plantio: '', colheita: '' },
  modal: null, mf: {}, modalErr: '', saving: false, editId: null,
  farm: 0, alertFilter: 'todos', alertFarm: 0, acked: {}, readAll: {},
  mkCult: 'Manga', mkDest: 'Roterdã (Países Baixos)', mkPer: '90d', admTab: 'pessoas',
  toggles: { notif: true, ia: true, offline: true, sms: false },
  mapLayer: 'sat', focus: null,
  apiMock: AgroAPI.isMock, apiError: '', toast: '',
  // dados vindos da API (null = usar demonstração)
  apiSensors: null, apiAlerts: null, apiHist: null, apiMkSerie: null, apiResumo: null, apiAudit: null, apiApp: null
});

export function AppProvider({ children }) {
  const [S, setS] = useState(initialState);
  const ref = useRef(S);
  ref.current = S;

  const set = useCallback(p => setS(s => ({ ...s, ...(typeof p === 'function' ? p(s) : p) })), []);

  // ---------- utilidades ----------
  const toastTimer = useRef();
  const showToast = useCallback(t => {
    clearTimeout(toastTimer.current);
    set({ toast: t });
    toastTimer.current = setTimeout(() => set({ toast: '' }), 3200);
  }, [set]);
  const apiErr = useCallback(e => set({ apiError: (e && e.message) || 'Erro ao comunicar com a API.' }), [set]);

  // ---------- carregamento da API ----------
  // Integrado até aqui: lotes, propriedades (derivadas dos lotes), culturas, dispositivos, leituras e alertas.
  // Os demais módulos ficam vazios até serem adaptados ao backend.
  // aplica a resposta só se a sessão que fez o pedido ainda é a atual
  const apply = useCallback((request, patch) => {
    const session = AgroAPI.auth.token;
    return request.then(r => { if (r != null && session === AgroAPI.auth.token) set(patch(r)); }).catch(apiErr);
  }, [set, apiErr]);
  const loadDevices = useCallback(() => apply(AgroAPI.sensores.list(), r => ({ apiSensors: r })), [apply]);
  const loadLive = useCallback(() => {
    apply(AgroAPI.leituras.ultimas(), r => ({ apiLatest: r }));
    if (!AgroAPI.auth.isVisitor) apply(AgroAPI.alertas.list(), r => ({ apiAlerts: r }));
  }, [apply]);

  const loadEmpresas = useCallback(() => {
    set({ apiEmpresas: { loading: true } });
    AgroAPI.empresas.list().then(rows => set({ apiEmpresas: { rows } }), e => set({ apiEmpresas: { rows: null, error: e.message } }));
  }, [set]);
  const loadEquipe = useCallback(id => {
    set({ apiEquipe: { propriedadeId: id, loading: true } });
    const done = patch => set(st => (st.apiEquipe?.propriedadeId === id ? { apiEquipe: { propriedadeId: id, ...patch } } : {}));
    AgroAPI.equipe.list(id).then(rows => done({ rows }), e => done({ rows: null, error: e.message }));
  }, [set]);
  // depois de mudar vínculos: perfil e dados recarregados; permissões antigas não valem mais
  const refreshMe = useCallback(() => AgroAPI.auth.me().then(user => { if (user) { set(signedIn(user)); loadAll(user); } }).catch(apiErr), [set, apiErr]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadMarketForecast = useCallback(cultura => {
    set({ apiMkPrev: { cultura, loading: true } });
    const done = patch => set(st => (st.apiMkPrev?.cultura === cultura ? { apiMkPrev: { cultura, ...patch } } : {}));
    AgroAPI.mercado.previsao(cultura).then(result => done({ result }), e => done({ result: null, error: e.message }));
  }, [set]);
  const loadIndicators = useCallback(id => {
    const session = AgroAPI.auth.token;
    set({ apiIndicadores: { propriedadeId: id, loading: true } });
    const done = patch => set(st => (session === AgroAPI.auth.token && st.apiIndicadores?.propriedadeId === id ? { apiIndicadores: { propriedadeId: id, ...patch } } : {}));
    AgroAPI.dashboard.indicadores(id).then(rows => done({ rows }), e => done({ rows: null, error: e.message || 'Indicadores indisponíveis.' }));
  }, [set]);
  const loadSummary = useCallback(id => apply(AgroAPI.dashboard.leituras(id), r => ({ apiResumo: r })), [apply]);
  const loadMarket = useCallback(() => {
    if (AgroAPI.auth.isVisitor) return;
    apply(AgroAPI.mercado.list(), r => ({ apiMercado: r }));
    apply(AgroAPI.mercado.resumo(), r => ({ apiMercadoResumo: r }));
  }, [apply]);
  // /users exige ADMIN: só a Administração pede
  const loadUsers = useCallback(() => apply(AgroAPI.usuarios.list(), r => ({ apiUsers: r })), [apply]);

  // predições: cada rota é independente; uma falha não derruba as outras (nem vira aviso global)
  const loadPredictions = useCallback(() => {
    const session = AgroAPI.auth.token;
    const names = ['talhoes', 'janelas', 'fatores', 'modelo', 'risco'];
    set(s => (s.apiPred && !s.apiPred.loading ? {} : { apiPred: { loading: true }, apiVigor: null }));
    Promise.allSettled(names.map(n => AgroAPI.predicoes[n]())).then(results => {
      if (session !== AgroAPI.auth.token) return;
      const data = Object.fromEntries(names.map((n, i) => [n, results[i].status === 'fulfilled' ? results[i].value : null]));
      const failure = results.find(r => r.status === 'rejected' && r.reason?.status !== 404);
      set({ apiPred: { ...data, error: failure?.reason?.message || '' } });
    });
  }, [set]);
  const loadVigor = useCallback(codigo => {
    const session = AgroAPI.auth.token;
    set({ apiVigor: { codigo, loading: true } });
    // resposta de um talhão que já não está em foco é descartada
    const done = data => set(s => (session === AgroAPI.auth.token && s.apiVigor?.codigo === codigo ? { apiVigor: { codigo, data } } : {}));
    AgroAPI.predicoes.vigor(codigo).then(done).catch(() => done(null));
  }, [set]);

  // histórico do Monitoramento; respostas de filtros antigos são descartadas
  const histSeq = useRef(0);
  const loadHist = useCallback(({ key, talhaoId, codigoDispositivo, hours }) => {
    const seq = ++histSeq.current;
    const end = Date.now();
    set(s => (s.apiHist?.key === key ? {} : { apiHist: { key, rows: [], loading: true } }));
    AgroAPI.leituras.historico({ talhaoId, codigoDispositivo, dataInicio: new Date(end - hours * 3600000).toISOString(), dataFim: new Date(end).toISOString() })
      .then(r => { if (r && seq === histSeq.current) set({ apiHist: { key, ...r } }); })
      .catch(e => { if (seq === histSeq.current) { set({ apiHist: { key, rows: [], failed: true } }); apiErr(e); } });
  }, [set, apiErr]);

  // COMUM não carrega nada; conta sem vínculo só carrega o catálogo global (culturas e mercado)
  const loadAll = useCallback(user => {
    if (AgroAPI.isMock || !user) return;
    const legacy = user.acessoGlobal === undefined;
    if (!legacy && !user.acessoGlobal && user.tipo === 'COMUM' && !isVisitor(user)) return;
    if (!legacy && !user.acessoGlobal && !(user.propriedades || []).length) {
      set({ catalog: 'ok', apiError: '' });
      AgroAPI.culturas.list().then(r => r && set({ culturas: r })).catch(apiErr);
      loadMarket();
      return;
    }
    set({ catalog: 'loading', apiError: '' });
    AgroAPI.talhoes.catalogo()
      .then(d => set(s => catalogPatch(d, s)))
      .catch(e => { set({ catalog: 'error' }); apiErr(e); });
    AgroAPI.culturas.list().then(r => r && set({ culturas: r })).catch(apiErr);
    loadDevices();
    loadLive();
    loadMarket();
  }, [set, apiErr, loadDevices, loadLive, loadMarket]);

  // ---------- acesso visitante: renovação ----------
  const visitorTimer = useRef();
  const stopVisitor = useCallback(() => clearTimeout(visitorTimer.current), []);
  const scheduleVisitor = useCallback(expiresIn => {
    clearTimeout(visitorTimer.current);
    const ms = Math.max(30, (Number(expiresIn) || 900) - 60) * 1000;
    visitorTimer.current = setTimeout(() => {
      if (!AgroAPI.auth.isVisitor) return;
      // se a renovação falhar, o token atual expira e a sessão termina pelo aviso de 401
      AgroAPI.auth.renewVisitor().then(r => { if (r) scheduleVisitor(r.expiresIn); }).catch(() => {});
    }, ms);
  }, []);
  useEffect(() => stopVisitor, [stopVisitor]);

  // ---------- ciclo de vida ----------
  useEffect(() => {
    let active = true;
    if (!AgroAPI.isMock) restoreSession(AgroAPI).then(p => {
      if (!active || !p) return;
      set(p);
      if (p.logged) loadAll(p.user);
    });
    // sessão encerrada: os dados do usuário anterior são apagados
    const onUnauth = () => { clearTimeout(visitorTimer.current); set({ ...signedOut(EXPIRED_MSG), ...(AgroAPI.isMock ? {} : initialData(false)) }); };
    window.addEventListener('campovivo:unauthorized', onUnauth);
    const onHash = () => set({ screen: screenFromHash() });
    window.addEventListener('hashchange', onHash);
    // demonstração: anima os valores. API: busca últimas leituras e alertas a cada 30 s
    const iv = setInterval(() => {
      if (AgroAPI.isMock) return set(s => ({ tick: s.tick + 1 }));
      if (!ref.current.logged) return;
      loadLive();
      set(s => ({ dataTick: s.dataTick + 1 }));
    }, AgroAPI.isMock ? 3000 : AgroAPI.config.refreshMs);
    return () => { active = false; clearInterval(iv); window.removeEventListener('campovivo:unauthorized', onUnauth); window.removeEventListener('hashchange', onHash); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // tela -> hash (permite voltar/avançar no navegador e links diretos)
  useEffect(() => {
    const h = '#/' + S.screen;
    if (window.location.hash !== h) window.history.replaceState(null, '', h);
  }, [S.screen]);

  const M = useMemo(() => buildModel(S), [S]);

  // ---------- ações ----------
  const actions = useMemo(() => ({
    showToast, apiErr, loadAll, loadDevices, loadHist, loadSummary, loadIndicators, loadMarket, loadUsers, loadPredictions, loadVigor, loadEmpresas, loadEquipe, refreshMe, loadMarketForecast,
    go: screen => set({ screen, moreOpen: false, notifOpen: false }),
    selectFarm: (i, toast = true) => {
      const s = ref.current;
      const f = s.fazendas[i];
      if (!f) return;
      const first = s.talhoes.find(t => t.farmId === f.id);
      set({ farm: i, alertFarm: i, farmModal: false, sel: first ? first.id : null, monT: first ? first.id : null, monSens: 'Todos', focus: { farm: f.id, n: Date.now() } });
      if (toast) showToast('Propriedade alterada para ' + f.nome + '.');
    },
    focusTal: id => set({ sel: id, focus: { tal: id, n: Date.now() } }),
    editTal: t => set({ modal: 'talhao', editId: t.id, modalErr: '', mf: { nome: t.nome, cultura: t.cultura, variedade: t.variedade || '', plantio: t.plantio, colheita: t.colheita } }),
    startDraw: () => set({ screen: 'tal', draftClosed: false, draft: [], df: { nome: '', cultura: 'Manga', culturaId: null, plantio: '', colheita: '' }, moreOpen: false }),
    login: e => {
      if (e && e.preventDefault) e.preventDefault();
      const s = ref.current;
      const role = D.ROLES.find(r => r.v === s.role) || D.ROLES[0];
      const email = loginEmailValue(s.loginEmail, role.email, AgroAPI.isMock).trim();
      if (!email.includes('@')) return set({ loginErr: 'Informe um e-mail válido.' });
      if (!s.loginPwd) return set({ loginErr: 'Informe a senha para continuar.' });
      set({ loggingIn: true, loginErr: '' });
      // na demonstração vale o perfil escolhido na tela; na API, o perfil de /auth/me
      (AgroAPI.isMock ? AgroAPI.auth.login(email, s.loginPwd).then(() => ({ logged: true, user: null })) : signIn(AgroAPI, email, s.loginPwd))
        .then(patch => {
          set({ loggingIn: false, loginPwd: '', screen: 'overview', logoutAsk: false, ...patch });
          loadAll(patch.user);
        })
        .catch(err => set({ loggingIn: false, loginErr: err.message || 'Não foi possível entrar.' }));
    },
    visitor: () => {
      if (AgroAPI.isMock || ref.current.loggingIn) return;
      set({ loggingIn: 'visitante', loginErr: '' });
      signInVisitor(AgroAPI)
        .then(({ expiresIn, ...patch }) => {
          set({ loggingIn: false, loginPwd: '', screen: 'overview', logoutAsk: false, ...patch });
          scheduleVisitor(expiresIn);
          loadAll(patch.user);
        })
        .catch(err => set({ loggingIn: false, loginErr: err.message || 'Não foi possível entrar como visitante.' }));
    },
    logout: () => {
      stopVisitor();
      AgroAPI.auth.logout();
      set(s => ({ ...signedOut(), ...(AgroAPI.isMock ? {} : initialData(false)), role: AgroAPI.isMock ? s.role : 'comum', screen: 'overview', logoutAsk: false, moreOpen: false, notifOpen: false, modal: null, draft: null, exportOpen: false, farmModal: false }));
    }
  }), [set, showToast, apiErr, scheduleVisitor, stopVisitor, loadAll, loadDevices, loadHist, loadSummary, loadIndicators, loadMarket, loadUsers, loadPredictions, loadVigor, loadEmpresas, loadEquipe, refreshMe, loadMarketForecast]);

  const value = useMemo(() => ({ S, set, M, A: actions, api: AgroAPI }), [S, set, M, actions]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
