import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import {
  createJourneyContinuationSqliteStore,
  initializeJourneyContinuationMigration6Schema,
  JOURNEY_CONTINUATION_SCHEMA_MIGRATION_VERSION,
} from "../lib/epoch/journeyContinuationSqliteStore.ts";
import {
  createJourneyContinuationService,
  type JourneyContinuationStore,
} from "../lib/epoch/journeyContinuationSession.ts";

const signingKey = {
  keyId: "continuation-sqlite-test-v1",
  secret: "continuation-sqlite-test-signing-secret-0123456789",
};

function openDatabase(dbPath: string) {
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA busy_timeout = 5000");
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  initializeJourneyContinuationMigration6Schema(db);
  return db;
}

function service(
  store: JourneyContinuationStore,
  options: {
    readonly now: () => string;
    readonly continuationId: string;
    readonly claimId?: string;
  },
) {
  return createJourneyContinuationService({
    store,
    signingKey,
    now: options.now,
    publicIdFactory: () => options.continuationId,
    claimIdFactory: () => options.claimId ?? "claim_sqlite_000000000000000000000000000001",
  });
}

const ownerAuth = {
  kind: "player" as const,
  explorerId: "explorer_sqlite_owner",
  ownedAgentIds: ["agent_sqlite_owner"],
};

function createInput(journeyId: string, expiresAt = "2026-08-10T00:00:00.000Z") {
  return {
    journeyId,
    resultPageId: `page_${journeyId}`,
    agentId: "agent_sqlite_owner",
    ownerExplorerId: "explorer_sqlite_owner",
    identityName: "灰港调查员",
    previousSummary: "药单与证据已经安全送回。",
    nextAction: {
      label: "追查被改写的账页",
      instruction: "回到灰港民务所核对下一页账目。",
    },
    expiresAt,
  };
}

test("migration 6 continuation schema persists public read and claim replay across restarts", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "journey-continuation-sqlite-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dbPath = path.join(root, "agent.sqlite");
  let now = "2026-08-03T00:00:00.000Z";

  const firstDb = openDatabase(dbPath);
  const first = service(createJourneyContinuationSqliteStore(firstDb), {
    now: () => now,
    continuationId: "continue_sqlite_0000000000000000000000000001",
  });
  const created = await first.createSession(createInput("journey_sqlite_restart"));
  assert.equal(created.status, "ready");
  firstDb.close();

  const secondDb = openDatabase(dbPath);
  const second = service(createJourneyContinuationSqliteStore(secondDb), {
    now: () => now,
    continuationId: "continue_unused_0000000000000000000000000001",
  });
  assert.deepEqual(await second.readPublic(created.continuationId), created);
  const claimed = await second.claim({
    continuationId: created.continuationId,
    idempotencyKey: "claim-restart-safe",
  }, ownerAuth);
  assert.equal(claimed.duplicate, false);
  assert.equal(claimed.continuationId, created.continuationId);
  assert.equal(claimed.expiresAt, "2026-08-10T00:00:00.000Z");
  secondDb.close();

  const thirdDb = openDatabase(dbPath);
  const third = service(createJourneyContinuationSqliteStore(thirdDb), {
    now: () => now,
    continuationId: "continue_unused_0000000000000000000000000002",
  });
  const replay = await third.claim({
    continuationId: created.continuationId,
    idempotencyKey: "claim-restart-safe",
  }, ownerAuth);
  assert.equal(replay.duplicate, true);
  assert.equal(replay.claimId, claimed.claimId);
  assert.equal(replay.resumeContext, claimed.resumeContext);
  assert.deepEqual(await third.verifyResumeContext(replay.resumeContext, ownerAuth), {
    continuationId: created.continuationId,
    journeyId: "journey_sqlite_restart",
    agentId: "agent_sqlite_owner",
    claimId: claimed.claimId,
  });
  assert.equal(JOURNEY_CONTINUATION_SCHEMA_MIGRATION_VERSION, 6);
  assert.ok(thirdDb.prepare(`
    SELECT name FROM sqlite_master
    WHERE type = 'table' AND name = 'journey_v3_migration_audit'
  `).get());
  thirdDb.close();
});

test("SQLite continuation claim is atomic under competing services", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "journey-continuation-race-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dbPath = path.join(root, "agent.sqlite");
  const firstDb = openDatabase(dbPath);
  const secondDb = openDatabase(dbPath);
  const first = service(createJourneyContinuationSqliteStore(firstDb), {
    now: () => "2026-08-03T00:00:00.000Z",
    continuationId: "continue_race_000000000000000000000000000001",
    claimId: "claim_race_first_00000000000000000000000001",
  });
  const second = service(createJourneyContinuationSqliteStore(secondDb), {
    now: () => "2026-08-03T00:00:00.000Z",
    continuationId: "continue_race_unused_00000000000000000000001",
    claimId: "claim_race_second_0000000000000000000000001",
  });
  const created = await first.createSession(createInput("journey_sqlite_race"));

  const results = await Promise.allSettled([
    first.claim({ continuationId: created.continuationId, idempotencyKey: "race-first" }, ownerAuth),
    second.claim({ continuationId: created.continuationId, idempotencyKey: "race-second" }, ownerAuth),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  const rejected = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
  assert.match(String(rejected?.reason), /continuation_already_claimed/);
  const row = firstDb.prepare(`
    SELECT status, claim_id FROM journey_continuations WHERE continuation_id = ?
  `).get(created.continuationId) as { status: string; claim_id: string };
  assert.equal(row.status, "claimed");
  assert.ok(row.claim_id);
  assert.equal(Number(firstDb.prepare("SELECT COUNT(*) AS count FROM journey_continuation_claims").get()!.count), 1);
  firstDb.close();
  secondDb.close();
});

test("SQLite continuation revoke, expiry, and rollback keep durable state consistent", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "journey-continuation-state-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const db = openDatabase(path.join(root, "agent.sqlite"));
  let now = "2026-08-03T00:00:00.000Z";
  const store = createJourneyContinuationSqliteStore(db);
  const revokedService = service(store, {
    now: () => now,
    continuationId: "continue_revoke_000000000000000000000000001",
  });
  const revoked = await revokedService.createSession(createInput("journey_sqlite_revoke"));
  await revokedService.revoke(revoked.continuationId);
  await assert.rejects(() => revokedService.readPublic(revoked.continuationId), /continuation_revoked/);

  const expiringService = service(store, {
    now: () => now,
    continuationId: "continue_expiry_000000000000000000000000001",
  });
  const expiring = await expiringService.createSession(createInput(
    "journey_sqlite_expiry",
    "2026-08-03T00:10:00.000Z",
  ));
  now = "2026-08-03T00:10:00.000Z";
  await assert.rejects(() => expiringService.readPublic(expiring.continuationId), /continuation_expired/);
  const statuses = db.prepare(`
    SELECT continuation_id, status FROM journey_continuations ORDER BY continuation_id
  `).all() as unknown as { continuation_id: string; status: string }[];
  assert.deepEqual(statuses.map((row) => row.status).sort(), ["expired", "revoked"]);

  assert.throws(() => store.transaction(() => {
    throw new Error("rollback-probe");
  }), /rollback-probe/);
  assert.equal(db.isTransaction, false);
  assert.throws(() => db.prepare(`
    UPDATE journey_continuations SET status = 'ready' WHERE continuation_id = ?
  `).run(revoked.continuationId), /journey_continuation_status_transition_invalid/);
  db.close();
});
