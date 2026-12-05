import type { DatabaseSync } from "node:sqlite";

import type {
  JourneyContinuationClaimResult,
  JourneyContinuationNextAction,
  JourneyContinuationStatus,
  JourneyContinuationStore,
  JourneyContinuationStoreTransaction,
  StoredJourneyContinuation,
  StoredJourneyContinuationClaim,
} from "./journeyContinuationSession.ts";

export const JOURNEY_CONTINUATION_SCHEMA_MIGRATION_VERSION = 6 as const;

interface ContinuationRow {
  readonly continuation_id: string;
  readonly journey_id: string;
  readonly result_page_id: string;
  readonly agent_id: string;
  readonly owner_explorer_id: string;
  readonly public_context_json: string;
  readonly status: string;
  readonly created_at: string;
  readonly expires_at: string;
  readonly claimed_at: string | null;
  readonly claim_id: string | null;
  readonly claim_idempotency_key: string | null;
  readonly claim_subject_hash: string | null;
  readonly signed_resume_context: string | null;
  readonly revoked_at: string | null;
}

interface ClaimRow {
  readonly idempotency_key: string;
  readonly continuation_id: string;
  readonly subject_hash: string;
  readonly result_json: string;
}

function continuationError(code: string): never {
  throw new Error(code);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function requiredText(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) {
    continuationError(`continuation_store_${field}_invalid`);
  }
  return value;
}

function optionalText(value: string | null): string | undefined {
  return value === null ? undefined : requiredText(value, "optional_text");
}

function status(value: unknown): JourneyContinuationStatus {
  if (value !== "ready" && value !== "claimed" && value !== "expired" && value !== "revoked") {
    continuationError("continuation_store_status_invalid");
  }
  return value;
}

function parsedJson(value: string, field: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    continuationError(`continuation_store_${field}_invalid`);
  }
}

function nextAction(value: unknown): JourneyContinuationNextAction {
  if (!isRecord(value)) continuationError("continuation_store_public_context_invalid");
  return Object.freeze({
    label: requiredText(value.label, "next_action"),
    instruction: requiredText(value.instruction, "next_action"),
  });
}

function continuationFromRow(row: ContinuationRow | undefined): StoredJourneyContinuation | undefined {
  if (!row) return undefined;
  const context = parsedJson(row.public_context_json, "public_context");
  if (!isRecord(context)) continuationError("continuation_store_public_context_invalid");
  return Object.freeze({
    continuationId: requiredText(row.continuation_id, "continuation_id"),
    journeyId: requiredText(row.journey_id, "journey_id"),
    resultPageId: requiredText(row.result_page_id, "result_page_id"),
    agentId: requiredText(row.agent_id, "agent_id"),
    ownerExplorerId: requiredText(row.owner_explorer_id, "owner_explorer_id"),
    identityName: requiredText(context.identityName, "identity_name"),
    previousSummary: requiredText(context.previousSummary, "previous_summary"),
    nextAction: nextAction(context.nextAction),
    status: status(row.status),
    createdAt: requiredText(row.created_at, "created_at"),
    expiresAt: requiredText(row.expires_at, "expires_at"),
    ...(optionalText(row.claimed_at) ? { claimedAt: optionalText(row.claimed_at) } : {}),
    ...(optionalText(row.claim_id) ? { claimId: optionalText(row.claim_id) } : {}),
    ...(optionalText(row.claim_idempotency_key)
      ? { claimIdempotencyKey: optionalText(row.claim_idempotency_key) }
      : {}),
    ...(optionalText(row.claim_subject_hash) ? { claimSubjectHash: optionalText(row.claim_subject_hash) } : {}),
    ...(optionalText(row.signed_resume_context)
      ? { signedResumeContext: optionalText(row.signed_resume_context) }
      : {}),
    ...(optionalText(row.revoked_at) ? { revokedAt: optionalText(row.revoked_at) } : {}),
  });
}

function claimResult(value: unknown): JourneyContinuationClaimResult {
  if (!isRecord(value) || !isRecord(value.nextAction)) {
    continuationError("continuation_store_claim_result_invalid");
  }
  return Object.freeze({
    claimId: requiredText(value.claimId, "claim_id"),
    continuationId: requiredText(value.continuationId, "continuation_id"),
    journeyId: requiredText(value.journeyId, "journey_id"),
    agentId: requiredText(value.agentId, "agent_id"),
    identityName: requiredText(value.identityName, "identity_name"),
    previousSummary: requiredText(value.previousSummary, "previous_summary"),
    nextAction: nextAction(value.nextAction),
    resumeContext: requiredText(value.resumeContext, "resume_context"),
    expiresAt: requiredText(value.expiresAt, "expires_at"),
    duplicate: value.duplicate === true,
  });
}

function claimFromRow(row: ClaimRow | undefined): StoredJourneyContinuationClaim | undefined {
  if (!row) return undefined;
  return Object.freeze({
    continuationId: requiredText(row.continuation_id, "continuation_id"),
    subjectHash: requiredText(row.subject_hash, "claim_subject_hash"),
    result: claimResult(parsedJson(row.result_json, "claim_result")),
  });
}

function publicContextJson(record: StoredJourneyContinuation): string {
  return JSON.stringify({
    identityName: record.identityName,
    previousSummary: record.previousSummary,
    nextAction: record.nextAction,
  });
}

/**
 * Idempotent schema component owned by migration 6. The later V2 data rewrite
 * runs in the same numbered migration and can safely call this again.
 */
export function initializeJourneyContinuationMigration6Schema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS journey_continuations (
      continuation_id TEXT PRIMARY KEY,
      journey_id TEXT NOT NULL UNIQUE,
      result_page_id TEXT NOT NULL UNIQUE,
      agent_id TEXT NOT NULL,
      owner_explorer_id TEXT NOT NULL,
      public_context_json TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('ready', 'claimed', 'expired', 'revoked')),
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      claimed_at TEXT,
      claim_id TEXT,
      claim_idempotency_key TEXT,
      claim_subject_hash TEXT,
      signed_resume_context TEXT,
      revoked_at TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_journey_continuations_claim_id
      ON journey_continuations(claim_id) WHERE claim_id IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_journey_continuations_claim_key
      ON journey_continuations(claim_idempotency_key) WHERE claim_idempotency_key IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_journey_continuations_owner_agent
      ON journey_continuations(owner_explorer_id, agent_id);
    CREATE INDEX IF NOT EXISTS idx_journey_continuations_status_expiry
      ON journey_continuations(status, expires_at);

    CREATE TABLE IF NOT EXISTS journey_continuation_claims (
      idempotency_key TEXT PRIMARY KEY,
      continuation_id TEXT NOT NULL REFERENCES journey_continuations(continuation_id),
      subject_hash TEXT NOT NULL,
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS journey_v3_migration_audit (
      subject_type TEXT NOT NULL CHECK(subject_type IN ('page', 'journey', 'continuation', 'migration')),
      subject_id TEXT NOT NULL,
      journey_id TEXT,
      status TEXT NOT NULL CHECK(status IN ('migrated', 'quarantined', 'terminated', 'created', 'completed')),
      reason TEXT NOT NULL,
      detail_json TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      PRIMARY KEY(subject_type, subject_id)
    );

    CREATE TRIGGER IF NOT EXISTS journey_continuations_private_binding_immutable
    BEFORE UPDATE ON journey_continuations
    WHEN OLD.continuation_id <> NEW.continuation_id
      OR OLD.journey_id <> NEW.journey_id
      OR OLD.result_page_id <> NEW.result_page_id
      OR OLD.agent_id <> NEW.agent_id
      OR OLD.owner_explorer_id <> NEW.owner_explorer_id
      OR OLD.public_context_json <> NEW.public_context_json
      OR OLD.created_at <> NEW.created_at
      OR OLD.expires_at <> NEW.expires_at
    BEGIN
      SELECT RAISE(ABORT, 'journey_continuation_binding_immutable');
    END;

    CREATE TRIGGER IF NOT EXISTS journey_continuations_status_transition
    BEFORE UPDATE OF status ON journey_continuations
    WHEN NOT (
      (OLD.status = 'ready' AND NEW.status IN ('ready', 'claimed', 'expired', 'revoked'))
      OR (OLD.status = 'claimed' AND NEW.status IN ('claimed', 'expired', 'revoked'))
      OR (OLD.status = 'expired' AND NEW.status IN ('expired', 'revoked'))
      OR (OLD.status = 'revoked' AND NEW.status = 'revoked')
    )
    BEGIN
      SELECT RAISE(ABORT, 'journey_continuation_status_transition_invalid');
    END;

    CREATE TRIGGER IF NOT EXISTS journey_continuations_no_delete
    BEFORE DELETE ON journey_continuations BEGIN
      SELECT RAISE(ABORT, 'journey_continuation_delete_forbidden');
    END;

    CREATE TRIGGER IF NOT EXISTS journey_continuation_claims_no_update
    BEFORE UPDATE ON journey_continuation_claims BEGIN
      SELECT RAISE(ABORT, 'journey_continuation_claim_immutable');
    END;

    CREATE TRIGGER IF NOT EXISTS journey_continuation_claims_no_delete
    BEFORE DELETE ON journey_continuation_claims BEGIN
      SELECT RAISE(ABORT, 'journey_continuation_claim_delete_forbidden');
    END;
  `);
}

export function createJourneyContinuationSqliteStore(db: DatabaseSync): JourneyContinuationStore {
  initializeJourneyContinuationMigration6Schema(db);
  let transactionSequence = 0;

  return {
    transaction<T>(operation: (transaction: JourneyContinuationStoreTransaction) => T): T {
      const savepoint = `journey_continuation_${++transactionSequence}`;
      const nested = db.isTransaction;
      db.exec(nested ? `SAVEPOINT ${savepoint}` : "BEGIN IMMEDIATE");
      try {
        const transaction: JourneyContinuationStoreTransaction = {
          get: (continuationId) => continuationFromRow(db.prepare(`
            SELECT continuation_id, journey_id, result_page_id, agent_id, owner_explorer_id,
              public_context_json, status, created_at, expires_at, claimed_at, claim_id,
              claim_idempotency_key, claim_subject_hash, signed_resume_context, revoked_at
            FROM journey_continuations
            WHERE continuation_id = ?
          `).get(continuationId) as ContinuationRow | undefined),
          getByJourneyId: (journeyId) => continuationFromRow(db.prepare(`
            SELECT continuation_id, journey_id, result_page_id, agent_id, owner_explorer_id,
              public_context_json, status, created_at, expires_at, claimed_at, claim_id,
              claim_idempotency_key, claim_subject_hash, signed_resume_context, revoked_at
            FROM journey_continuations
            WHERE journey_id = ?
          `).get(journeyId) as ContinuationRow | undefined),
          getClaim: (idempotencyKey) => claimFromRow(db.prepare(`
            SELECT idempotency_key, continuation_id, subject_hash, result_json
            FROM journey_continuation_claims
            WHERE idempotency_key = ?
          `).get(idempotencyKey) as ClaimRow | undefined),
          insert: (record) => {
            if (continuationFromRow(db.prepare(`
              SELECT continuation_id, journey_id, result_page_id, agent_id, owner_explorer_id,
                public_context_json, status, created_at, expires_at, claimed_at, claim_id,
                claim_idempotency_key, claim_subject_hash, signed_resume_context, revoked_at
              FROM journey_continuations WHERE continuation_id = ?
            `).get(record.continuationId) as ContinuationRow | undefined)) {
              continuationError("continuation_id_conflict");
            }
            if (db.prepare("SELECT continuation_id FROM journey_continuations WHERE journey_id = ?")
              .get(record.journeyId)) {
              continuationError("continuation_journey_conflict");
            }
            db.prepare(`
              INSERT INTO journey_continuations(
                continuation_id, journey_id, result_page_id, agent_id, owner_explorer_id,
                public_context_json, status, created_at, expires_at, claimed_at, claim_id,
                claim_idempotency_key, claim_subject_hash, signed_resume_context, revoked_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(
              record.continuationId,
              record.journeyId,
              record.resultPageId,
              record.agentId,
              record.ownerExplorerId,
              publicContextJson(record),
              record.status,
              record.createdAt,
              record.expiresAt,
              record.claimedAt ?? null,
              record.claimId ?? null,
              record.claimIdempotencyKey ?? null,
              record.claimSubjectHash ?? null,
              record.signedResumeContext ?? null,
              record.revokedAt ?? null,
            );
          },
          update: (record) => {
            const result = db.prepare(`
              UPDATE journey_continuations SET
                status = ?, claimed_at = ?, claim_id = ?, claim_idempotency_key = ?,
                claim_subject_hash = ?, signed_resume_context = ?, revoked_at = ?
              WHERE continuation_id = ?
            `).run(
              record.status,
              record.claimedAt ?? null,
              record.claimId ?? null,
              record.claimIdempotencyKey ?? null,
              record.claimSubjectHash ?? null,
              record.signedResumeContext ?? null,
              record.revokedAt ?? null,
              record.continuationId,
            );
            if (Number(result.changes) !== 1) continuationError("continuation_not_found");
          },
          saveClaim: (idempotencyKey, claim) => {
            db.prepare(`
              INSERT INTO journey_continuation_claims(
                idempotency_key, continuation_id, subject_hash, result_json, created_at
              ) VALUES (?, ?, ?, ?, ?)
            `).run(
              idempotencyKey,
              claim.continuationId,
              claim.subjectHash,
              JSON.stringify(claim.result),
              new Date().toISOString(),
            );
          },
        };
        const result = operation(transaction);
        db.exec(nested ? `RELEASE SAVEPOINT ${savepoint}` : "COMMIT");
        return result;
      } catch (error) {
        if (nested) {
          db.exec(`ROLLBACK TO SAVEPOINT ${savepoint}`);
          db.exec(`RELEASE SAVEPOINT ${savepoint}`);
        } else if (db.isTransaction) {
          db.exec("ROLLBACK");
        }
        throw error;
      }
    },
  };
}
