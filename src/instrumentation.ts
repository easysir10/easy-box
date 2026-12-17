export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { initStore, recoverJobs } = await import("./lib/store");
  await initStore();
  const recovered = await recoverJobs();
  if (recovered > 0) console.log(`recovered ${recovered} interrupted jobs`);
  const { startCleanup } = await import("./lib/cleanup");
  startCleanup();
}
