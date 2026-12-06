import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Auth } from './Auth';
import { Accounts, Admin, AdminEvents, AdminMerchants, AdminRules, AdminSettlements, useMerchantApplications } from './Admin';
import { Assistant, Support } from './Support';
import { Dashboard, Journey, Orders, Wallet } from './Resident';
import { Mall } from './Mall';
import { Merchant, MerchantInventory, MerchantOrders, MerchantProducts, MerchantSettlements } from './Merchant';
import { createApi } from './api';
import type { AuthResult, Role, User } from './api';
import { Loading, PageHead, WorkspaceContext, displayName, format, pageNames, rolePages, useResource, useWorkspace } from './shared';
import type { Page } from './shared';
import './workspace.css';

const icons: Record<Page, string> = {
  dashboard: '◫', journey: '↗', mall: '◇', wallet: '▤', orders: '▣',
  merchant: '◫', 'merchant-products': '◇', 'merchant-inventory': '▤', 'merchant-orders': '▣', 'merchant-settlements': '▦',
  admin: '◫', 'admin-merchants': '◇', 'admin-settlements': '▦', 'admin-rules': '⚙', 'admin-events': '▤',
  accounts: '◉', support: '◉', assistant: '✦', profile: '◉',
};
const today = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date());
const roleLabels = { resident: '居民账号', merchant: '商户账号', admin: '管理员账号' };

function makeSession(token: string | null) {
  return { token, controller: new AbortController() };
}

export function App() {
  const [session, setSession] = useState(() => makeSession(sessionStorage.getItem('gg_token')));
  const currentSession = useRef(session);
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(Boolean(session.token));
  const [url, setUrl] = useState(() => new URL(location.href));
  const [visit, setVisit] = useState(0);
  const [applicationFocus, setApplicationFocus] = useState(0);
  const [message, setMessage] = useState('');
  const toastTimer = useRef(0);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const sidebar = useRef<HTMLElement>(null);
  const mobileMenu = useRef<HTMLButtonElement>(null);

  const notify = useCallback((text: string) => {
    if (!text) return;
    window.clearTimeout(toastTimer.current);
    setMessage(text);
    toastTimer.current = window.setTimeout(() => setMessage(''), 3300);
  }, []);

  const go = useCallback((destination: string, replace = false) => {
    if (location.pathname + location.search !== destination) {
      if (replace) history.replaceState(null, '', destination);
      else history.pushState(null, '', destination);
    }
    setUrl(new URL(location.href));
    setSidebarOpen(false);
    setApplicationFocus(0);
  }, []);

  const changeSession = useCallback((result: AuthResult | null, keepDestination = false) => {
    currentSession.current.controller.abort();
    const next = makeSession(result?.access_token ?? null);
    currentSession.current = next;
    setSession(next);
    setUser(result?.user ?? null);
    setChecking(false);
    setSidebarOpen(false);
    window.clearTimeout(toastTimer.current);
    setMessage('');
    if (result) sessionStorage.setItem('gg_token', result.access_token);
    else {
      sessionStorage.removeItem('gg_token');
      if (!keepDestination) go('/login', true);
    }
  }, [go]);
  const api = useMemo(() => createApi(session.token, session.controller.signal, () => changeSession(null, true)), [session, changeSession]);
  const applications = useMerchantApplications(api, user?.role === 'admin');
  const pendingApplications = applications.data?.length ?? 0;

  useEffect(() => {
    if (!checking) return;
    let active = true;
    void api<User>('/me').then(
      account => {
        if (!active || session !== currentSession.current) return;
        setUser(account);
        setChecking(false);
      },
      () => { if (active && session === currentSession.current) changeSession(null, true); },
    );
    return () => { active = false; };
  }, [api, checking, session, changeSession]);

  useEffect(() => {
    const onPopState = () => { setUrl(new URL(location.href)); setSidebarOpen(false); setApplicationFocus(0); };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.clearTimeout(toastTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!sidebarOpen) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.defaultPrevented || event.key !== 'Escape') return;
      const restoreFocus = sidebar.current?.contains(document.activeElement);
      setSidebarOpen(false);
      if (restoreFocus) mobileMenu.current?.focus();
    }
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [sidebarOpen]);

  const allowed = user ? rolePages[user.role] : undefined;
  const destination = url.pathname === '/login' ? url.searchParams.get('next') : url.pathname;
  const page = allowed && ([...allowed, 'profile' as const].find(item => '/' + item === destination) ?? allowed[0]);
  useEffect(() => {
    if (checking) return;
    if (page) {
      if (url.pathname !== '/' + page) go('/' + page, true);
    } else if (url.pathname !== '/login') {
      go('/login?' + new URLSearchParams({ next: url.pathname }), true);
    }
  }, [checking, page, url, go]);

  const navigate = (target: Page) => {
    if (!allowed || (target !== 'profile' && !allowed.includes(target))) return;
    if (target === page) setVisit(value => value + 1);
    go('/' + target);
  };
  const logout = () => changeSession(null);
  const registration = url.searchParams.get('mode') === 'register';
  const requestedRole = url.searchParams.get('role');
  let loginRole: Role = 'resident';
  if (!registration) {
    if (requestedRole === 'merchant' || requestedRole === 'admin') loginRole = requestedRole;
    else if (requestedRole !== 'resident' && destination?.startsWith('/merchant')) loginRole = 'merchant';
    else if (requestedRole !== 'resident' && (destination?.startsWith('/admin') || destination === '/accounts')) loginRole = 'admin';
  }
  const selectLoginRole = (role: Role) => {
    const params = new URLSearchParams({ role });
    if (destination && destination !== '/login') params.set('next', destination);
    go('/login?' + params);
  };
  const guest = !checking && !user;
  return <>
    <div className={guest ? 'app-shell guest' : 'app-shell'}>
      <aside className={sidebarOpen ? 'sidebar open' : 'sidebar'} id="sidebar" ref={sidebar}>
        <a className="brand" href="/">
          <div className="brand-mark" aria-hidden="true">↗</div>
          <div><strong>青行 GreenGo</strong><small>城市绿色出行平台</small></div>
        </a>
        <div className="section-label">工作空间</div>
        <nav className="side-nav" id="nav" aria-label="工作空间">{allowed?.map(item => <button key={item} type="button"
          className={item === page ? 'nav-link active' : 'nav-link'} aria-current={item === page ? 'page' : undefined}
          data-page={item} onClick={() => navigate(item)}><span aria-hidden="true">{icons[item]}</span> {pageNames[item]}</button>)}</nav>
        <div className="sidebar-bottom">
          <div className="eco-illustration"><span>♻</span><b>每一次绿色出行<br />都值得被看见。</b><small>用积分记录低碳生活</small></div>
          <div className="sys-note"><span className="online-dot"></span> 服务已连接</div>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <div className="crumb">
            <button className="hamburger" id="mobile-menu" type="button" aria-controls="sidebar" aria-label="菜单"
              aria-expanded={sidebarOpen} ref={mobileMenu} onClick={event => {
                setSidebarOpen(!sidebarOpen);
                if (!sidebarOpen && event.detail === 0) sidebar.current?.querySelector<HTMLButtonElement>('nav button')?.focus();
              }}>☰</button>
            <a className="crumb-home" href="/">GreenGo</a><span className="slash">/</span><strong id="crumb-title">{page ? pageNames[page] : '登录'}</strong>
          </div>
          <div className="top-right">
            <span className="date" id="today">{today}</span>
            {user && <>
              {user.role === 'admin' && <button className="notification-button" type="button"
                aria-label={pendingApplications ? '商户申请，' + pendingApplications + ' 条待审核' : '查看商户申请'}
                onClick={() => {
                  if (page !== 'admin-merchants') go('/admin-merchants');
                  applications.reload();
                  setApplicationFocus(value => value + 1);
                }}>
                <span className="notification-bell" aria-hidden="true" />
                {pendingApplications > 0 && <span className="notification-count" aria-hidden="true">
                  {pendingApplications > 99 ? '99+' : pendingApplications}
                </span>}
              </button>}
              <button id="profile-trigger" className="profile-trigger" type="button" aria-label="打开个人信息" onClick={() => navigate('profile')}>
                <span className="avatar" aria-hidden="true"><span className="person-icon"></span></span>
                <span className="top-name" id="top-name">{displayName(user)}</span><span className="profile-caret" aria-hidden="true">⌄</span>
              </button>
              <button id="logout" type="button" className="text-button" onClick={logout}>退出</button>
            </>}
          </div>
        </header>
        <div className="content">
          {checking ? <Loading /> : user && page
            ? <WorkspaceContext.Provider value={{ api, user, navigate, logout, notify, visit }}>
              <Workspace page={page} applications={applications} focusApplications={applicationFocus} />
            </WorkspaceContext.Provider>
            : <Auth key={loginRole + registration} role={loginRole} registration={registration} onRoleChange={selectLoginRole}
                api={api} onSession={changeSession} notify={notify} />}
          <footer className="footer">GREEN GO © 2026 · 城市绿色出行积分平台</footer>
        </div>
      </main>
    </div>
    <div id="toast" className={message ? 'toast show' : 'toast'} role="status" aria-live="polite">{message}</div>
  </>;
}

function Workspace({ page, applications, focusApplications }: {
  page: Page; applications: ReturnType<typeof useMerchantApplications>; focusApplications: number;
}) {
  return <div className="page" id={page}>
    {page === 'dashboard' && <Dashboard />}
    <Journey active={page === 'journey'} />
    <Mall active={page === 'mall'} />
    {page === 'wallet' && <Wallet />}
    {page === 'orders' && <Orders />}
    {page === 'merchant' && <Merchant />}
    {page === 'merchant-products' && <MerchantProducts />}
    {page === 'merchant-inventory' && <MerchantInventory />}
    {page === 'merchant-orders' && <MerchantOrders />}
    {page === 'merchant-settlements' && <MerchantSettlements />}
    {page === 'admin' && <Admin pendingApplications={applications.data?.length ?? 0} />}
    {page === 'admin-merchants' && <AdminMerchants applications={applications} focusApplications={focusApplications} />}
    {page === 'admin-settlements' && <AdminSettlements />}
    {page === 'admin-rules' && <AdminRules />}
    {page === 'admin-events' && <AdminEvents />}
    {page === 'accounts' && <Accounts />}
    <Support active={page === 'support'} />
    <Assistant active={page === 'assistant'} />
    {page === 'profile' && <Profile />}
  </div>;
}

function Profile() {
  const { api, navigate, logout } = useWorkspace();
  const profile = useResource(useCallback(() => api<User>('/me'), [api]));
  const user = profile.data;
  if (!user) return <Loading error={profile.error} />;
  const name = displayName(user);
  const home = rolePages[user.role][0];
  const details = [
    ['显示名称', name], ['系统用户名', user.username], ['绑定邮箱', user.email || '未绑定邮箱'],
    ['账号角色', roleLabels[user.role]], ['账号编号', '#' + user.id],
  ];
  return <>
    <PageHead tag="ACCOUNT PROFILE" title="个人信息" description="查看账号身份、登录方式和当前使用状态。" />
    <div className="profile-layout">
      <section className="surface profile-identity-card">
        <div className="profile-identity-main">
          <div className="profile-avatar-large" aria-hidden="true"><span className="person-icon person-icon-large"></span></div>
          <div><div className="eyebrow">GREEN ACCOUNT</div><h2>{name}</h2><p>{roleLabels[user.role]} · 账号 #{user.id}</p></div>
        </div>
        <span className={user.enabled ? 'profile-status' : 'profile-status profile-status-disabled'}><span className="online-dot"></span>
          {user.enabled ? '账号正常' : '账号已停用'}
        </span>
      </section>
      <div className="profile-grid">
        <section className="surface">
          <div className="surface-title"><h3>账号资料</h3><span className="tag">PROFILE</span></div>
          <div className="profile-details">
            {details.map(([label, value]) => <div className="profile-detail" key={label}><span>{label}</span><strong>{value}</strong></div>)}
            {user.role === 'resident' && <div className="profile-detail"><span>当前积分</span><strong className="profile-points">{format(user.balance)} 积分</strong></div>}
          </div>
        </section>
        <section className="surface profile-security-card">
          <div className="surface-title"><h3>登录与安全</h3><span className="tag">SECURITY</span></div>
          <div className="profile-method"><span className="profile-method-icon">{user.email ? '✉' : '🔒'}</span>
            <div><strong>{user.email ? '邮箱验证码登录' : '用户名密码登录'}</strong>
              <p>{user.email ? '验证码单次使用，邮箱验证后即可登录。' : '使用用户名和密码登录，账号数据会持续保存在平台中。'}</p></div>
          </div>
          <hr className="line" />
          <p className="hint">请妥善保管登录邮箱和密码。管理员停用账号后，该账号的旧会话会立即失效。</p>
        </section>
      </div>
      <section className="surface profile-actions-card">
        <div><h3>快捷操作</h3><p className="sub">继续使用青行，查看你的低碳成果。</p></div>
        <div className="profile-actions"><button className="outline" type="button" onClick={() => navigate(home)}>返回{pageNames[home]}</button>
          <button className="primary" type="button" onClick={logout}>退出登录</button></div>
      </section>
    </div>
  </>;
}
