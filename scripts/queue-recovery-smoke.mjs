// 可选故障恢复测试：需要运行中的 Docker 容器与 mock 邮箱验证码测试环境。
// 用法：SMOKE_BASE=http://127.0.0.1:3112 SMOKE_DOCKER_CONTAINER=easybox-codex-1222a node scripts/queue-recovery-smoke.mjs
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ffmpegStatic from "ffmpeg-static";

const BASE = process.env.SMOKE_BASE || "http://127.0.0.1:3112";
const CONTAINER = process.env.SMOKE_DOCKER_CONTAINER;
if (!CONTAINER) {
  console.log("SKIP  queue recovery（设置 SMOKE_DOCKER_CONTAINER 后运行）");
  process.exit(0);
}

function assert(ok, message) {
  if (!ok) throw new Error(message);
  console.log(`PASS  ${message}`);
}

async function request(pathname, init = {}, cookie = "") {
  const headers = { ...(init.headers || {}) };
  if (cookie) headers.cookie = cookie;
  if (typeof init.body === "string") headers["content-type"] = "application/json";
  return fetch(BASE + pathname, { ...init, headers });
}

async function waitHealth() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return;
    } catch {
      // 容器重启期间连接被拒绝属于预期。
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("服务重启后未恢复健康");
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "easybox-queue-"));
try {
  const video = path.join(tmp, "long.mp4");
  const gen = spawnSync(ffmpegStatic, [
    "-hide_banner", "-loglevel", "error", "-y",
    "-f", "lavfi", "-i", "testsrc2=d=20:s=1280x720:r=30",
    "-c:v", "libx264", "-preset", "ultrafast", "-crf", "8",
    "-pix_fmt", "yuv420p", video,
  ], { encoding: "utf8" });
  if (gen.status !== 0 || !fs.existsSync(video)) {
    throw new Error(`生成测试视频失败：${gen.stderr?.slice(0, 200)}`);
  }

  const email = `queue_${Date.now().toString(36)}@qq.com`;
  const sent = await request("/api/auth/email/send", { method: "POST", body: JSON.stringify({ email }) });
  const sentData = await sent.json();
  assert(sent.ok && /^\d{6}$/.test(sentData.devCode || ""), "mock 邮箱验证码可用");
  const login = await request("/api/auth/email", {
    method: "POST",
    body: JSON.stringify({ email, code: sentData.devCode }),
  });
  const userCookie = (login.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
  const meBefore = await (await request("/api/auth/me", {}, userCookie)).json();
  assert(login.ok && !!userCookie && (meBefore.user?.points ?? 0) >= 2, "测试账号已就绪");

  const fd = new FormData();
  fd.set("tool", "video-compress");
  fd.set("params", JSON.stringify({ mode: "target", targetMB: 5 }));
  fd.append("files", new File([fs.readFileSync(video)], "long.mp4"));
  const submit = await request("/api/jobs", { method: "POST", body: fd }, userCookie);
  const submitted = await submit.json();
  assert(submit.ok && !!submitted.jobId, "重型任务已提交");

  let processing = false;
  for (let i = 0; i < 30; i++) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    const state = await (await request(`/api/jobs/${submitted.jobId}`, {}, userCookie)).json();
    if (state.status === "processing") {
      processing = true;
      break;
    }
    if (state.status === "done" || state.status === "failed") break;
  }
  assert(processing, "任务已进入 processing");

  // 直接 SIGKILL 模拟服务器断电/重启，随后恢复容器。
  const killed = spawnSync("docker", ["kill", CONTAINER], { encoding: "utf8", timeout: 30000 });
  assert(killed.status === 0, "处理中容器已强制终止");
  const started = spawnSync("docker", ["start", CONTAINER], { encoding: "utf8", timeout: 30000 });
  assert(started.status === 0, "容器已重新启动");
  await waitHealth();

  let final = null;
  for (let i = 0; i < 180; i++) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const state = await (await request(`/api/jobs/${submitted.jobId}`, {}, userCookie)).json();
    if (state.status === "done" || state.status === "failed") {
      final = state;
      break;
    }
  }
  assert(final?.status === "done", `重启后任务续跑完成（${final?.status || "timeout"} ${final?.error || ""}）`);
  const meAfter = await (await request("/api/auth/me", {}, userCookie)).json();
  const expected = meBefore.user.points - final.cost + (final.bonus ?? 0);
  assert(meAfter.user.points === expected, "续跑不会重复扣费或误退款");
  assert(final.outputs?.[0]?.size <= 5 * 1024 * 1024, "续跑输出不超过目标大小");
  const download = await request(`/api/files/${final.id}/${encodeURIComponent(final.outputs[0].name)}`, {}, userCookie);
  const buf = Buffer.from(await download.arrayBuffer());
  assert(download.ok && buf.subarray(4, 8).toString() === "ftyp", "续跑结果可正常下载且为 MP4");
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
