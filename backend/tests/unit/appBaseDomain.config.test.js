import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

// Loads the real config file in a separate process, so each test can use its
// own environment variables.
const ENV_URL = new URL("../../src/config/env.js", import.meta.url).href;

const loadConfig = (extraEnv) =>
  spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `const { config } = await import(${JSON.stringify(ENV_URL)});
       console.log(config.appBaseDomain);`,
    ],
    {
      env: { ...process.env, NODE_ENV: "development", ...extraEnv },
      encoding: "utf8",
    }
  );

test("the base domain defaults to localhost outside production", () => {
  const result = loadConfig({ APP_BASE_DOMAIN: "" });

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), "localhost");
});

test("a configured base domain is read and normalised", () => {
  const result = loadConfig({ APP_BASE_DOMAIN: " Tenantos.LOCAL " });

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), "tenantos.local");
});

test("an invalid base domain stops the app at startup", () => {
  for (const value of ["http://tenantos.local", "tenantos.local:5050", "127.0.0.1", "a b"]) {
    const result = loadConfig({ APP_BASE_DOMAIN: value });

    assert.notEqual(result.status, 0, `"${value}" should stop startup`);
    assert.match(result.stderr, /Invalid APP_BASE_DOMAIN/);
  }
});

test("production requires a base domain", () => {
  const result = loadConfig({
    NODE_ENV: "production",
    APP_BASE_DOMAIN: "",
    MASTER_MONGODB_URI: "mongodb://127.0.0.1:27017/example",
    JWT_SECRET: "s".repeat(40),
  });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /APP_BASE_DOMAIN is required/);
});
