"use client";

import { useCallback, useEffect, useState } from "react";
import { TOOLS } from "@/lib/pricing";

type UserInfo = { id: number; username: string; points: number };

type FeedbackRow = {
  id: number;
  type: "bug" | "suggestion";
  tool?: string;
  content: string;
  contact?: string;
  status: "open" | "processing" | "resolved" | "closed";
  reply?: string;
  compensationPoints: number;
  compensatedAt?: number;
  createdAt: number;
  updatedAt: number;
};

function fmtTime(ts: number): string {
  return new Date(ts).toLocaleString("zh-CN", { hour12: false });
}

const TOOL_NAME_MAP = Object.fromEntries(TOOLS.map((t) => [t.id, t.name]));

const STATUS_BADGES: Record<FeedbackRow["status"], { label: string; cls: string }> = {
  open: { label: "待处理", cls: "bg-amber-50 text-amber-700" },
  processing: { label: "处理中", cls: "bg-sky-50 text-sky-700" },
  resolved: { label: "已解决", cls: "bg-emerald-50 text-emerald-700" },
  closed: { label: "已关闭", cls: "bg-slate-100 text-slate-500" },
};

const CONTENT_MAX = 1000;

export default function FeedbackClient() {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [type, setType] = useState<"bug" | "suggestion">("bug");
  const [tool, setTool] = useState("");
  const [content, setContent] = useState("");
  const [contact, setContact] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [feedbacks, setFeedbacks] = useState<FeedbackRow[]>([]);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/feedback");
      if (r.status === 401) {
        setUser(null);
        setFeedbacks([]);
      } else {
        const d = (await r.json()) as { feedbacks: FeedbackRow[] };
        setFeedbacks(d.feedbacks ?? []);
      }
      const me = await fetch("/api/auth/me");
      const md = (await me.json()) as { user: UserInfo | null };
      setUser(md.user);
    } catch {
      // 忽略网络错误
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    // 支持从工具页失败提示跳转过来时预填（/feedback?type=bug&tool=xxx）
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("type") === "suggestion") setType("suggestion");
    if (sp.get("type") === "bug") setType("bug");
    const t = sp.get("tool");
    if (t && TOOLS.some((tool2) => tool2.id === t)) setTool(t);
    load();
  }, [load]);

  async function submit() {
    if (submitting) return;
    setSubmitting(true);
    setMsg(null);
    try {
      const r = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, tool: type === "bug" ? tool : "", content: content.trim(), contact: contact.trim() }),
      });
      const d = (await r.json()) as { error?: string };
      if (!r.ok) {
        setMsg({ ok: false, text: d.error || "提交失败，请稍后再试" });
        return;
      }
      setMsg({
        ok: true,
        text:
          type === "bug"
            ? "反馈已提交，我们会尽快核实处理；确认是站点问题导致损失时会补偿点数"
            : "建议已提交，感谢你的想法！被采纳后有惊喜补偿",
      });
      setContent("");
      load();
    } catch {
      setMsg({ ok: false, text: "网络异常，请重试" });
    } finally {
      setSubmitting(false);
    }
  }

  if (!loaded) {
    return <div className="h-64 animate-pulse rounded-2xl bg-slate-100" />;
  }

  if (!user) {
    return (
      <div className="rounded-2xl border border-slate-200/80 bg-white px-7 py-14 text-center">
        <p className="text-[15px] font-medium text-slate-700">登录后即可提交反馈与建议</p>
        <p className="mt-1.5 text-[13.5px] text-slate-400">
          登录后我们才能核实你的任务记录，并在确认问题后把补偿点数发到你的账户
        </p>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event("tb:focus-login"))}
          className="mt-6 inline-flex h-10.5 items-center rounded-xl bg-sky-500 px-6 text-[14px] font-semibold text-white transition hover:bg-sky-600"
        >
          去登录 / 注册
        </button>
      </div>
    );
  }

  const canSubmit = content.trim().length >= 5 && content.trim().length <= CONTENT_MAX;

  return (
    <div className="space-y-8">
      {/* 提交表单 */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-7">
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 sm:max-w-md">
          {(["bug", "suggestion"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setType(m);
                setMsg(null);
              }}
              className={`h-9.5 rounded-lg text-[13.5px] font-medium transition ${
                type === m ? "bg-white text-sky-700 shadow-sm" : "text-slate-500 hover:text-slate-700"
              }`}
            >
              {m === "bug" ? "反馈问题 / Bug" : "功能建议"}
            </button>
          ))}
        </div>

        <p className="mt-4 rounded-lg bg-sky-50 px-3.5 py-2.5 text-[12.5px] leading-[1.65] text-sky-700">
          {type === "bug"
            ? "请描述遇到的问题（用了哪个工具、上传了什么文件、发生了什么），如有报错信息请一并附上。确认是站点问题导致任务失败或点数损失时，会按情况补偿点数。"
            : "想要什么新工具？或者对网站的功能、体验有什么改进想法？尽管提，被采纳的建议会获得点数奖励。"}
        </p>

        {type === "bug" && (
          <label className="mt-4 block text-[13px]">
            <span className="mb-1.5 block text-slate-500">出问题的工具</span>
            <select
              value={tool}
              onChange={(e) => setTool(e.target.value)}
              className="h-10.5 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 text-[14px] text-slate-800 outline-none transition focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
            >
              <option value="">其他 / 不确定</option>
              {TOOLS.filter((t) => t.enabled).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="mt-4 block text-[13px]">
          <span className="mb-1.5 flex items-center justify-between text-slate-500">
            <span>{type === "bug" ? "问题描述" : "建议内容"}</span>
            <span className="tabular-nums text-slate-400">
              {content.trim().length}/{CONTENT_MAX}
            </span>
          </span>
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value.slice(0, CONTENT_MAX))}
            rows={5}
            placeholder={
              type === "bug"
                ? "如：视频压缩上传 200MB 的 MP4，一直卡在处理中，最后提示失败……"
                : "如：希望增加「视频转 GIF」工具，或者支持批量图片改尺寸……"
            }
            className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-3 text-[14px] leading-[1.7] text-slate-800 placeholder:text-slate-400 outline-none transition focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
          />
        </label>

        <label className="mt-3 block text-[13px]">
          <span className="mb-1.5 block text-slate-500">联系方式（选填，便于跟进）</span>
          <input
            value={contact}
            maxLength={64}
            onChange={(e) => setContact(e.target.value)}
            placeholder="手机号 / 微信号 / 邮箱"
            className="h-10.5 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 text-[14px] text-slate-800 placeholder:text-slate-400 outline-none transition focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
          />
        </label>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={submit}
            disabled={submitting || !canSubmit}
            className="h-10.5 rounded-xl bg-sky-500 px-6 text-[14px] font-semibold text-white transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {submitting ? "提交中…" : "提交"}
          </button>
          {msg && (
            <p
              role="alert"
              className={`text-[13px] font-medium ${msg.ok ? "text-emerald-600" : "text-red-600"}`}
            >
              {msg.text}
            </p>
          )}
        </div>
      </section>

      {/* 我的反馈 */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-7">
        <h2 className="text-[17px] font-semibold text-slate-900">我的反馈</h2>
        <p className="mt-1 text-[13px] text-slate-400">
          提交后可在下方查看处理进度与站长回复；补偿点数会直接发到账户，可在兑换页查看
        </p>
        {feedbacks.length === 0 ? (
          <p className="py-10 text-center text-[13.5px] text-slate-400">还没有提交过反馈</p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {feedbacks.map((f) => {
              const badge = STATUS_BADGES[f.status];
              return (
                <li key={f.id} className="py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-md px-2.5 py-0.5 text-[12px] font-medium ${
                        f.type === "bug" ? "bg-red-50 text-red-600" : "bg-violet-50 text-violet-600"
                      }`}
                    >
                      {f.type === "bug" ? "问题反馈" : "功能建议"}
                    </span>
                    {f.tool && (
                      <span className="rounded-md bg-slate-100 px-2.5 py-0.5 text-[12px] text-slate-500">
                        {TOOL_NAME_MAP[f.tool] || f.tool}
                      </span>
                    )}
                    <span className={`rounded-md px-2.5 py-0.5 text-[12px] ${badge.cls}`}>{badge.label}</span>
                    {f.compensationPoints > 0 && (
                      <span className="rounded-md bg-emerald-50 px-2.5 py-0.5 text-[12px] font-medium text-emerald-700">
                        已补偿 {f.compensationPoints} 点
                      </span>
                    )}
                    <span className="ml-auto text-[12.5px] tabular-nums text-slate-400">{fmtTime(f.createdAt)}</span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-[13.5px] leading-[1.7] text-slate-700">{f.content}</p>
                  {f.reply && (
                    <div className="mt-2.5 rounded-xl border border-sky-200/80 bg-sky-50/60 px-4 py-3">
                      <p className="text-[12.5px] font-medium text-sky-700">站长回复</p>
                      <p className="mt-1 whitespace-pre-wrap text-[13px] leading-[1.7] text-sky-900">{f.reply}</p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
