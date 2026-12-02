// Regras de sessão e perfil. A permissão de verdade é validada no backend;
// aqui o perfil só decide o que a interface mostra.

export const EXPIRED_MSG = 'Sua sessão expirou. Entre novamente.';

const LABELS = { ADMIN: 'Administrador', PROPRIETARIO: 'Proprietário', PRODUTOR: 'Produtor', AGRONOMO: 'Agrônomo', COMUM: 'Aguardando classificação', VISITANTE: 'Visitante' };
export const roleLabel = tipo => LABELS[tipo] || tipo;

// Mantido para a demonstração e para backends antigos: só ADMIN vira administrador.
export const roleFromTipo = tipo => (tipo === 'ADMIN' ? 'admin' : 'comum');

const ALL = ['overview', 'mapa', 'mon', 'faz', 'tal', 'col', 'ia', 'eq', 'al', 'mk', 'adm'];
const filled = v => Object.fromEntries(ALL.map(k => [k, v]));
const NO_CAPS = { alertsResolver: false };

/**
 * Telas liberadas para a conta na propriedade selecionada.
 * acc: 0 = sem acesso, 1 = consulta, 2 = pode alterar. state: ok | sem-vinculo | pendente | legado.
 * Usa só o que /auth/me devolveu: nada é concedido por suposição.
 */
export function accessFor(user, farmId) {
  if (!user) return { state: 'pendente', acc: filled(0), caps: NO_CAPS, papel: null };
  // backend antigo: /auth/me sem acessoGlobal. Mantém o acesso que essa versão já dava
  if (user.acessoGlobal === undefined) {
    const admin = user.tipo === 'ADMIN';
    return { state: 'legado', acc: { ...filled(admin ? 2 : 1), adm: admin ? 2 : 0 }, caps: { alertsResolver: admin }, papel: null };
  }
  if (user.acessoGlobal) return { state: 'ok', acc: filled(2), caps: { alertsResolver: true }, papel: null };
  if (isVisitor(user)) return visitorAccess(user, farmId);
  if (user.tipo === 'COMUM') return { state: 'pendente', acc: filled(0), caps: NO_CAPS, papel: null };

  const global = new Set(user.permissoesGlobais || []);
  const link = (user.propriedades || []).find(p => p.id === farmId);
  const can = new Set(link ? link.permissoes || [] : []);
  const level = (read, write) => (write && can.has(write) ? 2 : can.has(read) ? 1 : 0);
  const acc = {
    overview: level('dashboard:consultar'),
    mapa: level('lotes:consultar'),
    mon: level('readings:consultar'),
    // culturas e propriedades vinculadas são consultáveis sem a propriedade selecionada
    faz: global.has('culturas:consultar') || (user.propriedades || []).length ? 1 : 0,
    tal: level('lotes:consultar', 'lotes:editar'),
    col: level('lotes:consultar'),
    ia: global.has('predicoes:consultar') || can.has('predicoes:consultar') ? 1 : 0,
    eq: level('devices:consultar', 'devices:editar'),
    al: level('alerts:consultar', 'alerts:visualizar'),
    mk: global.has('mercado:consultar') ? 1 : 0,
    adm: 0
  };
  return { state: (user.propriedades || []).length ? 'ok' : 'sem-vinculo', acc, caps: { alertsResolver: can.has('alerts:resolver') }, papel: link ? link.papel : null };
}

export const isAdmin = user => !!(user && user.acessoGlobal);
/** Acesso visitante: JWT temporário, somente leitura, só nas propriedades que o backend liberou. */
export const isVisitor = user => !!(user && user.visitante);

// O backend nega ao visitante alertas, IoT (equipamentos), equipe, empresas, cadastros e administração.
// A interface também nunca oferece edição, mesmo que alguma permissão de escrita apareça.
function visitorAccess(user, farmId) {
  const link = (user.propriedades || []).find(p => p.id === farmId);
  const can = new Set(link ? link.permissoes || [] : []);
  const read = perm => (can.has(perm) ? 1 : 0);
  const acc = {
    ...filled(0),
    overview: read('dashboard:consultar'),
    mapa: read('lotes:consultar'),
    mon: read('readings:consultar'),
    faz: (user.propriedades || []).length ? 1 : 0,
    tal: read('lotes:consultar'),
    col: read('lotes:consultar'),
    // predições e previsão de mercado são publicações liberadas ao visitante pelo contrato
    ia: 1,
    mk: 1
  };
  return { state: (user.propriedades || []).length ? 'ok' : 'sem-vinculo', acc, caps: NO_CAPS, papel: 'VISITANTE', visitor: true };
}
/** ADMIN ou papel PROPRIETARIO ativo na propriedade: pode editá-la e gerenciar a equipe. */
export const canManageTeam = (user, farmId) => isAdmin(user) || !!(user && (user.propriedades || []).some(p => p.id === farmId && p.papel === 'PROPRIETARIO'));

export const signedIn = user => ({ logged: true, role: roleFromTipo(user.tipo), user, loginErr: '', apiError: '' });

export const signedOut = (loginErr = '') => ({ logged: false, role: 'comum', user: null, loggingIn: false, restoring: false, loginPwd: '', loginErr, apiError: '' });

/** Login seguido de /auth/me: as telas só são liberadas com o perfil completo. */
export async function signIn(api, email, senha) {
  await api.auth.login(email, senha);
  try {
    const user = await api.auth.me();
    if (!user) throw new Error('Resposta de /auth/me vazia.');
    return signedIn(user);
  } catch (e) {
    api.auth.discard();
    throw new Error('Não foi possível carregar o perfil da conta. ' + (e.message || ''));
  }
}

/** Acesso visitante: emite o token temporário e confirma o perfil em /auth/me antes de liberar as telas. */
export async function signInVisitor(api) {
  const { expiresIn } = await api.auth.visitor();
  let user;
  try {
    user = await api.auth.me();
  } catch (e) {
    api.auth.discard();
    throw new Error('Não foi possível carregar o acesso de visitante. ' + (e.message || ''));
  }
  if (!isVisitor(user)) {
    api.auth.discard();
    throw new Error('O servidor não confirmou o acesso de visitante.');
  }
  return { ...signedIn(user), expiresIn };
}

/** Valida o token salvo. null = não havia sessão; senão, o trecho de estado a aplicar. */
export function restoreSession(api) {
  if (!api.auth.token) return Promise.resolve(null);
  return api.auth.me().then(
    user => (user ? { ...signedIn(user), restoring: false } : signedOut('Não foi possível validar a sessão.')),
    err => signedOut(err.status === 401 ? EXPIRED_MSG : 'Não foi possível validar a sessão. ' + err.message + ' Recarregue a página para tentar de novo.')
  );
}

export const loginEmailValue = (typed, demoEmail, isMock) => typed ?? (isMock ? demoEmail : '');
