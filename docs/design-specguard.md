# SpecGuard 设计方案（本地优先 · 单人 8 周版）

> 基于 [原始执行方案](source-plan.txt) 改写。原文的 P0 范围、引用校验、异步任务、评测与验收思路全部保留；被改写的是**部署形态、数据层、队列实现和时间预算**，原因见 [决策记录](decisions-specguard.md)。
> 目标读者：你自己（实现时按节拆任务）+ 面试时的讲解。

## 0 结论速览

**一句话**：一个 Next.js 单体应用 + SQLite 单文件库 + 独立 worker 进程 + DeepSeek 结构化输出，做成「提交需求文档 → 异步审阅 → 逐条对照原文确认 → 导出 Markdown 报告」的本地可演示闭环。

| 项目 | 取值 |
| --- | --- |
| 页面数 | 7（首页/登录/注册/列表/新建/详情/示例） |
| 数据表 | 4 张业务表 + better-auth 的 4 张认证表 |
| 接口数 | 7 个业务接口 + 1 个认证路由 |
| 周期 | 8 周，每天 2–3 小时（含前 3–5 天基础补齐） |
| 现金成本 | 模型调用约 ¥30–80（含评测与返工），其余为 0 |
| 核心卖点 | 引用可信（块级定位 + 块内偏移）、失败可见（状态机 + 审计）、评测可复现（数据文件 + 脚本） |

**一句话验收**：陌生环境按 README 装完依赖，能登录、提交一份文本、看到排队→运行→完成、逐条接受/忽略、导出只含保留问题的 Markdown。

## 1 与原方案的差异

| 项 | 原方案 | 本方案 | 原因 |
| --- | --- | --- | --- |
| 部署 | Vercel + Supabase 云 + Inngest 云 | 本地 `pnpm dev` + 本地 worker | 不公开上线；本机无 Docker，云服务还要账号与付费 |
| 数据库 | Supabase Postgres + RLS | SQLite 单文件 + 应用层归属校验 | 零安装、零运维；隔离能力用越权测试证明 |
| 认证 | Supabase Auth | better-auth（邮箱 + 密码） | 不依赖云；成熟库，不自研密码哈希 |
| 异步任务 | Inngest | 任务表 + 独立 worker 进程 | 无额外服务；幂等/重试/超时全部可单测 |
| 模型 | 通用「LLM SDK」 | DeepSeek `deepseek-flash`，关 thinking | 国内直连、便宜；thinking 默认开启会拖慢并推高成本 |
| 引用定位 | 段落块 | 段落块 + 块内字符区间 | 只收纯文本，偏移可稳定计算，演示效果更好 |
| 周期 | 18 个工作日 | 8 周（含 3–5 天基础补齐） | 原排期不含学习成本 |
| 评测 | 15 份样本 | 5 份起步，做成可扩的数据+脚本 | 标注是纯人工；先跑通流程，再按需扩样本 |
| 成功标准 | 公开 Demo 3 分钟出结果 | 本地 3 分钟演示脚本 + 录屏 | 不公开上线 |
| 保留 | P0 八项、引用必须可定位、失败必须可见、审计字段、Markdown 导出、GitHub 包装清单 | 不变 | 这些是项目的可信度来源 |

## 2 目标与成功标准

| 验收项 | 标准 | 怎么验证 |
| --- | --- | --- |
| 首次价值 | 从 `pnpm dev` 起到看到第一份结果，≤ 3 分钟（用固定示例文档） | 掐表跑一遍，写进 README |
| 完整闭环 | 提交 / 排队 / 审阅 / 引用定位 / 人工确认 / 导出 六步全通 | Playwright 一条主路径 |
| 引用可信 | 界面上每条问题都能在原文定位；定位失败的条目不展示 | 单测 + 集成测试断言丢弃日志 |
| 失败可见 | 超时 / 非 JSON / 引用失败 / 限流都有明确状态与重试入口 | 假 provider 注入 4 类故障 |
| 数据隔离 | 用户 A 读不到用户 B 的 review / issue / 导出 | 双用户集成测试 |
| 幂等 | 连点两次「开始审阅」只产生一个有效任务，问题不重复 | 并发集成测试 |
| 可复现 | 全新环境按 README 能启动；核心链路有自动化测试 | 冷启动清单 + CI |
| 模型评估 | 5 份样本输出召回率 / 误报率 / 引用准确率 / 成功率 / P95 延迟，并写明样本量与局限 | `pnpm eval` 产表，粘进 README |

> 不设「线上地址」验收项。原方案里的公开演示改为：本地录屏 + 部署预案文档。
> 平台范围（D21）：Windows 10/11 + Chrome/Edge/Firefox，最小窗口 1366×768；不做移动端，窗口更窄不保证布局。

## 3 功能设计

### 3.1 主路径（唯一一条）

| 阶段 | 用户动作 | 系统处理 | 失败与回退 |
| --- | --- | --- | --- |
| 1 | 打开首页，点「看示例」 | 渲染内置示例（预置的 review + issues，只读） | 数据缺失时显示空态与「返回首页」 |
| 2 | 注册 / 登录 | better-auth 建 session（HttpOnly Cookie） | 邮箱格式、密码长度、重复注册在提交前提示 |
| 3 | 新建审阅，填标题 + 粘贴文本 | 校验空值 / 长度（≤ 30000 字符）/ 字符数统计；落库为 `review`，状态 `draft` | 超限不截断，保留输入并提示实际字数 |
| 4 | 点「开始审阅」 | 建 `job`（`queued`），页面进入轮询 | 已有 `queued/running` 任务时返回既有任务，不重复建 |
| 5 | 停在详情页等 | worker 领取 → `running` → 切块 → 调模型 → 校验 → 写 `issues` → `succeeded` | 失败写 `failed` + 错误类别；可点「重试」建新 job |
| 6 | 看结果：左侧问题卡，右侧原文 | 点问题卡滚动到对应块并高亮；块内高亮引用片段 | 引用算不出区间时整条丢弃并记审计 |
| 7 | 逐条「保留 / 忽略」并写备注 | 更新 `issue.decision` 与 `note` | 保存失败保留界面状态并可重试 |
| 8 | 导出 Markdown | 只汇总 `accepted` 的问题，附原文引用与建议 | 没有保留项也允许导出「空报告」 |

### 3.2 P0 功能与页面

| 页面 | 路由 | 必须做到 | 估时 |
| --- | --- | --- | --- |
| 首页 | `/` | 一句话定位、两个入口（登录后新建 / 看示例）、技术栈说明 | 3h |
| 登录注册 | `/login` `/register` | 邮箱+密码、错误提示、登录后跳列表 | 5h |
| 审阅列表 | `/reviews` | 标题、状态徽标、更新时间、空状态、分页可先不做 | 4h |
| 新建审阅 | `/reviews/new` | 标题、正文、字数计数、示例文档一键填充 | 4h |
| 审阅详情 | `/reviews/[id]` | 状态区（含耗时/尝试次数）、问题卡列表、原文对照、决策按钮、备注、重试 | 12h |
| 示例审阅 | `/demo` | 只读展示一份预置结果，不需要登录 | 4h |
| 模型设置 | `/settings` | 预设供应商 + 模型 + Key；测试连接；显示当前来源与掩码；清除后回退 env | 8h |
| 导出 | `/api/reviews/[id]/export` | 下载 `.md`，文件名含标题与日期 | 2h |

**详情页的三态**（这是最容易做崩的地方，先定死）：

- `queued`：显示「排队中，当前第 N 位」+ 禁用重试按钮 + 每 2s 轮询
- `running`：显示已运行秒数（任务级进度，单次模型调用不存在"第几块"的真实进度）+ 每 2s 轮询
- `succeeded`：问题列表 + 「全部完成，用时 12.4s，尝试 1 次」
- `failed`：错误类别（超时 / 格式错误 / 限流 / 引用全失败 / 密钥无效）+ 建议动作 + 重试按钮

### 3.3 明确不做

- 实时协作、团队与角色、计费、多语言、暗色主题切换
- 移动端 / 响应式适配（D21：仅 Windows 桌面 1366×768 起）
- PDF / DOCX 上传解析（P1 路线图）
- 问题编辑与复查对比、项目多版本对比（P1 路线图）
- 向量检索 / RAG / 微调（本项目的输入是完整短文档，不需要）
- 公开部署与域名（只留预案）

### 3.4 状态机

```
review.status:  draft ──提交──> queued ──worker 领取──> running ──成功──> succeeded
                                   ▲                        │
                                   └──────── 重试 ───────────┴──失败──> failed

job.status:     queued ──claim──> running ──> succeeded | failed
                  ▲                   │
                  └── 超时回收/退避 ───┘

issue.decision: pending ──> accepted | ignored     （可反复切换，落 note）
```

| 迁移 | 触发者 | 附带的写入 |
| --- | --- | --- |
| `draft → queued` | 用户点开始 | 插入 job，`run_no+1`，写 `issue_events(type=job_queued)` |
| `queued → running` | worker | 写 `locked_at`、`started_at`、`attempts+1` |
| `running → succeeded` | worker | 批量写 issues，写 `finished_at`、`usage_tokens` |
| `running → failed` | worker | 写 `error_code`、`finished_at`；不删已写入的部分结果前先清空该 job 的问题（保证幂等） |
| `failed → queued` | 用户点重试 | 新建 job（不改旧 job 记录，审计保留） |
| `running → queued` | worker 启动时巡检 | `locked_at` 超过 10 分钟视为失联，`attempts+1`，`run_after` 退避 |

**硬规则**：同一 review 同时最多一个 `queued|running` 的 job —— 用 SQLite 部分唯一索引在数据库层强制，不靠前端禁按钮。

## 4 技术栈：三套方案

版本按 2026-11 实测：`next@16.4.6`、`react@19`、`tailwindcss@4.3.5`、`drizzle-orm@0.45.4`（v1 仍是 beta，不用）、`better-auth@1.7.28`、`better-sqlite3@13.2.0`、`zod@4.6.7`、`vitest@5.1.1`、`@playwright/test@1.65.1`。

### 方案 A：零依赖本地栈（推荐）

- **技术栈**：Next.js 16 App Router + TypeScript + Tailwind 4 + 手写原子组件（D16）；SQLite（better-sqlite3 + Drizzle 0.45 + drizzle-kit 迁移）；better-auth（邮箱+密码、Kysely 适配器，见 D15）；每用户 LLM 凭据（AES-256-GCM 落库、按用户解析，D19）；自建任务表 + `tsx` 启动的独立 worker；DeepSeek `deepseek-flash`（JSON 模式、thinking 关闭）；Zod 4 做输出契约；Vitest + Playwright。
- **为什么适合**：一条 `pnpm i && pnpm db:migrate && pnpm dev:all` 就能跑；不依赖任何账号、云服务、Docker；每个技术点都能被单独测试，正好对上你要讲的三件事（结构化校验、异步任务、评测）。
- **开发难度 / 维护成本**：中。学习面集中在 Next 的 Server/Client 组件边界、Drizzle 的 schema→迁移、以及一个 60 行的 worker 循环。维护成本接近 0（没有服务要续费、要升级）。
- **目标地区能否顺利使用**：能。DeepSeek 国内直连，npm 源实测 2.5 秒装完原生模块，无需代理。
- **你得自己管的东西**：`.env.local` 里的 `DEEPSEEK_API_KEY` 与 `BETTER_AUTH_SECRET`；`data/app.db` 这个文件（备份=复制）；worker 进程要跟 web 一起起（脚本里替你起）。
- **主要风险**：SQLite 只能单写者，worker 与 web 同时写必须开 WAL（本方案已定死 `journal_mode=WAL` + `busy_timeout=5000`）；没有 RLS，隔离靠代码纪律 + 测试。

### 方案 B：原生 Postgres + 真 RLS

- **技术栈**：A 的基础上把 SQLite 换成本机安装的 PostgreSQL 17（EDB 安装包，不装 Docker），保留 `ROW LEVEL SECURITY` 与 `SET LOCAL app.user_id` 的每请求事务模式；其余不变。
- **为什么适合**：面试可以讲「行级权限真的在数据库层生效」，比口头说「我在代码里判断了」更有说服力；SQL 练习也更接近真实岗位。
- **开发难度 / 维护成本**：中高。多一个要装、要启、要备份的服务；每个请求要包一层事务并注入 `app.user_id`；连接池与本地端口冲突是常见坑。
- **目标地区能否顺利使用**：能（本地服务，不涉及网络）。
- **你得自己管的东西**：Postgres 服务、数据目录、连接串、每请求的 RLS 上下文；多一套迁移命令。
- **主要风险**：RLS 的调试成本高（策略写错时表现为「查不到数据」而不是报错）；对单人项目属于过度设计。

### 方案 C：云端托管（回到原方案）

- **技术栈**：Vercel + Supabase（Auth/Postgres/RLS）+ Inngest 云 + 任一 LLM。
- **为什么适合**：最接近原执行方案，简历上「Vercel/Supabase/Inngest」三个词都是国内面试官认得的；免运维，部署即上线。
- **开发难度 / 维护成本**：低（写代码）／高（运维与排障）。要处理三家服务的账号、环境变量、签名校验、免费额度与冷启动。
- **目标地区能否顺利使用**：不确定。三家均为海外托管，中国大陆访问的速度与稳定性需要实测；Vercel 域名在大陆的可达性历来不稳定。
- **你得自己管的东西**：三套密钥（Supabase service role、Inngest signing key、模型 key）、数据库迁移的云端执行、用量与账单。
- **主要风险**：演示当天网络抽风；免费额度触发限流；service role key 一旦进前端包就是数据泄露。

### 推荐：方案 A

起决定作用的一条：**你的验收场景是本地演示，方案 A 的失败面最小**——没有网络依赖、没有账号依赖、没有额度依赖，最坏情况是模型 API 挂了，而此时可以用假 provider 演示界面与状态机。

方案 B 的 RLS 是唯一值得为它多花时间的理由；如果你在第 4 周还有余力，可以按「仓储层已抽出」的结构平滑替换，替换成本约 1–2 天（见 §6.3）。

仍会改变推荐的问题：如果面试时间提前到 4 周内 → 砍到方案 A 的最小版（去掉示例页与评测脚本）；如果需要投海外岗 → 方案 C 的叙事价值上升。

## 5 架构

### 5.1 分层

```
页面层  Server Component 负责读（列表、详情首屏）
        Client Component 负责交互（表单、轮询、决策按钮）
   ↓
接口层  Route Handlers：鉴权 → 参数校验 → 调领域/仓储 → 统一错误响应
   ↓
领域层  纯函数，不碰 IO：切块、归一化、引用定位、去重、状态迁移规则
   ↓
仓储层  唯一允许写 SQL 的地方；每个函数第一个参数是 userId
   ↓
存储    SQLite（WAL）+ 文件系统（导出、评测样本）

worker 进程：复用领域层与仓储层，只多「取任务 / 调模型 / 写结果」三件事
```

**为什么用 Route Handlers 而不是 Server Actions**：接口可以用 `curl` 和集成测试直接打，鉴权与错误码是显式的，面试时能画出来。代价是多写一层 fetch 封装。

### 5.2 一次审阅的时序

1. `POST /api/reviews` → 校验 → 写 `reviews(status=draft)` → 返回 id
2. `POST /api/reviews/:id/jobs` → 事务内查是否有活动 job → 无则插 `queued` 并 `reviews.status=queued` → 返回 job
3. 页面每 2s `GET /api/reviews/:id`，拿到 `status` + `progress`
4. worker 循环：`UPDATE ... WHERE status='queued' AND run_after<=now RETURNING *` 原子领取 → `running`
5. worker：`splitBlocks(source_text)` → 组装 prompt → 调 DeepSeek（60s 超时）→ 拿 `content`
6. worker：`JSON.parse` → `Zod.parse` → 逐条 `locateQuote` → 去重 → 事务内清旧结果 + 批量插入 `issues`
7. worker：`succeeded`，写 `finished_at`、token 用量；失败则写 `failed` + `error_code`
8. 页面轮询到终态后停止，渲染问题列表

### 5.3 进程与并发

| 进程 | 启动 | 职责 | 注意事项 |
| --- | --- | --- | --- |
| web | `next dev` | 页面与接口 | `better-sqlite3` 必须跑在 Node runtime（不能用 edge） |
| worker | `tsx src/worker/main.ts` | 取任务、调模型、写结果 | 单实例；启动时先跑一次「失联任务回收」 |

两个进程操作同一个 `.db` 文件，连接初始化必须统一执行：

```ts
db.pragma('journal_mode = WAL')
db.pragma('busy_timeout = 5000')
db.pragma('foreign_keys = ON')
```

`pnpm dev:all` 用 `concurrently` 同时拉起两者；也可以开两个终端，README 里两种都写。

### 5.4 目录结构

```
specguard/
├─ data/
│  ├─ app.db                 # 运行期生成，.gitignore
│  └─ eval/                  # 评测样本与标注，进仓库
├─ prompts/v1-review.md      # 提示词随代码版本化
├─ src/
│  ├─ app/
│  │  ├─ page.tsx            # 首页
│  │  ├─ login/page.tsx
│  │  ├─ register/page.tsx
│  │  ├─ demo/page.tsx
│  │  ├─ reviews/page.tsx
│  │  ├─ reviews/new/page.tsx
│  │  ├─ reviews/[id]/page.tsx
│  │  └─ api/
│  │     ├─ auth/[...all]/route.ts
│  │     ├─ reviews/route.ts
│  │     ├─ reviews/[id]/route.ts
│  │     ├─ reviews/[id]/jobs/route.ts
│  │     ├─ reviews/[id]/export/route.ts
│  │     └─ issues/[id]/route.ts
│  ├─ components/            # 卡片、状态徽标、原文块、按钮
│  ├─ lib/
│  │  ├─ auth.ts             # better-auth 实例
│  │  ├─ db/{client.ts,schema.ts}
│  │  ├─ domain/{blocks.ts,quote.ts,jobs.ts}
│  │  ├─ llm/{provider.ts,deepseek.ts,fake.ts,schema.ts,prompt.ts}
│  │  ├─ repos/{reviews.ts,jobs.ts,issues.ts}
│  │  └─ http/{guards.ts,errors.ts}
│  └─ worker/main.ts
├─ tests/{unit,integration}/
├─ e2e/
├─ drizzle/                  # 迁移文件
└─ scripts/eval.ts
```

单仓库单 package，不做 monorepo —— 共享代码用路径别名 `@/lib/*`，worker 里用相对路径导入同一批文件。

## 6 数据模型

时间统一存 Unix 毫秒（`integer`），避免 SQLite 时区坑；ID 用 `crypto.randomUUID()`。

### 6.1 DDL

```sql
create table reviews (
  id             text primary key,
  -- 注意：这里没有外键。认证用户表由 better-auth 创建，见决策 D14
  user_id        text not null,
  title          text not null,
  source_text    text not null,
  source_hash    text not null,             -- sha256，用于判断「同一份文档重复提交」
  char_count     integer not null,
  status         text not null default 'draft'
                 check (status in ('draft','queued','running','succeeded','failed')),
  created_at     integer not null,
  updated_at     integer not null
);
create index reviews_user_time on reviews(user_id, created_at desc);

create table review_jobs (
  id             text primary key,
  review_id      text not null references reviews(id) on delete cascade,
  status         text not null
                 check (status in ('queued','running','succeeded','failed')),
  run_no         integer not null,              -- 第几次运行，从 1 开始
  attempts       integer not null default 0,    -- 同一次运行内的重试次数
  progress_done  integer not null default 0,    -- 已处理块数
  progress_total integer not null default 0,
  model          text not null,
  prompt_version text not null,
  error_code     text,
  error_message  text,
  locked_at      integer,
  run_after      integer not null default 0,    -- 退避时刻
  started_at     integer,
  finished_at    integer,
  input_tokens   integer,
  output_tokens  integer,
  created_at     integer not null
);
-- 同一 review 同时只能有一个活动任务，数据库层强制幂等
create unique index jobs_one_active on review_jobs(review_id)
  where status in ('queued','running');
create index jobs_queue on review_jobs(status, run_after);

create table issues (
  id          text primary key,
  review_id   text not null references reviews(id) on delete cascade,
  job_id      text not null references review_jobs(id) on delete cascade,
  block_id    text not null,                    -- B001
  quote       text not null,                    -- 原文片段（未归一化）
  quote_norm  text not null,                    -- 归一化后，用于去重
  quote_start integer not null,                 -- 块内原始字符起点
  quote_end   integer not null,
  category    text not null check (category in
              ('vague','conflict','missing_acceptance','untestable','missing_edge')),
  severity    text not null check (severity in ('high','medium','low')),
  reason      text not null,
  suggestion  text not null,
  confidence  real,
  decision    text not null default 'pending'
              check (decision in ('pending','accepted','ignored')),
  note        text,
  created_at  integer not null,
  decided_at  integer
);
create unique index issues_dedup on issues(review_id, block_id, category, quote_norm);
create index issues_review on issues(review_id, block_id);

create table issue_events (
  id         text primary key,
  review_id  text not null,
  issue_id   text,                              -- 丢弃类事件没有 issue_id
  type       text not null,                     -- 见 6.2
  payload    text,                              -- JSON 字符串，便于复盘
  created_at integer not null
);
create index events_review on issue_events(review_id, created_at);

-- 每个用户一份 LLM 配置（D19）。baseUrl 不落库：它由预设固定。
create table llm_settings (
  user_id        text primary key,
  preset         text not null,              -- deepseek / siliconflow / openai
  model          text not null,
  api_key_cipher text not null,              -- v1.<iv>.<tag>.<ciphertext>（base64url）
  key_hint       text not null,              -- 掩码用，例如 sk-****abcd
  created_at     integer not null,
  updated_at     integer not null
);

-- 设置审计：只记元信息，不记 key 明文或密文
create table settings_events (
  id         text primary key,
  user_id    text not null,
  type       text not null,                  -- llm_settings_saved / cleared / test_ok / test_failed
  payload    text,
  created_at integer not null
);
create index settings_events_user on settings_events(user_id, created_at);
```

better-auth 会自己生成 `user / session / account / verification` 四张表（`npx auth@latest generate` 产出 Drizzle schema），不要手写。

### 6.2 审计事件类型

| type | 何时写 | payload 关键字段 |
| --- | --- | --- |
| `job_queued` | 用户点开始 / 重试 | `runNo` |
| `job_claimed` | worker 领取 | `attempt` |
| `job_retry_scheduled` | 限流/超时后安排重试 | `attempt`, `runAfter`, `reason` |
| `drop_invalid_quote` | 引用找不到 | `blockId`, `quote`（截断 80 字） |
| `drop_duplicate` | 命中唯一索引 | `blockId`, `category` |
| `llm_invalid_json` | JSON 解析/Zod 失败 | `attempt`, `finishReason` |
| `job_succeeded` / `job_failed` | 终态 | `elapsedMs`, `issueCount`, `errorCode` |

只记「可复盘的元信息」，**不记完整原文与完整模型响应**（日志最小化，见 §10）。

### 6.3 迁移到 Postgres + RLS 的预留

仓储层每个函数签名都强制 `(userId, ...)`，SQL 里也都带 `user_id = ?`。换成 Postgres 时：

1. 把 `better-sqlite3` 驱动换成 `postgres-js`，schema 类型基本不动；
2. 每请求事务里执行 `SET LOCAL app.user_id = $1`；
3. 给 `reviews/review_jobs/issues` 加策略：`using (user_id = current_setting('app.user_id')::uuid)`；
4. 应用层校验保留（双保险），不删。

这一节是面试时讲「为什么没上 RLS、什么时候该上」的现成答案。

## 7 接口设计

统一响应形状：成功 `{ data: ... }`，失败 `{ error: { code, message } }`；HTTP 状态码与 `code` 同时表达。

| 方法 | 路径 | 作用 | 请求 | 响应 | 鉴权 |
| --- | --- | --- | --- | --- | --- |
| POST | `/api/reviews` | 新建审阅 | `{title, sourceText}` | `{id, status}` | 需登录 |
| GET | `/api/reviews` | 列表 | `?cursor&limit` | `{items[], nextCursor}` | 需登录 |
| GET | `/api/reviews/:id` | 详情（含 job 与 issues） | — | `{review, job, issues[]}` | 需登录 + 归属 |
| DELETE | `/api/reviews/:id` | 删除 | — | `{ok:true}` | 需登录 + 归属 |
| POST | `/api/reviews/:id/jobs` | 开始 / 重试 | — | `{jobId, status}` | 需登录 + 归属 |
| PATCH | `/api/issues/:id` | 改决策 / 备注 | `{decision?, note?}` | `{issue}` | 需登录 + 归属 |
| GET | `/api/reviews/:id/export` | 导出 Markdown | — | `text/markdown` 附件 | 需登录 + 归属 |
| GET | `/api/settings/llm` | 读配置（只回掩码与来源） | — | `{configured, preset, model, keyHint, source, warning}` | 需登录 |
| PUT | `/api/settings/llm` | 保存配置（apiKey 留空=沿用旧 key） | `{preset, model, apiKey?}` | 同 GET | 需登录 |
| DELETE | `/api/settings/llm` | 清除配置，回退 env/fake | — | 同 GET | 需登录 |
| POST | `/api/settings/llm/test` | 测试连接（可用未保存的值） | `{preset, model, apiKey?}` | `{ok, latencyMs, message}` | 需登录 |
| * | `/api/auth/[...all]` | better-auth | — | — | — |

### 7.1 校验规则（在接口层，不在页面层）

| 字段 | 规则 | 违反时 |
| --- | --- | --- |
| `title` | 1–80 字符，去首尾空格后非空 | 400 `invalid_title` |
| `sourceText` | 1–30000 字符；去空白后 ≥ 20 字符 | 400 `invalid_source` / 413 `source_too_long` |
| `sourceText` 重复 | 同用户同 `source_hash` 且存在活动任务 → 返回既有 review | 200 带 `duplicate:true` |
| `decision` | 枚举 `accepted/ignored/pending` | 400 `invalid_decision` |
| `note` | ≤ 500 字符 | 400 `note_too_long` |
| 归属 | 资源 `user_id !== session.userId` | 404 `not_found`（不返回 403，避免泄露存在性） |

### 7.2 错误码

| code | 场景 | 界面表现 |
| --- | --- | --- |
| `unauthorized` | 未登录 | 跳登录页 |
| `not_found` | 不存在或不属于当前用户 | 404 页 + 返回列表 |
| `invalid_*` | 字段校验失败 | 表单内联提示，保留输入 |
| `source_too_long` | 超 30000 字符 | 显示实际字数与上限 |
| `job_conflict` | 已有活动任务 | 跳转到该任务进度 |
| `rate_limited` | 手动重试过于频繁 | 提示下次可重试时间 |
| `llm_timeout` / `llm_rate_limited` / `llm_invalid_json` / `llm_auth` | worker 写入 job | 详情页显示错误类别 + 建议动作 |
| `internal` | 兜底 | 提示「已记录」+ 追踪 id |

## 8 AI 层设计

### 8.1 供应商抽象

```ts
// src/lib/llm/provider.ts
export interface ReviewInput { blocks: Block[]; sourceText: string }
export interface RawIssue {
  block_id: string; category: Category; severity: Severity;
  quote: string; reason: string; suggestion: string; confidence?: number;
}
export interface LlmResult {
  issues: RawIssue[]; inputTokens?: number; outputTokens?: number;
  latencyMs: number; raw: string;
}
export interface LlmProvider { review(input: ReviewInput): Promise<LlmResult> }
```

实现：`deepseek.ts` 里的 `createOpenAiCompatibleProvider` 是唯一的真实实现（DeepSeek / 硅基流动 / OpenAI 都走它，差异用 `sendThinking`、`sendMaxTokens`、`baseUrl` 三个开关表达）；`fake.ts` 承担测试与无网演示，并用 `mode` 覆盖非法 JSON / 无效引用等故障注入。**所有自动化测试只用 fake，不烧钱、不受网络影响。**

**凭据解析**（D19）：worker 每个任务按 `review.user_id` 解析 provider，顺序是「用户配置 > 环境变量 > 假 provider」；用户配置存在但解密失败或供应商未知时抛 `llm_config`，**不回退**。`job.model` 在入队时先写来源标签，成功后由实际 `provider.name` 覆盖（例如 `user:deepseek:deepseek-flash`）。

### 8.2 切块

```ts
// 纯函数，输入相同输出必相同 —— 这样才能在导出、定位、测试三处复用
splitBlocks(sourceText: string): Block[]
// Block = { id: 'B001', index: 1, text: string }
```

规则：按空行切段；合并连续短段落到一个块（≥ 40 字）；超过 800 字的块再按句号切；忽略只有标题符号的行不丢弃（标题也是需求的一部分）。切块规则写进单测，样本覆盖空行过多、超长段、纯标题、Windows 换行（`\r\n`）。

**为什么不切块送多次调用**：DeepSeek 上下文是 1M，3 万字的文档一次装得下；冲突类问题需要跨段比较，分块调用反而要额外做跨块合并。切块只是为了「编号 + 定位 + 展示」，不是为了省 token。

### 8.3 提示词与输出契约

`prompts/v1-review.md` 里存 system prompt，代码里拼 user 内容。要点：

- 明确 5 个类别与判断标准（照抄原文档 §5.1 的表，用中文写清）
- 明确「`quote` 必须是从给出的段落里逐字复制的连续片段，不得改写、不得跨段拼接、不得包含段落编号」
- 明确「没有把握就不要报，宁可少报」
- 给出 1 个正例 + 1 个反例（反例演示「把两段拼成一段 quote」会被丢弃）
- 要求输出 `{"issues": [...]}`，且 prompt 里出现 "json" 字样（JSON 模式的前置要求）

```json
{
  "issues": [
    {
      "block_id": "B003",
      "category": "missing_acceptance",
      "severity": "high",
      "quote": "系统应在用户提交后尽快给出结果",
      "reason": "「尽快」没有可观测的时间上限，无法设计测试",
      "suggestion": "改为：提交后 30 秒内返回结果；超时则显示排队位置",
      "confidence": 0.82
    }
  ]
}
```

字段约束（Zod，`src/lib/llm/schema.ts`）：

| 字段 | 约束 | 失败处理 |
| --- | --- | --- |
| `block_id` | `/^B\d{3}$/` 且存在于本次输入 | 整条丢弃 |
| `category` | 5 个枚举之一 | 整条丢弃 |
| `severity` | `high/medium/low` | 整条丢弃 |
| `quote` | 4–200 字符 | 整条丢弃 |
| `reason` / `suggestion` | 10–300 字符 | 整条丢弃 |
| `confidence` | 0–1，缺省 `null` | 保留 |

顶层再用 `z.object({issues: z.array(issue).max(40)})` 包一层，超量整批失败并重试一次。

### 8.4 引用定位（本项目的核心算法）

```ts
normalizeWithMap(s: string): { text: string; map: number[] }  // map[i] = 归一化后第 i 个字符在原文中的下标
locateQuote(block: Block, quote: string): { start: number; end: number } | null
```

`normalizeWithMap` 的处理顺序（每一步都要在单测里断言映射正确）：

1. Unicode `NFKC` 归一（全角字母数字 → 半角，兼容字符统一）
2. 删除零宽字符（`\u200b-\u200f`、`\ufeff`）
3. 全角空格 `\u3000` → 半角空格
4. 连续空白折叠为 1 个空格
5. 去首尾空格

`locateQuote` 用 `indexOf` 在归一化文本里找归一化后的 quote，命中后用 `map` 反查回原文的 `[start, end)`。找不到就返回 `null`，调用方丢弃整条并写 `drop_invalid_quote` 事件。

**这解释了为什么界面上能做块内高亮**：原方案只到段落级，是因为担心不同格式（PDF/DOCX）定位不稳；本项目只收纯文本，同一套归一化规则对「原文」和「模型返回」都生效，偏移是确定的。面试可以直接讲这段取舍。

### 8.5 去重与数量控制

1. 同批内去重：键为 `(block_id, category, quote_norm)`，保留 `confidence` 高的那条
2. 落库兜底：`issues_dedup` 唯一索引，冲突写 `drop_duplicate`
3. 上限：每块 ≤ 3 条、每次审阅 ≤ 20 条；超出按 `severity` 排序截断，并记事件
4. 重跑（新 job）：事务内先 `delete from issues where review_id=?`，再批量插入 —— 保证「同一 review 不出现两批问题」

### 8.6 失败分类与重试

| 情况 | 判定 | 动作 | 最终错误码 |
| --- | --- | --- | --- |
| HTTP 429 | 响应码 | 退避 2s → 8s → 30s，最多 3 次 | `llm_rate_limited` |
| 超时 | 单次 ≥ 60s | 重试 2 次 | `llm_timeout` |
| 5xx | 响应码 | 重试 2 次 | `llm_upstream` |
| 401 / 402 | 响应码 | **不重试**（重试无意义） | `llm_auth` / `llm_billing` |
| 非 JSON / Zod 失败 | 解析异常 | 带纠错提示重试 1 次 | `llm_invalid_json` |
| `content` 为空白 | 见 8.7 | 同「非 JSON」 | `llm_invalid_json` |
| 引用全部定位失败 | `issues.length > 0` 且全部丢弃 | 不重试，成功但结果为空 + 事件记录 | 成功 |

重试计数写 `attempts`，退避时间写 `run_after`；worker 每轮扫描 `run_after <= now` 的任务，不做进程内 `setTimeout`（进程重启不丢）。

### 8.7 DeepSeek 的两个坑（实测文档）

1. **thinking 默认开启**，且 thinking 模式下 `temperature` / `presence_penalty` / `frequency_penalty` 全部无效，`reasoning_content` 会额外消耗输出 token。结构化抽取要显式关闭：OpenAI 兼容格式下传 `thinking: {type: 'disabled'}`（Python SDK 是 `extra_body`，Node 侧直接放在请求体里）；关掉后 `top_p` 固定为 1.0。
2. **JSON 模式失败会返回空白**：官方文档写明「模型输出无法识别为 JSON 时，API 会把非 JSON 内容替换成空格」，于是可能出现 `finish_reason=stop` 但 `content` 全是空格。代码必须把「空 content」当成解析失败处理并重试，不能当成「没有发现问题」。

模型名用 `deepseek-flash`（当前主推，JSON 输出、工具调用、1M 上下文都支持）；`deepseek-v4-pro` 贵约 4 倍，留作效果对比的 P1。

**调用方式**：直接用 `fetch` 打 `https://api.deepseek.com/chat/completions`，用 `AbortController` 实现 60 秒超时，请求体里直接带 `thinking: {type:'disabled'}`。不要引入 openai SDK —— `thinking` 是非标准参数，不同 SDK 版本对它放 `body` 还是 `extra_body` 处理不一致，排查成本高于收益；一个 40 行的 fetch 客户端也更好测。

### 8.8 成本估算

一次 3 万字审阅 ≈ 输入 2 万 token + 输出 2 千 token，按 `deepseek-flash` 缓存未命中价（输入 $0.15–0.30 / 百万，输出 $0.60–1.20 / 百万，峰谷价不同）算，**单次约 ¥0.02–0.05**。跑 5 份评测 × 5 轮迭代 + 演示 ≈ ¥20 以内。

## 9 评测方案

### 9.1 数据

```
data/eval/
├─ cases/01-conflict.md        # 每份 800–1500 字，自建、脱敏
├─ cases/02-vague.md
├─ expected/01.json            # 人工标注
└─ baseline.json               # 上一次跑分，用于回归对比
```

```json
// expected/01.json
{
  "caseId": "01",
  "expected": [
    { "category": "conflict", "blockHint": "B004",
      "quote": "提交后立即展示结果", "note": "与 B007 的 30 秒内返回矛盾" }
  ]
}
```

5 份样本覆盖：正常需求、前后冲突、缺验收标准、边界缺失、超长多段需求；每份 4–6 条标注，合计 20–30 条。

### 9.2 匹配与指标

判定为命中：类别一致 **且** 与标注 quote 的字符二元组 Jaccard ≥ 0.5；匹配后一对一消耗，不重复计数。剩余人工复核一遍（5 份规模下花 20 分钟），把误判写进 README。

| 指标 | 公式 | 读法 |
| --- | --- | --- |
| 召回率 | 命中数 / 标注总数 | 漏报有多严重 |
| 误报率 | 未命中条数 / 全部返回条数 | 噪音有多大 |
| 引用准确率 | 定位成功条数 / 通过 Zod 的条数 | 应恒为 100%，否则就是 bug |
| 成功率 | 成功任务 / 全部任务 | 稳定性 |
| P95 延迟 | 成功任务耗时的 95 分位 | 演示会不会卡 |
| 单次成本 | 总 token × 单价 / 成功次数 | 能否长期跑 |

**必须在 README 写明的局限**：5 份样本、单人标注、无第三方复核，指标只能说明「这一版比上一版好还是坏」，不能外推成模型能力结论。这句话本身就是加分项 —— 它证明你知道样本量的含义。

### 9.3 脚本

```bash
pnpm eval            # 打真实 API，产出 reports/eval-<timestamp>.md + .json
pnpm eval:fake       # 走假 provider，只验证脚本与指标计算（CI 用）
```

脚本职责：逐份跑完整 pipeline（切块 → 调模型 → 校验 → 定位 → 去重）→ 与标注对齐 → 算指标 → 生成 Markdown 表 → 与 `baseline.json` 对比给出「↑/↓」。扩样本只加 `cases/` 和 `expected/`，不改代码。

## 10 测试策略

| 层 | 工具 | 测什么 | 数量目标 |
| --- | --- | --- | --- |
| 单元 | Vitest | 切块、归一化映射、引用定位、去重、Zod 契约、状态迁移、报告生成 | ≥ 30（现状 56） |
| 集成 | Vitest + 临时数据库文件 + fake/broken provider | 接口鉴权、越权、幂等、失败分支、worker 领取与回收 | ≥ 12（现状 26） |
| 端到端 | Playwright（Chromium + Firefox，1366×768 桌面） | 登录 → 新建 → 等结果 → 决策 → 导出 | 2 条 × 2 浏览器 |

原文档 §7 的九个场景逐条落位：

| 场景 | 落在哪 | 断言 |
| --- | --- | --- |
| 新用户主路径 | Playwright | 刷新后结果与决策仍在 |
| 越权访问 | 集成 + Playwright | 返回 404，页面不泄露标题 |
| 重复提交 | 集成（并发两次 POST） | 只建一个 job；问题无重复 |
| 无效引用 | 单元 + 集成（broken provider） | 该条不进 `issues`，有 `drop_invalid_quote` 事件 |
| 格式错误 | 集成（provider 返回非 JSON） | 重试一次后 `failed`，`error_code=llm_invalid_json` |
| 任务中断 | 集成（伪造 `locked_at` 过期） | 巡检把任务回收为 `queued`，`attempts+1` |
| 导出准确保留 | 集成 | 导出内容只含 `accepted`，且含 quote 原文 |
| 冷启动 | 手工清单 | 删除 `data/app.db` 后按 README 重跑成功 |
| （新增）thinking 未关闭 | 集成（断言请求体） | 请求体里 `thinking.type === 'disabled'` |

CI（GitHub Actions）：`pnpm lint` → `pnpm typecheck` → `pnpm test`（全用 fake provider）→ `pnpm build`。Playwright 本地跑，不进 CI（省时间、避免浏览器下载）。

## 11 安全与隐私

| 面 | 做法 |
| --- | --- |
| 密钥（env） | 只放 `.env.local`，`.gitignore` 覆盖；仓库只提交 `.env.example`（列变量名与用途，无值） |
| 密钥（用户配置） | AES-256-GCM 加密入 `llm_settings`，主密钥由 `BETTER_AUTH_SECRET` 派生；接口只回掩码，明文不出服务端；轮换 secret 后标记 `user:invalid` 并要求重填（D19） |
| SSRF | 模型 baseUrl 由预设固定，不接受前端传入（D19） |
| 日志 | 不打印 `source_text`、完整模型响应、Cookie；只记长度、hash、`error_code`、耗时 |
| 错误响应 | 客户端只拿 `code` + 人话，堆栈只进服务端日志 |
| 归属 | 仓储层函数签名强制 `userId`；读改删都先查归属；越权一律 404 |
| 限流 | 内存 Map：每用户 10 分钟最多 3 次**新建**审阅（重复提交复用 job 不计数），超限返回 429 + 等待秒数；单实例实现，重启清零（D20） |
| 输入 | 只收文本，≤ 30000 字符；前端 `maxLength` 只是体验，服务端必须再校验 |
| 演示数据 | 全部自建；提交前 `grep` 一遍仓库，确认没有真实业务文档 |
| 依赖 | 只用主流、有人维护的包；版本锁在 `pnpm-lock.yaml`；`pnpm audit` 进 CI（非阻断） |

## 12 排期（8 周）

假设每天 2–3 小时、每周 5 天，约 100–130 小时。**每个里程碑必须有可点、可截图的结果，否则不进入下一周。**

| 周 | 重点 | 产出 | 验收（M 卡点） |
| --- | --- | --- | --- |
| W0（3–5 天） | 基础补齐 | 一个能跑的 TODO 小页（不进项目仓库） | 能解释 props / state / 事件 / 路由 / async 分别解决什么 |
| W1 | 骨架 + 数据 + 登录 | `create-next-app`、Tailwind + 手写原子组件（D16）、Drizzle schema + 迁移、注册登录、列表、新建 | **M1**：登录后能新建 review 并在列表看到，刷新仍在 |
| W2 | 异步任务 | job 表、worker 循环、fake provider、轮询与三态页面 | **M2**：假 provider 下走完 提交→排队→运行→成功/失败→重试 |
| W3 | 真实模型 | DeepSeek provider、prompt v1、Zod 契约、引用定位、去重 | **M3**：固定样本出真实问题卡，点卡片能滚到段落并高亮 |
| W4 | 闭环 | 决策/备注、导出、示例页、错误态与空态 | **M4**：完整演示脚本跑通 3 分钟 |
| W5 | 评测 | 5 份样本 + 标注 + `pnpm eval` + 指标表 | 指标写进 README，带样本量与局限 |
| W6 | 测试与加固 | 单测、集成、Playwright、越权、故障注入 | CI 全绿；九个场景全过 |
| W7 | 打磨与包装 | UI 细节、录屏、README、GitHub 描述与 topics、release v0.1.0 | 新读者 20 秒内知道这是什么、怎么跑 |
| W8 | 缓冲 + 面试 | 延期修复、面试问答稿、部署预案 | 不带临时 debug 代码演示 |

**进度落后时的砍单顺序**（从先砍到后砍）：示例页 → 评测扩样本 → 导出排版 → 录屏。**不砍**：登录、任务状态、引用校验、测试、导出。

## 13 部署预案（30 分钟路径，不纳入验收）

前置约束：SQLite 需要持久盘，worker 需要长驻进程 → **排除所有 serverless 平台**（Vercel 函数跑不了 worker，也没有持久盘）。

| 路径 | 做法 | 适合 |
| --- | --- | --- |
| A. 容器平台 | web 与 worker 两个服务同镜像不同启动命令，挂一个持久卷到 `/app/data`；启动命令先迁移再起服务 | 想省运维 |
| B. 自有 VPS | Docker Compose 起两容器，共享同一卷；Caddy 反代 + 自动 HTTPS | 已有服务器 |

环境变量清单：`DATABASE_PATH`、`DEEPSEEK_API_KEY`、`BETTER_AUTH_SECRET`、`BETTER_AUTH_URL`、`NODE_ENV`。

明确写明不可做的事：多实例横向扩展（SQLite 单写者）、把 `.db` 放网络盘（锁语义不保证）、把 worker 塞进 web 进程（重启即丢任务）。

## 14 风险清单

| 风险 | 触发信号 | 对策 |
| --- | --- | --- |
| 无前端经验导致卡壳 | 一个页面改 2 天还没跑通 | 每页先做静态版 → 接数据 → 加交互；每次只动一个组件 |
| 模型结果噪音大、演示难看 | 单份文档出 20+ 条 | 上限（每块 3 条）+ prompt 收紧 + 只展示 `high/medium` |
| 模型结果为空但其实是失败 | 界面显示「未发现问题」 | 区分「成功且 0 条」与「解析失败」，两者文案不同 |
| SQLite 锁冲突 | `SQLITE_BUSY` | WAL + `busy_timeout=5000` + 写操作全走事务 |
| 时间超支 | 第 2 周末 M2 没过 | 立刻启动砍单顺序，先保 M4 |
| 磁盘不足（C 盘 6.2 GB） | 安装时报空间不足 | 依赖装 E 盘；`PLAYWRIGHT_BROWSERS_PATH` 指到 E 盘 |
| 面试讲不清 | 被问到「这里为什么」答不上 | 每个模块在 decisions 里写 3 行理由；每完成一块录 60 秒口述 |

## 15 面试问答准备

1. **为什么不用 Supabase + RLS？** 本地运行、无 Docker；RLS 的价值在多租户隔离，本项目单机单库，隔离用仓储层强制 `userId` + 双用户越权测试证明；文档 §6.3 写了迁移到 RLS 的具体步骤。
2. **为什么不用 Inngest？** 本地要额外服务；自建任务表同样能讲清排队、幂等、退避、超时回收，而且能被单测直接覆盖。
3. **怎么保证界面只显示可验证的问题？** 模型输出先过 Zod，再逐条做引用定位，定位失败整条丢弃并写审计事件；界面上不存在「没定位到」的卡片。
4. **为什么关掉 thinking？** 结构化抽取不需要长链推理，thinking 默认 high 会显著增加输出 token 与延迟，且此时 `temperature` 失效，不利于稳定输出。
5. **块内高亮怎么做到的？** 归一化时同步建立「归一化下标 → 原文下标」映射，找到 quote 后反查原始区间。
6. **重试为什么放在 worker 而不是 HTTP 层？** HTTP 请求早断了，重试必须由持有任务状态的进程做；退避时间写数据库，进程重启不丢。
7. **两个用户的数据怎么隔离？** 所有查询带 `user_id`，越权返回 404 而非 403（不泄露存在性）；有集成测试覆盖。
8. **5 份样本的指标有什么意义？** 只用于版本间回归对比，不是能力结论；README 写明样本量、标注人、局限。
9. **用户量涨 10 倍先改哪里？** worker 并发与限流 → 数据库换 Postgres（SQLite 单写者）→ 文档存储与导出异步化 → 引入真正的队列。
10. **模型返回 0 条怎么办？** 区分三种状态：成功 0 条 / 解析失败 / 引用全丢；三种文案与操作不同。
11. **为什么切块而不直接整篇喂？** 整篇确实喂得下（1M 上下文），切块是为了稳定编号、定位和展示；冲突类问题仍然靠整篇一次调用发现。
12. **为什么不用 Drizzle v1？** 它还是 beta；简历项目不该把交付押在 beta 依赖上。

## 16 待定与下一步

**待定**（不影响开工，按周决定）：

- 是否录 3 分钟演示视频（建议做，约 2 小时）
- 评测何时从 5 份扩到 10–15 份（建议 W6 之后）
- 部署预案选容器平台还是自有 VPS（下单前先实测可达性）
- P1「问题编辑与复查」是否回收（看 W4 进度）
- shadcn/ui 是否够用（W2 结束评估，不够就退到手写 Tailwind 组件）

**下一步**（确认本方案后）：

1. 建仓库骨架：`create-next-app` + Tailwind + shadcn + lint/typecheck/test 三件套
2. 落 Drizzle schema 与迁移，跑通 `pnpm db:migrate`
3. 接 better-auth，验证注册→登录→退出
4. 再往 M2 的 worker 推进

按里程碑交付，每周一次「可点、可截图」的验收，不追求一次写完。

## 附：与原方案 P0 的对照

| 原 P0 项 | 本方案落点 |
| --- | --- |
| 邮箱登录与访客示例 | §3.2 `/login` `/register` `/demo` + better-auth |
| 审阅列表 | §3.2 `/reviews` |
| 新建审阅 | §3.2 `/reviews/new` + §7.1 校验规则 |
| 异步审阅任务 | §3.4 状态机 + §5.2 时序 + §8.6 重试 |
| 结构化问题卡 | §8.3 契约 + §3.2 详情页 |
| 人工反馈 | §6.1 `issues.decision` + `/api/issues/:id` |
| Markdown 报告 | §7 导出接口 + §3.2 |
| 基础审计信息 | §6.2 事件表 + `review_jobs` 字段 |

