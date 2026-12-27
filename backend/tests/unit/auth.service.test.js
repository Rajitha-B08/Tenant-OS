import { test } from "node:test";
import assert from "node:assert/strict";

import {
  hashPassword,
  verifyPassword,
} from "../../src/services/auth.service.js";

test("hashPassword produces salted scrypt hash and verifies valid password", () => {
  const hash1 = hashPassword("CorrectHorseBatteryStaple!");
  const hash2 = hashPassword("CorrectHorseBatteryStaple!");

  assert.notEqual(hash1, hash2);
  assert.equal(hash1.includes("CorrectHorseBatteryStaple!"), false);
  assert.equal(verifyPassword("CorrectHorseBatteryStaple!", hash1), true);
  assert.equal(verifyPassword("WrongPassword123!", hash1), false);
});

test("hashPassword rejects weak passwords", () => {
  assert.throws(
    () => hashPassword("short"),
    (err) => err.statusCode === 400 && err.code === "WEAK_PASSWORD"
  );
});

test("verifyPassword rejects malformed or non-scrypt hashes", () => {
  assert.equal(verifyPassword("secret123456", "plaintext"), false);
  assert.equal(verifyPassword("secret123456", ""), false);
  assert.equal(verifyPassword("secret123456", null), false);
});
