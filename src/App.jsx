import { useEffect } from 'react';
import { useApp } from './state/store.jsx';
import { Sidebar, Header, MobileNav } from './components/layout/Layout.jsx';
import { FormModal, FarmPicker, Notifications, ExportDialog, LogoutDialog, Toast } from './components/overlays/Overlays.jsx';
import { Icon } from './components/ui/index.jsx';
import Login from './screens/Login.jsx';
import Overview from './screens/Overview.jsx';
import MapScreen from './screens/MapScreen.jsx';
import Monitor from './screens/Monitor.jsx';
import Farms from './screens/Farms.jsx';
import Fields from './screens/Fields.jsx';
import Harvest from './screens/Harvest.jsx';
import Predictions from './screens/Predictions.jsx';
import Equipment from './screens/Equipment.jsx';
import Alerts from './screens/Alerts.jsx';
import Market from './screens/Market.jsx';
import Admin from './screens/Admin.jsx';

const SCREENS = { overview: Overview, mapa: MapScreen, mon: Monitor, faz: Farms, tal: Fields, col: Harvest, ia: Predictions, eq: Equipment, al: Alerts, mk: Market, adm: Admin };

export default function App() {
  const { S, M, set } = useApp();

  // perfil sem acesso à tela atual volta para a primeira tela liberada
  // (espera o catálogo: antes dele nenhuma propriedade está selecionada e o acesso por propriedade ainda é zero)
  useEffect(() => {
    if (S.logged && S.catalog !== 'loading' && !M.acc[S.screen] && M.nav[0] && M.nav[0][0] !== S.screen) set({ screen: M.nav[0][0] });
  }, [S.logged, S.catalog, S.screen, M.acc, M.nav, set]);

  // rola para o topo ao trocar de tela
  useEffect(() => { window.scrollTo(0, 0); }, [S.screen]);

  if (!S.logged) return <><Login /><Toast /></>;

  const Screen = SCREENS[S.screen] || Overview;
  const isMap = S.screen === 'mapa';

  return (
    <div className="app">
      <Sidebar />
      <main className="main">
        {!isMap && M.access.state !== 'pendente' && <Header />}
        <div className={'content' + (isMap ? ' flush' : '')}>
          {S.apiError && (
            <div className="notice err" style={isMap ? { margin: 12 } : undefined}>
              <Icon n="cloud_off" /><span style={{ flex: 1 }}>{S.apiError}</span>
              <button className="btn-link" style={{ color: '#B3321F' }} onClick={() => set({ apiError: '' })}>Fechar</button>
            </div>
          )}
          {M.access.visitor && (
            <div className="notice info">
              <Icon n="visibility" /><span style={{ flex: 1 }}>Você está como <b>visitante</b>: consulta somente leitura das fazendas de demonstração. Alertas, equipamentos e cadastros não ficam disponíveis.</span>
              <button className="btn-link" onClick={() => set({ logoutAsk: true })}>Sair</button>
            </div>
          )}
          {M.access.state === 'legado' && <div className="notice warn"><Icon n="info" />O backend publicado usa uma versão antiga do controle de acesso. As permissões por propriedade ainda não se aplicam.</div>}
          {M.access.state === 'sem-vinculo' && <div className="notice warn"><Icon n="info" />Sua conta não está vinculada a nenhuma propriedade. Peça a um administrador ou ao proprietário que inclua você na equipe.</div>}
          {M.access.state === 'pendente'
            ? <div className="state-screen"><div className="card">
                <Icon n="hourglass_top" className="ic" />
                <b style={{ fontSize: 17, fontWeight: 600 }}>Aguardando classificação</b>
                <span style={{ fontSize: 13.5, color: 'var(--ink2)', lineHeight: 1.5 }}>Sua conta está aguardando classificação por um administrador. Assim que o perfil for definido, entre novamente.</span>
                <button className="btn btn-dark" onClick={() => set({ logoutAsk: true })}><Icon n="logout" size={17} />Sair da conta</button>
              </div></div>
            : M.acc[S.screen] ? <Screen />
              : S.catalog === 'loading' ? <div className="card"><div className="empty">Carregando…</div></div>
              : <div className="card"><div className="empty">Você não tem acesso a esta tela na propriedade selecionada.</div></div>}
        </div>
      </main>
      <MobileNav />
      <FarmPicker />
      <Notifications />
      <ExportDialog />
      <LogoutDialog />
      <FormModal />
      <Toast />
    </div>
  );
}
