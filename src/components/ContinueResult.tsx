"use client";

import Link from "next/link";
import { useState } from "react";
import { reusableFiles } from "@/lib/jobRules";
import { nextToolsForFile } from "@/lib/pricing";

export default function ContinueResult({ job, tool }: {
  job: Parameters<typeof reusableFiles>[0] & { id: string }; tool: string;
}) {
  const files = reusableFiles(job);
  const [choice, setChoice] = useState("0");
  const selected = choice === "all" ? files : files.slice(Number(choice), Number(choice) + 1);
  if (!selected.length) return null;
  const tools = nextToolsForFile(selected[0].name, tool).filter(t =>
    selected.length <= t.maxFiles && selected.every(f => f.size <= t.maxSizeMB * 1048576 &&
      nextToolsForFile(f.name, tool).some(x => x.id === t.id)) &&
    selected.reduce((sum, f) => sum + f.size, 0) <= (t.maxTotalMB ?? t.maxSizeMB) * 1048576);
  if (!tools.length && files.length === 1) return null;
  return (
    <details className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
      <summary className="cursor-pointer font-medium text-sky-800">继续处理结果 · 无需重新上传</summary>
      {files.length > 1 && (
        <select className="mt-3 h-10 w-full rounded-lg border border-slate-200 bg-white px-2"
          aria-label="接续文件" value={choice} onChange={e => setChoice(e.target.value)}>
          <option value="all">全部 {files.length} 个文件</option>
          {files.map((f, i) => <option key={f.name} value={i}>{f.name}</option>)}
        </select>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        {tools.map(t => (
          <Link key={t.id} href={`/tools/${t.id}?fromJob=${job.id}&pick=${choice}`}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-700 hover:border-sky-400">
            {t.name} · {t.previewFree ? "免费预览" : t.cost ? `${t.cost} 点` : "免费"}
          </Link>
        ))}
        {!tools.length && <p>没有符合文件类型、数量和大小限制的工具，请单独选择文件。</p>}
      </div>
    </details>
  );
}
