import { getToolAccess, type ToolDef } from "@/lib/pricing";

type ToolLike = Pick<ToolDef, "cost" | "previewFree" | "unlockCost">;

export default function PriceBadge({
  tool,
  compact = false,
}: {
  tool: ToolLike;
  compact?: boolean;
}) {
  const access = getToolAccess(tool);

  if (access === "free") {
    return (
      <span className="inline-flex items-center rounded-md bg-emerald-500 px-1.5 py-0.5 text-[11px] font-semibold leading-4 text-white">
        免费
      </span>
    );
  }

  if (access === "preview") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold leading-4 text-amber-800 ring-1 ring-inset ring-amber-200/80">
        预览免费
        {!compact && tool.unlockCost != null ? (
          <span className="font-medium text-amber-600/90">解锁 {tool.unlockCost} 点</span>
        ) : null}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center rounded-md bg-sky-50 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums leading-4 text-sky-700 ring-1 ring-inset ring-sky-200/80">
      {tool.cost} 点
    </span>
  );
}

export function accessAccentClass(tool: ToolLike): string {
  const access = getToolAccess(tool);
  if (access === "free") return "border-l-emerald-500";
  if (access === "preview") return "border-l-amber-400";
  return "border-l-sky-400";
}
