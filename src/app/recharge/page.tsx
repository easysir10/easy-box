import Link from "next/link";
import {
  getFirstRechargeBonusPoints,
  getSignupBonusPoints,
  getXianyuKeyword,
} from "@/lib/store";
import { ONLINE_PURCHASE_ENABLED } from "@/lib/pricing";
import RechargeClient from "@/components/RechargeClient";

export const dynamic = "force-dynamic";

export const metadata = { title: ONLINE_PURCHASE_ENABLED ? "充值点数" : "卡密兑换" };

export default async function RechargePage() {
  const [signupBonus, firstRechargeBonus, xianyuKeyword] = await Promise.all([
    getSignupBonusPoints(),
    getFirstRechargeBonusPoints(),
    getXianyuKeyword(),
  ]);
  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[24px] font-bold tracking-[-0.02em] text-slate-900">
            {ONLINE_PURCHASE_ENABLED ? "充值点数" : "兑换卡密"}
          </h1>
          <p className="mt-1.5 text-[14px] text-slate-500">
            {ONLINE_PURCHASE_ENABLED
              ? "在线购买或兑换闲鱼卡密，点数长期有效，全站工具通用"
              : "闲鱼购买卡密后在此兑换，点数长期有效，全站工具通用"}
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex h-9 items-center self-start rounded-lg border border-slate-200 bg-white px-3.5 text-[13px] font-medium text-slate-600 transition hover:border-sky-300 hover:text-sky-700"
        >
          返回工具列表
        </Link>
      </div>
      <RechargeClient
        signupBonus={signupBonus}
        firstRechargeBonus={firstRechargeBonus}
        xianyuKeyword={xianyuKeyword}
      />
    </div>
  );
}
