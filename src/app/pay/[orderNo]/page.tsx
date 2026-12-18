import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { ONLINE_PURCHASE_ENABLED } from "@/lib/pricing";
import { getPayProvider } from "@/lib/payment";
import { getOrder } from "@/lib/store";
import MockPayClient from "@/components/MockPayClient";

export const metadata = { title: "收银台" };

export default async function PayPage({ params }: { params: Promise<{ orderNo: string }> }) {
  const { orderNo } = await params;
  if (!ONLINE_PURCHASE_ENABLED) {
    redirect("/recharge");
  }
  const user = await currentUser();

  if (!user) {
    return (
      <CenterCard>
        <p className="text-[15px] font-medium text-slate-700">请先登录后查看订单</p>
        <Link
          href="/recharge"
          className="mt-5 inline-flex h-10 items-center rounded-xl bg-sky-500 px-5 text-[13.5px] font-semibold text-white transition hover:bg-sky-600"
        >
          返回充值页
        </Link>
      </CenterCard>
    );
  }

  const order = await getOrder(orderNo);
  if (!order || order.userId !== user.id) {
    return (
      <CenterCard>
        <p className="text-[15px] font-medium text-slate-700">订单不存在</p>
        <Link
          href="/recharge"
          className="mt-5 inline-flex h-10 items-center rounded-xl bg-sky-500 px-5 text-[13.5px] font-semibold text-white transition hover:bg-sky-600"
        >
          返回充值页
        </Link>
      </CenterCard>
    );
  }

  if (getPayProvider().id !== "mock") {
    return (
      <CenterCard>
        <p className="text-[15px] font-medium text-slate-700">当前支付渠道不支持站内收银台</p>
        <Link
          href="/recharge"
          className="mt-5 inline-flex h-10 items-center rounded-xl bg-sky-500 px-5 text-[13.5px] font-semibold text-white transition hover:bg-sky-600"
        >
          返回充值页
        </Link>
      </CenterCard>
    );
  }

  return (
    <MockPayClient
      order={{
        orderNo: order.orderNo,
        points: order.points,
        amountCents: order.amountCents,
        status: order.status,
        createdAt: order.createdAt,
      }}
      username={user.username}
    />
  );
}

function CenterCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-md rounded-2xl border border-slate-200/80 bg-white px-7 py-14 text-center">
      {children}
    </div>
  );
}
