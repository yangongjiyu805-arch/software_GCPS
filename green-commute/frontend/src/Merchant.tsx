import { useCallback, useRef, useState } from 'react';
import { operationId } from './api';
import type { OrderStatus, Product, Redemption, SettlementStatus } from './models';
import { orderLabels, settlementLabels } from './models';
import { ActionButton, Filter, FormDialog, Loading, PageHead, Stat, Status, Table, field, format, time, useResource, useWorkspace } from './shared';
import { DonutChart, RatioStrip } from './Charts';

type Category = { id: number; name: string };
type MerchantOrder = { redemption: Redemption; settlement_status: SettlementStatus };
type OrderFilter = 'ALL' | Exclude<OrderStatus, 'PROCESSING'>;
type Editor = { type: 'product'; product?: Product } | { type: 'stock'; product: Product };

const iconLabels = { train: '地铁', bike: '自行车', bag: '环保袋', plant: '植物', coffee: '咖啡', leaf: '绿叶', gift: '礼品' };
const orderFilters: { value: OrderFilter; label: string }[] = [
  { value: 'ALL', label: '全部' }, { value: 'TO_FULFILL', label: '待核销' },
  { value: 'FULFILLED', label: '已核销' }, { value: 'REFUNDED', label: '已退款' },
];

export function Merchant() {
  const { api, notify } = useWorkspace();
  const resource = useResource(useCallback(async () => {
    const [products, orders, categories] = await Promise.all([
      api<Product[]>('/merchant/products'), api<MerchantOrder[]>('/merchant/orders'), api<Category[]>('/merchant/categories'),
    ]);
    return { products, orders, categories };
  }, [api]));
  const [filter, setFilter] = useState<OrderFilter>('ALL');
  const [editor, setEditor] = useState<Editor>();
  if (!resource.data) return <Loading error={resource.error} />;
  const { products, orders, categories } = resource.data;
  const active = products.filter(product => product.active);
  const selected = orders.filter(order => filter === 'ALL' || order.redemption.status === filter);
  const orderCount = (status: OrderFilter) => status === 'ALL' ? orders.length : orders.filter(order => order.redemption.status === status).length;

  return <>
    <PageHead tag="MERCHANT CONSOLE" title="商户工作台" description="管理本店商品、库存和兑换订单。">
      <button className="primary" type="button" id="new-product" onClick={() => setEditor({ type: 'product' })}>新增商品</button>
    </PageHead>
    <div className="cards">
      <Stat tone="blue" label="在售商品" value={format(active.length)} note="当前在售商品" icon="◇" />
      <Stat tone="violet" label="兑换订单" value={format(orders.length)} note="收到的兑换请求" icon="▣" />
      <Stat tone="amber" label="待履约" value={format(orderCount('TO_FULFILL'))} note="等待商户核销" icon="◫" />
      <Stat tone="rose" label="库存预警" value={format(active.filter(item => item.stock <= 5).length)} note="库存不高于5件" icon="!" />
    </div>
    <div className="grid-two" style={{ marginBottom: 20 }}>
      <section className="surface">
        <div className="surface-title"><h3>订单履约分布</h3><span className="tag">共 {format(orders.length)} 笔</span></div>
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
        <div className="surface-title"><h3>商品库存健康度</h3><span className="tag">共 {format(products.length)} 件商品</span></div>
        <p className="sub">实时追踪充足库存、低库存预警及售罄商品比例</p>
        {products.length > 0 ? <RatioStrip items={[
          { key: 'healthy', label: '库存充足 (>5)', value: products.filter(p => p.stock > 5).length, color: '#10b981', display: products.filter(p => p.stock > 5).length + ' 件' },
          { key: 'low', label: '低库存预警 (1–5)', value: products.filter(p => p.stock > 0 && p.stock <= 5).length, color: '#f59e0b', display: products.filter(p => p.stock > 0 && p.stock <= 5).length + ' 件' },
          { key: 'empty', label: '已售罄 (0)', value: products.filter(p => p.stock === 0).length, color: '#f43f5e', display: products.filter(p => p.stock === 0).length + ' 件' },
        ]} /> : <p className="hint">上架商品后即可查看库存健康分布。</p>}
      </section>
    </div>
    <section className="surface"><h3>商品管理</h3>
      <Table columns={['商品', '品类', '积分价格', '库存', '状态', '操作']} empty={!products.length ? '暂无商品' : undefined}>
        {products.map(product => <tr key={product.id}>
          <td>{product.name}</td><td>{product.category}</td><td>{format(product.cost)}</td>
          <td>{product.stock <= 5 ? <Status pending>{product.stock ? format(product.stock) + ' · 预警' : '售罄'}</Status> : format(product.stock)}</td>
          <td>{product.active ? '在售' : '已下架'}</td>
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
    </section>
    <section className="surface section-gap">
      <div className="surface-title"><h3>兑换订单</h3><span className="account-note">可按状态查看</span></div>
      <Filter value={filter} onChange={setFilter} options={orderFilters.map(option => ({
        value: option.value, label: option.label + '（' + orderCount(option.value) + '）',
      }))} />
      {selected.length ? selected.map(({ redemption: order, settlement_status: settlement }) => <div className="admin-row" key={order.id}>
        <div><strong>#{order.id} · {order.product_name}</strong>
          <small>{format(order.points)} 积分 · {time(order.created_at)} · {settlementLabels[settlement] || '处理中'}</small></div>
        {order.status === 'TO_FULFILL' ? <ActionButton className="small-action" run={async () => {
          await api('/merchant/orders/' + order.id + '/fulfill', 'POST');
          notify('订单核销成功');
          resource.reload();
        }}>确认核销</ActionButton> : <Status>{orderLabels[order.status]}</Status>}
      </div>) : <p className="empty">尚无兑换订单</p>}
    </section>
    {editor?.type === 'product' && <ProductForm product={editor.product} categories={categories}
      onDismiss={() => setEditor(undefined)} reload={resource.reload} />}
    {editor?.type === 'stock' && <StockForm product={editor.product} onDismiss={() => setEditor(undefined)} reload={resource.reload} />}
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
