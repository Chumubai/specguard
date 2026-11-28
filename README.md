# SpecGuard

[![CI](https://github.com/Chumubai/specguard/actions/workflows/ci.yml/badge.svg)](https://github.com/Chumubai/specguard/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

把需求文档里**说不清、对不上、验收不了**的地方挑出来，并且每一条都能定位回原文。

本地运行的全栈演示项目：提交一份需求文本 → 异步审阅 → 结构化问题清单（类别 / 严重度 / 原文引用 / 原因 / 修改建议）→ 逐条保留或忽略 → 导出 Markdown 报告。

> 这是简历 / 面试作品集项目，不是生产级多租户产品。模型输出需要人工复核，它不是评审的替代品。

## 界面

示例结果（`/demo`，不用登录）：左边问题卡，右边原文，引用处高亮。

![示例审阅](docs/screenshots/demo.png)

审阅详情（登录后）：状态条、问题决策、备注、导出。

![审阅详情](docs/screenshots/review-detail.png)

## 打开项目

最省事：**双击仓库根目录的 `start.bat`**。它会自动检查 Node/pnpm、缺依赖就装、缺 `.env.local` 就生成、缺数据库就迁移并写入演示数据，等服务就绪后打开浏览器；关掉窗口即停止（会连子进程一起结束，不留端口）。

不想双击，也可以手动执行：

```powershell
cd E:\DsWork\SpecGuard
pnpm install
copy .env.example .env.local
pnpm db:migrate
pnpm db:seed
pnpm dev:all
```

然后浏览器打开 <http://localhost:3000>。

### 1. 环境要求

| 项 | 要求 | 本机实测 |
| --- | --- | --- |
| Node | ≥ 22.13（pnpm 11 的要求） | 24.13 |
| pnpm | ≥ 10 | 11.22 |
| 系统 / 浏览器 | Windows 10/11 + Chrome 或 Edge；Firefox 也验证过 | Windows 11 + Chrome/Firefox |
| 窗口 | ≥ 1366×768 桌面 | Playwright 在 1366×768 跑通 |

不需要 Docker、不需要 Postgres、不需要任何云账号。首次 `pnpm install` 需要联网（数百 MB）。
`better-sqlite3` 用的是包内预编译二进制，**不需要装 Visual Studio C++ 工具链**（`pnpm-workspace.yaml` 已显式关闭它的现场编译）。
只在桌面浏览器验证过：**不做移动端适配，也不承诺手机能用**（D21）。

### 2. 用编辑器打开

仓库根目录就是项目根目录：`E:\DsWork\SpecGuard`。VS Code / Codex / DSH 直接打开这个目录即可。
仓库里有 [AGENTS.md](AGENTS.md)，AI 工具会先读决策记录再动手。

### 3. 配置（只有一处）

`copy .env.example .env.local` 之后按需修改：

| 变量 | 是否必填 | 说明 |
| --- | --- | --- |
| `DEEPSEEK_API_KEY` | 否 | 不填就走假 provider：链路和界面都能演示，但结果不是模型产出的 |
| `BETTER_AUTH_SECRET` | 开发可留空 | 开发环境留空会用内置密钥；部署到生产必须填 ≥ 32 位随机串 |
| `DATABASE_PATH` | 否 | 默认 `./data/app.db` |
| `BETTER_AUTH_URL` | 否 | 默认 `http://localhost:3000`；换端口时要跟着改 |

### 4. 初始化数据库（只做一次）

```bash
pnpm db:migrate   # 建 8 张表：4 张认证表 + 4 张业务表
pnpm db:seed      # 可选：演示账号 + 一份已完成审阅
```

### 5. 启动

双击 `start.bat`，或命令行：

```bash
pnpm dev:all
```

两者等价：`start.bat` 只是多做了环境检查和自动打开浏览器。会同时起两个进程：

- **web**：页面与接口，输出 `Ready in ...`
- **worker**：领取并处理审阅任务，输出 `[worker] started provider=...`

只跑 `pnpm dev` 的话页面能开，但任务会一直停在「排队中」——这是最常见的“打不开”原因。

### 6. 在浏览器里打开

<http://localhost:3000>

| 地址 | 用途 | 需要登录 |
| --- | --- | --- |
| `/` | 首页 | 否 |
| `/demo` | 示例审阅，结果已预生成 | 否 |
| `/login`、`/register` | 登录 / 注册 | 否 |
| `/reviews` | 我的审阅 | 是 |
| `/reviews/new` | 新建审阅 | 是 |

### 7. 登录

- 演示账号（跑过 `pnpm db:seed`）：`demo@specguard.local` / `demo1234`
- 或自己注册：邮箱不验证、不发信，密码 ≥ 8 位
- 登录后可在 `/settings` 配置自己的模型凭据（可选，不配就走环境变量或假 provider）

### 8. 停止

在跑 `pnpm dev:all` 的终端按 `Ctrl+C`，两个进程会一起退出。

### 打不开时先看这几条

| 现象                    | 原因                   | 处理                                                                  |
| --------------------- | -------------------- | ------------------------------------------------------------------- |
| 3000 端口被占用            | 上一次的 dev 没退干净        | `netstat -ano \| findstr :3000` 找到 PID 结束；或换端口并同步 `BETTER_AUTH_URL` |
| 提交后一直「排队中」            | worker 没起            | 用 `pnpm dev:all`，或另开终端 `pnpm worker`                                |
| `cp` 不是内部命令           | Windows 没有 `cp`      | 用 `copy .env.example .env.local`，或在资源管理器里复制                         |
| 想清空数据重来               | 数据就是单个文件             | 停服务 → 删 `data/app.db*` → 重新 `pnpm db:migrate && pnpm db:seed`       |
| 结果像模板、不像模型            | 没配 key，走的是假 provider | 配 `DEEPSEEK_API_KEY` 后重启 worker                                     |
| 双击 `start.bat` 窗口一闪就没 | 前置检查没过               | 在终端里执行 `start.bat --check` 看具体报错                                    |

## 功能（P0）

| 功能 | 说明 |
| --- | --- |
| 邮箱注册 / 登录 | better-auth，密码哈希与 session 都由库负责，不自研 |
| 审阅列表 | 标题、状态、字数、更新时间，有明确空状态 |
| 新建审阅 | 纯文本 / Markdown，≤ 30000 字；超限拒绝而不是静默截断 |
| 异步任务 | 任务表 + 独立 worker；queued / running / succeeded / failed，失败可重试 |
| 提交限流 | 每用户 10 分钟最多 3 次新建审阅；重复提交不计数；超限返回 429 与等待时间 |
| 结构化问题 | 5 类问题、3 级严重度、块编号、块内字符区间 |
| 引用定位 | 引用必须能在原文找到；找不到整条丢弃并写审计事件 |
| 人工反馈 | 保留 / 忽略 / 备注，刷新后仍在 |
| 模型设置 | 每个账号一份 LLM 凭据：加密入库、掩码展示、测试连接；不回退 |
| Markdown 导出 | 只含保留项；没有保留项时导出空报告 |
| 审计信息 | 排队、领取、重试、失败、丢弃原因都落 `issue_events` |

**明确不做**：PDF / DOCX 解析、问题编辑复查、多版本对比、实时协作、计费、团队权限。

## 模型设置（可选）

默认从环境变量读 `DEEPSEEK_API_KEY`；登录后也可以在 `/settings` 给当前账号配置凭据（供应商 + 模型 + Key），配了之后优先用它。

- 供应商：DeepSeek / 硅基流动 / OpenAI，**请求地址固定为预设值**，不接受自定义 baseUrl（从根上消除 SSRF）
- Key 用 AES-256-GCM 加密后存本机 `data/app.db`，接口只返回 `sk-****abcd` 这类掩码，明文不出服务端
- 主密钥由 `BETTER_AUTH_SECRET` 派生：换掉它会让已存 Key 无法解密，设置页会标记 `user:invalid` 并要求重填
- 顺序：**用户配置 → 环境变量 → 假 provider**；用户配置存在但不可用时直接报错，不会静默回退
- 「测试连接」用当前表单值发一次最小请求，不消耗一次完整审阅
- 每次修改只记审计元信息（供应商、模型、有没有换 key），不记 Key 本体

![模型设置](docs/screenshots/settings.png)

## 技术栈

| 层 | 选择 | 版本 |
| --- | --- | --- |
| 框架 | Next.js App Router（全栈同仓） | 16.4.6 |
| 语言 | TypeScript | 5.9 |
| 样式 | Tailwind CSS 4 + 手写原子组件 | 4.3.5 |
| 数据库 | SQLite（better-sqlite3）+ Drizzle ORM | better-sqlite3 13.2 / drizzle 0.45.4 |
| 认证 | better-auth（邮箱 + 密码，Kysely 适配器） | 1.7.28 |
| 异步 | 任务表 + 独立 worker 进程（`tsx`） | — |
| 模型 | DeepSeek `deepseek-flash`（JSON 模式，关闭 thinking） | — |
| 校验 | Zod 4 | 4.6.7 |
| 测试 | Vitest + Playwright | 5.1.1 / 1.65.1 |

选型理由与被否方案：[docs/design-specguard.md](docs/design-specguard.md) §4；每一条决策的原因：[docs/decisions-specguard.md](docs/decisions-specguard.md)。

> 和一份常见的「Vercel + Supabase + Inngest」方案相比，这里故意换成了零依赖本地栈：本机没有 Docker，而这三个海外托管服务在本地演示场景里只会增加失败面。代价是放弃了数据库层 RLS，隔离改由仓储层强制 `user_id` + 越权测试证明（见 §数据隔离）。

## 架构

```
页面（Server Component 读 / Client Component 交互）
    ↓
Route Handlers（鉴权 → 参数校验 → 统一错误响应）
    ↓
service 层（业务规则）→ 仓储层（唯一写 SQL 的地方）→ SQLite（WAL）
    ↑
worker 进程（同一个 service/领域层，只多「取任务 / 调模型 / 写结果」）
```

一次审阅的路径：

1. `POST /api/reviews` 校验并落库，状态 `draft`
2. `POST /api/reviews/:id/jobs` 建任务，状态 `queued`（唯一索引保证同一 review 只有一个活动任务）
3. worker 原子领取 → `running` → 切块 → 调模型 → JSON/Zod 校验 → 引用定位 → 去重 → 落库
4. 页面每 2 秒轮询到终态即停
5. 用户逐条决策；导出时只取 `accepted`

任务失败分类：超时 / 限流 / 5xx / 401 / 402 / 非 JSON / 空白内容，前四类按退避重试（最多 3 次），非 JSON 重试 1 次，401 与 402 不重试。

## 目录

```
data/eval/            评测样本与人工标注（进仓库）
drizzle/              迁移文件
e2e/                  Playwright
prompts/v1-review.md  提示词（随代码版本化）
scripts/              migrate / seed / eval
src/app/              页面 + API 路由
src/lib/domain/       纯函数：切块、归一化、引用定位、去重、校验规则
src/lib/repos/        SQL 只在这里
src/lib/services/     业务编排
src/lib/llm/          provider 接口 + DeepSeek + fake（测试/离线）
src/lib/worker/       一次任务处理（worker 与集成测试共用）
src/worker/main.ts    worker 进程入口
tests/                单元 + 集成
```

## 脚本

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` | 只起 web |
| `pnpm dev:all` | web + worker（推荐） |
| `pnpm start:local` | 一键启动：自检 + 迁移 + 起 dev:all + 开浏览器（等同双击 `start.bat`） |
| `pnpm worker` | 只起 worker；`pnpm worker --once` 处理一轮 |
| `pnpm db:migrate` | 建表（认证表 + 业务表） |
| `pnpm db:seed` | 演示账号 + 一份已完成审阅 |
| `pnpm test` | 单元 + 集成（全用假 provider，不联网、不花钱） |
| `pnpm e2e` | Playwright 主路径 + 越权（需先跑 worker） |
| `pnpm shots` | 重新生成 README 截图（需 dev + worker + 种子数据） |
| `pnpm eval` | 评测（真实模型，需要 key） |
| `pnpm eval:fake` | 评测脚本自检（不联网） |
| `pnpm typecheck` / `pnpm lint` / `pnpm build` | 提交前必过 |

## 验证记录

| 项 | 结果 | 环境 |
| --- | --- | --- |
| 首次价值（端到端） | 启动 9.6s + 自动化操作路径 2.4–7.2s = **17.4s 看到第一条结果** | Windows 11 / Node 24.13 / Chromium 1366×768 |
| 冷启动（干净副本） | 安装 24.9s → 迁移 7.7s → 种子 5.2s → 测试 4.1s → build 23.4s | 同上，源码 `512c2f7` |

明细、命令与局限见 [docs/cold-start.md](docs/cold-start.md)。脚本比人工快，按 17.4s + 30s 输入估算仍远低于 3 分钟目标。

## 测试

```bash
pnpm test      # 18 个文件 / 81 个用例
```

CI（GitHub Actions）在每次 push / PR 跑 `typecheck → lint → test → build`，配置见 [.github/workflows/ci.yml](.github/workflows/ci.yml)；Playwright 不进 CI，避免每次下载浏览器。本地 `pnpm e2e` 会跑 Chromium + Firefox，视口固定 1366×768。

覆盖的关键点：

- 切块：空行分段、短段合并、超长段再切、CRLF
- 归一化映射：空白折叠、全角、零宽字符、emoji 代理对不截断
- 引用定位：找不到就返回 null，不做近似匹配
- 校验：块不存在、引用不存在、重复、超量时优先保留高危
- 集成：完整链路、重复提交、重跑幂等、非 JSON 重试后失败、无效引用丢弃且任务成功、超长输入拒绝
- 隔离：B 读不到 A 的审阅（404）、B 改不了 A 的问题

## 评测

```bash
pnpm eval                  # 真实模型；没配 key 会直接报错，不会静默跑假 provider
pnpm eval --save-baseline  # 把本次结果存成基线，之后每次评测自动对比
pnpm eval:fake             # 无 key 也能验证脚本，分数不代表模型能力
```

5 份自建需求文档、21 条人工标注，产出召回率 / 误报率 / 引用准确率 / 成功率 / P95 延迟 / 估算成本，报告写到 `reports/`。基线文件在 `data/eval/baseline.json`（不进仓库，因为它是某台机器某次运行的本机快照）；报告里会自动生成「与 baseline 对比」一节，逐项标 ↑ 变好 / ↓ 变差。

**当前状态：只跑过假 provider 的自检。** 假 provider 是关键词规则，召回率约 14%，不代表模型效果，所以这里不贴它的分数当结论。填入 key 后运行 `pnpm eval` 再更新本节。

局限（写进报告也写在这里）：

- 5 份样本、单人标注、无第三方复核，指标只能做版本间回归对比
- 引用准确率应恒为 100%，低了就是 bug 而不是模型问题
- 匹配规则是「类别相同 + 引用字符二元组 Jaccard ≥ 0.5」

## 数据隔离

SQLite 没有 Row Level Security。这里的做法：

1. 仓储层每个函数都显式接收 `userId`，SQL 必带 `user_id = ?`
2. 越权一律返回 404 而不是 403，不泄露「这个 id 存在但不是你的」
3. 有双用户越权测试（集成 + E2E 各一条）
4. 迁移到 Postgres 的路径写在设计文档 §6.3：加 `SET LOCAL app.user_id` + RLS 策略，应用层校验保留作双保险

## 已知限制

- 仅桌面：Windows 10/11，窗口 ≥ 1366×768；不做移动端，手机或窄窗口可能横向溢出
- 只收纯文本；PDF/Word 在路线图
- 用户 Key 的加密只防「数据库文件单独泄露」：整机（`data/app.db` + `.env.local`）被拿走仍可解密
- 换 `BETTER_AUTH_SECRET` 后，已保存的模型 Key 需要在设置页重填
- 单机单进程写：SQLite 单写者，不支持多实例横向扩展
- 2026-11 的模型行为：DeepSeek JSON 模式在解析失败时会返回「空白内容但 finish_reason=stop」，代码把它当失败重试，不当成「没有问题」
- `thinking` 必须显式关闭，否则延迟和输出 token 都会涨

## 许可

MIT，见 [LICENSE](LICENSE)。
