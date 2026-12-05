import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { errorMessage, operationId } from './api';
import { orderLabels, tripModes } from './models';
import type { Preview, Redemption, RedemptionResult, Trip, TripDetail, TripHistory, TripMode, WalletData } from './models';
import { ActionButton, Filter, Loading, Modal, PageHead, Stat, Status, Table, displayName, format, time, useResource, useWorkspace } from './shared';
import { DonutChart, PointsBarChart, RatioStrip } from './Charts';

const modeColors: Record<TripMode, string> = {
  bus: '#06b6d4', metro: '#3b82f6', bike: '#10b981', walk: '#f59e0b',
};

function greetingByHour() {
  const hour = new Date().getHours();
  if (hour < 11) return '早上好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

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
    const key = date.toDateString();
    const points = trips.filter(t => t.status === 'AWARDED' && new Date(t.created_at).toDateString() === key)
      .reduce((total, trip) => total + trip.points, 0);
    return { key, label: `${date.getMonth() + 1}月${date.getDate()}日`, value: points, highlight: index === 6 };
  });
  const recordedModes = [...new Map(trips.map(trip => [`${trip.mode}:${trip.mode_name}`, trip])).values()];
  const modeSlices = recordedModes.map(({ mode, mode_name }) => {
    const kg = trips.filter(t => t.mode === mode && t.mode_name === mode_name).reduce((total, trip) => total + trip.saved_kg, 0);
    return { key: `${mode}:${mode_name}`, label: mode_name, value: Number(kg.toFixed(3)), color: modeColors[mode], display: kg.toFixed(2) + ' kg' };
  });
  return <>
    <PageHead tag="YOUR IMPACT" title={greetingByHour() + '，' + displayName(user) + ' 👋'} description="今天也为低碳城市贡献一份力量吧。">
      <span className="pill">✳ 绿色行动者</span>
    </PageHead>
    <div className="hero">
      <div><div className="eyebrow">A GREENER CITY STARTS WITH YOU</div>
        <h2>绿色出行，不止于抵达。<br />让环保成为日常习惯。</h2>
        <p>记录绿色出行，积分到账后到商城兑换，再到“我的兑换”查看核销状态。</p>
        <button type="button" className="button-light" onClick={() => navigate('journey')}>＋ 记录一段绿色出行 ↗</button>
      </div><div className="hero-right"><div className="big-leaf" aria-hidden="true">❧</div></div>
    </div>
    <div className="cards">
      <Stat tone="emerald" label="当前可用积分" value={format(wallet.balance)} note="每次绿色出行均可累积" icon="✳" />
      <Stat tone="cyan" label="近期行程减碳" value={<>{saved.toFixed(2)} <small>kg</small></>} note="CO₂e 估算值" icon="☘" />
      <Stat tone="blue" label="绿色行程" value={format(trips.length)} note="最近最多 100 条" icon="↗" />
      <Stat tone="violet" label="近期绿色里程" value={<>{distance.toFixed(1)} <small>km</small></>} note="已完成绿色出行里程" icon="◇" />
    </div>
    <div className="split">
      <div className="surface">
        <div className="surface-title"><h3>近 7 天积分趋势</h3><button type="button" className="link" onClick={() => navigate('wallet')}>查看记录 ↗</button></div>
        <p className="sub">日常低碳行动，积少成多（柱状为每日积分，折线为变化趋势）</p>
        <PointsBarChart data={days} />
      </div>
      <div className="surface">
        <div className="surface-title"><h3>出行方式减碳分布</h3><span className="tag">CO₂e 构成</span></div>
        <p className="sub">按交通方式统计近期减排贡献</p>
        <DonutChart slices={modeSlices} centerValue={saved.toFixed(2)} centerLabel="累计 kg" emptyText="记录绿色行程后即可查看各出行方式减碳占比。" />
        <hr className="line" />
        <p className="hint" style={{ margin: 0 }}>已累计获得积分 <strong>{format(wallet.total_earned)}</strong>，累计支出积分 <strong>{format(wallet.total_spent)}</strong>。</p>
      </div>
    </div>
  </>;
}

export function Journey({ active }: { active: boolean }) {
  const { api, navigate, notify } = useWorkspace();
  const resource = useTripsAndWallet(active);
  const [mode, setMode] = useState<TripMode>('bus');
  const [customModeName, setCustomModeName] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [distance, setDistance] = useState('10');
  const [valid, setValid] = useState(true);
  const [lastTrip, setLastTrip] = useState('');
  const [historyRevision, setHistoryRevision] = useState(0);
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
    const payload = { mode, custom_mode_name: customModeName.trim() || null, distance_km: distance, source: 'simulated',
      origin: origin.trim() || null, destination: destination.trim() || null };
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
      setCustomModeName('');
      setOrigin('');
      setDestination('');
      setDistance('10');
      setValid(true);
      preview.reload();
      resource.reload();
      setHistoryRevision(value => value + 1);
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
      {(latest.origin || latest.destination) && <p>起点：{latest.origin || '未填写'} → 终点：{latest.destination || '未填写'}</p>}
      <p className="hint">{latest.status === 'AWARDED' ? '可以前往商城查看可兑换商品，也可打开积分明细核对本次入账。' : '行程已保存，到账后才能用于兑换。请刷新状态查看处理结果。'}</p>
      <div className="row-actions">
        {latest.status === 'AWARDED'
          ? <button type="button" className="primary" onClick={() => navigate('mall')}>去积分商城</button>
          : <button type="button" className="outline" onClick={() => { resource.reload(); setHistoryRevision(value => value + 1); }}>刷新入账状态</button>}
        <button type="button" className="outline" onClick={() => setDetail(latest.id)}>查看本次积分明细</button>
      </div>
    </section>}
    <div className="grid-two">
      <div className="surface"><h3>新增一段绿色行程</h3>
        <form id="trip-form" onSubmit={submit}>
          <div className="form-grid">
            <label className="field">起点（选填）<input name="origin" value={origin} maxLength={120} placeholder="例如：学校东门"
              disabled={busy} onChange={event => setOrigin(event.currentTarget.value)} /></label>
            <label className="field">终点（选填）<input name="destination" value={destination} maxLength={120} placeholder="例如：市图书馆"
              disabled={busy} onChange={event => setDestination(event.currentTarget.value)} /></label>
          </div>
          <label className="field">出行方式名称（选填）<input name="custom_mode_name" value={customModeName} maxLength={40}
            placeholder="例如：共享单车、校园公交" disabled={busy} aria-describedby="mode-hint"
            onChange={event => setCustomModeName(event.currentTarget.value)} /></label>
          <p className="hint" id="mode-hint">填写自己的出行方式，并选择对应的计分类型；留空时使用计分类型的名称。</p>
          <div className="form-grid">
            <label className="field">计分类型<select name="mode" value={mode} disabled={busy} onChange={event => setMode(event.currentTarget.value as TripMode)}>
              {Object.entries(tripModes).map(([value, label]) => <option value={value} key={value}>按{label}计分</option>)}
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
    <TripHistoryList revision={historyRevision} onDetail={setDetail} />
    {resource.error && <p className="form-error" role="alert">{resource.error}</p>}
    {detail !== undefined && <TripPoints id={detail} onDismiss={() => setDetail(undefined)} />}
  </>;
}

const historyDefaults = { mode: 'all', status: 'all', search: '', start_date: '', end_date: '' };

function TripHistoryList({ revision, onDetail }: { revision: number; onDetail: (id: number) => void }) {
  const { api } = useWorkspace();
  const [draft, setDraft] = useState(historyDefaults);
  const [filters, setFilters] = useState(historyDefaults);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const resource = useResource(useCallback(() => {
    const query = new URLSearchParams({ page: String(page), page_size: String(pageSize), timezone: zone });
    for (const [name, value] of Object.entries(filters)) if (value) query.set(name, value);
    return api<TripHistory>('/trips/history?' + query);
  }, [api, filters, page, pageSize, revision]));
  const history = resource.data;
  const current = history?.page ?? page;
  const pages = history?.pages ?? 1;
  const first = Math.max(1, Math.min(current - 2, pages - 4));
  const pageNumbers = Array.from({ length: Math.min(5, pages) }, (_, index) => first + index);
  const section = useRef<HTMLElement>(null);
  function turnPage(next: number) {
    setPage(next);
    section.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function reset() {
    setDraft(historyDefaults);
    setFilters(historyDefaults);
    setPage(1);
  }
  return <section className="surface section-gap trip-history" ref={section} aria-labelledby="trip-history-title">
    <div className="surface-title"><h3 id="trip-history-title">我的绿色行程</h3><span className="tag">按行程时间 · 从新到旧</span></div>
    <Filter value={filters.mode} options={[{ value: 'all', label: '全部类型' }, ...Object.entries(tripModes).map(([value, label]) => ({ value, label }))]}
      onChange={mode => { setDraft(old => ({ ...old, mode })); setFilters(old => ({ ...old, mode })); setPage(1); }} />
    <form className="filter-form trip-history-filter" onSubmit={event => {
      event.preventDefault();
      setFilters({ ...draft, search: draft.search.trim() });
      setPage(1);
    }}>
      <label className="field trip-history-search">搜索行程<input type="search" value={draft.search} maxLength={72} placeholder="行程编号 / 自定义出行名称"
        onChange={event => setDraft({ ...draft, search: event.currentTarget.value })} /></label>
      <label className="field">开始日期<input type="date" value={draft.start_date} max={draft.end_date || undefined}
        onChange={event => setDraft({ ...draft, start_date: event.currentTarget.value })} /></label>
      <label className="field">结束日期<input type="date" value={draft.end_date} min={draft.start_date || undefined}
        onChange={event => setDraft({ ...draft, end_date: event.currentTarget.value })} /></label>
      <label className="field">积分状态<select value={draft.status} onChange={event => setDraft({ ...draft, status: event.currentTarget.value })}>
        <option value="all">全部状态</option><option value="AWARDED">已到账</option><option value="PENDING">待入账</option>
      </select></label>
      <button type="submit" className="primary">查询</button>
      <button type="button" className="outline" onClick={reset}>重置</button>
    </form>
    <p className="hint">分类按计分类型归类，自定义名称可搜索。日期包含所选结束日。</p>
    <div aria-busy={resource.loading}>
    {resource.error ? <div role="alert"><p className="form-error">{resource.error}</p><button type="button" className="outline" onClick={resource.reload}>重新加载</button></div>
      : !history ? <Loading /> : <>
      <Table columns={['行程编号', '行程时间', '方式', '距离', '减碳量', '积分', '来源/规则', '状态']}
        empty={!history.items.length ? '当前条件下没有行程，可调整筛选条件或新增行程。' : undefined}>
        {history.items.map(trip => <tr key={trip.id}>
          <td><code className="code-id" title={trip.client_trip_id}>{trip.client_trip_id}</code>
            <div className="hint" style={{ maxWidth: 260, overflowWrap: 'anywhere' }}>
              {trip.origin || trip.destination ? `${trip.origin || '起点未填写'} → ${trip.destination || '终点未填写'}` : '地点未填写'}
            </div></td>
          <td className="nowrap">{time(trip.created_at)}</td>
          <td>{trip.mode_name}{trip.custom_mode_name && <div className="hint">按{tripModes[trip.mode]}计分</div>}</td>
          <td className="nowrap">{trip.distance_km.toFixed(2)} km</td>
          <td className="nowrap">{trip.saved_kg.toFixed(3)} kg</td>
          <td className="plus">{trip.status === 'AWARDED' ? '+' : '预计 '}{trip.points}</td>
          <td><span className="cell-inline"><span>{sourceLabels[trip.source]} · {trip.rule_version || '—'}</span><button type="button" className="small-action" onClick={() => onDetail(trip.id)}>积分明细</button></span></td>
          <td className="nowrap"><Status pending={trip.status === 'PENDING'}>{trip.status === 'AWARDED' ? '已到账' : '待入账'}</Status></td>
        </tr>)}
      </Table>
      <div className="trip-history-footer">
        <span className="hint" role="status">共 {format(history.total)} 条{history.total > 0 && ` · 当前 ${(current - 1) * pageSize + 1}–${Math.min(current * pageSize, history.total)} 条`}</span>
        <label className="trip-history-size">每页 <select value={pageSize} onChange={event => { setPageSize(Number(event.currentTarget.value)); setPage(1); }}>
          {[10, 20, 50].map(size => <option key={size} value={size}>{size} 条</option>)}
        </select></label>
        <nav className="page-controls" aria-label="行程分页">
          <button type="button" className="outline" disabled={resource.loading || current === 1} onClick={() => turnPage(current - 1)}>上一页</button>
          {first > 1 && <><button type="button" className="outline" onClick={() => turnPage(1)} aria-label="第 1 页">1</button>{first > 2 && <span>…</span>}</>}
          {pageNumbers.map(number => <button type="button" key={number} className={number === current ? 'primary' : 'outline'}
            aria-current={number === current ? 'page' : undefined} aria-label={`第 ${number} 页`} disabled={resource.loading}
            onClick={() => turnPage(number)}>{number}</button>)}
          {first + pageNumbers.length <= pages && <>{first + pageNumbers.length < pages && <span>…</span>}<button type="button" className="outline" onClick={() => turnPage(pages)} aria-label={`第 ${pages} 页`}>{pages}</button></>}
          <button type="button" className="outline" disabled={resource.loading || current === pages} onClick={() => turnPage(current + 1)}>下一页</button>
        </nav>
      </div>
    </>}
    </div>
  </section>;
}

function TripPoints({ id, onDismiss }: { id: number; onDismiss: () => void }) {
  const { api } = useWorkspace();
  const { data: trip, error } = useResource(useCallback(() => api<TripDetail>('/trips/' + id), [api, id]));
  const check = trip?.verification;
  const rule = trip?.calculation;
  const status = { MATCHED: '已核对', PENDING: '待入账', MISMATCH: '记录不一致' };
  return <Modal title="行程积分明细" onDismiss={onDismiss}>
    {trip && <p style={{ overflowWrap: 'anywhere' }}>起点：{trip.origin || '未填写'} → 终点：{trip.destination || '未填写'}</p>}
    {!trip ? <Loading error={error} /> : !check || !rule
      ? <p>此行程记录为 {trip.points} 分。历史数据缺少当时的规则快照，无法复算。</p>
      : <div role="status">
        <p>计分规则 <strong>{trip.rule_version}</strong> · {trip.mode_name}（按{tripModes[trip.mode]}计分）</p>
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
    {wallet && <>
      <div id="wallet-summary" className="cards cards-3">
        <Stat tone="emerald" label="可用余额" value={format(wallet.balance)} note="当前可用积分" icon="✳" />
        <Stat tone="blue" label="累计收入" value={format(wallet.total_earned)} note="全量账本统计" icon="↗" />
        <Stat tone="amber" label="累计支出" value={format(wallet.total_spent)} note="全量账本统计" icon="◇" />
      </div>
      {(wallet.total_earned > 0 || wallet.total_spent > 0) && <section className="surface" style={{ marginBottom: 20 }}>
        <div className="surface-title" style={{ marginBottom: 6 }}><h3>收支结构概览</h3><span className="tag">{wallet.consistent ? '账本已核对一致' : '待核验'}</span></div>
        <RatioStrip items={[
          { key: 'balance', label: '当前结余', value: Math.max(0, wallet.balance), color: '#10b981', display: format(wallet.balance) + ' 分' },
          { key: 'spent', label: '累计兑换支出', value: wallet.total_spent, color: '#f59e0b', display: format(wallet.total_spent) + ' 分' },
        ]} />
      </section>}
    </>}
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
          <td><span className="cell-inline"><Status pending={row.status === 'TO_FULFILL'}>{orderLabels[row.status]}</Status>{row.status === 'TO_FULFILL' &&
            <ActionButton className="small-action" run={() => refund(row.id)}>申请退款</ActionButton>}</span></td>
        </tr>)}
      </Table>}
    </div>
  </>;
}
