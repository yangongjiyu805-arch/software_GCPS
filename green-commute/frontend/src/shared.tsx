import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, FormEvent, InputHTMLAttributes, ReactNode } from 'react';
import { errorMessage } from './api';
import type { Api, Role, User } from './api';

export const pageNames = {
  dashboard: '我的概览', journey: '记录出行', mall: '积分商城', wallet: '积分账本', orders: '我的兑换',
  merchant: '商户概览', 'merchant-products': '商品管理', 'merchant-inventory': '库存管理',
  'merchant-orders': '订单核销', 'merchant-settlements': '积分结算',
  admin: '运营总览', 'admin-merchants': '商户管理', 'admin-settlements': '积分清算',
  'admin-rules': '排放规则', 'admin-events': '事件队列',
  accounts: '账号管理', profile: '个人信息',
  support: '客服中心', assistant: 'AI 出行助手',
};
export type Page = keyof typeof pageNames;
export const rolePages: Record<Role, readonly Page[]> = {
  resident: ['dashboard', 'journey', 'mall', 'wallet', 'orders', 'support', 'assistant'],
  merchant: ['merchant', 'merchant-products', 'merchant-inventory', 'merchant-orders', 'merchant-settlements', 'support', 'assistant'],
  admin: ['admin', 'admin-merchants', 'admin-settlements', 'admin-rules', 'admin-events', 'accounts', 'support', 'assistant'],
};

interface Workspace {
  api: Api;
  user: User;
  navigate: (page: Page) => void;
  logout: () => void;
  notify: (message: string) => void;
  visit: number;
}

export const WorkspaceContext = createContext<Workspace | null>(null);

export function useWorkspace() {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error('Workspace provider is required');
  return workspace;
}

export function displayName(user: User) {
  return (user.email ? user.email.split('@')[0] : user.display_name) || user.username || '用户';
}

export const format = (number: number) => number.toLocaleString('zh-CN');
export const time = (date: string) => new Date(date).toLocaleString('zh-CN', {
  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});
export const field = (data: FormData, name: string) => String(data.get(name) ?? '');

export function useResource<T>(load: () => Promise<T>, enabled = true) {
  const visit = useContext(WorkspaceContext)?.visit ?? 0;
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ load: typeof load; revision: number; visit: number; data?: T; error?: string }>();
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    void load().then(
      data => { if (current) setResult({ load, revision, visit, data }); },
      error => { if (current) setResult({ load, revision, visit, error: errorMessage(error) }); },
    );
    return () => { current = false; };
  }, [load, revision, visit, enabled]);
  const matches = result?.load === load;
  const loaded = matches && result.revision === revision && result.visit === visit;
  const reload = useCallback(() => setRevision(value => value + 1), []);
  return {
    data: matches ? result.data : undefined,
    error: loaded ? result.error : undefined,
    loading: enabled && !loaded,
    reload,
  };
}

export function PageHead({ tag, title, description, children }: {
  tag: string; title: string; description: string; children?: ReactNode;
}) {
  return <div className="page-head">
    <div><div className="eyebrow">{tag}</div><h1>{title}</h1><p>{description}</p></div>
    {children}
  </div>;
}

export type StatTone = 'emerald' | 'blue' | 'cyan' | 'amber' | 'violet' | 'rose';

export function Stat({ label, value, note, icon, tone }: {
  label: string; value: ReactNode; note: string; icon: string; tone?: StatTone;
}) {
  return <div className={tone ? 'stat-card tone-' + tone : 'stat-card'}>
    <div className="stat-top"><span className="stat-title">{label}</span><span className="stat-icon" aria-hidden="true">{icon}</span></div>
    <div className="stat-value">{value}</div><div className="stat-caption">{note}</div>
  </div>;
}

export function Status({ pending, children }: { pending?: boolean; children: ReactNode }) {
  return <span className={pending ? 'status pending' : 'status'}>{children}</span>;
}

export function Loading({ error }: { error?: string }) {
  return error ? <p className="form-error" role="alert">{error}</p> : <p className="empty" role="status">正在加载…</p>;
}

export function Table({ columns, empty, children }: { columns: string[]; empty?: string; children: ReactNode }) {
  return <div className="table-scroll"><table className="table">
    <thead><tr>{columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
    <tbody>{empty ? <tr><td colSpan={columns.length} className="empty">{empty}</td></tr> : children}</tbody>
  </table></div>;
}

export function Filter<T extends string | number>({ value, options, onChange }: {
  value: T; options: { value: T; label: string }[]; onChange: (value: T) => void;
}) {
  return <div className="filters">{options.map(option => <button key={option.value} type="button"
    className={option.value === value ? 'filter active' : 'filter'} aria-pressed={option.value === value}
    onClick={() => onChange(option.value)}>{option.label}</button>)}</div>;
}

export function ActionButton({ run, busyText, children, ...props }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> & {
  run: () => Promise<void>; busyText?: string;
}) {
  const { notify } = useWorkspace();
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  async function perform() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try { await run(); }
    catch (error) { notify(errorMessage(error)); }
    finally { running.current = false; setBusy(false); }
  }
  return <button type="button" {...props} disabled={busy || props.disabled} onClick={perform}>
    {busy && busyText ? busyText : children}
  </button>;
}

export function Modal({ title, onDismiss, busy, children }: {
  title: string; onDismiss: () => void; busy?: boolean; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  return <dialog ref={ref} className="form-dialog" aria-label={title}
    onCancel={event => { event.preventDefault(); if (!busy) onDismiss(); }}>
    <div className="dialog-title"><h2>{title}</h2><button type="button" className="text-button" aria-label="关闭"
      disabled={busy} onClick={onDismiss}>×</button></div>
    {children}
  </dialog>;
}

export function UsernameInput({ id, defaultValue, autoComplete = 'username' }: {
  id: string; defaultValue?: string; autoComplete?: string;
}) {
  const hint = '使用 3–48 个字符，只能包含英文字母、数字和下划线（_）。';
  return <>
    <input id={id} name="username" defaultValue={defaultValue} required minLength={3} maxLength={48}
      pattern="[a-zA-Z0-9_]+" autoComplete={autoComplete} aria-describedby={id + '-hint'} title={hint} />
    <p className="hint username-hint" id={id + '-hint'}>{hint}</p>
  </>;
}

export function PasswordInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [visible, setVisible] = useState(false);
  return <div className="password-input">
    <input {...props} type={visible ? 'text' : 'password'} />
    <button type="button" className="outline" disabled={props.disabled} onClick={() => setVisible(value => !value)}>
      {visible ? '隐藏密码' : '显示密码'}
    </button>
  </div>;
}

export function FormDialog<T>({ title, submitLabel = '保存', onDismiss, save, onSaved, children }: {
  title: string; submitLabel?: string; onDismiss: () => void; save: (fields: FormData) => Promise<T>;
  onSaved: (result: T) => void; children: ReactNode;
}) {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await save(new FormData(event.currentTarget));
      onDismiss();
      onSaved(result);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return <Modal title={title} onDismiss={onDismiss} busy={busy}>
    <form className="form-grid" onSubmit={submit}>
      {children}
      {error && <p className="form-error field full" role="alert">{error}</p>}
      <div className="dialog-actions field full">
        <button className="outline" type="button" onClick={onDismiss} disabled={busy}>取消</button>
        <button className="primary" type="submit" disabled={busy}>{submitLabel}</button>
      </div>
    </form>
  </Modal>;
}
