<div align="center">

<picture>
  <img alt="青行 GreenGo — 城市绿色出行积分平台" src=".github/assets/greengo-banner.svg" width="100%" />
</picture>

<br/>

[![Python](https://img.shields.io/badge/Python-3.12-0F172A?style=flat-square&logo=python&logoColor=38BDF8)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-REST_API-0F172A?style=flat-square&logo=fastapi&logoColor=10B981)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-19-0F172A?style=flat-square&logo=react&logoColor=61DAFB)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-0F172A?style=flat-square&logo=typescript&logoColor=3178C6)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8-0F172A?style=flat-square&logo=vite&logoColor=A78BFA)](https://vite.dev/)
[![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy-ORM-0F172A?style=flat-square&logo=sqlalchemy&logoColor=F59E0B)](https://www.sqlalchemy.org/)
[![Docker](https://img.shields.io/badge/Docker-Compose-0F172A?style=flat-square&logo=docker&logoColor=2496ED)](https://www.docker.com/)
[![AI](https://img.shields.io/badge/AI-OpenAI_Compatible-059669?style=flat-square&logo=openai&logoColor=FFFFFF)](#ai-深度业务融合)

<br/>

**面向市民、合作商户与平台运营方的全链路城市绿色出行积分系统**  
`模块化单体架构` · `事务型 Outbox` · `整数账本与库存一致性` · `多角色 RBAC` · `证据链驱动 AI 助手`

<p>
  <a href="#核心业务闭环">核心闭环</a> &nbsp;·&nbsp;
  <a href="#三端功能全景">三端功能</a> &nbsp;·&nbsp;
  <a href="#ai-深度业务融合">AI 融合</a> &nbsp;·&nbsp;
  <a href="#系统架构与技术栈">系统架构</a> &nbsp;·&nbsp;
  <a href="#核心工程与一致性保障">工程设计</a> &nbsp;·&nbsp;
  <a href="#快速启动">快速启动</a> &nbsp;·&nbsp;
  <a href="#云端容器化部署">云端部署</a>
</p>

</div>

---

## 项目简介

**青行 GreenGo** 是碳中和主题的城市绿色出行积分平台软件工程项目。系统围绕**“绿色出行记录 → 碳减排量估算 → 积分发放与台账 → 积分商城兑换 → 商户核销履约 → 管理员清算”**构建完整业务闭环，并融合多维度数据可视化、人工客服工单以及面向真实业务节点的 AI 能力。

> [!NOTE]
> 本项目为软件工程教学与应用实践原型：行程数据由用户填报输入，碳排放因子遵循平台版本化规则计算，估算结果不构成官方碳核证、真实碳交易或真实资金支付凭证。

---

## 核心业务闭环

```mermaid
flowchart LR
    A["🚲 居民记录绿色出行<br/>公交 / 地铁 / 骑行 / 步行"] --> B["📐 版本化排放规则计算<br/>整数米 · 整数克 · 规则快照"]
    B --> C["💳 积分账本入账<br/>幂等防重 · 余额可追溯"]
    C --> D["🛍️ 积分商城兑换<br/>事务扣分 · 条件扣库存"]
    D --> E["🏪 商户核销履约<br/>订单状态流转 / 退款回补"]
    E --> F["🏛️ 管理员积分清算<br/>Outbox 异步事件 · 运营统计"]

    style A fill:#0F172A,stroke:#10B981,color:#F8FAFC
    style B fill:#0F172A,stroke:#06B6D4,color:#F8FAFC
    style C fill:#0F172A,stroke:#3B82F6,color:#F8FAFC
    style D fill:#0F172A,stroke:#8B5CF6,color:#F8FAFC
    style E fill:#0F172A,stroke:#F59E0B,color:#F8FAFC
    style F fill:#059669,stroke:#34D399,color:#FFFFFF
```

---

## 三端功能全景

系统基于 RBAC 角色权限与独立工作空间导航，将居民、商户与平台管理员的职责清晰隔离：

<table>
<tr>
<td width="33.3%" valign="top">

### 🌿 居民端 · 7 大模块
- **我的概览**：个人减碳总量、积分趋势柱状图、出行方式环形分布与近期动态
- **记录出行**：支持公交/地铁/骑行/步行、自定义方式名称、起止点与规则预估
- **积分商城**：多商户/多品类筛选、AI 个性化商品推荐、幂等确认兑换
- **积分账本**：收支可视化汇总、按日期/时区/方向筛选与全量流水对账
- **我的兑换**：订单状态追踪、待核销一键退款（返还积分并回补库存）
- **客服中心**：提交咨询工单与人工客服实时对话
- **AI 出行助手**：个人统计查库 + 绿色出行智能问答

</td>
<td width="33.3%" valign="top">

### 🏪 商户端 · 6 大模块
- **商户概览**：在售供给 KPI、订单履约分布图、品类分布柱状图、库存健康度条与预警速览
- **商品管理**：关键词搜索、上下架状态与品类筛选、分页管理、新增品类与商品维护
- **库存管理**：低库存/售罄预警快捷补货、单品完整库存变更审计流水查询
- **订单核销**：按履约状态筛选兑换单，一键完成到店核销确认
- **积分结算**：结算状态环形分布与商户积分结算明细账单追踪
- **客服中心**：商户入驻与结算问题工单咨询

</td>
<td width="33.3%" valign="top">

### 🏛️ 管理员端 · 7 大模块
- **运营总览**：碳减排指挥主卡、近 7 天活跃趋势图、出行减碳占比、品类供给、业务转化漏斗与健康度监控
- **商户管理**：新商户入驻申请审批（顶栏实时提醒）、合作商户列表与开通账号
- **积分清算**：核对商户已履约订单、状态分布统计与执行平台清算
- **排放规则**：排放因子可视化对比柱状图、版本化规则发布与历史快照归档
- **事件队列**：Outbox 异步事件状态监控、失败原因定位与手动重试触发
- **账号管理**：居民/商户检索、资料编辑、重置密码与启停状态管控（即时撤销旧会话）
- **客服中心**：全站工单处理 + AI 查库核查与回复草稿辅助

</td>
</tr>
</table>

---

## AI 深度业务融合

系统通过服务端统一适配器（[`assistant_service.py`](green-commute/app/assistant_service.py)）接入 OpenAI 兼容大模型接口（同时支持 `/chat/completions` 与 `/responses` 协议），坚持**“核心交易由确定性规则保障，AI 专注交互、推荐与证据辅助”**原则：

| 业务场景 | 适用角色 | 核心机制与工程防线 |
| :--- | :--- | :--- |
| **AI 绿色出行助手** | 居民 | **双轨路由**：命中个人行程/积分/订单统计意图时直接走确定性 SQL 查库（零幻觉、不外发隐私明细）；一般绿色出行与规则咨询调用大模型并维护 8 轮对话上下文。 |
| **积分商城 AI 好物推荐** | 居民 | 聚合近 7 天出行画像与当前积分余额，由数据库预筛可兑换候选商品，模型输出结构化 JSON 推荐理由；校验商品白名单、调用后二次复核库存余额，并启用 30 分钟内容指纹缓存。 |
| **客服工单 AI 核查助手** | 管理员 | **证据链 + 人机协同**：后端实时查库组装带编号的 `facts`（账本一致性、近 7 天行程/订单、对话提及订单号、商户清算），强制每条分析绑定真实 `evidence_ids`；模型返回后比对快照防脏数据，草稿需人工审阅后发送。 |

> **安全边界**：API Key 仅存服务端环境变量，不暴露给浏览器也不写入数据库；未配置模型服务时明确返回 `503` 提示，绝不编造假 AI 响应，且核心业务完全独立可用。

---

## 系统架构与技术栈

系统采用**模块化单体 REST 架构 + 事务型 Outbox 异步事件处理器**，在保证开发简洁性与强一致性的同时实现异步解耦：

```mermaid
flowchart TB
    Client["🌐 Web 客户端<br/>React 19 · TypeScript · Vite · 纯 SVG 可视化"]
    Proxy["🔒 HTTPS 反向代理层<br/>TLS 终结 · 回环隔离转发"]

    subgraph Server["Docker Compose 运行单元"]
        Web["⚙️ FastAPI 业务服务 (web)<br/>Auth/RBAC · Trips · Mall · Merchant · Admin · Support"]
        AI["✨ AI 适配服务<br/>双轨统计 · 结构化推荐 · 证据链草稿"]
        Worker["🔄 Outbox 消费进程 (worker)<br/>异步事件投递 · 失败重试"]
    end

    DB[("🗄️ 持久化存储<br/>SQLite 本地/云端卷 · MySQL 8 Compose 配置")]
    LLM["☁️ 外部大模型服务<br/>OpenAI 兼容 API（可选配置）"]

    Client --> Proxy --> Web
    Web --> AI
    Web <--> DB
    Worker <--> DB
    AI -.->|"按需服务端调用"| LLM

    style Client fill:#0F172A,stroke:#38BDF8,color:#F8FAFC
    style Proxy fill:#0F172A,stroke:#10B981,color:#F8FAFC
    style Web fill:#064E3B,stroke:#34D399,color:#FFFFFF
    style AI fill:#1E1B4B,stroke:#A78BFA,color:#F8FAFC
    style Worker fill:#0F172A,stroke:#F59E0B,color:#F8FAFC
    style DB fill:#1E293B,stroke:#64748B,color:#F8FAFC
    style LLM fill:#1E293B,stroke:#94A3B8,color:#E2E8F0
```

| 层次 | 技术选型 | 说明 |
| :--- | :--- | :--- |
| **后端服务** | Python 3.12 · FastAPI · Pydantic v2 · Uvicorn | 类型安全校验、自动生成 OpenAPI 文档、同源托管前端构建产物 |
| **数据与 ORM** | SQLAlchemy 2.0 · SQLite / MySQL 8 | 事务级锁与条件更新、唯一幂等约束、自动 Schema 增量升级脚本 |
| **前端客户端** | React 19 · TypeScript · Vite 8 · Pure SVG Charts | 无重型图表库依赖的纯 SVG 数据大屏、响应式工作台与独立封面页 |
| **认证与安全** | PyJWT · PBKDF2-HMAC-SHA256 · Email OTP | 密码加盐哈希、邮箱验证码注册/登录、`token_version` 即时会话吊销 |
| **容器与运维** | Docker · Docker Compose · Healthcheck | 前后端同源单镜像打包、Web/Worker 双容器编排、非 root 数据卷持久化 |

---

## 核心工程与一致性保障

- **全整数财务级计算**：里程精确到整数米（`distance_m`）、减排精确到整数克（`saved_g`）、积分采用整数向下取整，彻底规避浮点精度漂移。
- **端到端幂等保护**：行程提交通过 `(user_id, client_trip_id)` 唯一约束与请求指纹防重放（冲突返回 `409`）；商城兑换通过 `request_id` 幂等键防止重复扣分与重复减库存。
- **事务内账本与库存一致**：兑换扣分、库存扣减、退款回补均在数据库事务内结合条件更新完成，同时写入 `PointTransaction` 与 `InventoryMovement` 审计流水，支持全量对账校验。
- **版本化排放规则快照**：发布新排放规则仅影响后续行程，历史行程通过 `TripCalculation` 永久保留计算时的规则快照，确保历史积分可回溯复核。
- **Outbox 事务型异步队列**：订单创建等关键事件随主业务同事务落库，由独立 `worker` 消费并记录尝试次数与错误栈，管理员可在后台定位与手动重试。

---

## 快速启动

代码主目录位于 [`green-commute/`](green-commute/)。详细操作说明可参考 [`green-commute/README.md`](green-commute/README.md)。

<details open>
<summary><b>方式一：本地开发与运行（Python + Node.js）</b></summary>

```bash
cd green-commute

# 1. 创建虚拟环境并安装后端依赖
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# Linux / macOS:      source .venv/bin/activate
python -m pip install -r requirements.txt

# 2. 构建前端静态资源
npm --prefix frontend ci
npm --prefix frontend run build

# 3. 初始化数据库结构并创建管理员账号
python -m scripts.upgrade_db
python -m scripts.create_admin site_admin

# 4. 启动 Web 服务（可选：在另一终端运行 python -m scripts.worker）
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

启动后访问：`http://127.0.0.1:8000`（API 文档：`http://127.0.0.1:8000/docs`）。

</details>

<details>
<summary><b>方式二：Docker Compose（MySQL 8 配置方案）</b></summary>

```bash
cd green-commute
cp .env.example .env
# 编辑 .env，填写强随机 JWT_SECRET、MYSQL_ROOT_PASSWORD、MYSQL_PASSWORD 及可选 AI 配置

docker compose build web worker
docker compose run --rm web python -m scripts.upgrade_db
docker compose run --rm web python -m scripts.create_admin site_admin
docker compose up -d
```

</details>

<details>
<summary><b>自动化测试脚本</b></summary>

项目在 [`green-commute/tests/`](green-commute/tests/) 下包含认证与 RBAC、行程与规则快照、账本与库存一致性、商户核销与管理员清算、客服与 AI 助手及前端路由等自动化测试脚本，可在构建前端后于 `green-commute/` 目录执行：

```bash
python -m pytest -q tests
```

</details>

---

## 云端容器化部署

项目已完成在 **华为云 ECS（Ubuntu 22.04 + Docker Compose）** 目标环境上的真实部署与端到端验证：

- **双容器运行模式**：`greengo-web-1`（绑定回环 `127.0.0.1:8000`，内置 15 秒 `/api/health` 探活与日志轮转）与 `greengo-worker-1`（等待 Web 健康后自动启动消费 Outbox 事件）。
- **版本可追溯发布**：Docker 镜像标签与 Git 提交号一一对应，数据目录与环境配置挂载于容器外部，升级代码不丢失历史业务数据。
- **入口安全隔离**：后端不直接暴露明文端口，由宿主机 HTTPS 反向代理统一承接外部访问并转发至本地回环端口。

> **部署状态说明**：仓库同时提供基于 MySQL 8 的 `docker-compose.yml` 配置；当前华为云单机目标环境已验证落地的是 Docker Compose + SQLite 独立挂载卷 + HTTPS 反向代理方案。

---

## 仓库目录结构

```text
software_GCPS/
├── .github/assets/            # 仓库首页视觉资源
├── green-commute/             # 核心应用代码目录
│   ├── app/
│   │   ├── main.py            # FastAPI 路由、RBAC 权限与聚合接口
│   │   ├── models.py          # SQLAlchemy 数据模型与唯一约束
│   │   ├── services.py        # 减排计算、账本/库存事务与 Outbox 处理
│   │   ├── assistant_service.py # 双轨 AI 助手、商品推荐与工单核查
│   │   ├── security.py        # PBKDF2 密码哈希与 JWT 会话管理
│   │   ├── email_service.py   # 邮箱验证码发送（控制台 / SMTP）
│   │   └── db.py              # 数据库引擎与运行时结构检查
│   ├── frontend/              # React 19 + TypeScript + Vite 前端工程
│   │   └── src/               # 封面页、登录页、三端工作台、SVG 图表与客服/AI
│   ├── scripts/               # 数据库升级脚本、管理员初始化与 Outbox Worker
│   ├── tests/                 # pytest 组件与集成测试脚本
│   ├── Dockerfile             # 容器镜像构建文件
│   └── docker-compose.yml     # MySQL 8 + Web + Worker 容器编排模板
└── README.md                  # 项目首页文档
```

---

<div align="center">

**青行 GreenGo · 让每一次绿色出行都值得被看见**

</div>
