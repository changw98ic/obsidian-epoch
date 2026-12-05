import {
  JOURNEY_ACTION_RESOLUTION_RULE_VERSION,
  type JourneyActionResolution,
} from "./journeyActionResolutionRules.ts";
import type { JourneyGeneratedTaskPlan } from "./journeyGeneratedTaskRules.ts";
import type {
  JourneyEpisodeStoryBeat,
  ServerJourneyEpisodeFacts,
} from "./journeyNarrativeRules.ts";
import type { JourneyWorldCommit } from "./journeyRules.ts";
import type {
  JourneyGradeCriterion,
  JourneyGradeDecision,
  SettlementTier,
} from "./journeySettlementRules.ts";
import {
  publicV3Text,
  requirePublicRegionLabel,
  requirePublicVocabularyLabel,
} from "./publicVocabulary.ts";

export type PlayerJourneyNarrativeKind = "setup" | "decision" | "consequence" | "resolution";

export interface PlayerJourneyNarrativeBeat {
  readonly kind: PlayerJourneyNarrativeKind;
  readonly title: string;
  readonly playerAction?: string;
  readonly observedConsequence: string;
  readonly whyItMatters: string;
  readonly evidenceRefs: readonly string[];
}

export type PlayerJourneyGradeCriterion = JourneyGradeCriterion;
export type PlayerJourneyGrade = JourneyGradeDecision;

export interface PlayerJourneyLedgerLine {
  readonly label: string;
  readonly before: number;
  readonly delta: number;
  readonly after: number;
  readonly reason: string;
  readonly evidenceRefs: readonly string[];
}

export interface PlayerJourneyWorldLedgerLine extends PlayerJourneyLedgerLine {
  readonly kind: "npc" | "faction" | "region";
}

export interface PlayerJourneySettlement {
  readonly resourceChanges: readonly PlayerJourneyLedgerLine[];
  readonly itemChanges: readonly PlayerJourneyLedgerLine[];
  readonly progressionChanges: readonly PlayerJourneyLedgerLine[];
  readonly worldChanges: readonly PlayerJourneyWorldLedgerLine[];
  readonly noChangeSummary?: string;
}

export type JourneyAttributionLedgerCategory = "resource" | "item" | "progression" | "world";

export interface JourneyAttributionLedgerInput {
  readonly before: Readonly<Record<
    JourneyAttributionLedgerCategory,
    Readonly<Record<string, number>>
  >>;
  readonly after: Readonly<Record<
    JourneyAttributionLedgerCategory,
    Readonly<Record<string, number>>
  >>;
  readonly changes: readonly {
    readonly eventId: string;
    readonly category: JourneyAttributionLedgerCategory;
    readonly objectId: string;
    readonly label: string;
    readonly delta: number;
    readonly reason: string;
    readonly worldKind?: PlayerJourneyWorldLedgerLine["kind"];
  }[];
  /** Canonical events attributed to this Journey; concurrent events are excluded. */
  readonly sourceEventIds: readonly string[];
}

/** The only Journey result representation allowed to cross the public boundary. */
export interface PlayerJourneyView {
  readonly version: 3;
  readonly journeyId: string;
  readonly identity: {
    readonly displayName: string;
  };
  readonly mission: {
    readonly title: string;
    readonly hook: string;
    readonly objective: string;
    readonly stakes: string;
    readonly urgency: string;
  };
  readonly outcome: {
    readonly status: "completed" | "failed";
    readonly summary: string;
  };
  readonly narrativeBeats: readonly PlayerJourneyNarrativeBeat[];
  readonly grade: PlayerJourneyGrade;
  readonly settlement: PlayerJourneySettlement;
  readonly nextAction: {
    readonly label: string;
    readonly instruction: string;
  };
  readonly continuation: {
    readonly publicId: string;
    readonly resumePath: string;
    readonly expiresAt: string;
    readonly actionLabel: "复制续局信息";
  };
}

export interface PlayerJourneyEpisode {
  readonly episodeId: string;
  readonly serverFacts: ServerJourneyEpisodeFacts;
}

export interface BuildPlayerJourneyViewInput {
  /** Internal identity ownership is accepted for consistency checks and never published. */
  readonly identity: { readonly agentId: string; readonly displayName: string };
  readonly journeyId: string;
  readonly taskPlan: JourneyGeneratedTaskPlan;
  readonly episodes: readonly PlayerJourneyEpisode[];
  readonly canonicalSettlement: {
    readonly journeyId: string;
    readonly grade: PlayerJourneyGrade;
  };
  readonly worldCommit: JourneyWorldCommit;
  readonly attributionLedger: JourneyAttributionLedgerInput;
  readonly nextAction: PlayerJourneyView["nextAction"];
  readonly continuation: PlayerJourneyView["continuation"];
}

type UnknownRecord = Readonly<Record<string, unknown>>;

const PLAYER_JOURNEY_VIEW_KEYS = [
  "version",
  "journeyId",
  "identity",
  "mission",
  "outcome",
  "narrativeBeats",
  "grade",
  "settlement",
  "nextAction",
  "continuation",
] as const;

const LEGACY_KEYS = new Set([
  "recap",
  "decisiveChoice",
  "resolution",
  "continuationToken",
  "agentId",
  "rewards",
]);

function failure(code: string): never {
  throw new Error(`player_journey_view_${code}`);
}

function record(value: unknown, field: string): UnknownRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) failure(`${field}_invalid`);
  return value as UnknownRecord;
}

function nonEmptyText(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) failure(`${field}_required`);
  return value.trim();
}

function playerPublicText(value: unknown, field: string): string {
  const source = nonEmptyText(value, field);
  try {
    const result = publicV3Text(source).trim();
    if (!result) failure(`${field}_required`);
    return result;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("public_vocabulary_")) {
      failure(error.message);
    }
    throw error;
  }
}

function playerRegionLabel(regionId: string | undefined): string {
  try {
    return requirePublicRegionLabel(regionId);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("public_vocabulary_")) {
      failure(error.message);
    }
    throw error;
  }
}

function publicSentence(value: unknown, field: string): string {
  const normalized = playerPublicText(value, field)
    .replace(/(^|[。；！？])身份/gu, "$1你");
  if (normalized.length < 12 || !/[。！？]$/u.test(normalized)) {
    failure("narrative_content_fragment");
  }
  if (/^(?:你)?做出了关键选择，?现场局势随之改变。$/u.test(normalized)
    || /^任务(?:已经)?完成，?现场局势随之改变。$/u.test(normalized)
    || /^(?:这次)?(?:行动|选择)(?:已经)?(?:取得了结果|产生了影响|带来了变化)。$/u.test(normalized)
    || /现场的麻烦(?:暂时)?(?:被)?(?:压住|稳住)/u.test(normalized)
    || /后续行动(?:转入|按).{0,12}路线/u.test(normalized)
    || /推向了更有利的位置/u.test(normalized)
    || /带着本局(?:已经)?结算.{0,12}返程/u.test(normalized)) {
    failure("narrative_content_vague");
  }
  return normalized;
}

function exactKeys(value: UnknownRecord, allowed: readonly string[], field: string) {
  const allowedKeys = new Set(allowed);
  for (const key of Object.keys(value)) {
    if (LEGACY_KEYS.has(key)) failure(`legacy_field:${key}`);
    if (!allowedKeys.has(key)) failure(`${field}_field_unknown:${key}`);
  }
  for (const key of allowed) {
    if (!Object.hasOwn(value, key)) failure(`${field}_field_missing:${key}`);
  }
}

function stringArray(value: unknown, field: string, allowEmpty = false): readonly string[] {
  if (!Array.isArray(value) || (!allowEmpty && value.length === 0)) failure(`${field}_invalid`);
  const result = value.map((item, index) => nonEmptyText(item, `${field}_${index}`));
  if (new Set(result).size !== result.length) failure(`${field}_duplicate`);
  return result;
}

function safeNumber(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) failure(`${field}_invalid`);
  return value;
}

function validateNarrativeBeat(value: unknown, index: number): PlayerJourneyNarrativeBeat {
  const beat = record(value, `narrative_${index}`);
  const hasPlayerAction = Object.hasOwn(beat, "playerAction");
  exactKeys(beat, [
    "kind",
    "title",
    ...(hasPlayerAction ? ["playerAction"] : []),
    "observedConsequence",
    "whyItMatters",
    "evidenceRefs",
  ], `narrative_${index}`);
  if (!["setup", "decision", "consequence", "resolution"].includes(String(beat.kind))) {
    failure(`narrative_kind_invalid:${String(beat.kind)}`);
  }
  const kind = beat.kind as PlayerJourneyNarrativeKind;
  if (kind !== "setup" && !hasPlayerAction) failure(`narrative_player_action_missing:${kind}`);
  return {
    kind,
    title: playerPublicText(beat.title, `narrative_${index}_title`),
    ...(hasPlayerAction
      ? { playerAction: publicSentence(beat.playerAction, `narrative_${index}_player_action`) }
      : {}),
    observedConsequence: publicSentence(
      beat.observedConsequence,
      `narrative_${index}_observed_consequence`,
    ),
    whyItMatters: publicSentence(beat.whyItMatters, `narrative_${index}_why_it_matters`),
    evidenceRefs: stringArray(beat.evidenceRefs, `narrative_${index}_evidence_refs`),
  };
}

export function parsePlayerJourneyGrade(value: unknown): PlayerJourneyGrade {
  const grade = record(value, "grade");
  exactKeys(grade, ["tier", "scoreBps", "summary", "criteria"], "grade");
  if (!["未及格", "及格", "良好", "优秀", "惊世"].includes(String(grade.tier))) {
    failure(`grade_tier_invalid:${String(grade.tier)}`);
  }
  const scoreBps = safeNumber(grade.scoreBps, "grade_score_bps");
  if (scoreBps < 0 || scoreBps > 10_000) failure("grade_score_bps_range");
  if (!Array.isArray(grade.criteria) || grade.criteria.length === 0) failure("grade_criteria_invalid");
  const criteria = grade.criteria.map((item, index) => {
    const criterion = record(item, `grade_criterion_${index}`);
    exactKeys(
      criterion,
      ["key", "label", "achieved", "requirement", "evidenceRefs"],
      `grade_criterion_${index}`,
    );
    return {
      key: nonEmptyText(criterion.key, `grade_criterion_${index}_key`),
      label: playerPublicText(criterion.label, `grade_criterion_${index}_label`),
      achieved: playerPublicText(criterion.achieved, `grade_criterion_${index}_achieved`),
      requirement: playerPublicText(criterion.requirement, `grade_criterion_${index}_requirement`),
      evidenceRefs: stringArray(
        criterion.evidenceRefs,
        `grade_criterion_${index}_evidence_refs`,
        true,
      ),
    };
  });
  if (new Set(criteria.map((criterion) => criterion.key)).size !== criteria.length) {
    failure("grade_criterion_duplicate");
  }
  return {
    tier: grade.tier as SettlementTier,
    scoreBps,
    summary: playerPublicText(grade.summary, "grade_summary"),
    criteria,
  };
}

function validateLedgerLine(
  value: unknown,
  category: string,
  index: number,
  world: boolean,
): PlayerJourneyLedgerLine | PlayerJourneyWorldLedgerLine {
  const line = record(value, `settlement_${category}_${index}`);
  exactKeys(line, [
    ...(world ? ["kind"] : []),
    "label",
    "before",
    "delta",
    "after",
    "reason",
    "evidenceRefs",
  ], `settlement_${category}_${index}`);
  const before = safeNumber(line.before, `settlement_${category}_${index}_before`);
  const delta = safeNumber(line.delta, `settlement_${category}_${index}_delta`);
  const after = safeNumber(line.after, `settlement_${category}_${index}_after`);
  if (before + delta !== after) failure(`settlement_not_closed:${category}:${index}`);
  const common = {
    label: playerPublicText(line.label, `settlement_${category}_${index}_label`),
    before,
    delta,
    after,
    reason: playerPublicText(line.reason, `settlement_${category}_${index}_reason`),
    evidenceRefs: stringArray(
      line.evidenceRefs,
      `settlement_${category}_${index}_evidence_refs`,
    ),
  };
  if (!world) return common;
  if (!["npc", "faction", "region"].includes(String(line.kind))) {
    failure(`settlement_world_kind_invalid:${String(line.kind)}`);
  }
  return { kind: line.kind as PlayerJourneyWorldLedgerLine["kind"], ...common };
}

function validateSettlement(value: unknown): PlayerJourneySettlement {
  const settlement = record(value, "settlement");
  const hasNoChangeSummary = Object.hasOwn(settlement, "noChangeSummary");
  exactKeys(settlement, [
    "resourceChanges",
    "itemChanges",
    "progressionChanges",
    "worldChanges",
    ...(hasNoChangeSummary ? ["noChangeSummary"] : []),
  ], "settlement");
  for (const key of ["resourceChanges", "itemChanges", "progressionChanges", "worldChanges"] as const) {
    if (!Array.isArray(settlement[key])) failure(`settlement_${key}_invalid`);
  }
  const resourceChanges = (settlement.resourceChanges as readonly unknown[])
    .map((line, index) => validateLedgerLine(line, "resource", index, false) as PlayerJourneyLedgerLine);
  const itemChanges = (settlement.itemChanges as readonly unknown[])
    .map((line, index) => validateLedgerLine(line, "item", index, false) as PlayerJourneyLedgerLine);
  const progressionChanges = (settlement.progressionChanges as readonly unknown[])
    .map((line, index) => validateLedgerLine(line, "progression", index, false) as PlayerJourneyLedgerLine);
  const worldChanges = (settlement.worldChanges as readonly unknown[])
    .map((line, index) => validateLedgerLine(line, "world", index, true) as PlayerJourneyWorldLedgerLine);
  const lineLabels = [
    ...resourceChanges.map((line) => `resource:${line.label}`),
    ...itemChanges.map((line) => `item:${line.label}`),
    ...progressionChanges.map((line) => `progression:${line.label}`),
    ...worldChanges.map((line) => `world:${line.kind}:${line.label}`),
  ];
  if (new Set(lineLabels).size !== lineLabels.length) failure("settlement_line_duplicate");
  if (lineLabels.length === 0 && !hasNoChangeSummary) failure("settlement_no_change_summary_required");
  return {
    resourceChanges,
    itemChanges,
    progressionChanges,
    worldChanges,
    ...(hasNoChangeSummary
      ? { noChangeSummary: playerPublicText(settlement.noChangeSummary, "settlement_no_change_summary") }
      : {}),
  };
}

interface AggregatedLedgerChange {
  readonly category: JourneyAttributionLedgerCategory;
  readonly objectId: string;
  readonly label: string;
  readonly worldKind?: PlayerJourneyWorldLedgerLine["kind"];
  delta: number;
  readonly reasons: string[];
  readonly evidenceRefs: string[];
}

function ledgerFailure(code: string): never {
  throw new Error(`journey_attribution_ledger_${code}`);
}

function ledgerText(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) ledgerFailure(`${field}_required`);
  let result: string;
  try {
    result = publicV3Text(value).trim();
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("public_vocabulary_")) {
      ledgerFailure(error.message);
    }
    throw error;
  }
  if (!result) ledgerFailure(`${field}_required`);
  return result;
}

function ledgerIdentifier(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) ledgerFailure(`${field}_required`);
  return value.trim();
}

function ledgerNumber(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    ledgerFailure(`${field}_invalid`);
  }
  return value;
}

function joinedLedgerReasons(reasons: readonly string[]) {
  const unique = [...new Set(reasons.map((reason) => reason.replace(/[。；]+$/u, "")))];
  return `${unique.join("；")}。`;
}

function sortLedgerLines<T extends PlayerJourneyLedgerLine>(lines: readonly T[]): readonly T[] {
  return [...lines].sort((left, right) =>
    left.label.localeCompare(right.label, "zh-CN-u-co-pinyin"));
}

/**
 * Builds the complete public ledger from start/end projections and only the
 * canonical source events attributed to this Journey.
 */
export function buildJourneyAttributionLedger(
  input: JourneyAttributionLedgerInput,
): PlayerJourneySettlement {
  const categories = new Set<JourneyAttributionLedgerCategory>([
    "resource",
    "item",
    "progression",
    "world",
  ]);
  const attributedEventIds = new Set(input.sourceEventIds.map((eventId, index) =>
    ledgerIdentifier(eventId, `source_event_${index}`)));
  const aggregated = new Map<string, AggregatedLedgerChange>();

  for (const [index, change] of input.changes.entries()) {
    const eventId = ledgerIdentifier(change.eventId, `change_${index}_event_id`);
    if (!attributedEventIds.has(eventId)) continue;
    if (!categories.has(change.category)) ledgerFailure(`category_invalid:${String(change.category)}`);
    const objectId = ledgerIdentifier(change.objectId, `change_${index}_object_id`);
    const label = ledgerText(change.label, `change_${index}_label`);
    const reason = ledgerText(change.reason, `change_${index}_reason`);
    const delta = ledgerNumber(change.delta, `change_${index}_delta`);
    if (delta === 0) continue;
    if (change.category === "world") {
      if (!change.worldKind || !["npc", "faction", "region"].includes(change.worldKind)) {
        ledgerFailure(`world_kind_invalid:${objectId}`);
      }
    } else if (change.worldKind !== undefined) {
      ledgerFailure(`world_kind_unexpected:${change.category}:${objectId}`);
    }
    if (change.category === "resource") {
      let expectedLabel: string;
      try {
        expectedLabel = requirePublicVocabularyLabel("resource", objectId);
      } catch (error) {
        if (error instanceof Error && error.message.startsWith("public_vocabulary_")) {
          ledgerFailure(error.message);
        }
        throw error;
      }
      if (label !== expectedLabel) ledgerFailure(`resource_label_conflict:${objectId}`);
    }
    if (change.category === "progression") {
      let expectedLabel: string;
      try {
        expectedLabel = requirePublicVocabularyLabel("progression", objectId);
      } catch (error) {
        if (error instanceof Error && error.message.startsWith("public_vocabulary_")) {
          ledgerFailure(error.message);
        }
        throw error;
      }
      if (label !== expectedLabel) ledgerFailure(`progression_label_conflict:${objectId}`);
    }
    if (change.category === "world" && change.worldKind === "faction") {
      let expectedLabel: string;
      try {
        expectedLabel = requirePublicVocabularyLabel("faction", objectId);
      } catch (error) {
        if (error instanceof Error && error.message.startsWith("public_vocabulary_")) {
          ledgerFailure(error.message);
        }
        throw error;
      }
      if (label !== expectedLabel) ledgerFailure(`faction_label_conflict:${objectId}`);
    }
    if (change.category === "world" && change.worldKind === "region") {
      let expectedLabel: string;
      try {
        expectedLabel = requirePublicRegionLabel(objectId);
      } catch (error) {
        if (error instanceof Error && error.message.startsWith("public_vocabulary_")) {
          ledgerFailure(error.message);
        }
        throw error;
      }
      if (label !== expectedLabel) ledgerFailure(`region_label_conflict:${objectId}`);
    }
    const key = `${change.category}:${objectId}`;
    const current = aggregated.get(key);
    if (current) {
      if (current.label !== label || current.worldKind !== change.worldKind) {
        ledgerFailure(`metadata_conflict:${change.category}:${objectId}`);
      }
      current.delta += delta;
      if (!current.reasons.includes(reason)) current.reasons.push(reason);
      if (!current.evidenceRefs.includes(eventId)) current.evidenceRefs.push(eventId);
      continue;
    }
    aggregated.set(key, {
      category: change.category,
      objectId,
      label,
      ...(change.worldKind ? { worldKind: change.worldKind } : {}),
      delta,
      reasons: [reason],
      evidenceRefs: [eventId],
    });
  }

  const resourceChanges: PlayerJourneyLedgerLine[] = [];
  const itemChanges: PlayerJourneyLedgerLine[] = [];
  const progressionChanges: PlayerJourneyLedgerLine[] = [];
  const worldChanges: PlayerJourneyWorldLedgerLine[] = [];
  for (const change of aggregated.values()) {
    if (change.delta === 0) continue;
    const before = ledgerNumber(
      input.before[change.category]?.[change.objectId] ?? 0,
      `before_${change.category}_${change.objectId}`,
    );
    const after = ledgerNumber(
      input.after[change.category]?.[change.objectId] ?? 0,
      `after_${change.category}_${change.objectId}`,
    );
    if (before + change.delta !== after) {
      ledgerFailure(
        `not_closed:${change.category}:${change.objectId}:${before}:${change.delta}:${after}`,
      );
    }
    const line: PlayerJourneyLedgerLine = {
      label: change.label,
      before,
      delta: change.delta,
      after,
      reason: joinedLedgerReasons(change.reasons),
      evidenceRefs: Object.freeze([...change.evidenceRefs]),
    };
    if (change.category === "resource") resourceChanges.push(line);
    if (change.category === "item") itemChanges.push(line);
    if (change.category === "progression") progressionChanges.push(line);
    if (change.category === "world") {
      worldChanges.push({
        ...line,
        kind: change.worldKind as PlayerJourneyWorldLedgerLine["kind"],
      });
    }
  }

  const hasLedgerChanges = resourceChanges.length > 0
    || itemChanges.length > 0
    || progressionChanges.length > 0
    || worldChanges.length > 0;
  const result: PlayerJourneySettlement = {
    resourceChanges: sortLedgerLines(resourceChanges),
    itemChanges: sortLedgerLines(itemChanges),
    progressionChanges: sortLedgerLines(progressionChanges),
    worldChanges: sortLedgerLines(worldChanges),
    ...(!hasLedgerChanges ? { noChangeSummary: "本局资源、道具、成长和世界状态均无变化。" } : {}),
  };
  return Object.freeze(result);
}

/** Rejects anything except the complete V3 public Journey result. */
export function assertPlayerJourneyView(value: unknown): asserts value is PlayerJourneyView {
  const view = record(value, "root");
  if (view.version !== 3) failure(`version_unsupported:${String(view.version)}`);
  exactKeys(view, PLAYER_JOURNEY_VIEW_KEYS, "root");
  nonEmptyText(view.journeyId, "journey_id");

  const identity = record(view.identity, "identity");
  exactKeys(identity, ["displayName"], "identity");
  playerPublicText(identity.displayName, "identity_display_name");

  const mission = record(view.mission, "mission");
  exactKeys(mission, ["title", "hook", "objective", "stakes", "urgency"], "mission");
  for (const key of ["title", "hook", "objective", "stakes", "urgency"] as const) {
    playerPublicText(mission[key], `mission_${key}`);
  }

  const outcome = record(view.outcome, "outcome");
  exactKeys(outcome, ["status", "summary"], "outcome");
  if (outcome.status !== "completed" && outcome.status !== "failed") failure("outcome_status_invalid");
  publicSentence(outcome.summary, "outcome_summary");

  if (!Array.isArray(view.narrativeBeats)
    || view.narrativeBeats.length < 3
    || view.narrativeBeats.length > 4) {
    failure("narrative_count_invalid");
  }
  const beats = view.narrativeBeats.map(validateNarrativeBeat);
  if (new Set(beats.map((beat) => beat.kind)).size !== beats.length) {
    failure("narrative_kind_duplicate");
  }
  const prose = beats.flatMap((beat) => [beat.observedConsequence, beat.whyItMatters]);
  if (new Set(prose).size !== prose.length) failure("narrative_content_duplicate");

  parsePlayerJourneyGrade(view.grade);
  validateSettlement(view.settlement);

  const nextAction = record(view.nextAction, "next_action");
  exactKeys(nextAction, ["label", "instruction"], "next_action");
  playerPublicText(nextAction.label, "next_action_label");
  publicSentence(nextAction.instruction, "next_action_instruction");

  const continuation = record(view.continuation, "continuation");
  exactKeys(
    continuation,
    ["publicId", "resumePath", "expiresAt", "actionLabel"],
    "continuation",
  );
  const publicId = nonEmptyText(continuation.publicId, "continuation_public_id");
  if (!/^[A-Za-z0-9_-]{16,200}$/u.test(publicId)) failure("continuation_public_id_invalid");
  const resumePath = nonEmptyText(continuation.resumePath, "continuation_resume_path");
  if (resumePath !== `/epoch/continue/${publicId}`) failure("continuation_resume_path_invalid");
  const expiresAt = nonEmptyText(continuation.expiresAt, "continuation_expires_at");
  if (Number.isNaN(Date.parse(expiresAt))) failure("continuation_expires_at_invalid");
  if (continuation.actionLabel !== "复制续局信息") failure("continuation_action_label_invalid");
}

interface CanonicalPlayerJourneyEpisode {
  readonly episodeId: string;
  readonly facts: ServerJourneyEpisodeFacts;
  readonly beat: JourneyEpisodeStoryBeat;
  readonly resolution?: JourneyActionResolution;
}

function canonicalEpisode(
  input: BuildPlayerJourneyViewInput,
  episode: PlayerJourneyEpisode,
  index: number,
): CanonicalPlayerJourneyEpisode {
  const field = `episode_${index}`;
  const episodeId = nonEmptyText(episode.episodeId, `${field}_id`);
  const facts = episode.serverFacts;
  if (facts.journeyId !== input.journeyId
    || facts.episodeId !== episodeId
    || facts.verification.journeyId !== input.journeyId
    || facts.verification.episodeId !== episodeId) {
    failure(`${field}_binding_invalid`);
  }
  const beat = facts.storyBeat;
  if (!beat) failure(`${field}_story_beat_missing`);
  stringArray(facts.sourceEventIds, `${field}_source_event_ids`);
  const resolution = beat.selectedAction.resolution;
  if (resolution) {
    if (resolution.authority !== "server"
      || resolution.ruleVersion !== JOURNEY_ACTION_RESOLUTION_RULE_VERSION
      || !resolution.decisionKeyId.trim()
      || !/^sha256:[0-9a-f]{64}$/u.test(resolution.inputHash)) {
      failure(`${field}_resolution_invalid`);
    }
    if (beat.selectedAction.completionKind !== undefined
      && beat.selectedAction.completionKind !== resolution.completionKind) {
      failure(`${field}_resolution_conflict`);
    }
  }
  return { episodeId, facts, beat, ...(resolution ? { resolution } : {}) };
}

function evidenceRefs(
  episode: CanonicalPlayerJourneyEpisode,
  field: string,
  requireResolution = false,
) {
  if (requireResolution && !episode.resolution) failure(`${field}_resolution_missing`);
  return stringArray([...new Set([
    ...episode.facts.sourceEventIds,
    ...(episode.resolution
      ? [episode.resolution.decisionKeyId, episode.resolution.inputHash]
      : []),
  ])], `${field}_evidence_refs`);
}

function worldCommitEvidence(worldCommit: JourneyWorldCommit) {
  if (worldCommit.status === "solidified" && !worldCommit.commitEventId?.trim()) {
    failure("world_commit_event_missing");
  }
  return stringArray([...new Set([
    worldCommit.settlementId,
    ...(worldCommit.commitEventId ? [worldCommit.commitEventId] : []),
    ...worldCommit.sourceEventIds,
  ])], "world_commit_evidence_refs");
}

function riskLabel(risk: "low" | "medium" | "high") {
  if (risk === "low") return "低";
  if (risk === "medium") return "中";
  return "高";
}

function selectedChoiceSentence(label: string) {
  const normalized = label.trim().replace(/^选择(?=[“"])/u, "");
  return normalized.startsWith("“")
    ? `你选择${normalized}。`
    : `你选择“${normalized}”。`;
}

function actionLabelFragment(label: string) {
  return label.trim().replace(/[。！？]+$/u, "");
}

function combinedOutcomeSummary(
  primary: string | undefined,
  final: string,
) {
  const parts = [primary, final]
    .flatMap((value) => value?.trim() ? [value.trim().replace(/[。；]+$/u, "")] : [])
    .filter((value, index, values) => values.indexOf(value) === index);
  return `${parts.join("；")}。`;
}

export function composePlayerJourneyOutcomeSummary(
  primary: string | undefined,
  final: string,
) {
  return publicSentence(combinedOutcomeSummary(primary, final), "outcome_summary");
}

function selectedDecision(
  input: BuildPlayerJourneyViewInput,
  episodes: readonly CanonicalPlayerJourneyEpisode[],
) {
  const choiceObjective = input.taskPlan.objectives.find((objective) => objective.kind === "choice");
  if (!choiceObjective) failure("choice_missing");
  const choiceEpisode = episodes.find((episode) =>
    episode.beat.selectedAction.taskObjectiveId === choiceObjective.objectiveId);
  const choiceResolution = choiceEpisode?.resolution;
  if (!choiceEpisode || !choiceResolution) {
    if (input.canonicalSettlement.grade.tier !== "未及格") {
      failure("choice_episode_resolution_missing");
    }
    const failedDecisionEpisode = [...episodes].reverse().find((episode) =>
      episode.resolution
      && episode.beat.phase !== "arrival"
      && episode.beat.phase !== "return");
    const failedDecisionResolution = failedDecisionEpisode?.resolution;
    const failedDecision = failedDecisionEpisode?.beat.selectedAction;
    if (!failedDecisionEpisode
      || !failedDecisionResolution
      || !failedDecision?.label?.trim()
      || !failedDecision.risk) {
      failure("failed_decision_resolution_missing");
    }
    return {
      choiceEpisode: failedDecisionEpisode,
      choiceResolution: failedDecisionResolution,
      signedAction: {
        label: failedDecision.label,
        risk: failedDecision.risk,
      },
      decisionWhy: `这项选择以${riskLabel(failedDecision.risk)}风险结束了本局，主线目标没有完成。`,
      decisionObserved: failedDecision.intent?.trim()
        ? `你采用的具体做法是：${failedDecision.intent.trim()}`
        : `你尝试了这项操作：${actionLabelFragment(failedDecision.label)}，但没有完成主线目标。`,
      selectedRoute: undefined,
      consequenceEpisode: undefined,
      consequenceAction: undefined,
      consequenceObjective: undefined,
    };
  }
  const signedAction = choiceObjective.actions.find((action) =>
    action.optionKey === choiceEpisode.beat.selectedAction.optionKey);
  if (!signedAction
    || signedAction.risk !== choiceEpisode.beat.selectedAction.risk
    || signedAction.label.trim() !== choiceEpisode.beat.selectedAction.label.trim()) {
    failure("choice_not_signed");
  }
  const route = input.taskPlan.routes.find((candidate) => candidate.routeId === signedAction.selectsRouteId);
  if (!route) failure("choice_route_missing");
  const consequenceEpisode = episodes.find((episode) =>
    episode !== choiceEpisode
    && episode.beat.selectedAction.taskObjectiveId !== undefined
    && route.objectiveIds.includes(episode.beat.selectedAction.taskObjectiveId));
  if (!consequenceEpisode && input.canonicalSettlement.grade.tier !== "未及格") {
    failure("choice_route_not_realized");
  }
  let consequenceAction: JourneyGeneratedTaskPlan["objectives"][number]["actions"][number] | undefined;
  let consequenceObjective: JourneyGeneratedTaskPlan["objectives"][number] | undefined;
  if (consequenceEpisode) {
    consequenceObjective = input.taskPlan.objectives.find((objective) =>
      objective.objectiveId === consequenceEpisode.beat.selectedAction.taskObjectiveId
      && route.objectiveIds.includes(objective.objectiveId));
    consequenceAction = consequenceObjective?.actions.find((action) =>
      action.optionKey === consequenceEpisode.beat.selectedAction.optionKey);
    if (!consequenceEpisode.resolution
      || !consequenceObjective
      || !consequenceAction
      || consequenceAction.risk !== consequenceEpisode.beat.selectedAction.risk
      || consequenceAction.label.trim() !== consequenceEpisode.beat.selectedAction.label.trim()) {
      failure("choice_route_action_not_signed");
    }
  }
  return {
    choiceEpisode,
    choiceResolution,
    signedAction,
    decisionWhy: `这项选择把本局做法定为“${route.title}”，并承担${riskLabel(signedAction.risk)}风险。`,
    decisionObserved: choiceResolution.summary,
    selectedRoute: route,
    consequenceEpisode,
    consequenceAction,
    consequenceObjective,
  };
}

/**
 * Builds the single public V3 Journey result from canonical, already-settled
 * inputs. Grade and ledger derivation are separate pure steps and are never
 * repeated by HTML, MCP, or other consumers.
 */
export function buildPlayerJourneyView(input: BuildPlayerJourneyViewInput): PlayerJourneyView {
  if (input.canonicalSettlement.journeyId !== input.journeyId) {
    failure("settlement_journey_mismatch");
  }
  const grade = input.canonicalSettlement.grade;
  if (grade.tier !== input.worldCommit.completionTier
    || grade.scoreBps !== input.worldCommit.completionScoreBps) {
    failure("grade_conflict");
  }
  if (!input.identity.agentId.trim() || !input.journeyId.trim()) failure("identity_required");

  const canonicalEpisodes = input.episodes.map((episode, index) => canonicalEpisode(input, episode, index));
  const {
    choiceEpisode,
    choiceResolution,
    signedAction,
    decisionWhy,
    decisionObserved,
    selectedRoute,
    consequenceEpisode,
    consequenceAction,
    consequenceObjective,
  } = selectedDecision(input, canonicalEpisodes);
  const arrival = canonicalEpisodes.find((episode) => episode.beat.phase === "arrival");
  const returned = canonicalEpisodes.find((episode) => episode.beat.phase === "return");
  if (!arrival || !returned) failure("narrative_episode_missing");
  const completed = grade.tier !== "未及格";
  const settlement = buildJourneyAttributionLedger(input.attributionLedger);
  const routeResolutionEpisodes = selectedRoute
    ? canonicalEpisodes.filter((episode) =>
        episode.resolution
        && episode.beat.selectedAction.taskObjectiveId !== undefined
        && selectedRoute.objectiveIds.includes(episode.beat.selectedAction.taskObjectiveId))
    : [];
  const resolutionEpisode = routeResolutionEpisodes.at(-1) ?? consequenceEpisode ?? choiceEpisode;
  const resolutionDecision = resolutionEpisode.resolution ?? choiceResolution;
  const resolutionActionLabel = resolutionEpisode.beat.selectedAction.label;
  if (!resolutionActionLabel?.trim()) failure("resolution_action_missing");
  const beats: PlayerJourneyNarrativeBeat[] = [{
    kind: "setup",
    title: playerPublicText(input.taskPlan.title, "narrative_setup_title"),
    observedConsequence: publicSentence(arrival.beat.outcomeSummary, "narrative_setup_consequence"),
    whyItMatters: publicSentence(
      input.taskPlan.playerBrief.failureConsequence,
      "narrative_setup_significance",
    ),
    evidenceRefs: evidenceRefs(arrival, "narrative_setup"),
  }, {
    kind: "decision",
    title: playerPublicText(choiceEpisode.beat.sceneTitle, "narrative_decision_title"),
    playerAction: publicSentence(
      selectedChoiceSentence(signedAction.label),
      "narrative_decision_action",
    ),
    observedConsequence: publicSentence(
      decisionObserved,
      "narrative_decision_consequence",
    ),
    whyItMatters: publicSentence(
      decisionWhy,
      "narrative_decision_significance",
    ),
    evidenceRefs: evidenceRefs(choiceEpisode, "narrative_decision", true),
  }];
  if (consequenceEpisode
    && consequenceEpisode !== resolutionEpisode
    && consequenceAction
    && consequenceObjective
    && consequenceEpisode.resolution) {
    const succeeded = consequenceEpisode.resolution.completionKind === "complete";
    beats.push({
      kind: "consequence",
      title: playerPublicText(consequenceEpisode.beat.sceneTitle, "narrative_consequence_title"),
      playerAction: publicSentence(
        `你随后执行：${actionLabelFragment(consequenceAction.label)}。`,
        "narrative_consequence_action",
      ),
      observedConsequence: publicSentence(
        consequenceEpisode.resolution.summary,
        "narrative_consequence_observed",
      ),
      whyItMatters: publicSentence(
        succeeded
          ? `这一步完成了“${consequenceObjective.title}”，并直接推进了本局任务。`
          : `这一步没有完成“${consequenceObjective.title}”，本局因此保留失败后果。`,
        "narrative_consequence_significance",
      ),
      evidenceRefs: evidenceRefs(consequenceEpisode, "narrative_consequence", true),
    });
  }
  const regionLabel = playerRegionLabel(input.worldCommit.regionId);
  const resolutionSignificance = input.worldCommit.status === "solidified"
    ? `这次结果已经改变${regionLabel}的公开状态，后续任务会承接这项变化。`
    : input.worldCommit.reason === "main_incomplete"
      ? "本局主线没有完成，现场变化没有保留下来，下一局仍需补足未完成的目标。"
      : "本局结果没有达到长期保留的条件，现场变化不会影响后续任务。";
  beats.push({
    kind: "resolution",
    title: completed ? "任务结论" : "未完成的后果",
    playerAction: publicSentence(
      completed
        ? `你完成了这项操作：${actionLabelFragment(resolutionActionLabel)}。`
        : `你尝试了这项操作：${actionLabelFragment(resolutionActionLabel)}，但本局目标没有完成。`,
      "narrative_resolution_action",
    ),
    observedConsequence: publicSentence(
      resolutionDecision.summary,
      "narrative_resolution_consequence",
    ),
    whyItMatters: publicSentence(resolutionSignificance, "narrative_resolution_significance"),
    evidenceRefs: stringArray([...new Set([
      ...evidenceRefs(returned, "narrative_resolution_episode"),
      ...evidenceRefs(resolutionEpisode, "narrative_resolution_decision", true),
      ...worldCommitEvidence(input.worldCommit),
    ])], "narrative_resolution_evidence_refs"),
  });

  const view: PlayerJourneyView = {
    version: 3,
    journeyId: input.journeyId,
    identity: {
      displayName: playerPublicText(input.identity.displayName, "identity_display_name"),
    },
    mission: {
      title: playerPublicText(input.taskPlan.title, "mission_title"),
      hook: playerPublicText(input.taskPlan.playerBrief.incident, "mission_hook"),
      objective: playerPublicText(input.taskPlan.primaryObjective, "mission_objective"),
      stakes: playerPublicText(input.taskPlan.playerBrief.failureConsequence, "mission_stakes"),
      urgency: playerPublicText(input.taskPlan.playerBrief.urgency, "mission_urgency"),
    },
    outcome: {
      status: completed ? "completed" : "failed",
      summary: composePlayerJourneyOutcomeSummary(
        consequenceEpisode?.resolution?.summary,
        resolutionDecision.summary,
      ),
    },
    narrativeBeats: beats,
    grade,
    settlement,
    nextAction: input.nextAction,
    continuation: input.continuation,
  };
  assertPlayerJourneyView(view);
  return Object.freeze(view);
}
