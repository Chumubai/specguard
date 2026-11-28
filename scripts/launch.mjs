#!/usr/bin/env node
/**
 * 一键启动：检查环境 → 起 dev:all → 等端口就绪 → 打开浏览器。
 *
 * 用法：
 *   pnpm start:local           # 命令行
 *   start.bat                  # 双击（Windows）
 *   node scripts/launch.mjs --check    # 只做环境检查，不启动
 *   node scripts/launch.mjs --no-open  # 启动但不自动开浏览器
 *
 * 设计取舍：只做「检查 + 启动 + 开浏览器」，不隐藏日志、不常驻托盘。
 * 关掉这个窗口（或 Ctrl+C）就会把 dev:all 的进程树一起结束，避免端口残留。
 */
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const PORT = Number(process.env.PORT ?? 3000);
const APP_URL = `http://localhost:${PORT}`;
const flags = new Set(process.argv.slice(2));
const noOpen = flags.has("--no-open");
const checkOnly = flags.has("--check");

const TOTAL_STEPS = 6;
let currentStep = 0;

const step = (msg) => {
  currentStep += 1;
  console.log(`[${currentStep}/${TOTAL_STEPS}] ${msg}`);
};
const ok = (msg) => console.log(`      ok  ${msg}`);
const warn = (msg) => console.log(`      !!  ${msg}`);

function run(command, label) {
  console.log(`      $ ${command}`);
  const result = spawnSync(command, {
    stdio: "inherit",
    shell: true,
    cwd: ROOT,
    env: process.env,
  });
  if (result.status !== 0) {
    throw new Error(`${label ?? command} 失败（退出码 ${result.status}）`);
  }
}

function capture(command) {
  return spawnSync(command, {
    shell: true,
    cwd: ROOT,
    encoding: "utf8",
    env: process.env,
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function isServerUp() {
  try {
    await fetch(APP_URL, { signal: AbortSignal.timeout(1_200) });
    return true;
  } catch {
    return false;
  }
}

function openBrowser(url) {
  try {
    const args =
      process.platform === "win32"
        ? ["/c", "start", "", url]
        : process.platform === "darwin"
          ? [url]
          : [url];
    const command = process.platform === "win32" ? "cmd" : process.platform === "darwin" ? "open" : "xdg-open";
    spawn(command, args, { detached: true, stdio: "ignore" }).unref();
  } catch {
    warn(`自动打开浏览器失败，请手动访问 ${url}`);
  }
}

/** 杀掉整棵子进程树：只用 kill(pid) 的话，dev:all 派生的 node 会留在后台占端口 */
function killTree(pid) {
  if (!pid) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
    return;
  }
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      /* 进程已经没了 */
    }
  }
}

async function main() {
  console.log("SpecGuard 一键启动\n");

  step("检查 Node 与 pnpm");
  const major = Number(process.versions.node.split(".")[0]);
  if (!Number.isFinite(major) || major < 20) {
    throw new Error(`Node 版本过低：${process.versions.node}，需要 20 或更高`);
  }
  ok(`Node ${process.versions.node}`);

  const pnpmVersion = capture("pnpm -v");
  if (pnpmVersion.status !== 0) {
    throw new Error("找不到 pnpm。先装 Node，再执行：npm i -g pnpm");
  }
  ok(`pnpm ${String(pnpmVersion.stdout).trim()}`);

  step("检查依赖");
  if (!fs.existsSync(path.join(ROOT, "node_modules"))) {
    warn("首次运行，需要安装依赖（几分钟，取决于网速）");
    run("pnpm install", "pnpm install");
  } else {
    ok("node_modules 已存在");
  }

  step("检查环境变量");
  const envFile = path.join(ROOT, ".env.local");
  if (!fs.existsSync(envFile)) {
    const template = fs.readFileSync(path.join(ROOT, ".env.example"), "utf8");
    // 顺手写入随机 BETTER_AUTH_SECRET：它同时是 LLM Key 加密主密钥的派生源，
    // 留空会退回源码里的开发默认值，等于没加密。
    const secret = crypto.randomBytes(32).toString("base64");
    const content = template.includes("BETTER_AUTH_SECRET=")
      ? template.replace(/^BETTER_AUTH_SECRET=.*$/m, `BETTER_AUTH_SECRET=${secret}`)
      : `${template}\nBETTER_AUTH_SECRET=${secret}\n`;
    fs.writeFileSync(envFile, content, "utf8");
    warn("已从 .env.example 生成 .env.local，并写入随机 BETTER_AUTH_SECRET");
  } else {
    ok(".env.local 已存在");
  }

  step("检查服务是否已在运行");
  if (await isServerUp()) {
    ok("服务已经在运行，直接打开浏览器");
    if (!noOpen) openBrowser(APP_URL);
    return;
  }
  ok(`端口 ${PORT} 空闲`);

  if (checkOnly) {
    console.log("\n环境检查通过（--check 不启动服务）");
    return;
  }

  step("初始化数据库");
  const dbPath = path.join(ROOT, "data", "app.db");
  const dbExisted = fs.existsSync(dbPath);
  // 迁移是幂等的，每次跑一遍可以保证换了代码后表结构也是新的
  run("pnpm db:migrate", "pnpm db:migrate");
  if (!dbExisted) {
    try {
      run("pnpm db:seed", "pnpm db:seed");
    } catch {
      warn("种子数据失败（不影响启动），可以稍后手动 pnpm db:seed");
    }
  } else {
    ok("数据库已存在，跳过种子数据");
  }

  step("启动 web + worker");
  const child = spawn("pnpm dev:all", {
    stdio: "inherit",
    shell: true,
    cwd: ROOT,
    env: process.env,
    detached: process.platform !== "win32",
  });

  let childExited = false;
  let childCode = 0;
  child.on("exit", (code) => {
    childExited = true;
    childCode = code ?? 0;
  });

  const deadline = Date.now() + 120_000;
  let ready = false;
  while (Date.now() < deadline) {
    if (childExited) {
      throw new Error(`dev:all 启动失败（退出码 ${childCode}），请看上面的报错`);
    }
    if (await isServerUp()) {
      ready = true;
      break;
    }
    await sleep(500);
  }

  if (!ready) {
    killTree(child.pid);
    throw new Error(`等待 ${APP_URL} 超时（120 秒）`);
  }

  console.log(`\n服务已就绪：${APP_URL}`);
  console.log("按 Ctrl+C 或直接关闭这个窗口即可停止服务\n");
  if (!noOpen) openBrowser(APP_URL);

  const stop = () => {
    console.log("\n正在停止服务…");
    killTree(child.pid);
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  child.on("exit", (code) => {
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error(`\n[错误] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
