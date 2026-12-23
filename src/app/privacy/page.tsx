import Link from "next/link";
import { SITE, SITE_URL } from "@/lib/site";

export const metadata = {
  title: "隐私政策",
  alternates: { canonical: `${SITE_URL}/privacy` },
};

const UPDATED = "2026 年 12 月 22 日";

export default function PrivacyPage() {
  return (
    <article className="mx-auto max-w-4xl space-y-8 rounded-2xl border border-slate-200/80 bg-white p-7 sm:p-10">
      <header>
        <p className="text-[13px] font-medium text-sky-700">法律与隐私</p>
        <h1 className="mt-2 text-[28px] font-bold tracking-[-0.025em] text-slate-900">隐私政策</h1>
        <p className="mt-2 text-[13px] text-slate-400">更新日期：{UPDATED}</p>
        <p className="mt-4 text-[14px] leading-7 text-slate-600">
          本政策说明 {SITE.name}（公开运营者：{SITE.operator}，以下简称“本站”）在提供免费文件处理服务时如何处理个人信息和用户上传的文件。
        </p>
      </header>

      <section>
        <h2 className="text-[18px] font-semibold text-slate-900">一、我们处理哪些信息</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-3 pr-4 font-medium">信息类型</th>
                <th className="py-3 pr-4 font-medium">处理目的</th>
                <th className="py-3 font-medium">保存规则</th>
              </tr>
            </thead>
            <tbody className="align-top text-slate-600">
              <tr className="border-b border-slate-100">
                <td className="py-3 pr-4 font-medium text-slate-800">上传文件、分片、预览、缩略图和处理结果</td>
                <td className="py-3 pr-4">执行压缩、转换、识别、抠图等用户主动提交的任务，并进行结果质量检查。</td>
                <td className="py-3">任务结束后约 24 小时自动清理，受巡检影响会有短暂延迟；异常孤立文件最长 48 小时。用户可立即手动删除。</td>
              </tr>
              <tr className="border-b border-slate-100">
                <td className="py-3 pr-4 font-medium text-slate-800">邮箱、账号标识、密码哈希、登录验证码</td>
                <td className="py-3 pr-4">创建和登录账号、保存任务记录、找回账号和保障账号安全。</td>
                <td className="py-3">账号存续期间保存；验证码短期有效，过期记录自动清理。密码仅保存不可逆哈希。</td>
              </tr>
              <tr className="border-b border-slate-100">
                <td className="py-3 pr-4 font-medium text-slate-800">IP 地址、试用账号标识、限流计数</td>
                <td className="py-3 pr-4">识别异常批量请求、执行免费额度、防止滥用和保护服务稳定性。</td>
                <td className="py-3">限流计数保存在服务进程内并在窗口结束后失效；注册或试用时关联的 IP 记录随账号或安全审计需要保存。</td>
              </tr>
              <tr className="border-b border-slate-100">
                <td className="py-3 pr-4 font-medium text-slate-800">任务元数据、文件名、状态、错误信息和处理耗时</td>
                <td className="py-3 pr-4">展示任务中心、重试、删除、故障排查和统计服务成功率。</td>
                <td className="py-3">随任务和账号记录保存；文件列表在删除文件后清空。</td>
              </tr>
              <tr className="border-b border-slate-100">
                <td className="py-3 pr-4 font-medium text-slate-800">访客标识、来源渠道、页面和工具使用事件</td>
                <td className="py-3 pr-4">了解工具使用情况、定位故障、改进功能和统计一般来源。</td>
                <td className="py-3">行为事件默认保留 180 天；不将文件内容写入统计事件。</td>
              </tr>
              <tr>
                <td className="py-3 pr-4 font-medium text-slate-800">反馈内容及主动填写的联系方式</td>
                <td className="py-3 pr-4">核实问题、回复用户和改进产品。</td>
                <td className="py-3">在处理反馈和后续争议所需期间保存；用户可申请删除。</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-[18px] font-semibold text-slate-900">二、文件内容和第三方 AI</h2>
        <p className="text-[14px] leading-7 text-slate-600">
          上传文件仅用于执行用户请求的处理。本站不会将文件用于训练模型、出售或公开展示，也不会安排人员浏览文件内容；只有用户主动申请人工排障并明确授权时，处理人员才查看与问题有关的必要内容。
        </p>
        <p className="text-[14px] leading-7 text-slate-600">
          OCR、图片抠图、证件照和字幕识别使用部署在本站服务器上的本地程序与模型，不调用第三方生成式 AI 接口。文件可能包含他人个人信息或敏感个人信息，上传者应确认自己有权提交并处理这些内容。
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-[18px] font-semibold text-slate-900">三、Cookie 和本地存储</h2>
        <p className="text-[14px] leading-7 text-slate-600">
          本站使用必要的会话 Cookie 保持登录状态，使用访客标识和来源标识进行产品使用统计与问题排查，并在浏览器本地保存最近使用的工具、收藏和上传续传信息。本站不使用第三方广告 Cookie，不进行跨站广告画像。清除浏览器数据可能导致需要重新登录或丢失本地续传进度。
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-[18px] font-semibold text-slate-900">四、受托处理与信息共享</h2>
        <p className="text-[14px] leading-7 text-slate-600">
          本站可能使用云服务器与存储、数据库、网络防护和邮件发送服务完成基础设施运行。当前账号验证邮件通过 QQ 邮箱 SMTP 服务发送，邮件服务会接触收件邮箱和验证码内容。
        </p>
        <p className="text-[14px] leading-7 text-slate-600">
          本站不会出售个人信息。除提供服务所必需的基础设施处理、取得用户同意或法律法规另有要求外，不向无关第三方提供个人信息。当前版本不提供站内支付；如历史上存在订单、卡密兑换或点数流水，仅为售后、对账、争议处理和法定义务保存。
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-[18px] font-semibold text-slate-900">五、用户权利</h2>
        <p className="text-[14px] leading-7 text-slate-600">
          用户可以在任务中心删除已完成任务的文件，可以通过账号设置修改密码。如需查询、更正、复制、删除个人信息，撤回可选授权，注销账号或获取处理说明，请发送邮件至
          <a className="mx-1 font-medium text-sky-700 hover:underline" href={`mailto:${SITE.contactEmail}`}>{SITE.contactEmail}</a>。
          本站会在核实身份后处理，一般在 15 个工作日内答复。删除文件内容不会自动删除任务元数据、历史订单或依法需要保留的记录；注销账号时会删除或匿名化不属法定留存范围的信息。
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-[18px] font-semibold text-slate-900">六、保存期限与安全</h2>
        <p className="text-[14px] leading-7 text-slate-600">
          本站按最小必要原则处理信息，使用 HTTPS、密码哈希、访问控制、日志脱敏和定期清理等措施保护数据。互联网环境不存在绝对安全，发现安全事件后本站会采取止损、调查和必要通知措施。请勿上传与处理目的无关的身份证号、银行卡号、密码、密钥或其他敏感信息。
        </p>
        <p className="text-[14px] leading-7 text-slate-600">
          本站不面向不满 14 周岁的未成年人作为主要服务对象，也不会有意收集其个人信息。发现误收集时会尽快删除。若你使用本站处理他人文件，应确保已经取得合法授权。
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-[18px] font-semibold text-slate-900">七、政策更新与联系</h2>
        <p className="text-[14px] leading-7 text-slate-600">
          功能、第三方服务或法律要求变化时，本站可能更新本政策并在本页标明日期。重大变化会通过站内显著方式提示。
        </p>
        <p className="text-[14px] leading-7 text-slate-600">
          公开运营者：{SITE.operator} · 联系邮箱：
          <a className="font-medium text-sky-700 hover:underline" href={`mailto:${SITE.contactEmail}`}>{SITE.contactEmail}</a>
        </p>
      </section>

      <footer className="flex flex-wrap gap-5 border-t border-slate-100 pt-6 text-[13.5px] font-medium text-sky-700">
        <Link href="/terms" className="hover:underline">服务条款</Link>
        <Link href="/about" className="hover:underline">关于项目</Link>
        <Link href="/" className="hover:underline">返回工具列表</Link>
      </footer>
    </article>
  );
}
