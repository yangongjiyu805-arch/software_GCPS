import { useCallback, useRef, useState } from 'react';
import { ApiError, errorMessage, operationId } from './api';
import type { MerchantSummary, Product, Redemption, RedemptionResult, WalletData } from './models';
import { Filter, Loading, PageHead, format, useResource, useWorkspace } from './shared';

const icons: Record<string, string> = { train: '🚇', bike: '🚲', bag: '🛍️', plant: '🪴', coffee: '☕', leaf: '🌱', gift: '🎁' };
type Intent = { product_id: number; request_id: string; name: string };
type Recommendations = {
  profile: { days: number; trip_count: number; balance: number; modes: { name: string; count: number; distance_km: number }[] };
  items: { product_id: number; reason: string }[];
  model: string | null;
  cached: boolean;
  notice: string;
};

function readIntent(key: string): Intent | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) || 'null');
    return value && typeof value.product_id === 'number' && typeof value.request_id === 'string' && typeof value.name === 'string'
      ? value : null;
  } catch { return null; }
}

export function Mall({ active }: { active: boolean }) {
  const { api, user, navigate, notify } = useWorkspace();
  const prefix = 'gg_redemption_' + user.id + '_';
  const [pending, setPending] = useState(() => Object.keys(sessionStorage).filter(key => key.startsWith(prefix))
    .map(readIntent).filter((intent): intent is Intent => intent !== null));
  const [last, setLast] = useState<Redemption>();
  const [merchant, setMerchant] = useState<number | 'all'>('all');
  const [category, setCategory] = useState('');
  const [recommendations, setRecommendations] = useState<Recommendations>();
  const [recommending, setRecommending] = useState(false);
  const [recommendationError, setRecommendationError] = useState('');
  const recommendationPending = useRef(false);
  const sending = useRef(new Set<string>());
  const [, setRevision] = useState(0);
  const resource = useResource(useCallback(async () => {
    const [products, wallet, merchants] = await Promise.all([
      api<Product[]>('/products'), api<WalletData>('/wallet'), api<MerchantSummary[]>('/merchants'),
    ]);
    return { products, wallet, merchants };
  }, [api]), active);

  async function submit(intent: Intent) {
    if (sending.current.has(intent.request_id)) return;
    sending.current.add(intent.request_id);
    setRevision(value => value + 1);
    const key = prefix + intent.product_id;
    let resolved = false;
    try {
      const result = await api<RedemptionResult>('/redemptions', 'POST', { product_id: intent.product_id, request_id: intent.request_id });
      if (!result?.redemption) throw new Error('未收到订单确认，请重试同一笔兑换');
      setLast(result.redemption);
      setRecommendations(undefined);
      resolved = true;
      notify('订单 #' + result.redemption.id + ' 已确认，当前余额 ' + format(result.balance) + ' 积分');
    } catch (error) {
      resolved = error instanceof ApiError && [400, 404, 409, 422].includes(error.status);
      notify(errorMessage(error));
    } finally {
      sending.current.delete(intent.request_id);
      setRevision(value => value + 1);
      if (resolved) {
        if (readIntent(key)?.request_id === intent.request_id) sessionStorage.removeItem(key);
        setPending(old => old.filter(item => item.request_id !== intent.request_id));
        resource.reload();
      }
    }
  }

  async function recommend() {
    if (recommendationPending.current) return;
    recommendationPending.current = true;
    setRecommending(true);
    setRecommendationError('');
    try {
      setRecommendations(await api<Recommendations>('/products/recommendations', 'POST'));
      resource.reload();
    } catch (error) {
      setRecommendationError(errorMessage(error));
    } finally {
      recommendationPending.current = false;
      setRecommending(false);
    }
  }

  if (!active) return null;
  if (!resource.data) return <Loading error={resource.error} />;
  const { products, wallet, merchants } = resource.data;
  const categories = [...new Set(products.map(product => product.category))];
  const shown = products.filter(product => (merchant === 'all' || product.merchant_id === merchant)
    && (!category || product.category === category));

  function redeem(product: Product) {
    if (!product.stock || wallet.balance < product.cost || readIntent(prefix + product.id)) return;
    if (!window.confirm('确认兑换「' + product.name + '」？\n扣除 ' + product.cost + ' 积分，按当前余额计算，兑换后剩余 '
      + (wallet.balance - product.cost) + ' 积分。')) return;
    const intent = { product_id: product.id, request_id: operationId('redeem'), name: product.name };
    sessionStorage.setItem(prefix + product.id, JSON.stringify(intent));
    setPending(old => [...old, intent]);
    void submit(intent);
  }
  return <>
    <PageHead tag="REWARDS MARKETPLACE" title="积分兑换商城" description="查看全部商品，或选择指定商户和品类。">
      <span className="pill">当前积分 {format(wallet.balance)}</span>
    </PageHead>
    <section className="surface section-gap" style={{ marginBottom: 22 }} aria-labelledby="recommendation-title" aria-busy={recommending}>
      <div className="surface-title"><h3 id="recommendation-title">为你的绿色出行挑好物</h3><span className="tag">Green Go AI</span></div>
      <p className="sub">结合近 7 天出行偏好、当前积分和在售商品，推荐适合你的兑换好物。</p>
      <button type="button" className="primary" disabled={recommending} onClick={() => void recommend()}>
        {recommending ? '正在分析出行偏好…' : recommendations ? '更新我的推荐' : '根据我的出行推荐'}
      </button>
      <p className="hint">点击后生成推荐，近期相同数据会复用结果。仅发送出行汇总和积分信息。</p>
      {recommendationError && <p className="form-error" role="alert">{recommendationError}</p>}
      {recommendations && <div aria-live="polite">
        <p>近 {recommendations.profile.days} 天共 {recommendations.profile.trip_count} 次出行
          {recommendations.profile.modes.length > 0 && ' · ' + recommendations.profile.modes.map(mode => `${mode.name} ${mode.count} 次`).join('、')}
          {recommendations.profile.trip_count === 0 && ' · 先根据积分和商品用途为你挑选'}</p>
        <div className="product-grid">{recommendations.items.map(item => {
          const product = products.find(product => product.id === item.product_id);
          if (!product) return null;
          const unresolved = pending.some(intent => intent.product_id === product.id);
          return <div className="product-card" key={product.id}><div className="product-body">
            <span className="tag">{product.category}</span><div className="product-name">{product.name}</div>
            <p style={{ overflowWrap: 'anywhere' }}>{item.reason}</p>
            <div className="product-meta"><span>库存 {product.stock}</span><strong>{format(product.cost)} 积分</strong></div>
            <button type="button" className="primary" disabled={!product.stock || unresolved || product.cost > wallet.balance}
              onClick={() => redeem(product)}>{!product.stock ? '已售罄' : unresolved ? '兑换结果待确认' : product.cost > wallet.balance ? '积分不足' : '兑换这件好物'}</button>
          </div></div>;
        })}</div>
        <p className="hint">{recommendations.notice}{recommendations.cached && ' · 已复用近期推荐'}</p>
      </div>}
    </section>
    {last && <section className="surface" style={{ marginBottom: 22 }} role="status">
      <h3>订单 #{last.id} 已确认</h3>
      <p>{last.product_name} · 订单扣分 <strong>{last.points} 分</strong> · 当前可用余额 <strong>{format(wallet.balance)} 分</strong></p>
      <div className="row-actions">
        <button type="button" className="primary" onClick={() => navigate('orders')}>查看订单与核销状态</button>
        <button type="button" className="outline" onClick={() => navigate('wallet')}>核对积分账本</button>
      </div>
    </section>}
    <div className="row-actions"><p className="hint">记录出行后，已到账的积分可以兑换商品。</p>
      <button type="button" className="small-action" onClick={() => navigate('journey')}>去记录出行</button></div>
    <div id="pending-redemption" role="status">{pending.map(intent => <div className="surface" key={intent.request_id}>
      <strong>{intent.name}</strong> · {sending.current.has(intent.request_id) ? '正在确认兑换…' : '上次兑换的结果待确认。'}{' '}
      <button type="button" className="small-action" disabled={sending.current.has(intent.request_id)} onClick={() => void submit(intent)}>重试同一笔兑换</button>
    </div>)}</div>
    <Filter value={merchant} onChange={setMerchant} options={[{ value: 'all', label: '全部商户' },
      ...merchants.map(item => ({ value: item.id, label: item.display_name + '（' + item.product_count + '）' }))]} />
    <Filter value={category} onChange={setCategory} options={[{ value: '', label: '全部品类' },
      ...categories.map(name => ({ value: name, label: name }))]} />
    {resource.error && <p className="form-error" role="alert">{resource.error}</p>}
    <div className="product-grid">{shown.length ? shown.map(product => {
      const unresolved = pending.some(item => item.product_id === product.id);
      const missing = product.cost - wallet.balance;
      return <div className="product-card" key={product.id}>
        <div className="product-art" aria-hidden="true">{icons[product.icon] || '🎁'}</div>
        <div className="product-body">
          <span className="tag">{product.merchant_name || '商户'} · {product.category}</span>
          <div className="product-name">{product.name}</div><div className="product-desc">{product.description}</div>
          <div className="product-meta"><span>库存 {product.stock}</span><strong>{format(product.cost)} 积分</strong></div>
          <div className="product-bottom"><button type="button" className="primary" disabled={!product.stock || unresolved || missing > 0}
            onClick={() => redeem(product)}>{!product.stock ? '已售罄' : unresolved ? '兑换结果待确认' : missing > 0
              ? '还差 ' + format(missing) + ' 积分' : '兑换 · ' + format(product.cost) + ' 积分'}</button></div>
        </div>
      </div>;
    }) : <p className="empty">暂时没有商品</p>}</div>
  </>;
}
