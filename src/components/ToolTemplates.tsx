"use client";

import { useEffect, useState } from "react";
import type { ToolDef } from "@/lib/pricing";

type Settings = Record<string, string>;
type Template = { name: string; values: Settings };

export function rememberSuccess(tool: ToolDef, values: Settings) {
  const safe = Object.fromEntries(tool.params.filter(p => p.type !== "text").map(p => [p.key, values[p.key]]));
  try { localStorage.setItem(`tb:tpl:${tool.id}`, JSON.stringify(safe)); } catch { /* 无存储权限仍可处理 */ }
}

export default function ToolTemplates({ tool, values, apply }: {
  tool: ToolDef; values: Settings; apply: (values: Settings) => void;
}) {
  const key = `tb:templates:${tool.id}`;
  const lastKey = `tb:tpl:${tool.id}`;
  const [list, setList] = useState<Template[]>([]);
  const [name, setName] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    try {
      const data = JSON.parse(localStorage.getItem(key) || "[]");
      if (Array.isArray(data)) setList(data.filter(t => typeof t?.name === "string" && t.values));
    } catch { setNotice("无法读取本机模板"); }
  }, [key]);
  function update(next: Template[]) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setList(next);
      setName("");
      setNotice("本机模板已更新");
    } catch { setNotice("无法写入本机存储"); }
  }
  return (
    <details className="mb-4 rounded-xl bg-slate-50 px-4 py-3 text-sm">
      <summary className="cursor-pointer font-medium text-sky-800">本机模板与上次配置</summary>
      <p className="my-3 text-xs leading-5 text-slate-600">自动记忆成功任务的非文本参数。手动保存会包含水印等文字，共用设备请及时清除。</p>
      <div className="flex gap-2">
        <input aria-label="模板名称" placeholder="模板名称" maxLength={32} value={name}
          onChange={e => setName(e.target.value)} className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3" />
        <button disabled={!name.trim()} className="rounded-lg bg-sky-700 px-3 text-white disabled:opacity-50"
          onClick={() => {
            const existing = list.filter(t => t.name !== name.trim());
            if (existing.length !== list.length && !confirm("覆盖同名模板？")) return;
            update([...existing, { name: name.trim(), values }]);
          }}>保存配置</button>
      </div>
      {list.map(t => <div className="flex items-center justify-between gap-3 border-b border-slate-200 py-2" key={t.name}>
        <button className="truncate py-1 text-sky-800" onClick={() => { apply(t.values); setNotice(`已应用：${t.name}`); }}>{t.name}</button>
        <button className="shrink-0 text-red-700" onClick={() => update(list.filter(i => i !== t))}>删除</button>
      </div>)}
      <div className="mt-3 flex flex-wrap gap-4">
        <button className="text-sky-800" onClick={() => {
          try {
            const last = localStorage.getItem(lastKey);
            if (last) apply({ ...values, ...JSON.parse(last) });
            setNotice(last ? "已应用上次配置" : "暂无成功记录");
          } catch { setNotice("无法读取上次配置"); }
        }}>使用上次配置</button>
        <button className="text-slate-600" onClick={() => {
          if (!confirm("清除此工具的本机模板和上次配置？")) return;
          try { localStorage.removeItem(lastKey); update([]); } catch { setNotice("无法清除本机配置"); }
        }}>清除本机记录</button>
      </div>
      <p role="status" className="mt-1 text-xs text-slate-600">{notice}</p>
    </details>
  );
}
