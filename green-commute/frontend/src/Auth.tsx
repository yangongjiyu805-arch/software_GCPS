import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { errorMessage } from './api';
import type { Api, AuthResult } from './api';

const modes = {
  login: { label: '密码登录', title: '登录青行', tag: 'WELCOME BACK', note: '请输入用户名和密码', path: '/auth/login' },
  register: { label: '密码注册', title: '创建居民账户', tag: 'JOIN GREENGO', note: '注册后可记录出行并兑换积分', path: '/auth/register' },
  'email-register': { label: '邮箱注册', title: '邮箱注册', tag: 'EMAIL REGISTER', note: '输入邮箱，获取验证码后创建居民账户', path: '/auth/email/register' },
  'email-login': { label: '邮箱登录', title: '邮箱登录', tag: 'EMAIL LOGIN', note: '输入已注册邮箱，获取验证码后登录', path: '/auth/email/login' },
};
type AuthMode = keyof typeof modes;

export function Auth({ api, registration, onSession, notify }: {
  api: Api; registration: boolean; onSession: (result: AuthResult) => void; notify: (message: string) => void;
}) {
  const [mode, setMode] = useState<AuthMode>(registration ? 'register' : 'login');
  const [sending, setSending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const email = useRef<HTMLInputElement>(null);
  const active = modes[mode];
  const emailMode = mode === 'email-register' || mode === 'email-login';

  useEffect(() => {
    if (cooldown === 0) return;
    const timer = window.setTimeout(() => setCooldown(value => Math.max(value - 1, 0)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const result = await api<AuthResult>(active.path, 'POST', Object.fromEntries(new FormData(event.currentTarget)));
      onSession(result);
      const name = result.user.email?.split('@')[0] || result.user.display_name || result.user.username;
      notify({ login: '欢迎回来，' + name, register: '注册成功', 'email-register': '邮箱注册成功', 'email-login': '邮箱登录成功' }[mode]);
    } catch (error) {
      notify(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  async function sendCode() {
    const address = email.current;
    if (!address?.value.trim()) {
      notify('请先填写邮箱');
      return;
    }
    if (!address.reportValidity() || sending || cooldown > 0) return;
    setSending(true);
    try {
      const { cooldown } = await api<{ cooldown: number }>('/auth/email/send-code', 'POST', { email: address.value.trim() });
      setCooldown(cooldown || 60);
      notify('验证码已发送，请查收或查看服务端控制台');
    } catch (error) {
      notify(errorMessage(error));
    } finally {
      setSending(false);
    }
  }

  return <section className="login-page" id="login-page">
    <div className="login-copy">
      <div className="eyebrow">GREEN MOBILITY REWARDS</div>
      <h1>让每一段路程，<br /><span>都为城市添一抹绿。</span></h1>
      <p>记录低碳出行，查看减排估算，获得绿色积分并兑换商城商品。</p>
      <div className="mini-feature"><span>◉ 可核对的减排估算</span><span>◉ 可追溯积分账本</span><span>◉ 商户运营清算</span></div>
    </div>
    <div className="login-card">
      <div className="card-heading">
        <div><div className="eyebrow">{active.tag}</div><h2>{active.title}</h2><p>{active.note}</p></div>
        <div className="login-leaf" aria-hidden="true">✳</div>
      </div>
      <div className="auth-tabs">{(Object.keys(modes) as AuthMode[]).map(key => <button
        key={key} type="button" className={mode === key ? 'auth-tab active' : 'auth-tab'}
        aria-pressed={mode === key} disabled={submitting} onClick={() => setMode(key)}>{modes[key].label}</button>)}</div>
      <form id="login-form" autoComplete="off" hidden={mode !== 'login'} onSubmit={submit}>
        <label htmlFor="username">用户名</label><input id="username" name="username" required />
        <label htmlFor="password">密码</label><input id="password" name="password" type="password" required />
        <button type="submit" className="primary block" disabled={submitting}>登录系统 <span>↗</span></button>
      </form>
      <form id="register-form" hidden={mode !== 'register'} onSubmit={submit}>
        <label htmlFor="register-username">用户名</label>
        <input id="register-username" name="username" autoComplete="username" pattern="[a-zA-Z0-9_]+" minLength={3} maxLength={48} required />
        <label htmlFor="register-password">密码</label>
        <input id="register-password" name="password" autoComplete="new-password" type="password" minLength={8} maxLength={128} required />
        <button type="submit" className="primary block" disabled={submitting}>创建居民账户 <span>↗</span></button>
      </form>
      <form id="email-form" hidden={!emailMode} autoComplete="off" onSubmit={submit}>
        <label htmlFor="email-address">邮箱</label>
        <input id="email-address" ref={email} name="email" type="email" autoComplete="email" placeholder="you@example.com" required />
        <label htmlFor="email-code">验证码</label>
        <div className="code-row">
          <input id="email-code" name="code" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} placeholder="6 位数字" required />
          <button type="button" className="outline" id="send-email-code" disabled={sending || cooldown > 0} onClick={sendCode}>
            {cooldown > 0 ? cooldown + 's 后重发' : '获取验证码'}
          </button>
        </div>
        <button type="submit" className="primary block" id="email-submit" disabled={submitting}>{active.label} <span>↗</span></button>
        <p className="hint">验证码默认打印在服务端控制台，配置 SMTP 后才会发送到邮箱。
          {mode === 'email-register' ? '注册成功后可使用邮箱登录。' : '未注册邮箱请先选择“邮箱注册”。'}
        </p>
      </form>
    </div>
  </section>;
}
