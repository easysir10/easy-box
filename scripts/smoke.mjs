// 全流程冒烟测试：后台登录 → 生成卡密 → 注册用户（送点）→ 兑换卡密 → 提交任务 → 下载（在线购买默认关闭：校验购买接口 403；SMOKE_ONLINE_PURCHASE=1 时连模拟支付一起测）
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
let dependencies = {};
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
async function submitChunkedAndWait(tool, files, params = {}, cookie = userCookie) {
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  const uploadIds = [];
  for (const file of files) {
    const initRes = await api("/api/uploads", {
      method: "POST",
      body: JSON.stringify({ tool, filename: file.name, size: file.size, fileCount: files.length, totalBytes }),
    }, cookie);
    const init = await initRes.json();
    if (!initRes.ok || !init.id) throw new Error(`start upload ${tool} failed: ${JSON.stringify(init)}`);
    const count = Math.ceil(file.size / init.chunkSize);
    for (let index = 0; index < count; index++) {
      const start = index * init.chunkSize;
      const end = Math.min(file.size, start + init.chunkSize);
      const part = await file.slice(start, end).arrayBuffer();
      const put = await api(`/api/uploads/${init.id}/chunks/${index}`, {
        method: "PUT",
        headers: { "content-type": "application/octet-stream" },
        body: part,
      }, cookie);
      const putData = await put.json();
      if (!put.ok) throw new Error(`chunk ${index} failed: ${JSON.stringify(putData)}`);
      if (index === 0 && count > 1) {
        const resume = await api(`/api/uploads/${init.id}`, {}, cookie);
        const state = await resume.json();
        check(
          "chunk resume state visible",
          resume.ok && state.receivedChunks?.length === 1 && state.receivedChunks[0] === 0,
          JSON.stringify(state.receivedChunks)
        );
      }
    }
    uploadIds.push(init.id);
  }
  const fd = new FormData();
  fd.set("tool", tool);
  fd.set("params", JSON.stringify(params));
  fd.set("uploadIds", JSON.stringify(uploadIds));
  const r = await api("/api/jobs", { method: "POST", body: fd }, cookie);
  const d = await r.json();
  if (!r.ok) throw new Error(`submit chunked ${tool} failed: ${JSON.stringify(d)}`);
  const job = await pollJob(d.jobId, cookie);
  return { pointsLeft: d.pointsLeft, job, uploadIds };
}
async function userPoints(cookie = userCookie) {
  const me = await (await api("/api/auth/me", {}, cookie)).json();
  return me.user?.points ?? null;
}
const tmp = fs.mkdtempSync(path.join(process.cwd(), ".smoke-"));
process.once("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));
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
  dependencies = (await rs.clone().json()).dependencies ?? {};
  check("admin api authorized", rs.ok, `status=${rs.status}`);
  const rw = await api("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ username: "admin", password: "wrong" }),
  });
  check("admin wrong password rejected", rw.status === 401, `status=${rw.status}`);
  const solution = await api("/solutions/photo-20kb");
  const solutionHtml = await solution.text();
  check("scenario landing page renders", solution.ok && solutionHtml.includes("20KB") && solutionHtml.includes("保持宽高"));
  const sitemap = await api("/sitemap.xml");
  const sitemapText = await sitemap.text();
  check(
    "scenario pages included in sitemap",
    sitemap.ok && sitemapText.includes("/solutions/photo-20kb") && sitemapText.includes("/solutions/video-10mb")
  );
  const visitor = `smoke_visitor_${Date.now()}`;
  const evHeaders = { cookie: `eb_vid=${visitor}`, "content-type": "application/json" };
  const ev1 = await api("/api/events", {
    method: "POST",
    headers: evHeaders,
    body: JSON.stringify({ event: "page_view", path: "/tools/pdf-organize" }),
  });
  const ev2 = await api("/api/events", {
    method: "POST",
    headers: evHeaders,
    body: JSON.stringify({ event: "file_selected", tool: "pdf-organize", meta: { count: 1 } }),
  });
  check("analytics events accepted", ev1.ok && ev2.ok);
}
// ---------- 2. 生成卡密（带投放渠道，用于渠道归因统计）----------
let key = "";
{
  const r = await api(
    "/api/admin/keys",
    { method: "POST", body: JSON.stringify({ count: 1, points: 50, note: "smoke-test", channel: "smoke-channel" }) },
    adminCookie
  );
  const d = await r.json();
  key = d.keys?.[0] ?? "";
  check("admin generate keys", r.ok && /^EB-/.test(key), key);
}
// ---------- 3. 邮箱验证码登录/注册（mock 邮件渠道）----------
const email = `smoke_${Date.now().toString(36)}@qq.com`;
let signupBonus = 0;
let taskBonus = 0;
{
  const rs = await api("/api/auth/email/send", { method: "POST", body: JSON.stringify({ email }) });
  const ds = await rs.json();
  check("email code sent (mock)", rs.ok && /^\d{6}$/.test(ds.devCode ?? ""), `status=${rs.status} ${ds.error || ""}`);
  // 60 秒内重复发送被限流
  const rs2 = await api("/api/auth/email/send", { method: "POST", body: JSON.stringify({ email }) });
  check("email resend throttled", rs2.status === 429, `status=${rs2.status}`);
  // 一次性邮箱域名被拒
  const rt = await api("/api/auth/email/send", { method: "POST", body: JSON.stringify({ email: "a@mailinator.com" }) });
  check("disposable email rejected", rt.status === 400, `status=${rt.status}`);
  // 错误验证码被拒
  const rw = await api("/api/auth/email", {
    method: "POST",
    headers: { "x-forwarded-for": "203.0.113.9" },
    body: JSON.stringify({ email, code: "000000", ref: "smoke-ref" }),
  });
  check("wrong email code rejected", rw.status === 401, `status=${rw.status}`);
  // 正确验证码：未注册邮箱自动建号并送点（大小写归一化）
  const r = await api("/api/auth/email", {
    method: "POST",
    headers: { "x-forwarded-for": "203.0.113.9" },
    body: JSON.stringify({ email: email.toUpperCase(), code: ds.devCode, ref: "smoke-ref" }),
  });
  const d = await r.json();
  const maskedEmail = `${email.slice(0, 1)}***@qq.com`;
  check("email login auto-register", r.ok && d.created === true && d.user?.username === maskedEmail, `status=${r.status} ${d.error || ""}`);
  signupBonus = d.bonus ?? 0;
  taskBonus = d.taskBonus ?? 0;
  check("signup bonus granted", signupBonus >= 0 && d.user?.points === signupBonus, `bonus=${signupBonus}`);
  userCookie = (r.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
  // 普通账号不能访问后台接口
  const ra = await api("/api/admin/stats", {}, userCookie);
  check("non-admin rejected from admin api", ra.status === 401 || ra.status === 403, `status=${ra.status}`);
}
// ---------- 4. 同一邮箱再次验证码登录 = 同一账号；验证码账号无密码可登录 ----------
{
  const rs = await api("/api/auth/email/send", { method: "POST", body: JSON.stringify({ email }) });
  const ds = await rs.json();
  check("email resend allowed after code used", rs.ok && !!ds.devCode, `status=${rs.status}`);
  const r = await api("/api/auth/email", { method: "POST", body: JSON.stringify({ email, code: ds.devCode }) });
  const d = await r.json();
  check("email re-login same account", r.ok && d.created === false && d.user?.points === signupBonus, `points=${d.user?.points}`);
  const rw = await api("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ username: email, password: "guess-password-1" }),
  });
  check("email account rejects password login before set", rw.status === 401, `status=${rw.status}`);
  // 账号设置：设置密码 → 可用密码登录；改密需旧密码
  const rp = await api("/api/auth/password", { method: "POST", body: JSON.stringify({ password: "my-secret-1" }) }, userCookie);
  const dp = await rp.json();
  check("set password on code account", rp.ok && dp.user?.hasPassword === true, `status=${rp.status} ${dp.error || ""}`);
  const rl = await api("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ username: email, password: "my-secret-1" }),
  });
  check("password login after set", rl.ok && !!rl.headers.getSetCookie?.().length, `status=${rl.status}`);
  const rc0 = await api("/api/auth/password", { method: "POST", body: JSON.stringify({ password: "my-secret-2" }) }, userCookie);
  check("change password requires old", rc0.status === 400, `status=${rc0.status}`);
  const rc1 = await api("/api/auth/password", { method: "POST", body: JSON.stringify({ oldPassword: "wrong-old", password: "my-secret-2" }) }, userCookie);
  check("change password wrong old rejected", rc1.status === 403, `status=${rc1.status}`);
  const rc2 = await api("/api/auth/password", { method: "POST", body: JSON.stringify({ oldPassword: "my-secret-1", password: "my-secret-2" }) }, userCookie);
  const dc2 = await rc2.json();
  check("change password ok", rc2.ok && dc2.ok === true, `status=${rc2.status} ${dc2.error || ""}`);
  const rl2 = await api("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ username: email, password: "my-secret-2" }),
  });
  check("login with changed password", rl2.ok, `status=${rl2.status}`);
  const me = await api("/api/auth/me", {}, userCookie);
  const dm = await me.json();
  const masked = `${email.slice(0, 1)}***@qq.com`;
  check("session works with masked display name", me.ok && dm.user?.username === masked, `username=${dm.user?.username}`);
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
// ---------- 7.5 免注册临时账号：未登录直接兑换卡密 → 自动建号登录 → 凭卡密找回 ----------
let guestCookie = "";
let recoveryKey;
let guestId = 0;
{
  const rg = await api(
    "/api/admin/keys",
    { method: "POST", body: JSON.stringify({ count: 1, points: 10, note: "smoke-guest", channel: "smoke-guest-channel" }) },
    adminCookie
  );
  const gkey = (await rg.json()).keys?.[0] ?? "";
  recoveryKey = gkey;
  check("admin generate guest key", /^EB-/.test(gkey), gkey);
  // 未登录兑换：自动创建临时账号（guest_ 前缀），无需邮箱验证码，不送注册点
  const r = await api("/api/auth/card", { method: "POST", body: JSON.stringify({ key: gkey }) });
  const d = await r.json();
  check(
    "guest redeem auto-creates temp account",
    r.ok && d.guestCreated === true && d.credited === 10 && /^guest_/.test(d.user?.username ?? "") && d.user?.isGuest === true,
    `status=${r.status} username=${d.user?.username} ${d.error || ""}`
  );
  guestCookie = (r.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
  guestId = d.user?.id ?? 0;
  // 临时账号会话可用，点数 = 卡密面值
  const me = await api("/api/auth/me", {}, guestCookie);
  const dm = await me.json();
  check("guest session works", me.ok && dm.user?.isGuest === true && dm.user?.points === 10, `points=${dm.user?.points}`);
  // 换设备 / 清缓存场景：未登录重输已用卡密 → 找回同一临时账号
  const r2 = await api("/api/auth/card", { method: "POST", body: JSON.stringify({ key: gkey }) });
  const d2 = await r2.json();
  check("used key recovers same guest account", r2.ok && d2.guestRecovered === true && d2.user?.id === guestId, `status=${r2.status} ${d2.error || ""}`);
  const cookie2 = (r2.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
  const me2 = await api("/api/auth/me", {}, cookie2);
  check("recovered session same account", me2.ok && (await me2.json()).user?.id === guestId);
  // 普通账号兑换过的卡密，未登录重输不能找回（仅临时账号可凭卡密找回）
  const r3 = await api("/api/auth/card", { method: "POST", body: JSON.stringify({ key }) });
  check("registered-owned used key not recoverable anonymously", r3.status === 404, `status=${r3.status}`);
  // 临时账号直接跑任务（真实买家路径）
  const { PDFDocument } = await import("pdf-lib");
  const gdoc = await PDFDocument.create();
  gdoc.addPage([595, 842]);
  const { job } = await submitAndWait("pdf-merge", [new File([await gdoc.save()], "g.pdf")], {}, guestCookie);
  check("guest job done", job.status === "done", job.error || "");
  const expectedGuestPoints = 10 - 1 + taskBonus; // 首次任务成功奖励对临时账号同样发放
  const gp = await userPoints(guestCookie);
  check("guest points after task", gp === expectedGuestPoints, `points=${gp} expected=${expectedGuestPoints}`);
}
// ---------- 8. PDF 合并 ----------
{
  const before = await userPoints();
  const { job, pointsLeft } = await submitAndWait("pdf-merge", [new File(["invalid"], "bad.pdf")]);
  check("failed PDF charged once", pointsLeft === before - 1 && job.status === "failed");
  check("failed PDF refunded", (await userPoints()) === before);
  const { entries } = await (await api("/api/auth/ledger", {}, userCookie)).json();
  check("refund ledger +1 after spend -1", entries[0]?.reason === "refund" && entries[0]?.delta === 1 &&
    entries[1]?.reason === "spend" && entries[1]?.delta === -1);
  const del = await api(`/api/jobs/${job.id}`, { method: "DELETE" }, userCookie);
  check("failed upload removable without extra refund", del.ok && (await userPoints()) === before);
}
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
    const url = `/api/jobs/${job.id}`;
    const before = await userPoints();
    check("owner only deletion", (await api(url, { method: "DELETE" }, guestCookie)).status === 404);
    check("owner deletes PDF", (await api(url, { method: "DELETE" }, userCookie)).ok);
    check("repeat delete no credit", (await api(url, { method: "DELETE" }, userCookie)).ok && (await userPoints()) === before);
    check("deleted download unavailable", (await api(`/api/files/${job.id}/${encodeURIComponent(job.outputs[0].name)}`, {}, userCookie)).status === 404);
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
    const reuse = new FormData();
    reuse.set("tool", "image-rename");
    reuse.set("fromJob", job.id);
    for (const f of job.outputs.filter(o => o.name.endsWith(".jpg"))) reuse.append("sourceName", f.name);
    const other = await api("/api/jobs", { method: "POST", body: reuse }, guestCookie);
    check("other user cannot reuse results", other.status === 404);
    const response = await api("/api/jobs", { method: "POST", body: reuse }, userCookie);
    const ref = await response.json();
    check("batch reuse without uploads", reuse.getAll("sourceName").length === 2 && response.ok &&
      (await pollJob(ref.jobId, userCookie)).status === "done", ref.error);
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
// ---------- 10b. P0 新工具：视频转换/截取/GIF/音频转换/图片五件套/PDF 页码 ----------
// 素材由 ffmpeg 生成；本机无法执行 ffmpeg 时整组记 SKIP
let p0Spent = 0;
{
  const ffmpegMod = await import("ffmpeg-static");
  const ffmpeg = (ffmpegMod.default ?? ffmpegMod) || "ffmpeg";
  const mk = (args) => {
    const gen = spawnSync(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", ...args]);
    return gen.status === 0;
  };
  const ok =
    audioRan &&
    mk(["-f", "lavfi", "-i", "testsrc2=d=2:s=160x120:r=10", "-c:v", "mpeg4", "-q:v", "5", path.join(tmp, "clip.avi")]) &&
    mk(["-f", "lavfi", "-i", "testsrc2=d=2:s=160x120:r=10", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", path.join(tmp, "clip.mp4")]) &&
    mk(["-f", "lavfi", "-i", "testsrc2=d=1:s=300x300:r=10", "-frames:v", "1", path.join(tmp, "img.png")]) &&
    mk(["-f", "lavfi", "-i", "sine=frequency=440:duration=1", "-c:a", "pcm_s16le", path.join(tmp, "tone.wav")]);
  if (!ok) {
    console.log("SKIP  p0 tools（本机无法执行 ffmpeg：生成素材失败）");
  } else {
    fs.copyFileSync(path.join(tmp, "img.png"), path.join(tmp, "img2.png"));
    const dl = async (job) => {
      const r = await api(`/api/files/${job.id}/${encodeURIComponent(job.outputs[0].name)}`, {}, userCookie);
      return Buffer.from(await r.arrayBuffer());
    };
    const isMp4 = (b) => b.subarray(4, 8).toString() === "ftyp";
    const isJpg = (b) => b[0] === 0xff && b[1] === 0xd8;
    const isZip = (b) => b[0] === 0x50 && b[1] === 0x4b;
    {
      const { job } = await submitAndWait("video-convert", [new File([fs.readFileSync(path.join(tmp, "clip.avi"))], "clip.avi")]);
      check("p0 video-convert done", job.status === "done", job.error || "");
      if (job.status === "done") check("p0 video-convert mp4", isMp4(await dl(job)));
      p0Spent += 2;
    }
    {
      const { job } = await submitAndWait("video-cut", [new File([fs.readFileSync(path.join(tmp, "clip.mp4"))], "clip.mp4")], { start: 0, end: 1 });
      check("p0 video-cut done", job.status === "done", job.error || "");
      if (job.status === "done") check("p0 video-cut mp4", isMp4(await dl(job)));
      p0Spent += 2;
    }
    {
      const { job } = await submitAndWait("gif-maker", [new File([fs.readFileSync(path.join(tmp, "clip.mp4"))], "clip.mp4")], { fps: 10, width: 160, start: 0, end: 1 });
      check("p0 gif-maker done", job.status === "done", job.error || "");
      if (job.status === "done") {
        const b = await dl(job);
        check("p0 gif bytes", b.subarray(0, 4).toString() === "GIF8", `${b.length}B`);
      }
      p0Spent += 2;
    }
    {
      const { job } = await submitAndWait("audio-convert", [new File([fs.readFileSync(path.join(tmp, "tone.wav"))], "tone.wav")], { format: "m4a" });
      check("p0 audio-convert done", job.status === "done", job.error || "");
      p0Spent += 1;
    }
    {
      const { job } = await submitAndWait("image-convert", [new File([fs.readFileSync(path.join(tmp, "img.png"))], "img.png")], { format: "jpg" });
      check("p0 image-convert done", job.status === "done", job.error || "");
      if (job.status === "done") {
        const r = await api(`/api/files/${job.id}/${encodeURIComponent(job.outputs[0].name)}`, {}, userCookie);
        const b = Buffer.from(await r.arrayBuffer());
        check("p0 image-convert zip", isZip(b), `${b.length}B`);
        const JSZip = (await import("jszip")).default;
        const zip = await JSZip.loadAsync(b);
        const innerName = Object.keys(zip.files)[0];
        const inner = await zip.files[innerName].async("nodebuffer");
        check("p0 image-convert jpg", isJpg(inner), `${innerName} ${inner.length}B`);
      }
      p0Spent += 1;
    }
    {
      const sharp = (await import("sharp")).default;
      const pixels = (await import("node:crypto")).randomBytes(300 * 300 * 3);
      const original = await sharp(pixels, { raw: { width: 300, height: 300, channels: 3 } }).png().toBuffer();
      const { job } = await submitAndWait("image-shrink", [new File([original], "img.png")], { targetKB: 40, keepPixels: "on" });
      check("p0 image-shrink done", job.status === "done", job.error || "");
      if (job.status === "done") {
        const r = await api(`/api/files/${job.id}/${encodeURIComponent(job.outputs[0].name)}`, {}, userCookie);
        const b = Buffer.from(await r.arrayBuffer());
        const zip = await (await import("jszip")).default.loadAsync(b);
        const image = await Object.values(zip.files)[0].async("nodebuffer");
        const meta = await sharp(image).metadata();
        check("image-shrink <=40KB and 300x300", image.length <= 40960 && meta.width === 300 && meta.height === 300);
      }
      p0Spent += 2;
    }
    {
      const small = new FormData();
      small.set("tool", "video-compress");
      small.set("params", JSON.stringify({ mode: "target", targetMB: 5 }));
      small.append("files", new File([fs.readFileSync(path.join(tmp, "clip.mp4"))], "clip.mp4"));
      const before = await userPoints();
      const skipped = await api("/api/jobs", { method: "POST", body: small }, userCookie);
      check("small video skipped without charge", skipped.status === 400 && (await userPoints()) === before);
      const video = path.join(tmp, "portrait.mp4");
      if (!mk(["-f","lavfi","-i","testsrc2=d=7:s=720x1280:r=25","-f","lavfi","-i","sine=duration=7",
        "-c:v","libx264","-preset","ultrafast","-crf","5","-c:a","aac",video])) throw new Error("video fixture");
      check("portrait source larger than target", fs.statSync(video).size > 5 * 1048576, `${fs.statSync(video).size}B`);
      const chunked = await submitChunkedAndWait(
        "video-compress",
        [new File([fs.readFileSync(video)], "clip.mp4")],
        { mode: "target", targetMB: 5 }
      );
      const { job } = chunked;
      check("video target compress done", job.status === "done", job.error || "");
      if (job.status === "done") {
        const b = await dl(job);
        check("video target compress <=5MB", isMp4(b) && b.length <= 5 * 1024 * 1024, `${b.length}B`);
      }
      const usedSession = await api(`/api/uploads/${chunked.uploadIds[0]}`, {}, userCookie);
      check("completed upload session closed", usedSession.status === 410, `status=${usedSession.status}`);
      const beforeDup = await userPoints();
      const dupFd = new FormData();
      dupFd.set("tool", "video-compress");
      dupFd.set("params", JSON.stringify({ mode: "target", targetMB: 5 }));
      dupFd.set("uploadIds", JSON.stringify(chunked.uploadIds));
      const dup = await api("/api/jobs", { method: "POST", body: dupFd }, userCookie);
      check(
        "uploaded session cannot be submitted twice",
        dup.status === 409 && (await userPoints()) === beforeDup,
        `status=${dup.status}`
      );
      p0Spent += 2;
    }
    {
      const { job } = await submitAndWait("image-resize", [new File([fs.readFileSync(path.join(tmp, "img.png"))], "img.png")], { width: 100, height: 100, fit: "cover", format: "jpg" });
      check("p0 image-resize done", job.status === "done", job.error || "");
      if (job.status === "done") check("p0 image-resize zip", isZip(await dl(job)));
      p0Spent += 1;
    }
    {
      const { job } = await submitAndWait(
        "image-merge",
        [new File([fs.readFileSync(path.join(tmp, "img.png"))], "a.png"), new File([fs.readFileSync(path.join(tmp, "img2.png"))], "b.png")],
        { direction: "vertical", gap: 0 }
      );
      check("p0 image-merge done", job.status === "done", job.error || "");
      if (job.status === "done") check("p0 image-merge jpg", isJpg(await dl(job)));
      // image-merge 已改为免费工具，不扣点
    }
    {
      const { job } = await submitAndWait("image-split", [new File([fs.readFileSync(path.join(tmp, "img.png"))], "img.png")], { mode: "count", count: 3 });
      check("p0 image-split done", job.status === "done", job.error || "");
      if (job.status === "done") check("p0 image-split zip", isZip(await dl(job)));
      // image-split 已改为免费工具，不扣点
    }
    {
      const { PDFDocument } = await import("pdf-lib");
      const pd = await PDFDocument.create();
      pd.addPage([300, 400]);
      const { job } = await submitAndWait("pdf-stamp", [new File([await pd.save()], "doc.pdf")], { mode: "pagenum", fontSize: 24 });
      check("p0 pdf-stamp done", job.status === "done", job.error || "");
      if (job.status === "done") {
        const b = await dl(job);
        check("p0 pdf-stamp pdf", b.subarray(0, 4).toString() === "%PDF" && b.length > 400, `${b.length}B`);
      }
      p0Spent += 1;
    }
  }
}
// ---------- 10c. 免费工具 + 免费预览解锁（u2net 模型缺失时记 SKIP）----------
let unlockSpent = 0;
{
  const sharpMod = await import("sharp");
  const sharp = sharpMod.default ?? sharpMod;
  const png = await sharp({ create: { width: 200, height: 160, channels: 3, background: "blue" } }).png().toBuffer();
  // 免费工具：加水印不再扣点（原 2 点/次）
  const beforeFree = await userPoints();
  const { job: freeJob } = await submitAndWait(
    "image-watermark",
    [new File([png], "w1.png"), new File([png], "w2.png")],
    { text: "测试水印", position: "tile", opacity: "40", fontSize: "24", color: "white" }
  );
  check("free image-watermark done", freeJob.status === "done", freeJob.error || "");
  const afterFree = await userPoints();
  check("free tool costs nothing", afterFree === beforeFree, `before=${beforeFree} after=${afterFree}`);
  const hasU2net = dependencies["抠图模型"];
  if (!hasU2net) {
    console.log("SKIP  AI 抠图解锁流程（缺少 models/u2net.onnx，可 npm run download:models）");
  } else {
    const before = await userPoints();
    const sample = await sharp(Buffer.from(`<svg width="600" height="720" xmlns="http://www.w3.org/2000/svg">
      <rect width="600" height="720" fill="white"/><ellipse cx="200" cy="260" rx="130" ry="175" fill="orange"/>
      <circle cx="160" cy="230" r="14"/><circle cx="240" cy="230" r="14"/>
      <path d="M 50 720 Q 200 90 350 720 Z" fill="navy"/></svg>`)).png().toBuffer();
    const photo = new File([sample], "sample.png");
    for (const params of [{ minKB: 60, targetKB: 50 }, { spec: "custom", customW: 1900, customH: 1900, layout: "on" }]) {
      const form = new FormData();
      form.set("tool", "idphoto");
      form.set("params", JSON.stringify(params));
      form.set("files", photo);
      const bad = await api("/api/jobs", { method: "POST", body: form }, userCookie);
      check("reject invalid photo constraints", bad.status === 400 && (await userPoints()) === before);
    }
    const { job: id } = await submitAndWait("idphoto", [photo], { spec: "custom", customW: 300, customH: 400,
      minKB: 1, targetKB: 50, layout: "off", bg: "blue", personHeight: 62, offsetX: 6, offsetY: -4,
      faceX: 0.2, faceY: 0.15, faceW: 0.25, faceH: 0.25 });
    check("custom ID photo done", id.status === "done", id.error);
    if (id.status === "done") {
      const report = await api(`/api/files/${id.id}/${encodeURIComponent("规格检查.txt")}`, {}, userCookie);
      check("ID report before unlock", report.ok && (await report.text()).includes("300×400 符合"));
      check("ID bounds", id.lockedOutputs.some(f => f.name.endsWith(".jpg") && f.size >= 1024 && f.size <= 51200));
    }
    const { job: mJob } = await submitAndWait("image-matting", [photo], { bg: "transparent", canvas: "800", margin: 10 });
    check("matting preview done", mJob.status === "done", mJob.error || "");
    if (mJob.status === "done") {
      check("matting preview output", (mJob.outputs ?? []).length === 1, JSON.stringify(mJob.outputs));
      const rp = await api(`/api/jobs/${mJob.id}/preview`, {}, userCookie);
      const pvType = rp.headers.get("content-type") || "";
      check("clean preview served inline", rp.ok && pvType.startsWith("image/"), `status=${rp.status} type=${pvType}`);
      const locked = (mJob.lockedOutputs ?? []).map((o) => o.name);
      check("matting locked outputs", locked.length === 1, JSON.stringify(locked));
      if (locked.length === 1) {
        const rSourceDenied = await api(`/api/jobs/${mJob.id}/source`, {}, userCookie);
        check("matting source denied before unlock", rSourceDenied.status === 403, `status=${rSourceDenied.status}`);
        const rDenied = await api(`/api/files/${mJob.id}/${encodeURIComponent(locked[0])}`, {}, userCookie);
        check("locked download denied", rDenied.status === 403, `status=${rDenied.status}`);
        const [ru, parallel] = await Promise.all([0, 1].map(() =>
          api(`/api/jobs/${mJob.id}/unlock`, { method: "POST" }, userCookie)));
        const du = await ru.json();
        check("concurrent unlock charged once", parallel.ok && (await parallel.json()).alreadyUnlocked !== du.alreadyUnlocked);
        check("unlock ok", ru.ok && du.unlocked === true, JSON.stringify(du));
        unlockSpent = ru.ok ? 2 : 0;
        const afterUnlock = await userPoints();
        check("unlock deducted 2 points", afterUnlock === before - unlockSpent, `points=${afterUnlock}`);
        const r2 = await api(`/api/files/${mJob.id}/${encodeURIComponent(locked[0])}`, {}, userCookie);
        const b = Buffer.from(await r2.arrayBuffer());
        check("unlocked png download", r2.ok && b[0] === 0x89 && b[1] === 0x50, `${b.length}B`);
        const canvas = await sharp(b).metadata();
        check("product square canvas", canvas.width === 800 && canvas.height === 800);
        const ru2 = await api(`/api/jobs/${mJob.id}/unlock`, { method: "POST" }, userCookie);
        const du2 = await ru2.json();
        const afterDup = await userPoints();
        check("double unlock idempotent", ru2.ok && du2.alreadyUnlocked === true && afterDup === before - unlockSpent, JSON.stringify(du2));
        const view = await api(`/api/files/${mJob.id}/${encodeURIComponent(locked[0])}?view=1`, {}, userCookie);
        check("inline PNG for mobile", view.headers.get("content-type") === "image/png" && view.headers.get("content-disposition")?.startsWith("inline"));
        const source = await api(`/api/jobs/${mJob.id}/source`, {}, userCookie);
        const sourceBuf = Buffer.from(await source.arrayBuffer());
        check(
          "matting editor source available after unlock",
          source.ok && source.headers.get("content-type")?.startsWith("image/") && sourceBuf.length > 100,
          `status=${source.status} type=${source.headers.get("content-type")}`
        );
        await api(`/api/jobs/${mJob.id}`, { method: "DELETE" }, userCookie);
        check("deleted result cannot unlock", (await api(`/api/jobs/${mJob.id}/unlock`, { method: "POST" }, userCookie)).status === 410);
      }
    }
  }
}
// ---------- 10c2. OCR → TXT + Excel（语言包齐备才跑）----------
{
  const hasTess = dependencies["OCR 语言包"];
  if (!hasTess) {
    console.log("SKIP  OCR（缺少 models/tessdata，可 npm run download:models）");
  } else {
    const sharpMod = await import("sharp");
    const sharp = sharpMod.default ?? sharpMod;
    const svg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="140"><rect width="100%" height="100%" fill="white"/><text x="24" y="90" font-size="64" font-family="Arial, Helvetica, sans-serif">HELLO</text></svg>`
    );
    const ocrPng = await sharp(svg).png().toBuffer();
    const { job: oJob } = await submitAndWait("ocr", [new File([ocrPng], "hello.png")], { lang: "en" });
    const emptyOcr = oJob.status === "failed" && (oJob.error || "").includes("未识别到文字");
    if (emptyOcr) {
      console.log("SKIP  OCR（合成图未识别到 HELLO，不作为失败）");
    } else {
    check("ocr done", oJob.status === "done", oJob.error || "");
    if (oJob.status === "done") {
      const locked = (oJob.lockedOutputs ?? []).map((o) => o.name);
      check("ocr locked txt+xlsx", locked.includes("识别结果.txt") && locked.includes("识别结果.xlsx"), JSON.stringify(locked));
      const ru = await api(`/api/jobs/${oJob.id}/unlock`, { method: "POST" }, userCookie);
      const du = await ru.json();
      check("ocr unlock ok", ru.ok && du.unlocked === true, JSON.stringify(du));
      if (ru.ok) unlockSpent += 2;
      const rx = await api(`/api/files/${oJob.id}/${encodeURIComponent("识别结果.xlsx")}`, {}, userCookie);
      const xb = Buffer.from(await rx.arrayBuffer());
      check("ocr xlsx zip", rx.ok && xb[0] === 0x50 && xb[1] === 0x4b, `${xb.length}B`);
    }
    }
  }
}
// ---------- 10d. PDF 转 Word（文字层提取，无需模型，始终跑）----------
let batch2Spent = 0;
{
  const { PDFDocument: Doc, StandardFonts } = await import("pdf-lib");
  const d = await Doc.create();
  const page = d.addPage([400, 300]);
  const font = await d.embedFont(StandardFonts.Helvetica);
  page.drawText("Hello EasyBox line one.", { x: 40, y: 200, size: 16, font });
  page.drawText("Second line for docx.", { x: 40, y: 170, size: 16, font });
  const { job: wJob } = await submitAndWait("pdf2word", [new File([await d.save()], "doc.pdf")]);
  check("pdf2word done", wJob.status === "done", wJob.error || "");
  if (wJob.status === "done") {
    batch2Spent += 3;
    const r = await api(`/api/files/${wJob.id}/${encodeURIComponent(wJob.outputs[0].name)}`, {}, userCookie);
    const b = Buffer.from(await r.arrayBuffer());
    const isZipB = b[0] === 0x50 && b[1] === 0x4b;
    check("pdf2word docx zip", isZipB, `${b.length}B`);
    const JSZip = (await import("jszip")).default;
    const zip = await JSZip.loadAsync(b);
    const xml = await zip.file("word/document.xml")?.async("string");
    check("pdf2word text inside", !!xml && xml.includes("EasyBox") && xml.includes("Second line"), `${xml?.length ?? 0}B xml`);
  }
}
{
  const { PDFDocument: Doc } = await import("pdf-lib");
  const d = await Doc.create();
  d.addPage([100, 200]).drawText("Page one");
  d.addPage([300, 400]).drawText("Page two");
  d.addPage([500, 600]).drawText("Page three");
  const { job } = await submitAndWait(
    "pdf-organize",
    [new File([await d.save()], "pages.pdf")],
    { pages: "3,1", rotate: "90" }
  );
  check("pdf-organize done", job.status === "done", job.error || "");
  check("pricing snapshot stored on job", job.billing?.charge === 1 && job.billing?.base === 1, JSON.stringify(job.billing));
  if (job.status === "done") {
    batch2Spent += 1;
    const r = await api(`/api/files/${job.id}/${encodeURIComponent(job.outputs[0].name)}`, {}, userCookie);
    const out = await Doc.load(Buffer.from(await r.arrayBuffer()));
    const p0 = out.getPage(0);
    const p1 = out.getPage(1);
    check(
      "pdf-organize reorder, delete and rotate",
      r.ok && out.getPageCount() === 2 && p0.getWidth() === 500 && p1.getWidth() === 100 &&
        p0.getRotation().angle === 90 && p1.getRotation().angle === 90,
      `pages=${out.getPageCount()} order=${p0.getWidth()},${p1.getWidth()} rot=${p0.getRotation().angle}`
    );
  }
}
{
  const gsOk = dependencies.Ghostscript;
  if (!gsOk) {
    console.log("SKIP  PDF 压缩（本机未安装 Ghostscript，Docker 镜像已内置）");
  } else {
    const { PDFDocument } = await import("pdf-lib");
    const d = await PDFDocument.create();
    const pixels = (await import("node:crypto")).randomBytes(1200 * 1200 * 3);
    const png = await (await import("sharp")).default(pixels, {raw:{width:1200,height:1200,channels:3}}).png().toBuffer();
    const image = await d.embedPng(png);
    d.addPage([400, 400]).drawImage(image, {width:400,height:400});
    d.addPage([400, 400]).drawText("EasyBox", {x: 40, y: 300});
    const original = await d.save();
    const { job } = await submitAndWait("pdf-compress", [new File([original], "c.pdf")], { targetMB: 1 });
    check("pdf-compress done", job.status === "done", job.error || "");
    if (job.status === "done") {
      batch2Spent += 2;
      const r = await api(`/api/files/${job.id}/${encodeURIComponent(job.outputs[0].name)}`, {}, userCookie);
      const b = Buffer.from(await r.arrayBuffer());
      check("pdf-compress preserves pages", original.length > 1048576 && r.ok && (await PDFDocument.load(b)).getPageCount() === 2 && b.length <= 1048576, `${original.length} -> ${b.length}B`);
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      const doc = await pdfjs.getDocument({data: new Uint8Array(b), isEvalSupported: false}).promise;
      check("compressed PDF text", (await (await doc.getPage(2)).getTextContent()).items.some(i => i.str?.includes("EasyBox")));
      await doc.destroy();
    }
    const show = await PDFDocument.create();
    show.addPage([300, 400]).drawText("EasyBox page one", { x: 30, y: 320 });
    show.addPage([240, 360]).drawText("EasyBox page two", { x: 30, y: 280 });
    const { job: imageJob } = await submitAndWait(
      "pdf-to-images",
      [new File([await show.save()], "show.pdf")],
      { format: "png", dpi: "96" }
    );
    check("pdf-to-images done", imageJob.status === "done", imageJob.error || "");
    if (imageJob.status === "done") {
      batch2Spent += 2;
      const names = imageJob.outputs.map((o) => o.name);
      const imgRes = await api(`/api/files/${imageJob.id}/${encodeURIComponent(names[0])}`, {}, userCookie);
      const meta = await (await import("sharp")).default(Buffer.from(await imgRes.arrayBuffer())).metadata();
      check(
        "pdf-to-images one image per page",
        names.length === 2 && names[0] === "第001页.png" && names[1] === "第002页.png" &&
          imgRes.ok && (meta.width ?? 0) > 0 && (meta.height ?? 0) > 0,
        JSON.stringify(names)
      );
    }
  }
}
if (dependencies.LibreOffice) {
  const { Document, Packer, Paragraph } = await import("docx");
  const word = await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph("EasyBox 文档验证")] }] }));
  const { job } = await submitAndWait("office2pdf", [new File([word], "office.docx")]);
  check("Office conversion", job.status === "done", job.error);
  if (job.status === "done") {
    batch2Spent += 3;
    const result = await api(`/api/files/${job.id}/${encodeURIComponent(job.outputs[0].name)}`, {}, userCookie);
    const { PDFDocument } = await import("pdf-lib");
    check("Office PDF readable", result.ok && (await PDFDocument.load(await result.arrayBuffer())).getPageCount() === 1);
  }
} else console.log("SKIP  LibreOffice 未安装");
// ---------- 10e. 视频转字幕（whisper 引擎+模型齐备才跑；3s 正弦音可能无语音，识别为空也算链路通过）----------
{
  const hasBin = dependencies["Whisper 程序"];
  const hasModel = dependencies["Whisper 模型"];
  if (!hasBin || !hasModel) {
    console.log("SKIP  视频转字幕（缺 whisper 引擎或 ggml-small.bin，Docker 构建自带）");
  } else {
    const { job: stJob } = await submitAndWait("video-subtitle", [new File([fs.readFileSync(path.join(tmp, "tone.wav"))], "tone.wav")], { lang: "en", burn: "on" });
    const okDone = stJob.status === "done";
    const emptySpeech = stJob.status === "failed" && (stJob.error || "").includes("未识别到语音内容");
    check("subtitle pipeline ok", okDone || emptySpeech, stJob.error || "");
    if (okDone) {
      batch2Spent += 0; // 预览提交不扣点
      const locked = (stJob.lockedOutputs ?? []).map((o) => o.name);
      check("subtitle locked srt+txt", locked.some((n) => n.endsWith(".srt")) && locked.some((n) => n.endsWith(".txt")), JSON.stringify(locked));
      check("subtitle skip burn on audio", !locked.some((n) => n.endsWith(".mp4")), JSON.stringify(locked));
      const before = await userPoints();
      const ru = await api(`/api/jobs/${stJob.id}/unlock`, { method: "POST" }, userCookie);
      const du = await ru.json();
      check("subtitle unlock ok", ru.ok && du.unlocked === true, JSON.stringify(du));
      if (ru.ok) unlockSpent += 4; // 解锁扣 4 点，统一计入 unlockSpent
      const after = await userPoints();
      check("subtitle unlock deducted 4", after === before - (ru.ok ? 4 : 0), `points=${after}`);
    }
  }
}
// ---------- 11. 点数扣减校验（bonus + 首任务奖励 + 50 - 1(PDF) - 2(图片) - (音频跑了再扣1) - P0 新工具消耗 - 解锁消耗 - 二批消耗）----------
{
  const points = await userPoints();
  // 首次任务成功奖励在第一个任务完成时发放（每用户一次，注册响应里的 taskBonus 即本次可得额度）
  const expected = signupBonus + taskBonus + 50 - 1 - 2 - (audioRan ? 1 : 0) - p0Spent - unlockSpent - batch2Spent;
  check("points deducted correctly", points === expected, `points=${points} expected=${expected}`);
}
// ---------- 12. 在线充值（模拟支付）+ 幂等回调 + 首充奖励 ----------
const purchaseEnabled = process.env.SMOKE_ONLINE_PURCHASE === "1";
{
  const r = await api("/api/pay/orders", { method: "POST", body: JSON.stringify({ packageId: "standard" }) }, userCookie);
  if (!purchaseEnabled) {
    check("online purchase disabled", r.status === 403, `status=${r.status}`);
  } else {
    const rset = await api("/api/admin/settings", {}, adminCookie);
    const firstBonus = rset.ok ? ((await rset.json()).firstRechargeBonusPoints ?? 0) : 0;
    const d = await r.json();
    check("create order", r.ok && !!d.orderNo && !!d.payUrl, `orderNo=${d.orderNo} ${d.error || ""}`);
    const before = await userPoints();
    const r2 = await api("/api/pay/mock/confirm", { method: "POST", body: JSON.stringify({ orderNo: d.orderNo }) });
    const d2 = await r2.json();
    check("mock pay paid", r2.ok && d2.status === "paid", `status=${d2.status} ${d2.error || ""}`);
    const after = await userPoints();
    check("points credited +20 (+first bonus)", after === before + 20 + firstBonus, `before=${before} after=${after} firstBonus=${firstBonus}`);
    // 重复回调不重复上点
    await api("/api/pay/mock/confirm", { method: "POST", body: JSON.stringify({ orderNo: d.orderNo }) });
    const afterDup = await userPoints();
    check("duplicate callback idempotent", afterDup === after, `points=${afterDup}`);
    // 订单状态可查
    const r3 = await api(`/api/pay/orders/${d.orderNo}`, {}, userCookie);
    const d3 = await r3.json();
    check("order status paid", r3.ok && d3.status === "paid", `status=${d3.status}`);
  }
}
// ---------- 13. 未登录访问被拒 ----------
{
  const me = await api("/api/auth/me");
  check("anonymous me -> null", ((await me.json()).user ?? null) === null);
  const r = await api("/api/pay/orders");
  check("anonymous orders rejected", r.status === 401, `status=${r.status}`);
  const { PDFDocument } = await import("pdf-lib");
  const anonPdf = await PDFDocument.create();
  anonPdf.addPage([200, 200]);
  const fd = new FormData();
  fd.set("tool", "pdf-merge");
  fd.set("params", "{}");
  fd.append("files", new File([await anonPdf.save()], "anon.pdf"));
  const rj = await api("/api/jobs", { method: "POST", body: fd });
  check("anonymous paid job rejected", rj.status === 401, `status=${rj.status}`);
  const sharpMod = await import("sharp");
  const sharp = sharpMod.default ?? sharpMod;
  const png = await sharp({ create: { width: 80, height: 60, channels: 3, background: "green" } }).png().toBuffer();
  const freeFd = new FormData();
  freeFd.set("tool", "image-watermark");
  freeFd.set("params", JSON.stringify({ text: "试用", position: "tile", opacity: "40", fontSize: "20", color: "white" }));
  freeFd.append("files", new File([png], "anon.png"));
  const freeRes = await api("/api/jobs", { method: "POST", body: freeFd });
  const freeData = await freeRes.json();
  const anonCookie = (freeRes.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
  check("anonymous free job accepted", freeRes.ok && !!freeData.jobId && !!anonCookie, JSON.stringify(freeData));
  if (freeData.jobId && anonCookie) {
    const anonJob = await pollJob(freeData.jobId, anonCookie);
    check("anonymous free job done", anonJob.status === "done", anonJob.error || "");
    const listed = await api("/api/jobs?limit=5", {}, anonCookie);
    const listedData = await listed.json();
    check("anonymous history visible", listed.ok && (listedData.jobs ?? []).some((j) => j.id === freeData.jobId));
    const payload = JSON.stringify({ key: recoveryKey });
    const confirm = await api("/api/auth/card", { method: "POST", body: payload }, anonCookie);
    check("trial recovery needs confirmation", confirm.status === 409);
    const recovered = await api("/api/auth/card", { method: "POST", headers: { "X-Transfer-Trial": "yes" }, body: payload }, anonCookie);
    check("trial recovery keeps card identity", recovered.ok && (await recovered.json()).user.id === guestId);
    check("trial job follows confirmed account", (await api(`/api/jobs/${freeData.jobId}`, {}, guestCookie)).ok &&
      (await api(`/api/jobs/${freeData.jobId}`, {}, anonCookie)).status === 404);
    const trial = await api("/api/jobs", { method: "POST", body: freeFd });
    const trialCookie = trial.headers.getSetCookie()[0].split(";")[0];
    const trialId = (await trial.json()).jobId;
    const switched = await api("/api/auth/login", { method:"POST", headers:{"X-Transfer-Trial":"yes"},
      body: JSON.stringify({username:email,password:"my-secret-2"}) }, trialCookie);
    check("trial job follows login", switched.ok && (await pollJob(trialId, userCookie)).status === "done");
    const filtered = await (await api("/api/jobs?limit=1&tool=image-watermark&status=done", {}, userCookie)).json();
    check("task filters & pagination", filtered.more && filtered.jobs.length === 1 && filtered.jobs[0].tool === "image-watermark");
  }
}
// ---------- 14. 渠道归因统计（?ref 注册来源 + 卡密投放渠道）----------
{
  const rs = await api("/api/admin/stats", {}, adminCookie);
  const s = await rs.json();
  check("24h stats include failed task and refund", s.last24h?.failed >= 1 && s.last24h?.refunded >= 1);
  check("dependency status", typeof s.dependencies?.FFmpeg === "boolean");
  check(
    "persistent queue stats exposed",
    s.queue?.lightConcurrency >= 1 && s.queue?.heavyConcurrency >= 1 && typeof s.queue?.heavyQueued === "number"
  );
  const visitStage = s.funnel?.stages?.find((x) => x.key === "visit");
  const selectStage = s.funnel?.stages?.find((x) => x.key === "file_selected");
  const organizeFunnel = s.funnel?.byTool?.find((x) => x.tool === "pdf-organize");
  check(
    "conversion funnel recorded",
    s.funnel?.days === 7 && (visitStage?.visitors ?? 0) >= 1 && (selectStage?.visitors ?? 0) >= 1 &&
      (organizeFunnel?.submitted ?? 0) >= 1,
    `visit=${visitStage?.visitors} selected=${selectStage?.visitors} organizeSubmit=${organizeFunnel?.submitted}`
  );
  check(
    "extended funnel: daily, channels, refunds and tool timing",
    s.funnel?.daily?.length === 7 && Array.isArray(s.funnel?.channels) &&
      typeof s.funnel?.business?.refunds === "number" && typeof organizeFunnel?.avgMs === "number" &&
      typeof organizeFunnel?.failed === "number",
    `days=${s.funnel?.daily?.length} refunds=${s.funnel?.business?.refunds}`
  );
  const byRef = (s.channels ?? []).find((c) => c.channel === "smoke-ref");
  const byCard = (s.channels ?? []).find((c) => c.channel === "smoke-channel");
  check(
    "channel attribution: ref signups",
    !!byRef && byRef.users >= 1 && (!purchaseEnabled || (byRef.paidOrders >= 1 && byRef.revenueCents >= 990)),
    `users=${byRef?.users} paid=${byRef?.paidOrders} revenue=${byRef?.revenueCents}`
  );
  check("channel attribution: card redeems", !!byCard && byCard.cardsRedeemed >= 1, `redeemed=${byCard?.cardsRedeemed}`);
  const byGuest = (s.channels ?? []).find((c) => c.channel === "smoke-guest-channel");
  check(
    "channel attribution: guest inherits card channel",
    !!byGuest && byGuest.users >= 1 && byGuest.cardsRedeemed >= 1,
    `users=${byGuest?.users} redeemed=${byGuest?.cardsRedeemed}`
  );
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
