# AGENTS.md

本文件约束所有在本仓库工作的 agent（Codex / DSH / 其他）。违反下面「硬规则」的改动一律视为错误。

## 一、开工前必须做（硬规则）

1. **先读 [docs/decisions-specguard.md](docs/decisions-specguard.md) 全文**，再读 [docs/design-specguard.md](docs/design-specguard.md) 里与本次任务相关的章节。不读完不动手。
2. **与决策记录冲突的做法，先停下来说明冲突并等确认**，不要「我先做了再说」。
3. **产生新取舍就追加一条决策**（D14、D15…），格式固定：`结论 / 理由 / 替代方案`。不删旧条目；推翻旧决定时追加新条目并标 `[推翻 Dn]`，保留演进痕迹。
4. 决策记录写的是**为什么**，不是**做了什么**。「因为 X，所以选 Y，代价是 Z，替代方案 W 被否」才是合格的一条。
5. 任务结束后若改了设计（字段、接口、状态机、提示词策略），**同一个提交里同步更新设计文档**，不允许代码与文档各说各话。

## 二、项目是什么

SpecGuard：把产品需求文档提交后，用 LLM 找出「模糊 / 前后冲突 / 缺验收标准 / 难以测试 / 边界缺失」的问题，每条问题带原文引用和修改建议，用户逐条确认后导出 Markdown 报告。

- 定位：**简历 / 面试作品集**，不是真实多租户产品（D2）
- 形态：**本地运行** `pnpm dev`，不公开上线（D3）
- 界面与文档：**中文**（D9）

## 三、当前状态

P0 已实现并在本机跑通：`typecheck` / `lint` / `build` 全过、`pnpm test` 81 个用例全绿、`pnpm e2e` 2 条 × Chromium/Firefox 全过、HTTP 冒烟（注册→创建→worker→结果→导出）通过、截图见 `docs/screenshots/`。

模型设置（D19）与每用户限流（D20）也已落地：`/settings` 页、AES-256-GCM 加密入库、掩码返回、测试连接、按用户解析凭据；新建任务侧滑动窗口限流。

首次价值与冷启动已实测（2026-11-29）：端到端 17.4s 看到结果；干净副本安装 24.9s、迁移 7.7s、81 个测试与 build 全过，记录见 `docs/cold-start.md`。

| 路径 | 内容 |
| --- | --- |
| `docs/decisions-specguard.md` | 决策记录，**开工必读**（D1–D21） |
| `docs/design-specguard.md` | 设计方案：功能、技术栈、架构、数据模型、接口、AI 层、评测、排期 |
| `docs/source-plan.txt` | 原始执行方案（从 docx 提取，只作背景） |
| `src/lib/domain/` | 纯函数：切块、归一化映射、引用定位、去重 |
| `src/lib/repos/` | 唯一允许写 SQL 的地方 |
| `src/lib/services/` | 业务编排（createReview / startReview / updateIssue / 报告） |
| `src/lib/llm/` | provider 接口 + DeepSeek + fake |
| `src/lib/worker/runner.ts` | 一次任务处理，worker 与集成测试共用 |
| `prompts/v1-review.md` | 提示词，改了就升版本号 |
| `data/eval/` | 5 份样本 + 21 条标注 |

**下一步（P1，未开始）**：PDF/DOCX 解析、问题编辑复查、版本对比、真实模型评测数字、录屏。

## 四、已被锁定的技术约束（不要改）

| 不许引入 | 原因（决策号） |
| --- | --- |
| Docker / WSL2 / Supabase 本地栈 | 本机没有，且 C 盘空间不够（D4） |
| Postgres、云数据库、RLS | 已选 SQLite + 应用层隔离（D5） |
| Inngest、BullMQ、任何外部队列服务 | 已选自建任务表 + worker 进程（D6） |
| Vercel/Supabase 云部署 | 不公开上线，只留文档预案（D3） |
| Prisma、Drizzle v1（beta） | 已锁 Drizzle 0.45.x（D4；理由见设计文档 §15 Q12） |
| 自研密码哈希 / 自研 session | 已锁 better-auth（D8） |
| 明文存储用户 LLM Key | 必须 AES-256-GCM 加密入库、接口只回掩码（D19） |
| 接受前端传入模型 baseUrl | 只允许预设地址，避免 SSRF（D19） |
| 在浏览器侧调用模型 API | 密钥会泄露；只在 worker / 服务端调用 |
| P1 功能（PDF/DOCX 解析、问题编辑复查、版本对比） | 本期不做（D11），先做完整 P0 |
| 为了「更好看」而换 UI 框架 | 已锁 Tailwind 4 + 手写原子组件（D16，不引 shadcn/Radix） |
| 移动端适配 / 响应式断点 | 仅 Windows 桌面 1366×768 起，不做手机端（D21） |

**允许的替换**：只有当你能量化说明「现有选择在某个具体指标上不达标」时，先提出来，再写进决策记录，再改代码。

## 五、环境事实

| 项 | 值 |
| --- | --- |
| Node / pnpm / git | v24.13.0 / 11.22.0 / 2.52.0 |
| Docker / WSL | 都没有 |
| 磁盘 | C: 剩 6.2 GB，E: 剩 24.7 GB —— 依赖与数据库一律放 E 盘工作区 |
| better-sqlite3 | 13.2.0 实测 2.5 秒装完、预编译可用，不需要 C++ 工具链 |
| Playwright 浏览器 | 必须设 `PLAYWRIGHT_BROWSERS_PATH` 到 E 盘，别装进 C 盘 |
| 模型 | DeepSeek `deepseek-flash`，`thinking` 必须显式关闭 |

## 六、命令

以下命令均已验证可用，改动脚本时**必须同步更新这里与 README**：

```bash
pnpm dev            # 只起 web
pnpm dev:all        # web + worker（演示用这个）
pnpm start:local    # 一键启动：自检 + 迁移 + 起 dev:all + 开浏览器（等同双击 start.bat）
pnpm worker         # 只起 worker；--once 处理一轮
pnpm db:migrate     # better-auth 认证表 + drizzle 业务表
pnpm db:seed        # 演示账号 demo@specguard.local / demo1234 + 一份已完成审阅
pnpm test           # 单元 + 集成（全用 fake provider，不联网不花钱）
pnpm e2e            # Playwright，需先起 worker；Chromium + Firefox @1366×768
pnpm eval           # 真实模型评测（需要 DEEPSEEK_API_KEY）
pnpm eval:fake      # 评测脚本自检
pnpm shots          # 重新生成 README 截图（需 dev + worker 在跑）
pnpm audit          # 依赖漏洞检查（CI 里非阻断运行）
pnpm typecheck && pnpm lint && pnpm build
```

**环境注意**：本机 DSH 的 workspace-write 沙箱无法给 `E:\DsWork\SpecGuard` 授权 ACL（Win32 5），
所有 shell 调用需要 `danger-full-access`。这是本机环境问题，不是项目问题。

## 七、代码约定（M1 起生效）

- **领域逻辑必须是纯函数**，放 `src/lib/domain/`：切块、归一化、引用定位、去重、状态迁移。不碰数据库、不碰网络，这样才测得动。
- **SQL 只允许出现在 `src/lib/repos/`**：函数签名是 `(db, userId, ...)`，查询必须带 `user_id = ?`（db 显式传入是为了让集成测试能换临时库）。
- 数据库连接统一在 `src/lib/db/client.ts` 里开 `journal_mode=WAL`、`busy_timeout=5000`、`foreign_keys=ON`，别处不许再建连接。
- 校验在接口层做一遍，前端提示只是体验；服务端不信任何前端限制。
- 模型返回一律当不可信输入：`JSON.parse` → Zod → 引用定位 → 去重，四步缺一不可。
- 中文注释、中文文案、英文变量名与提交信息。
- 用户 LLM Key 只允许在 `src/lib/crypto/secrets.ts`（加解密）与 `src/lib/services/llm-settings.ts`（业务）里接触明文；其它文件拿到的一律是掩码或 `LlmProvider`，日志、导出、审计里不得出现 Key。
- 不提交 `.env.local`、`data/app.db`、任何真实业务文档。

## 八、交付纪律

### 提交规则（硬规则）

**每完成一次「完成度高的大更新」，必须立刻在 git 里存一版。** 满足任意一条就算：

- 一个里程碑（M1–M4）完成，或一组相关功能端到端跑通
- 数据模型 / 接口 / 任务状态机 / 提示词策略发生变更
- 一次重构或一批 bug 修复完成
- 距上次提交超过一天，且当前状态可运行

提交前必须：`pnpm typecheck`、`pnpm lint`、`pnpm test` 通过；动了构建配置、依赖或路由再跑 `pnpm build`；改了主链路再跑 `pnpm e2e`。

提交时的要求：

- 一次提交只做一件事，不要攒一周再提一个大提交
- `git add` 之前先看 `git status`，别把 `.env.local`、`data/app.db`、`reports/`、浏览器缓存混进来
- 信息格式 `type(scope): 摘要`，正文写清「改了什么 / 为什么 / 怎么验证的」
- 不提交跑不起来的半成品；确实要存的话标 `wip:`，且不合并进 `main`

其他交付要求：

- 每个里程碑（M1–M4）结束必须是**可点、可截图**的结果，不是「大概写完了」。
- 不为了让 CI 变绿而删测试或跳过断言；失败的用例要么修，要么在决策记录里说明为什么删。
- 演示数据只用自建样本。
- 报告进度时说清「哪些已验证、哪些只是写了」，不要把没跑通的当完成。
