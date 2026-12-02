// No modo API nenhuma tela pode mostrar valor de demonstração.
// Cada tela e aba é renderizada de verdade (via Vite); só o desenho do mapa é substituído.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const root = fileURLToPath(new URL('..', import.meta.url));
const stub = f => fileURLToPath(new URL('./stubs/' + f, import.meta.url));
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.window = { location: { hash: '' }, matchMedia: () => ({ matches: false }), addEventListener() {}, removeEventListener() {} };

const server = await createServer({
  root, configFile: false, appType: 'custom', logLevel: 'silent', plugins: [react()],
  server: { middlewareMode: true, hmr: false },
  resolve: { alias: [{ find: /^leaflet$/, replacement: stub('leaflet.js') }, { find: /^react-leaflet$/, replacement: stub('react-leaflet.js') }] }
});
after(() => server.close());
const load = p => server.ssrLoadModule(p);

const { default: AgroAPI } = await load('/src/api/client.js');
const store = await load('/src/state/store.jsx');
const { buildModel } = await load('/src/state/model.js');
const { initialData } = await load('/src/state/catalog.js');
const Layout = await load('/src/components/layout/Layout.jsx');
const Overlays = await load('/src/components/overlays/Overlays.jsx');
const screen = async n => (await load('/src/screens/' + n + '.jsx')).default;

const lote = AgroAPI._internals.MAP.talhao.toUI({ id: 3, propriedade_id: 8, nome: 'Lote Real', area: 10, status: 'ativo', poligono: [[-9, -40], [-9, -40.01], [-9.01, -40.01]], culturas: [{ status: 'ativo', cultura_id: 4, data_plantio: '2026-07-12T00:00:00.000Z', cultura: { id: 4, nome: 'Uva' }, colheitas: [] }] });
const realData = () => ({ ...initialData(false), apiMercado: { rows: [] }, apiMercadoResumo: [], apiUsers: { rows: [] }, fazendas: [{ id: 8, nome: 'Propriedade Real', mun: 'Cidade', uf: 'PE', area: 10, prod: '—' }], talhoes: [lote], culturas: [{ id: 4, nome: 'Uva', variedade: '', temp: '—', umid: '—', ciclo: '—', desc: '' }], apiSensors: [], apiLatest: [], apiAlerts: [], sel: 'L-3', monT: 'L-3', catalog: 'ok', role: 'admin', user: { nome: 'Pessoa Real', tipo: 'ADMIN', acessoGlobal: true, propriedades: [], permissoesGlobais: [] } });

async function render(Component, mock, patch = {}) {
  AgroAPI.config.mock = mock;
  const Probe = () => {
    const base = store.useApp();
    const S = { ...base.S, logged: true, ...(mock ? {} : realData()), ...patch };
    return h(store.Ctx.Provider, { value: { ...base, S, M: buildModel(S) } }, h(Component));
  };
  return renderToStaticMarkup(h(store.AppProvider, null, h(Probe))).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

// nome, tela, estado extra, textos de demonstração, texto que o modo real precisa mostrar
const CASES = [
  ['visão geral', 'Overview', {}, [/Parcialmente nublado/, /Índice UV/, /R\$/, /Roterdã/, /Mapa de prioridade/], /Clima.{0,60}indisponível/i],
  ['mapa', 'MapScreen', {}, [/12% de aumento/, /Bom para plantio/, /Sensação de/, /ROI/, /27°/], /Previsão do tempo.{0,80}indisponível/i],
  ['monitoramento', 'Monitor', {}, [/Ao vivo/, /kPa/], /Nenhuma leitura/],
  ['fazendas', 'Farms', {}, [/Santa Helena/, /CNPJ \d/], /Empresas · —/],
  ['talhões', 'Fields', {}, [/\bT-0\d/], /Lote Real/],
  ['cultivos', 'Harvest', { colTab: 'reg' }, [/Safra 2026/], /Lote Real/],
  ['predições', 'Predictions', {}, [/4 safras/, /há 2 h/, /34%/, /Filadélfia/], /Carregando predições/],
  ['equipamentos', 'Equipment', {}, [/Gateway/, /SN-1/, /v2\.4\.0/], /Nenhum sensor/],
  ['alertas', 'Alerts', { alertFarm: 0 }, [/Irrigar \d+ mm/, /SN-1/], /Planejamento.{0,80}indisponível/i],
  ['mercado', 'Market', {}, [/R\$/, /Roterdã/, /valores ilustrativos/, /Frete estimado/], /Nenhum registro de mercado/],
  ['pessoas', 'Admin', { admTab: 'pessoas' }, [/Marcos Ribeiro/, /Ambiente de demonstração/, /Último acesso/], /Nenhum usuário cadastrado/],
  ['perfis', 'Admin', { admTab: 'perfis' }, [/Analista/, /Operador/], /Agrônomo.*Aguardando classificação/],
  ['auditoria', 'Admin', { admTab: 'audit' }, [/Marcos Ribeiro/, /177\.38/, /19\/11/], /Auditoria indisponível/i],
  ['parâmetros', 'Admin', { admTab: 'params' }, [/35 kPa/, /31 °C/, /Notificações por SMS/, /5 min/], /Endereço da API/],
  ['aplicação', 'Admin', { admTab: 'app' }, [/99,9\d%/, /Lentidão/, /Ocorrências recentes/, /Requisições por minuto/], /Monitoramento da aplicação indisponível/i]
];

for (const [name, file, patch, demo, expected] of CASES) {
  test('modo API sem dados de demonstração: ' + name, async () => {
    const C = await screen(file);
    const shown = await render(C, false, patch);
    assert.deepEqual(demo.filter(r => r.test(shown)).map(String), []);
    assert.match(shown, expected);
  });
  test('modo demonstração preservado: ' + name, async () => {
    const shown = await render(await screen(file), true, patch);
    assert.deepEqual(demo.filter(r => !r.test(shown)).map(String), []);
  });
}

const vazio = { apiMercado: null, apiMercadoResumo: null, apiUsers: null };
for (const [name, file, patch, expected] of [
  ['mercado', 'Market', {}, /Dados de mercado indisponíveis/],
  ['usuários', 'Admin', { admTab: 'pessoas' }, /usuários indisponível/],
  ['preços', 'Overview', {}, /Preços indisponíveis/]
]) {
  test('falha ao carregar aparece como indisponível, não como lista vazia: ' + name, async () => {
    assert.match(await render(await screen(file), false, { ...patch, ...vazio }), expected);
  });
}

const MAPPERS = AgroAPI._internals.MAP;
const hoje = new Date().toISOString();
const dados = () => ({
  apiResumo: { propriedadeId: 8, total: 4321, hoje: 21, ultimaHora: 3 },
  apiMercado: { rows: [MAPPERS.mercado.toUI({ id: 1, cultura_id: 4, cultura: { nome: 'Uva' }, mercado_destino: 'Praça Real', pais_destino: 'País Real', preco: '7.77', moeda: 'USD', unidade_medida: 'cx', data_referencia: hoje })] },
  apiMercadoResumo: [{ cultura: 'Uva', moeda: 'USD', unidade: 'cx', medio: 7.77, registros: 1 }],
  apiUsers: { rows: [MAPPERS.usuario.toUI({ id: 2, nome: 'Usuária Real', email: 'u@real.test', tipo: 'COMUM', vinculo: 'Vínculo Real', status: 'ATIVO', createdAt: hoje })] }
});
for (const [name, file, patch, expected] of [
  ['resumo e preços na visão geral', 'Overview', {}, [/4\.321/, /USD 7,77\/cx/]],
  ['mercado', 'Market', { mkPer: '30d' }, [/Praça Real/, /USD 7,77/, /País Real/]],
  ['usuários', 'Admin', { admTab: 'pessoas' }, [/Usuária Real/, /Aguardando classificação/, /Vínculo Real/]]
]) {
  test('modo API mostra os dados do banco: ' + name, async () => {
    const shown = await render(await screen(file), false, { ...patch, ...dados() });
    for (const r of expected) assert.match(shown, r);
  });
}

test('resumo de outra propriedade não é mostrado', async () => {
  const shown = await render(await screen('Overview'), false, { apiResumo: { propriedadeId: 999, total: 4321, hoje: 1, ultimaHora: 1 } });
  assert.doesNotMatch(shown, /4\.321/);
});

const predicoes = () => ({
  talhoes: [{ ...lote, codigo: 'T-77' }],
  apiPred: {
    talhoes: [{ codigo: 'T-77', talhaoId: null, prod: 28.4, variacao: -4.2, colheitaInicio: '2099-01-10', colheitaFim: '2099-01-20', confianca: 73, geradoEm: '2026-11-25T09:00:00.000Z' }],
    janelas: [{ codigo: 'T-77', talhaoId: null, colheitaInicio: '2099-01-10', colheitaFim: '2099-01-20', exportacaoInicio: '2099-01-18', exportacaoFim: '2099-01-30', destino: 'Destino Real', motivo: 'Motivo Real', confianca: 73 }],
    fatores: [{ fator: 'Fator Real', peso: 57 }], modelo: { safras: 197, sensores: 36, treinadoEm: null }, risco: [{ codigo: 'T-77', nivel: 'Alto', motivo: 'Calor Real' }]
  }
});

test('predições reais aparecem com o aviso de histórico simulado', async () => {
  const shown = await render(await screen('Predictions'), false, predicoes());
  for (const r of [/28,4 t\/ha/, /-4,2%/, /10 jan – 20 jan/, /18 jan – 30 jan/, /Destino Real/, /Motivo Real/, /Fator Real/, /197 safras e leituras de 36 sensores\. Clima real; leituras, safras e vigor do histórico são simulados/, /Alto/, /Calor Real/, /confiança 73%/, /são simulados/]) assert.match(shown, r);
});

test('predições indisponíveis mantêm o layout, com o aviso em cada bloco', async () => {
  const shown = await render(await screen('Predictions'), false, { apiPred: { talhoes: null, janelas: null, error: '' } });
  for (const r of [/Produtividade prevista —/, /Fatores do modelo/, /Previsão por talhão/, /Janela recomendada/, /Predições indisponíveis: o backend não respondeu/]) assert.match(shown, r);
});

test('sem vínculo com os talhões, nenhuma previsão é exibida como se fosse deles', async () => {
  const shown = await render(await screen('Predictions'), false, { ...predicoes(), talhoes: [lote] });
  assert.match(shown, /Nenhuma predição para os talhões de Propriedade Real. Os talhões precisam ter código cadastrado/);
  assert.doesNotMatch(shown, /28,4|Destino Real|Calor Real/);
});

test('parte que falhou fica indisponível; risco ausente não vira risco baixo', async () => {
  const base = predicoes();
  const shown = await render(await screen('Predictions'), false, { ...base, apiPred: { ...base.apiPred, fatores: null, modelo: null, risco: null } });
  for (const r of [/Fatores indisponíveis/, /Dados do treino indisponíveis/, /Risco climático · 7 dias — Indisponível/]) assert.match(shown, r);
});

test('formulários da API pedem os campos do backend', async () => {
  const campos = modal => render(Overlays.FormModal, false, { modal, mf: {}, modalErr: '' });
  assert.match(await campos('mercado'), /País de destino.*Moeda \(3 letras\).*Unidade de medida/);
  assert.match(await campos('usuario'), /CPF.*Senha \(8\+.*Aguardando classificação.*Proprietário.*Produtor.*Agrônomo.*Administrador.*Vínculo/);
});

for (const mock of [true, false]) {
  test('sem tela de logística no ' + (mock ? 'modo demonstração' : 'modo API'), async () => {
    const logistics = /log[ií]stic|RT-04|Frio Norte|rotas/i;
    const patch = { screen: 'col' };
    for (const [nome, C] of [['colheita', await screen('Harvest')], ['cabeçalho', Layout.Header], ['menu', Layout.MobileNav], ['perfis', await screen('Admin')]]) {
      assert.doesNotMatch(await render(C, mock, { ...patch, colTab: 'log', admTab: 'perfis', moreOpen: true }), logistics, nome);
    }
    assert.match(await render(Layout.Header, mock, patch), /Colheita/);
    // os registros de cultivo continuam
    assert.match(await render(await screen('Harvest'), mock, patch), /Estágio/);
  });
}

const appModule = () => load('/src/App.jsx');
const conta = (tipo, propriedades, extra = {}) => ({ user: { id: 7, nome: 'Conta Real', tipo, acessoGlobal: false, propriedades, permissoesGlobais: ['culturas:consultar', 'mercado:consultar', 'predicoes:consultar'], ...extra } });
const LER = ['lotes:consultar', 'devices:consultar', 'readings:consultar', 'alerts:consultar', 'dashboard:consultar'];

test('COMUM vê só o aviso de classificação pendente', async () => {
  const shown = await render((await appModule()).default, false, { ...conta('COMUM', []), screen: 'overview' });
  assert.match(shown, /aguardando classificação por um administrador/);
  assert.doesNotMatch(shown, /Propriedade Real ·|Última temperatura/);
});

test('conta sem vínculo recebe aviso e não vê telas operacionais', async () => {
  const shown = await render((await appModule()).default, false, { ...conta('AGRONOMO', []), screen: 'overview' });
  assert.match(shown, /não está vinculada a nenhuma propriedade/);
  assert.match(shown, /não tem acesso a esta tela/);
});

test('papel de agrônomo: consulta talhões sem botão de criar', async () => {
  const patch = { ...conta('PROPRIETARIO', [{ id: 8, nome: 'Propriedade Real', papel: 'AGRONOMO', permissoes: LER }]), screen: 'tal' };
  const shown = await render((await appModule()).default, false, patch);
  assert.match(shown, /Lote Real/);
  assert.doesNotMatch(shown, /Novo talhão/);
  assert.match(await render(Layout.Header, false, patch), /Proprietário · Agrônomo nesta propriedade/);
});

test('papel de proprietário: pode criar talhão', async () => {
  const shown = await render((await appModule()).default, false, { ...conta('PROPRIETARIO', [{ id: 8, nome: 'Propriedade Real', papel: 'PROPRIETARIO', permissoes: [...LER, 'lotes:editar', 'devices:editar'] }]), screen: 'tal' });
  assert.match(shown, /Novo talhão/);
});

test('Resolver aparece só para quem pode resolver na propriedade', async () => {
  const alerta = [{ key: 7, sev: 'crit', icon: 'warning', title: 'Alerta Real', desc: '', tal: 'L-3 · Lote', farmId: 8, hora: 'agora', acked: false }];
  const com = papel => ({ ...conta(papel, [{ id: 8, nome: 'Propriedade Real', papel, permissoes: [...LER, 'alerts:visualizar', ...(papel === 'PRODUTOR' ? [] : ['alerts:resolver'])] }]), apiAlerts: alerta, alertFarm: 0 });
  assert.match(await render(await screen('Alerts'), false, com('AGRONOMO')), /Reconhecer.*Resolver/);
  assert.doesNotMatch(await render(await screen('Alerts'), false, com('PRODUTOR')), /Resolver/);
});

test('visão geral: inventário, alertas por criticidade e indicadores dos talhões', async () => {
  const comCodigo = { ...lote, codigo: 'T-01' };
  const shown = await render(await screen('Overview'), false, {
    talhoes: [comCodigo],
    apiResumo: { propriedadeId: 8, total: 10, hoje: 1, ultimaHora: 0, resumo: { talhoes: 4, talhoesAtivos: 3, dispositivos: 5, dispositivosAtivos: 4, sensores: 6, sensoresAtivos: 2, alertasAtivos: 3, porCriticidade: [{ nivel: 'CRITICO', total: 2 }, { nivel: 'ALERTA', total: 1 }], mediaSolo: null } },
    apiIndicadores: { propriedadeId: 8, rows: [{ codigo: 'T-01', indice: 80.5, horasTemp: 10, horasUmid: 0, tendencia: 'piorando', diasColheita: 11, atualizadoEm: '2026-11-27T09:00:00.000Z' }, { codigo: 'T-99', indice: 50 }] }
  });
  for (const r of [/Sensores ativos.*2.*\/6/, /Equip\. ativos.*4\/5/, /Alertas ativos 3/, /Críticos: 2/, /Atenção: 1/, /L-3 · Lote Real/, /10 h de temperatura/, /colheita em 11 dias/, /81%/, /histórico simulado/]) assert.match(shown, r);
  assert.doesNotMatch(shown, /50%/);
});

test('indicadores indisponíveis ou sem código aparecem como tal', async () => {
  const sem = await render(await screen('Overview'), false, { apiIndicadores: { propriedadeId: 8, rows: null } });
  assert.match(sem, /o backend ainda não oferece este serviço/);
  const semCodigo = await render(await screen('Overview'), false, { apiIndicadores: { propriedadeId: 8, rows: [{ codigo: 'T-01', indice: 80 }] } });
  assert.match(semCodigo, /precisam ter código cadastrado/);
});

test('Fazendas: ADMIN cadastra; proprietário edita e gerencia equipe; agrônomo só consulta', async () => {
  const farms = await screen('Farms');
  const emp = { apiEmpresas: { rows: [{ id: 1, nome: 'Empresa Real', fantasia: '', doc: '12345678901', tipo: 'produtora', status: 'ativo' }] }, apiEquipe: { propriedadeId: 8, rows: [{ id: 1, usuarioId: 3, nome: 'Dono', papel: 'PROPRIETARIO', ativo: true, desde: '01/01/2026' }, { id: 2, usuarioId: 4, nome: 'Membro', papel: 'PRODUTOR', ativo: false, desde: '01/01/2026' }] } };
  const adm = await render(farms, false, { ...emp, user: { id: 1, tipo: 'ADMIN', acessoGlobal: true, propriedades: [], permissoesGlobais: [] } });
  for (const r of [/Adicionar propriedade/, /Editar Propriedade Real/, /Nova empresa/, /\*\*\*\.456\.\*\*\*-01/, /Equipe · Propriedade Real/, /Reativar/]) assert.match(adm, r);
  assert.doesNotMatch(adm, /Só administrador/);
  const dono = await render(farms, false, { ...emp, ...conta('PRODUTOR', [{ id: 8, nome: 'Propriedade Real', papel: 'PROPRIETARIO', permissoes: LER }]) });
  for (const r of [/Editar Propriedade Real/, /Equipe · Propriedade Real/, /Só administrador/, /Reativar/]) assert.match(dono, r);
  for (const r of [/Adicionar propriedade/, /Nova empresa/]) assert.doesNotMatch(dono, r);
  const agro = await render(farms, false, { ...emp, ...conta('AGRONOMO', [{ id: 8, nome: 'Propriedade Real', papel: 'AGRONOMO', permissoes: LER }]) });
  for (const r of [/Editar Propriedade Real/, /Equipe ·/, /Nova empresa/]) assert.doesNotMatch(agro, r);
  assert.match(agro, /Empresa Real/);
});

test('Mercado: previsão do modelo aparece com o aviso de preços simulados', async () => {
  const result = { aviso: 'Preços simulados pela plataforma.', referencias: [{ praca: 'Praça Analítica', data: '2026-11-30', preco: 3.95, var30: 0, var90: null, min: 3.2, max: 4.1, previsto30: 3.75, origem: 'simulado' }], previsao: [{ praca: 'Praça Analítica', horizonte: 7, alvo: '2026-12-07', previsto: 3.8, min: 3.5, max: 4.1, variacao: -3.8 }], modelo: [{ horizonte: 7, mape: 6.3, mapeIngenuo: 7.8, acerto: 0.7, cobertura: 0.9 }] };
  const shown = await render(await screen('Market'), false, { apiMkPrev: { cultura: 'Manga', result } });
  for (const r of [/Preços simulados pela plataforma/, /Praça Analítica/, /R\$ 3,95/, /R\$ 3,50 – R\$ 4,10/, /-3,8%/, /Erro médio 6,3%/, /Acerto da direção 70%/]) assert.match(shown, r);
  assert.match(await render(await screen('Market'), false, { apiMkPrev: { cultura: 'Manga', result: null } }), /Previsões de mercado indisponíveis/);
});

test('Predições: formulário da uva só para quem tem ia:qualidade-uva', async () => {
  const pred = await screen('Predictions');
  assert.match(await render(pred, false, conta('AGRONOMO', [], { permissoesGlobais: ['ia:qualidade-uva'] })), /Qualidade da uva · estimativa do modelo.*não é gravado/);
  assert.doesNotMatch(await render(pred, false, conta('AGRONOMO', [], { permissoesGlobais: [] })), /Qualidade da uva/);
});

test('última temperatura vem da leitura mais recente, não do primeiro talhão', async () => {
  const outro = { ...lote, id: 'L-4', apiId: 4, nome: 'Sem Leitura' };
  const shown = await render(await screen('Overview'), false, { talhoes: [outro, lote], apiLatest: [{ sensor: 'S1', talId: 'L-3', data: '2026-11-30T10:00:00.000Z', temp: 27.5, hum: 62, solo: null }] });
  assert.match(shown, /Última temperatura device_thermostat 27,5/);
  assert.match(shown, /Última umidade humidity_percentage 62/);
});

test('predições sem código nos talhões: risco explica a causa', async () => {
  const shown = await render(await screen('Predictions'), false, { apiPred: { talhoes: [{ codigo: 'T-01', talhaoId: null }], janelas: [], fatores: [], modelo: null, risco: [{ codigo: 'T-01', nivel: 'Alto', motivo: 'x' }] } });
  assert.match(shown, /Risco climático · 7 dias — Talhões sem código cadastrado/);
});

test('backend antigo mostra aviso de versão', async () => {
  const shown = await render((await appModule()).default, false, { user: { id: 1, nome: 'X', tipo: 'ADMIN' }, screen: 'faz' });
  assert.match(shown, /versão antiga do controle de acesso/);
});

test('modo API: cabeçalho, menu, notificações e exportação sem dados de demonstração', async () => {
  for (const [C, patch] of [[Layout.Header, { screen: 'overview' }], [Layout.Sidebar, {}], [Overlays.Notifications, { notifOpen: true }], [Overlays.ExportDialog, { exportOpen: true }], [Overlays.FarmPicker, { farmModal: true }]]) {
    assert.doesNotMatch(await render(C, false, patch), /há 3 s|Santa Helena|Marcos|kPa|SN-\d/, C.name);
  }
});
