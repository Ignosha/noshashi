export const workers = {
  scanner: "Research scanner", news: "Newsroom", outreach: "Outreach watcher", updater: "Updater",
  coder: "Coder", engineer: "Engineer", designer: "Designer", advisor: "Advisor", researcher: "Researcher", auto: "Auto"
};
export type Worker = keyof typeof workers;
export type Reading = {active: number; last?: number; failed?: boolean};
const readings = new Map<Worker, Reading>();
const listeners = new Set<() => void>();
export const observe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export function reading(key: Worker): Reading { return readings.get(key) ?? {active: 0}; }
export function begin(key: Worker) {
  readings.set(key, {...reading(key), active: reading(key).active + 1});
  listeners.forEach(fn => fn());
  return (success: boolean) => {
    readings.set(key, {active: Math.max(0, reading(key).active - 1), last: Date.now(), failed: !success});
    listeners.forEach(fn => fn());
  };
}
export async function watch<T>(key: Worker, action: () => Promise<T>): Promise<T> {
  const finish = begin(key);
  try { const result = await action(); finish(true); return result; }
  catch (e) { finish(false); throw e; }
}
