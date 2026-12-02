// Estado inicial dos cadastros e aplicação do catálogo vindo da API.
import * as D from '../data/mock.js';

/** No modo API tudo começa vazio: dado de demonstração nunca preenche lacuna de dado real. */
export const initialData = isMock => ({ apiSensors: null, apiLatest: null, apiAlerts: null, apiHist: null, apiResumo: null, apiIndicadores: null, apiEmpresas: null, apiEquipe: null, apiMkPrev: null, apiPred: null, apiVigor: null, apiMercado: null, apiMercadoResumo: null, apiUsers: null, ...(isMock
  ? { talhoes: D.TALHOES, sensors: D.buildMockSensors(D.TALHOES), fazendas: D.FARMS, produtores: D.PRODUTORES, culturas: D.CULTURAS, usuarios: D.USUARIOS, mercadoRegs: D.MERCADO, sel: 'T-02', monT: 'T-02' }
  : { talhoes: [], sensors: [], fazendas: [], produtores: [], culturas: [], usuarios: [], mercadoRegs: [], sel: null, monT: null }) });

/** Mantém a propriedade e o talhão escolhidos quando ainda existem. */
export function catalogPatch({ fazendas, talhoes }, s) {
  const currentId = s.fazendas?.[s.farm]?.id;
  const farm = Math.max(0, fazendas.findIndex(f => f.id === currentId));
  const own = talhoes.filter(t => t.farmId === fazendas[farm]?.id);
  const pick = id => (own.some(t => t.id === id) ? id : own[0]?.id ?? null);
  return { fazendas, talhoes, farm, alertFarm: farm, sel: pick(s.sel), monT: pick(s.monT), catalog: 'ok' };
}
