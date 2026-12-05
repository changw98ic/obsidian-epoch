import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { access, mkdir, mkdtemp, rm } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { createEpochGameCore } from "../lib/epoch/gameCore.ts";
import {
  JOURNEY_ACTION_RESOLUTION_RULE_VERSION,
  type JourneyActionResolution,
} from "../lib/epoch/journeyActionResolutionRules.ts";
import {
  buildPersistedJourneyNarrative,
  buildServerJourneyEpisodeFacts,
} from "../lib/epoch/journeyNarrativeRules.ts";
import { buildFallbackJourneyTaskPlan } from "../lib/epoch/journeyGeneratedTaskRules.ts";
import { generateTaskPlanJourneySceneEpisodes } from "../lib/epoch/journeySceneRules.ts";
import {
  CANON_THRESHOLD_BPS,
  CONSEQUENCE_SCORE_POLICY_VERSION,
  SETTLEMENT_POLICY_VERSION,
} from "../lib/epoch/journeySettlementRules.ts";
import { createSequentialEpochIdFactory } from "../lib/epoch/protocol.ts";
import {
  resultPageShareTokenHash,
  stableResultPageJson,
} from "../lib/epoch/resultPageRuntimeRules.ts";
import { initializeJourneyContinuationMigration6Schema } from "../lib/epoch/journeyContinuationSqliteStore.ts";
import { migrateJourneyPublicResultSchema } from "../lib/journeyPublicResultMigration.ts";
import {
  appendSqliteEpochEventBatch,
  appendSqliteJsonl,
  createAgentSqlitePersistenceStores,
  journeyMigrationBackupPath,
} from "../lib/sqliteStore.ts";

const MIGRATION_NOW = "2026-08-03T08:00:00.000Z";
const GENERATED_AT = "2026-07-06T00:30:00.000Z";
const CONTINUATION_ID = "continue_migration_0000000000000000000000000001";

function withoutPlayerBrief(
  installation: ReturnType<typeof buildFallbackJourneyTaskPlan>,
): ReturnType<typeof buildFallbackJourneyTaskPlan> {
  const {
    hiddenTaskCommitment: _commitment,
    playerBrief: _playerBrief,
    ...unsigned
  } = installation.plan;
  const planHash = `sha256:${createHash("sha256")
    .update(stableResultPageJson(unsigned))
    .digest("hex")}` as const;
  const commitment = `sha256:${createHash("sha256")
    .update(`${installation.hiddenTaskSeal.nonce}:${planHash}:${stableResultPageJson(
      installation.hiddenTaskSeal.hiddenTask,
    )}`)
    .digest("hex")}` as const;
  return {
    plan: { ...unsigned, hiddenTaskCommitment: commitment } as ReturnType<
      typeof buildFallbackJourneyTaskPlan
    >["plan"],
    hiddenTaskSeal: {
      ...installation.hiddenTaskSeal,
      planHash,
      commitment,
    },
  };
}

function resolution(key: string, summary: string): JourneyActionResolution {
  return {
    ruleVersion: JOURNEY_ACTION_RESOLUTION_RULE_VERSION,
    authority: "server",
    decisionKeyId: `decision_migration_${key}`,
    inputHash: `sha256:${key.padEnd(64, "a").slice(0, 64)}`,
    outcome: "success",
    completionKind: "complete",
    score: 82,
    difficulty: 50,
    margin: 32,
    factors: {
      baseCompetence: 40,
      identity: 5,
      attributes: 6,
      resources: 4,
      equipment: 2,
      sceneSupport: 3,
      journeyPreparation: 4,
      condition: 0,
      goalAlignment: 2,
      deterministicVariance: 1,
    },
    summary,
  };
}

async function seedV2Database(
  dbPath: string,
  options: {
    readonly incomplete?: boolean;
    readonly missingPlayerBrief?: boolean;
  } = {},
) {
  const journeyId = "journey_migration_v2";
  const pageId = "page_migration_v2";
  const explorerId = "explorer_migration_owner";
  const core = createEpochGameCore({
    clock: () => new Date("2026-07-06T00:00:00.000Z"),
    idFactory: createSequentialEpochIdFactory("migration"),
  });
  const identityResult = core.issueIdentity({
    explorerId,
    identityName: "灰港迁移调查员",
  }, {
    actorExplorerId: explorerId,
    trustClass: "user_verified_web",
    idempotencyKey: "migration-v2-identity",
  });
  const identity = identityResult.value;
  const evidenceEventId = identityResult.events[0]!.eventId;
  const region = {
    id: "region_gray_harbor",
    type: "region" as const,
    label: "灰港",
    sourceFactIds: [evidenceEventId],
  };
  const availableWorldObjects = [region, {
    id: "workplace_gray_harbor",
    type: "workplace" as const,
    label: "灰港现场",
    regionId: region.id,
    sourceFactIds: [evidenceEventId],
  }];
  const generatedInstallation = buildFallbackJourneyTaskPlan({
    taskType: "探访灰港",
    scenarioMapId: region.id,
    availableWorldObjects,
  });
  const installation = options.missingPlayerBrief
    ? withoutPlayerBrief(generatedInstallation)
    : generatedInstallation;
  const scenePlan = generateTaskPlanJourneySceneEpisodes({
    plan: installation.plan,
    region,
    availableWorldObjects,
  });
  const episodes = scenePlan.episodes.map((sceneEpisode, index) => {
    const episodeId = `${journeyId}:episode:${index + 1}`;
    const objective = sceneEpisode.generatedTaskObjective;
    const action = objective?.actions[0];
    const outcomeSummary = action?.outcomeSummary
      ?? `你完成了“${sceneEpisode.title}”并带回可核对的现场结论。`;
    const serverFacts = buildServerJourneyEpisodeFacts({
      journeyId,
      episodeId,
      phase: sceneEpisode.phase ?? "main",
      title: sceneEpisode.title,
      agent: { id: identity.agentId, displayName: identity.identityName },
      worldObjectRefs: sceneEpisode.worldObjectRefs,
      action: {
        optionKey: action?.optionKey ?? `scene_${index + 1}`,
        optionLabel: action?.label ?? `${sceneEpisode.title}行动`,
        ...(action?.risk ? { risk: action.risk } : {}),
        ...(objective ? {
          taskObjectiveId: objective.objectiveId,
          completionKind: "complete" as const,
          resolution: resolution(String(index + 1), outcomeSummary),
        } : {}),
        outcomeSummary,
      },
      canonicalEventIds: [evidenceEventId],
    });
    return {
      ...sceneEpisode,
      episodeId,
      generatedTaskObjective: objective,
      sourceEventIds: [evidenceEventId],
      serverFacts,
      narrative: buildPersistedJourneyNarrative({ serverFacts }).value,
      settlement: {
        canonicalEventIds: [evidenceEventId],
        outcomeSummary,
        ...(objective ? {
          taskObjective: {
            objectiveId: objective.objectiveId,
            completionKind: "complete" as const,
          },
        } : {}),
      },
    };
  });
  if (options.incomplete) {
    const candidateIndex = episodes.findIndex((episode) => episode.generatedTaskObjective);
    assert.ok(candidateIndex >= 0);
    episodes.splice(candidateIndex, 1);
  }
  const worldCommit = {
    mode: "mirror" as const,
    status: "solidified" as const,
    completionTier: "优秀" as const,
    reason: "main_completed_and_above_threshold" as const,
    regionId: region.id,
    committedAtWorldTime: "2026-07-06T00:20:00.000Z",
    influenceDelta: 0,
    factionStandings: [],
    npcRelationships: [],
    commitEventId: evidenceEventId,
    sourceEventIds: [evidenceEventId],
    completionScoreBps: 9_000,
    canonThresholdBps: CANON_THRESHOLD_BPS,
    settlementPolicyVersion: SETTLEMENT_POLICY_VERSION,
    consequenceScorePolicyVersion: CONSEQUENCE_SCORE_POLICY_VERSION,
    settlementId: `settlement:${journeyId}:v${SETTLEMENT_POLICY_VERSION}`,
    consequenceScoreBreakdown: {
      resultScoreBps: 9_000,
      selfLossScoreBps: 0,
      collateralScoreBps: 0,
    },
  };
  const journey = {
    journeyId,
    correlationId: `journey:${journeyId}`,
    status: "settled",
    objective: installation.plan.primaryObjective,
    regionId: region.id,
    worldMode: "mirror",
    worldCommit,
    startedAtWorldTime: "2026-07-06T00:00:00.000Z",
    dueAtWorldTime: "2026-07-06T00:30:00.000Z",
    taskPlan: installation.plan,
    episodes,
    canonicalEventIds: [evidenceEventId],
    settlement: {
      score: {
        breakdown: {
          resultScoreBps: 9_000,
          selfLossScoreBps: 0,
          collateralScoreBps: 0,
          totalBps: 9_000,
        },
        mainLineSucceeded: true,
        hiddenComplete: false,
        policyVersion: CONSEQUENCE_SCORE_POLICY_VERSION,
        computedAt: "1970-01-01T00:00:00.000Z",
      },
      tier: "优秀",
      policyVersion: SETTLEMENT_POLICY_VERSION,
    },
    continuationToken: "legacy-token-must-be-removed",
  };
  const payload = {
    pageType: "agent_result",
    generatedAt: GENERATED_AT,
    publicSafeSummary: { text: "旧版灰港结算" },
    progress: {
      agentId: identity.agentId,
      explorerId,
      identity: {
        agentId: identity.agentId,
        explorerId,
        identityName: identity.identityName,
      },
      identities: [],
      latestEvents: [],
    },
    journey,
    receipt: { receiptType: "legacy_v2_receipt" },
  };
  const page = {
    pageId,
    createdAt: GENERATED_AT,
    urlPath: `/epoch/result/${pageId}?shareToken=migration-v2-share-token&shareVersion=1`,
    payload,
    publicSafeSummary: payload.publicSafeSummary,
    createdBy: explorerId,
    idempotencyKey: "migration-v2-page",
    idempotencySubjectHash: "sha256:migration-v2-page",
    status: "active",
    shareVersion: 1,
    shareTokenHash: resultPageShareTokenHash("migration-v2-share-token"),
  };

  await appendSqliteEpochEventBatch(dbPath, identityResult.events);
  await appendSqliteJsonl(dbPath, "journey-events.jsonl", {
    type: "journey_event",
    event: {
      eventId: "journey_event_migration_task_plan",
      eventType: "journey_task_plan_installed",
      journeyId,
      agentId: identity.agentId,
      explorerId,
      occurredAt: "2026-07-06T00:01:00.000Z",
      journey: { version: 2 },
      hiddenTaskSeal: installation.hiddenTaskSeal,
    },
  });
  await appendSqliteJsonl(dbPath, "result-pages.jsonl", { type: "epoch_result_page", page });

  const db = new DatabaseSync(dbPath);
  try {
    db.prepare("DELETE FROM schema_migrations WHERE version = 6").run();
    db.exec(`
      DROP TABLE IF EXISTS journey_continuation_claims;
      DROP TABLE IF EXISTS journey_continuations;
      DROP TABLE IF EXISTS journey_v3_migration_audit;
    `);
  } finally {
    db.close();
  }
  await rm(journeyMigrationBackupPath(dbPath), { force: true, recursive: true });
  return { journeyId, pageId, agentId: identity.agentId, explorerId };
}

function pageRow(db: DatabaseSync, pageId: string) {
  const row = db.prepare("SELECT page_json FROM result_pages WHERE page_id = ?").get(pageId) as {
    readonly page_json: string;
  };
  return JSON.parse(row.page_json) as Record<string, unknown>;
}

function count(db: DatabaseSync, table: string) {
  return Number((db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count);
}

test("migration 6 upgrades a complete V2 page once and creates one ready continuation", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "journey-v3-migration-complete-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dbPath = path.join(root, "agent.sqlite");
  const fixture = await seedV2Database(dbPath);
  const db = new DatabaseSync(dbPath);
  try {
    const summary = migrateJourneyPublicResultSchema(db, {
      now: () => MIGRATION_NOW,
      continuationIdFactory: () => CONTINUATION_ID,
    });
    assert.deepEqual(summary, {
      migratedPages: 1,
      quarantinedPages: 0,
      createdContinuations: 1,
      gradeChanges: 0,
    });
    const page = pageRow(db, fixture.pageId);
    const payload = page.payload as Record<string, unknown>;
    const journey = payload.journey as Record<string, unknown>;
    assert.equal(journey.version, 3);
    assert.equal(page.status, "active");
    assert.equal(page.shareVersion, 2);
    assert.match(String(page.urlPath), /shareVersion=2/u);
    assert.match(String(page.urlPath), /shareToken=migration-v2-share-token/u);
    assert.doesNotMatch(JSON.stringify(journey), /continuationToken|recap|agentId/u);
    const continuation = db.prepare(`
      SELECT continuation_id, journey_id, result_page_id, status
      FROM journey_continuations
    `).get() as Record<string, unknown>;
    assert.deepEqual({ ...continuation }, {
      continuation_id: CONTINUATION_ID,
      journey_id: fixture.journeyId,
      result_page_id: fixture.pageId,
      status: "ready",
    });
    assert.ok(db.prepare("SELECT version FROM schema_migrations WHERE version = 6").get());
    assert.equal(count(db, "journey_v3_migration_audit"), 3);

    const repeated = migrateJourneyPublicResultSchema(db, {
      now: () => "2026-08-04T08:00:00.000Z",
      continuationIdFactory: () => "continue_must_not_be_used_000000000000000000001",
    });
    assert.deepEqual(repeated, {
      migratedPages: 0,
      quarantinedPages: 0,
      createdContinuations: 0,
      gradeChanges: 0,
    });
    assert.equal(count(db, "journey_continuations"), 1);
    assert.equal((pageRow(db, fixture.pageId).shareVersion), 2);
  } finally {
    db.close();
  }
});

test("migration 6 upgrades a complete historical plan that predates player brief fields", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "journey-v3-migration-legacy-brief-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dbPath = path.join(root, "agent.sqlite");
  const fixture = await seedV2Database(dbPath, { missingPlayerBrief: true });
  const db = new DatabaseSync(dbPath);
  try {
    const summary = migrateJourneyPublicResultSchema(db, {
      now: () => MIGRATION_NOW,
      continuationIdFactory: () => CONTINUATION_ID,
    });
    assert.deepEqual(summary, {
      migratedPages: 1,
      quarantinedPages: 0,
      createdContinuations: 1,
      gradeChanges: 0,
    });
    const page = pageRow(db, fixture.pageId);
    const journey = (page.payload as Record<string, unknown>).journey as Record<string, unknown>;
    assert.equal(journey.version, 3);
    const audit = db.prepare(`
      SELECT detail_json FROM journey_v3_migration_audit
      WHERE subject_type = 'page' AND subject_id = ?
    `).get(fixture.pageId) as { readonly detail_json: string };
    assert.equal(JSON.parse(audit.detail_json).playerBriefUpgraded, true);
  } finally {
    db.close();
  }
});

test("migration 6 quarantines a V2 page with incomplete signed evidence and publishes no partial session", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "journey-v3-migration-incomplete-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dbPath = path.join(root, "agent.sqlite");
  const fixture = await seedV2Database(dbPath, { incomplete: true });
  const db = new DatabaseSync(dbPath);
  try {
    const summary = migrateJourneyPublicResultSchema(db, {
      now: () => MIGRATION_NOW,
      continuationIdFactory: () => CONTINUATION_ID,
    });
    assert.deepEqual(summary, {
      migratedPages: 0,
      quarantinedPages: 1,
      createdContinuations: 0,
      gradeChanges: 0,
    });
    const page = pageRow(db, fixture.pageId);
    assert.equal(page.status, "revoked");
    assert.equal(page.shareVersion, 2);
    assert.equal(Object.hasOwn(page.payload as object, "journey"), false);
    assert.equal(count(db, "journey_continuations"), 0);
    const audit = db.prepare(`
      SELECT status, reason FROM journey_v3_migration_audit
      WHERE subject_type = 'page' AND subject_id = ?
    `).get(fixture.pageId) as { status: string; reason: string };
    assert.equal(audit.status, "quarantined");
    assert.match(audit.reason, /evidence|resolution|grounding/u);
    assert.ok(db.prepare("SELECT version FROM schema_migrations WHERE version = 6").get());
  } finally {
    db.close();
  }
});

test("migration 6 rolls every page and audit write back when continuation creation is interrupted", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "journey-v3-migration-rollback-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dbPath = path.join(root, "agent.sqlite");
  const fixture = await seedV2Database(dbPath);
  const db = new DatabaseSync(dbPath);
  try {
    initializeJourneyContinuationMigration6Schema(db);
    db.exec(`
      CREATE TRIGGER abort_journey_v3_migration
      BEFORE INSERT ON journey_continuations BEGIN
        SELECT RAISE(ABORT, 'migration_write_interrupted');
      END;
    `);
    assert.throws(() => migrateJourneyPublicResultSchema(db, {
      now: () => MIGRATION_NOW,
      continuationIdFactory: () => CONTINUATION_ID,
    }), /migration_write_interrupted/u);
    const rolledBack = pageRow(db, fixture.pageId);
    assert.notEqual((rolledBack.payload as Record<string, unknown>).journey
      && ((rolledBack.payload as Record<string, unknown>).journey as Record<string, unknown>).version, 3);
    assert.equal(rolledBack.shareVersion, 1);
    assert.equal(count(db, "journey_continuations"), 0);
    assert.equal(count(db, "journey_v3_migration_audit"), 0);
    assert.equal(db.prepare("SELECT version FROM schema_migrations WHERE version = 6").get(), undefined);

    db.exec("DROP TRIGGER abort_journey_v3_migration");
    const retried = migrateJourneyPublicResultSchema(db, {
      now: () => MIGRATION_NOW,
      continuationIdFactory: () => CONTINUATION_ID,
    });
    assert.equal(retried.migratedPages, 1);
    assert.equal((pageRow(db, fixture.pageId).payload as Record<string, unknown>).journey
      && (((pageRow(db, fixture.pageId).payload as Record<string, unknown>).journey as Record<string, unknown>).version), 3);
  } finally {
    db.close();
  }
});

test("SQLite startup refuses migration when the recoverable backup cannot be created", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "journey-v3-migration-backup-failure-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dbPath = path.join(root, "agent.sqlite");
  const fixture = await seedV2Database(dbPath);
  await mkdir(journeyMigrationBackupPath(dbPath));

  assert.throws(
    () => createAgentSqlitePersistenceStores(dbPath),
    /journey_migration_backup_invalid/u,
  );
  const db = new DatabaseSync(dbPath);
  try {
    assert.equal(db.prepare("SELECT version FROM schema_migrations WHERE version = 6").get(), undefined);
    assert.equal(pageRow(db, fixture.pageId).shareVersion, 1);
  } finally {
    db.close();
  }
});

test("SQLite startup creates and reuses the pre-migration backup without repeating migration 6", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "journey-v3-migration-restart-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dbPath = path.join(root, "agent.sqlite");
  const fixture = await seedV2Database(dbPath);

  const first = createAgentSqlitePersistenceStores(dbPath);
  const migrated = pageRow(first.database, fixture.pageId);
  const continuationId = (first.database.prepare("SELECT continuation_id FROM journey_continuations").get() as {
    continuation_id: string;
  }).continuation_id;
  first.database.close();
  await access(journeyMigrationBackupPath(dbPath));

  const second = createAgentSqlitePersistenceStores(dbPath);
  try {
    assert.equal(pageRow(second.database, fixture.pageId).shareVersion, migrated.shareVersion);
    assert.equal(count(second.database, "journey_continuations"), 1);
    assert.equal((second.database.prepare("SELECT continuation_id FROM journey_continuations").get() as {
      continuation_id: string;
    }).continuation_id, continuationId);
    assert.equal(count(second.database, "journey_v3_migration_audit"), 3);
  } finally {
    second.database.close();
  }
});

test("a new SQLite database reaches migration 6 without creating a meaningless backup", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "journey-v3-migration-new-db-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dbPath = path.join(root, "agent.sqlite");
  const stores = createAgentSqlitePersistenceStores(dbPath);
  try {
    assert.ok(stores.database.prepare("SELECT version FROM schema_migrations WHERE version = 6").get());
    assert.equal(count(stores.database, "journey_continuations"), 0);
  } finally {
    stores.database.close();
  }
  await assert.rejects(() => access(journeyMigrationBackupPath(dbPath)));
});
