import Link from "next/link";
import { getSignupBonusPoints } from "@/lib/store";
import RechargeClient from "@/components/RechargeClient";

export const dynamic = "force-dynamic";

export const metadata = { title: "充值点数" };

export default async function RechargePage() {
  const signupBonus = await getSignupBonusPoints();
  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[24px] font-bold tracking-[-0.02em] text-slate-900">充值点数</h1>
          <p className="mt-1.5 text-[14px] text-slate-500">
            在线购买或兑换闲鱼卡密，点数长期有效，全站工具通用
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex h-9 items-center self-start rounded-lg border border-slate-200 bg-white px-3.5 text-[13px] font-medium text-slate-600 transition hover:border-sky-300 hover:text-sky-700"
        >
          返回工具列表
        </Link>
      </div>
      <RechargeClient signupBonus={signupBonus} />
    </div>
  );
}
