# 冷启动验证记录

> 目的：证明「全新克隆 → 按 README 操作 → 能跑起来」不是口头承诺。
> 这份记录只在目标环境（Windows 桌面）内有效；移动端不在范围内（D21）。

## 环境

| 项 | 值 |
| --- | --- |
| 日期 | 2026-11-29 |
| 系统 | Windows 11（10.0.26200） |
| Node / pnpm | 24.13.0 / 11.22.0 |
| 源码版本 | `512c2f7`（`git archive HEAD`，不含 node_modules / .env.local / data/app.db） |
| 机器 | 24 GB 内存；E: 盘约 24 GB 可用 |

## 方法

```bash
# 1. 只导出已提交文件，模拟新克隆
git archive HEAD | tar -x -C /e/DsWork/_coldstart

# 2. 走一键启动的环境检查（内部会 pnpm install + 生成 .env.local）
powershell -NoProfile -Command "Set-Location 'E:\DsWork\_coldstart'; & .\start.bat --check"
```

## 结果

| 步骤 | 命令 | 耗时 | 结果 |
| --- | --- | --- | --- |
| 安装依赖 + 生成 .env.local | `start.bat --check` | **24.9s** | 退出码 0；`BETTER_AUTH_SECRET` 43 字符，非源码里的开发默认值 |
| 建表 | `pnpm db:migrate` | **7.7s** | 认证表 + 业务表全部建好 |
| 种子数据 | `pnpm db:seed` | **5.2s** | 演示账号 + 一份已完成审阅 |
| 测试 | `pnpm test` | **4.1s** | 18 个文件 / 81 个用例全过 |
| 构建 | `pnpm build` | **23.4s** | 编译 5.9s，全部路由通过 |
| 起服务 | `pnpm dev` | — | 首页 200、`/demo` 200（含示例标题）、`/login` 200、未登录 `/reviews` 307 跳登录 |

## 本次发现并修掉的问题

**better-sqlite3 在干净环境安装失败。**

- 现象：`pnpm install` 触发 `node-gyp rebuild`，报 `gyp ERR! find VS`（没有 Visual Studio C++ 工具链）。
- 根因：better-sqlite3 13.x 已经把各平台预编译 `.node` 打进 npm 包（`prebuilds/`），运行时由 `node-gyp-build` 加载；但 pnpm 看到 `binding.gyp` 仍会自动跑现场编译。
- 修复：`pnpm-workspace.yaml` 里 `allowBuilds: better-sqlite3: false`（保留 `esbuild: true`），提交 `512c2f7`。修复后干净副本安装从失败变为 **24 秒成功**，且二进制可用。
- 意义：如果没做冷启动，这条会在别人克隆仓库时炸，而本机因为已有 `node_modules` 永远发现不了。

## 局限

- pnpm 全局 store 里已有包缓存，24.9s **不代表**完全冷网络（真正首次下载依赖会更久，取决于网速）。
- 只验证了 Windows + Node 24；macOS/Linux、其他 Node 版本不在项目范围内（D21、README 环境要求）。
- 冷启动验证用的是 `--check` 之后手动跑 migrate/seed；`start.bat` 完整路径（含迁移与开浏览器）在开发机上已实测，但未在干净副本再跑一遍完整启动。
