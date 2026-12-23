import type { Run } from "./api/client";
import type { Feedback } from "./api/review";

export interface QueueItem {
  runId: string;
  /** Why it is ahead of the sample: the reason given with a "wrong" label. */
  marked: { source: Feedback["source"]; reason: string | null } | null;
}

/** Runs marked wrong first, then the answered runs given, in random order. */
export function buildQueue(
  wrong: Feedback[],
  labelled: Feedback[],
  runs: Run[],
  random: () => number = Math.random,
): QueueItem[] {
  const done = new Set(labelled.map((f) => f.run_id));
  const marked = new Map<string, QueueItem>();
  for (const f of wrong) {
    if (done.has(f.run_id) || marked.has(f.run_id)) continue;
    marked.set(f.run_id, { runId: f.run_id, marked: { source: f.source, reason: f.reason } });
  }
  const sample = runs
    .filter((run) => !done.has(run.run_id) && !marked.has(run.run_id))
    .map((run) => ({ key: random(), item: { runId: run.run_id, marked: null } }))
    .sort((a, b) => a.key - b.key)
    .map(({ item }) => item);
  return [...marked.values(), ...sample];
}
