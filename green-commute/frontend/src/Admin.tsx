import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { Api, User } from './api';
import { settlementLabels } from './models';
import type { MerchantSummary, SettlementStatus, TripMode } from './models';
import { ActionButton, Filter, FormDialog, Loading, PageHead, PasswordInput, Stat, Status, Table, UsernameInput, field, format, time, useResource, useWorkspace } from './shared';
import type { StatTone } from './shared';
import { DonutChart, FunnelBars } from './Charts';

type Settlement = { redemption_id: number; merchant_id: number; points: number; status: SettlementStatus };
type Event = { id: number; kind: string; reference_id: number; state: 'PENDING' | 'DONE'; attempts: number; error: string | null; created_at: string };
type EventState = Event['state'] | 'FAILED';
type Stats = {
  users: number; trips: number; saved_kg: number; issued_points: number; fulfilled_orders: number; refunded_orders: number;
  low_stock_products: number; pending_settlements: number; failed_events: number; pending_events: number; redemptions: number;
};
type Rule = {
  id: number; version: string; name: string; baseline_g_per_km: number; points_per_kg: number;
  mode_g_per_km: Record<TripMode, number>; effective_to: string | null;
};

const eventState = (event: Event): EventState => event.state === 'PENDING' && event.attempts > 0 ? 'FAILED' : event.state;
const eventLabels: Record<EventState, string> = { PENDING: '待处理', FAILED: '失败', DONE: '已完成' };
const statCards: { key: keyof Stats; label: string; note: string; icon: string; tone: StatTone }[] = [
  { key: 'users', label: '注册居民', note: '城市低碳参与者', icon: '◉', tone: 'blue' },
  { key: 'trips', label: '已完成行程', note: '已发放积分的行程', icon: '↗', tone: 'cyan' },
  { key: 'saved_kg', label: '减碳总量', note: '平台累计 CO₂e', icon: '☘', tone: 'emerald' },
  { key: 'issued_points', label: '平台发放积分', note: '历史发放总量', icon: '✳', tone: 'violet' },
  { key: 'fulfilled_orders', label: '已履约订单', note: '商户已完成核销', icon: '✓', tone: 'emerald' },
  { key: 'refunded_orders', label: '已退款订单', note: '用户已完成退款', icon: '↶', tone: 'rose' },
  { key: 'low_stock_products', label: '库存预警', note: '在售商品库存不高于5件', icon: '!', tone: 'amber' },
  { key: 'pending_settlements', label: '待结算', note: '商户待结算订单', icon: '▣', tone: 'amber' },
  { key: 'failed_events', label: '失败事件', note: '需要管理员关注', icon: '⚠', tone: 'rose' },
];

type MerchantApplication = {
  id: number; username: string; display_name: string; contact_name: string; contact: string; created_at: string;
};

export function useMerchantApplications(api: Api, enabled: boolean) {
  const resource = useResource(useCallback(() => api<MerchantApplication[]>('/admin/merchant-applications'), [api]), enabled);
  const { reload } = resource;
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(reload, 30_000);
    return () => window.clearInterval(timer);
  }, [enabled, reload]);
  return resource;
}

type ApplicationsResource = ReturnType<typeof useMerchantApplications>;

export function Admin({ applications, focusApplications }: {
  applications: ApplicationsResource; focusApplications: number;
}) {
  const { api, notify } = useWorkspace();
  const [settlementFilter, setSettlementFilter] = useState<SettlementStatus | 'ALL'>('ALL');
  const [eventFilter, setEventFilter] = useState<EventState | 'ALL'>('ALL');
  const [addMerchant, setAddMerchant] = useState(false);
  const resource = useResource(useCallback(async () => {
    const [stats, settlements, merchants, events] = await Promise.all([
      api<Stats>('/admin/stats'), api<Settlement[]>('/admin/settlements'), api<MerchantSummary[]>('/admin/merchants'), api<Event[]>('/admin/events'),
    ]);
    return { stats, settlements, merchants, events };
  }, [api]));
  if (!resource.data) return <Loading error={resource.error} />;
  const { stats, settlements, merchants, events } = resource.data;
  const shownSettlements = settlements.filter(item => settlementFilter === 'ALL' || item.status === settlementFilter);
  const shownEvents = events.filter(item => eventFilter === 'ALL' || eventState(item) === eventFilter);

  const settledCount = settlements.filter(row => row.status === 'SETTLED').length;
  const pendingSettlementCount = settlements.filter(row => row.status === 'PENDING').length;
  const cancelledSettlementCount = settlements.filter(row => row.status === 'CANCELLED').length;
  const funnelMax = Math.max(stats.trips, stats.redemptions, 1);

  return <>
    <PageHead tag="OPERATIONS CENTER" title="运营管理中心" description="查看全站低碳成果，追踪事件处理与商户积分清算。">
      <ActionButton className="outline" disabled={resource.loading} busyText="处理中…" run={async () => {
        const { processed } = await api<{ processed: number }>('/admin/events/process', 'POST');
        notify('已处理 ' + processed + ' 个事件');
        resource.reload();
      }}>↻ 重试待处理事件 ({stats.pending_events})</ActionButton>
    </PageHead>
    <div className="cards cards-3">{statCards.map(({ key, ...card }) => <Stat key={key} {...card}
      value={format(stats[key]) + (key === 'saved_kg' ? ' kg' : '')} />)}</div>
    <div className="grid-two" style={{ marginBottom: 20 }}>
      <section className="surface">
        <div className="surface-title"><h3>核心业务闭环转化</h3><span className="tag">实时统计</span></div>
        <p className="sub">从绿色行程到商城兑换、核销与清算的链路进展</p>
        <FunnelBars items={[
          { label: '已完成绿色行程', value: stats.trips, percent: (stats.trips / funnelMax) * 100, color: '#06b6d4', detail: format(stats.trips) + ' 次' },
          { label: '产生兑换订单', value: stats.redemptions, percent: (stats.redemptions / funnelMax) * 100, color: '#3b82f6', detail: format(stats.redemptions) + ' 笔' },
          { label: '商户已完成核销', value: stats.fulfilled_orders, percent: (stats.fulfilled_orders / funnelMax) * 100, color: '#10b981', detail: format(stats.fulfilled_orders) + ' 笔' },
          { label: '平台已完成清算', value: settledCount, percent: (settledCount / funnelMax) * 100, color: '#7c3aed', detail: format(settledCount) + ' 笔' },
        ]} />
      </section>
      <section className="surface">
        <div className="surface-title"><h3>商户清算状态分布</h3><span className="tag">共 {format(settlements.length)} 笔</span></div>
        <p className="sub">按清算单当前处理状态统计占比</p>
        <DonutChart
          slices={[
            { key: 'settled', label: '已清算', value: settledCount, color: '#10b981', display: settledCount + ' 笔' },
            { key: 'pending', label: '待清算', value: pendingSettlementCount, color: '#f59e0b', display: pendingSettlementCount + ' 笔' },
            { key: 'cancelled', label: '已取消', value: cancelledSettlementCount, color: '#94a3b8', display: cancelledSettlementCount + ' 笔' },
          ]}
          centerValue={format(settlements.length)}
          centerLabel="清算单总数"
          emptyText="暂无商户清算记录。"
        />
      </section>
    </div>
    <MerchantApplications resource={applications} focusRequest={focusApplications} onApproved={resource.reload} />
    <section className="surface section-gap">
      <div className="surface-title"><h3>商户结算管理</h3><span className="pill">兑换订单 {stats.redemptions} 笔</span></div>
      <p className="sub">商户完成核销后，可标记该订单已结算积分</p>
      <Filter value={settlementFilter} onChange={setSettlementFilter} options={[
        { value: 'ALL', label: '全部（' + settlements.length + '）' },
        ...(Object.keys(settlementLabels) as SettlementStatus[]).map(value => ({
          value, label: settlementLabels[value] + '（' + settlements.filter(row => row.status === value).length + '）',
        })),
      ]} />
      <Table columns={['订单', '商户用户ID', '积分额', '清算状态', '操作']} empty={!shownSettlements.length ? '暂无清算记录' : undefined}>
        {shownSettlements.map(row => <tr key={row.redemption_id}><td>#{row.redemption_id}</td><td>{row.merchant_id}</td><td>{row.points}</td>
          <td><Status pending={row.status === 'PENDING'}>{{ PENDING: '待清算', SETTLED: '已清算', CANCELLED: '已取消' }[row.status]}</Status></td>
          <td>{row.status === 'PENDING' ? <ActionButton className="small-action" disabled={resource.loading} busyText="处理中…" run={async () => {
            await api('/admin/settlements/' + row.redemption_id + '/settle', 'POST');
            notify('清算标记成功');
            resource.reload();
          }}>完成清算</ActionButton> : '—'}</td>
        </tr>)}
      </Table>
    </section>
    <section className="surface section-gap">
      <div className="surface-title"><h3>商户账号</h3><button id="new-merchant" type="button" className="primary" onClick={() => setAddMerchant(true)}>新增商户</button></div>
      <div>{merchants.length ? merchants.map(merchant => <div className="admin-row" key={merchant.id}><div>
        <strong>{merchant.display_name}</strong><small>账号 #{merchant.id} · {merchant.product_count} 件在售商品</small>
      </div></div>) : <p className="empty">暂无商户</p>}</div>
    </section>
    <section className="surface section-gap">
      <div className="surface-title"><h3>事件处理记录</h3><span className="account-note">最近 {events.length} 条</span></div>
      <p className="sub">失败事件会保留错误信息，便于重试前定位原因。</p>
      <Filter value={eventFilter} onChange={setEventFilter} options={[
        { value: 'ALL', label: '全部（' + events.length + '）' },
        ...(Object.keys(eventLabels) as EventState[]).map(value => ({
          value, label: eventLabels[value] + '（' + events.filter(row => eventState(row) === value).length + '）',
        })),
      ]} />
      <Table columns={['事件', '引用编号', '状态', '尝试次数', '错误', '创建时间']} empty={!shownEvents.length ? '暂无事件记录' : undefined}>
        {shownEvents.map(row => <tr key={row.id}><td>{row.kind}</td><td>#{row.reference_id}</td>
          <td><Status pending={eventState(row) !== 'DONE'}>{eventLabels[eventState(row)]}</Status></td>
          <td>{row.attempts}</td><td>{row.error || '—'}</td><td>{time(row.created_at)}</td></tr>)}
      </Table>
    </section>
    <Rules />
    {resource.error && <p className="form-error" role="alert">{resource.error}</p>}
    {addMerchant && <FormDialog title="新增商户" submitLabel="创建商户" onDismiss={() => setAddMerchant(false)}
      save={fields => api('/admin/merchants', 'POST', Object.fromEntries(fields))}
      onSaved={() => { notify('商户账号创建成功'); resource.reload(); }}>
      <UsernameField /><StoreNameField /><PasswordField label="初始密码" />
    </FormDialog>}
  </>;
}

function MerchantApplications({ resource, focusRequest, onApproved }: {
  resource: ApplicationsResource; focusRequest: number; onApproved: () => void;
}) {
  const { api, notify } = useWorkspace();
  const section = useRef<HTMLElement>(null);
  const [reviewing, setReviewing] = useState<number | null>(null);
  const applications = resource.data ?? [];
  useEffect(() => {
    if (!focusRequest) return;
    section.current?.scrollIntoView({ block: 'start' });
    section.current?.focus({ preventScroll: true });
  }, [focusRequest]);
  async function review(id: number, decision: 'APPROVED' | 'REJECTED') {
    setReviewing(id);
    try {
      await api('/admin/merchant-applications/' + id, 'PATCH', { decision });
      notify(decision === 'APPROVED' ? '商户申请已通过，账号已开通' : '商户申请已驳回');
      resource.reload();
      if (decision === 'APPROVED') onApproved();
    } finally {
      setReviewing(null);
    }
  }
  return <section className="surface section-gap" id="merchant-applications" ref={section} tabIndex={-1}
    aria-labelledby="merchant-applications-title">
    <div className="surface-title"><h3 id="merchant-applications-title">商户入驻申请{resource.data ? ' · 待审核 ' + applications.length + ' 条' : ''}</h3>
      <button type="button" className="outline" disabled={resource.loading} onClick={resource.reload}>刷新申请</button></div>
    {resource.error || !resource.data ? <Loading error={resource.error} /> :
      <Table columns={['店铺', '用户名', '联系人', '联系方式', '申请时间', '操作']}
        empty={!applications.length ? '暂无待审核申请' : undefined}>
        {applications.map(row => <tr key={row.id}>
          <td>{row.display_name}</td><td>{row.username}</td><td>{row.contact_name}</td>
          <td>{row.contact}</td><td>{time(row.created_at)}</td>
          <td><div className="filters">
            <ActionButton className="small-action" disabled={reviewing !== null || resource.loading}
              run={() => review(row.id, 'APPROVED')}>同意</ActionButton>
            <ActionButton className="outline" disabled={reviewing !== null || resource.loading}
              run={() => review(row.id, 'REJECTED')}>驳回</ActionButton>
          </div></td>
        </tr>)}
      </Table>}
  </section>;
}

function Rules() {
  const { api, notify } = useWorkspace();
  const [adding, setAdding] = useState(false);
  const resource = useResource(useCallback(() => api<Rule[]>('/admin/rules'), [api]));
  const rates = [
    { mode: 'bus', label: '公交', initial: 70 }, { mode: 'metro', label: '地铁', initial: 40 },
    { mode: 'bike', label: '骑行', initial: 0 }, { mode: 'walk', label: '步行', initial: 0 },
  ] as const;
  return <section id="admin-rules-panel" className="surface section-gap">
    <div className="surface-title"><h3>排放规则管理</h3><button type="button" className="primary" onClick={() => setAdding(true)}>发布新规则</button></div>
    <p className="sub">新规则只影响后续行程，历史行程保留当时的规则快照。</p>
    {resource.error || !resource.data ? <Loading error={resource.error} /> : resource.data.length ? resource.data.map(rule => <div className="admin-row" key={rule.id}>
      <div><strong>{rule.version} · {rule.name}</strong>
        <small>基准 {rule.baseline_g_per_km} g/km · 每公斤 {rule.points_per_kg} 积分 · 公交 {rule.mode_g_per_km.bus} / 地铁 {rule.mode_g_per_km.metro} / 骑行 {rule.mode_g_per_km.bike} / 步行 {rule.mode_g_per_km.walk} g/km</small></div>
      <Status pending={!rule.effective_to}>{rule.effective_to ? '已结束' : '当前生效'}</Status>
    </div>) : <p className="empty">暂无排放规则</p>}
    {adding && <FormDialog title="发布排放规则" submitLabel="发布规则" onDismiss={() => setAdding(false)}
      save={fields => api('/admin/rules', 'POST', {
        version: field(fields, 'version'), name: field(fields, 'name'),
        baseline_g_per_km: Number(field(fields, 'baseline_g_per_km')), points_per_kg: Number(field(fields, 'points_per_kg')),
        mode_g_per_km: Object.fromEntries(rates.map(({ mode }) => [mode, Number(field(fields, mode))])),
      })}
      onSaved={() => { notify('排放规则已发布'); resource.reload(); }}>
      <label className="field">规则版本<input name="version" required maxLength={32} pattern={'[a-zA-Z0-9._\\-]+'} placeholder="例如 2026.2" /></label>
      <label className="field">规则名称<input name="name" required minLength={2} maxLength={120} placeholder="例如 GreenGo 春季规则" /></label>
      <label className="field">基准排放（g/km）<input name="baseline_g_per_km" type="number" min={1} max={1000} defaultValue={180} required /></label>
      <label className="field">每公斤积分<input name="points_per_kg" type="number" min={1} max={100} defaultValue={10} required /></label>
      {rates.map(({ mode, label, initial }) => <label className="field" key={mode}>{label}（g/km）
        <input name={mode} type="number" min={0} max={1000} defaultValue={initial} required />
      </label>)}
    </FormDialog>}
  </section>;
}

function UsernameField({ value }: { value?: string }) {
  return <div className="field">
    <label htmlFor="admin-username">用户名</label>
    <UsernameInput id="admin-username" defaultValue={value} autoComplete="off" />
  </div>;
}
function StoreNameField({ value }: { value?: string }) {
  return <label className="field">商户名称<input name="display_name" defaultValue={value} required maxLength={80} /></label>;
}
function PasswordField({ label }: { label: string }) {
  return <div className="field full">
    <label htmlFor="admin-password">{label}</label>
    <PasswordInput id="admin-password" name="password" required minLength={8} maxLength={128} autoComplete="new-password" />
  </div>;
}

export function Accounts() {
  const { api, notify } = useWorkspace();
  const [query, setQuery] = useState('');
  const [editor, setEditor] = useState<{ type: 'edit' | 'password'; account: User }>();
  const resource = useResource(useCallback(() => api<User[]>('/admin/accounts' + (query ? '?' + query : '')), [api, query]));
  const accounts = resource.data;
  const endpoint = editor && '/admin/accounts/' + editor.account.id;
  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    for (const [key, value] of new FormData(event.currentTarget)) {
      if (typeof value === 'string' && value.trim()) params.set(key, value.trim());
    }
    if (params.toString() === query) resource.reload();
    else setQuery(params.toString());
  }

  return <>
    <PageHead tag="ACCOUNT MANAGEMENT" title="账号管理" description="管理居民和商户的资料、密码、邮箱与启用状态。" />
    <section className="surface">
      <form className="filter-form" id="account-filters" onSubmit={filter} onReset={() => {
        if (query) setQuery('');
        else resource.reload();
      }}>
        <label className="field">角色<select name="role"><option value="">全部</option><option value="resident">居民</option><option value="merchant">商户</option></select></label>
        <label className="field">用户名<input name="username" maxLength={48} placeholder="按用户名搜索" /></label>
        <label className="field">启用状态<select name="enabled"><option value="">全部</option><option value="true">启用</option><option value="false">停用</option></select></label>
        <button type="submit" className="primary">查找</button><button type="reset" className="outline">重置</button>
      </form>
      {!accounts ? <Loading error={resource.error} /> : <Table columns={['用户名', '角色', '商户名称', '邮箱', '状态', '操作']}
        empty={!accounts.length ? '暂无符合条件的账号' : undefined}>
        {accounts.map(account => <tr key={account.id}><td>{account.username}</td>
          <td>{account.role === 'merchant' ? '商户' : '居民'}</td><td>{account.role === 'merchant' ? account.display_name : '—'}</td><td>{account.email || '—'}</td>
          <td><Status pending={!account.enabled}>{account.enabled ? '启用' : '停用'}</Status></td>
          <td><div className="row-actions">
            <button type="button" className="outline" onClick={() => setEditor({ type: 'edit', account })}>编辑</button>
            <button type="button" className="outline" onClick={() => setEditor({ type: 'password', account })}>重置密码</button>
            <ActionButton className="outline" disabled={resource.loading} run={async () => {
              const updated = await api<User>('/admin/accounts/' + account.id, 'PATCH', { enabled: !account.enabled });
              notify(updated.enabled ? '账号已恢复' : '账号已停用');
              resource.reload();
            }}>{account.enabled ? '停用' : '恢复'}</ActionButton>
          </div></td>
        </tr>)}
      </Table>}
    </section>
    {endpoint && editor.type === 'edit' && <FormDialog title="编辑账号" onDismiss={() => setEditor(undefined)}
      save={fields => api(endpoint, 'PATCH', Object.fromEntries(fields))}
      onSaved={() => { notify('账号资料已更新'); resource.reload(); }}>
      <UsernameField value={editor.account.username} />
      {editor.account.role === 'merchant' && <StoreNameField value={editor.account.display_name} />}
    </FormDialog>}
    {endpoint && editor.type === 'password' && <FormDialog title="重置密码" onDismiss={() => setEditor(undefined)}
      save={fields => api(endpoint + '/reset-password', 'POST', Object.fromEntries(fields))}
      onSaved={() => notify('密码已重置，该账号需要重新登录')}>
      <PasswordField label="新密码" />
    </FormDialog>}
  </>;
}
