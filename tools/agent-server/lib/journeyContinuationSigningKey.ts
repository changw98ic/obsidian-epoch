import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export const JOURNEY_CONTINUATION_SIGNING_KEY_ENV_VAR =
  "AGENT_SERVER_JOURNEY_CONTINUATION_SIGNING_KEY";
export const JOURNEY_CONTINUATION_SIGNING_KEY_FILE_ENV_VAR =
  "AGENT_SERVER_JOURNEY_CONTINUATION_SIGNING_KEY_FILE";
export const JOURNEY_CONTINUATION_SIGNING_KEY_ID_ENV_VAR =
  "AGENT_SERVER_JOURNEY_CONTINUATION_SIGNING_KEY_ID";

type EnvLike = Readonly<Record<string, string | undefined>>;

export interface JourneyContinuationSigningKeyConfig {
  readonly keyId: string;
  readonly secret: string;
  readonly source: "inline" | "file";
}

function signingError(code: string): never {
  throw new Error(code);
}

function keyIdFor(secret: string) {
  return `jcs-${createHash("sha256").update(secret).digest("hex")}`;
}

/**
 * Loads one stable deployment key. There is deliberately no process-random
 * fallback: a restarted SQLite deployment must still verify earlier claims.
 */
export function journeyContinuationSigningKeyFromEnv(
  env: EnvLike = process.env,
): JourneyContinuationSigningKeyConfig {
  const inline = env[JOURNEY_CONTINUATION_SIGNING_KEY_ENV_VAR]?.trim();
  const filePath = env[JOURNEY_CONTINUATION_SIGNING_KEY_FILE_ENV_VAR]?.trim();
  if (inline && filePath) signingError("journey_continuation_signing_key_source_ambiguous");
  let secret: string | undefined;
  let source: JourneyContinuationSigningKeyConfig["source"] | undefined;
  if (filePath) {
    try {
      secret = readFileSync(filePath, "utf8").trim();
      source = "file";
    } catch {
      signingError("journey_continuation_signing_key_file_unreadable");
    }
  } else if (inline) {
    secret = inline;
    source = "inline";
  }
  if (!secret || !source) signingError("journey_continuation_signing_key_required");
  const bytes = Buffer.byteLength(secret, "utf8");
  if (bytes < 32 || bytes > 4_096) signingError("journey_continuation_signing_key_invalid");
  const configuredKeyId = env[JOURNEY_CONTINUATION_SIGNING_KEY_ID_ENV_VAR]?.trim();
  if (configuredKeyId && !/^[A-Za-z0-9._-]{1,120}$/u.test(configuredKeyId)) {
    signingError("journey_continuation_signing_key_id_invalid");
  }
  return Object.freeze({
    keyId: configuredKeyId || keyIdFor(secret),
    secret,
    source,
  });
}

export function journeyContinuationSigningKeyDiagnostic(
  config: JourneyContinuationSigningKeyConfig,
): Readonly<Record<string, string>> {
  return Object.freeze({
    component: "journey_continuation_signing",
    status: "ready",
    keyId: config.keyId,
    source: config.source,
  });
}
