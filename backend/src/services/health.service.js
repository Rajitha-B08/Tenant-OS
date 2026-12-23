// Dependencies (MongoDB on Day 5, Redis later) register a check here.
const checks = new Map();

export const registerReadinessCheck = (name, checkFn) => {
  checks.set(name, checkFn);
};

export const unregisterReadinessCheck = (name) => {
  checks.delete(name);
};

const withTimeout = (promise, ms) => {
  let timer;

  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), ms);
  });

  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

export const runReadinessChecks = async (timeoutMs = 2000) => {
  const results = {};
  let ready = true;

  await Promise.all(
    [...checks.entries()].map(async ([name, checkFn]) => {
      const start = Date.now();

      try {
        await withTimeout(Promise.resolve().then(checkFn), timeoutMs);
        results[name] = { status: "up", durationMs: Date.now() - start };
      } catch {
        // Only report "down", never the error details
        ready = false;
        results[name] = { status: "down", durationMs: Date.now() - start };
      }
    })
  );

  return { ready, checks: results };
};
