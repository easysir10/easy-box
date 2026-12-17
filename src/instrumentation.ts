export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { initStore, recoverJobs } = await import("./lib/store");
  initStore();
  recoverJobs();
  const { startCleanup } = await import("./lib/cleanup");
  startCleanup();
}
