// 全流程冒烟测试：后台登录 → 生成卡密 → 注册用户（送点）→ 兑换卡密 → 提交任务 → 在线充值（模拟支付）→ 下载
// 用法：先启动服务（默认 http://127.0.0.1:3111），再 node scripts/smoke.mjs
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.SMOKE_BASE || "http://127.0.0.1:3111";
const results = [];
function check(name, ok, extra = "") {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  " + extra : ""}`);
}

let adminCookie = "";
let userCookie = "";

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

async function submitAndWait(tool, files, params = {}, cookie = userCookie) {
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

async function userPoints(cookie = userCookie) {
  const me = await (await api("/api/auth/me", {}, cookie)).json();
  return me.user?.points ?? null;
}

const tmp = fs.mkdtempSync(path.join(process.cwd(), ".smoke-"));
const username = `smoke_${Date.now().toString(36)}`;

// ---------- 1. 管理员账号登录（内置 admin 账号）----------
{
  const r = await api("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ username: "admin", password: "admin123" }),
  });
  const d = await r.json();
  check("admin login", r.ok && d.user?.role === "admin", `status=${r.status} role=${d.user?.role}`);
  adminCookie = (r.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");

  const rs = await api("/api/admin/stats", {}, adminCookie);
  check("admin api authorized", rs.ok, `status=${rs.status}`);

  const rw = await api("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ username: "admin", password: "wrong" }),
  });
  check("admin wrong password rejected", rw.status === 401, `status=${rw.status}`);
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

// ---------- 3. 注册新用户（赠送点数）----------
let signupBonus = 0;
{
  const r = await api("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ username, password: "smoke-pass-123" }),
  });
  const d = await r.json();
  check("register user", r.ok && d.user?.username === username, `status=${r.status} ${d.error || ""}`);
  signupBonus = d.bonus ?? 0;
  check("signup bonus granted", signupBonus >= 0 && d.user?.points === signupBonus, `bonus=${signupBonus}`);
  userCookie = (r.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");

  // 普通账号不能访问后台接口
  const ra = await api("/api/admin/stats", {}, userCookie);
  check("non-admin rejected from admin api", ra.status === 401 || ra.status === 403, `status=${ra.status}`);
}

// ---------- 4. 重复用户名被拒 ----------
{
  const r = await api("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ username, password: "another-pass" }),
  });
  check("duplicate username rejected", r.status === 409, `status=${r.status}`);
}

// ---------- 5. 密码错误被拒 / 正常登录 ----------
{
  const r = await api("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password: "wrong-pass" }),
  });
  check("wrong password rejected", r.status === 401, `status=${r.status}`);

  const r2 = await api("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password: "smoke-pass-123" }),
  });
  const d2 = await r2.json();
  check(
    "login ok",
    r2.ok && d2.user?.username === username && d2.user?.points === signupBonus,
    `points=${d2.user?.points}`
  );
  userCookie = (r2.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
}

// ---------- 6. 兑换卡密（闲鱼发货场景）----------
{
  const r = await api("/api/auth/card", { method: "POST", body: JSON.stringify({ key }) }, userCookie);
  const d = await r.json();
  check("card redeem credited 50", r.ok && d.credited === 50, `credited=${d.credited} ${d.error || ""}`);
  const points = await userPoints();
  check("points = bonus + 50", points === signupBonus + 50, `points=${points}`);

  // 同一卡密不能重复兑换
  const r2 = await api("/api/auth/card", { method: "POST", body: JSON.stringify({ key }) }, userCookie);
  check("card re-redeem rejected", r2.status === 404, `status=${r2.status}`);
}

// ---------- 7. 错误卡密被拒 ----------
{
  const r = await api("/api/auth/card", { method: "POST", body: JSON.stringify({ key: "EB-XXXX-XXXX-XXXX" }) }, userCookie);
  check("bad key rejected", r.status === 404, `status=${r.status}`);
}

// ---------- 8. PDF 合并 ----------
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
    const r = await api(`/api/files/${job.id}/${encodeURIComponent(job.outputs[0].name)}`, {}, userCookie);
    const buf = Buffer.from(await r.arrayBuffer());
    check("pdf-merge download", r.ok && buf.subarray(0, 4).toString() === "%PDF", `${buf.length}B header=${buf.subarray(0, 4).toString()}`);
  }
}

// ---------- 9. 图片批量压缩 ----------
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
    const r = await api(`/api/files/${job.id}/${encodeURIComponent(job.outputs[0].name)}`, {}, userCookie);
    const buf = Buffer.from(await r.arrayBuffer());
    check("image zip download", r.ok && buf[0] === 0x50 && buf[1] === 0x4b, `${buf.length}B`);
  }
}

// ---------- 10. 音频提取（ffmpeg 链路；本机无法执行 ffmpeg 时记 SKIP）----------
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
      const r = await api(`/api/files/${job.id}/${encodeURIComponent(job.outputs[0].name)}`, {}, userCookie);
      const buf = Buffer.from(await r.arrayBuffer());
      const isMp3 = buf.subarray(0, 3).toString() === "ID3" || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0);
      check("mp3 download", r.ok && isMp3 && buf.length > 1000, `${buf.length}B`);
    }
  }
}

// ---------- 11. 点数扣减校验（bonus + 50 - 1(PDF) - 2(图片) - (音频跑了再扣1)）----------
{
  const points = await userPoints();
  const expected = signupBonus + 50 - 1 - 2 - (audioRan ? 1 : 0);
  check("points deducted correctly", points === expected, `points=${points} expected=${expected}`);
}

// ---------- 12. 在线充值（模拟支付）+ 幂等回调 ----------
{
  const r = await api("/api/pay/orders", { method: "POST", body: JSON.stringify({ packageId: "standard" }) }, userCookie);
  const d = await r.json();
  check("create order", r.ok && !!d.orderNo && !!d.payUrl, `orderNo=${d.orderNo} ${d.error || ""}`);

  const before = await userPoints();
  const r2 = await api("/api/pay/mock/confirm", { method: "POST", body: JSON.stringify({ orderNo: d.orderNo }) });
  const d2 = await r2.json();
  check("mock pay paid", r2.ok && d2.status === "paid", `status=${d2.status} ${d2.error || ""}`);
  const after = await userPoints();
  check("points credited +20", after === before + 20, `before=${before} after=${after}`);

  // 重复回调不重复上点
  await api("/api/pay/mock/confirm", { method: "POST", body: JSON.stringify({ orderNo: d.orderNo }) });
  const afterDup = await userPoints();
  check("duplicate callback idempotent", afterDup === after, `points=${afterDup}`);

  // 订单状态可查
  const r3 = await api(`/api/pay/orders/${d.orderNo}`, {}, userCookie);
  const d3 = await r3.json();
  check("order status paid", r3.ok && d3.status === "paid", `status=${d3.status}`);
}

// ---------- 13. 未登录访问被拒 ----------
{
  const me = await api("/api/auth/me");
  check("anonymous me -> null", ((await me.json()).user ?? null) === null);

  const r = await api("/api/pay/orders");
  check("anonymous orders rejected", r.status === 401, `status=${r.status}`);

  const fd = new FormData();
  fd.set("tool", "pdf-merge");
  fd.set("params", "{}");
  const rj = await api("/api/jobs", { method: "POST", body: fd });
  check("anonymous job rejected", rj.status === 401, `status=${rj.status}`);
}

fs.rmSync(tmp, { recursive: true, force: true });

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
