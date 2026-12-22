// 社区免费版冒烟测试：公开页面 → 管理员登录 → 邮箱登录 → 分片上传 → 免费任务 → 下载 → 删除。
// 用法：先以 EMAIL_PROVIDER=mock 启动服务，再执行 npm run smoke。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";

const BASE = process.env.SMOKE_BASE || "http://127.0.0.1:3111";
const ADMIN_PASSWORD = process.env.SMOKE_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD || "admin123";
const results = [];

function check(name, ok, extra = "") {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? `  ${extra}` : ""}`);
  if (!ok) process.exitCode = 1;
}

function cookieFrom(response) {
  return (response.headers.getSetCookie?.() || []).map((value) => value.split(";")[0]).join("; ");
}

async function api(pathname, init = {}, cookie = "") {
  const headers = new Headers(init.headers || {});
  if (cookie) headers.set("cookie", cookie);
  if (typeof init.body === "string" && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  return fetch(BASE + pathname, { ...init, headers });
}

async function json(response) {
  return response.json().catch(() => ({}));
}

async function pollJob(jobId, cookie, timeoutMs = 90_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const response = await api(`/api/jobs/${jobId}`, {}, cookie);
    if (!response.ok) continue;
    const job = await response.json();
    if (job.status === "done" || job.status === "failed") return job;
  }
  throw new Error("任务轮询超时");
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "easybox-smoke-"));
try {
  const home = await api("/");
  const homeHtml = await home.text();
  check("home renders", home.ok, `status=${home.status}`);
  check("home presents free mode", homeHtml.includes("全部工具均可免费使用") && !homeHtml.includes("卡密兑换"));

  for (const [pathname, marker] of [
    ["/about", "免费、透明、可自行部署"],
    ["/privacy", "easysir10@qq.com"],
    ["/terms", "AGPL-3.0-only"],
  ]) {
    const response = await api(pathname);
    check(`${pathname} renders`, response.ok && (await response.text()).includes(marker), `status=${response.status}`);
  }

  const recharge = await api("/recharge", { redirect: "manual" });
  check("recharge route redirects", recharge.status >= 300 && recharge.status < 400, `status=${recharge.status}`);

  for (const pathname of ["/api/pay/orders", "/api/pay/orders/demo", "/api/admin/keys", "/api/admin/orders"]) {
    const response = await api(pathname);
    check(`legacy endpoint disabled: ${pathname}`, response.status === 404, `status=${response.status}`);
  }

  const card = await api("/api/auth/card", {
    method: "POST",
    body: JSON.stringify({ key: "EB-TEST-TEST-TEST" }),
  });
  check("card redemption disabled", card.status === 404, `status=${card.status}`);

  const adminLogin = await api("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ username: process.env.ADMIN_USERNAME || "admin", password: ADMIN_PASSWORD }),
  });
  const adminData = await json(adminLogin);
  check("admin login", adminLogin.ok && adminData.user?.role === "admin", `status=${adminLogin.status}`);
  const adminCookie = cookieFrom(adminLogin);
  check("admin stats available", (await api("/api/admin/stats", {}, adminCookie)).ok);

  const email = `smoke_${Date.now().toString(36)}@qq.com`;
  const testIp = `198.51.100.${(Date.now() % 200) + 1}`;
  const emailHeaders = { "x-forwarded-for": testIp };
  const sent = await api("/api/auth/email/send", {
    method: "POST",
    headers: emailHeaders,
    body: JSON.stringify({ email }),
  });
  const sentData = await json(sent);
  check("mock email code sent", sent.ok && /^\d{6}$/.test(sentData.devCode || ""), `status=${sent.status}`);

  const login = await api("/api/auth/email", {
    method: "POST",
    headers: emailHeaders,
    body: JSON.stringify({ email, code: sentData.devCode }),
  });
  const loginData = await json(login);
  const userCookie = cookieFrom(login);
  check("email auto-register and login", login.ok && loginData.created === true && !!userCookie);

  const imagePath = path.join(tmp, "smoke.png");
  await sharp({ create: { width: 32, height: 32, channels: 3, background: { r: 24, g: 128, b: 220 } } })
    .png()
    .toFile(imagePath);
  const image = new File([fs.readFileSync(imagePath)], "smoke.png", { type: "image/png" });

  const initResponse = await api("/api/uploads", {
    method: "POST",
    body: JSON.stringify({
      tool: "image-compress",
      filename: image.name,
      size: image.size,
      fileCount: 1,
      totalBytes: image.size,
    }),
  }, userCookie);
  const upload = await json(initResponse);
  check("chunk upload initialized", initResponse.ok && !!upload.id, `status=${initResponse.status}`);

  const chunks = Math.ceil(image.size / upload.chunkSize);
  for (let index = 0; index < chunks; index++) {
    const body = await image.slice(index * upload.chunkSize, Math.min(image.size, (index + 1) * upload.chunkSize)).arrayBuffer();
    const put = await api(`/api/uploads/${upload.id}/chunks/${index}`, {
      method: "PUT",
      headers: { "content-type": "application/octet-stream" },
      body,
    }, userCookie);
    check(`chunk ${index + 1}/${chunks} uploaded`, put.ok, `status=${put.status}`);
  }

  const form = new FormData();
  form.set("tool", "image-compress");
  form.set("params", "{}");
  form.set("uploadIds", JSON.stringify([upload.id]));
  const submitted = await api("/api/jobs", { method: "POST", body: form }, userCookie);
  const submittedData = await json(submitted);
  check("free job submitted", submitted.ok && !!submittedData.jobId, `status=${submitted.status}`);

  const job = submittedData.jobId ? await pollJob(submittedData.jobId, userCookie) : null;
  check("free job completed", job?.status === "done", job?.error || "");
  check("free job cost is zero", job?.cost === 0, `cost=${job?.cost}`);
  check("free job returned output", Array.isArray(job?.outputs) && job.outputs.length > 0);

  if (job?.outputs?.[0]) {
    const download = await api(`/api/files/${job.id}/${encodeURIComponent(job.outputs[0].name)}`, {}, userCookie);
    const bytes = Buffer.from(await download.arrayBuffer());
    check("result downloadable", download.ok && bytes.length > 0, `${bytes.length}B`);
  }

  if (job?.id) {
    const removed = await api(`/api/jobs/${job.id}`, { method: "DELETE" }, userCookie);
    check("task files removable", removed.ok, `status=${removed.status}`);
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

const failed = results.filter((item) => !item.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) process.exitCode = 1;
