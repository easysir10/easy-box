import { notFound } from "next/navigation";
import { getTool } from "@/lib/pricing";
import ToolRunner from "@/components/ToolRunner";

export default async function ToolPage({ params }: { params: Promise<{ tool: string }> }) {
  const { tool: id } = await params;
  const tool = getTool(id);
  if (!tool || !tool.enabled) notFound();
  return <ToolRunner tool={tool} />;
}
