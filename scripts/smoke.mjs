// 全流程冒烟测试：登录后台 → 生成卡密 → 激活 → 提交任务 → 轮询 → 下载
// 用法：先启动服务（默认 http://127.0.0.1:3111），再 node scripts/smoke.mjs
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.SMOKE_BASE || "http://127.0.0.1:3111";
const results = [];
function check(name, ok, extra = "") {
  results.push({ name, ok, extra });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  " + extra : ""}`);
}

let adminCookie = "";
let cardCookie = "";

async function api(pathname, init = {}, cookie = "") {
  const headers = { ...(init.headers || {}) };
  if (cookie) headers.cookie = cookie;
  if (init.body && !(init.body instanceof FormData) && typeof init.body === "string") {
    headers["content-type"] = "application/json";
  }
  const r = await fetch(BASE + pathname, { ...init, headers });
  return r;
}

async function pollJob(jobId, cookie, timeoutMs = 90_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    await new Promise((r) => setTimeout(r, 1200));
    const r = await api(`/api/jobs/${jobId}`, {}, cookie);
    if (!r.ok) continue;
    const d = await r.json();
    if (d.status === "done" || d.status === "failed") return d;
  }
  throw new Error("poll timeout");
}

async function submitAndWait(tool, files, params = {}, cookie = cardCookie) {
  const fd = new FormData();
  fd.set("tool", tool);
  fd.set("params", JSON.stringify(params));
  for (const f of files) fd.append("files", f);
  const r = await api("/api/jobs", { method: "POST", body: fd }, cookie);
  const d = await r.json();
  if (!r.ok) throw new Error(`submit ${tool} failed: ${JSON.stringify(d)}`);
  const job = await pollJob(d.jobId, cookie);
  return { pointsLeft: d.pointsLeft, job };
}

const tmp = fs.mkdtempSync(path.join(process.cwd(), ".smoke-"));

// ---------- 1. 后台登录 ----------
{
  const r = await api("/api/admin/login", { method: "POST", body: JSON.stringify({ password: "admin123" }) });
  check("admin login", r.ok, `status=${r.status}`);
  adminCookie = (r.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
}

// ---------- 2. 生成卡密 ----------
let key = "";
{
  const r = await api(
    "/api/admin/keys",
    { method: "POST", body: JSON.stringify({ count: 1, points: 50, note: "smoke-test" }) },
    adminCookie
  );
  const d = await r.json();
  key = d.keys?.[0] ?? "";
  check("admin generate keys", r.ok && /^EB-/.test(key), key);
}

// ---------- 3. 激活卡密 ----------
{
  const r = await api("/api/auth/card", { method: "POST", body: JSON.stringify({ key }) });
  check("card activate", r.ok, `status=${r.status}`);
  cardCookie = (r.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
  const me = await (await api("/api/auth/me", {}, cardCookie)).json();
  check("card points = 50", me.card?.points === 50, `points=${me.card?.points}`);
}

// ---------- 4. 错误卡密被拒 ----------
{
  const r = await api("/api/auth/card", { method: "POST", body: JSON.stringify({ key: "EB-XXXX-XXXX-XXXX" }) });
  check("bad key rejected", r.status === 404, `status=${r.status}`);
}

// ---------- 5. PDF 合并 ----------
{
  const { PDFDocument } = await import("pdf-lib");
  const parts = [];
  for (const [w, h] of [[595, 842], [400, 400]]) {
    const doc = await PDFDocument.create();
    doc.addPage([w, h]);
    parts.push(new Blob([await doc.save()], { type: "application/pdf" }));
  }
  const { job } = await submitAndWait("pdf-merge", [
    new File([parts[0]], "a.pdf"),
    new File([parts[1]], "b.pdf"),
  ]);
  check("pdf-merge done", job.status === "done", job.error || "");
  if (job.status === "done") {
    const r = await api(`/api/files/${job.id}/${encodeURIComponent(job.outputs[0].name)}`, {}, cardCookie);
    const buf = Buffer.from(await r.arrayBuffer());
    check("pdf-merge download", r.ok && buf.subarray(0, 4).toString() === "%PDF", `${buf.length}B header=${buf.subarray(0, 4).toString()}`);
  }
}

// ---------- 6. 图片批量压缩 ----------
{
  const sharpMod = await import("sharp");
  const sharp = sharpMod.default ?? sharpMod;
  const png = await sharp({ create: { width: 400, height: 300, channels: 3, background: "red" } }).png().toBuffer();
  const { job } = await submitAndWait(
    "image-compress",
    [new File([png], "p1.png"), new File([png], "p2.png")],
    { quality: "70", maxWidth: "", format: "jpg" }
  );
  check("image-compress done", job.status === "done", job.error || "");
  if (job.status === "done") {
    const r = await api(`/api/files/${job.id}/${encodeURIComponent(job.outputs[0].name)}`, {}, cardCookie);
    const buf = Buffer.from(await r.arrayBuffer());
    check("image zip download", r.ok && buf[0] === 0x50 && buf[1] === 0x4b, `${buf.length}B`);
  }
}

// ---------- 7. 音频提取（ffmpeg 链路；本机无法执行 ffmpeg 时记 SKIP）----------
let audioRan = false;
{
  const ffmpegMod = await import("ffmpeg-static");
  const ffmpeg = (ffmpegMod.default ?? ffmpegMod) || "ffmpeg";
  const mp4 = path.join(tmp, "t.mp4");
  const gen = spawnSync(ffmpeg, [
    "-hide_banner", "-loglevel", "error", "-y",
    "-f", "lavfi", "-i", "color=c=black:s=128x128:d=1:r=10",
    "-f", "lavfi", "-i", "sine=frequency=440:duration=1",
    "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", "-shortest", mp4,
  ]);
  if (gen.status !== 0 || !fs.existsSync(mp4)) {
    console.log(`SKIP  audio-extract（本机无法执行 ffmpeg：${gen.stderr?.toString().slice(0, 120) || "生成失败"}）`);
  } else {
    audioRan = true;
    const { job } = await submitAndWait("audio-extract", [new File([fs.readFileSync(mp4)], "t.mp4")], { format: "mp3" });
    check("audio-extract done", job.status === "done", job.error || "");
    if (job.status === "done") {
      const r = await api(`/api/files/${job.id}/${encodeURIComponent(job.outputs[0].name)}`, {}, cardCookie);
      const buf = Buffer.from(await r.arrayBuffer());
      const isMp3 = buf.subarray(0, 3).toString() === "ID3" || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0);
      check("mp3 download", r.ok && isMp3 && buf.length > 1000, `${buf.length}B`);
    }
  }
}

// ---------- 8. 点数扣减校验（50 - 1(PDF) - 2(图片) - (音频跑了再扣1)）----------
{
  const me = await (await api("/api/auth/me", {}, cardCookie)).json();
  const expected = 50 - 1 - 2 - (audioRan ? 1 : 0);
  check("points deducted correctly", me.card?.points === expected, `points=${me.card?.points} expected=${expected}`);
}

// ---------- 9. 未登录访问被拒 ----------
{
  const r = await api("/api/auth/me");
  check("anonymous me -> null", ((await r.json()).card ?? null) === null);
}

fs.rmSync(tmp, { recursive: true, force: true });

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
