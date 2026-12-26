export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startWeeklyUpdateScheduler } = await import("./lib/weekly-update");
  startWeeklyUpdateScheduler();
}
