/**
 * 支付渠道抽象。
 * 当前内置 mock（站内模拟收银台），完整走「下单 → 收银台 → 支付回调 → 上点」流程；
 * 接入真实渠道（易支付 / 支付宝当面付 / 微信 Native 等）时：
 * 1. 在这里实现新的 PayProvider；
 * 2. getPayProvider 按 PAY_PROVIDER 环境变量返回；
 * 3. 回调通知路由里用 verifyNotify 验签后调用 markOrderPaid（已幂等）。
 */

export type PayOrderInput = {
  orderNo: string;
  amountCents: number;
  points: number;
  subject: string;
};

export type PayOrderResult = {
  /** 用户跳转的收银台地址 */
  payUrl: string;
  /** 部分渠道需要展示的二维码内容等，mock 用不到 */
  extra?: Record<string, string>;
};

export type NotifyResult = { orderNo: string; tradeNo: string } | null;

export interface PayProvider {
  readonly id: string;
  /** 创建支付，返回收银台跳转地址 */
  createPayment(order: PayOrderInput): Promise<PayOrderResult>;
  /** 校验渠道回调请求；不合法返回 null */
  verifyNotify(req: Request): Promise<NotifyResult>;
}

class MockProvider implements PayProvider {
  readonly id = "mock";

  async createPayment(order: PayOrderInput): Promise<PayOrderResult> {
    return { payUrl: `/pay/${order.orderNo}` };
  }

  async verifyNotify(_req: Request): Promise<NotifyResult> {
    // mock 无回调签名；真实渠道在这里校验签名/金额
    return null;
  }
}

const providers: Record<string, PayProvider> = {
  mock: new MockProvider(),
};

export function getPayProvider(): PayProvider {
  const id = process.env.PAY_PROVIDER || "mock";
  return providers[id] ?? providers.mock!;
}
