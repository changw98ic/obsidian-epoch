import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

import type { EpochEvent } from "./epoch/events.ts";
import { projectEpochEvents } from "./epoch/gameCore.ts";
import {
  adjudicateJourneyTask,
  inferJourneyCompletionResult,
  journeyTaskGraphState,
  normalizeJourneyHiddenTaskSeal,
  type JourneyGeneratedTaskPlan,
  type JourneyHiddenTaskSeal,
  type JourneyTaskEvidenceEpisode,
} from "./epoch/journeyGeneratedTaskRules.ts";
import {
  DEFAULT_JOURNEY_CONTINUATION_SESSION_TTL_MS,
} from "./epoch/journeyContinuationSession.ts";
import {
  initializeJourneyContinuationMigration6Schema,
  JOURNEY_CONTINUATION_SCHEMA_MIGRATION_VERSION,
} from "./epoch/journeyContinuationSqliteStore.ts";
import {
  deriveJourneyGrade,
  JOURNEY_MAJOR_WORLD_IMPACT_MIN_ABS_DELTA,
} from "./epoch/journeySettlementDecision.ts";
import type {
  JourneyGradeDecision,
  SettlementTier,
} from "./epoch/journeySettlementRules.ts";
import { buildEpochResultPagePayload } from "./epoch/resultPagePayloadRules.ts";
import { resultPageReceipt } from "./epoch/resultPageReceiptRules.ts";
import {
  stableResultPageJson,
  storedResultPageShareVersion,
} from "./epoch/resultPageRuntimeRules.ts";
import { sha256Hex } from "./epoch/runtimeAuth.ts";
import { backfillWorldMemoryFromResultPages } from "./worldMemoryIndex.ts";

type JsonRecord = Record<string, unknown>;

export interface JourneyPublicMigrationSummary {
  readonly migratedPages: number;
  readonly quarantinedPages: number;
  readonly createdContinuations: number;
  readonly gradeChanges: number;
}

export interface JourneyPublicMigrationOptions {
  readonly now?: () => string;
  readonly continuationIdFactory?: () => string;
}

interface IndexedPageRow {
  readonly page_id: string;
  readonly page_json: string;
}

interface JourneyOwner {
  readonly agentId: string;
  readonly explorerId: string;
}

interface PreparedMigrationContinuation {
  readonly continuationId: string;
  readonly journeyId: string;
  readonly resultPageId: string;
  readonly agentId: string;
  readonly ownerExplorerId: string;
  readonly identityName: string;
  readonly previousSummary: string;
  readonly nextAction: {
    readonly label: string;
    readonly instruction: string;
  };
  readonly createdAt: string;
  readonly expiresAt: string;
}

const EMPTY_SUMMARY: JourneyPublicMigrationSummary = Object.freeze({
  migratedPages: 0,
  quarantinedPages: 0,
  createdContinuations: 0,
  gradeChanges: 0,
});

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function recordValue(value: unknown): JsonRecord {
  return isRecord(value) ? value : {};
}

function requiredText(value: unknown, code: string, maxLength = 1_000): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    throw new Error(code);
  }
  return value.trim();
}

function canonicalIso(value: unknown, code: string): string {
  const text = requiredText(value, code, 40);
  const timestamp = Date.parse(text);
  if (!Number.isFinite(timestamp)) throw new Error(code);
  return new Date(timestamp).toISOString();
}

function migrationNow(options: JourneyPublicMigrationOptions): string {
  return canonicalIso(options.now?.() ?? new Date().toISOString(), "journey_v3_migration_clock_invalid");
}

function defaultContinuationId(): string {
  return `continue_${randomBytes(24).toString("base64url")}`;
}

function migrationContinuationId(options: JourneyPublicMigrationOptions): string {
  const value = requiredText(
    options.continuationIdFactory?.() ?? defaultContinuationId(),
    "journey_v3_migration_continuation_id_invalid",
    200,
  );
  if (!/^[A-Za-z0-9_-]{16,200}$/u.test(value)) {
    throw new Error("journey_v3_migration_continuation_id_invalid");
  }
  return value;
}

function parseJson(value: string, code: string): JsonRecord {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!isRecord(parsed)) throw new Error(code);
    return parsed;
  } catch {
    throw new Error(code);
  }
}

function canonicalEpochEvents(db: DatabaseSync): readonly EpochEvent[] {
  const rows = db.prepare(`
    SELECT event_json
    FROM epoch_events
    ORDER BY record_id ASC, rowid ASC
  `).all() as unknown as { readonly event_json: string }[];
  return rows.map((row) => parseJson(
    row.event_json,
    "journey_v3_migration_epoch_event_invalid",
  ) as unknown as EpochEvent);
}

function pageEpochEvents(events: readonly EpochEvent[], generatedAt: string): readonly EpochEvent[] {
  const boundary = Date.parse(generatedAt);
  return events.filter((event) => {
    const timestamp = Date.parse(event.createdAt);
    return Number.isFinite(timestamp) && timestamp <= boundary;
  });
}

function journeyOwner(db: DatabaseSync, journeyId: string): JourneyOwner {
  const row = db.prepare(`
    SELECT agent_id, explorer_id
    FROM journey_events
    WHERE journey_id = ?
    ORDER BY COALESCE(journey_version, 0) DESC, occurred_at DESC, rowid DESC
    LIMIT 1
  `).get(journeyId) as { readonly agent_id: string; readonly explorer_id: string } | undefined;
  if (!row) throw new Error("journey_v3_migration_owner_evidence_missing");
  return {
    agentId: requiredText(row.agent_id, "journey_v3_migration_agent_id_missing", 200),
    explorerId: requiredText(row.explorer_id, "journey_v3_migration_explorer_id_missing", 200),
  };
}

function hiddenTaskSeal(db: DatabaseSync, journeyId: string): JourneyHiddenTaskSeal {
  const rows = db.prepare(`
    SELECT event_json
    FROM journey_events
    WHERE journey_id = ? AND event_type = 'journey_task_plan_installed'
    ORDER BY COALESCE(journey_version, 0) DESC, occurred_at DESC, rowid DESC
  `).all(journeyId) as unknown as { readonly event_json: string }[];
  for (const row of rows) {
    const event = parseJson(row.event_json, "journey_v3_migration_journey_event_invalid");
    if (isRecord(event.hiddenTaskSeal)) return event.hiddenTaskSeal as unknown as JourneyHiddenTaskSeal;
  }
  throw new Error("journey_v3_migration_hidden_task_seal_missing");
}

function firstParticipantLabel(journey: JsonRecord): string | undefined {
  if (!Array.isArray(journey.episodes)) return undefined;
  for (const rawEpisode of journey.episodes) {
    const episode = recordValue(rawEpisode);
    if (!Array.isArray(episode.participants)) continue;
    for (const rawParticipant of episode.participants) {
      const label = recordValue(rawParticipant).label;
      if (typeof label === "string" && label.trim()) return label.trim();
    }
  }
  return undefined;
}

function firstText(value: unknown): string | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.find((entry): entry is string =>
    typeof entry === "string" && Boolean(entry.trim()))?.trim();
}

function migrationPlayerBrief(
  journey: JsonRecord,
  taskPlan: JsonRecord,
  identityName: string,
) {
  const existing = recordValue(taskPlan.playerBrief);
  if (Object.keys(existing).length > 0) {
    return {
      actor: requiredText(existing.actor, "journey_v3_migration_player_brief_actor_missing", 80),
      incident: requiredText(existing.incident, "journey_v3_migration_player_brief_incident_missing", 260),
      urgency: requiredText(existing.urgency, "journey_v3_migration_player_brief_urgency_missing", 180),
      failureConsequence: requiredText(
        existing.failureConsequence,
        "journey_v3_migration_player_brief_failure_consequence_missing",
        260,
      ),
    };
  }
  const mission = recordValue(journey.mission);
  const storyElements = recordValue(recordValue(journey.storyReport).storyElements);
  const dueAt = canonicalIso(
    journey.dueAtWorldTime,
    "journey_v3_migration_player_brief_urgency_evidence_missing",
  );
  return {
    actor: requiredText(
      firstParticipantLabel(journey) ?? identityName,
      "journey_v3_migration_player_brief_actor_missing",
      80,
    ),
    incident: requiredText(
      mission.briefing ?? taskPlan.premise,
      "journey_v3_migration_player_brief_incident_missing",
      260,
    ),
    urgency: requiredText(
      storyElements.time ?? `须在 ${dueAt} 前完成任务并安全返程。`,
      "journey_v3_migration_player_brief_urgency_missing",
      180,
    ),
    failureConsequence: requiredText(
      firstText(mission.failureConsequences)
        ?? mission.stakes
        ?? "未完成主线或未安全返程时，本次旅程不能成功结算。",
      "journey_v3_migration_player_brief_failure_consequence_missing",
      260,
    ),
  };
}

function canonicalMigrationTaskPlan(
  journey: JsonRecord,
  seal: JourneyHiddenTaskSeal,
  identityName: string,
): {
  readonly taskPlan: JourneyGeneratedTaskPlan;
  readonly hiddenTaskSeal: JourneyHiddenTaskSeal;
  readonly playerBriefUpgraded: boolean;
} {
  const taskPlan = recordValue(journey.taskPlan) as unknown as JourneyGeneratedTaskPlan;
  const normalizedSeal = normalizeJourneyHiddenTaskSeal(taskPlan, seal);
  if (isRecord(taskPlan.playerBrief)) {
    migrationPlayerBrief(journey, recordValue(taskPlan), identityName);
    return { taskPlan, hiddenTaskSeal: normalizedSeal, playerBriefUpgraded: false };
  }
  const { hiddenTaskCommitment: _legacyCommitment, ...legacyUnsigned } = taskPlan;
  const unsigned = {
    ...legacyUnsigned,
    playerBrief: migrationPlayerBrief(journey, recordValue(taskPlan), identityName),
    completionResult: isRecord(taskPlan.completionResult)
      ? taskPlan.completionResult
      : inferJourneyCompletionResult(taskPlan.successResult),
  };
  const planHash = `sha256:${sha256Hex(stableResultPageJson(unsigned))}` as const;
  const commitment = `sha256:${sha256Hex(
    `${normalizedSeal.nonce}:${planHash}:${stableResultPageJson(normalizedSeal.hiddenTask)}`,
  )}` as const;
  const nextTaskPlan = { ...unsigned, hiddenTaskCommitment: commitment } as JourneyGeneratedTaskPlan;
  const nextSeal: JourneyHiddenTaskSeal = {
    ...normalizedSeal,
    planHash,
    commitment,
  };
  return {
    taskPlan: nextTaskPlan,
    hiddenTaskSeal: normalizeJourneyHiddenTaskSeal(nextTaskPlan, nextSeal),
    playerBriefUpgraded: true,
  };
}

function settlementTier(value: unknown): SettlementTier | undefined {
  return value === "未及格" || value === "及格" || value === "良好"
    || value === "优秀" || value === "惊世"
    ? value
    : undefined;
}

function historicalTier(journey: JsonRecord): SettlementTier | undefined {
  const settlement = recordValue(journey.settlement);
  const resolution = recordValue(journey.resolution);
  const grade = recordValue(settlement.grade);
  return settlementTier(settlement.tier)
    ?? settlementTier(grade.tier)
    ?? settlementTier(resolution.grade);
}

function migrationScore(journey: JsonRecord): number {
  const settlement = recordValue(journey.settlement);
  const breakdown = recordValue(recordValue(settlement.score).breakdown);
  const worldCommit = recordValue(journey.worldCommit);
  const settlementScore = breakdown.totalBps;
  const worldScore = worldCommit.completionScoreBps;
  if (!Number.isSafeInteger(settlementScore)
    || Number(settlementScore) < 0
    || Number(settlementScore) > 10_000) {
    throw new Error("journey_v3_migration_settlement_score_missing");
  }
  if (!Number.isSafeInteger(worldScore) || Number(worldScore) !== Number(settlementScore)) {
    throw new Error("journey_v3_migration_settlement_world_score_conflict");
  }
  return Number(settlementScore);
}

function resolutionRefs(episode: JourneyTaskEvidenceEpisode): readonly string[] {
  const resolution = episode.serverFacts?.storyBeat?.selectedAction.resolution;
  return resolution ? [resolution.inputHash, resolution.decisionKeyId] : [];
}

function majorWorldImpact(journey: JsonRecord): {
  readonly achieved: boolean;
  readonly evidenceRefs: readonly string[];
} {
  const worldCommit = recordValue(journey.worldCommit);
  const influenceDelta = typeof worldCommit.influenceDelta === "number" ? worldCommit.influenceDelta : 0;
  const factionDeltas = Array.isArray(worldCommit.factionStandings)
    ? worldCommit.factionStandings.map((value) => recordValue(value).standingDelta)
    : [];
  const npcDeltas = Array.isArray(worldCommit.npcRelationships)
    ? worldCommit.npcRelationships.map((value) => recordValue(value).scoreDelta)
    : [];
  const achieved = [influenceDelta, ...factionDeltas, ...npcDeltas].some((value) =>
    typeof value === "number" && Math.abs(value) >= JOURNEY_MAJOR_WORLD_IMPACT_MIN_ABS_DELTA);
  const evidenceRefs = Array.isArray(worldCommit.sourceEventIds)
    ? worldCommit.sourceEventIds.filter((value): value is string => typeof value === "string" && Boolean(value.trim()))
    : [];
  return { achieved, evidenceRefs };
}

function deriveMigrationGrade(
  journey: JsonRecord,
  taskPlan: JourneyGeneratedTaskPlan,
  episodes: readonly JourneyTaskEvidenceEpisode[],
  seal: JourneyHiddenTaskSeal,
): JourneyGradeDecision {
  const hiddenPrerequisiteLinks = Array.isArray(journey.hiddenPrerequisites)
    ? journey.hiddenPrerequisites as Parameters<typeof adjudicateJourneyTask>[0]["hiddenPrerequisiteLinks"]
    : [];
  const graph = journeyTaskGraphState(taskPlan, episodes);
  const adjudication = adjudicateJourneyTask({
    plan: taskPlan,
    episodes,
    hiddenTaskSeal: seal,
    hiddenPrerequisiteLinks,
    revealHidden: true,
  });
  const completed = new Set(graph.completedObjectiveIds);
  const objectiveEvidenceRefs = (objectiveId: string) => [...new Set(episodes
    .filter((episode) => episode.settlement?.taskObjective?.objectiveId === objectiveId
      || episode.serverFacts?.storyBeat?.selectedAction.taskObjectiveId === objectiveId)
    .flatMap(resolutionRefs))];
  const objectives = [
    ...graph.requiredMainObjectiveIds.map((objectiveId) => ({
      objectiveId,
      kind: "main" as const,
      applicable: true,
      completed: completed.has(objectiveId),
      evidenceRefs: objectiveEvidenceRefs(objectiveId),
    })),
    ...graph.bonusMainObjectiveIds.map((objectiveId) => ({
      objectiveId,
      kind: "unlocked_main" as const,
      applicable: true,
      completed: completed.has(objectiveId),
      evidenceRefs: objectiveEvidenceRefs(objectiveId),
    })),
    ...graph.relevantSideObjectiveIds.map((objectiveId) => ({
      objectiveId,
      kind: "side" as const,
      applicable: true,
      completed: completed.has(objectiveId),
      evidenceRefs: objectiveEvidenceRefs(objectiveId),
    })),
  ];
  const actions = new Map<string, {
    readonly actionId: string;
    readonly risk: "low" | "medium" | "high";
    readonly succeeded: boolean;
    readonly exceptionalSuccess: boolean;
    readonly evidenceRefs: readonly string[];
  }>();
  for (const episode of episodes) {
    const selected = episode.serverFacts?.storyBeat?.selectedAction;
    const actionResolution = selected?.resolution;
    if (!selected || !actionResolution) continue;
    const objective = taskPlan.objectives.find((candidate) =>
      candidate.objectiveId === selected.taskObjectiveId);
    const signedAction = objective?.actions.find((candidate) => candidate.optionKey === selected.optionKey);
    const safeRecallRisk = selected.optionKey === "recall_without_objective"
      && selected.taskObjectiveId === undefined
      && actionResolution.completionKind === "failed"
      ? selected.risk
      : undefined;
    const risk = signedAction?.risk ?? safeRecallRisk;
    if (!risk) throw new Error("journey_v3_migration_action_mapping_missing");
    actions.set(actionResolution.decisionKeyId, {
      actionId: actionResolution.decisionKeyId,
      risk,
      succeeded: actionResolution.completionKind === "complete",
      exceptionalSuccess: actionResolution.outcome === "exceptional_success",
      evidenceRefs: [actionResolution.inputHash, actionResolution.decisionKeyId],
    });
  }
  if (actions.size === 0) throw new Error("journey_v3_migration_resolution_evidence_missing");
  return deriveJourneyGrade({
    scoreBps: migrationScore(journey),
    executionQualityBps: adjudication.performance.executionQualityBps,
    objectives,
    actions: [...actions.values()],
    majorWorldImpact: majorWorldImpact(journey),
  });
}

function migrationJourneySource(
  journey: JsonRecord,
  grade: JourneyGradeDecision,
  taskPlan: JourneyGeneratedTaskPlan,
): JsonRecord {
  const worldCommit = recordValue(journey.worldCommit);
  const episodes = journey.episodes;
  const canonicalEventIds = journey.canonicalEventIds;
  return {
    journeyId: requiredText(journey.journeyId, "journey_v3_migration_journey_id_missing", 200),
    correlationId: requiredText(journey.correlationId, "journey_v3_migration_correlation_id_missing", 200),
    status: requiredText(journey.status, "journey_v3_migration_status_missing", 80),
    objective: requiredText(journey.objective, "journey_v3_migration_objective_missing", 240),
    regionId: requiredText(journey.regionId, "journey_v3_migration_region_id_missing", 200),
    worldMode: journey.worldMode,
    worldCommit: { ...worldCommit, completionTier: grade.tier },
    ...(typeof journey.startedAtWorldTime === "string"
      ? { startedAtWorldTime: journey.startedAtWorldTime }
      : {}),
    ...(typeof journey.dueAtWorldTime === "string" ? { dueAtWorldTime: journey.dueAtWorldTime } : {}),
    taskPlan,
    episodes,
    canonicalEventIds,
    settlement: { grade },
    ...(Array.isArray(journey.hiddenPrerequisites)
      ? { hiddenPrerequisites: journey.hiddenPrerequisites }
      : {}),
  };
}

function shareToken(page: JsonRecord): string | undefined {
  if (typeof page.urlPath !== "string") return undefined;
  try {
    return new URL(page.urlPath, "http://journey-migration.invalid").searchParams.get("shareToken") ?? undefined;
  } catch {
    return undefined;
  }
}

function migratedPage(
  page: JsonRecord,
  pageId: string,
  payload: JsonRecord,
): JsonRecord {
  const token = shareToken(page);
  if (!token || typeof page.shareTokenHash !== "string") {
    throw new Error("journey_v3_migration_share_token_missing");
  }
  const nextShareVersion = storedResultPageShareVersion(page as never) + 1;
  const {
    expiresAt: _expiresAt,
    lifecycleIdempotencyKey: _lifecycleIdempotencyKey,
    revokedAt: _revokedAt,
    revokedBy: _revokedBy,
    revokeReason: _revokeReason,
    ...base
  } = page;
  return {
    ...base,
    urlPath: `/epoch/result/${encodeURIComponent(pageId)}?shareToken=${encodeURIComponent(token)}&shareVersion=${nextShareVersion}`,
    payload,
    publicSafeSummary: payload.publicSafeSummary,
    status: "active",
    shareVersion: nextShareVersion,
    shareTokenHash: page.shareTokenHash,
  };
}

function receiptForQuarantine(payload: JsonRecord, events: readonly EpochEvent[]): JsonRecord {
  const { journey: _journey, receipt: oldReceiptValue, ...body } = payload;
  const oldReceipt = recordValue(oldReceiptValue);
  try {
    return {
      ...body,
      receipt: resultPageReceipt(projectEpochEvents(events), body as never),
    };
  } catch {
    return {
      ...body,
      receipt: {
        ...oldReceipt,
        payloadHash: `sha256:${sha256Hex(stableResultPageJson(body))}`,
      },
    };
  }
}

function quarantinedPage(
  page: JsonRecord,
  pageId: string,
  reason: string,
  now: string,
  events: readonly EpochEvent[],
): JsonRecord {
  const payload = receiptForQuarantine(recordValue(page.payload), events);
  const nextShareVersion = storedResultPageShareVersion(page as never) + 1;
  const {
    shareTokenHash: _shareTokenHash,
    expiresAt: _expiresAt,
    ...base
  } = page;
  return {
    ...base,
    urlPath: `/epoch/result/${encodeURIComponent(pageId)}?shareVersion=${nextShareVersion}`,
    payload,
    publicSafeSummary: payload.publicSafeSummary,
    lifecycleIdempotencyKey: `result_page_revoke:journey-v3-migration:${pageId}`,
    status: "revoked",
    shareVersion: nextShareVersion,
    revokedAt: now,
    revokedBy: "journey-v3-migration",
    revokeReason: `journey_v3_migration_quarantined:${reason}`,
  };
}

function isResultPage(value: JsonRecord): boolean {
  return typeof value.pageId === "string"
    && typeof value.urlPath === "string"
    && typeof value.createdAt === "string"
    && isRecord(value.payload);
}

function replaceResultPage(value: unknown, pageId: string, nextPage: JsonRecord): unknown {
  if (Array.isArray(value)) return value.map((entry) => replaceResultPage(entry, pageId, nextPage));
  if (!isRecord(value)) return value;
  if (value.pageId === pageId && isResultPage(value)) return nextPage;
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [
    key,
    replaceResultPage(entry, pageId, nextPage),
  ]));
}

function persistPageRewrite(db: DatabaseSync, pageId: string, page: JsonRecord): void {
  db.prepare("UPDATE result_pages SET url_path = ?, page_json = ? WHERE page_id = ?")
    .run(page.urlPath as string, JSON.stringify(page), pageId);
  const rows = db.prepare(`
    SELECT id, record_json
    FROM jsonl_records
    WHERE file_name IN ('result-pages.jsonl', 'command-events.jsonl')
  `).all() as unknown as { readonly id: number; readonly record_json: string }[];
  for (const row of rows) {
    const record = parseJson(row.record_json, "journey_v3_migration_jsonl_record_invalid");
    const replaced = replaceResultPage(record, pageId, page);
    if (stableResultPageJson(record) !== stableResultPageJson(replaced)) {
      db.prepare("UPDATE jsonl_records SET record_json = ? WHERE id = ?")
        .run(JSON.stringify(replaced), row.id);
    }
  }
}

function insertContinuation(db: DatabaseSync, continuation: PreparedMigrationContinuation): void {
  db.prepare(`
    INSERT INTO journey_continuations(
      continuation_id, journey_id, result_page_id, agent_id, owner_explorer_id,
      public_context_json, status, created_at, expires_at, claimed_at, claim_id,
      claim_idempotency_key, claim_subject_hash, signed_resume_context, revoked_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'ready', ?, ?, NULL, NULL, NULL, NULL, NULL, NULL)
  `).run(
    continuation.continuationId,
    continuation.journeyId,
    continuation.resultPageId,
    continuation.agentId,
    continuation.ownerExplorerId,
    JSON.stringify({
      identityName: continuation.identityName,
      previousSummary: continuation.previousSummary,
      nextAction: continuation.nextAction,
    }),
    continuation.createdAt,
    continuation.expiresAt,
  );
}

function migrationAudit(db: DatabaseSync, input: {
  readonly subjectType: "page" | "journey" | "continuation" | "migration";
  readonly subjectId: string;
  readonly journeyId?: string;
  readonly status: "migrated" | "quarantined" | "terminated" | "created" | "completed";
  readonly reason: string;
  readonly detail?: Readonly<Record<string, unknown>>;
  readonly recordedAt: string;
}): void {
  db.prepare(`
    INSERT INTO journey_v3_migration_audit(
      subject_type, subject_id, journey_id, status, reason, detail_json, recorded_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    input.subjectType,
    input.subjectId,
    input.journeyId ?? null,
    input.status,
    input.reason,
    JSON.stringify(input.detail ?? {}),
    input.recordedAt,
  );
}

function migrationFailureReason(error: unknown): string {
  const raw = error instanceof Error ? error.message.split(":", 1)[0] : "journey_v3_migration_rebuild_failed";
  if (!raw || !/^[a-z0-9_]+$/u.test(raw)) return "journey_v3_migration_rebuild_failed";
  if (raw.includes("resolution")) return "v2_resolution_evidence_missing";
  if (raw.includes("grounding")) return "v2_grounding_evidence_incomplete";
  if (raw.includes("hidden_task_seal")) return "v2_hidden_task_seal_missing";
  if (raw.includes("owner") || raw.includes("identity")) return "v2_identity_evidence_missing";
  if (raw.includes("task_plan")) return "v2_task_plan_missing_or_invalid";
  if (raw.includes("settlement")) return "v2_settlement_evidence_incomplete";
  if (raw.includes("public_label") || raw.includes("public_vocabulary")) {
    return "v2_public_vocabulary_mapping_missing";
  }
  return raw;
}

function pageJourney(page: JsonRecord): JsonRecord | undefined {
  const payload = recordValue(page.payload);
  return isRecord(payload.journey) ? payload.journey : undefined;
}

function isPhase6Page(page: JsonRecord): boolean {
  return page.createdBy === "obsidian_epoch.phase6";
}

function assertCanonicalPageState(db: DatabaseSync): void {
  const assertPage = (page: JsonRecord) => {
    if (!isResultPage(page) || isPhase6Page(page)) return;
    const journey = pageJourney(page);
    if (journey && journey.version !== 3) {
      throw new Error("journey_v3_migration_mixed_result_versions");
    }
    if (stableResultPageJson(page).includes("continuationToken")) {
      throw new Error("journey_v3_migration_legacy_token_retained");
    }
    if (journey?.version === 3 && page.status === "active") {
      const continuation = recordValue(journey.continuation);
      const publicId = requiredText(
        continuation.publicId,
        "journey_v3_migration_public_continuation_missing",
        200,
      );
      const journeyId = requiredText(
        journey.journeyId,
        "journey_v3_migration_journey_id_missing",
        200,
      );
      const pageId = requiredText(page.pageId, "journey_v3_migration_page_id_missing", 200);
      const row = db.prepare(`
        SELECT continuation_id
        FROM journey_continuations
        WHERE continuation_id = ? AND journey_id = ? AND result_page_id = ?
      `).get(publicId, journeyId, pageId);
      if (!row) throw new Error("journey_v3_migration_continuation_binding_missing");
    }
  };
  const indexedRows = db.prepare("SELECT page_json FROM result_pages ORDER BY rowid ASC")
    .all() as unknown as { readonly page_json: string }[];
  for (const row of indexedRows) {
    assertPage(parseJson(row.page_json, "journey_v3_migration_page_json_invalid"));
  }
  const jsonlRows = db.prepare(`
    SELECT record_json
    FROM jsonl_records
    WHERE file_name IN ('result-pages.jsonl', 'command-events.jsonl')
    ORDER BY id ASC
  `).all() as unknown as { readonly record_json: string }[];
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      for (const entry of value) visit(entry);
      return;
    }
    if (!isRecord(value)) return;
    if (isResultPage(value)) {
      assertPage(value);
      return;
    }
    for (const entry of Object.values(value)) visit(entry);
  };
  for (const row of jsonlRows) {
    visit(parseJson(row.record_json, "journey_v3_migration_jsonl_record_invalid"));
  }
}

function markerApplied(db: DatabaseSync): boolean {
  return Boolean(db.prepare("SELECT version FROM schema_migrations WHERE version = ?")
    .get(JOURNEY_CONTINUATION_SCHEMA_MIGRATION_VERSION));
}

export function migrateJourneyPublicResultSchema(
  db: DatabaseSync,
  options: JourneyPublicMigrationOptions = {},
): JourneyPublicMigrationSummary {
  if (markerApplied(db)) return EMPTY_SUMMARY;
  const now = migrationNow(options);
  const expiresAt = new Date(
    Date.parse(now) + DEFAULT_JOURNEY_CONTINUATION_SESSION_TTL_MS,
  ).toISOString();
  const allEpochEvents = canonicalEpochEvents(db);
  let migratedPages = 0;
  let quarantinedPages = 0;
  let createdContinuations = 0;
  let gradeChanges = 0;
  let transactionStarted = false;
  try {
    db.exec("BEGIN IMMEDIATE");
    transactionStarted = true;
    if (markerApplied(db)) {
      db.exec("COMMIT");
      transactionStarted = false;
      return EMPTY_SUMMARY;
    }
    initializeJourneyContinuationMigration6Schema(db);
    const pageRows = db.prepare("SELECT page_id, page_json FROM result_pages ORDER BY rowid ASC")
      .all() as unknown as IndexedPageRow[];
    for (const row of pageRows) {
      const page = parseJson(row.page_json, "journey_v3_migration_page_json_invalid");
      if (isPhase6Page(page)) continue;
      const payload = recordValue(page.payload);
      const journey = isRecord(payload.journey) ? payload.journey : undefined;
      if (!journey || journey.version === 3) continue;
      const journeyId = typeof journey.journeyId === "string" && journey.journeyId.trim()
        ? journey.journeyId.trim()
        : undefined;
      const generatedAt = typeof payload.generatedAt === "string"
        ? payload.generatedAt
        : page.createdAt;
      const events = pageEpochEvents(allEpochEvents, canonicalIso(
        generatedAt,
        "journey_v3_migration_generated_at_invalid",
      ));
      let nextPage: JsonRecord;
      let failureReason: string | undefined;
      let prepared: PreparedMigrationContinuation | undefined;
      let gradeBefore: SettlementTier | undefined;
      let gradeAfter: SettlementTier | undefined;
      let playerBriefUpgraded = false;
      try {
        if (page.status !== "active") throw new Error("journey_v3_migration_page_not_active");
        if (!journeyId) throw new Error("journey_v3_migration_journey_id_missing");
        const owner = journeyOwner(db, journeyId);
        const identityName = requiredText(
          recordValue(recordValue(payload.progress).identity).identityName,
          "journey_v3_migration_identity_name_missing",
          120,
        );
        const canonicalTaskPlan = canonicalMigrationTaskPlan(
          journey,
          hiddenTaskSeal(db, journeyId),
          identityName,
        );
        const taskPlan = canonicalTaskPlan.taskPlan;
        const seal = canonicalTaskPlan.hiddenTaskSeal;
        playerBriefUpgraded = canonicalTaskPlan.playerBriefUpgraded;
        const episodes = Array.isArray(journey.episodes)
          ? journey.episodes as readonly JourneyTaskEvidenceEpisode[]
          : (() => {
              throw new Error("journey_v3_migration_episode_evidence_missing");
            })();
        const grade = deriveMigrationGrade(journey, taskPlan, episodes, seal);
        gradeBefore = historicalTier(journey);
        gradeAfter = grade.tier;
        const continuationId = migrationContinuationId(options);
        const projection = projectEpochEvents(events);
        const nextPayload = buildEpochResultPagePayload({
          projection,
          input: {
            agentId: owner.agentId,
            explorerId: owner.explorerId,
            regionId: journey.regionId,
            journeyVerification: migrationJourneySource(journey, grade, taskPlan),
          },
          generatedAt: canonicalIso(generatedAt, "journey_v3_migration_generated_at_invalid"),
          resolveJourneyHiddenTaskSeal: () => seal,
          prepareJourneyContinuation: (input) => {
            if (prepared) throw new Error("journey_v3_migration_continuation_prepare_duplicate");
            prepared = {
              continuationId,
              journeyId: input.journeyId,
              resultPageId: row.page_id,
              agentId: input.agentId,
              ownerExplorerId: input.ownerExplorerId,
              identityName: input.identityName,
              previousSummary: input.previousSummary,
              nextAction: input.nextAction,
              createdAt: now,
              expiresAt,
            };
            return {
              publicId: continuationId,
              resumePath: `/epoch/continue/${continuationId}`,
              expiresAt,
              actionLabel: "复制续局信息",
            };
          },
        }) as unknown as JsonRecord;
        if (!prepared) throw new Error("journey_v3_migration_continuation_prepare_missing");
        nextPage = migratedPage(page, row.page_id, nextPayload);
      } catch (error) {
        failureReason = migrationFailureReason(error);
        nextPage = quarantinedPage(page, row.page_id, failureReason, now, events);
        prepared = undefined;
      }
      persistPageRewrite(db, row.page_id, nextPage);
      if (prepared) {
        insertContinuation(db, prepared);
        migrationAudit(db, {
          subjectType: "continuation",
          subjectId: prepared.continuationId,
          journeyId: prepared.journeyId,
          status: "created",
          reason: "v2_result_upgraded_with_ready_continuation",
          detail: {
            resultPageId: row.page_id,
            continuationHash: sha256Hex(prepared.continuationId).slice(0, 12),
          },
          recordedAt: now,
        });
        migrationAudit(db, {
          subjectType: "page",
          subjectId: row.page_id,
          journeyId: prepared.journeyId,
          status: "migrated",
          reason: "v2_result_rebuilt_as_player_journey_view_v3",
          detail: {
            resultVersion: 3,
            gradeBefore: gradeBefore ?? null,
            gradeAfter: gradeAfter ?? null,
            gradeChanged: gradeBefore !== undefined && gradeBefore !== gradeAfter,
            playerBriefUpgraded,
          },
          recordedAt: now,
        });
        migratedPages += 1;
        createdContinuations += 1;
        if (gradeBefore !== undefined && gradeBefore !== gradeAfter) gradeChanges += 1;
      } else {
        migrationAudit(db, {
          subjectType: "page",
          subjectId: row.page_id,
          ...(journeyId ? { journeyId } : {}),
          status: "quarantined",
          reason: failureReason ?? "journey_v3_migration_rebuild_failed",
          detail: { resultVersion: null, publicJourneyRemoved: true },
          recordedAt: now,
        });
        quarantinedPages += 1;
      }
    }
    backfillWorldMemoryFromResultPages(db);
    assertCanonicalPageState(db);
    migrationAudit(db, {
      subjectType: "migration",
      subjectId: "schema_migration_6",
      status: "completed",
      reason: "journey_v3_result_and_continuation_migration_completed",
      detail: { migratedPages, quarantinedPages, createdContinuations, gradeChanges },
      recordedAt: now,
    });
    db.prepare("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)")
      .run(JOURNEY_CONTINUATION_SCHEMA_MIGRATION_VERSION, now);
    db.exec("COMMIT");
    transactionStarted = false;
  } catch (error) {
    if (transactionStarted) db.exec("ROLLBACK");
    throw error;
  }
  return { migratedPages, quarantinedPages, createdContinuations, gradeChanges };
}
