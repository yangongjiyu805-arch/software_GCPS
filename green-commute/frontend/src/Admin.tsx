import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { Api, User } from './api';
import { settlementLabels } from './models';
import type { MerchantSummary, SettlementStatus, TripMode } from './models';
import { ActionButton, Filter, FormDialog, Loading, PageHead, PasswordInput, Stat, Status, Table, UsernameInput, field, format, time, useResource, useWorkspace } from './shared';
import { ColumnBarChart, DonutChart, FunnelBars, MultiAreaChart, RatioStrip } from './Charts';

type Settlement = { redemption_id: number; merchant_id: number; points: number; status: SettlementStatus };
type Event = { id: number; kind: string; reference_id: number; state: 'PENDING' | 'DONE'; attempts: number; error: string | null; created_at: string };
type EventState = Event['state'] | 'FAILED';
type Stats = {
  users: number; trips: number; saved_kg: number; issued_points: number; fulfilled_orders: number; refunded_orders: number;
  low_stock_products: number; pending_settlements: number; failed_events: number; pending_events: number; redemptions: number;
};
type Analytics = {
  daily_trend: { date: string; trips: number; saved_kg: number; points: number; redemptions: number }[];
  mode_breakdown: { mode: TripMode; label: string; trips: number; distance_km: number; saved_kg: number }[];
  category_distribution: { category: string; products: number; stock: number }[];
  total_distance_km: number;
  active_products: number;
};
type Rule = {
  id: number; version: string; name: string; baseline_g_per_km: number; points_per_kg: number;
  mode_g_per_km: Record<TripMode, number>; effective_to: string | null;
};

const eventState = (event: Event): EventState => event.state === 'PENDING' && event.attempts > 0 ? 'FAILED' : event.state;
const eventLabels: Record<EventState, string> = { PENDING: '待处理', FAILED: '失败', DONE: '已完成' };
const modeColors: Record<TripMode, string> = { bus: '#06b6d4', metro: '#3b82f6', bike: '#10b981', walk: '#f59e0b' };
const barPalette = ['#059669', '#0ea5e9', '#2563eb', '#6366f1', '#8b5cf6', '#06b6d4', '#10b981', '#f59e0b', '#ec4899'];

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

export function Admin({ pendingApplications }: { pendingApplications: number }) {
  const { api, navigate, notify } = useWorkspace();
  const [trendMetric, setTrendMetric] = useState<'points' | 'trips'>('points');
  const resource = useResource(useCallback(async () => {
    const [stats, analytics, settlements, merchants, events] = await Promise.all([
      api<Stats>('/admin/stats'),
      api<Analytics>('/admin/analytics'),
      api<Settlement[]>('/admin/settlements'),
      api<MerchantSummary[]>('/admin/merchants'),
      api<Event[]>('/admin/events'),
    ]);
    return { stats, analytics, settlements, merchants, events };
  }, [api]));
  if (!resource.data) return <Loading error={resource.error} />;
  const { stats, analytics, settlements, merchants, events } = resource.data;

  const settledCount = settlements.filter(row => row.status === 'SETTLED').length;
  const pendingSettlementCount = settlements.filter(row => row.status === 'PENDING').length;
  const cancelledSettlementCount = settlements.filter(row => row.status === 'CANCELLED').length;
  const doneEvents = events.filter(row => eventState(row) === 'DONE').length;
  const pendingOutbox = events.filter(row => eventState(row) === 'PENDING').length;
  const failedOutbox = events.filter(row => eventState(row) === 'FAILED').length;
  const funnelMax = Math.max(stats.trips, stats.redemptions, 1);

  const miniMetrics: { label: string; value: string; note: string; accent: string }[] = [
    { label: '在售商品', value: format(analytics.active_products), note: merchants.length + ' 家合作商户', accent: '#2563eb' },
    { label: '已履约订单', value: format(stats.fulfilled_orders), note: '商户已完成核销', accent: '#059669' },
    { label: '待结算订单', value: format(stats.pending_settlements), note: '待管理员清算', accent: '#d97706' },
    { label: '库存预警', value: format(stats.low_stock_products), note: '库存 ≤ 5 件', accent: '#f59e0b' },
    { label: '已退款订单', value: format(stats.refunded_orders), note: '用户退回积分', accent: '#e11d48' },
    { label: '失败事件', value: format(stats.failed_events), note: '待处理 ' + stats.pending_events + ' 条', accent: stats.failed_events > 0 ? '#e11d48' : '#0891b2' },
  ];

  const trendData = analytics.daily_trend.map(day => ({
    label: day.date,
    primary: trendMetric === 'points' ? day.points : day.trips,
    secondary: trendMetric === 'points' ? Math.round(day.saved_kg) : day.redemptions,
  }));

  const modeSlices = analytics.mode_breakdown.map(item => ({
    key: item.mode,
    label: item.label,
    value: item.saved_kg,
    color: modeColors[item.mode],
    display: item.saved_kg.toFixed(1) + ' kg · ' + item.trips + '次',
  }));

  const categoryBars = analytics.category_distribution.slice(0, 9).map((item, idx) => ({
    key: item.category,
    label: item.category,
    value: item.products,
    sub: '总库存 ' + format(item.stock),
    color: barPalette[idx % barPalette.length],
  }));

  return <>
    <PageHead tag="OPERATIONS CENTER" title="运营总览" description="全站碳减排态势、商城供给结构、订单闭环与清算运行总览。">
      <ActionButton className="outline" disabled={resource.loading} busyText="处理中…" run={async () => {
        const { processed } = await api<{ processed: number }>('/admin/events/process', 'POST');
        notify('已处理 ' + processed + ' 个事件');
        resource.reload();
      }}>↻ 重试待处理事件 ({stats.pending_events})</ActionButton>
    </PageHead>

    <div className="admin-bento-top">
      <section className="admin-command-card">
        <div className="admin-command-head">
          <span className="eyebrow">CARBON IMPACT OVERVIEW</span>
          <span className="admin-live-tag"><span className="online-dot" />实时聚合</span>
        </div>
        <div className="admin-command-value">
          <strong>{format(stats.saved_kg)}</strong><span>kg CO₂e</span>
        </div>
        <p className="admin-command-sub">平台累计绿色减碳总量 · 覆盖 {format(analytics.total_distance_km)} km 绿色里程</p>
        <div className="admin-command-metrics">
          <div><span>注册居民</span><b>{format(stats.users)}</b></div>
          <div><span>已完成行程</span><b>{format(stats.trips)}</b></div>
          <div><span>平台发放积分</span><b>{format(stats.issued_points)}</b></div>
        </div>
      </section>

      <div className="admin-mini-grid">
        {miniMetrics.map(item => <div className="admin-mini-card" key={item.label} style={{ borderTopColor: item.accent }}>
          <span className="admin-mini-label">{item.label}</span>
          <strong className="admin-mini-val">{item.value}</strong>
          <small className="admin-mini-note">{item.note}</small>
        </div>)}
      </div>
    </div>

    <div className="admin-bento-charts">
      <section className="surface">
        <div className="surface-title">
          <div>
            <h3>近 7 天平台活跃趋势</h3>
            <p className="sub" style={{ margin: '4px 0 0' }}>按日追踪碳积分发放与绿色出行增量</p>
          </div>
          <div className="chart-switch" role="group" aria-label="切换趋势指标">
            <button type="button" className={trendMetric === 'points' ? 'chart-tab active' : 'chart-tab'} onClick={() => setTrendMetric('points')}>积分与减碳</button>
            <button type="button" className={trendMetric === 'trips' ? 'chart-tab active' : 'chart-tab'} onClick={() => setTrendMetric('trips')}>行程与兑换</button>
          </div>
        </div>
        <MultiAreaChart
          data={trendData}
          primaryLabel={trendMetric === 'points' ? '发放积分' : '完成行程（次）'}
          secondaryLabel={trendMetric === 'points' ? '减碳量（kg）' : '兑换订单（笔）'}
          primaryColor={trendMetric === 'points' ? '#059669' : '#2563eb'}
          secondaryColor={trendMetric === 'points' ? '#0ea5e9' : '#f59e0b'}
        />
      </section>

      <section className="surface">
        <div className="surface-title"><h3>出行方式减碳占比</h3><span className="tag">共 {format(stats.trips)} 次</span></div>
        <p className="sub">按公交、地铁、骑行、步行统计减碳贡献</p>
        <DonutChart
          slices={modeSlices}
          centerValue={stats.saved_kg.toFixed(1)}
          centerLabel="累计 kg"
          emptyText="暂无已到账绿色行程数据。"
        />
      </section>
    </div>

    <div className="admin-bento-triple">
      <section className="surface">
        <div className="surface-title"><h3>商城品类供给分布</h3><span className="tag">{analytics.category_distribution.length} 个品类</span></div>
        <p className="sub">各品类当前在售商品数量分布</p>
        <ColumnBarChart data={categoryBars} unit=" 件" />
      </section>

      <section className="surface">
        <div className="surface-title"><h3>核心业务闭环转化</h3><span className="tag">全链路</span></div>
        <p className="sub">行程 → 兑换 → 核销 → 清算各节点流转</p>
        <FunnelBars items={[
          { label: '已完成绿色行程', value: stats.trips, percent: (stats.trips / funnelMax) * 100, color: '#06b6d4', detail: format(stats.trips) + ' 次' },
          { label: '产生兑换订单', value: stats.redemptions, percent: (stats.redemptions / funnelMax) * 100, color: '#3b82f6', detail: format(stats.redemptions) + ' 笔' },
          { label: '商户已完成核销', value: stats.fulfilled_orders, percent: (stats.fulfilled_orders / funnelMax) * 100, color: '#10b981', detail: format(stats.fulfilled_orders) + ' 笔' },
          { label: '平台已完成清算', value: settledCount, percent: (settledCount / funnelMax) * 100, color: '#7c3aed', detail: format(settledCount) + ' 笔' },
        ]} />
      </section>

      <section className="surface">
        <div className="surface-title"><h3>清算与事件健康度</h3><span className="tag">共 {format(settlements.length)} 笔</span></div>
        <p className="sub">商户清算状态占比与异步事件处理概况</p>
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
        {events.length > 0 && <>
          <hr className="line" />
          <RatioStrip items={[
            { key: 'done', label: '事件已完成', value: doneEvents, color: '#10b981', display: doneEvents + ' 条' },
            { key: 'pending', label: '待处理', value: pendingOutbox, color: '#f59e0b', display: pendingOutbox + ' 条' },
            { key: 'failed', label: '失败', value: failedOutbox, color: '#e11d48', display: failedOutbox + ' 条' },
          ]} />
        </>}
      </section>
    </div>

    <div className="two-col section-gap">
      <section className="surface">
        <div className="surface-title"><h3>待办运营入口</h3><span className="tag">快速直达</span></div>
        <div className="admin-row">
          <div><strong>商户入驻审核</strong><small>当前 {pendingApplications} 条待审核申请</small></div>
          <button type="button" className="outline" onClick={() => navigate('admin-merchants')}>前往商户管理 →</button>
        </div>
        <div className="admin-row">
          <div><strong>商户积分清算</strong><small>当前 {stats.pending_settlements} 笔订单待清算</small></div>
          <button type="button" className="outline" onClick={() => navigate('admin-settlements')}>前往积分清算 →</button>
        </div>
        <div className="admin-row">
          <div><strong>异步事件监控</strong><small>待处理 {stats.pending_events} 条 · 失败 {stats.failed_events} 条</small></div>
          <button type="button" className="outline" onClick={() => navigate('admin-events')}>前往事件队列 →</button>
        </div>
      </section>

      <section className="surface">
        <div className="surface-title">
          <h3>合作商户供给概览</h3>
          <button type="button" className="outline" onClick={() => navigate('admin-merchants')}>全部商户 →</button>
        </div>
        {merchants.length ? merchants.map(merchant => <div className="admin-row" key={merchant.id}>
          <div><strong>{merchant.display_name}</strong><small>商户账号 #{merchant.id}</small></div>
          <span className="pill">{merchant.product_count} 件在售</span>
        </div>) : <p className="empty">暂无合作商户</p>}
      </section>
    </div>
    {resource.error && <p className="form-error" role="alert">{resource.error}</p>}
  </>;
}

export function AdminMerchants({ applications, focusApplications }: {
  applications: ApplicationsResource; focusApplications: number;
}) {
  const { api, notify } = useWorkspace();
  const [addMerchant, setAddMerchant] = useState(false);
  const resource = useResource(useCallback(() => api<MerchantSummary[]>('/admin/merchants'), [api]));
  const merchants = resource.data;
  const totalProducts = merchants ? merchants.reduce((sum, item) => sum + item.product_count, 0) : 0;
  const pendingCount = applications.data?.length ?? 0;

  return <>
    <PageHead tag="MERCHANT GOVERNANCE" title="商户管理" description="审核新商户入驻申请，维护合作商户名单并开通商户账号。">
      <button id="new-merchant" type="button" className="primary" onClick={() => setAddMerchant(true)}>+ 新增商户</button>
    </PageHead>

    <div className="stats-3">
      <Stat label="合作商户数" value={merchants ? format(merchants.length) : '…'} note="平台已入驻合作商户" icon="◇" tone="blue" />
      <Stat label="在售商品总量" value={merchants ? format(totalProducts) : '…'} note="所有合作商户在售供给" icon="▣" tone="emerald" />
      <Stat label="待审核入驻" value={format(pendingCount)} note="待管理员审批的入驻申请" icon="⚑" tone={pendingCount > 0 ? 'amber' : 'cyan'} />
    </div>

    <MerchantApplications resource={applications} focusRequest={focusApplications} onApproved={resource.reload} />

    <section className="surface section-gap">
      <div className="surface-title">
        <h3>已入驻合作商户</h3>
        <span className="tag">共 {merchants ? merchants.length : 0} 家</span>
      </div>
      <p className="sub">查看平台全部合作商户及其当前在售商品数量。</p>
      {!merchants ? <Loading error={resource.error} /> :
        <Table columns={['商户编号', '店铺名称', '在售商品数', '合作状态']} empty={!merchants.length ? '暂无合作商户' : undefined}>
          {merchants.map(merchant => <tr key={merchant.id}>
            <td>#{merchant.id}</td>
            <td><strong>{merchant.display_name}</strong></td>
            <td>{format(merchant.product_count)} 件</td>
            <td><Status>正常运营</Status></td>
          </tr>)}
        </Table>}
    </section>

    {addMerchant && <FormDialog title="新增商户" submitLabel="创建商户" onDismiss={() => setAddMerchant(false)}
      save={fields => api('/admin/merchants', 'POST', Object.fromEntries(fields))}
      onSaved={() => { notify('商户账号创建成功'); resource.reload(); }}>
      <UsernameField /><StoreNameField /><PasswordField label="初始密码" />
    </FormDialog>}
  </>;
}

export function AdminSettlements() {
  const { api, notify } = useWorkspace();
  const [settlementFilter, setSettlementFilter] = useState<SettlementStatus | 'ALL'>('ALL');
  const resource = useResource(useCallback(async () => {
    const [settlements, merchants] = await Promise.all([
      api<Settlement[]>('/admin/settlements'),
      api<MerchantSummary[]>('/admin/merchants'),
    ]);
    return { settlements, merchants };
  }, [api]));
  if (!resource.data) return <Loading error={resource.error} />;
  const { settlements, merchants } = resource.data;
  const merchantNames = Object.fromEntries(merchants.map(item => [item.id, item.display_name]));
  const shownSettlements = settlements.filter(item => settlementFilter === 'ALL' || item.status === settlementFilter);
  const settledRows = settlements.filter(row => row.status === 'SETTLED');
  const pendingRows = settlements.filter(row => row.status === 'PENDING');
  const cancelledRows = settlements.filter(row => row.status === 'CANCELLED');
  const pendingPoints = pendingRows.reduce((sum, row) => sum + row.points, 0);
  const settledPoints = settledRows.reduce((sum, row) => sum + row.points, 0);

  return <>
    <PageHead tag="SETTLEMENT LEDGER" title="积分清算" description="商户完成核销后，统一核对并标记对应订单已完成平台积分清算。" />

    <div className="stats">
      <Stat label="清算单总数" value={format(settlements.length)} note="历史累计生成清算单" icon="▦" tone="blue" />
      <Stat label="待清算订单" value={format(pendingRows.length)} note="待管理员确认结算" icon="◔" tone={pendingRows.length > 0 ? 'amber' : 'emerald'} />
      <Stat label="待清算积分" value={format(pendingPoints)} note="待结算积分总额" icon="✦" tone="violet" />
      <Stat label="已清算积分" value={format(settledPoints)} note={'已清算 ' + settledRows.length + ' 笔订单'} icon="✓" tone="emerald" />
    </div>

    <section className="surface section-gap">
      <div className="surface-title"><h3>清算状态分布</h3><span className="tag">共 {format(settlements.length)} 笔</span></div>
      <DonutChart
        slices={[
          { key: 'settled', label: '已清算', value: settledRows.length, color: '#10b981', display: settledRows.length + ' 笔' },
          { key: 'pending', label: '待清算', value: pendingRows.length, color: '#f59e0b', display: pendingRows.length + ' 笔' },
          { key: 'cancelled', label: '已取消', value: cancelledRows.length, color: '#94a3b8', display: cancelledRows.length + ' 笔' },
        ]}
        centerValue={format(settlements.length)}
        centerLabel="清算单总数"
        emptyText="暂无商户清算记录。"
      />
    </section>

    <section className="surface section-gap">
      <div className="surface-title"><h3>商户结算明细</h3><span className="pill">共 {shownSettlements.length} 笔</span></div>
      <Filter value={settlementFilter} onChange={setSettlementFilter} options={[
        { value: 'ALL', label: '全部（' + settlements.length + '）' },
        ...(Object.keys(settlementLabels) as SettlementStatus[]).map(value => ({
          value, label: settlementLabels[value] + '（' + settlements.filter(row => row.status === value).length + '）',
        })),
      ]} />
      <Table columns={['订单编号', '商户', '商户用户ID', '积分额', '清算状态', '操作']} empty={!shownSettlements.length ? '暂无清算记录' : undefined}>
        {shownSettlements.map(row => <tr key={row.redemption_id}>
          <td>#{row.redemption_id}</td>
          <td><strong>{merchantNames[row.merchant_id] || '商户 #' + row.merchant_id}</strong></td>
          <td>{row.merchant_id}</td>
          <td>{format(row.points)}</td>
          <td><Status pending={row.status === 'PENDING'}>{{ PENDING: '待清算', SETTLED: '已清算', CANCELLED: '已取消' }[row.status]}</Status></td>
          <td>{row.status === 'PENDING' ? <ActionButton className="small-action" disabled={resource.loading} busyText="处理中…" run={async () => {
            await api('/admin/settlements/' + row.redemption_id + '/settle', 'POST');
            notify('清算标记成功');
            resource.reload();
          }}>完成清算</ActionButton> : '—'}</td>
        </tr>)}
      </Table>
    </section>
  </>;
}

export function AdminRules() {
  const { api, notify } = useWorkspace();
  const [adding, setAdding] = useState(false);
  const resource = useResource(useCallback(() => api<Rule[]>('/admin/rules'), [api]));
  const rates = [
    { mode: 'bus', label: '公交', initial: 70 }, { mode: 'metro', label: '地铁', initial: 40 },
    { mode: 'bike', label: '骑行', initial: 0 }, { mode: 'walk', label: '步行', initial: 0 },
  ] as const;
  const rules = resource.data ?? [];
  const activeRule = rules.find(rule => !rule.effective_to) ?? rules[0];

  const factorBars = activeRule ? [
    { key: 'baseline', label: '燃油基准', value: activeRule.baseline_g_per_km, sub: '对照基准', color: '#64748b' },
    { key: 'bus', label: '公交', value: activeRule.mode_g_per_km.bus, sub: '减排 ' + Math.max(0, activeRule.baseline_g_per_km - activeRule.mode_g_per_km.bus) + ' g/km', color: '#06b6d4' },
    { key: 'metro', label: '地铁', value: activeRule.mode_g_per_km.metro, sub: '减排 ' + Math.max(0, activeRule.baseline_g_per_km - activeRule.mode_g_per_km.metro) + ' g/km', color: '#3b82f6' },
    { key: 'bike', label: '骑行', value: activeRule.mode_g_per_km.bike, sub: '减排 ' + Math.max(0, activeRule.baseline_g_per_km - activeRule.mode_g_per_km.bike) + ' g/km', color: '#10b981' },
    { key: 'walk', label: '步行', value: activeRule.mode_g_per_km.walk, sub: '减排 ' + Math.max(0, activeRule.baseline_g_per_km - activeRule.mode_g_per_km.walk) + ' g/km', color: '#f59e0b' },
  ] : [];

  return <>
    <PageHead tag="EMISSION RULES" title="排放规则管理" description="配置版本化的出行碳排放因子与积分换算规则；新规则仅影响后续行程，历史行程保留当时快照。">
      <button type="button" className="primary" onClick={() => setAdding(true)}>+ 发布新规则</button>
    </PageHead>

    {resource.error || !resource.data ? <Loading error={resource.error} /> : <>
      <div className="stats">
        <Stat label="当前生效版本" value={activeRule ? activeRule.version : '—'} note={activeRule ? activeRule.name : '暂无生效规则'} icon="⚙" tone="emerald" />
        <Stat label="基准排放" value={activeRule ? activeRule.baseline_g_per_km + ' g/km' : '—'} note="小客车对照排放标准" icon="↗" tone="blue" />
        <Stat label="积分换算比例" value={activeRule ? activeRule.points_per_kg + ' 分/kg' : '—'} note="每减排 1 kg CO₂e 对应积分" icon="✦" tone="violet" />
        <Stat label="规则版本总数" value={format(rules.length)} note="含当前生效与历史归档" icon="▤" tone="cyan" />
      </div>

      {activeRule && <section className="surface section-gap">
        <div className="surface-title">
          <h3>当前规则排放因子对比（{activeRule.version}）</h3>
          <span className="tag">单位：g CO₂e / km</span>
        </div>
        <p className="sub">对比燃油小客车基准排放与各绿色出行方式排放强度，差值即为每公里减碳量。</p>
        <ColumnBarChart data={factorBars} unit=" g/km" />
      </section>}

      <section id="admin-rules-panel" className="surface section-gap">
        <div className="surface-title"><h3>规则版本记录</h3><span className="tag">共 {rules.length} 个版本</span></div>
        <Table columns={['版本号', '规则名称', '基准排放', '积分换算', '出行方式因子 (g/km)', '状态']} empty={!rules.length ? '暂无排放规则' : undefined}>
          {rules.map(rule => <tr key={rule.id}>
            <td><strong>{rule.version}</strong></td>
            <td>{rule.name}</td>
            <td>{rule.baseline_g_per_km} g/km</td>
            <td>{rule.points_per_kg} 分/kg</td>
            <td>公交 {rule.mode_g_per_km.bus} / 地铁 {rule.mode_g_per_km.metro} / 骑行 {rule.mode_g_per_km.bike} / 步行 {rule.mode_g_per_km.walk}</td>
            <td><Status pending={!rule.effective_to}>{rule.effective_to ? '已结束' : '当前生效'}</Status></td>
          </tr>)}
        </Table>
      </section>
    </>}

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
  </>;
}

export function AdminEvents() {
  const { api, notify } = useWorkspace();
  const [eventFilter, setEventFilter] = useState<EventState | 'ALL'>('ALL');
  const resource = useResource(useCallback(() => api<Event[]>('/admin/events'), [api]));
  if (!resource.data) return <Loading error={resource.error} />;
  const events = resource.data;
  const shownEvents = events.filter(item => eventFilter === 'ALL' || eventState(item) === eventFilter);
  const doneEvents = events.filter(row => eventState(row) === 'DONE').length;
  const pendingOutbox = events.filter(row => eventState(row) === 'PENDING').length;
  const failedOutbox = events.filter(row => eventState(row) === 'FAILED').length;

  return <>
    <PageHead tag="OUTBOX QUEUE" title="事件队列" description="监控事务型 Outbox 异步事件投递状态，失败事件保留错误信息以便定位和手动重试。">
      <ActionButton className="primary" disabled={resource.loading} busyText="处理中…" run={async () => {
        const { processed } = await api<{ processed: number }>('/admin/events/process', 'POST');
        notify('已处理 ' + processed + ' 个事件');
        resource.reload();
      }}>↻ 重试待处理事件 ({pendingOutbox + failedOutbox})</ActionButton>
    </PageHead>

    <div className="stats-3">
      <Stat label="已完成事件" value={format(doneEvents)} note="异步任务已成功投递" icon="✓" tone="emerald" />
      <Stat label="待处理事件" value={format(pendingOutbox)} note="等待后台 worker 消费" icon="◔" tone={pendingOutbox > 0 ? 'amber' : 'cyan'} />
      <Stat label="失败重试事件" value={format(failedOutbox)} note="已重试但仍异常的事件" icon="!" tone={failedOutbox > 0 ? 'rose' : 'blue'} />
    </div>

    {events.length > 0 && <section className="surface section-gap">
      <div className="surface-title"><h3>事件处理健康度</h3><span className="tag">最近 {events.length} 条</span></div>
      <RatioStrip items={[
        { key: 'done', label: '已完成', value: doneEvents, color: '#10b981', display: doneEvents + ' 条' },
        { key: 'pending', label: '待处理', value: pendingOutbox, color: '#f59e0b', display: pendingOutbox + ' 条' },
        { key: 'failed', label: '失败', value: failedOutbox, color: '#e11d48', display: failedOutbox + ' 条' },
      ]} />
    </section>}

    <section className="surface section-gap">
      <div className="surface-title"><h3>事件处理记录</h3><span className="account-note">共 {shownEvents.length} 条</span></div>
      <Filter value={eventFilter} onChange={setEventFilter} options={[
        { value: 'ALL', label: '全部（' + events.length + '）' },
        ...(Object.keys(eventLabels) as EventState[]).map(value => ({
          value, label: eventLabels[value] + '（' + events.filter(row => eventState(row) === value).length + '）',
        })),
      ]} />
      <Table columns={['事件类型', '引用编号', '状态', '尝试次数', '错误信息', '创建时间']} empty={!shownEvents.length ? '暂无事件记录' : undefined}>
        {shownEvents.map(row => <tr key={row.id}>
          <td>{row.kind}</td>
          <td>#{row.reference_id}</td>
          <td><Status pending={eventState(row) !== 'DONE'}>{eventLabels[eventState(row)]}</Status></td>
          <td>{row.attempts}</td>
          <td>{row.error || '—'}</td>
          <td>{time(row.created_at)}</td>
        </tr>)}
      </Table>
    </section>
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
