import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import {
  JOURNEY_CONTINUATION_SIGNING_KEY_ENV_VAR,
  JOURNEY_CONTINUATION_SIGNING_KEY_FILE_ENV_VAR,
  JOURNEY_CONTINUATION_SIGNING_KEY_ID_ENV_VAR,
  journeyContinuationSigningKeyDiagnostic,
  journeyContinuationSigningKeyFromEnv,
} from "../lib/journeyContinuationSigningKey.ts";

const fixedSecret = "fixed-continuation-signing-secret-0123456789";

test("continuation signing config is stable and its diagnostic never contains the secret", () => {
  const first = journeyContinuationSigningKeyFromEnv({
    [JOURNEY_CONTINUATION_SIGNING_KEY_ENV_VAR]: fixedSecret,
  });
  const second = journeyContinuationSigningKeyFromEnv({
    [JOURNEY_CONTINUATION_SIGNING_KEY_ENV_VAR]: fixedSecret,
  });
  assert.deepEqual(second, first);
  assert.match(first.keyId, /^jcs-[0-9a-f]{64}$/u);
  const diagnostic = journeyContinuationSigningKeyDiagnostic(first);
  assert.deepEqual(diagnostic, {
    component: "journey_continuation_signing",
    status: "ready",
    keyId: first.keyId,
    source: "inline",
  });
  assert.doesNotMatch(JSON.stringify(diagnostic), new RegExp(fixedSecret, "u"));
});

test("continuation signing config reads a stable secret file and validates an explicit key id", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "journey-continuation-key-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const secretPath = path.join(root, "continuation-secret.txt");
  await writeFile(secretPath, `${fixedSecret}\n`, { encoding: "utf8", mode: 0o600 });

  const config = journeyContinuationSigningKeyFromEnv({
    [JOURNEY_CONTINUATION_SIGNING_KEY_FILE_ENV_VAR]: secretPath,
    [JOURNEY_CONTINUATION_SIGNING_KEY_ID_ENV_VAR]: "journey-continuation-2026-08",
  });
  assert.equal(config.secret, fixedSecret);
  assert.equal(config.keyId, "journey-continuation-2026-08");
  assert.equal(config.source, "file");
});

test("persistent continuation startup fails without one explicit valid key source", () => {
  assert.throws(
    () => journeyContinuationSigningKeyFromEnv({}),
    /journey_continuation_signing_key_required/,
  );
  assert.throws(
    () => journeyContinuationSigningKeyFromEnv({
      [JOURNEY_CONTINUATION_SIGNING_KEY_ENV_VAR]: "too-short",
    }),
    /journey_continuation_signing_key_invalid/,
  );
  assert.throws(
    () => journeyContinuationSigningKeyFromEnv({
      [JOURNEY_CONTINUATION_SIGNING_KEY_ENV_VAR]: fixedSecret,
      [JOURNEY_CONTINUATION_SIGNING_KEY_FILE_ENV_VAR]: "/not/readable",
    }),
    /journey_continuation_signing_key_source_ambiguous/,
  );
  assert.throws(
    () => journeyContinuationSigningKeyFromEnv({
      [JOURNEY_CONTINUATION_SIGNING_KEY_FILE_ENV_VAR]: "/not/readable",
    }),
    /journey_continuation_signing_key_file_unreadable/,
  );
});
