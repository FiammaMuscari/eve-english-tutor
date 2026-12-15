/**
 * A fair line for making voice clips when several learners talk at once. The first sentence of
 * every reply goes before anyone's second one, so nobody waits behind someone else's long reply:
 * each learner hears Flamingo start in about the same time. Clips of a reply the learner
 * interrupted leave the line without being made.
 */

interface Job {
  index: number; // which sentence of its reply (0 = the first)
  seq: number; // arrival order, for ties
  run: () => Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
  signal?: AbortSignal;
}

export function fairQueue(slots: () => number = () => 1) {
  const waiting: Job[] = [];
  let running = 0;
  let seq = 0;

  function next() {
    while (running < Math.max(1, slots()) && waiting.length) {
      let best = 0;
      for (let i = 1; i < waiting.length; i++) {
        const a = waiting[i]!;
        const b = waiting[best]!;
        if (a.index < b.index || (a.index === b.index && a.seq < b.seq)) best = i;
      }
      const job = waiting.splice(best, 1)[0]!;
      if (job.signal?.aborted) {
        job.reject(job.signal.reason ?? new Error("cancelled"));
        continue;
      }
      running++;
      job
        .run()
        .then(job.resolve, job.reject)
        .finally(() => {
          running--;
          next();
        });
    }
  }

  return {
    /** Runs `run` when its turn comes. `index`: the sentence's place in its reply. */
    add<T>(index: number, run: () => Promise<T>, signal?: AbortSignal): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        const job: Job = { index, seq: seq++, run, resolve: resolve as (v: unknown) => void, reject, signal };
        waiting.push(job);
        signal?.addEventListener(
          "abort",
          () => {
            const at = waiting.indexOf(job);
            if (at >= 0) {
              waiting.splice(at, 1);
              reject(signal.reason ?? new Error("cancelled"));
            }
          },
          { once: true },
        );
        next();
      });
    },
    get waiting() {
      return waiting.length;
    },
  };
}
