import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { errorMessage, operationId } from './api';
import { orderLabels, tripModes } from './models';
import type { Preview, Redemption, RedemptionResult, Trip, TripDetail, TripMode, WalletData } from './models';
import { ActionButton, Loading, Modal, PageHead, Stat, Status, Table, displayName, format, time, useResource, useWorkspace } from './shared';

const sourceLabels: Record<Trip['source'], string> = {
  legacy: '历史记录', simulated: '估算记录', imported: '导入', partner: '合作方', manual: '手动',
};

function useTripsAndWallet(active = true) {
  const { api } = useWorkspace();
  return useResource(useCallback(async () => {
    const [trips, wallet] = await Promise.all([api<Trip[]>('/trips'), api<WalletData>('/wallet')]);
    return { trips, wallet };
  }, [api]), active);
}

export function Dashboard() {
  const { user, navigate } = useWorkspace();
  const resource = useTripsAndWallet();
  if (!resource.data) return <Loading error={resource.error} />;
  const { trips, wallet } = resource.data;
  const distance = trips.reduce((total, trip) => total + trip.distance_km, 0);
  const saved = trips.reduce((total, trip) => total + trip.saved_kg, 0);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - index));
    const key = date.toISOString().slice(0, 10);
    const points = trips.filter(t => t.status === 'AWARDED' && t.created_at.slice(0, 10) === key)
      .reduce((total, trip) => total + trip.points, 0);
    return { key, name: '日一二三四五六'[date.getDay()], points };
  });
  const max = Math.max(1, ...days.map(day => day.points));
  return <>
    <PageHead tag="YOUR IMPACT" title={'早上好，' + displayName(user) + ' 👋'} description="今天也为低碳城市贡献一份力量吧。">
      <span className="pill">✳ 绿色行动者</span>
    </PageHead>
    <div className="hero">
      <div><div className="eyebrow" style={{ color: '#b6dc9b' }}>A GREENER CITY STARTS WITH YOU</div>
        <h2>绿色出行，不止于抵达。<br />让环保成为日常习惯。</h2>
        <p>记录绿色出行，积分到账后到商城兑换，再到“我的兑换”查看核销状态。</p>
        <button type="button" className="button-light" onClick={() => navigate('journey')}>＋ 记录一段绿色出行 ↗</button>
      </div><div className="hero-right"><div className="big-leaf" aria-hidden="true">❧</div></div>
    </div>
    <div className="cards">
      <Stat label="当前可用积分" value={format(wallet.balance)} note="每次绿色出行均可累积" icon="✳" />
      <Stat label="近期行程减碳" value={<>{saved.toFixed(2)} <small style={{ fontSize: 15 }}>kg</small></>} note="CO₂e 估算值" icon="☘" />
      <Stat label="绿色行程" value={format(trips.length)} note="最近最多 100 条" icon="↗" />
      <Stat label="近期绿色里程" value={<>{distance.toFixed(1)} <small style={{ fontSize: 15 }}>km</small></>} note="已完成绿色出行里程" icon="◇" />
    </div>
    <div className="split">
      <div className="surface">
        <div className="surface-title"><h3>近 7 天积分趋势</h3><button type="button" className="link" onClick={() => navigate('wallet')}>查看记录 ↗</button></div>
        <p className="sub">日常低碳行动，积少成多</p>
        <div className="chart-wrap">{days.map(day => <div className="chart-col" key={day.key}>
          <div className="bar" title={day.points + ' 积分'} style={{ height: Math.max(3, day.points / max * 115) }} />
          <div className="chart-label">周{day.name}</div>
        </div>)}</div>
      </div>
      <div className="surface">
        <div className="surface-title"><h3>低碳小贴士</h3><span className="tag">ECO TIP</span></div>
        <div className="tips"><strong>公交与骑行，让每公里更有意义。</strong><p>减排量根据行程记录和当时生效的排放规则估算。积分和减排量可在行程记录中核对。</p></div>
        <p className="hint" style={{ marginTop: 20 }}>已累计获得积分 <strong>{format(wallet.total_earned)}</strong>，累计支出积分 <strong>{format(wallet.total_spent)}</strong>。</p>
      </div>
    </div>
  </>;
}

export function Journey({ active }: { active: boolean }) {
  const { api, navigate, notify } = useWorkspace();
  const resource = useTripsAndWallet(active);
  const [mode, setMode] = useState<TripMode>('bus');
  const [distance, setDistance] = useState('10');
  const [valid, setValid] = useState(true);
  const [lastTrip, setLastTrip] = useState('');
  const [detail, setDetail] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<{ signature: string; id: string }>(null);
  const submitting = useRef(false);
  const preview = useResource(useCallback(() => {
    const query = new URLSearchParams({ mode, distance_km: distance });
    return api<Preview>('/carbon/calculate?' + query);
  }, [api, mode, distance]), active && valid && Boolean(distance));

  useEffect(() => { if (!active) setDetail(undefined); }, [active]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !event.currentTarget.reportValidity()) return;
    setError('');
    const payload = { mode, distance_km: distance, source: 'simulated' };
    const signature = JSON.stringify(payload);
    if (pending.current?.signature !== signature) pending.current = { signature, id: operationId('TRIP') };
    submitting.current = true;
    setBusy(true);
    try {
      const { trip, balance } = await api<{ trip: Trip; balance: number }>('/trips', 'POST', { ...payload, client_trip_id: pending.current.id });
      pending.current = null;
      setLastTrip(trip.client_trip_id);
      notify(trip.status === 'AWARDED'
        ? '行程已保存，获得 ' + trip.points + ' 积分，当前余额 ' + balance
        : '行程已受理，积分待入账。可在行程明细中查看进度。');
      setMode('bus');
      setDistance('10');
      setValid(true);
      preview.reload();
      resource.reload();
    } catch (failure) {
      const message = errorMessage(failure);
      if (message) setError(message + '。输入已保留，可再次提交确认这笔行程。');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  if (!active) return null;
  if (!resource.data) return <Loading error={resource.error} />;
  const { trips, wallet } = resource.data;
  const latest = trips[0];
  const estimate = valid && distance ? preview.data : undefined;
  return <>
    <PageHead tag="GREEN JOURNEY" title="记录绿色出行" description="根据出行方式、里程和当前排放规则计算积分。" />
    {latest && <section className="surface" style={{ marginBottom: 22 }} role="status" id="trip-result">
      <div className="surface-title">
        <h3>{latest.status === 'AWARDED' ? '最近一笔行程已到账' : '最近一笔行程已受理，积分待入账'}</h3>
        <span className="pill">可用余额 {format(wallet.balance)} 分</span>
      </div>
      <p>{latest.mode_name} · {latest.distance_km.toFixed(2)} 公里 · {latest.status === 'AWARDED' ? '本次到账' : '预计获得'} <strong>{latest.points} 分</strong></p>
      <p className="hint">{latest.status === 'AWARDED' ? '可以前往商城查看可兑换商品，也可打开积分明细核对本次入账。' : '行程已保存，到账后才能用于兑换。请刷新状态查看处理结果。'}</p>
      <div className="row-actions">
        {latest.status === 'AWARDED'
          ? <button type="button" className="primary" onClick={() => navigate('mall')}>去积分商城</button>
          : <button type="button" className="outline" onClick={resource.reload}>刷新入账状态</button>}
        <button type="button" className="outline" onClick={() => setDetail(latest.id)}>查看本次积分明细</button>
      </div>
    </section>}
    <div className="grid-two">
      <div className="surface"><h3>新增一段绿色行程</h3>
        <form id="trip-form" onSubmit={submit}>
          <div className="form-grid">
            <label className="field">出行方式<select name="mode" value={mode} disabled={busy} onChange={event => setMode(event.currentTarget.value as TripMode)}>
              {Object.entries(tripModes).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select></label>
            <label className="field">行程距离（公里）<input name="distance" type="number" value={distance} min="0.01" max="100" step="0.01"
              aria-describedby="distance-hint" disabled={busy} required onChange={event => {
                setDistance(event.currentTarget.value);
                setValid(event.currentTarget.validity.valid);
              }} /></label>
          </div>
          <p className="hint" id="distance-hint">请输入 0.01–100 公里，最多两位小数。行程数据用于教学估算。</p>
          <p className="hint" id="trip-number">{lastTrip ? '已保存行程编号：' + lastTrip : '行程保存后显示系统生成的编号。'}</p>
          {error && <p className="form-error" id="trip-error" role="alert">{error}</p>}
          <button className="primary block" type="submit" disabled={busy}>{busy ? '正在保存行程…' : '提交行程 · 获取积分'}</button>
        </form>
      </div>
      <div className="surface"><h3>预计碳减排</h3><div className="sample"><small>预计减少 CO₂e</small>
        <div className="sample-value" id="preview-carbon">{estimate ? estimate.saved_kg.toFixed(3) + ' kg' : '—'}</div>
        <span>预计获得 <strong id="preview-points">{estimate ? format(estimate.points) : '—'}</strong> 积分</span>
        <hr className="line" /><small id="preview-rule">
          {!valid || !distance ? '请输入 0.01–100 公里，最多两位小数。' : estimate
            ? '规则 ' + estimate.rule_version + ' · 汽车基准 ' + estimate.baseline_g_per_km + ' g/km · 当前方式 ' + estimate.mode_g_per_km + ' g/km'
            : preview.error || '计算结果以服务端当前规则为准。'}
        </small>
      </div></div>
    </div>
    <div className="surface section-gap"><h3>我的绿色行程</h3>
      <Table columns={['行程编号', '行程时间', '方式', '距离', '减碳量', '积分', '来源/规则', '状态']}
        empty={!trips.length ? '暂时还没有行程，开始记录第一段低碳出行吧！' : undefined}>
        {trips.map(trip => <tr key={trip.id}>
          <td>{trip.client_trip_id}</td><td>{time(trip.created_at)}</td><td>{tripModes[trip.mode]}</td>
          <td>{trip.distance_km.toFixed(2)} km</td><td>{trip.saved_kg.toFixed(3)} kg</td>
          <td className="plus">{trip.status === 'AWARDED' ? '+' : '预计 '}{trip.points}</td>
          <td>{sourceLabels[trip.source]} · {trip.rule_version || '—'} <button type="button" className="small-action" onClick={() => setDetail(trip.id)}>积分明细</button></td>
          <td><Status pending={trip.status === 'PENDING'}>{trip.status === 'AWARDED' ? '已到账' : '待入账'}</Status></td>
        </tr>)}
      </Table>
    </div>
    {resource.error && <p className="form-error" role="alert">{resource.error}</p>}
    {detail !== undefined && <TripPoints id={detail} onDismiss={() => setDetail(undefined)} />}
  </>;
}

function TripPoints({ id, onDismiss }: { id: number; onDismiss: () => void }) {
  const { api } = useWorkspace();
  const { data: trip, error } = useResource(useCallback(() => api<TripDetail>('/trips/' + id), [api, id]));
  const check = trip?.verification;
  const rule = trip?.calculation;
  const status = { MATCHED: '已核对', PENDING: '待入账', MISMATCH: '记录不一致' };
  return <Modal title="行程积分明细" onDismiss={onDismiss}>
    {!trip ? <Loading error={error} /> : !check || !rule
      ? <p>此行程记录为 {trip.points} 分。历史数据缺少当时的规则快照，无法复算。</p>
      : <div role="status">
        <p>计分规则 <strong>{trip.rule_version}</strong> · {trip.mode_name}</p>
        <p>减排量：{check.distance_m} 米 ×（{rule.baseline_g_per_km} − {rule.mode_g_per_km}）克/公里 ÷ 1000，向下取整得 <strong>{check.saved_g} 克</strong>。</p>
        <p>积分：{check.saved_g} 克 × {rule.points_per_kg} 分/公斤 ÷ 1000，向下取整得 <strong>{check.points} 分</strong>。</p>
        <p>行程记录 {trip.points} 分 · {check.posted_points === null ? '无入账流水' : '实际入账 ' + check.posted_points + ' 分'} · <strong>{status[check.status]}</strong></p>
      </div>}
  </Modal>;
}

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const walletTime = new Intl.DateTimeFormat('zh-CN', { timeZone: zone, dateStyle: 'short', timeStyle: 'short' });
const ledgerLabels: Record<string, string> = { TRIP: '出行', REDEEM: '兑换', REFUND: '退款' };
const walletDefaults = { start_date: '', end_date: '', direction: 'all' };

export function Wallet() {
  const { api } = useWorkspace();
  const [filters, setFilters] = useState(walletDefaults);
  const [cursors, setCursors] = useState<(number | null)[]>([null]);
  const [detail, setDetail] = useState<number>();
  const resource = useResource(useCallback(() => {
    const query = new URLSearchParams({ limit: '20', timezone: zone });
    for (const [name, value] of Object.entries(filters)) if (value) query.set(name, value);
    const cursor = cursors.at(-1);
    if (cursor != null) query.set('before_id', String(cursor));
    return api<WalletData>('/wallet?' + query);
  }, [api, cursors, filters]));
  const wallet = resource.data;
  function change(name: keyof typeof filters, value: string) {
    setFilters(old => ({ ...old, [name]: value }));
    setCursors([null]);
  }
  return <>
    <PageHead tag="POINTS LEDGER" title="积分账本" description="查看出行奖励、兑换支出和退款。" />
    {wallet && <div id="wallet-summary" className="cards">
      <Stat label="可用余额" value={format(wallet.balance)} note="当前可用积分" icon="✳" />
      <Stat label="累计收入" value={format(wallet.total_earned)} note="全量账本统计" icon="↗" />
      <Stat label="累计支出" value={format(wallet.total_spent)} note="全量账本统计" icon="◇" />
    </div>}
    <section className="surface">
      <div className="surface-title"><h3>流水明细</h3>{wallet && <span className="account-note">{wallet.consistent ? '账本一致' : '需要核验'} · 全部共 {format(wallet.transaction_count)} 笔</span>}</div>
      <form id="wallet-filter" className="filter-form" onSubmit={event => event.preventDefault()}>
        <label className="field">开始日期<input name="start_date" type="date" value={filters.start_date} onChange={event => change('start_date', event.currentTarget.value)} /></label>
        <label className="field">结束日期<input name="end_date" type="date" value={filters.end_date} onChange={event => change('end_date', event.currentTarget.value)} /></label>
        <label className="field">收支<select name="direction" value={filters.direction} onChange={event => change('direction', event.currentTarget.value)}>
          <option value="all">全部</option><option value="income">收入</option><option value="expense">支出</option>
        </select></label>
        <button type="button" className="outline" id="wallet-reset" onClick={() => { setFilters(walletDefaults); setCursors([null]); }}>重置</button>
      </form>
      <p className="hint">日期按 {zone} 时区显示，包含所选结束日期。</p>
      {!wallet ? <Loading error={resource.error} /> : <Table columns={['流水编号', '摘要', '时间', '关联业务', '积分变动', '变动后余额']}
        empty={!wallet.transactions.length ? '当前筛选条件下没有积分流水' : undefined}>
        {wallet.transactions.map(item => <tr key={item.id}>
          <td>#{item.id}</td><td>{item.description}</td><td>{walletTime.format(new Date(item.created_at))}</td>
          <td>{ledgerLabels[item.kind] || '业务'} #{item.reference_id} {item.kind === 'TRIP' &&
            <button type="button" className="small-action" onClick={() => setDetail(item.reference_id)}>积分明细</button>}</td>
          <td className={item.delta > 0 ? 'plus' : 'minus'}>{item.delta > 0 ? '+' : ''}{item.delta}</td><td>{format(item.balance_after)}</td>
        </tr>)}
      </Table>}
      <div className="page-controls">
        <button type="button" className="outline" id="wallet-prev" disabled={resource.loading || cursors.length <= 1}
          onClick={() => setCursors(old => old.slice(0, -1))}>上一页</button>
        <span>第 {cursors.length} 页</span>
        <button type="button" className="outline" id="wallet-next" disabled={resource.loading || wallet?.next_before_id == null}
          onClick={() => { if (wallet?.next_before_id != null) setCursors([...cursors, wallet.next_before_id]); }}>下一页</button>
      </div>
    </section>
    {detail !== undefined && <TripPoints id={detail} onDismiss={() => setDetail(undefined)} />}
  </>;
}

export function Orders() {
  const { api, notify } = useWorkspace();
  const resource = useResource(useCallback(() => api<Redemption[]>('/redemptions'), [api]));
  const rows = resource.data;
  async function refund(id: number) {
    if (!window.confirm('确认退回这笔兑换并返还积分吗？')) return;
    const { balance } = await api<RedemptionResult>('/redemptions/' + id + '/refund', 'POST');
    notify('退款成功，当前余额 ' + balance + ' 积分');
    resource.reload();
  }
  return <>
    <PageHead tag="REDEMPTION HISTORY" title="我的兑换" description="查询已兑换的商品与当前商户履约状态。" />
    <div className="surface"><h3>兑换订单</h3><p className="sub">兑换、履约和退款都会同步记录积分账本</p>
      {!rows ? <Loading error={resource.error} /> : <Table columns={['订单编号', '商品', '兑换时间', '消耗积分', '状态']}
        empty={!rows.length ? '暂无兑换订单' : undefined}>
        {rows.map(row => <tr key={row.id}><td>#{row.id}</td><td>{row.product_name}</td><td>{time(row.created_at)}</td>
          <td className="minus">-{row.points}</td>
          <td><Status pending={row.status === 'TO_FULFILL'}>{orderLabels[row.status]}</Status> {row.status === 'TO_FULFILL' &&
            <ActionButton className="small-action" run={() => refund(row.id)}>申请退款</ActionButton>}</td>
        </tr>)}
      </Table>}
    </div>
  </>;
}
