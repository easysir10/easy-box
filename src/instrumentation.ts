export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const g = globalThis as unknown as { __tbRuntimeInit?: Promise<void> };
  if (g.__tbRuntimeInit) {
    await g.__tbRuntimeInit;
    return;
  }
  g.__tbRuntimeInit = (async () => {
    const { initStore, recoverJobs } = await import("./lib/store");
    await initStore();
    const recovered = await recoverJobs();
    if (recovered.requeued > 0 || recovered.failed > 0) {
      console.log(`job recovery: requeued=${recovered.requeued} failed=${recovered.failed}`);
    }
    const { startJobWorker } = await import("./lib/queue");
    startJobWorker();
    const { startCleanup } = await import("./lib/cleanup");
    startCleanup();
  })().catch((e) => {
    g.__tbRuntimeInit = undefined;
    throw e;
  });
  await g.__tbRuntimeInit;
}
