import Link from "next/link";
import { SITE, SITE_URL } from "@/lib/site";
import { TOOLS } from "@/lib/pricing";

export const metadata = {
  title: "关于项目",
  alternates: { canonical: `${SITE_URL}/about` },
};

export default function AboutPage() {
  const enabled = TOOLS.filter((tool) => tool.enabled).length;

  return (
    <article className="mx-auto max-w-3xl space-y-8 rounded-2xl border border-slate-200/80 bg-white p-7 sm:p-10">
      <header>
        <p className="text-[13px] font-medium text-sky-700">关于 {SITE.name}</p>
        <h1 className="mt-2 text-[28px] font-bold tracking-[-0.025em] text-slate-900">免费、透明、可自行部署的在线工具箱</h1>
        <p className="mt-4 text-[15px] leading-7 text-slate-600">
          {SITE.name} 将常用文件处理能力放在浏览器中，当前提供 {enabled} 项工具。无需安装软件，也无需购买点数或兑换卡密。
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="text-[18px] font-semibold text-slate-900">为什么免费</h2>
        <p className="text-[14px] leading-7 text-slate-600">
          项目源代码以 AGPL-3.0 许可证开放，希望让常见文件处理需求更容易完成，也让其他人可以审查、部署和改进实现。当前站内不接受付款，不售卖点数或会员。
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-[18px] font-semibold text-slate-900">免费额度与资源保护</h2>
        <p className="text-[14px] leading-7 text-slate-600">
          免费使用不等于无限量使用。所有任务都受每日免费额度限制，视频、字幕、OCR、Office 转换和 AI 工具等重任务还有更严格的独立额度。额度用于防止自动脚本耗尽服务器资源，不提供付费绕过。
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-[18px] font-semibold text-slate-900">文件如何处理</h2>
        <p className="text-[14px] leading-7 text-slate-600">
          文件仅用于执行你提交的处理任务。OCR、抠图和字幕识别使用部署在服务器上的本地模型，不会把文件发送给第三方生成式 AI 服务。任务文件会自动清理，也可以在任务中心立即删除。
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-[18px] font-semibold text-slate-900">源码与联系</h2>
        <p className="text-[14px] leading-7 text-slate-600">
          源码仓库：
          <a className="ml-1 font-medium text-sky-700 hover:underline" href={SITE.sourceUrl} target="_blank" rel="noreferrer">
            {SITE.sourceUrl}
          </a>
        </p>
        <p className="text-[14px] leading-7 text-slate-600">
          公开运营者：{SITE.operator} · 联系邮箱：
          <a className="font-medium text-sky-700 hover:underline" href={`mailto:${SITE.contactEmail}`}>
            {SITE.contactEmail}
          </a>
        </p>
      </section>

      <footer className="flex flex-wrap gap-5 border-t border-slate-100 pt-6 text-[13.5px] font-medium text-sky-700">
        <Link href="/privacy" className="hover:underline">隐私政策</Link>
        <Link href="/terms" className="hover:underline">服务条款</Link>
        <Link href="/" className="hover:underline">返回工具列表</Link>
      </footer>
    </article>
  );
}
