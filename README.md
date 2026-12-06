<div align="center">

<picture>
  <img alt="青行 GreenGo — 城市绿色出行积分平台" src=".github/assets/greengo-hero.svg" width="100%" />
</picture>

<br/>

[![Python](https://img.shields.io/badge/Python-3.12-0A1628?style=flat-square&logo=python&logoColor=38BDF8)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-REST_API-0A1628?style=flat-square&logo=fastapi&logoColor=10B981)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-19-0A1628?style=flat-square&logo=react&logoColor=61DAFB)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-0A1628?style=flat-square&logo=typescript&logoColor=3178C6)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8-0A1628?style=flat-square&logo=vite&logoColor=A78BFA)](https://vite.dev/)
[![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy-2.0-0A1628?style=flat-square&logo=sqlalchemy&logoColor=F59E0B)](https://www.sqlalchemy.org/)
[![Docker](https://img.shields.io/badge/Docker-Compose-0A1628?style=flat-square&logo=docker&logoColor=2496ED)](https://www.docker.com/)
[![AI](https://img.shields.io/badge/AI-Evidence_Driven-059669?style=flat-square&logo=openai&logoColor=FFFFFF)](#ai-深度业务融合)

<br/>

<p>
  <a href="#核心能力全景"><b>核心全景</b></a> &nbsp;·&nbsp;
  <a href="#三端工作空间矩阵"><b>三端矩阵</b></a> &nbsp;·&nbsp;
  <a href="#ai-深度业务融合"><b>AI 融合</b></a> &nbsp;·&nbsp;
  <a href="#系统架构蓝图"><b>架构蓝图</b></a> &nbsp;·&nbsp;
  <a href="#碳减排核算与一致性引擎"><b>算法与一致性</b></a> &nbsp;·&nbsp;
  <a href="#快速启动与云端部署"><b>快速部署</b></a> &nbsp;·&nbsp;
  <a href="#核心接口速览"><b>API 速览</b></a>
</p>

</div>

---

## 核心能力全景

**青行 GreenGo** 是一套面向碳中和主题的城市绿色出行积分平台全栈工程实现。系统以**模块化单体 REST 后端 + 事务型 Outbox 异步处理 + 纯 SVG 可视化工作台 + 证据链驱动 AI**为核心设计，打通市民出行、减排核算、积分账本、商城兑换、商户核销与平台清算的完整业务闭环。

<p align="center">
  <img alt="GreenGo 核心能力 Bento 总览" src=".github/assets/greengo-bento.svg" width="100%" />
</p>

> [!NOTE]
> **项目定位声明**：本项目为软件工程综合实践原型系统。行程数据来源于用户上报记录，排放因子遵循平台版本化规则计算，结果不构成官方碳核证、真实碳交易或真实资金支付凭证。

---

## 三端工作空间矩阵

平台通过 **RBAC 角色鉴权与隔离路由** 为居民、合作商户和运营管理员提供专属工作台，全站覆盖 **20 个独立功能视图**（另含封面落地页、登录/注册页与个人信息页）：

<p align="center">
  <img alt="GreenGo 三端工作空间视觉蓝图" src=".github/assets/greengo-roles.svg" width="100%" />
</p>

<table>
<thead>
<tr>
  <th width="33.3%" align="left">🌿 居民端 · 7 项导航</th>
  <th width="33.3%" align="left">🏪 商户端 · 6 项导航</th>
  <th width="33.3%" align="left">🏛️ 管理员端 · 7 项导航</th>
</tr>
</thead>
<tbody>
<tr>
<td valign="top">

- **`/dashboard` 我的概览**：减碳总量、积分趋势柱状图、出行方式分布环形图与近期动态
- **`/journey` 记录出行**：支持公交/地铁/骑行/步行、自定义方式名称、起止地点与实时规则预估
- **`/mall` 积分商城**：按商户与品类筛选、**AI 个性化商品推荐**、幂等确认防重兑换
- **`/wallet` 积分账本**：收支可视化汇总、按本地日期/时区/方向筛选与全量流水核对
- **`/orders` 我的兑换**：兑换单核销进度追踪、待核销订单一键退款（自动退分回补库存）
- **`/support` 客服中心**：创建咨询工单并与平台人工客服对话
- **`/assistant` AI 出行助手**：个人统计零幻觉查库 + 绿色出行智能问答

</td>
<td valign="top">

- **`/merchant` 商户概览**：在售商品 KPI、订单履约环形图、品类供给柱状图、库存健康条与预警速览
- **`/merchant-products` 商品管理**：关键词搜索、上下架与品类筛选、分页列表、新增品类与商品维护
- **`/merchant-inventory` 库存管理**：低库存/售罄商品快捷补货、单品完整库存变更审计流水追踪
- **`/merchant-orders` 订单核销**：按履约状态筛选兑换单，执行商户核销确认
- **`/merchant-settlements` 积分结算**：结算状态分布统计与商户积分结算明细账单
- **`/support` 客服中心**：提交商户入驻、商品或结算相关咨询工单

</td>
<td valign="top">

- **`/admin` 运营总览**：深色碳减排指挥主卡、近 7 天双指标趋势、减碳占比、转化漏斗与健康度监控
- **`/admin-merchants` 商户管理**：新商户入驻申请审核（顶栏红点提醒直达）、合作商户列表与开通账号
- **`/admin-settlements` 积分清算**：核对商户已核销订单，执行平台积分清算并追踪分布
- **`/admin-rules` 排放规则**：排放因子柱状对比图、版本化规则发布与历史版本归档
- **`/admin-events` 事件队列**：Outbox 异步事件状态筛选、异常错误定位与手动重试触发
- **`/accounts` 账号管理**：多条件检索、编辑资料、重置密码及账号启停（即时吊销旧会话）
- **`/support` 客服中心**：全站人工工单处理 + **AI 查库证据链核查与草稿**

</td>
</tr>
</tbody>
</table>

---

## AI 深度业务融合

不同于简单的“通用对话壳”，GreenGo 将大模型能力通过统一服务端适配器（[`assistant_service.py`](green-commute/app/assistant_service.py)）精准嵌入 **3 个核心业务节点**，同时保持**核心资金/积分逻辑 100% 由确定性规则执行**：

| 融合节点 | 角色与接口 | 工作机制 | 工程防线（防幻觉 / 防越权 / 控成本） |
| :--- | :--- | :--- | :--- |
| **双轨出行助手** | 居民端<br>`POST /api/assistant/chat` | 识别个人行程/积分/订单时间窗查询时直连 SQL 查库统计；一般低碳知识与规则问答调用真实大模型（8 轮上下文）。 | 个人明细统计不外发给第三方模型，零幻觉；系统提示词明确禁止模型编造余额与订单。 |
| **商城好物推荐** | 居民端<br>`POST /api/products/recommendations` | 聚合用户近 7 天出行偏好与可用积分，预筛有库存且可兑换的候选商品，由模型输出 1–3 件结构化 JSON 推荐与理由。 | 商品描述标记为不可信数据防 Prompt 注入；白名单校验商品 ID；返回后**二次查库复核库存与余额**；30 分钟 `SHA-256` 指纹缓存。 |
| **工单证据链核查** | 管理员端<br>`POST /api/support/tickets/{id}/ai-draft` | 后端查库组装带编号的 `facts`（账本一致性、近 7 天行程与订单、提及单号、商户清算），模型生成摘要、分析与回复草稿。 | **强制绑定真实 `evidence_ids`**；模型返回后比对数据快照（变动返回 `409`）；AI 仅生成草稿，**必须管理员人工审阅后发送**。 |

> [!TIP]
> **零假 AI 原则**：服务端同时兼容 OpenAI `/chat/completions` 与 `/responses` 双协议，API Key 仅驻留服务端环境变量；未配置模型服务时明确返回 `503`，不伪造响应，且核心业务全链路完全独立可用。

---

## 系统架构蓝图

系统采用**模块化单体 REST 架构 + 事务型 Outbox 异步消费**，兼顾开发迭代效率、财务级事务一致性与清晰的云端部署边界：

<p align="center">
  <img alt="GreenGo 系统架构与云端部署蓝图" src=".github/assets/greengo-architecture.svg" width="100%" />
</p>

| 技术层 | 核心选型 | 关键职责 |
| :--- | :--- | :--- |
| **前端客户端** | React 19 · TypeScript 5 · Vite 8 · Pure SVG | 三端 SPA 工作台、零重型第三方图表依赖的纯 SVG 可视化、响应式布局与自托管显示字体 |
| **后端服务** | Python 3.12 · FastAPI · Pydantic v2 · Uvicorn | 类型安全 REST API、自动 OpenAPI 规范、同源托管 `frontend/dist` 静态产物 |
| **持久层** | SQLAlchemy 2.0 · SQLite / MySQL 8.4 (`pymysql`) | 事务条件更新、唯一幂等约束、双引擎兼容与幂等化增量表结构升级脚本 |
| **安全认证** | PBKDF2-HMAC-SHA256 · PyJWT · Email OTP | 密码加盐哈希、邮箱一次性验证码（控制台 / SMTP）、`token_version` 即时会话撤销 |
| **容器部署** | Docker · Docker Compose · HTTPS Reverse Proxy | 前后端同源单镜像、Web + Outbox Worker 双容器协同、健康检查与回环端口隔离 |

---

## 碳减排核算与一致性引擎

### 1. 整数级碳减排与积分模型

为彻底杜绝浮点精度漂移影响财务式积分台账，系统全程采用**整数米、整数克与整数积分**核算（默认基准排放 $E_{\text{base}} = 180\ \text{g CO}_2\text{e/km}$，公交 $70$、地铁 $40$、骑行 $0$、步行 $0$，每条行程永久绑定提交时生效的规则版本快照）：

$$m = \text{round}(d_{\text{km}} \times 1000)$$

$$\text{saved\_g} = \left\lfloor \frac{m \times \max(0,\ E_{\text{base}} - E_{\text{mode}})}{1000} \right\rfloor, \qquad \text{points} = \left\lfloor \frac{\text{saved\_g} \times R_{\text{pts/kg}}}{1000} \right\rfloor$$

$$\text{Balance}(u) \equiv \sum_{t \in \text{Ledger}(u)} \Delta_t$$

### 2. 五重业务一致性保障

| 保障维度 | 落地机制 | 解决的风险 |
| :--- | :--- | :--- |
| **提交幂等性** | `(user_id, client_trip_id)` 唯一约束 + 请求载荷校验；兑换单 `request_id` 唯一幂等键 | 防止弱网重试或重复点击导致的双倍发分、双倍扣库存 |
| **账本与库存原子性** | 扣分、扣库存、写订单、写 `PointTransaction` 与 `InventoryMovement` 全部在同一数据库事务内通过条件更新完成 | 杜绝负余额、商品超卖及账实不符 |
| **规则版本快照** | 每笔行程关联 `TripCalculation` 快照，新规则仅对发布后的新行程生效 | 保障历史减排量与积分发放记录可长期审计复核 |
| **Outbox 异步可靠性** | 业务事件与主交易同事务写入 `outbox_events`，由独立 `worker` 消费并保留重试次数与错误堆栈 | 避免异步通知或清算生成因进程崩溃而丢失 |
| **会话与归属隔离** | 全接口强制校验角色与资源归属；停用账号或重置密码递增 `token_version` | 阻止越权读写他人数据，确保账号管控即时生效 |

---

## 快速启动与云端部署

应用源码位于 [`green-commute/`](green-commute/) 目录，完整操作说明另见 [`green-commute/README.md`](green-commute/README.md)。

<details open>
<summary><b>🚀 方式一：本地开发与运行（Python + Node.js）</b></summary>

```bash
cd green-commute

# 1. 创建虚拟环境并安装后端依赖
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# Linux / macOS:      source .venv/bin/activate
python -m pip install -r requirements.txt

# 2. 编译前端静态资源
npm --prefix frontend ci
npm --prefix frontend run build

# 3. 升级数据库结构并初始化管理员
python -m scripts.upgrade_db
python -m scripts.create_admin site_admin

# 4. 启动服务（可选：另一终端运行 python -m scripts.worker 处理异步事件）
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

服务启动后访问：`http://127.0.0.1:8000`（交互式 API 文档：`http://127.0.0.1:8000/docs`）。

</details>

<details>
<summary><b>🐳 方式二：Docker Compose 部署（MySQL 8.4 配置方案）</b></summary>

```bash
cd green-commute
cp .env.example .env
# 在 .env 中设置强随机 JWT_SECRET、MYSQL_ROOT_PASSWORD、MYSQL_PASSWORD 及可选 AI 参数

docker compose build web worker
docker compose run --rm web python -m scripts.upgrade_db
docker compose run --rm web python -m scripts.create_admin site_admin
docker compose up -d
```

</details>

<details>
<summary><b>☁️ 方式三：华为云 ECS 线上验证部署架构说明</b></summary>

- **目标环境**：华为云 ECS（Ubuntu 22.04 LTS · Docker Compose）。
- **容器拓扑**：`greengo-web-1`（监听回环 `127.0.0.1:8000`，15 秒 `/api/health` 健康检查与日志轮转）+ `greengo-worker-1`（依赖 `web` 健康后启动 Outbox 消费）。
- **数据与安全**：使用外部挂载数据卷持久化 SQLite 数据库，敏感凭据由宿主机权限 `600` 的 `.env` 注入，前端与接口通过宿主机 HTTPS 反向代理对外暴露。
- **版本追踪**：每次发布采用对应 Git 提交号作为 Docker 镜像标签，确保本地、GitHub 与云端版本一一对应。
- *说明：仓库同时提供 MySQL 8.4 的 `docker-compose.yml` 编排配置；当前华为云单机实测落地的是 Docker Compose + SQLite 独立挂载卷 + HTTPS 反向代理方案。*

</details>

<details>
<summary><b>🧪 自动化测试脚本</b></summary>

在构建前端后，可在 `green-commute/` 目录下运行组件与业务规则测试套件（覆盖 RBAC 隔离、会话撤销、行程规则快照、账本与库存一致性、商户核销、管理员清算、客服与 AI 接口及前端路由）：

```bash
python -m pytest -q tests
```

</details>

---

## 核心接口速览

<details>
<summary><b>点击展开主要 REST API 端点清单（完整规范见启动后的 <code>/docs</code>）</b></summary>

| 模块 | 主要接口 | 权限 / 说明 |
| :--- | :--- | :--- |
| **认证与账号** | `POST /api/auth/register` · `POST /api/auth/login` · `POST /api/auth/email/*` · `GET /api/me` | 用户名密码 / 邮箱 OTP 登录注册，返回 JWT |
| **绿色出行** | `GET /api/rules/active` · `POST /api/trips` · `GET /api/trips` · `GET /api/trips/{id}` | 仅居民；幂等提交与历史快照详情 |
| **账本与商城** | `GET /api/wallet` · `GET /api/products` · `POST /api/products/recommendations` · `POST /api/redemptions` · `POST /api/redemptions/{id}/refund` | 仅居民；支持日期/时区筛选、AI 推荐、幂等兑换与退款 |
| **商户经营** | `GET/POST /api/merchant/categories` · `GET/POST/PATCH /api/merchant/products` · `GET/POST /api/merchant/products/{id}/inventory` · `GET /api/merchant/orders` · `POST /api/merchant/orders/{id}/fulfill` · `GET /api/merchant/settlements` | 仅商户；严格校验本店商品与订单归属 |
| **平台运营** | `GET /api/admin/stats` · `GET /api/admin/analytics` · `GET/PATCH /api/admin/merchant-applications` · `GET/POST /api/admin/merchants` · `GET/POST /api/admin/settlements` · `GET/POST /api/admin/rules` · `GET/POST /api/admin/events` · `GET/PATCH /api/admin/accounts` | 仅管理员；全站可视化聚合、审核、清算、规则与事件治理 |
| **客服与 AI** | `GET/POST /api/support/tickets` · `POST /api/support/tickets/{id}/messages` · `POST /api/support/tickets/{id}/ai-draft` · `GET /api/assistant/config` · `POST /api/assistant/chat` | 按角色隔离工单访问；AI 草稿限管理员，出行助手面向居民 |

</details>

---

## 仓库目录结构

```text
software_GCPS/
├── .github/assets/                 # GitHub 首页定制动态矢量视觉资产
├── green-commute/                  # 核心全栈应用工程
│   ├── app/
│   │   ├── main.py                 # FastAPI 路由、RBAC 权限与聚合统计接口
│   │   ├── models.py               # SQLAlchemy 实体模型与幂等唯一约束
│   │   ├── services.py             # 整数减排引擎、账本/库存事务与 Outbox 处理
│   │   ├── assistant_service.py    # 双轨 AI 助手、商城推荐与工单证据链核查
│   │   ├── security.py             # PBKDF2 密码哈希与 JWT 会话版本管理
│   │   ├── email_service.py        # 邮箱验证码投递服务（控制台 / SMTP）
│   │   └── db.py                   # SQLAlchemy 引擎配置与运行时结构检查
│   ├── frontend/                   # React 19 + TypeScript + Vite 前端工程
│   │   └── src/                    # 封面、登录、三端工作台、纯 SVG 图表与客服/AI
│   ├── scripts/                    # 数据库升级脚本、管理员初始化与 Outbox Worker
│   ├── tests/                      # pytest 组件、接口与一致性测试脚本
│   ├── Dockerfile                  # 前后端同源容器镜像构建配置
│   └── docker-compose.yml          # MySQL 8.4 + Web + Worker 容器编排模板
└── README.md                       # 仓库旗舰首页文档
```

---

<p align="center">
  <img alt="青行 GreenGo" src=".github/assets/greengo-footer.svg" width="100%" />
</p>
