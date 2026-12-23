import Link from "next/link";
import { SITE, SITE_URL } from "@/lib/site";

export const metadata = {
  title: "服务条款",
  alternates: { canonical: `${SITE_URL}/terms` },
};

const UPDATED = "2026 年 12 月 22 日";

export default function TermsPage() {
  return (
    <article className="mx-auto max-w-4xl space-y-8 rounded-2xl border border-slate-200/80 bg-white p-7 sm:p-10">
      <header>
        <p className="text-[13px] font-medium text-sky-700">法律与隐私</p>
        <h1 className="mt-2 text-[28px] font-bold tracking-[-0.025em] text-slate-900">服务条款</h1>
        <p className="mt-2 text-[13px] text-slate-400">更新日期：{UPDATED}</p>
        <p className="mt-4 text-[14px] leading-7 text-slate-600">
          欢迎使用 {SITE.name}。使用本站即表示你已阅读并同意本条款及
          <Link href="/privacy" className="font-medium text-sky-700 hover:underline">《隐私政策》</Link>。如不同意，请停止使用。
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="text-[18px] font-semibold text-slate-900">一、免费服务</h2>
        <p className="text-[14px] leading-7 text-slate-600">
          当前全部工具在免费额度内提供，本站不要求购买点数、会员或卡密，也没有站内收银台。免费额度用于控制算力和存储成本，不承诺无限次数、即时响应、永不中断或永久保留任何功能。
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-[18px] font-semibold text-slate-900">二、使用规则</h2>
        <p className="text-[14px] leading-7 text-slate-600">你不得利用本站上传、生成、传播或协助处理以下内容，也不得实施相关行为：</p>
        <ul className="list-disc space-y-1.5 pl-6 text-[14px] leading-7 text-slate-600">
          <li>违反法律法规、侵害他人知识产权、隐私权或其他合法权益的内容；</li>
          <li>未经授权获取、处理或泄露他人个人信息、商业秘密或受保护文件；</li>
          <li>恶意代码、攻击请求、自动化绕过额度、批量注册、压力测试或其他危害服务安全的行为；</li>
          <li>倒卖本站免费额度、冒充本站官方服务或误导他人认为你获得了官方授权。</li>
        </ul>
        <p className="text-[14px] leading-7 text-slate-600">
          发现异常使用、安全风险或资源滥用时，本站可以限制额度、暂停任务、删除违规内容或停止向相关账号提供服务。
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-[18px] font-semibold text-slate-900">三、用户文件与处理授权</h2>
        <p className="text-[14px] leading-7 text-slate-600">
          你保留对上传文件的合法权利。你仅授予本站为执行你所请求的文件处理、质量检查、结果下载、故障排查和文件清理所必需的处理权限。你应确保文件来源合法，并有权提交其中可能包含的他人个人信息。
        </p>
        <p className="text-[14px] leading-7 text-slate-600">
          文件保留规则见
          <Link href="/privacy" className="font-medium text-sky-700 hover:underline">《隐私政策》</Link>。任务完成或失败后约 24 小时会自动清理文件，但受定时巡检影响可能有短暂延迟；请在有效期内及时下载并自行保存原件和结果。
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-[18px] font-semibold text-slate-900">四、处理结果与人工核对</h2>
        <p className="text-[14px] leading-7 text-slate-600">
          压缩、格式转换、OCR、字幕识别、证件照和 AI 抠图等结果可能受文件质量、参数、模型能力和软件兼容性影响。本站会执行基本结果检查，但不对识别准确率、排版、报名审核、签证、考试、合同效力或任何特定用途作保证。涉及重要材料时，请保留原件并在提交前人工核对。
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-[18px] font-semibold text-slate-900">五、开源许可证</h2>
        <p className="text-[14px] leading-7 text-slate-600">
          本站程序以 AGPL-3.0-only 发布。源代码、修改和再分发适用
          <a href={`${SITE.sourceUrl}/blob/main/LICENSE`} target="_blank" rel="noreferrer" className="mx-1 font-medium text-sky-700 hover:underline">LICENSE</a>
          中的完整条款。第三方程序、模型、字体和依赖适用各自许可证。开源许可证与本服务条款相互独立；本条款不限制你依据适用许可证享有的权利。
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-[18px] font-semibold text-slate-900">六、服务变更、中断与责任</h2>
        <p className="text-[14px] leading-7 text-slate-600">
          本站可能因维护、升级、安全事件、资源成本、不可抗力或运营安排调整、暂停、终止部分或全部功能。免费服务按现状和可用情况提供，在法律允许范围内不对间接损失、数据丢失、业务中断或依赖处理结果作出的决定承担责任；法律不得排除或限制的责任不受影响。
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-[18px] font-semibold text-slate-900">七、反馈、投诉与争议</h2>
        <p className="text-[14px] leading-7 text-slate-600">
          如对服务、内容处理或账号有疑问，请通过
          <a className="mx-1 font-medium text-sky-700 hover:underline" href={`mailto:${SITE.contactEmail}`}>{SITE.contactEmail}</a>
          联系公开运营者 {SITE.operator}。因本站服务发生争议，双方应先友好协商；协商不成的，按中华人民共和国法律处理，并由运营者所在地有管辖权的法院管辖。
        </p>
      </section>

      <footer className="flex flex-wrap gap-5 border-t border-slate-100 pt-6 text-[13.5px] font-medium text-sky-700">
        <Link href="/privacy" className="hover:underline">隐私政策</Link>
        <Link href="/about" className="hover:underline">关于项目</Link>
        <Link href="/" className="hover:underline">返回工具列表</Link>
      </footer>
    </article>
  );
}
