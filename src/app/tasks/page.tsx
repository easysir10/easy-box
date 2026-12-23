import type { Metadata } from "next";
import { SITE } from "@/lib/site";
import TaskCenter from "@/components/TaskCenter";

export const metadata: Metadata = {
  title: `任务中心 · ${SITE.name}`,
  description: "查看最近处理任务、下载结果或删除服务器文件",
  robots: { index: false, follow: false },
};

export default function TasksPage() {
  return <TaskCenter />;
}
