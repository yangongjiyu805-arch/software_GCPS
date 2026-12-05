import './cover.css';

export function Cover() {
  return <>
    <header className="topbar">
      <div className="container header-inner">
        <a className="brand" href="/" aria-label="青行 GreenGo 首页"><span className="brand-mark" aria-hidden="true">↗</span><span>青行 <b>GreenGo</b></span></a>
        <nav className="site-nav" aria-label="封面导航">
          <a href="#features">平台功能</a>
          <a href="#how">使用流程</a>
        </nav>
        <div className="header-actions">
          <a className="login" href="#login-entries">登录</a>
          <a className="button" href="/login?mode=register">注册</a>
        </div>
      </div>
    </header>
    <main>
      <section className="hero" aria-labelledby="cover-title">
        <div className="container hero-inner">
          <div>
            <p className="category">城市绿色出行积分平台</p>
            <h1 id="cover-title">记录绿色出行<span>攒积分兑好物</span></h1>
            <p className="summary">记录步行、骑行、公交和地铁行程，查看碳减排与积分明细，累积积分到商城兑换好物。</p>
            <nav className="hero-actions" id="login-entries" aria-label="登录入口">
              <a className="button" href="/login?role=resident">居民登录</a>
              <a className="button secondary" href="/login?role=merchant">商户登录</a>
              <a className="button secondary" href="/login?role=admin">管理员登录</a>
            </nav>
          </div>
          <div className="preview">
            <img src="https://images.unsplash.com/photo-1468611840193-64665e0bd7b2?auto=format&amp;fit=crop&amp;w=1200&amp;q=82"
                 alt="市民沿城市专用车道骑行" fetchPriority="high" referrerPolicy="no-referrer" />
            <div className="overlay-card mode-card">
              <h2>绿色出行方式</h2>
              <div className="modes"><span>步行</span><span>骑行</span><span>公交</span><span>地铁</span></div>
            </div>
            <div className="overlay-card ledger-card">
              <h2>积分账本</h2>
              <p>获得、兑换和退回的积分均可查询</p>
            </div>
          </div>
        </div>
      </section>

      <section className="feature-band" id="features" aria-labelledby="features-title">
        <h2 className="sr-only" id="features-title">平台功能</h2>
        <div className="container feature-grid">
          <div className="feature green"><span className="feature-symbol" aria-hidden="true">↗</span><h3>绿色行程</h3><p>查询个人出行记录</p></div>
          <div className="feature blue"><span className="feature-symbol" aria-hidden="true">≈</span><h3>减排计算</h3><p>按平台规则自动核算减排量</p></div>
          <div className="feature teal"><span className="feature-symbol" aria-hidden="true">≡</span><h3>积分明细</h3><p>查看余额与积分流水</p></div>
          <div className="feature violet"><span className="feature-symbol" aria-hidden="true">◇</span><h3>积分商城</h3><p>兑换商品并查询订单状态</p></div>
        </div>
      </section>

      <section className="container how" id="how" aria-labelledby="flow-title">
        <div className="section-intro">
          <h2 id="flow-title">如何<span>开始</span></h2>
          <p>从记录行程到领取兑换商品，只需四步。</p>
        </div>
        <ol className="steps">
          <li className="step green">
            <img className="step-art" src="https://upload.wikimedia.org/wikipedia/commons/thumb/b/be/Map_of_central_Copenhagen.png/500px-Map_of_central_Copenhagen.png"
                 alt="哥本哈根市中心街道地图" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
            <h3><span className="step-number" aria-hidden="true">1</span>记录行程</h3>
            <p>选择出行方式，填写这次出行的里程。</p>
          </li>
          <li className="step blue">
            <img className="step-art" src="https://images.unsplash.com/photo-1638408536233-3920bfa88dbe?auto=format&amp;fit=crop&amp;w=640&amp;h=340&amp;q=78"
                 alt="公交乘客查看手机" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
            <h3><span className="step-number" aria-hidden="true">2</span>查看积分</h3>
            <p>查看行程的碳减排与积分到账情况。</p>
          </li>
          <li className="step teal">
            <img className="step-art" src="https://images.unsplash.com/photo-1761470744784-3e1ab858ab5d?auto=format&amp;fit=crop&amp;w=640&amp;h=340&amp;q=78"
                 alt="市民在街上提着手提袋" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
            <h3><span className="step-number" aria-hidden="true">3</span>兑换商品</h3>
            <p>在积分商城选好商品，用账户积分兑换。</p>
          </li>
          <li className="step violet">
            <img className="step-art" src="https://images.unsplash.com/photo-1753161029018-35e348a35edf?auto=format&amp;fit=crop&amp;w=640&amp;h=340&amp;q=78"
                 alt="顾客站在商户柜台前" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
            <h3><span className="step-number" aria-hidden="true">4</span>商户核销</h3>
            <p>由商户核销订单后，在「我的兑换」查看状态。</p>
          </li>
        </ol>
      </section>
    </main>
    <footer>
      <div className="container footer-inner">
        <p>青行 GreenGo · 城市绿色出行积分平台</p>
        <p className="credits">
          <a href="https://commons.wikimedia.org/wiki/File:Map_of_central_Copenhagen.png">地图 · © OpenStreetMap 贡献者（裁切显示）</a>
          <a href="https://creativecommons.org/licenses/by-sa/2.0/">CC BY-SA 2.0</a>
          <a href="https://unsplash.com/photos/people-riding-bicycles-inside-bicycle-lane-beside-skyscraper-51a-o3mNJ14">骑行摄影</a>
          <a href="https://unsplash.com/photos/a-man-holding-a-cell-phone-while-riding-a-bus-3ikwCDs8Gcc">公交摄影</a>
          <a href="https://unsplash.com/photos/woman-holding-phone-and-bag-on-city-street-aEXZnYQjWxU">街景摄影</a>
          <a href="https://unsplash.com/photos/a-customer-pays-at-a-shops-checkout-counter-qnYTxVXpSag">柜台摄影</a>
        </p>
      </div>
    </footer>
  </>;
}
