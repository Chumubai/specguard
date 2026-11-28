import Link from "next/link";
import { Card } from "@/components/ui";

const FEATURES = [
  {
    title: "引用必须能定位",
    body: "每条问题都带原文片段，服务端会把它映射回段落内的字符区间；定位不到的结果直接丢弃，不进界面。",
  },
  {
    title: "异步任务有状态",
    body: "提交后入队，worker 领取、调用模型、校验、落库。排队、运行、成功、失败四种状态刷新后仍然一致，失败可重试。",
  },
  {
    title: "评测可复现",
    body: "样本与标注放在仓库里，一条命令产出召回、误报、引用准确率与延迟，README 如实记录样本量与局限。",
  },
];

export default function HomePage() {
  return (
    <div className="space-y-12">
      <section className="space-y-5 pt-6">
        <p className="text-xs font-medium uppercase tracking-widest text-stone-400">
          需求评审前的自查
        </p>
        <h1 className="max-w-3xl text-3xl font-semibold leading-snug tracking-tight sm:text-4xl">
          把需求文档里
          <span className="bg-amber-100 px-1">说不清、对不上、验收不了</span>
          的地方，挑出来给你看。
        </h1>
        <p className="max-w-2xl text-sm leading-7 text-stone-600">
          SpecGuard 读一份需求文档，输出结构化问题清单：类别、严重度、原文引用、问题原因、修改建议。
          你逐条保留或忽略，最后导出一份只含保留项的 Markdown 报告。
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/demo"
            className="inline-flex h-10 items-center rounded-md bg-stone-900 px-4 text-sm font-medium text-white hover:bg-stone-800"
          >
            先看示例（不用登录）
          </Link>
          <Link
            href="/reviews/new"
            className="inline-flex h-10 items-center rounded-md border border-stone-300 bg-white px-4 text-sm font-medium text-stone-800 hover:bg-stone-50"
          >
            提交一份需求
          </Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        {FEATURES.map((feature) => (
          <Card key={feature.title} className="space-y-2 p-5">
            <h2 className="text-sm font-medium text-stone-800">{feature.title}</h2>
            <p className="text-xs leading-6 text-stone-600">{feature.body}</p>
          </Card>
        ))}
      </section>

      <section className="space-y-3 border-t border-stone-200 pt-8">
        <h2 className="text-sm font-medium text-stone-800">技术栈</h2>
        <div className="flex flex-wrap gap-2 text-xs text-stone-600">
          {[
            "Next.js 16 App Router",
            "TypeScript 5",
            "SQLite + Drizzle 0.45",
            "better-auth",
            "DeepSeek（可换 OpenAI 兼容供应商）",
            "Zod 4",
            "Vitest + Playwright",
          ].map((item) => (
            <span key={item} className="rounded-full bg-white px-3 py-1 ring-1 ring-stone-200">
              {item}
            </span>
          ))}
        </div>
        <p className="text-xs leading-6 text-stone-500">
          零 Docker、零云服务依赖：克隆后 <code className="rounded bg-stone-100 px-1">pnpm install</code>{" "}
          就能本地跑；换模型凭据在 <code className="rounded bg-stone-100 px-1">/settings</code>。
        </p>
      </section>

      <section className="space-y-3 border-t border-stone-200 pt-8">
        <h2 className="text-sm font-medium text-stone-800">它是怎么工作的</h2>
        <ol className="grid gap-2 text-sm text-stone-600 sm:grid-cols-2">
          <li className="rounded-md bg-white px-3 py-2 ring-1 ring-stone-200">
            1. 文本按空行切成段落，编号 B001、B002…
          </li>
          <li className="rounded-md bg-white px-3 py-2 ring-1 ring-stone-200">
            2. worker 调模型，要求只返回结构化 JSON
          </li>
          <li className="rounded-md bg-white px-3 py-2 ring-1 ring-stone-200">
            3. 服务端校验字段 + 把 quote 定位回原文区间
          </li>
          <li className="rounded-md bg-white px-3 py-2 ring-1 ring-stone-200">
            4. 你确认后导出 Markdown，忽略的不进报告
          </li>
        </ol>
      </section>

      <section className="rounded-lg border border-stone-200 bg-white p-5">
        <h2 className="text-sm font-medium text-stone-800">这个演示版的边界</h2>
        <ul className="mt-2 space-y-1 text-xs leading-6 text-stone-600">
          <li>· 只支持粘贴纯文本 / Markdown，PDF 与 Word 解析在路线图里。</li>
          <li>· 数据只存在本机 SQLite 文件里，不上传第三方存储。</li>
          <li>· 模型结果需要人工复核，它不是评审的替代品。</li>
        </ul>
      </section>
    </div>
  );
}
