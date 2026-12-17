import crypto from "crypto";
import nodemailer from "nodemailer";
import { SITE } from "./site";

/**
 * 邮箱验证码渠道抽象：EMAIL_PROVIDER 切换（mock / smtp）。
 * mock = 开发/冒烟用，验证码打印到服务端日志并由接口直接返回（devCode）。
 * smtp = QQ/163 等个人邮箱的 SMTP 发信（授权码登录），零费用，每日有发送上限。
 */
export type EmailProvider = {
  id: string;
  sendCode(to: string, code: string): Promise<void>;
};

/** 验证码有效期（分钟）：邮件文案与站内校验共用同一个值 */
export const EMAIL_CODE_TTL_MINUTES = 5;

/** 邮箱即账号：统一小写；长度限制与 users.username 列宽（255）对齐 */
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return email.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

/**
 * 一次性邮箱域名黑名单（防小号批量薅注册赠送；非常见域名也天然受 IP 限流约束）。
 * 另外拒绝 + 子地址（Gmail 等的 user+tag 无限别名）。
 */
const DISPOSABLE_DOMAINS = new Set([
  "10minutemail.com", "20minutemail.com", "33mail.com", "bccto.me", "burnermail.io",
  "dispostable.com", "fakeinbox.com", "getairmail.com", "getnada.com", "gmail.co.in",
  "guerrillamail.com", "guerrillamail.net", "guerrillamailblock.com", "linshiyouxiang.net",
  "maildrop.cc", "mailinator.com", "mailnesia.com", "moakt.com", "mohmal.com",
  "sharklasers.com", "shitmail.me", "spam4.me", "temp-mail.org", "tempmail.dev",
  "tempmailo.com", "throwawaymail.com", "trashmail.com", "yopmail.com", "yopmail.net",
]);

export function checkEmailAllowed(email: string): string | null {
  const domain = email.split("@")[1] ?? "";
  if (DISPOSABLE_DOMAINS.has(domain)) {
    return "请使用常用邮箱（QQ / 163 / Gmail / Outlook 等）注册";
  }
  if (email.split("@")[0]?.includes("+")) {
    return "邮箱地址不能包含 + 号";
  }
  return null;
}

type SmtpConfig = {
  host: string;
  port: number;
  user: string;
  pass: string;
};

function smtpConfig(): SmtpConfig {
  const conf = {
    host: (process.env.EMAIL_SMTP_HOST ?? "").trim(),
    port: Number(process.env.EMAIL_SMTP_PORT || 465),
    user: (process.env.EMAIL_SMTP_USER ?? "").trim(),
    pass: (process.env.EMAIL_SMTP_PASS ?? "").trim(),
  };
  if (!conf.host || !conf.user || !conf.pass) {
    throw new Error("邮件服务未配置：缺少 EMAIL_SMTP_HOST / EMAIL_SMTP_USER / EMAIL_SMTP_PASS");
  }
  return conf;
}

let transporter: ReturnType<typeof nodemailer.createTransport> | null = null;

async function sendViaSmtp(to: string, code: string): Promise<void> {
  const conf = smtpConfig();
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: conf.host,
      port: conf.port,
      secure: conf.port === 465,
      auth: { user: conf.user, pass: conf.pass },
    });
  }
  const name = SITE.name;
  await transporter.sendMail({
    from: `"${name}" <${conf.user}>`,
    to,
    subject: `【${name}】登录验证码 ${code}`,
    text: `您的验证码为 ${code}，${EMAIL_CODE_TTL_MINUTES} 分钟内有效。如非本人操作，请忽略本邮件。`,
    html: `<div style="max-width:520px;margin:0 auto;font-family:system-ui,-apple-system,'PingFang SC','Microsoft YaHei',sans-serif;color:#1e293b">
<p style="font-size:14px;color:#64748b">您正在登录 ${name}，验证码为：</p>
<p style="margin:18px 0;font-size:32px;font-weight:700;letter-spacing:8px;color:#0284c7">${code}</p>
<p style="font-size:13px;color:#64748b">${EMAIL_CODE_TTL_MINUTES} 分钟内有效。如非本人操作，请忽略本邮件。</p>
</div>`,
  });
}

const mockProvider: EmailProvider = {
  id: "mock",
  async sendCode(to, code) {
    console.log(`【mock 邮件】${to} 验证码 ${code}（${EMAIL_CODE_TTL_MINUTES} 分钟内有效，仅用于开发测试）`);
  },
};

const smtpProvider: EmailProvider = {
  id: "smtp",
  sendCode: (to, code) => sendViaSmtp(to, code),
};

export function getEmailProvider(): EmailProvider {
  const id = (process.env.EMAIL_PROVIDER || "mock").trim().toLowerCase();
  switch (id) {
    case "mock":
      return mockProvider;
    case "smtp":
      return smtpProvider;
    default:
      console.warn(`未知 EMAIL_PROVIDER "${id}"，回退到 mock 渠道`);
      return mockProvider;
  }
}

export function isMockEmail(): boolean {
  return getEmailProvider().id === "mock";
}

export function generateEmailCode(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}
