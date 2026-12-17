import { SITE } from "@/lib/site";
import { TOOLS } from "@/lib/pricing";
import ToolGrid from "@/components/ToolGrid";

export default function Home() {
  const active = TOOLS.filter((t) => t.enabled);
  const future = TOOLS.filter((t) => !t.enabled);
  return (
    <div className="space-y-10">
      <section className="rounded-2xl bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-bold sm:text-3xl">
          {SITE.name} · 一站式在线工具
        </h1>
        <p className="mt-2 text-gray-500">{SITE.description}</p>
        <ol className="mt-5 grid gap-2 text-sm text-gray-600 sm:grid-cols-3">
          <li className="rounded-lg bg-gray-50 p-3">
            <b className="text-amber-600">1</b> · 闲鱼拍下商品，自动发货获得卡密
          </li>
          <li className="rounded-lg bg-gray-50 p-3">
            <b className="text-amber-600">2</b> · 右上角输入卡密激活点数
          </li>
          <li className="rounded-lg bg-gray-50 p-3">
            <b className="text-amber-600">3</b> · 挑工具使用，按次扣点，失败自动退点
          </li>
        </ol>
      </section>

      <section>
        <h2 className="mb-4 text-lg font-semibold">全部工具</h2>
        <ToolGrid tools={active} />
      </section>

      {future.length > 0 && (
        <section>
          <h2 className="mb-4 text-lg font-semibold">即将上线</h2>
          <ToolGrid tools={future} />
        </section>
      )}
    </div>
  );
}
