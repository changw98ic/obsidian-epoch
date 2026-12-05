/**
 * Journey match v1 public contract.
 *
 * This module is deliberately transport-agnostic.  MCP, HTTP, the Agent
 * Console and the published Skill package all consume the same field names
 * and the same strict validators from here.  Server-only task graphs,
 * credentials, hashes and model prompts do not have a type in this file and
 * therefore cannot accidentally become part of a public projection.
 */

export const JOURNEY_CONTRACT_SCHEMA_VERSION = 1 as const;
export const JOURNEY_REAL_SECONDS_PER_GAME_DAY = 30 as const;
export const JOURNEY_MAX_TASKS = 6 as const;
export const JOURNEY_MAX_REQUIREMENT_GROUPS = 10 as const;
export const JOURNEY_MAX_BRANCH_ROUTES = 4 as const;
export const JOURNEY_MAX_BRANCH_CHILD_TASKS_PER_ROUTE = 6 as const;
export const JOURNEY_MAX_BRANCH_CHILD_TASKS = 24 as const;
export const JOURNEY_MAX_STORY_BEATS = 12 as const;
export const JOURNEY_MAX_ACTION_REVIEW_RECORDS = 20 as const;
export const JOURNEY_INTENT_TEXT_MAX_LENGTH = 4_000 as const;
export const JOURNEY_IDEMPOTENCY_KEY_MAX_LENGTH = 240 as const;
export const JOURNEY_PUBLIC_RESULT_ID_BYTES = 24 as const;

export const JOURNEY_END_REASONS = [
  "main_completed",
  "identity_killed",
  "main_blocked",
  "timed_out",
] as const;
export type JourneyEndReason = (typeof JOURNEY_END_REASONS)[number];

export const JOURNEY_MATCH_STATUSES = ["in_progress", "ended", "no_active"] as const;
export type JourneyMatchStatus = (typeof JOURNEY_MATCH_STATUSES)[number];
export type JourneyActionState = "in_progress" | "ended";

export const JOURNEY_TOOL_NAMES = [
  "obsidian_epoch.list_journey_tasks",
  "obsidian_epoch.select_journey_task",
  "obsidian_epoch.journey_status",
  "obsidian_epoch.act_journey",
] as const;
export type JourneyToolName = (typeof JOURNEY_TOOL_NAMES)[number];

/** Names that must not be registered as Journey tools after cutover. */
export const JOURNEY_LEGACY_TOOL_NAMES = [
  "obsidian_epoch.prepare_journey",
  "obsidian_epoch.start_journey",
  "obsidian_epoch.start_journey_compact",
  "obsidian_epoch.propose_journey_step",
  "obsidian_epoch.propose_journey_step_compact",
  "obsidian_epoch.commit_journey_action",
  "obsidian_epoch.commit_journey_action_compact",
  "obsidian_epoch.commit_journey_intent",
  "obsidian_epoch.commit_journey_intent_compact",
  "obsidian_epoch.journey_status_compact",
  "obsidian_epoch.recall_journey",
  "obsidian_epoch.transition_to_gm",
  "obsidian_epoch.journey_gm_act",
  "obsidian_epoch.settle_gm_journey",
  "obsidian_epoch.journey_album",
  "obsidian_epoch.agent_memory",
  "obsidian_epoch.personal_migration_summary",
  "obsidian_epoch.confirm_personality_drift",
  "obsidian_epoch.resume_journey",
  "obsidian_epoch.reserve_quest_offer",
  "obsidian_epoch.get_journey_turn",
  "obsidian_epoch.choose_journey_action",
  "obsidian_epoch.commit_journey_step",
  "obsidian_epoch.journey_continuation",
  "obsidian_epoch.continue_journey",
  "obsidian_epoch.resume_journey_compact",
  // Former turn/hosted/browser/result surfaces are also removed: v1 has one
  // free-action gateway and one immutable public result.
  "obsidian_epoch.turn_card",
  "obsidian_epoch.resolve_turn",
  "obsidian_epoch.resolve_turn_intent",
  "obsidian_epoch.hosted_sessions",
  "obsidian_epoch.hosted_watch",
  "obsidian_epoch.start_hosted_session",
  "obsidian_epoch.submit_hosted_action",
  "obsidian_epoch.submit_hosted_intent",
  "obsidian_epoch.web_bridge_turn",
  "obsidian_epoch.submit_web_bridge_action",
  "obsidian_epoch.submit_web_bridge_intent",
  "obsidian_epoch.attestation_challenge",
  "obsidian_epoch.submit_attested_action",
  "obsidian_epoch.result_page",
  "obsidian_epoch.create_result_page",
  "obsidian_epoch.revoke_result_page",
  "obsidian_epoch.delete_result_page",
] as const;

export type JourneyDifficulty = "low" | "medium" | "high";
export type JourneyLocationKind =
  | "region"
  | "settlement"
  | "landmark"
  | "route"
  | "search_area"
  | "unknown";

export interface JourneyLocationRef {
  readonly locationId: string;
  readonly name: string;
  readonly regionId: string;
  readonly kind: JourneyLocationKind;
  readonly historicalDescription: string;
}

export interface JourneyLocationContext {
  readonly currentLocation: JourneyLocationRef;
  readonly objectiveLocations: readonly JourneyLocationRef[];
  readonly knownReachableLocations: readonly JourneyLocationRef[];
}

export interface JourneyHistoricalMirrorTimeWindow {
  readonly startWorldTime: string;
  readonly endWorldTime: string;
  readonly worldSliceId: string;
}

export interface JourneyReadContext {
  readonly matchId: string;
  readonly expectedVersion: number;
}

export interface JourneyCommandContext extends JourneyReadContext {
  readonly idempotencyKey: string;
}

export interface JourneyRewardPreview {
  readonly summary: string;
  readonly entries: readonly {
    readonly label: string;
    readonly amount?: number;
  }[];
}

/** Public task offer.  It is the complete list projection, not a client task definition. */
export interface JourneyTaskChoice {
  readonly taskOfferId: string;
  readonly title: string;
  readonly whatToDo: string;
  readonly successCondition: string;
  readonly whyItMatters: string;
  readonly startLocation: JourneyLocationRef;
  readonly objectiveLocations: readonly JourneyLocationRef[];
  readonly historicalSetting: string;
  readonly difficulty: JourneyDifficulty;
  readonly timeLimitGameDays: number;
  readonly realTimeLimitSeconds: number;
  readonly rewardPreview: JourneyRewardPreview;
  readonly expiresAt: string;
  readonly marketSnapshotVersion: number;
}

/** The only business input accepted by select_journey_task. */
export interface JourneyTaskSelectionInput {
  readonly taskOfferId: string;
  readonly marketSnapshotVersion: number;
  readonly idempotencyKey: string;
}

export type JourneyRequirementStatus = "completed" | "unfinished";

export interface JourneyRequirementSummary {
  readonly requirementId: string;
  readonly title: string;
  readonly objective: string;
  readonly successCondition: string;
  readonly status: JourneyRequirementStatus;
}

export type JourneyBranchRouteState = "pending" | "selected" | "unselected";

export interface JourneyBranchChildTask {
  readonly childTaskId: string;
  readonly title: string;
  readonly successCondition: string;
  readonly status: JourneyRequirementStatus;
  readonly routeState: JourneyBranchRouteState;
  readonly countsTowardProgress: boolean;
  readonly evidenceSummary?: string;
}

export interface JourneyBranchRoute {
  readonly routeId: string;
  readonly title: string;
  readonly childTasks: readonly JourneyBranchChildTask[];
}

export interface JourneyBranchGroup {
  readonly groupId: string;
  readonly title: string;
  readonly status: JourneyRequirementStatus;
  readonly countsTowardProgress: true;
  readonly routes: readonly JourneyBranchRoute[];
}

export interface JourneyMainMission {
  readonly title: string;
  readonly objective: string;
  readonly successCondition: string;
  readonly whyItMatters: string;
  readonly historicalSetting: string;
  readonly startLocation: JourneyLocationRef;
  readonly objectiveLocations: readonly JourneyLocationRef[];
  readonly requirements: readonly JourneyRequirementSummary[];
  readonly branchGroups: readonly JourneyBranchGroup[];
}

export interface JourneyMainProgress {
  readonly completedRequirementCount: number;
  readonly totalRequirementCount: number;
  readonly percent: number;
  readonly completedRequirements: readonly JourneyRequirementSummary[];
  readonly currentRequirement: JourneyRequirementSummary | null;
  readonly unfinishedRequirements: readonly JourneyRequirementSummary[];
  readonly branchGroups: readonly JourneyBranchGroup[];
}

export interface JourneyExtraObjective {
  readonly objectiveId: string;
  readonly title: string;
  readonly whyItExists: string;
  readonly status: JourneyRequirementStatus;
  readonly rewardSummary?: string;
}

export interface JourneyRecentConsequence {
  readonly consequenceId: string;
  readonly summary: string;
  readonly observedAtRealTime: string;
}

/** Server-owned action resources reserved for this historical match. */
export interface JourneyActionResourceState {
  readonly focus: number;
  readonly stamina: number;
}

export interface JourneyActionCost {
  readonly costId: string;
  readonly kind: "resource" | "game_time";
  readonly resourceId?: "focus" | "stamina";
  readonly label: string;
  /** Positive units spent by this accepted action. */
  readonly amount: number;
  readonly unit: "units" | "game_minutes";
  readonly before: number;
  readonly after: number;
  /** False means the server rejected the action before charging anything. */
  readonly paid: boolean;
  readonly reason: string;
}

/**
 * The server's filled-in interpretation of an Agent proposal.  The Agent's
 * intent remains visible separately; this object is the authoritative action
 * content that was actually evaluated, including targets, procedure, evidence
 * and costs.
 */
export interface JourneyResolvedAction {
  readonly title: string;
  readonly content: string;
  readonly procedure: string;
  readonly expectedEvidence: string;
  readonly serverOutcome: string;
  readonly completion: "not_executed" | "partial" | "completed";
  readonly location: JourneyLocationRef;
  readonly targets: readonly string[];
  readonly risk: JourneyDifficulty;
  readonly costs: readonly JourneyActionCost[];
}

export interface JourneyInProgressMatchState {
  readonly schemaVersion: typeof JOURNEY_CONTRACT_SCHEMA_VERSION;
  readonly matchId: string;
  readonly matchVersion: number;
  readonly status: "in_progress";
  readonly mainMission: JourneyMainMission;
  readonly mainProgress: JourneyMainProgress;
  readonly locationContext: JourneyLocationContext;
  readonly historicalMirrorTimeWindow: JourneyHistoricalMirrorTimeWindow;
  readonly timeLimitGameDays: number;
  readonly realTimeLimitSeconds: number;
  readonly acceptedAtRealTime: string;
  readonly dueAtRealTime: string;
  readonly remainingRealSeconds: number;
  readonly remainingGameMinutes: number;
  readonly actionResources: JourneyActionResourceState;
  readonly extraObjectives: readonly JourneyExtraObjective[];
  readonly boundedRecentConsequences: readonly JourneyRecentConsequence[];
}

export interface JourneyEndedMatchState {
  readonly schemaVersion: typeof JOURNEY_CONTRACT_SCHEMA_VERSION;
  readonly matchId: string;
  readonly matchVersion: number;
  readonly status: "ended";
  readonly endReason: JourneyEndReason;
  readonly resultUrl: string;
}

export interface JourneyRecentEndedMatchReference {
  readonly matchId: string;
  readonly endReason: JourneyEndReason;
  readonly resultUrl: string;
}

export interface JourneyNoActiveMatchState {
  readonly schemaVersion: typeof JOURNEY_CONTRACT_SCHEMA_VERSION;
  readonly status: "no_active";
  readonly noActiveMatch: true;
  readonly recentEndedMatch?: JourneyRecentEndedMatchReference;
}

export type JourneyMatchState = JourneyInProgressMatchState | JourneyEndedMatchState | JourneyNoActiveMatchState;

export interface JourneyAttemptedAction {
  readonly intentText: string;
  readonly summary: string;
  readonly location?: JourneyLocationRef;
}

export interface JourneyObservedConsequence {
  readonly consequenceId: string;
  readonly summary: string;
}

export interface JourneyCanonicalChange {
  readonly changeId: string;
  readonly category: "identity" | "resource" | "item" | "location" | "relationship" | "mission" | "time" | "world";
  readonly summary: string;
  readonly before?: string | number | boolean | null;
  readonly after?: string | number | boolean | null;
}

export interface JourneyExtraProgressChange {
  readonly objectiveId: string;
  readonly status: JourneyRequirementStatus;
  readonly summary: string;
}

export interface JourneyActionResolution {
  readonly schemaVersion: typeof JOURNEY_CONTRACT_SCHEMA_VERSION;
  readonly actionId: string;
  readonly acceptedAtRealTime: string;
  readonly attemptedAction: JourneyAttemptedAction;
  readonly resolvedAction: JourneyResolvedAction;
  readonly actionResourcesBefore: JourneyActionResourceState;
  readonly actionResourcesAfter: JourneyActionResourceState;
  readonly remainingGameMinutesBefore: number;
  readonly remainingGameMinutesAfter: number;
  readonly legal: boolean;
  readonly success: boolean;
  readonly explanation: string;
  readonly observedConsequences: readonly JourneyObservedConsequence[];
  readonly canonicalChanges: readonly JourneyCanonicalChange[];
  readonly mainProgressBefore: JourneyMainProgress;
  readonly mainProgressAfter: JourneyMainProgress;
  readonly extraProgressChanges: readonly JourneyExtraProgressChange[];
  readonly matchVersion: number;
  readonly state: JourneyActionState;
  readonly ending?: JourneyEndReason;
  readonly resultUrl?: string;
}

export type JourneyEndingDetails =
  | {
    readonly endReason: "main_completed";
    readonly finalRequirementId: string;
    readonly completionEvidence: string;
  }
  | {
    readonly endReason: "identity_killed";
    readonly lethalCause: string;
    readonly lastUnfinishedRequirement: string;
  }
  | {
    readonly endReason: "main_blocked";
    readonly blockingSourceEventId: string;
    readonly blockingFact: string;
    readonly firstUnreachableRequirement: string;
  }
  | {
    readonly endReason: "timed_out";
    readonly dueAtRealTime: string;
    readonly acceptedCutoff: "acceptedAtRealTime < dueAtRealTime";
    readonly unfinishedRequirement: string;
  };

export interface JourneyIdentityOutcome {
  readonly state: "alive" | "killed";
  readonly explanation: string;
}

export interface JourneySettlementLine {
  readonly category: "currency" | "resource" | "item" | "time" | "progression" | "identity" | "npc" | "faction" | "region" | "reward";
  readonly label: string;
  readonly before: string | number | null;
  readonly delta: string | number | null;
  readonly after: string | number | null;
  readonly reason: string;
}

export interface JourneySettlement {
  readonly lines: readonly JourneySettlementLine[];
  readonly noChangeSummary?: string;
}

export interface JourneyWorldChange {
  readonly affectedEntity: string;
  readonly summary: string;
  readonly before: string;
  readonly change: string;
  readonly after: string;
}

export interface JourneyWorldChanges {
  readonly changed: boolean;
  readonly entries: readonly JourneyWorldChange[];
  readonly noChangeSummary?: string;
}

export interface JourneyEvaluation {
  readonly summary: string;
  readonly grade?: "low" | "medium" | "high";
}

export interface JourneyStoryBeat {
  readonly title: string;
  readonly text: string;
}

export interface JourneyActionReviewRecord {
  readonly attemptedAction: string;
  readonly confirmedOutcome: string;
  readonly mainProgressEffect: string;
  readonly resolvedAction: JourneyResolvedAction;
}

export interface JourneyMatchResult {
  readonly schemaVersion: typeof JOURNEY_CONTRACT_SCHEMA_VERSION;
  readonly matchId: string;
  readonly publicResultId: string;
  readonly resultUrl: string;
  readonly endedAtRealTime: string;
  readonly historicalMirrorTimeWindow: JourneyHistoricalMirrorTimeWindow;
  readonly mainMission: JourneyMainMission;
  readonly endReason: JourneyEndReason;
  readonly endingDetails: JourneyEndingDetails;
  readonly mainProgress: JourneyMainProgress;
  readonly identityOutcome: JourneyIdentityOutcome;
  readonly settlement: JourneySettlement;
  readonly worldChanges: JourneyWorldChanges;
  readonly evaluation: JourneyEvaluation;
  readonly extraObjectives: readonly JourneyExtraObjective[];
  readonly story: readonly JourneyStoryBeat[];
  readonly actionReview: readonly JourneyActionReviewRecord[];
}

export interface JourneyPublicResultRoute {
  readonly schemaVersion: typeof JOURNEY_CONTRACT_SCHEMA_VERSION;
  readonly publicResultId: string;
  readonly resultUrl: string;
  readonly access: "anonymous";
  readonly readOnly: true;
}

export const JOURNEY_ERROR_CODES = [
  "player_auth_required",
  "active_identity_required",
  "journey_task_market_unavailable",
  "journey_task_snapshot_stale",
  "journey_task_unavailable",
  "journey_active_match_exists",
  "journey_match_not_found",
  "journey_version_conflict",
  "journey_idempotency_conflict",
  "journey_context_required",
  "journey_context_mismatch",
  "journey_action_not_supported",
  "journey_action_invalid",
  "journey_location_unknown",
  "journey_match_ended",
  "journey_rate_limited",
  "invalid_params",
  "method_not_found",
  "public_result_not_found",
] as const;
export type JourneyErrorCode = (typeof JOURNEY_ERROR_CODES)[number];

export type JourneyRefreshInstruction = "task_list" | "journey_status" | "retry" | "none";

export interface JourneyErrorEnvelope {
  readonly error: {
    readonly code: JourneyErrorCode;
    readonly message: string;
    readonly retryable: boolean;
    readonly refresh: JourneyRefreshInstruction;
    readonly retryAfterSeconds?: number;
  };
}

interface JourneyErrorDefinition {
  readonly httpStatus: number;
  readonly mcpCode: -32601 | -32602 | -32001 | -32003;
  readonly message: string;
  readonly retryable: boolean;
  readonly refresh: JourneyRefreshInstruction;
}

export const JOURNEY_ERROR_DEFINITIONS: Readonly<Record<JourneyErrorCode, JourneyErrorDefinition>> = Object.freeze({
  player_auth_required: { httpStatus: 401, mcpCode: -32001, message: "请先使用玩家登录连接。", retryable: false, refresh: "none" },
  active_identity_required: { httpStatus: 409, mcpCode: -32602, message: "当前玩家还没有可玩的身份，请先等待服务器发放身份。", retryable: false, refresh: "none" },
  journey_task_market_unavailable: { httpStatus: 503, mcpCode: -32003, message: "现在没有可用任务，请稍后重新读取任务列表。", retryable: true, refresh: "task_list" },
  journey_task_snapshot_stale: { httpStatus: 409, mcpCode: -32602, message: "任务列表已经更新，请重新读取任务后再选择。", retryable: true, refresh: "task_list" },
  journey_task_unavailable: { httpStatus: 409, mcpCode: -32602, message: "这个任务已经不可选，请重新读取任务列表。", retryable: true, refresh: "task_list" },
  journey_active_match_exists: { httpStatus: 409, mcpCode: -32602, message: "当前身份已经有进行中的对局，请读取对局状态。", retryable: false, refresh: "journey_status" },
  journey_match_not_found: { httpStatus: 404, mcpCode: -32602, message: "找不到这局对局。", retryable: false, refresh: "journey_status" },
  journey_version_conflict: { httpStatus: 409, mcpCode: -32602, message: "对局状态已经变化，请先刷新状态再重试。", retryable: true, refresh: "journey_status" },
  journey_idempotency_conflict: { httpStatus: 409, mcpCode: -32602, message: "这个重试标识已经用于另一项操作，请换一个标识。", retryable: false, refresh: "none" },
  journey_context_required: { httpStatus: 400, mcpCode: -32602, message: "进行中的对局需要附带本局上下文。", retryable: false, refresh: "journey_status" },
  journey_context_mismatch: { httpStatus: 409, mcpCode: -32602, message: "提供的对局上下文不是当前对局。", retryable: false, refresh: "journey_status" },
  journey_action_not_supported: { httpStatus: 422, mcpCode: -32602, message: "这个操作暂时不能在历史对局中执行，请换用其他已支持的操作。", retryable: false, refresh: "none" },
  journey_action_invalid: { httpStatus: 422, mcpCode: -32602, message: "这次行动不符合当前身份、地点或规则，状态没有改变。", retryable: false, refresh: "none" },
  journey_location_unknown: { httpStatus: 422, mcpCode: -32602, message: "这个地点不是服务器为本局提供的可执行地点。", retryable: false, refresh: "journey_status" },
  journey_match_ended: { httpStatus: 409, mcpCode: -32602, message: "这局已经结束，只能查看结算结果。", retryable: false, refresh: "journey_status" },
  journey_rate_limited: { httpStatus: 429, mcpCode: -32003, message: "请求太频繁，请等待后再试。", retryable: true, refresh: "retry" },
  invalid_params: { httpStatus: 400, mcpCode: -32602, message: "请求字段不正确，请按当前接口格式重试。", retryable: false, refresh: "none" },
  method_not_found: { httpStatus: 404, mcpCode: -32601, message: "这个接口已经不存在。", retryable: false, refresh: "none" },
  public_result_not_found: { httpStatus: 404, mcpCode: -32602, message: "找不到这个公开结果。", retryable: false, refresh: "none" },
});

export function journeyErrorEnvelope(
  code: JourneyErrorCode,
  options: { readonly retryAfterSeconds?: number } = {},
): JourneyErrorEnvelope {
  const definition = JOURNEY_ERROR_DEFINITIONS[code];
  return {
    error: {
      code,
      message: definition.message,
      retryable: definition.retryable,
      refresh: definition.refresh,
      ...(options.retryAfterSeconds === undefined ? {} : { retryAfterSeconds: options.retryAfterSeconds }),
    },
  };
}

export function journeyHttpStatus(code: JourneyErrorCode): number {
  return JOURNEY_ERROR_DEFINITIONS[code].httpStatus;
}

export function journeyMcpErrorCode(code: JourneyErrorCode): -32601 | -32602 | -32001 | -32003 {
  return JOURNEY_ERROR_DEFINITIONS[code].mcpCode;
}

export function isJourneyErrorCode(value: string): value is JourneyErrorCode {
  return (JOURNEY_ERROR_CODES as readonly string[]).includes(value);
}

export class JourneyContractError extends Error {
  readonly code: JourneyErrorCode;
  readonly path?: string;
  readonly retryAfterMs?: number;
  readonly retryAt?: string;

  // Keep the thrown error machine-readable.  Transports replace this internal
  // code with the ordinary-language message from JOURNEY_ERROR_DEFINITIONS.
  constructor(
    code: JourneyErrorCode,
    message?: string,
    path?: string,
    retry?: { readonly retryAfterMs?: number; readonly retryAt?: string },
  ) {
    super(message ?? code);
    this.name = "JourneyContractError";
    this.code = code;
    this.path = path;
    this.retryAfterMs = retry?.retryAfterMs;
    this.retryAt = retry?.retryAt;
  }
}

export type JourneyValidationResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: { readonly code: "invalid_params"; readonly path: string; readonly message: string } };

type JsonSchema = Readonly<Record<string, unknown>>;
type JsonRecord = Record<string, unknown>;

interface JourneyObjectSchema extends JsonSchema {
  readonly type: "object";
  readonly additionalProperties: false;
  readonly properties: Record<string, unknown>;
  readonly required: string[];
}

function objectSchema(properties: JsonSchema, required: readonly string[] = []): JourneyObjectSchema {
  return Object.freeze({
    type: "object",
    additionalProperties: false,
    properties: properties as Record<string, unknown>,
    required: [...required],
  });
}

const locationRefSchema = objectSchema({
  locationId: { type: "string", minLength: 1, maxLength: 160 },
  name: { type: "string", minLength: 1, maxLength: 160 },
  regionId: { type: "string", minLength: 1, maxLength: 160 },
  kind: { type: "string", enum: ["region", "settlement", "landmark", "route", "search_area", "unknown"] },
  historicalDescription: { type: "string", minLength: 1, maxLength: 2_000 },
});

const readContextSchema = objectSchema({
  matchId: { type: "string", minLength: 1, maxLength: 160 },
  expectedVersion: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
}, ["matchId", "expectedVersion"]);

const commandContextSchema = objectSchema({
  matchId: { type: "string", minLength: 1, maxLength: 160 },
  expectedVersion: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
  idempotencyKey: { type: "string", minLength: 1, maxLength: JOURNEY_IDEMPOTENCY_KEY_MAX_LENGTH },
}, ["matchId", "expectedVersion", "idempotencyKey"]);

export const JOURNEY_READ_CONTEXT_SCHEMA = readContextSchema;
export const JOURNEY_COMMAND_CONTEXT_SCHEMA = commandContextSchema;
export const JOURNEY_LOCATION_REF_SCHEMA = locationRefSchema;
export const JOURNEY_LOCATION_CONTEXT_SCHEMA = objectSchema({
  currentLocation: locationRefSchema,
  objectiveLocations: { type: "array", maxItems: JOURNEY_MAX_BRANCH_CHILD_TASKS, items: locationRefSchema },
  knownReachableLocations: { type: "array", maxItems: JOURNEY_MAX_BRANCH_CHILD_TASKS, items: locationRefSchema },
}, ["currentLocation", "objectiveLocations", "knownReachableLocations"]);

export const JOURNEY_TASK_SELECTION_SCHEMA = objectSchema({
  taskOfferId: { type: "string", minLength: 1, maxLength: 160 },
  marketSnapshotVersion: { type: "integer", minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
  idempotencyKey: { type: "string", minLength: 1, maxLength: JOURNEY_IDEMPOTENCY_KEY_MAX_LENGTH },
}, ["taskOfferId", "marketSnapshotVersion", "idempotencyKey"]);

export const JOURNEY_ACT_INPUT_SCHEMA = objectSchema({
  intentText: { type: "string", minLength: 1, maxLength: JOURNEY_INTENT_TEXT_MAX_LENGTH },
  journeyContext: commandContextSchema,
}, ["intentText", "journeyContext"]);

const rewardPreviewSchema = objectSchema({
  summary: { type: "string", minLength: 1, maxLength: 1_000 },
  entries: {
    type: "array",
    maxItems: 12,
    items: objectSchema({
      label: { type: "string", minLength: 1, maxLength: 160 },
      amount: { type: "number" },
    }, ["label"]),
  },
}, ["summary", "entries"]);

const journeyTaskChoiceSchema = objectSchema({
  taskOfferId: { type: "string", minLength: 1, maxLength: 160 },
  title: { type: "string", minLength: 1, maxLength: 240 },
  whatToDo: { type: "string", minLength: 1, maxLength: 2_000 },
  successCondition: { type: "string", minLength: 1, maxLength: 2_000 },
  whyItMatters: { type: "string", minLength: 1, maxLength: 2_000 },
  startLocation: locationRefSchema,
  objectiveLocations: { type: "array", minItems: 1, maxItems: JOURNEY_MAX_BRANCH_CHILD_TASKS, items: locationRefSchema },
  historicalSetting: { type: "string", minLength: 1, maxLength: 2_000 },
  difficulty: { type: "string", enum: ["low", "medium", "high"] },
  timeLimitGameDays: { type: "integer", minimum: 1, maximum: 365 },
  realTimeLimitSeconds: { type: "integer", minimum: 1, maximum: 31_536_000 },
  rewardPreview: rewardPreviewSchema,
  expiresAt: { type: "string", minLength: 1, maxLength: 80 },
  marketSnapshotVersion: { type: "integer", minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
}, [
  "taskOfferId",
  "title",
  "whatToDo",
  "successCondition",
  "whyItMatters",
  "startLocation",
  "objectiveLocations",
  "historicalSetting",
  "difficulty",
  "timeLimitGameDays",
  "realTimeLimitSeconds",
  "rewardPreview",
  "expiresAt",
  "marketSnapshotVersion",
]);

const requirementSummarySchema = objectSchema({
  requirementId: { type: "string", minLength: 1, maxLength: 160 },
  title: { type: "string", minLength: 1, maxLength: 240 },
  objective: { type: "string", minLength: 1, maxLength: 2_000 },
  successCondition: { type: "string", minLength: 1, maxLength: 2_000 },
  status: { type: "string", enum: ["completed", "unfinished"] },
}, ["requirementId", "title", "objective", "successCondition", "status"]);

const branchChildTaskSchema = objectSchema({
  childTaskId: { type: "string", minLength: 1, maxLength: 160 },
  title: { type: "string", minLength: 1, maxLength: 240 },
  successCondition: { type: "string", minLength: 1, maxLength: 2_000 },
  status: { type: "string", enum: ["completed", "unfinished"] },
  routeState: { type: "string", enum: ["pending", "selected", "unselected"] },
  countsTowardProgress: { type: "boolean" },
  evidenceSummary: { type: "string", minLength: 1, maxLength: 2_000 },
}, ["childTaskId", "title", "successCondition", "status", "routeState", "countsTowardProgress"]);

const branchRouteSchema = objectSchema({
  routeId: { type: "string", minLength: 1, maxLength: 160 },
  title: { type: "string", minLength: 1, maxLength: 240 },
  childTasks: {
    type: "array",
    minItems: 1,
    maxItems: JOURNEY_MAX_BRANCH_CHILD_TASKS_PER_ROUTE,
    items: branchChildTaskSchema,
  },
}, ["routeId", "title", "childTasks"]);

const branchGroupSchema = objectSchema({
  groupId: { type: "string", minLength: 1, maxLength: 160 },
  title: { type: "string", minLength: 1, maxLength: 240 },
  status: { type: "string", enum: ["completed", "unfinished"] },
  countsTowardProgress: { type: "boolean", const: true },
  routes: {
    type: "array",
    minItems: 2,
    maxItems: JOURNEY_MAX_BRANCH_ROUTES,
    items: branchRouteSchema,
  },
}, ["groupId", "title", "status", "countsTowardProgress", "routes"]);

const mainMissionSchema = objectSchema({
  title: { type: "string", minLength: 1, maxLength: 240 },
  objective: { type: "string", minLength: 1, maxLength: 2_000 },
  successCondition: { type: "string", minLength: 1, maxLength: 2_000 },
  whyItMatters: { type: "string", minLength: 1, maxLength: 2_000 },
  historicalSetting: { type: "string", minLength: 1, maxLength: 2_000 },
  startLocation: locationRefSchema,
  objectiveLocations: { type: "array", minItems: 1, maxItems: JOURNEY_MAX_BRANCH_CHILD_TASKS, items: locationRefSchema },
  requirements: { type: "array", minItems: 1, maxItems: JOURNEY_MAX_REQUIREMENT_GROUPS, items: requirementSummarySchema },
  branchGroups: { type: "array", maxItems: JOURNEY_MAX_REQUIREMENT_GROUPS, items: branchGroupSchema },
}, [
  "title",
  "objective",
  "successCondition",
  "whyItMatters",
  "historicalSetting",
  "startLocation",
  "objectiveLocations",
  "requirements",
  "branchGroups",
]);

const mainProgressSchema = objectSchema({
  completedRequirementCount: { type: "integer", minimum: 0, maximum: JOURNEY_MAX_REQUIREMENT_GROUPS },
  totalRequirementCount: { type: "integer", minimum: 1, maximum: JOURNEY_MAX_REQUIREMENT_GROUPS },
  percent: { type: "integer", minimum: 0, maximum: 100 },
  completedRequirements: { type: "array", maxItems: JOURNEY_MAX_REQUIREMENT_GROUPS, items: requirementSummarySchema },
  currentRequirement: {
    oneOf: [requirementSummarySchema, { type: "null" }],
  },
  unfinishedRequirements: { type: "array", maxItems: JOURNEY_MAX_REQUIREMENT_GROUPS, items: requirementSummarySchema },
  branchGroups: { type: "array", maxItems: JOURNEY_MAX_REQUIREMENT_GROUPS, items: branchGroupSchema },
}, [
  "completedRequirementCount",
  "totalRequirementCount",
  "percent",
  "completedRequirements",
  "currentRequirement",
  "unfinishedRequirements",
  "branchGroups",
]);

const historicalMirrorTimeWindowSchema = objectSchema({
  startWorldTime: { type: "string", minLength: 1, maxLength: 160 },
  endWorldTime: { type: "string", minLength: 1, maxLength: 160 },
  worldSliceId: { type: "string", minLength: 1, maxLength: 160 },
}, ["startWorldTime", "endWorldTime", "worldSliceId"]);

const extraObjectiveSchema = objectSchema({
  objectiveId: { type: "string", minLength: 1, maxLength: 160 },
  title: { type: "string", minLength: 1, maxLength: 240 },
  whyItExists: { type: "string", minLength: 1, maxLength: 1_000 },
  status: { type: "string", enum: ["completed", "unfinished"] },
  rewardSummary: { type: "string", minLength: 1, maxLength: 1_000 },
}, ["objectiveId", "title", "whyItExists", "status"]);

const recentConsequenceSchema = objectSchema({
  consequenceId: { type: "string", minLength: 1, maxLength: 160 },
  summary: { type: "string", minLength: 1, maxLength: 2_000 },
  observedAtRealTime: { type: "string", minLength: 1, maxLength: 80 },
}, ["consequenceId", "summary", "observedAtRealTime"]);

const actionResourceStateSchema = objectSchema({
  focus: { type: "integer", minimum: 0, maximum: 1_000_000 },
  stamina: { type: "integer", minimum: 0, maximum: 1_000_000 },
}, ["focus", "stamina"]);

const actionCostSchema = objectSchema({
  costId: { type: "string", minLength: 1, maxLength: 160 },
  kind: { type: "string", enum: ["resource", "game_time"] },
  resourceId: { type: "string", enum: ["focus", "stamina"] },
  label: { type: "string", minLength: 1, maxLength: 160 },
  amount: { type: "integer", minimum: 1, maximum: 1_000_000 },
  unit: { type: "string", enum: ["units", "game_minutes"] },
  before: { type: "integer", minimum: 0, maximum: 1_000_000 },
  after: { type: "integer", minimum: 0, maximum: 1_000_000 },
  paid: { type: "boolean" },
  reason: { type: "string", minLength: 1, maxLength: 1_000 },
}, ["costId", "kind", "label", "amount", "unit", "before", "after", "paid", "reason"]);

const resolvedActionSchema = objectSchema({
  title: { type: "string", minLength: 1, maxLength: 240 },
  content: { type: "string", minLength: 1, maxLength: 4_000 },
  procedure: { type: "string", minLength: 1, maxLength: 2_000 },
  expectedEvidence: { type: "string", minLength: 1, maxLength: 2_000 },
  serverOutcome: { type: "string", minLength: 1, maxLength: 2_000 },
  completion: { type: "string", enum: ["not_executed", "partial", "completed"] },
  location: locationRefSchema,
  targets: { type: "array", maxItems: 24, items: { type: "string", minLength: 1, maxLength: 240 } },
  risk: { type: "string", enum: ["low", "medium", "high"] },
  costs: { type: "array", maxItems: 8, items: actionCostSchema },
}, ["title", "content", "procedure", "expectedEvidence", "serverOutcome", "completion", "location", "targets", "risk", "costs"]);

const inProgressMatchStateSchema = objectSchema({
  schemaVersion: { type: "integer", const: JOURNEY_CONTRACT_SCHEMA_VERSION },
  matchId: { type: "string", minLength: 1, maxLength: 160 },
  matchVersion: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
  status: { type: "string", const: "in_progress" },
  mainMission: mainMissionSchema,
  mainProgress: mainProgressSchema,
  locationContext: JOURNEY_LOCATION_CONTEXT_SCHEMA,
  historicalMirrorTimeWindow: historicalMirrorTimeWindowSchema,
  timeLimitGameDays: { type: "integer", minimum: 1, maximum: 365 },
  realTimeLimitSeconds: { type: "integer", minimum: 1, maximum: 31_536_000 },
  acceptedAtRealTime: { type: "string", minLength: 1, maxLength: 80 },
  dueAtRealTime: { type: "string", minLength: 1, maxLength: 80 },
  remainingRealSeconds: { type: "number", minimum: 0 },
  remainingGameMinutes: { type: "integer", minimum: 0, maximum: 525_600 },
  actionResources: actionResourceStateSchema,
  extraObjectives: { type: "array", maxItems: 24, items: extraObjectiveSchema },
  boundedRecentConsequences: { type: "array", maxItems: JOURNEY_MAX_ACTION_REVIEW_RECORDS, items: recentConsequenceSchema },
}, [
  "schemaVersion",
  "matchId",
  "matchVersion",
  "status",
  "mainMission",
  "mainProgress",
  "locationContext",
  "historicalMirrorTimeWindow",
  "timeLimitGameDays",
  "realTimeLimitSeconds",
  "acceptedAtRealTime",
  "dueAtRealTime",
  "remainingRealSeconds",
  "remainingGameMinutes",
  "actionResources",
  "extraObjectives",
  "boundedRecentConsequences",
]);

const endedMatchStateSchema = objectSchema({
  schemaVersion: { type: "integer", const: JOURNEY_CONTRACT_SCHEMA_VERSION },
  matchId: { type: "string", minLength: 1, maxLength: 160 },
  matchVersion: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
  status: { type: "string", const: "ended" },
  endReason: { type: "string", enum: JOURNEY_END_REASONS },
  resultUrl: { type: "string", minLength: 1, maxLength: 512 },
}, ["schemaVersion", "matchId", "matchVersion", "status", "endReason", "resultUrl"]);

const noActiveMatchStateSchema = objectSchema({
  schemaVersion: { type: "integer", const: JOURNEY_CONTRACT_SCHEMA_VERSION },
  status: { type: "string", const: "no_active" },
  noActiveMatch: { type: "boolean", const: true },
  recentEndedMatch: objectSchema({
    matchId: { type: "string", minLength: 1, maxLength: 160 },
    endReason: { type: "string", enum: JOURNEY_END_REASONS },
    resultUrl: { type: "string", minLength: 1, maxLength: 512 },
  }, ["matchId", "endReason", "resultUrl"]),
}, ["schemaVersion", "status", "noActiveMatch"]);

const attemptedActionSchema = objectSchema({
  intentText: { type: "string", minLength: 1, maxLength: JOURNEY_INTENT_TEXT_MAX_LENGTH },
  summary: { type: "string", minLength: 1, maxLength: 2_000 },
  location: locationRefSchema,
}, ["intentText", "summary"]);

const observedConsequenceSchema = objectSchema({
  consequenceId: { type: "string", minLength: 1, maxLength: 160 },
  summary: { type: "string", minLength: 1, maxLength: 2_000 },
}, ["consequenceId", "summary"]);

const canonicalChangeSchema = objectSchema({
  changeId: { type: "string", minLength: 1, maxLength: 160 },
  category: { type: "string", enum: ["identity", "resource", "item", "location", "relationship", "mission", "time", "world"] },
  summary: { type: "string", minLength: 1, maxLength: 2_000 },
  before: {},
  after: {},
}, ["changeId", "category", "summary"]);

const extraProgressChangeSchema = objectSchema({
  objectiveId: { type: "string", minLength: 1, maxLength: 160 },
  status: { type: "string", enum: ["completed", "unfinished"] },
  summary: { type: "string", minLength: 1, maxLength: 1_000 },
}, ["objectiveId", "status", "summary"]);

const actionResolutionSchema = objectSchema({
  schemaVersion: { type: "integer", const: JOURNEY_CONTRACT_SCHEMA_VERSION },
  actionId: { type: "string", minLength: 1, maxLength: 160 },
  acceptedAtRealTime: { type: "string", minLength: 1, maxLength: 80 },
  attemptedAction: attemptedActionSchema,
  resolvedAction: resolvedActionSchema,
  actionResourcesBefore: actionResourceStateSchema,
  actionResourcesAfter: actionResourceStateSchema,
  remainingGameMinutesBefore: { type: "integer", minimum: 0, maximum: 525_600 },
  remainingGameMinutesAfter: { type: "integer", minimum: 0, maximum: 525_600 },
  legal: { type: "boolean" },
  success: { type: "boolean" },
  explanation: { type: "string", minLength: 1, maxLength: 2_000 },
  observedConsequences: { type: "array", maxItems: JOURNEY_MAX_ACTION_REVIEW_RECORDS, items: observedConsequenceSchema },
  canonicalChanges: { type: "array", maxItems: 64, items: canonicalChangeSchema },
  mainProgressBefore: mainProgressSchema,
  mainProgressAfter: mainProgressSchema,
  extraProgressChanges: { type: "array", maxItems: 24, items: extraProgressChangeSchema },
  matchVersion: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
  state: { type: "string", enum: ["in_progress", "ended"] },
  ending: { type: "string", enum: JOURNEY_END_REASONS },
  resultUrl: { type: "string", minLength: 1, maxLength: 512 },
}, [
  "schemaVersion",
  "actionId",
  "acceptedAtRealTime",
  "attemptedAction",
  "resolvedAction",
  "actionResourcesBefore",
  "actionResourcesAfter",
  "remainingGameMinutesBefore",
  "remainingGameMinutesAfter",
  "legal",
  "success",
  "explanation",
  "observedConsequences",
  "canonicalChanges",
  "mainProgressBefore",
  "mainProgressAfter",
  "extraProgressChanges",
  "matchVersion",
  "state",
]);

const endingDetailsSchema = objectSchema({
  endReason: { type: "string", enum: JOURNEY_END_REASONS },
  finalRequirementId: { type: "string", minLength: 1, maxLength: 160 },
  completionEvidence: { type: "string", minLength: 1, maxLength: 2_000 },
  lethalCause: { type: "string", minLength: 1, maxLength: 2_000 },
  lastUnfinishedRequirement: { type: "string", minLength: 1, maxLength: 2_000 },
  blockingSourceEventId: { type: "string", minLength: 1, maxLength: 160 },
  blockingFact: { type: "string", minLength: 1, maxLength: 2_000 },
  firstUnreachableRequirement: { type: "string", minLength: 1, maxLength: 2_000 },
  dueAtRealTime: { type: "string", minLength: 1, maxLength: 80 },
  acceptedCutoff: { type: "string", const: "acceptedAtRealTime < dueAtRealTime" },
  unfinishedRequirement: { type: "string", minLength: 1, maxLength: 2_000 },
}, ["endReason"]);

const identityOutcomeSchema = objectSchema({
  state: { type: "string", enum: ["alive", "killed"] },
  explanation: { type: "string", minLength: 1, maxLength: 2_000 },
}, ["state", "explanation"]);

const settlementLineSchema = objectSchema({
  category: { type: "string", enum: ["currency", "resource", "item", "time", "progression", "identity", "npc", "faction", "region", "reward"] },
  label: { type: "string", minLength: 1, maxLength: 240 },
  before: {},
  delta: {},
  after: {},
  reason: { type: "string", minLength: 1, maxLength: 2_000 },
}, ["category", "label", "before", "delta", "after", "reason"]);

const settlementSchema = objectSchema({
  lines: { type: "array", maxItems: 128, items: settlementLineSchema },
  noChangeSummary: { type: "string", minLength: 1, maxLength: 1_000 },
}, ["lines"]);

const worldChangeSchema = objectSchema({
  affectedEntity: { type: "string", minLength: 1, maxLength: 240 },
  summary: { type: "string", minLength: 1, maxLength: 2_000 },
  before: { type: "string", minLength: 1, maxLength: 2_000 },
  change: { type: "string", minLength: 1, maxLength: 2_000 },
  after: { type: "string", minLength: 1, maxLength: 2_000 },
}, ["affectedEntity", "summary", "before", "change", "after"]);

const worldChangesSchema = objectSchema({
  changed: { type: "boolean" },
  entries: { type: "array", maxItems: 64, items: worldChangeSchema },
  noChangeSummary: { type: "string", minLength: 1, maxLength: 1_000 },
}, ["changed", "entries"]);

const evaluationSchema = objectSchema({
  summary: { type: "string", minLength: 1, maxLength: 2_000 },
  grade: { type: "string", enum: ["low", "medium", "high"] },
}, ["summary"]);

const storyBeatSchema = objectSchema({
  title: { type: "string", minLength: 1, maxLength: 240 },
  text: { type: "string", minLength: 1, maxLength: 2_000 },
}, ["title", "text"]);

const actionReviewSchema = objectSchema({
  attemptedAction: { type: "string", minLength: 1, maxLength: 1_000 },
  confirmedOutcome: { type: "string", minLength: 1, maxLength: 1_000 },
  mainProgressEffect: { type: "string", minLength: 1, maxLength: 1_000 },
  resolvedAction: resolvedActionSchema,
}, ["attemptedAction", "confirmedOutcome", "mainProgressEffect", "resolvedAction"]);

const matchResultSchema = objectSchema({
  schemaVersion: { type: "integer", const: JOURNEY_CONTRACT_SCHEMA_VERSION },
  matchId: { type: "string", minLength: 1, maxLength: 160 },
  publicResultId: { type: "string", minLength: 32, maxLength: 256 },
  resultUrl: { type: "string", minLength: 1, maxLength: 512 },
  endedAtRealTime: { type: "string", minLength: 1, maxLength: 80 },
  historicalMirrorTimeWindow: historicalMirrorTimeWindowSchema,
  mainMission: mainMissionSchema,
  endReason: { type: "string", enum: JOURNEY_END_REASONS },
  endingDetails: endingDetailsSchema,
  mainProgress: mainProgressSchema,
  identityOutcome: identityOutcomeSchema,
  settlement: settlementSchema,
  worldChanges: worldChangesSchema,
  evaluation: evaluationSchema,
  extraObjectives: { type: "array", maxItems: 24, items: extraObjectiveSchema },
  story: { type: "array", maxItems: JOURNEY_MAX_STORY_BEATS, items: storyBeatSchema },
  actionReview: { type: "array", maxItems: JOURNEY_MAX_ACTION_REVIEW_RECORDS, items: actionReviewSchema },
}, [
  "schemaVersion",
  "matchId",
  "publicResultId",
  "resultUrl",
  "endedAtRealTime",
  "historicalMirrorTimeWindow",
  "mainMission",
  "endReason",
  "endingDetails",
  "mainProgress",
  "identityOutcome",
  "settlement",
  "worldChanges",
  "evaluation",
  "extraObjectives",
  "story",
  "actionReview",
]);

export const JOURNEY_TASK_CHOICE_SCHEMA = journeyTaskChoiceSchema;
export const JOURNEY_MAIN_MISSION_SCHEMA = mainMissionSchema;
export const JOURNEY_MAIN_PROGRESS_SCHEMA = mainProgressSchema;
export const JOURNEY_BRANCH_CHILD_TASK_SCHEMA = branchChildTaskSchema;
export const JOURNEY_MATCH_STATE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  oneOf: [inProgressMatchStateSchema, endedMatchStateSchema, noActiveMatchStateSchema],
} as const;
export const JOURNEY_ACTION_RESOLUTION_SCHEMA = actionResolutionSchema;
export const JOURNEY_MATCH_RESULT_SCHEMA = matchResultSchema;
export const JOURNEY_LIST_INPUT_SCHEMA = objectSchema({});
export const JOURNEY_STATUS_INPUT_SCHEMA = objectSchema({});

export const JOURNEY_PUBLIC_RESULT_ROUTE_SCHEMA = objectSchema({
  schemaVersion: { type: "integer", const: JOURNEY_CONTRACT_SCHEMA_VERSION },
  publicResultId: { type: "string", minLength: 32, maxLength: 256 },
  resultUrl: { type: "string", minLength: 1, maxLength: 512 },
  access: { type: "string", const: "anonymous" },
  readOnly: { type: "boolean", const: true },
}, ["schemaVersion", "publicResultId", "resultUrl", "access", "readOnly"]);

export const JOURNEY_ERROR_ENVELOPE_SCHEMA = objectSchema({
  error: objectSchema({
    code: { type: "string", enum: JOURNEY_ERROR_CODES },
    message: { type: "string", minLength: 1, maxLength: 1_000 },
    retryable: { type: "boolean" },
    refresh: { type: "string", enum: ["task_list", "journey_status", "retry", "none"] },
    retryAfterSeconds: { type: "number", minimum: 0 },
  }, ["code", "message", "retryable", "refresh"]),
}, ["error"]);

export const JOURNEY_MCP_TOOL_DEFINITIONS = [
  {
    name: "obsidian_epoch.list_journey_tasks",
    title: "List Journey tasks",
    description: "读取服务器提供的 Journey 任务；玩家必须明确选择其中一个任务。",
    inputSchema: JOURNEY_LIST_INPUT_SCHEMA,
  },
  {
    name: "obsidian_epoch.select_journey_task",
    title: "Select Journey task",
    description: "选择一个服务器提供的任务并原子开始一局。输入只能是 taskOfferId、marketSnapshotVersion 和 idempotencyKey。",
    inputSchema: JOURNEY_TASK_SELECTION_SCHEMA,
  },
  {
    name: "obsidian_epoch.journey_status",
    title: "Journey status",
    description: "读取当前身份唯一的 Journey 对局；服务器不会接受任意身份或对局选择器。",
    inputSchema: JOURNEY_STATUS_INPUT_SCHEMA,
  },
  {
    name: "obsidian_epoch.act_journey",
    title: "Act in Journey",
    description: "用自然语言提交一次具体行动；服务器依据当前身份、冻结历史镜像和游戏规则裁决。",
    inputSchema: JOURNEY_ACT_INPUT_SCHEMA,
  },
] as const;

function isRecord(value: unknown): value is JsonRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function invalid(path: string, message: string): JourneyValidationResult<never> {
  return { ok: false, error: { code: "invalid_params", path, message } };
}

interface JourneySchemaIssue {
  readonly path: string;
  readonly message: string;
}

function validateAgainstSchema(value: unknown, schema: JsonSchema, path = ""): JourneySchemaIssue | undefined {
  if (Array.isArray(schema.oneOf)) {
    for (const alternative of schema.oneOf) {
      if (!isRecord(alternative)) continue;
      if (!validateAgainstSchema(value, alternative, path)) return undefined;
    }
    return { path, message: "不符合允许的字段格式" };
  }
  if (schema.type === "null") {
    return value === null ? undefined : { path, message: "必须为空" };
  }
  if (schema.type === "object") {
    if (!isRecord(value)) return { path, message: "必须是对象" };
    const properties = isRecord(schema.properties) ? schema.properties : {};
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        if (!(key in properties)) {
          return { path: path ? `${path}.${key}` : key, message: "不是允许的字段" };
        }
      }
    }
    const required = Array.isArray(schema.required) ? schema.required : [];
    for (const requiredKey of required) {
      if (typeof requiredKey === "string" && !(requiredKey in value)) {
        return { path: path ? `${path}.${requiredKey}` : requiredKey, message: "为必填字段" };
      }
    }
    for (const [key, propertySchema] of Object.entries(properties)) {
      if (!(key in value) || !isRecord(propertySchema)) continue;
      const error = validateAgainstSchema(value[key], propertySchema, path ? `${path}.${key}` : key);
      if (error) return error;
    }
    return undefined;
  }
  if (schema.type === "array") {
    if (!Array.isArray(value)) return { path, message: "必须是数组" };
    if (typeof schema.minItems === "number" && value.length < schema.minItems) return { path, message: `至少需要 ${schema.minItems} 项` };
    if (typeof schema.maxItems === "number" && value.length > schema.maxItems) return { path, message: `最多允许 ${schema.maxItems} 项` };
    if (isRecord(schema.items)) {
      for (let index = 0; index < value.length; index += 1) {
        const error = validateAgainstSchema(value[index], schema.items, `${path}[${index}]`);
        if (error) return error;
      }
    }
    return undefined;
  }
  if (schema.type === "string") {
    if (typeof value !== "string") return { path, message: "必须是字符串" };
    if (typeof schema.minLength === "number" && value.length < schema.minLength) return { path, message: `长度不能少于 ${schema.minLength}` };
    if (typeof schema.maxLength === "number" && value.length > schema.maxLength) return { path, message: `长度不能超过 ${schema.maxLength}` };
    if (Array.isArray(schema.enum) && !schema.enum.includes(value)) return { path, message: "取值不在允许范围内" };
    if ("const" in schema && value !== schema.const) return { path, message: "取值不符合当前版本" };
    return undefined;
  }
  if (schema.type === "integer") {
    if (typeof value !== "number" || !Number.isSafeInteger(value)) return { path, message: "必须是安全整数" };
    if (typeof schema.minimum === "number" && value < schema.minimum) return { path, message: `不能小于 ${schema.minimum}` };
    if (typeof schema.maximum === "number" && value > schema.maximum) return { path, message: `不能大于 ${schema.maximum}` };
    if ("const" in schema && value !== schema.const) return { path, message: "取值不符合当前版本" };
    return undefined;
  }
  if (schema.type === "number") {
    if (typeof value !== "number" || !Number.isFinite(value)) return { path, message: "必须是数字" };
    if (typeof schema.minimum === "number" && value < schema.minimum) return { path, message: `不能小于 ${schema.minimum}` };
    return undefined;
  }
  if (schema.type === "boolean") {
    if (typeof value !== "boolean") return { path, message: "必须是布尔值" };
    if ("const" in schema && value !== schema.const) return { path, message: "取值不符合当前版本" };
    return undefined;
  }
  return undefined;
}

function validateObject<T>(value: unknown, schema: JsonSchema, path = ""): JourneyValidationResult<T> {
  const error = validateAgainstSchema(value, schema, path);
  if (error) return invalid(error.path || path || "request", error.message);
  return { ok: true, value: value as T };
}

export function validateJourneyReadContext(value: unknown): JourneyValidationResult<JourneyReadContext> {
  return validateObject<JourneyReadContext>(value, readContextSchema);
}

export function validateJourneyCommandContext(value: unknown): JourneyValidationResult<JourneyCommandContext> {
  return validateObject<JourneyCommandContext>(value, commandContextSchema);
}

export function validateJourneyTaskSelection(value: unknown): JourneyValidationResult<JourneyTaskSelectionInput> {
  return validateObject<JourneyTaskSelectionInput>(value, JOURNEY_TASK_SELECTION_SCHEMA);
}

export interface JourneyActInput {
  readonly intentText: string;
  readonly journeyContext: JourneyCommandContext;
}

export function validateJourneyActInput(value: unknown): JourneyValidationResult<JourneyActInput> {
  return validateObject<JourneyActInput>(value, JOURNEY_ACT_INPUT_SCHEMA);
}

export function assertJourneyReadContext(value: unknown): JourneyReadContext {
  const result = validateJourneyReadContext(value);
  if (!result.ok) throw new JourneyContractError("invalid_params", result.error.message, result.error.path);
  return result.value;
}

export function assertJourneyCommandContext(value: unknown): JourneyCommandContext {
  const result = validateJourneyCommandContext(value);
  if (!result.ok) throw new JourneyContractError("invalid_params", result.error.message, result.error.path);
  return result.value;
}

export function assertJourneyTaskSelection(value: unknown): JourneyTaskSelectionInput {
  const result = validateJourneyTaskSelection(value);
  if (!result.ok) throw new JourneyContractError("invalid_params", result.error.message, result.error.path);
  return result.value;
}

export function assertJourneyActInput(value: unknown): JourneyActInput {
  const result = validateJourneyActInput(value);
  if (!result.ok) throw new JourneyContractError("invalid_params", result.error.message, result.error.path);
  return result.value;
}

export function assertJourneyTaskChoice(value: unknown): JourneyTaskChoice {
  const result = validateJourneyTaskChoice(value);
  if (!result.ok) throw new JourneyContractError("invalid_params", result.error.message, result.error.path);
  return result.value;
}

export function assertJourneyMatchState(value: unknown): JourneyMatchState {
  const result = validateJourneyMatchState(value);
  if (!result.ok) throw new JourneyContractError("invalid_params", result.error.message, result.error.path);
  return result.value;
}

export function assertJourneyActionResolution(value: unknown): JourneyActionResolution {
  const result = validateJourneyActionResolution(value);
  if (!result.ok) throw new JourneyContractError("invalid_params", result.error.message, result.error.path);
  return result.value;
}

export function assertJourneyMatchResult(value: unknown): JourneyMatchResult {
  const result = validateJourneyMatchResult(value);
  if (!result.ok) throw new JourneyContractError("invalid_params", result.error.message, result.error.path);
  return result.value;
}

export function validateJourneyLocationRef(value: unknown): JourneyValidationResult<JourneyLocationRef> {
  return validateObject<JourneyLocationRef>(value, locationRefSchema);
}

export function validateJourneyLocationContext(value: unknown): JourneyValidationResult<JourneyLocationContext> {
  return validateObject<JourneyLocationContext>(value, JOURNEY_LOCATION_CONTEXT_SCHEMA);
}

export function validateJourneyTaskChoice(value: unknown): JourneyValidationResult<JourneyTaskChoice> {
  const result = validateObject<JourneyTaskChoice>(value, journeyTaskChoiceSchema);
  if (!result.ok) return result;
  if (result.value.realTimeLimitSeconds !== realTimeLimitSecondsForGameDays(result.value.timeLimitGameDays)) {
    return invalid("realTimeLimitSeconds", "必须按每个游戏日 30 个现实秒计算");
  }
  return result;
}

export function validateJourneyMainMission(value: unknown): JourneyValidationResult<JourneyMainMission> {
  return validateObject<JourneyMainMission>(value, mainMissionSchema);
}

export function validateJourneyMainProgress(value: unknown): JourneyValidationResult<JourneyMainProgress> {
  const result = validateObject<JourneyMainProgress>(value, mainProgressSchema);
  if (!result.ok) return result;
  const { completedRequirementCount, totalRequirementCount, percent } = result.value;
  if (completedRequirementCount > totalRequirementCount) {
    return invalid("completedRequirementCount", "不能超过总要求数");
  }
  const expectedPercent = Math.floor((completedRequirementCount * 100) / totalRequirementCount);
  if (percent !== expectedPercent) return invalid("percent", "必须是主线完成度向下取整值");
  return result;
}

export function validateJourneyBranchChildTask(value: unknown): JourneyValidationResult<JourneyBranchChildTask> {
  return validateObject<JourneyBranchChildTask>(value, branchChildTaskSchema);
}

export function validateJourneyMatchState(value: unknown): JourneyValidationResult<JourneyMatchState> {
  if (!isRecord(value)) return invalid("request", "必须是对象");
  if (value.status === "in_progress") {
    const result = validateObject<JourneyInProgressMatchState>(value, inProgressMatchStateSchema);
    if (!result.ok) return result;
    const progress = validateJourneyMainProgress(result.value.mainProgress);
    if (!progress.ok) return invalid("mainProgress", progress.error.message);
    return result;
  }
  if (value.status === "ended") return validateObject<JourneyEndedMatchState>(value, endedMatchStateSchema);
  if (value.status === "no_active") return validateObject<JourneyNoActiveMatchState>(value, noActiveMatchStateSchema);
  return invalid("status", "必须是 in_progress、ended 或 no_active");
}

export function validateJourneyActionResolution(value: unknown): JourneyValidationResult<JourneyActionResolution> {
  const result = validateObject<JourneyActionResolution>(value, actionResolutionSchema);
  if (!result.ok) return result;
  const progressBefore = validateJourneyMainProgress(result.value.mainProgressBefore);
  if (!progressBefore.ok) return invalid("mainProgressBefore", progressBefore.error.message);
  const progressAfter = validateJourneyMainProgress(result.value.mainProgressAfter);
  if (!progressAfter.ok) return invalid("mainProgressAfter", progressAfter.error.message);
  if (result.value.state === "ended" && (!result.value.ending || !result.value.resultUrl)) {
    return invalid("resultUrl", "结束状态必须包含 ending 和 resultUrl");
  }
  if (result.value.state === "in_progress" && (result.value.ending || result.value.resultUrl)) {
    return invalid("state", "进行中状态不能包含 ending 或 resultUrl");
  }
  return result;
}

function endingDetailsMatchResult(
  value: JourneyMatchResult,
): JourneyValidationResult<JourneyMatchResult> {
  const details = value.endingDetails;
  if (details.endReason !== value.endReason) return invalid("endingDetails.endReason", "必须与 endReason 一致");
  switch (details.endReason) {
    case "main_completed":
      if (!details.finalRequirementId || !details.completionEvidence) {
        return invalid("endingDetails", "主线完成必须说明最后完成的要求和证据");
      }
      break;
    case "identity_killed":
      if (!details.lethalCause || !details.lastUnfinishedRequirement) {
        return invalid("endingDetails", "身份死亡必须说明致死原因和未完成要求");
      }
      break;
    case "main_blocked":
      if (!details.blockingSourceEventId || !details.blockingFact || !details.firstUnreachableRequirement) {
        return invalid("endingDetails", "主线阻塞必须说明来源、事实和首个不可达要求");
      }
      break;
    case "timed_out":
      if (!details.dueAtRealTime || !details.unfinishedRequirement || details.acceptedCutoff !== "acceptedAtRealTime < dueAtRealTime") {
        return invalid("endingDetails", "超时必须说明期限、接受规则和未完成要求");
      }
      break;
  }
  return { ok: true, value };
}

export function validateJourneyMatchResult(value: unknown): JourneyValidationResult<JourneyMatchResult> {
  const result = validateObject<JourneyMatchResult>(value, matchResultSchema);
  if (!result.ok) return result;
  if (!isJourneyPublicResultId(result.value.publicResultId)) {
    return invalid("publicResultId", "必须是至少 192 位随机性的 URL 安全结果标识");
  }
  const progress = validateJourneyMainProgress(result.value.mainProgress);
  if (!progress.ok) return invalid("mainProgress", progress.error.message);
  return endingDetailsMatchResult(result.value);
}

export function validateJourneyPublicResultRoute(value: unknown): JourneyValidationResult<JourneyPublicResultRoute> {
  const result = validateObject<JourneyPublicResultRoute>(value, JOURNEY_PUBLIC_RESULT_ROUTE_SCHEMA);
  if (!result.ok) return result;
  if (!isJourneyPublicResultId(result.value.publicResultId)) {
    return invalid("publicResultId", "必须是至少 192 位随机性的 URL 安全结果标识");
  }
  return result;
}

export function validateJourneyErrorEnvelope(value: unknown): JourneyValidationResult<JourneyErrorEnvelope> {
  return validateObject<JourneyErrorEnvelope>(value, JOURNEY_ERROR_ENVELOPE_SCHEMA);
}

export function realTimeLimitSecondsForGameDays(timeLimitGameDays: number): number {
  if (!Number.isSafeInteger(timeLimitGameDays) || timeLimitGameDays <= 0) {
    throw new JourneyContractError("invalid_params", "游戏日数必须是正整数。", "timeLimitGameDays");
  }
  return timeLimitGameDays * JOURNEY_REAL_SECONDS_PER_GAME_DAY;
}

export function isJourneyToolName(value: string): value is JourneyToolName {
  return (JOURNEY_TOOL_NAMES as readonly string[]).includes(value);
}

export function isJourneyLegacyToolName(value: string): boolean {
  return (JOURNEY_LEGACY_TOOL_NAMES as readonly string[]).includes(value);
}

/** Public result ids are opaque, URL-safe and large enough for 192-bit entropy. */
export function isJourneyPublicResultId(value: string): boolean {
  return /^[A-Za-z0-9_-]{32,256}$/u.test(value);
}

export function assertJourneyPublicResultSafe(value: JourneyMatchResult): void {
  const serialized = JSON.stringify(value);
  if (serialized.includes("nextAction") || serialized.includes("continuation") || serialized.includes("optionId")) {
    throw new JourneyContractError("invalid_params", "公开结果包含已禁止的旧字段。", "result");
  }
  if (value.story.length > JOURNEY_MAX_STORY_BEATS) {
    throw new JourneyContractError("invalid_params", "故事节点超过公开上限。", "story");
  }
  if (value.actionReview.length > JOURNEY_MAX_ACTION_REVIEW_RECORDS) {
    throw new JourneyContractError("invalid_params", "行动回顾超过公开上限。", "actionReview");
  }
}
