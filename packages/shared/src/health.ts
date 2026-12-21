export type CheckResult = { ok: boolean; checks: Record<string, 'up' | 'down'> };

/** Runs every check in parallel. A check that throws or exceeds the timeout counts as down. */
export async function checkDependencies(
  checks: Record<string, () => Promise<unknown>>,
  timeoutMs = 2000,
): Promise<CheckResult> {
  const entries = await Promise.all(
    Object.entries(checks).map(async ([name, check]) => {
      let timer: NodeJS.Timeout | undefined;
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
      });
      try {
        await Promise.race([check(), timeout]);
        return [name, 'up'] as const;
      } catch {
        return [name, 'down'] as const;
      } finally {
        clearTimeout(timer);
      }
    }),
  );
  return { ok: entries.every(([, s]) => s === 'up'), checks: Object.fromEntries(entries) };
}
