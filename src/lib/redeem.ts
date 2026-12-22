export async function submitCard(key: string) {
  const post = (transfer: boolean) => fetch("/api/auth/card", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(transfer ? { "X-Transfer-Trial": "yes" } : {}) },
    body: JSON.stringify({ key: key.trim() }),
  });
  const response = await post(false);
  if (response.status !== 409 || !(await response.clone().json()).confirmTransfer) return response;
  if (!window.confirm("找回这张卡密的临时账号？本次试用近 24 小时的免费任务和预览将转入该账号，之后持卡人也可查看。")) return response;
  return post(true);
}
