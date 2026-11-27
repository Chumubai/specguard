import { DemoResult } from "@/components/demo-result";
import { buildDemoDetail } from "@/lib/demo";

export const dynamic = "force-dynamic";

export default async function DemoPage() {
  const detail = await buildDemoDetail();
  return <DemoResult detail={detail} />;
}
