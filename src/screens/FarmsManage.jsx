// Fazendas no modo API: empresas, cadastro de propriedades e equipe por propriedade.
// Segue o visual das listas existentes (avatar, selo de status, cartão tracejado para novo item).
// A interface só mostra as ações; quem decide é o backend.
import { useState } from 'react';
import { useApp } from '../state/store.jsx';
import { Icon, Badge, DataTable, Loader, Unavailable } from '../components/ui/index.jsx';
import { st, stK, ini } from '../lib/format.js';
import { isAdmin, canManageTeam, roleLabel } from '../state/session.js';

// CPF de pessoa física aparece mascarado; CNPJ, completo
const doc = d => (String(d).length === 11 ? '***.' + d.slice(3, 6) + '.***-' + d.slice(9) : d);
const status = v => { const c = st(stK(v || '')); return <Badge bg={c[0]} fg={c[1]}>{v ? v.charAt(0).toUpperCase() + v.slice(1) : '—'}</Badge>; };

const farmForm = f => ({ empresaId: f.empresaId != null ? String(f.empresaId) : '', nome: f.nome || '', mun: f.mun || '', uf: f.uf || '', lat: f.lat != null ? String(f.lat) : '', lng: f.lng != null ? String(f.lng) : '', area: String(f.area ?? ''), status: f.status || '' });

/** Editar a propriedade selecionada: ADMIN ou proprietário dela. */
export function PropertyActions() {
  const { S, M, set } = useApp();
  const farm = S.fazendas[S.farm];
  if (!farm || !canManageTeam(S.user, M.farm.id)) return null;
  const mf = farmForm(farm);
  return <button className="btn btn-ghost" onClick={() => set({ modal: 'propriedade', editId: farm.id, mf, mfInit: mf, modalErr: '' })}><Icon n="edit" size={17} />Editar {farm.nome}</button>;
}

/** Novo cadastro de propriedade: mesmo cartão tracejado da demonstração, só para ADMIN. */
export function AddPropertyTile() {
  const { S, set } = useApp();
  if (!isAdmin(S.user)) return null;
  return (
    <button onClick={() => set({ modal: 'propriedade', editId: null, mf: {}, mfInit: null, modalErr: '' })} style={{ minHeight: 190, border: '1.5px dashed #C9CDC2', borderRadius: 18, background: '#FAFAF8', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
      <Icon n="add" size={22} style={{ width: 40, height: 40, borderRadius: 12, background: '#fff', border: '1px solid var(--line)', display: 'grid', placeItems: 'center' }} />Adicionar propriedade
    </button>
  );
}

export function CompaniesCard() {
  const { S, A, set } = useApp();
  const admin = isAdmin(S.user);
  const data = S.apiEmpresas;
  const edit = e => { const mf = { nome: e.nome, fantasia: e.fantasia, doc: e.doc, tel: e.tel, email: e.email, tipo: e.tipo, status: e.status }; set({ modal: 'empresa', editId: e.id, mf, mfInit: mf, modalErr: '' }); };
  return (
    <>
      <Loader load={A.loadEmpresas} when={S.user && S.user.id} />
      {data && !data.loading && !data.rows
        ? <Unavailable>Empresas indisponíveis{data.error ? ': ' + data.error : ': o backend ainda não oferece este serviço.'}</Unavailable>
        : (
          <div className="card clip">
            <div className="card-h pad"><h3 className="ttl">Empresas <span className="cnt">· {data?.rows?.length ?? '—'}</span></h3>{admin && <button className="btn btn-orange" onClick={() => set({ modal: 'empresa', editId: null, mf: {}, mfInit: null, modalErr: '' })}><Icon n="add" />Nova empresa</button>}</div>
            <DataTable minW={720} rows={data?.rows || []} rowKey={r => r.id} empty={!data || data.loading ? 'Carregando…' : 'Nenhuma empresa disponível.'}
              cols={[
                { k: 'nome', label: 'Empresa', w: 'minmax(220px,1.5fr)', main: true, render: e => <span className="person"><span className="av">{ini(e.nome)}</span><span className="nm"><b>{e.nome}</b><small>{e.fantasia || e.email || '—'}</small></span></span> },
                { k: 'doc', label: 'CPF / CNPJ', w: '170px', render: e => <span className="c-muted tnum">{doc(e.doc)}</span> },
                { k: 'tipo', label: 'Tipo', w: '130px', render: e => <span className="c-muted">{e.tipo}</span> },
                { k: 'status', label: 'Status', w: '110px', render: e => status(e.status) },
                ...(admin ? [{ k: 'acao', label: '', w: '80px', render: e => <button className="btn-link" onClick={() => edit(e)}>Editar</button> }] : [])
              ]} />
          </div>
        )}
    </>
  );
}

export function TeamCard() {
  const { S, M, A, api } = useApp();
  const [uid, setUid] = useState('');
  const [papel, setPapel] = useState('PRODUTOR');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const farmId = M.farm.id;
  const admin = isAdmin(S.user);
  if (farmId == null || !canManageTeam(S.user, farmId)) return null;
  const data = S.apiEquipe?.propriedadeId === farmId ? S.apiEquipe : null;
  // proprietário não altera vínculos de proprietário (nem o próprio); só ADMIN
  const editable = m => admin || m.papel !== 'PROPRIETARIO';
  const papeis = admin ? ['PROPRIETARIO', 'PRODUTOR', 'AGRONOMO'] : ['PRODUTOR', 'AGRONOMO'];
  const run = (p, done) => {
    setBusy(true); setErr('');
    p.then(() => { done && done(); A.loadEquipe(farmId); A.refreshMe(); A.showToast('Equipe atualizada.'); }, e => setErr(e.message || 'Não foi possível salvar.')).finally(() => setBusy(false));
  };
  return (
    <div className="card clip">
      <Loader load={() => A.loadEquipe(farmId)} when={farmId} />
      <div className="card-h pad"><div className="tblock"><h3 className="ttl">Equipe <span className="cnt">· {M.farm.nome}</span></h3><span className="sub">Vínculos ativos e inativos desta propriedade</span></div></div>
      <form onSubmit={e => { e.preventDefault(); run(api.equipe.add(farmId, uid, papel), () => setUid('')); }} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end', padding: '0 20px 16px' }}>
        <label className="field" style={{ flex: '1 1 160px' }}>ID da conta<input value={uid} onChange={e => setUid(e.target.value)} placeholder="Ex.: 12" inputMode="numeric" autoComplete="off" /></label>
        <label className="field" style={{ flex: '1 1 200px' }}>Papel nesta propriedade<select value={papel} onChange={e => setPapel(e.target.value)}>{papeis.map(p => <option key={p} value={p}>{roleLabel(p)}</option>)}</select></label>
        <button className="btn btn-orange" disabled={busy || !uid} style={{ height: 41, flex: 'none' }}><Icon n="person_add" />Adicionar</button>
      </form>
      {err && <div className="notice err" style={{ margin: '0 20px 14px' }}><Icon n="error" />{err}</div>}
      {data && !data.loading && !data.rows
        ? <span className="empty">Equipe indisponível{data.error ? ': ' + data.error : '.'}</span>
        : <DataTable minW={680} rows={data?.rows || []} rowKey={r => r.id} empty={data?.loading || !data ? 'Carregando…' : 'Nenhum vínculo nesta propriedade.'}
            cols={[
              { k: 'nome', label: 'Pessoa', w: 'minmax(200px,1.4fr)', main: true, render: m => <span className="person" style={{ opacity: m.ativo ? 1 : 0.6 }}><span className="av">{ini(m.nome)}</span><span className="nm"><b>{m.nome}</b><small>Conta {m.usuarioId}</small></span></span> },
              { k: 'papel', label: 'Papel', w: '170px', render: m => (editable(m) && m.ativo
                ? <select className="mini-select" value={m.papel} disabled={busy} aria-label={'Papel de ' + m.nome} onChange={e => run(api.equipe.update(farmId, m.usuarioId, { papel_vinculo: e.target.value }))}>{[...new Set([m.papel, ...papeis])].map(p => <option key={p} value={p}>{roleLabel(p)}</option>)}</select>
                : <span>{roleLabel(m.papel)}</span>) },
              { k: 'desde', label: 'Desde', w: '110px', render: m => <span className="c-muted">{m.desde}</span> },
              { k: 'status', label: 'Status', w: '100px', render: m => status(m.ativo ? 'ativo' : 'inativo') },
              { k: 'acao', label: '', w: '110px', render: m => (editable(m)
                ? <button className="btn-link" style={m.ativo ? { color: '#B3321F' } : undefined} disabled={busy} onClick={() => run(m.ativo ? api.equipe.remove(farmId, m.usuarioId) : api.equipe.update(farmId, m.usuarioId, { status: 'ativo' }))}>{m.ativo ? 'Inativar' : 'Reativar'}</button>
                : <span className="c-muted" style={{ fontSize: 12 }}>Só administrador</span>) }
            ]} />}
    </div>
  );
}
