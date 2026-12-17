import crypto from "crypto";

/**
 * 短信验证码渠道抽象：与 PAY_PROVIDER 一样通过 SMS_PROVIDER 环境变量切换。
 * mock = 开发/冒烟用，验证码打印到服务端日志并由接口直接返回（devCode），生产环境必须切到真实渠道。
 * aliyun = 阿里云号码认证服务（dypnsapi）的短信验证码：使用控制台赠送签名 + 赠送模板（数字模板 Code）。
 */
export type SmsProvider = {
  id: string;
  sendCode(phone: string, code: string): Promise<void>;
};

/** 验证码有效期（分钟）：短信模板的 ${min} 变量与站内校验共用同一个值 */
export const SMS_CODE_TTL_MINUTES = 5;

const mockProvider: SmsProvider = {
  id: "mock",
  async sendCode(phone, code) {
    console.log(`【mock 短信】${phone} 验证码 ${code}（5 分钟内有效，仅用于开发测试）`);
  },
};

type AliyunSmsConfig = {
  accessKeyId: string;
  accessKeySecret: string;
  signName: string;
  templateCode: string;
};

function aliyunConfig(): AliyunSmsConfig {
  const conf = {
    accessKeyId: (process.env.ALIYUN_SMS_ACCESS_KEY_ID ?? "").trim(),
    accessKeySecret: (process.env.ALIYUN_SMS_ACCESS_KEY_SECRET ?? "").trim(),
    signName: (process.env.ALIYUN_SMS_SIGN_NAME ?? "").trim(),
    templateCode: (process.env.ALIYUN_SMS_TEMPLATE_CODE ?? "").trim(),
  };
  if (!conf.accessKeyId || !conf.accessKeySecret || !conf.signName || !conf.templateCode) {
    throw new Error("短信服务未配置：缺少 ALIYUN_SMS_ACCESS_KEY_ID / ALIYUN_SMS_ACCESS_KEY_SECRET / ALIYUN_SMS_SIGN_NAME / ALIYUN_SMS_TEMPLATE_CODE");
  }
  return conf;
}

/** 阿里云 POP RPC 签名规则：特殊字符替换 + 按参数名排序拼接 */
function popPercentEncode(s: string): string {
  return encodeURIComponent(s).replace(/\+/g, "%20").replace(/\*/g, "%2A").replace(/%7E/g, "~");
}

/**
 * 阿里云号码认证服务（dypnsapi）SendSmsVerifyCode：验证码由本站生成后经 TemplateParam 直接下发，
 * 校验仍走本站 sms_codes 表（与 mock 渠道共用同一套限流与防暴力试码逻辑）。
 * 签名/模板使用号码认证控制台的赠送签名与赠送模板（如 100001），两者必须配套。
 */
async function sendAliyunSms(conf: AliyunSmsConfig, phone: string, code: string): Promise<void> {
  const params: Record<string, string> = {
    AccessKeyId: conf.accessKeyId,
    Action: "SendSmsVerifyCode",
    Format: "JSON",
    PhoneNumber: phone,
    RegionId: "cn-hangzhou",
    SignName: conf.signName,
    SignatureMethod: "HMAC-SHA1",
    SignatureNonce: crypto.randomUUID(),
    SignatureVersion: "1.0",
    TemplateCode: conf.templateCode,
    TemplateParam: JSON.stringify({ code, min: SMS_CODE_TTL_MINUTES }),
    Timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    Version: "2017-05-25",
  };
  const canonical = Object.keys(params)
    .sort()
    .map((k) => `${popPercentEncode(k)}=${popPercentEncode(params[k]!)}`)
    .join("&");
  const stringToSign = `GET&${popPercentEncode("/")}&${popPercentEncode(canonical)}`;
  const signature = crypto
    .createHmac("sha1", `${conf.accessKeySecret}&`)
    .update(stringToSign)
    .digest("base64");
  const url = `https://dypnsapi.aliyuncs.com/?Signature=${popPercentEncode(signature)}&${canonical}`;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`阿里云短信请求失败（HTTP ${res.status}）`);
  const data = (await res.json()) as { Code?: string; Message?: string };
  if (data.Code !== "OK") {
    throw new Error(`阿里云短信发送失败：${data.Code ?? "Unknown"} ${data.Message ?? ""}`.trim());
  }
}

function aliyunProvider(): SmsProvider {
  return { id: "aliyun", sendCode: (phone, code) => sendAliyunSms(aliyunConfig(), phone, code) };
}

export function getSmsProvider(): SmsProvider {
  const id = (process.env.SMS_PROVIDER || "mock").trim().toLowerCase();
  switch (id) {
    case "mock":
      return mockProvider;
    case "aliyun":
      return aliyunProvider();
    default:
      console.warn(`未知 SMS_PROVIDER "${id}"，回退到 mock 渠道`);
      return mockProvider;
  }
}

export function isMockSms(): boolean {
  return getSmsProvider().id === "mock";
}

export function generateSmsCode(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}
