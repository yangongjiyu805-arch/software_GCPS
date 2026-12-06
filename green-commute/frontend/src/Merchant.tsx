import { useCallback, useRef, useState } from 'react';
import { operationId } from './api';
import type { OrderStatus, Product, Redemption, SettlementStatus } from './models';
import { orderLabels, settlementLabels } from './models';
import { ActionButton, Filter, FormDialog, Loading, PageHead, Stat, Status, Table, field, format, time, useResource, useWorkspace } from './shared';
import { ColumnBarChart, DonutChart, RatioStrip } from './Charts';

type Category = { id: number; name: string };
type SettlementDetail = {
  redemption_id: number; merchant_id: number; points: number; status: SettlementStatus;
  created_at: string; settled_at: string | null; cancelled_at: string | null;
};
type MerchantOrder = { redemption: Redemption; settlement: SettlementDetail; settlement_status: SettlementStatus };
type InventoryMovement = {
  id: number; product_id: number; kind: string; operation_id: string; reference_id: number | null;
  quantity: number; before_stock: number; after_stock: number; note: string; created_at: string;
};
type InventoryHistory = { product: Product; movements: InventoryMovement[] };
type OrderFilter = 'ALL' | Exclude<OrderStatus, 'PROCESSING'>;
type Editor = { type: 'product'; product?: Product } | { type: 'stock'; product: Product } | { type: 'category' };

const iconLabels = { train: '地铁', bike: '自行车', bag: '环保袋', plant: '植物', coffee: '咖啡', leaf: '绿叶', gift: '礼品' };
const movementLabels: Record<string, string> = {
  OPENING: '初始入库', ADJUSTMENT: '手动调整', REDEMPTION: '兑换扣减', REFUND: '退款回补',
};
const orderFilters: { value: OrderFilter; label: string }[] = [
  { value: 'ALL', label: '全部' }, { value: 'TO_FULFILL', label: '待核销' },
  { value: 'FULFILLED', label: '已核销' }, { value: 'REFUNDED', label: '已退款' },
];
const barPalette = ['#059669', '#0ea5e9', '#2563eb', '#6366f1', '#8b5cf6', '#06b6d4', '#f59e0b'];

function useMerchantData() {
  const { api } = useWorkspace();
  return useResource(useCallback(async () => {
    const [products, orders, categories] = await Promise.all([
      api<Product[]>('/merchant/products'),
      api<MerchantOrder[]>('/merchant/orders'),
      api<Category[]>('/merchant/categories'),
    ]);
    return { products, orders, categories };
  }, [api]));
}

export function Merchant() {
  const { api, navigate, notify } = useWorkspace();
  const resource = useMerchantData();
  const [editor, setEditor] = useState<Editor>();
  if (!resource.data) return <Loading error={resource.error} />;
  const { products, orders, categories } = resource.data;
  const active = products.filter(p => p.active);
  const lowStock = active.filter(p => p.stock <= 5);
  const pendingOrders = orders.filter(o => o.redemption.status === 'TO_FULFILL');
  const orderCount = (status: OrderFilter) => status === 'ALL' ? orders.length : orders.filter(o => o.redemption.status === status).length;
  const settledPts = orders.filter(o => o.settlement_status === 'SETTLED').reduce((s, o) => s + o.redemption.points, 0);

  const catCounts = new Map<string, { count: number; stock: number }>();
  for (const p of active) {
    const cur = catCounts.get(p.category) ?? { count: 0, stock: 0 };
    cur.count += 1;
    cur.stock += p.stock;
    catCounts.set(p.category, cur);
  }
  const categoryBars = [...catCounts.entries()].map(([name, info], idx) => ({
    key: name, label: name, value: info.count, sub: '库存 ' + format(info.stock) + ' 件', color: barPalette[idx % barPalette.length],
  }));

  return <>
    <PageHead tag="MERCHANT OVERVIEW" title="商户概览" description="查看本店经营指标、订单履约态势、商品供给与库存健康度。">
      <div className="row-actions">
        <button className="outline" type="button" onClick={() => navigate('merchant-orders')}>订单核销（{pendingOrders.length}）</button>
        <button className="primary" type="button" id="new-product" onClick={() => setEditor({ type: 'product' })}>＋ 新增商品</button>
      </div>
    </PageHead>

    <div className="cards">
      <Stat tone="blue" label="在售商品" value={format(active.length)} note={'共 ' + format(products.length) + ' 件 / ' + categories.length + ' 个品类'} icon="◇" />
      <Stat tone="amber" label="待核销订单" value={format(pendingOrders.length)} note={'累计收到 ' + format(orders.length) + ' 笔兑换'} icon="▣" />
      <Stat tone="emerald" label="已结算积分" value={format(settledPts)} note={'已核销 ' + format(orderCount('FULFILLED')) + ' 笔订单'} icon="▦" />
      <Stat tone="rose" label="库存预警" value={format(lowStock.length)} note="在售库存不高于 5 件" icon="!" />
    </div>

    <div className="admin-bento-triple">
      <section className="surface">
        <div className="surface-title"><h3>订单履约分布</h3><span className="tag">共 {format(orders.length)} 笔</span></div>
        <p className="sub">待核销、已核销与已退款订单比例</p>
        <DonutChart
          slices={[
            { key: 'to_fulfill', label: '待核销', value: orderCount('TO_FULFILL'), color: '#f59e0b', display: orderCount('TO_FULFILL') + ' 笔' },
            { key: 'fulfilled', label: '已核销', value: orderCount('FULFILLED'), color: '#10b981', display: orderCount('FULFILLED') + ' 笔' },
            { key: 'refunded', label: '已退款', value: orderCount('REFUNDED'), color: '#f43f5e', display: orderCount('REFUNDED') + ' 笔' },
          ]}
          centerValue={format(orders.length)}
          centerLabel="总订单"
          emptyText="收到市民兑换订单后，此处显示履约状态占比。"
        />
      </section>

      <section className="surface">
        <div className="surface-title"><h3>品类供给分布</h3><span className="tag">{categoryBars.length} 个品类</span></div>
        <p className="sub">本店各品类在售商品数量分布</p>
        {categoryBars.length > 0 ? <ColumnBarChart data={categoryBars} unit=" 件" /> : <p className="empty">暂无在售商品</p>}
      </section>

      <section className="surface">
        <div className="surface-title"><h3>商品库存健康度</h3><span className="tag">共 {format(products.length)} 件</span></div>
        <p className="sub">追踪充足库存、低库存预警及售罄商品比例</p>
        {products.length > 0 ? <RatioStrip items={[
          { key: 'healthy', label: '充足 (>5)', value: products.filter(p => p.stock > 5).length, color: '#10b981', display: products.filter(p => p.stock > 5).length + ' 件' },
          { key: 'low', label: '预警 (1–5)', value: products.filter(p => p.stock > 0 && p.stock <= 5).length, color: '#f59e0b', display: products.filter(p => p.stock > 0 && p.stock <= 5).length + ' 件' },
          { key: 'empty', label: '售罄 (0)', value: products.filter(p => p.stock === 0).length, color: '#f43f5e', display: products.filter(p => p.stock === 0).length + ' 件' },
        ]} /> : <p className="hint">上架商品后即可查看库存健康分布。</p>}
        <hr className="line" />
        <div className="row-actions">
          <button type="button" className="outline" onClick={() => navigate('merchant-products')}>进入商品管理 ↗</button>
          <button type="button" className="outline" onClick={() => navigate('merchant-inventory')}>查看库存流水 ↗</button>
        </div>
      </section>
    </div>

    <div className="grid-two">
      <section className="surface">
        <div className="surface-title">
          <h3>待核销订单速览</h3>
          <button type="button" className="link" onClick={() => navigate('merchant-orders')}>全部订单 ↗</button>
        </div>
        {pendingOrders.length ? pendingOrders.slice(0, 5).map(({ redemption: order }) => <div className="admin-row" key={order.id}>
          <div>
            <strong>#{order.id} · {order.product_name}</strong>
            <small>{format(order.points)} 积分 · {time(order.created_at)}</small>
          </div>
          <ActionButton className="small-action" run={async () => {
            await api('/merchant/orders/' + order.id + '/fulfill', 'POST');
            notify('订单核销成功');
            resource.reload();
          }}>确认核销</ActionButton>
        </div>) : <p className="empty">当前没有待核销订单</p>}
      </section>

      <section className="surface">
        <div className="surface-title">
          <h3>低库存预警商品</h3>
          <button type="button" className="link" onClick={() => navigate('merchant-inventory')}>库存管理 ↗</button>
        </div>
        {lowStock.length ? lowStock.slice(0, 5).map(product => <div className="admin-row" key={product.id}>
          <div>
            <strong>{product.name}</strong>
            <small>{product.category} · 当前剩余 {format(product.stock)} 件</small>
          </div>
          <button type="button" className="small-action" onClick={() => setEditor({ type: 'stock', product })}>快速补货</button>
        </div>) : <p className="empty">全部在售商品库存充足</p>}
      </section>
    </div>

    {editor?.type === 'product' && <ProductForm product={editor.product} categories={categories}
      onDismiss={() => setEditor(undefined)} reload={resource.reload} />}
    {editor?.type === 'stock' && <StockForm product={editor.product} onDismiss={() => setEditor(undefined)} reload={resource.reload} />}
  </>;
}

export function MerchantProducts() {
  const { api, notify } = useWorkspace();
  const resource = useMerchantData();
  const [catFilter, setCatFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'OFF'>('ALL');
  const [keyword, setKeyword] = useState('');
  const [pageIndex, setPageIndex] = useState(1);
  const [editor, setEditor] = useState<Editor>();
  if (!resource.data) return <Loading error={resource.error} />;
  const { products, categories } = resource.data;

  const filtered = products.filter(p => {
    if (catFilter !== 'ALL' && p.category !== catFilter) return false;
    if (statusFilter === 'ACTIVE' && !p.active) return false;
    if (statusFilter === 'OFF' && p.active) return false;
    if (keyword.trim() && !p.name.toLowerCase().includes(keyword.trim().toLowerCase())) return false;
    return true;
  });
  const pageSize = 12;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(pageIndex, totalPages);
  const pageItems = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return <>
    <PageHead tag="PRODUCT CATALOG" title="商品管理" description="维护本店商品上下架、积分定价、品类分组与库存调整。">
      <div className="row-actions">
        <button className="outline" type="button" onClick={() => setEditor({ type: 'category' })}>＋ 新增品类</button>
        <button className="primary" type="button" id="new-product" onClick={() => setEditor({ type: 'product' })}>＋ 新增商品</button>
      </div>
    </PageHead>

    <section className="surface">
      <div className="surface-title">
        <h3>商品列表</h3>
        <span className="account-note">筛选结果 {format(filtered.length)} / 共 {format(products.length)} 件</span>
      </div>
      <div className="filter-form" style={{ marginTop: 4 }}>
        <label className="field">搜索商品<input value={keyword} placeholder="输入商品名称关键词" onChange={e => { setKeyword(e.currentTarget.value); setPageIndex(1); }} /></label>
        <label className="field">上下架状态<select value={statusFilter} onChange={e => { setStatusFilter(e.currentTarget.value as 'ALL' | 'ACTIVE' | 'OFF'); setPageIndex(1); }}>
          <option value="ALL">全部状态</option><option value="ACTIVE">在售</option><option value="OFF">已下架</option>
        </select></label>
        <button type="button" className="outline" onClick={() => { setCatFilter('ALL'); setStatusFilter('ALL'); setKeyword(''); setPageIndex(1); }}>重置筛选</button>
      </div>
      <Filter value={catFilter} onChange={val => { setCatFilter(val); setPageIndex(1); }} options={[
        { value: 'ALL', label: '全部品类（' + products.length + '）' },
        ...categories.map(c => ({ value: c.name, label: c.name + '（' + products.filter(p => p.category === c.name).length + '）' })),
      ]} />
      <Table columns={['商品', '品类', '积分价格', '库存', '状态', '操作']} empty={!pageItems.length ? '暂无符合条件的商品' : undefined}>
        {pageItems.map(product => <tr key={product.id}>
          <td><strong>{product.name}</strong></td>
          <td className="nowrap"><span className="tag">{product.category}</span></td>
          <td className="nowrap">{format(product.cost)} 积分</td>
          <td className="nowrap">{product.stock <= 5 ? <Status pending>{product.stock ? format(product.stock) + ' · 预警' : '售罄'}</Status> : format(product.stock)}</td>
          <td className="nowrap"><Status pending={!product.active}>{product.active ? '在售' : '已下架'}</Status></td>
          <td><div className="row-actions">
            <button className="outline" type="button" onClick={() => setEditor({ type: 'product', product })}>编辑</button>
            <button className="outline" type="button" onClick={() => setEditor({ type: 'stock', product })}>调整库存</button>
            <ActionButton className="outline" run={async () => {
              await api('/merchant/products/' + product.id, 'PATCH', { active: !product.active });
              notify(product.active ? '商品已下架' : '商品已上架');
              resource.reload();
            }}>{product.active ? '下架' : '上架'}</ActionButton>
          </div></td>
        </tr>)}
      </Table>
      {totalPages > 1 && <div className="page-controls">
        <button type="button" className="outline" disabled={currentPage <= 1} onClick={() => setPageIndex(currentPage - 1)}>上一页</button>
        <span>第 {currentPage} / {totalPages} 页</span>
        <button type="button" className="outline" disabled={currentPage >= totalPages} onClick={() => setPageIndex(currentPage + 1)}>下一页</button>
      </div>}
    </section>

    {editor?.type === 'product' && <ProductForm product={editor.product} categories={categories}
      onDismiss={() => setEditor(undefined)} reload={resource.reload} />}
    {editor?.type === 'stock' && <StockForm product={editor.product} onDismiss={() => setEditor(undefined)} reload={resource.reload} />}
    {editor?.type === 'category' && <FormDialog title="新增品类" onDismiss={() => setEditor(undefined)}
      save={fields => api<Category>('/merchant/categories', 'POST', { name: field(fields, 'name') })}
      onSaved={() => { notify('品类已创建'); resource.reload(); }}>
      <label className="field full">品类名称<input name="name" required maxLength={40} placeholder="例如：低碳饮品、环保日用" /></label>
    </FormDialog>}
  </>;
}

export function MerchantInventory() {
  const { api } = useWorkspace();
  const productsRes = useResource(useCallback(() => api<Product[]>('/merchant/products'), [api]));
  const [selectedId, setSelectedId] = useState<number>();
  const [editor, setEditor] = useState<Product>();
  const products = productsRes.data;
  const activeProductId = selectedId ?? products?.[0]?.id;
  const historyRes = useResource(
    useCallback(() => api<InventoryHistory>('/merchant/products/' + activeProductId + '/inventory'), [api, activeProductId]),
    activeProductId !== undefined,
  );
  if (!products) return <Loading error={productsRes.error} />;

  const lowStock = products.filter(p => p.stock > 0 && p.stock <= 5);
  const outStock = products.filter(p => p.stock === 0);
  const currentProduct = products.find(p => p.id === activeProductId);

  return <>
    <PageHead tag="INVENTORY AUDIT" title="库存管理" description="监控低库存预警商品，快速补货并追溯每笔库存变动审计流水。">
      {currentProduct && <button type="button" className="primary" onClick={() => setEditor(currentProduct)}>调整当前商品库存</button>}
    </PageHead>

    <div className="cards cards-3">
      <Stat tone="emerald" label="库存充足 (>5)" value={format(products.filter(p => p.stock > 5).length)} note="可正常供应兑换" icon="✓" />
      <Stat tone="amber" label="低库存预警 (1–5)" value={format(lowStock.length)} note="建议及时补货" icon="!" />
      <Stat tone="rose" label="已售罄 (0)" value={format(outStock.length)} note="居民当前无法兑换" icon="×" />
    </div>

    {(lowStock.length > 0 || outStock.length > 0) && <section className="surface" style={{ marginBottom: 20 }}>
      <div className="surface-title"><h3>预警与售罄清单</h3><span className="pill">{lowStock.length + outStock.length} 件需关注</span></div>
      <Table columns={['商品名称', '品类', '当前库存', '状态', '快捷操作']}>
        {[...outStock, ...lowStock].map(p => <tr key={p.id}>
          <td><strong>{p.name}</strong></td>
          <td><span className="tag">{p.category}</span></td>
          <td><Status pending>{p.stock === 0 ? '售罄' : format(p.stock) + ' 件'}</Status></td>
          <td>{p.active ? '在售' : '已下架'}</td>
          <td><div className="row-actions">
            <button type="button" className="small-action" onClick={() => setEditor(p)}>立即补货</button>
            <button type="button" className="outline" onClick={() => setSelectedId(p.id)}>查看流水</button>
          </div></td>
        </tr>)}
      </Table>
    </section>}

    <section className="surface">
      <div className="surface-title">
        <h3>单品库存变动流水</h3>
        {currentProduct && <span className="account-note">当前库存：{format(currentProduct.stock)} 件</span>}
      </div>
      <div className="filter-form" style={{ marginTop: 4 }}>
        <label className="field" style={{ minWidth: 280 }}>选择商品
          <select value={activeProductId ?? ''} onChange={e => setSelectedId(Number(e.currentTarget.value))}>
            {products.map(p => <option key={p.id} value={p.id}>{p.name}（库存 {p.stock}）</option>)}
          </select>
        </label>
        {currentProduct && <button type="button" className="outline" onClick={() => setEditor(currentProduct)}>调整该商品库存</button>}
      </div>
      {!historyRes.data ? <Loading error={historyRes.error} /> :
        <Table columns={['流水号', '变动类型', '变动数量', '变动前', '变动后', '操作编号', '备注', '时间']}
          empty={!historyRes.data.movements.length ? '该商品暂无库存变动流水' : undefined}>
          {historyRes.data.movements.map(m => <tr key={m.id}>
            <td className="nowrap">#{m.id}</td>
            <td className="nowrap"><span className="tag">{movementLabels[m.kind] || m.kind}</span></td>
            <td className={m.quantity > 0 ? 'plus' : 'minus'}>{m.quantity > 0 ? '+' : ''}{m.quantity}</td>
            <td className="nowrap">{format(m.before_stock)}</td>
            <td className="nowrap"><strong>{format(m.after_stock)}</strong></td>
            <td><code className="code-id" title={m.operation_id}>{m.operation_id}</code></td>
            <td>{m.note}</td>
            <td className="nowrap">{time(m.created_at)}</td>
          </tr>)}
        </Table>}
    </section>

    {editor && <StockForm product={editor} onDismiss={() => setEditor(undefined)} reload={() => { productsRes.reload(); historyRes.reload(); }} />}
  </>;
}

export function MerchantOrders() {
  const { api, notify } = useWorkspace();
  const resource = useResource(useCallback(() => api<MerchantOrder[]>('/merchant/orders'), [api]));
  const [filter, setFilter] = useState<OrderFilter>('ALL');
  if (!resource.data) return <Loading error={resource.error} />;
  const orders = resource.data;
  const orderCount = (status: OrderFilter) => status === 'ALL' ? orders.length : orders.filter(o => o.redemption.status === status).length;
  const selected = orders.filter(o => filter === 'ALL' || o.redemption.status === filter);

  return <>
    <PageHead tag="ORDER FULFILLMENT" title="订单核销" description="核验市民提交的商品兑换订单并确认线下或电子凭证履约。" />
    <div className="cards">
      <Stat tone="blue" label="全部兑换订单" value={format(orders.length)} note="本店累计收到订单" icon="▣" />
      <Stat tone="amber" label="待商户核销" value={format(orderCount('TO_FULFILL'))} note="需尽快核验履约" icon="◫" />
      <Stat tone="emerald" label="已完成核销" value={format(orderCount('FULFILLED'))} note="可进入平台结算" icon="✓" />
      <Stat tone="rose" label="用户已退款" value={format(orderCount('REFUNDED'))} note="积分已退回且库存已回补" icon="↶" />
    </div>

    <section className="surface">
      <div className="surface-title"><h3>兑换订单列表</h3><span className="account-note">按履约状态筛选</span></div>
      <Filter value={filter} onChange={setFilter} options={orderFilters.map(option => ({
        value: option.value, label: option.label + '（' + orderCount(option.value) + '）',
      }))} />
      <Table columns={['订单编号', '兑换商品', '积分额', '兑换时间', '履约状态', '结算状态', '操作']}
        empty={!selected.length ? '当前筛选条件下暂无兑换订单' : undefined}>
        {selected.map(({ redemption: order, settlement_status: settlement }) => <tr key={order.id}>
          <td className="nowrap">#{order.id}</td>
          <td><strong>{order.product_name}</strong></td>
          <td className="nowrap">{format(order.points)} 积分</td>
          <td className="nowrap">{time(order.created_at)}</td>
          <td className="nowrap"><Status pending={order.status === 'TO_FULFILL'}>{orderLabels[order.status]}</Status></td>
          <td className="nowrap"><span className="tag">{settlementLabels[settlement] || '处理中'}</span></td>
          <td className="nowrap">
            {order.status === 'TO_FULFILL' ? <ActionButton className="small-action" run={async () => {
              await api('/merchant/orders/' + order.id + '/fulfill', 'POST');
              notify('订单核销成功');
              resource.reload();
            }}>确认核销</ActionButton> : '—'}
          </td>
        </tr>)}
      </Table>
    </section>
  </>;
}

export function MerchantSettlements() {
  const { api } = useWorkspace();
  const resource = useResource(useCallback(() => api<MerchantOrder[]>('/merchant/orders'), [api]));
  const [statusFilter, setStatusFilter] = useState<SettlementStatus | 'ALL'>('ALL');
  if (!resource.data) return <Loading error={resource.error} />;
  const orders = resource.data;
  const settled = orders.filter(o => o.settlement_status === 'SETTLED');
  const pending = orders.filter(o => o.settlement_status === 'PENDING');
  const cancelled = orders.filter(o => o.settlement_status === 'CANCELLED');
  const settledPts = settled.reduce((s, o) => s + o.redemption.points, 0);
  const pendingPts = pending.reduce((s, o) => s + o.redemption.points, 0);
  const shown = orders.filter(o => statusFilter === 'ALL' || o.settlement_status === statusFilter);

  return <>
    <PageHead tag="MERCHANT SETTLEMENT" title="积分结算" description="核对本店已履约订单的平台积分清算进度与历史结算明细。" />
    <div className="cards cards-3">
      <Stat tone="emerald" label="已结算积分" value={format(settledPts)} note={'共 ' + settled.length + ' 笔已清算'} icon="✓" />
      <Stat tone="amber" label="待结算积分" value={format(pendingPts)} note={'共 ' + pending.length + ' 笔待平台清算'} icon="▦" />
      <Stat tone="rose" label="已取消清算单" value={format(cancelled.length)} note="对应用户退款订单" icon="↶" />
    </div>

    <section className="surface" style={{ marginBottom: 20 }}>
      <div className="surface-title"><h3>结算状态分布</h3><span className="tag">共 {format(orders.length)} 笔清算单</span></div>
      <DonutChart
        slices={[
          { key: 'settled', label: '已结算', value: settled.length, color: '#10b981', display: settled.length + ' 笔 · ' + format(settledPts) + ' 分' },
          { key: 'pending', label: '待结算', value: pending.length, color: '#f59e0b', display: pending.length + ' 笔 · ' + format(pendingPts) + ' 分' },
          { key: 'cancelled', label: '已取消', value: cancelled.length, color: '#94a3b8', display: cancelled.length + ' 笔' },
        ]}
        centerValue={format(settledPts)}
        centerLabel="已结算积分"
        emptyText="收到并核销兑换订单后，此处显示结算统计。"
      />
    </section>

    <section className="surface">
      <div className="surface-title"><h3>结算明细</h3><span className="account-note">商户核销完成后由平台管理员标记结算</span></div>
      <Filter value={statusFilter} onChange={setStatusFilter} options={[
        { value: 'ALL', label: '全部（' + orders.length + '）' },
        { value: 'PENDING', label: '待结算（' + pending.length + '）' },
        { value: 'SETTLED', label: '已结算（' + settled.length + '）' },
        { value: 'CANCELLED', label: '已取消（' + cancelled.length + '）' },
      ]} />
      <Table columns={['关联订单', '商品名称', '结算积分', '订单状态', '结算状态', '结算/创建时间']}
        empty={!shown.length ? '暂无结算明细记录' : undefined}>
        {shown.map(({ redemption: order, settlement, settlement_status: status }) => <tr key={order.id}>
          <td className="nowrap">#{order.id}</td>
          <td><strong>{order.product_name}</strong></td>
          <td className="plus">+{format(order.points)}</td>
          <td className="nowrap"><span className="tag">{orderLabels[order.status]}</span></td>
          <td className="nowrap"><Status pending={status === 'PENDING'}>{settlementLabels[status] || status}</Status></td>
          <td className="nowrap">{time(settlement?.settled_at || settlement?.cancelled_at || order.created_at)}</td>
        </tr>)}
      </Table>
    </section>
  </>;
}

function ProductForm({ product, categories, reload, onDismiss }: {
  product?: Product; categories: Category[]; reload: () => void; onDismiss: () => void;
}) {
  const { api, notify } = useWorkspace();
  const [category, setCategory] = useState(product?.category || '');
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [added, setAdded] = useState<Category[]>([]);
  const options = [...categories, ...added.filter(item => !categories.some(existing => existing.id === item.id))];
  return <>
    <FormDialog title={product ? '编辑商品' : '新增商品'} submitLabel={product ? '保存商品' : '上架商品'} onDismiss={onDismiss}
      save={fields => {
        const payload = {
          name: field(fields, 'name'), cost: Number(field(fields, 'cost')), category,
          icon: field(fields, 'icon'), description: field(fields, 'description'),
        };
        return product ? api('/merchant/products/' + product.id, 'PATCH', payload)
          : api('/merchant/products', 'POST', { ...payload, stock: Number(field(fields, 'stock')) });
      }}
      onSaved={() => { notify(product ? '商品已更新' : '商品已上架'); reload(); }}>
      <label className="field full">商品名称<input name="name" required minLength={2} maxLength={90} defaultValue={product?.name} /></label>
      <label className="field">积分价格<input name="cost" type="number" required min={1} max={100000} defaultValue={product?.cost ?? 20} /></label>
      {!product && <label className="field">初始库存<input name="stock" type="number" required min={0} max={100000} defaultValue={10} /></label>}
      <div className="field"><label htmlFor="product-category">品类</label><div className="inline-field">
        <select name="category" id="product-category" required value={category} onChange={event => setCategory(event.currentTarget.value)}>
          <option value="">请选择</option>{options.map(item => <option value={item.name} key={item.id}>{item.name}</option>)}
        </select>
        <button type="button" className="outline" onClick={() => setCreatingCategory(true)}>新增品类</button>
      </div></div>
      <label className="field">图标<select name="icon" defaultValue={product?.icon || 'gift'}>
        {Object.entries(iconLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label className="field full">商品说明<textarea name="description" maxLength={300} rows={3} defaultValue={product?.description} /></label>
    </FormDialog>
    {creatingCategory && <FormDialog title="新增品类" onDismiss={() => setCreatingCategory(false)}
      save={fields => api<Category>('/merchant/categories', 'POST', { name: field(fields, 'name') })}
      onSaved={created => { setAdded(old => [...old, created]); setCategory(created.name); notify('品类已创建'); reload(); }}>
      <label className="field full">品类名称<input name="name" required maxLength={40} /></label>
    </FormDialog>}
  </>;
}

function StockForm({ product, reload, onDismiss }: { product: Product; reload: () => void; onDismiss: () => void }) {
  const { api, notify } = useWorkspace();
  const pending = useRef<{ signature: string; id: string }>(null);
  return <FormDialog title="调整库存" onDismiss={onDismiss} save={fields => {
    const quantity = Number(field(fields, 'quantity'));
    const note = field(fields, 'note');
    if (quantity === 0) throw new Error('库存变动必须为非零整数');
    const signature = JSON.stringify([quantity, note]);
    if (pending.current?.signature !== signature) pending.current = { signature, id: operationId('stock') };
    return api('/merchant/products/' + product.id + '/inventory', 'POST', { quantity, note, operation_id: pending.current.id });
  }} onSaved={() => { notify('库存已更新'); reload(); }}>
    <p className="hint field full">{product.name} · 当前库存 {format(product.stock)} 件</p>
    <label className="field">变动数量<input type="number" name="quantity" min={-100000} max={100000} step={1} required placeholder="补货填正数，扣减填负数" /></label>
    <label className="field">备注<input name="note" required minLength={2} maxLength={200} /></label>
  </FormDialog>;
}
