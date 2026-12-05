'use strict';
const $=selector=>document.querySelector(selector);
const state={token:sessionStorage.getItem('gg_token'),user:null,page:null,session:0,controller:new AbortController(),aiHistory:[],aiDraft:'',aiRequest:null,selectedSupportId:null};
const icons={dashboard:'◫',journey:'↗',mall:'◇',wallet:'▤',orders:'▣',merchant:'▦',admin:'⚙',accounts:'◉'};
const names={dashboard:'我的概览',journey:'记录出行',mall:'积分商城',wallet:'积分账本',orders:'我的兑换',
  merchant:'商户工作台',admin:'运营管理',accounts:'账号管理',profile:'个人信息'};
const rolePages={
  resident:['dashboard','journey','mall','wallet','orders','support','assistant'],
  merchant:['merchant','support','assistant'],
  admin:['admin','accounts','support','assistant']
};
const productIcons={train:'🚇',bike:'🚲',bag:'🛍️',plant:'🪴',coffee:'☕',leaf:'🌱',gift:'🎁'};
const fmt=n=>Number(n||0).toLocaleString('zh-CN');
const safe=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const time=t=>t?new Date(t).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'-';

let toastTimer;
function toast(message){
  if(!message)return;
  const element=$('#toast');
  element.textContent=message;
  element.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>element.classList.remove('show'),3300);
}

async function api(path,method='GET',body){
  const {session,token,controller}=state;
  const headers={Accept:'application/json'};
  if(body!==undefined)headers['Content-Type']='application/json';
  if(token)headers.Authorization='Bearer '+token;
  let response;
  try{
    response=await fetch('/api'+path,{method,headers,body:JSON.stringify(body),cache:'no-store',signal:controller.signal});
  }catch(error){
    if(state.session!==session)throw new DOMException('','AbortError');
    throw new Error('连接失败，请稍后重试');
  }
  const data=await response.json().catch(()=>null);
  if(state.session!==session)throw new DOMException('','AbortError');
  if(!response.ok){
    if(response.status===401 && token)logout(true);
    const detail=data?.detail;
    const error=new Error(Array.isArray(detail)?detail.map(item=>item.msg).join('；'):detail||'请求失败，请稍后重试');
    error.status=response.status;
    throw error;
  }
  return data;
}

function resetSession(){
  sessionStorage.removeItem('gg_token');
  state.controller.abort();
  Object.assign(state,{token:null,user:null,page:null,session:state.session+1,controller:new AbortController(),
    pendingTrip:null,lastTrip:null,lastRedemption:null,tripSubmitting:false,aiHistory:[],aiDraft:'',aiRequest:null,drawAssistant:null,selectedSupportId:null});
  document.querySelectorAll('.page').forEach(page=>{page.hidden=true;page.replaceChildren()});
  document.querySelectorAll('dialog').forEach(dialog=>{dialog.close();dialog.replaceChildren()});
  $('#nav').replaceChildren();
  $('#sidebar').classList.remove('open');
  $('#login-form').reset();
  $('#register-form').reset();
  $('#email-form').reset();
  setAuthTab('login');
  $('#login-page').hidden=false;
  $('#logout').hidden=true;
  $('#profile-trigger').hidden=true;
  $('#top-name').textContent='访客';
  $('#crumb-title').textContent='登录';
  clearTimeout(toastTimer);
  $('#toast').textContent='';
  $('#toast').classList.remove('show');
}

function logout(keepDestination=false){
  resetSession();
  if(keepDestination)syncRoute();
  else history.replaceState(null,'','/login');
}

function syncRoute(){
  const path=location.pathname;
  if(!state.user){
    if(path!=='/login'){
      const query=path==='/'?'':'?'+new URLSearchParams({next:path});
      history.replaceState(null,'','/login'+query);
    }
    return;
  }
  const destination=path==='/login'?new URLSearchParams(location.search).get('next'):path;
  const pages=rolePages[state.user.role];
  const page=[...pages,'profile'].find(item=>'/'+item===destination)??pages[0];
  return openPage(page,'replaceState');
}

function menu(){
  $('#nav').innerHTML=rolePages[state.user.role].map(page=>`<button class="nav-link ${state.page===page?'active':''}" data-page="${page}"><span aria-hidden="true">${icons[page]}</span> ${names[page]}</button>`).join('');
  $('#nav').querySelectorAll('[data-page]').forEach(button=>button.onclick=()=>openPage(button.dataset.page));
}

function showUser(){
  const displayName=userDisplayName(state.user);
  $('#top-name').textContent=displayName;
  $('#profile-trigger').hidden=false;
  $('#logout').hidden=false;
}

function userDisplayName(user=state.user){
  if(!user)return '访客';
  if(user.email)return user.email.split('@',1)[0]||'邮箱用户';
  return user.display_name||user.username||'用户';
}

async function refreshUser(){
  state.user=await api('/me');
  showUser();
}

async function openPage(page,historyMethod='pushState'){
  if(!state.user || (page!=='profile' && !rolePages[state.user.role].includes(page)))return;
  const path='/'+page;
  if(location.pathname!==path)history[historyMethod](null,'',path);
  if(state.page!==page)document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
  state.page=page;
  menu();
  $('#sidebar').classList.remove('open');
  $('#login-page').hidden=true;
  document.querySelectorAll('.page').forEach(element=>{element.hidden=element.id!==page});
  $('#crumb-title').textContent=names[page];
  try{await render[page]()}catch(error){toast(error.message)}
}

function operationId(prefix){
  const random=Array.from(crypto.getRandomValues(new Uint8Array(12)),byte=>byte.toString(16).padStart(2,'0')).join('');
  return prefix+'-'+random;
}

const head=(tag,title,sub,right='')=>`<div class="page-head"><div><div class="eyebrow">${tag}</div><h1>${title}</h1><p>${sub}</p></div>${right}</div>`;
const stat=(label,val,caption,icon)=>`<div class="stat-card"><div class="stat-top"><span class="stat-title">${label}</span><span class="stat-icon">${icon}</span></div><div class="stat-value">${val}</div><div class="stat-caption">${caption}</div></div>`;
const modeZh={bus:'公交车',metro:'地铁',bike:'骑行',walk:'步行'};
const render={
 async dashboard(){await refreshUser();const [trips,data]=await Promise.all([api('/trips'),api('/wallet')]);const total=trips.reduce((s,t)=>s+t.saved_kg,0);const dist=trips.reduce((s,t)=>s+t.distance_km,0);const days=[];for(let i=6;i>=0;i--){let d=new Date;d.setDate(d.getDate()-i);days.push({key:d.toISOString().slice(0,10),label:['日','一','二','三','四','五','六'][d.getDay()],val:0})}for(const t of trips){let d=days.find(x=>x.key===t.created_at.slice(0,10));if(d&&t.status==='AWARDED')d.val+=t.points}const max=Math.max(...days.map(d=>d.val),1);$('#dashboard').innerHTML=head('YOUR IMPACT','早上好，'+safe(userDisplayName())+' 👋','今天也为低碳城市贡献一份力量吧。','<span class="pill">✳ 绿色行动者</span>')+`<div class="hero"><div><div class="eyebrow" style="color:#b6dc9b">A GREENER CITY STARTS WITH YOU</div><h2>绿色出行，不止于抵达。<br>让环保成为日常习惯。</h2><p>记录绿色出行，积分到账后到商城兑换，再到“我的兑换”查看核销状态。</p><button class="button-light" id="hero-go">＋ 记录一段绿色出行 ↗</button></div><div class="hero-right"><div class="big-leaf">❧</div></div></div><div class="cards">${stat('当前可用积分',fmt(data.balance),'每次绿色出行均可累积','✳')}${stat('近期行程减碳',total.toFixed(2)+' <small style="font-size:13px">kg</small>','CO₂e 估算值','☘')}${stat('绿色行程',fmt(trips.length),'最近最多 100 条','↗')}${stat('近期绿色里程',dist.toFixed(1)+' <small style="font-size:13px">km</small>','已完成绿色出行里程','◇')}</div><div class="split"><div class="surface"><div class="surface-title"><h3>近 7 天积分趋势</h3><button class="link" id="chart-detail">查看记录 ↗</button></div><p class="sub">日常低碳行动，积少成多</p><div class="chart-wrap">${days.map(d=>`<div class="chart-col"><div class="bar" title="${d.val} 积分" style="height:${Math.max(3,d.val/max*115)}px"></div><div class="chart-label">周${d.label}</div></div>`).join('')}</div></div><div class="surface"><div class="surface-title"><h3>低碳小贴士</h3><span class="tag">ECO TIP</span></div><div class="tips"><strong>公交与骑行，让每公里更有意义。</strong><p>减排量根据行程记录和当时生效的排放规则估算。积分和减排量可在行程记录中核对。</p></div><p class="hint" style="margin-top:20px">已累计获得积分 <strong>${fmt(data.total_earned)}</strong>，累计支出积分 <strong>${fmt(data.total_spent)}</strong>。</p></div></div>`;$('#hero-go').onclick=()=>openPage('journey');$('#chart-detail').onclick=()=>openPage('wallet')},
 async orders(){const rows=await api('/redemptions');$('#orders').innerHTML=head('REDEMPTION HISTORY','我的兑换','查询已兑换的商品与当前商户履约状态。')+`<div class="surface"><h3>兑换订单</h3><p class="sub">兑换、履约和退款都会同步记录积分账本</p><div class="table-scroll"><table class="table"><thead><tr><th>订单编号</th><th>商品</th><th>兑换时间</th><th>消耗积分</th><th>状态</th></tr></thead><tbody>${rows.map(r=>`<tr><td>#${r.id}</td><td>${safe(r.product_name)}</td><td>${time(r.created_at)}</td><td class="minus">-${r.points}</td><td><span class="status ${r.status==='TO_FULFILL'?'pending':''}">${r.status==='FULFILLED'?'已核销':r.status==='TO_FULFILL'?'待商户核销':r.status==='REFUNDED'?'已退款':'处理中'}</span>${r.status==='TO_FULFILL'?` <button class="small-action" data-refund="${r.id}">申请退款</button>`:''}</td></tr>`).join('')||'<tr><td colspan="5" class="empty">暂无兑换订单</td></tr>'}</tbody></table></div></div>`;$('#orders').querySelectorAll('[data-refund]').forEach(b=>b.onclick=async()=>{if(!confirm('确认退回这笔兑换并返还积分吗？'))return;b.disabled=true;try{const x=await api(`/redemptions/${b.dataset.refund}/refund`,'POST');toast(`退款成功，当前余额 ${x.balance} 积分`);await openPage('orders')}catch(e){toast(e.message);b.disabled=false}})},
async admin(){
  const [st,settlements,merchants,events]=await Promise.all([
    api('/admin/stats'),api('/admin/settlements'),api('/admin/merchants'),api('/admin/events')
  ]);
  const settlementCount=status=>settlements.filter(row=>row.status===status).length;
  const eventState=event=>event.state==='PENDING'?(event.attempts?'FAILED':'PENDING'):event.state;
  const eventCount=state=>events.filter(event=>eventState(event)===state).length;
  $('#admin').innerHTML=head('OPERATIONS CENTER','运营管理中心','查看全站低碳成果，追踪事件处理与商户积分清算。',`<button class="outline" id="replay">↻ 重试待处理事件 (${st.pending_events})</button>`)+
    `<div class="cards">${stat('注册居民',fmt(st.users),'城市低碳参与者','◉')}${stat('已完成行程',fmt(st.trips),'已发放积分的行程','↗')}${stat('减碳总量',fmt(st.saved_kg)+' kg','平台累计 CO₂e','☘')}${stat('平台发放积分',fmt(st.issued_points),'历史发放总量','✳')}${stat('已履约订单',fmt(st.fulfilled_orders),'商户已完成核销','✓')}${stat('已退款订单',fmt(st.refunded_orders),'用户已完成退款','↶')}${stat('库存预警',fmt(st.low_stock_products),'在售商品库存不高于5件','!')}${stat('待结算',fmt(st.pending_settlements),'商户待结算订单','▣')}${stat('失败事件',fmt(st.failed_events),'需要管理员关注','⚠')}</div>
    <section class="surface"><div class="surface-title"><h3>商户结算管理</h3><span class="pill">兑换订单 ${st.redemptions} 笔</span></div><p class="sub">商户完成核销后，可标记该订单已结算积分</p>
      <div class="filters"><button class="filter active" type="button" data-settlement-filter="ALL">全部（${settlements.length}）</button><button class="filter" type="button" data-settlement-filter="PENDING">待结算（${settlementCount('PENDING')}）</button><button class="filter" type="button" data-settlement-filter="SETTLED">已结算（${settlementCount('SETTLED')}）</button><button class="filter" type="button" data-settlement-filter="CANCELLED">已取消（${settlementCount('CANCELLED')}）</button></div>
      <div class="table-scroll"><table class="table"><thead><tr><th>订单</th><th>商户用户ID</th><th>积分额</th><th>清算状态</th><th>操作</th></tr></thead><tbody>${settlements.map(s=>`<tr data-settlement-row data-settlement-status="${s.status}"><td>#${s.redemption_id}</td><td>${s.merchant_id}</td><td>${s.points}</td><td><span class="status ${s.status==='PENDING'?'pending':''}">${s.status==='SETTLED'?'已清算':s.status==='CANCELLED'?'已取消':'待清算'}</span></td><td>${s.status==='PENDING'?`<button class="small-action" data-settle="${s.redemption_id}">完成清算</button>`:'—'}</td></tr>`).join('')||'<tr><td colspan="5" class="empty">暂无清算记录</td></tr>'}</tbody></table></div>
    </section>
    <section class="surface section-gap"><div class="surface-title"><h3>事件处理记录</h3><span class="account-note">最近 ${events.length} 条</span></div><p class="sub">失败事件会保留错误信息，便于重试前定位原因。</p>
      <div class="filters"><button class="filter active" type="button" data-event-filter="ALL">全部（${events.length}）</button><button class="filter" type="button" data-event-filter="PENDING">待处理（${eventCount('PENDING')}）</button><button class="filter" type="button" data-event-filter="FAILED">失败（${eventCount('FAILED')}）</button><button class="filter" type="button" data-event-filter="DONE">已完成（${eventCount('DONE')}）</button></div>
      <div class="table-scroll"><table class="table"><thead><tr><th>事件</th><th>引用编号</th><th>状态</th><th>尝试次数</th><th>错误</th><th>创建时间</th></tr></thead><tbody>${events.map(event=>`<tr data-event-row data-event-state="${eventState(event)}"><td>${safe(event.kind)}</td><td>#${event.reference_id}</td><td><span class="status ${eventState(event)!=='DONE'?'pending':''}">${eventState(event)==='DONE'?'已完成':eventState(event)==='FAILED'?'失败':'待处理'}</span></td><td>${event.attempts}</td><td>${safe(event.error||'—')}</td><td>${time(event.created_at)}</td></tr>`).join('')||'<tr><td colspan="6" class="empty">暂无事件记录</td></tr>'}</tbody></table></div>
    </section>`;
  $('#admin').querySelectorAll('[data-settlement-filter]').forEach(button=>button.onclick=()=>{
    const filter=button.dataset.settlementFilter;
    $('#admin').querySelectorAll('[data-settlement-filter]').forEach(item=>item.classList.toggle('active',item===button));
    $('#admin').querySelectorAll('[data-settlement-row]').forEach(row=>row.hidden=filter!=='ALL'&&row.dataset.settlementStatus!==filter);
  });
  $('#admin').querySelectorAll('[data-event-filter]').forEach(button=>button.onclick=()=>{
    const filter=button.dataset.eventFilter;
    $('#admin').querySelectorAll('[data-event-filter]').forEach(item=>item.classList.toggle('active',item===button));
    $('#admin').querySelectorAll('[data-event-row]').forEach(row=>row.hidden=filter!=='ALL'&&row.dataset.eventState!==filter);
  });
  $('#replay').onclick=async()=>{
    const button=$('#replay');button.disabled=true;button.textContent='处理中…';
    try{const result=await api('/admin/events/process','POST');toast(`已处理 ${result.processed} 个事件`);await openPage('admin')}
    catch(error){toast(error.message);button.disabled=false;button.textContent=`↻ 重试待处理事件 (${st.pending_events})`}
  };
  $('#admin').querySelectorAll('[data-settle]').forEach(button=>button.onclick=async()=>{
    button.disabled=true;button.textContent='处理中…';
    try{await api(`/admin/settlements/${button.dataset.settle}/settle`,'POST');toast('清算标记成功');await openPage('admin')}
    catch(error){toast(error.message);button.disabled=false;button.textContent='完成清算'}
  });
  renderAdminMerchants(merchants);
  await renderAdminRules();
}
};
function tripTable(rows){return `<div class="table-scroll"><table class="table"><thead><tr><th>行程编号</th><th>行程时间</th><th>方式</th><th>距离</th><th>减碳量</th><th>积分</th><th>来源/规则</th><th>状态</th></tr></thead><tbody>${rows.map(t=>`<tr><td>${safe(t.client_trip_id)}</td><td>${time(t.created_at)}</td><td>${modeZh[t.mode]}</td><td>${t.distance_km.toFixed(2)} km</td><td>${t.saved_kg.toFixed(3)} kg</td><td class="plus">${t.status==='AWARDED'?'+':'预计 '}${t.points}</td><td>${t.source==='legacy'?'历史记录':t.source==='simulated'?'估算记录':t.source==='imported'?'导入':t.source==='partner'?'合作方':'手动'} · ${safe(t.rule_version||'—')} <button type="button" class="small-action" data-trip-detail="${t.id}">积分明细</button></td><td><span class="status ${t.status==='PENDING'?'pending':''}">${t.status==='AWARDED'?'已到账':'待入账'}</span></td></tr>`).join('')||'<tr><td colspan="8" class="empty">暂时还没有行程，开始记录第一段低碳出行吧！</td></tr>'}</tbody></table></div>`}

render.mall=async function(){
  const prefix=`gg_redemption_${state.user.id}_`;
  const sending=new Set();
  const [products,wallet,merchants]=await Promise.all([api('/products'),api('/wallet'),api('/merchants')]);
  $('#mall').innerHTML=head('REWARDS MARKETPLACE','积分兑换商城','查看全部商品，或选择指定商户和品类。',`<span class="pill">当前积分 ${fmt(wallet.balance)}</span>`)+`
    ${state.lastRedemption?`<section class="surface" style="margin-bottom:22px" role="status" aria-live="polite">
      <h3>订单 #${state.lastRedemption.id} 已确认</h3>
      <p>${safe(state.lastRedemption.product_name)} · 订单扣分 <strong>${state.lastRedemption.points} 分</strong> · 当前可用余额 <strong>${fmt(wallet.balance)} 分</strong></p>
      <div class="row-actions"><button type="button" class="primary" id="mall-orders">查看订单与核销状态</button><button type="button" class="outline" id="mall-wallet">核对积分账本</button></div>
    </section>`:''}
    <div class="row-actions"><p class="hint">记录出行后，已到账的积分可以兑换商品。</p><button type="button" class="small-action" id="mall-earn">去记录出行</button></div>
    <div id="pending-redemption" role="status"></div>
    <div class="filters"><button class="filter active" data-merchant="全部">全部商户</button>${merchants.map(m=>`<button class="filter" data-merchant="${m.id}">${safe(m.display_name)}（${m.product_count}）</button>`).join('')}</div>
    <div class="filters"><button class="filter active" data-filter="全部">全部品类</button>${[...new Set(products.map(p=>p.category))].map(c=>`<button class="filter" data-filter="${safe(c)}">${safe(c)}</button>`).join('')}</div>
    <div id="product-grid" class="product-grid"></div>`;
  const notice=$('#pending-redemption'), grid=$('#product-grid');
  let mf='全部',cf='全部';
  function draw(){
    const pending=Object.keys(sessionStorage).filter(key=>key.startsWith(prefix)).map(key=>JSON.parse(sessionStorage.getItem(key)));
    notice.innerHTML=pending.map(intent=>`<div class="surface"><strong>${safe(intent.name)}</strong> ·
      ${sending.has(intent.request_id)?'正在确认兑换…':'上次兑换的结果待确认。'}
      <button type="button" class="small-action" data-resume="${intent.product_id}" ${sending.has(intent.request_id)?'disabled':''}>重试同一笔兑换</button></div>`).join('');
    for(const button of notice.querySelectorAll('[data-resume]')){
      button.onclick=()=>submit(JSON.parse(sessionStorage.getItem(prefix+button.dataset.resume)));
    }
    grid.innerHTML=products.filter(p=>(mf==='全部'||String(p.merchant_id)===mf)&&(cf==='全部'||p.category===cf)).map(p=>`
      <div class="product-card"><div class="product-art">${productIcons[p.icon]||'🎁'}</div><div class="product-body">
        <span class="tag">${safe(p.merchant_name||'商户')} · ${safe(p.category)}</span><div class="product-name">${safe(p.name)}</div>
        <div class="product-desc">${safe(p.description)}</div><div class="product-meta"><span>库存 ${p.stock}</span><span>${fmt(p.cost)} 积分</span></div>
        <div class="product-bottom"><button class="primary" data-buy="${p.id}" ${p.stock&&wallet.balance>=p.cost&&!sessionStorage.getItem(prefix+p.id)?'':'disabled'}>${!p.stock?'已售罄':sessionStorage.getItem(prefix+p.id)?'兑换结果待确认':wallet.balance<p.cost?'还差 '+fmt(p.cost-wallet.balance)+' 积分':'兑换 · '+fmt(p.cost)+' 积分'}</button></div>
      </div></div>`).join('')||'<p class="empty">暂时没有商品</p>';
    for(const button of grid.querySelectorAll('[data-buy]')){
      button.onclick=()=>{
        const product=products.find(item=>item.id===Number(button.dataset.buy));
        if(!product.stock||wallet.balance<product.cost||sessionStorage.getItem(prefix+button.dataset.buy))return;
        if(!confirm(`确认兑换「${product.name}」？\n扣除 ${product.cost} 积分，按当前余额计算，兑换后剩余 ${wallet.balance-product.cost} 积分。`))return;
        const intent={product_id:product.id,request_id:operationId('redeem'),name:product.name};
        sessionStorage.setItem(prefix+product.id,JSON.stringify(intent));
        return submit(intent);
      };
    }
  }
  async function submit(intent){
    if(!intent||sending.has(intent.request_id))return;
    sending.add(intent.request_id);
    draw();
    const key=prefix+intent.product_id;
    const session=state.session;
    let resolved=false;
    try{
      const result=await api('/redemptions','POST',{product_id:intent.product_id,request_id:intent.request_id});
      if(!result?.redemption)throw new Error('未收到订单确认，请重试同一笔兑换');
      state.lastRedemption=result.redemption;
      resolved=true;
      toast(`订单 #${result.redemption.id} 已确认，当前余额 ${fmt(result.balance)} 积分`);
    }catch(error){
      if(session!==state.session)return;
      resolved=[400,404,409,422].includes(error.status);
      toast(error.message);
    }finally{
      sending.delete(intent.request_id);
      if(resolved&&JSON.parse(sessionStorage.getItem(key))?.request_id===intent.request_id)sessionStorage.removeItem(key);
      if(session===state.session && state.page==='mall'){
        if(notice.isConnected)draw();
        if(resolved)await openPage('mall');
      }
    }
  }
  $('#mall').querySelectorAll('[data-merchant]').forEach(b=>b.onclick=()=>{mf=b.dataset.merchant;$('#mall').querySelectorAll('[data-merchant]').forEach(x=>x.classList.toggle('active',x===b));draw()});
  $('#mall').querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{cf=b.dataset.filter;$('#mall').querySelectorAll('[data-filter]').forEach(x=>x.classList.toggle('active',x===b));draw()});
  $('#mall-earn').onclick=()=>openPage('journey');
  if($('#mall-orders'))$('#mall-orders').onclick=()=>openPage('orders');
  if($('#mall-wallet'))$('#mall-wallet').onclick=()=>openPage('wallet');
  draw();
};

render.journey=async function(){
  const [trips,wallet]=await Promise.all([api('/trips'),api('/wallet')]);
  const latest=trips[0];
  $('#journey').innerHTML=head('GREEN JOURNEY','记录绿色出行','根据出行方式、里程和当前排放规则计算积分。')+`
    ${latest?`<section class="surface" style="margin-bottom:22px" role="status" aria-live="polite" id="trip-result">
      <div class="surface-title"><h3>${latest.status==='AWARDED'?'最近一笔行程已到账':'最近一笔行程已受理，积分待入账'}</h3><span class="pill">可用余额 ${fmt(wallet.balance)} 分</span></div>
      <p>${safe(latest.mode_name)} · ${latest.distance_km.toFixed(2)} 公里 · ${latest.status==='AWARDED'?'本次到账':'预计获得'} <strong>${latest.points} 分</strong></p>
      <p class="hint">${latest.status==='AWARDED'?'可以前往商城查看可兑换商品，也可打开积分明细核对本次入账。':'行程已保存，到账后才能用于兑换。请刷新状态查看处理结果。'}</p>
      <div class="row-actions">
        ${latest.status==='AWARDED'?'<button type="button" class="primary" id="trip-next">去积分商城</button>':'<button type="button" class="outline" id="trip-refresh">刷新入账状态</button>'}
        <button type="button" class="outline" data-trip-detail="${latest.id}">查看本次积分明细</button>
      </div>
    </section>`:''}
    <div class="grid-two">
      <div class="surface"><h3>新增一段绿色行程</h3>
        <form id="trip-form">
          <div class="form-grid">
            <label class="field">出行方式<select name="mode">${Object.entries(modeZh).map(([key,name])=>`<option value="${key}">${name}</option>`).join('')}</select></label>
            <label class="field">行程距离（公里）<input name="distance" type="number" value="10" min="0.01" max="100" step="0.01" aria-describedby="distance-hint" required></label>
          </div>
          <p class="hint" id="distance-hint">请输入 0.01–100 公里，最多两位小数。行程数据用于教学估算。</p>
          <p class="hint" id="trip-number">${state.lastTrip?'已保存行程编号：'+safe(state.lastTrip):'行程保存后显示系统生成的编号。'}</p>
          <p class="form-error" id="trip-error" role="alert" hidden></p>
          <button class="primary block" type="submit" ${state.tripSubmitting?'disabled':''}>提交行程 · 获取积分</button>
        </form>
      </div>
      <div class="surface"><h3>预计碳减排</h3><div class="sample"><small>预计减少 CO₂e</small>
        <div class="sample-value" id="preview-carbon">—</div><span>预计获得 <strong id="preview-points">—</strong> 积分</span>
        <hr class="line"><small id="preview-rule">计算结果以服务端当前规则为准。</small></div>
      </div>
    </div>
    <div class="surface" style="margin-top:22px"><h3>我的绿色行程</h3>${tripTable(trips)}</div>`;
  if($('#trip-next'))$('#trip-next').onclick=()=>openPage('mall');
  if($('#trip-refresh'))$('#trip-refresh').onclick=()=>render.journey();
  $('#journey').querySelectorAll('[data-trip-detail]').forEach(button=>{
    button.onclick=()=>showTripPoints(button.dataset.tripDetail);
  });
  const form=$('#trip-form');
  const mode=form.elements.mode;
  const distance=form.elements.distance;
  let previewRequest=0;
  async function updatePreview(){
    const request=++previewRequest;
    const previewCarbon=$('#preview-carbon');
    const previewPoints=$('#preview-points');
    const previewRule=$('#preview-rule');
    if(!distance.value || !distance.validity.valid){
      previewCarbon.textContent='—';
      previewPoints.textContent='—';
      previewRule.textContent='请输入 0.01–100 公里，最多两位小数。';
      return;
    }
    try{
      const params=new URLSearchParams({mode:mode.value,distance_km:distance.value});
      const result=await api('/carbon/calculate?'+params);
      if(request!==previewRequest || !form.isConnected)return;
      previewCarbon.textContent=result.saved_kg.toFixed(3)+' kg';
      previewPoints.textContent=fmt(result.points);
      previewRule.textContent=`规则 ${result.rule_version} · 汽车基准 ${result.baseline_g_per_km} g/km · 当前方式 ${result.mode_g_per_km} g/km`;
    }catch(error){
      if(request===previewRequest && form.isConnected){
        previewCarbon.textContent='—';
        previewPoints.textContent='—';
        previewRule.textContent=error.message;
      }
    }
  }
  mode.onchange=distance.oninput=updatePreview;
  updatePreview();
  form.onsubmit=async event=>{
    event.preventDefault();
    if(state.tripSubmitting)return;
    if(!form.reportValidity())return;
    const session=state.session;
    const errorLine=$('#trip-error');
    errorLine.hidden=true;
    const payload={mode:mode.value,distance_km:distance.value,source:'simulated'};
    const signature=JSON.stringify(payload);
    if(state.pendingTrip?.signature!==signature){
      state.pendingTrip={signature,id:operationId('TRIP')};
    }
    state.tripSubmitting=true;
    const submitButton=form.querySelector('button[type="submit"]');
    submitButton.disabled=true;
    submitButton.textContent='正在保存行程…';
    try{
      const result=await api('/trips','POST',{...payload,client_trip_id:state.pendingTrip.id});
      state.pendingTrip=null;
      state.lastTrip=result.trip.client_trip_id;
      toast(result.trip.status==='AWARDED'
        ?`行程已保存，获得 ${result.trip.points} 积分，当前余额 ${result.balance}`
        :'行程已受理，积分待入账。可在行程明细中查看进度。');
      if(state.page==='journey')await render.journey();
    }catch(error){
      if(session===state.session && form.isConnected){
        errorLine.textContent=error.message+'。输入已保留，可再次提交确认这笔行程。';
        errorLine.hidden=false;
      }
    }
    finally{
      if(state.session===session){
        state.tripSubmitting=false;
        const button=$('#trip-form button[type="submit"]');
        if(button){
          button.disabled=false;
          button.textContent='提交行程 · 获取积分';
        }
      }
    }
  };
};

async function showTripPoints(id){
  const dialog=$('#form-dialog');
  dialog.setAttribute('aria-label','行程积分明细');
  dialog.innerHTML='<div class="dialog-title"><h2>行程积分明细</h2><button type="button" class="text-button" aria-label="关闭">×</button></div><div role="status">正在读取…</div>';
  const body=dialog.querySelector('[role="status"]');
  dialog.querySelector('button').onclick=()=>dialog.close();
  dialog.oncancel=null;
  dialog.showModal();
  try{
    const trip=await api('/trips/'+id);
    const check=trip.verification, rule=trip.calculation;
    if(!check){
      body.textContent=`此行程记录为 ${trip.points} 分。历史数据缺少当时的规则快照，无法复算。`;
      return;
    }
    const posted=check.posted_points===null?'无入账流水':'实际入账 '+check.posted_points+' 分';
    const status={MATCHED:'已核对',PENDING:'待入账',MISMATCH:'记录不一致'};
    body.innerHTML=`<p>计分规则 <strong>${safe(trip.rule_version)}</strong> · ${safe(trip.mode_name)}</p>
      <p>减排量：${check.distance_m} 米 ×（${rule.baseline_g_per_km} − ${rule.mode_g_per_km}）克/公里 ÷ 1000，向下取整得 <strong>${check.saved_g} 克</strong>。</p>
      <p>积分：${check.saved_g} 克 × ${rule.points_per_kg} 分/公斤 ÷ 1000，向下取整得 <strong>${check.points} 分</strong>。</p>
      <p>行程记录 ${trip.points} 分 · ${posted} · <strong>${status[check.status]}</strong></p>`;
  }catch(error){body.textContent=error.message}
}

render.wallet=async function(){
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
  const walletTime=new Intl.DateTimeFormat('zh-CN',{timeZone:zone,dateStyle:'short',timeStyle:'short'});
  const panel=$('#wallet');
  panel.innerHTML=head('POINTS LEDGER','积分账本','查看出行奖励、兑换支出和退款。')+`
    <div id="wallet-summary" class="cards"></div>
    <section class="surface">
      <div class="surface-title"><h3>流水明细</h3><span class="account-note" id="wallet-total"></span></div>
      <form id="wallet-filter" class="filter-form">
        <label class="field">开始日期<input type="date" name="start_date"></label>
        <label class="field">结束日期<input type="date" name="end_date"></label>
        <label class="field">收支<select name="direction"><option value="all">全部</option><option value="income">收入</option><option value="expense">支出</option></select></label>
        <button class="outline" type="button" id="wallet-reset">重置</button>
      </form>
      <p class="hint">日期按 ${safe(zone)} 时区显示，包含所选结束日期。</p>
      <p id="wallet-error" class="form-error" role="alert" hidden></p>
      <div class="table-scroll"><table class="table"><thead><tr><th>流水编号</th><th>摘要</th><th>时间</th><th>关联业务</th><th>积分变动</th><th>变动后余额</th></tr></thead>
        <tbody id="wallet-rows"></tbody></table></div>
      <div class="page-controls"><button class="outline" type="button" id="wallet-prev" disabled>上一页</button><span id="wallet-page">第 1 页</span><button class="outline" type="button" id="wallet-next" disabled>下一页</button></div>
    </section>`;
  const form=$('#wallet-filter');
  const errorLine=$('#wallet-error');
  const previous=$('#wallet-prev');
  const next=$('#wallet-next');
  let cursors=[null];
  let nextCursor=null;
  let requestNumber=0;
  async function loadPage(requestedCursors){
    const request=++requestNumber;
    const params=new URLSearchParams({limit:'20',timezone:zone});
    for(const [name,value] of new FormData(form)){
      if(value)params.set(name,value);
    }
    const cursor=requestedCursors.at(-1);
    if(cursor!==null)params.set('before_id',cursor);
    errorLine.hidden=true;
    previous.disabled=next.disabled=true;
    try{
      const wallet=await api('/wallet?'+params);
      if(!form.isConnected || request!==requestNumber)return;
      cursors=requestedCursors;
      nextCursor=wallet.next_before_id;
      $('#wallet-summary').innerHTML=stat('可用余额',fmt(wallet.balance),'当前可用积分','✳')+
        stat('累计收入',fmt(wallet.total_earned),'全量账本统计','↗')+stat('累计支出',fmt(wallet.total_spent),'全量账本统计','◇');
      $('#wallet-total').textContent=`${wallet.consistent?'账本一致':'需要核验'} · 全部共 ${fmt(wallet.transaction_count)} 笔`;
      $('#wallet-rows').innerHTML=wallet.transactions.map(item=>`<tr><td>#${item.id}</td><td>${safe(item.description)}</td>
        <td>${walletTime.format(new Date(item.created_at))}</td><td>${({TRIP:'出行',REDEEM:'兑换',REFUND:'退款'})[item.kind]||'业务'} #${item.reference_id}
        ${item.kind==='TRIP'?`<button type="button" class="small-action" data-trip-detail="${item.reference_id}">积分明细</button>`:''}</td>
        <td class="${item.delta>0?'plus':'minus'}">${item.delta>0?'+':''}${item.delta}</td><td>${fmt(item.balance_after)}</td></tr>`).join('')||
        '<tr><td colspan="6" class="empty">当前筛选条件下没有积分流水</td></tr>';
      $('#wallet-page').textContent=`第 ${cursors.length} 页`;
      previous.disabled=cursors.length<=1;
      next.disabled=nextCursor===null;
    }catch(error){
      if(form.isConnected && request===requestNumber){
        errorLine.textContent=error.message;
        errorLine.hidden=false;
      }
    }
  }
  form.onchange=()=>loadPage([null]);
  $('#wallet-rows').onclick=event=>{
    const button=event.target.closest('[data-trip-detail]');
    if(button)showTripPoints(button.dataset.tripDetail);
  };
  form.onsubmit=event=>{event.preventDefault();loadPage([null])};
  $('#wallet-reset').onclick=()=>{form.reset();loadPage([null])};
  previous.onclick=()=>loadPage(cursors.slice(0,-1));
  next.onclick=()=>loadPage([...cursors,nextCursor]);
  await loadPage([null]);
};

render.profile=async function(){
  await refreshUser();
  const user=state.user;
  const displayName=userDisplayName(user);
  const roleLabels={resident:'居民账号',merchant:'商户账号',admin:'管理员账号'};
  const loginMethod=user.email?'邮箱验证码登录':'用户名密码登录';
  const homePage=rolePages[user.role][0];
  $('#profile').innerHTML=head('ACCOUNT PROFILE','个人信息','查看账号身份、登录方式和当前使用状态。')+`
    <div class="profile-layout">
      <section class="surface profile-identity-card">
        <div class="profile-identity-main">
          <div class="profile-avatar-large" aria-hidden="true"><span class="person-icon person-icon-large"></span></div>
          <div><div class="eyebrow">GREEN ACCOUNT</div><h2>${safe(displayName)}</h2><p>${safe(roleLabels[user.role]||'平台账号')} · 账号 #${user.id}</p></div>
        </div>
        <span class="profile-status ${user.enabled?'':'profile-status-disabled'}"><span class="online-dot"></span>${user.enabled?'账号正常':'账号已停用'}</span>
      </section>
      <div class="profile-grid">
        <section class="surface">
          <div class="surface-title"><h3>账号资料</h3><span class="tag">PROFILE</span></div>
          <div class="profile-details">
            <div class="profile-detail"><span>显示名称</span><strong>${safe(displayName)}</strong></div>
            <div class="profile-detail"><span>系统用户名</span><strong>${safe(user.username)}</strong></div>
            <div class="profile-detail"><span>绑定邮箱</span><strong>${safe(user.email||'未绑定邮箱')}</strong></div>
            <div class="profile-detail"><span>账号角色</span><strong>${safe(roleLabels[user.role]||user.role)}</strong></div>
            <div class="profile-detail"><span>账号编号</span><strong>#${user.id}</strong></div>
            ${user.role==='resident'?`<div class="profile-detail"><span>当前积分</span><strong class="profile-points">${fmt(user.balance)} 积分</strong></div>`:''}
          </div>
        </section>
        <section class="surface profile-security-card">
          <div class="surface-title"><h3>登录与安全</h3><span class="tag">SECURITY</span></div>
          <div class="profile-method"><span class="profile-method-icon">${user.email?'✉':'🔒'}</span><div><strong>${loginMethod}</strong><p>${user.email?'验证码单次使用，邮箱验证后即可登录。':'使用用户名和密码登录，账号数据会持续保存在平台中。'}</p></div></div>
          <hr class="line">
          <p class="hint">请妥善保管登录邮箱和密码。管理员停用账号后，该账号的旧会话会立即失效。</p>
        </section>
      </div>
      <section class="surface profile-actions-card">
        <div><h3>快捷操作</h3><p class="sub">继续使用青行，查看你的低碳成果。</p></div>
        <div class="profile-actions"><button class="outline" type="button" id="profile-home">返回${safe(names[homePage])}</button><button class="primary" type="button" id="profile-logout">退出登录</button></div>
      </section>
    </div>`;
  $('#profile-home').onclick=()=>openPage(homePage);
  $('#profile-logout').onclick=()=>logout();
};

function openFormDialog({title,fields,submitLabel='保存',save,complete,dialog=$('#form-dialog')}){
  dialog.innerHTML=`<div class="dialog-title"><h2>${title}</h2><button type="button" class="text-button" aria-label="关闭" data-close>×</button></div>
    <form class="form-grid">
      ${fields}
      <p class="form-error field full" role="alert" hidden></p>
      <div class="dialog-actions field full">
        <button class="outline" type="button" data-close>取消</button>
        <button class="primary" type="submit">${submitLabel}</button>
      </div>
    </form>`;
  dialog.setAttribute('aria-label',title);
  const form=dialog.querySelector('form');
  const errorLine=form.querySelector('.form-error');
  const closeButtons=dialog.querySelectorAll('[data-close]');
  let saving=false;
  dialog.oncancel=event=>{if(saving)event.preventDefault()};
  closeButtons.forEach(button=>button.onclick=()=>dialog.close());
  dialog.addEventListener('close',()=>{
    if(!dialog.open && dialog.contains(form))dialog.replaceChildren();
  },{once:true});
  form.onsubmit=async event=>{
    event.preventDefault();
    if(saving)return;
    saving=true;
    const button=event.submitter;
    button.disabled=true;
    closeButtons.forEach(close=>close.disabled=true);
    errorLine.hidden=true;
    try{
      const result=await save(new FormData(form));
      if(!dialog.open || !form.isConnected)return;
      dialog.close();
      if(complete)await complete(result);
    }catch(error){
      if(dialog.open && form.isConnected && error.name!=='AbortError'){
        errorLine.textContent=error.message;
        errorLine.hidden=false;
      }else{
        toast(error.message);
      }
    }finally{
      saving=false;
      button.disabled=false;
      closeButtons.forEach(close=>close.disabled=false);
    }
  };
  dialog.showModal();
  return form;
}

function usernameField(value=''){
  return `<label class="field">用户名<input name="username" value="${safe(value)}" required minlength="3" maxlength="48" pattern="[a-zA-Z0-9_]+" autocomplete="off"></label>`;
}
function storeNameField(value=''){
  return `<label class="field">商户名称<input name="display_name" value="${safe(value)}" required maxlength="80"></label>`;
}
function passwordField(label){
  return `<label class="field full">${label}<input type="password" name="password" required minlength="8" maxlength="128" autocomplete="new-password"></label>`;
}

function renderAdminMerchants(merchants){
  const panel=document.createElement('section');
  panel.className='surface section-gap';
  panel.innerHTML=`<div class="surface-title"><h3>商户账号</h3><button id="new-merchant" type="button" class="primary">新增商户</button></div>
    <div id="admin-merchants">${merchants.map(merchant=>`<div class="admin-row"><div><strong>${safe(merchant.display_name)}</strong>
      <small>账号 #${merchant.id} · ${merchant.product_count} 件在售商品</small></div></div>`).join('')||
      '<p class="empty">暂无商户</p>'}</div>`;
  $('#admin').prepend(panel);
  panel.querySelector('#new-merchant').onclick=()=>openFormDialog({
    title:'新增商户',fields:usernameField()+storeNameField()+passwordField('初始密码'),submitLabel:'创建商户',
    save:fields=>api('/admin/merchants','POST',Object.fromEntries(fields)),
    complete:async()=>{
      toast('商户账号创建成功');
      if(state.page==='admin')await render.admin();
    }
  });
}

async function renderAdminRules(){
  $('#admin-rules-panel')?.remove();
  const panel=document.createElement('section');
  panel.id='admin-rules-panel';
  panel.className='surface section-gap';
  panel.innerHTML=`<div class="surface-title"><h3>排放规则管理</h3><button id="new-rule" type="button" class="primary">发布新规则</button></div>
    <p class="sub">新规则只影响后续行程，历史行程保留当时的规则快照。</p><div id="admin-rules-body"><p class="empty">正在加载规则…</p></div>`;
  $('#admin').append(panel);
  panel.querySelector('#new-rule').onclick=()=>openFormDialog({
    title:'发布排放规则',submitLabel:'发布规则',
    fields:`<label class="field">规则版本<input name="version" required maxlength="32" pattern="[a-zA-Z0-9._-]+" placeholder="例如 2026.2"></label>
      <label class="field">规则名称<input name="name" required minlength="2" maxlength="120" placeholder="例如 GreenGo 春季规则"></label>
      <label class="field">基准排放（g/km）<input name="baseline_g_per_km" type="number" min="1" max="1000" value="180" required></label>
      <label class="field">每公斤积分<input name="points_per_kg" type="number" min="1" max="100" value="10" required></label>
      <label class="field">公交（g/km）<input name="bus" type="number" min="0" max="1000" value="70" required></label>
      <label class="field">地铁（g/km）<input name="metro" type="number" min="0" max="1000" value="40" required></label>
      <label class="field">骑行（g/km）<input name="bike" type="number" min="0" max="1000" value="0" required></label>
      <label class="field">步行（g/km）<input name="walk" type="number" min="0" max="1000" value="0" required></label>`,
    save:fields=>api('/admin/rules','POST',{version:fields.get('version'),name:fields.get('name'),
      baseline_g_per_km:Number(fields.get('baseline_g_per_km')),points_per_kg:Number(fields.get('points_per_kg')),
      mode_g_per_km:{bus:Number(fields.get('bus')),metro:Number(fields.get('metro')),bike:Number(fields.get('bike')),walk:Number(fields.get('walk'))}}),
    complete:async()=>{toast('排放规则已发布');await renderAdminRules()}
  });
  try{
    const rules=await api('/admin/rules');
    $('#admin-rules-body').innerHTML=rules.map(rule=>`<div class="admin-row"><div><strong>${safe(rule.version)} · ${safe(rule.name)}</strong><small>基准 ${rule.baseline_g_per_km} g/km · 每公斤 ${rule.points_per_kg} 积分 · 公交 ${rule.mode_g_per_km.bus} / 地铁 ${rule.mode_g_per_km.metro} / 骑行 ${rule.mode_g_per_km.bike} / 步行 ${rule.mode_g_per_km.walk} g/km</small></div><span class="status ${rule.effective_to?'':'pending'}">${rule.effective_to?'已结束':'当前生效'}</span></div>`).join('')||'<p class="empty">暂无排放规则</p>';
  }catch(error){$('#admin-rules-body').innerHTML=`<p class="empty">规则加载失败：${safe(error.message)}</p>`}
}

render.accounts=async function(){
  const panel=$('#accounts');
  panel.innerHTML=head('ACCOUNT MANAGEMENT','账号管理','管理居民和商户的资料、密码、邮箱与启用状态。')+`
    <section class="surface">
      <form id="account-filters" class="filter-form">
        <label class="field">角色<select name="role"><option value="">全部</option><option value="resident">居民</option><option value="merchant">商户</option></select></label>
        <label class="field">用户名<input name="username" maxlength="48" placeholder="按用户名搜索"></label>
        <label class="field">启用状态<select name="enabled"><option value="">全部</option><option value="true">启用</option><option value="false">停用</option></select></label>
        <button type="submit" class="primary">查找</button><button type="button" class="outline" id="account-reset">重置</button>
      </form>
      <div class="table-scroll"><table class="table"><thead><tr><th>用户名</th><th>角色</th><th>商户名称</th><th>邮箱</th><th>状态</th><th>操作</th></tr></thead>
      <tbody id="account-rows"></tbody></table></div>
    </section>`;
  const filters=$('#account-filters');
  const rows=$('#account-rows');
  let latestRequest=0;
  async function loadAccounts(){
    const request=++latestRequest;
    try{
      const params=new URLSearchParams();
      for(const [key,value] of new FormData(filters))if(value.trim())params.set(key,value.trim());
      const accounts=await api('/admin/accounts?'+params);
      if(!rows.isConnected || request!==latestRequest)return;
      rows.innerHTML=accounts.map(account=>`<tr><td>${safe(account.username)}</td>
        <td>${account.role==='merchant'?'商户':'居民'}</td><td>${account.role==='merchant'?safe(account.display_name):'—'}</td><td>${safe(account.email||'—')}</td>
        <td><span class="status ${account.enabled?'':'pending'}">${account.enabled?'启用':'停用'}</span></td>
        <td><div class="row-actions">
          <button class="outline" type="button" data-edit-account="${account.id}">编辑</button>
          <button class="outline" type="button" data-reset-account="${account.id}">重置密码</button>
          <button class="outline" type="button" data-toggle-account="${account.id}">${account.enabled?'停用':'恢复'}</button>
        </div></td></tr>`).join('')||'<tr><td colspan="6" class="empty">暂无符合条件的账号</td></tr>';
      for(const account of accounts){
        const endpoint=`/admin/accounts/${account.id}`;
        rows.querySelector(`[data-edit-account="${account.id}"]`).onclick=()=>openFormDialog({
          title:'编辑账号',
          fields:usernameField(account.username)+(account.role==='merchant'?storeNameField(account.display_name):''),
          save:fields=>api(endpoint,'PATCH',Object.fromEntries(fields)),
          complete:async()=>{toast('账号资料已更新');await loadAccounts()}
        });
        rows.querySelector(`[data-reset-account="${account.id}"]`).onclick=()=>openFormDialog({
          title:'重置密码',fields:passwordField('新密码'),
          save:fields=>api(endpoint+'/reset-password','POST',Object.fromEntries(fields)),
          complete:()=>toast('密码已重置，该账号需要重新登录')
        });
        const toggle=rows.querySelector(`[data-toggle-account="${account.id}"]`);
        toggle.onclick=async()=>{
          toggle.disabled=true;
          try{
            const updated=await api(endpoint,'PATCH',{enabled:!account.enabled});
            toast(updated.enabled?'账号已恢复':'账号已停用');
            await loadAccounts();
          }catch(error){toast(error.message);toggle.disabled=false}
        };
      }
    }catch(error){toast(error.message)}
  }
  filters.onsubmit=event=>{event.preventDefault();loadAccounts()};
  $('#account-reset').onclick=()=>{filters.reset();loadAccounts()};
  await loadAccounts();
};

const iconLabels={train:'地铁',bike:'自行车',bag:'环保袋',plant:'植物',coffee:'咖啡',leaf:'绿叶',gift:'礼品'};
render.merchant=async function(){
  const [products,orders,categories]=await Promise.all([
    api('/merchant/products'),api('/merchant/orders'),api('/merchant/categories')
  ]);
  const panel=$('#merchant');
  panel.innerHTML=head('MERCHANT CONSOLE','商户工作台','管理本店商品、库存和兑换订单。',
    '<button class="primary" type="button" id="new-product">新增商品</button>')+
    '<div class="cards">'+stat('在售商品',fmt(products.filter(product=>product.active).length),'当前在售商品','◇')+
    stat('兑换订单',fmt(orders.length),'收到的兑换请求','▣')+
    stat('待履约',fmt(orders.filter(order=>order.redemption.status==='TO_FULFILL').length),'等待商户核销','◫')+
    stat('库存预警',fmt(products.filter(product=>product.active&&product.stock<=5).length),'库存不高于5件','!')+'</div>'+`
    <section class="surface"><h3>商品管理</h3><div class="table-scroll"><table class="table"><thead>
      <tr><th>商品</th><th>品类</th><th>积分价格</th><th>库存</th><th>状态</th><th>操作</th></tr></thead>
      <tbody>${products.map(product=>`<tr><td>${safe(product.name)}</td><td>${safe(product.category)}</td><td>${fmt(product.cost)}</td>
        <td>${product.stock<=0?'<span class="status pending">售罄</span>':product.stock<=5?`<span class="status pending">${fmt(product.stock)} · 预警</span>`:fmt(product.stock)}</td><td>${product.active?'在售':'已下架'}</td>
        <td><div class="row-actions"><button class="outline" type="button" data-edit-product="${product.id}">编辑</button>
        <button class="outline" type="button" data-stock-product="${product.id}">调整库存</button>
        <button class="outline" type="button" data-toggle-product="${product.id}">${product.active?'下架':'上架'}</button></div></td></tr>`).join('')||
        '<tr><td colspan="6" class="empty">暂无商品</td></tr>'}</tbody></table></div>
    </section>
    <section class="surface section-gap"><div class="surface-title"><h3>兑换订单</h3><span class="account-note">可按状态查看</span></div>
      <div class="filters"><button class="filter active" type="button" data-order-filter="ALL">全部（${orders.length}）</button><button class="filter" type="button" data-order-filter="TO_FULFILL">待核销（${orders.filter(order=>order.redemption.status==='TO_FULFILL').length}）</button><button class="filter" type="button" data-order-filter="FULFILLED">已核销（${orders.filter(order=>order.redemption.status==='FULFILLED').length}）</button><button class="filter" type="button" data-order-filter="REFUNDED">已退款（${orders.filter(order=>order.redemption.status==='REFUNDED').length}）</button></div>
      ${orders.map(({redemption:order,settlement_status})=>`<div class="admin-row" data-order-row data-order-status="${order.status}"><div>
        <strong>#${order.id} · ${safe(order.product_name)}</strong>
        <small>${fmt(order.points)} 积分 · ${time(order.created_at)} · ${({PENDING:'待结算',SETTLED:'已结算',CANCELLED:'已取消'})[settlement_status]||'处理中'}</small></div>
        ${order.status==='TO_FULFILL'?`<button class="small-action" type="button" data-fulfill="${order.id}">确认核销</button>`:
          `<span class="status">${({FULFILLED:'已核销',REFUNDED:'已退款'})[order.status]||'处理中'}</span>`}
      </div>`).join('')||'<p class="empty">尚无兑换订单</p>'}
    </section>`;

  panel.querySelectorAll('[data-order-filter]').forEach(button=>button.onclick=()=>{
    const filter=button.dataset.orderFilter;
    panel.querySelectorAll('[data-order-filter]').forEach(item=>item.classList.toggle('active',item===button));
    panel.querySelectorAll('[data-order-row]').forEach(row=>row.hidden=filter!=='ALL'&&row.dataset.orderStatus!==filter);
  });

  async function refreshMerchant(){
    if(state.page==='merchant')await render.merchant();
  }

  function showProductForm(product){
    const fields=`
      <label class="field full">商品名称<input name="name" required minlength="2" maxlength="90" value="${safe(product?.name)}"></label>
      <label class="field">积分价格<input name="cost" type="number" required min="1" max="100000" value="${product?.cost??20}"></label>
      ${product?'':'<label class="field">初始库存<input name="stock" type="number" required min="0" max="100000" value="10"></label>'}
      <div class="field"><label for="product-category">品类</label><div class="inline-field">
        <select name="category" id="product-category" required><option value="">请选择</option>${categories.map(category=>
          `<option value="${safe(category.name)}" ${category.name===product?.category?'selected':''}>${safe(category.name)}</option>`).join('')}</select>
        <button type="button" class="outline" data-new-category>新增品类</button>
      </div></div>
      <label class="field">图标<select name="icon">${Object.entries(iconLabels).map(([icon,label])=>
        `<option value="${icon}" ${icon===(product?.icon||'gift')?'selected':''}>${label}</option>`).join('')}</select></label>
      <label class="field full">商品说明<textarea name="description" maxlength="300" rows="3">${safe(product?.description)}</textarea></label>`;
    const form=openFormDialog({
      title:product?'编辑商品':'新增商品',fields,submitLabel:product?'保存商品':'上架商品',
      save:formData=>{
        const payload=Object.fromEntries(formData);
        payload.cost=Number(payload.cost);
        if(!product)payload.stock=Number(payload.stock);
        return api(product?`/merchant/products/${product.id}`:'/merchant/products',product?'PATCH':'POST',payload);
      },
      complete:async()=>{toast(product?'商品已更新':'商品已上架');await refreshMerchant()}
    });
    form.querySelector('[data-new-category]').onclick=()=>openFormDialog({
      title:'新增品类',dialog:$('#category-dialog'),
      fields:'<label class="field full">品类名称<input name="name" required maxlength="40"></label>',
      save:formData=>api('/merchant/categories','POST',{name:formData.get('name')}),
      complete:category=>{
        categories.push(category);
        const select=form.elements.category;
        select.add(new Option(category.name,category.name,true,true));
        toast('品类已创建');
      }
    });
  }

  panel.querySelector('#new-product').onclick=()=>showProductForm();
  for(const product of products){
    const endpoint=`/merchant/products/${product.id}`;
    panel.querySelector(`[data-edit-product="${product.id}"]`).onclick=()=>showProductForm(product);
    panel.querySelector(`[data-stock-product="${product.id}"]`).onclick=()=>{
      let previousOperation;
      openFormDialog({
        title:'调整库存',
        fields:`<p class="hint field full">${safe(product.name)} · 当前库存 ${fmt(product.stock)} 件</p>
          <label class="field">变动数量<input type="number" name="quantity" min="-100000" max="100000" step="1" required placeholder="补货填正数，扣减填负数"></label>
          <label class="field">备注<input name="note" required minlength="2" maxlength="200"></label>`,
        save:fields=>{
          const quantity=Number(fields.get('quantity'));
          const note=fields.get('note');
          if(quantity===0)throw new Error('库存变动必须为非零整数');
          const signature=JSON.stringify([quantity,note]);
          if(previousOperation?.signature!==signature)previousOperation={signature,id:operationId('stock')};
          return api(endpoint+'/inventory','POST',{quantity,note,operation_id:previousOperation.id});
        },
        complete:async()=>{toast('库存已更新');await refreshMerchant()}
      });
    };
    const toggle=panel.querySelector(`[data-toggle-product="${product.id}"]`);
    toggle.onclick=async()=>{
      toggle.disabled=true;
      try{
        await api(endpoint,'PATCH',{active:!product.active});
        toast(product.active?'商品已下架':'商品已上架');
        await refreshMerchant();
      }catch(error){toast(error.message);toggle.disabled=false}
    };
  }
  panel.querySelectorAll('[data-fulfill]').forEach(button=>button.onclick=async()=>{
    button.disabled=true;
    try{
      await api(`/merchant/orders/${button.dataset.fulfill}/fulfill`,'POST');
      toast('订单核销成功');
      await refreshMerchant();
    }catch(error){toast(error.message);button.disabled=false}
  });
};

function setAuthTab(mode){
  $('.auth-tabs').querySelectorAll('[data-auth]').forEach(tab=>tab.classList.toggle('active',tab.dataset.auth===mode));
  $('#login-form').hidden=mode!=='login';
  $('#register-form').hidden=mode!=='register';
  const emailMode=mode==='email-register'?'register':mode==='email-login'?'login':null;
  $('#email-form').hidden=!emailMode;
  $('#email-form').dataset.mode=emailMode||'';
  $('#email-submit').innerHTML=emailMode==='register'?'邮箱注册 <span>↗</span>':'邮箱登录 <span>↗</span>';
  $('#email-hint').textContent=emailMode==='register'?'验证码默认打印在服务端控制台，配置 SMTP 后才会发送到邮箱。注册成功后可使用邮箱登录。':'验证码默认打印在服务端控制台，配置 SMTP 后才会发送到邮箱。未注册邮箱请先选择“邮箱注册”。';
  const copy={login:['登录青行','WELCOME BACK','请输入用户名和密码'],register:['创建居民账户','JOIN GREENGO','注册后可记录出行并兑换积分'],'email-register':['邮箱注册','EMAIL REGISTER','输入邮箱，获取验证码后创建居民账户'],'email-login':['邮箱登录','EMAIL LOGIN','输入已注册邮箱，获取验证码后登录']}[mode];
  $('#auth-title').textContent=copy[0];
  $('#auth-eyebrow').textContent=copy[1];
  $('#auth-subtitle').textContent=copy[2];
}

function startSession(result){
  resetSession();
  state.token=result.access_token;
  sessionStorage.setItem('gg_token',state.token);
  state.user=result.user;
  showUser();
}

for(const [id,path] of [['login-form','/auth/login'],['register-form','/auth/register']]){
  const form=document.getElementById(id);
  form.onsubmit=async event=>{
    event.preventDefault();
    const button=event.submitter;
    button.disabled=true;
    try{
      const result=await api(path,'POST',Object.fromEntries(new FormData(form)));
      startSession(result);
      toast(path==='/auth/register'?'注册成功':path==='/auth/email/login'?'邮箱登录成功':'欢迎回来，'+userDisplayName());
      await syncRoute();
    }catch(error){toast(error.message)}
    finally{button.disabled=false}
  };
}
$('#email-form').onsubmit=async event=>{
  event.preventDefault();
  const form=event.currentTarget;
  const mode=form.dataset.mode||'login';
  const path=mode==='register'?'/auth/email/register':'/auth/email/login';
  const button=event.submitter;
  button.disabled=true;
  try{
    const result=await api(path,'POST',Object.fromEntries(new FormData(form)));
    startSession(result);
    toast(mode==='register'?'邮箱注册成功':'邮箱登录成功');
    await syncRoute();
  }catch(error){toast(error.message)}
  finally{button.disabled=false}
};
$('.auth-tabs').querySelectorAll('[data-auth]').forEach(tab=>tab.onclick=()=>setAuthTab(tab.dataset.auth));
let codeTimer;
$('#send-email-code').onclick=async()=>{
  const form=$('#email-form');
  const email=$('#email-address').value.trim();
  if(!email){toast('请先填写邮箱');return}
  const button=$('#send-email-code');
  button.disabled=true;
  try{
    const result=await api('/auth/email/send-code','POST',{email});
    toast('验证码已发送，请查收或查看服务端控制台');
    let remaining=result.cooldown||60;
    button.textContent=`${remaining}s 后重发`;
    clearInterval(codeTimer);
    codeTimer=setInterval(()=>{
      remaining-=1;
      if(remaining<=0){clearInterval(codeTimer);button.disabled=false;button.textContent='获取验证码'}
      else button.textContent=`${remaining}s 后重发`;
    },1000);
  }catch(error){button.disabled=false;toast(error.message)}
};
$('#logout').onclick=()=>logout();
$('#profile-trigger').onclick=()=>openPage('profile');
$('#mobile-menu').onclick=()=>$('#sidebar').classList.toggle('open');
$('#today').textContent=new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'long',day:'numeric'}).format(new Date());
window.addEventListener('popstate',()=>{
  if(state.user || !state.token)syncRoute();
});
if(state.token){
  const session=state.session;
  refreshUser().then(syncRoute).catch(()=>{
    if(state.session===session)logout(true);
  });
}else{
  logout(true);
}
