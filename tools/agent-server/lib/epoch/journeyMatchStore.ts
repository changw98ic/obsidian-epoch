import { createHash, randomBytes } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import {
  assertJourneyActionResolution,
  assertJourneyMatchResult,
  assertJourneyMatchState,
  assertJourneyPublicResultSafe,
  JOURNEY_CONTRACT_SCHEMA_VERSION,
  JOURNEY_MAX_ACTION_REVIEW_RECORDS,
  JOURNEY_MAX_BRANCH_CHILD_TASKS_PER_ROUTE,
  JOURNEY_MAX_REQUIREMENT_GROUPS,
  JOURNEY_REAL_SECONDS_PER_GAME_DAY,
  type JourneyActionResolution,
  type JourneyActionCost,
  type JourneyActionResourceState,
  type JourneyBranchChildTask,
  type JourneyBranchGroup,
  type JourneyBranchRoute,
  type JourneyCanonicalChange,
  type JourneyEndReason,
  type JourneyExtraObjective,
  type JourneyHistoricalMirrorTimeWindow,
  type JourneyInProgressMatchState,
  type JourneyLocationContext,
  type JourneyLocationRef,
  type JourneyMainMission,
  type JourneyMainProgress,
  type JourneyMatchResult,
  type JourneyMatchState,
  type JourneyNoActiveMatchState,
  type JourneyObservedConsequence,
  type JourneyRecentConsequence,
  type JourneyResolvedAction,
  type JourneySettlementLine,
  type JourneyTaskChoice,
  type JourneyTaskSelectionInput,
  JourneyContractError,
  isJourneyPublicResultId,
  realTimeLimitSecondsForGameDays,
} from "./journeyMatchContracts.ts";
import { journeyActionRiskTerms } from "./journeyActionResolutionRules.ts";
import {
  collectStoryMaterial,
  validateGeneratedStory,
  type JourneyStoryGenerationInput,
  type JourneyStoryGenerator,
} from "./journeyStoryGeneration.ts";
import {
  journeyTaskRoutes,
  type JourneyTaskActionDefinition,
  type JourneyTaskRoute,
} from "./journeyTaskCatalog.ts";

type JsonRecord = Record<string, unknown>;

export interface JourneyResolvedIdentity {
  readonly explorerId: string;
  readonly agentId: string;
}

export interface JourneyTaskListResponse {
  readonly schemaVersion: typeof JOURNEY_CONTRACT_SCHEMA_VERSION;
  readonly marketSnapshotVersion: number;
  readonly tasks: readonly JourneyTaskChoice[];
}

interface JourneyOfferRecord {
  readonly taskOfferId: string;
  readonly marketSnapshotVersion: number;
  readonly task: JourneyTaskChoice;
  readonly route: JourneyTaskRoute;
  readonly actions: readonly JourneyTaskActionDefinition[];
  readonly createdAt: string;
  readonly expiresAt: string;
  claimedByAgentId?: string;
  claimedAt?: string;
}

interface JourneyBranchState {
  readonly groupId: string;
  readonly routes: readonly JourneyBranchRoute[];
}

interface JourneyActionReview {
  readonly attemptedAction: string;
  readonly confirmedOutcome: string;
  readonly mainProgressEffect: string;
  readonly resolvedAction: JourneyResolvedAction;
}

interface JourneyMatchRecord {
  readonly matchId: string;
  readonly explorerId: string;
  readonly agentId: string;
  readonly offer: JourneyOfferRecord;
  readonly historicalMirrorTimeWindow: JourneyHistoricalMirrorTimeWindow;
  readonly acceptedAtRealTime: string;
  readonly dueAtRealTime: string;
  readonly timeLimitGameDays: number;
  readonly realTimeLimitSeconds: number;
  readonly mainMission: JourneyMainMission;
  readonly extraObjectives: readonly JourneyExtraObjective[];
  readonly requirements: JourneyMainMission["requirements"];
  readonly branches: JourneyBranchState;
  actionResources: JourneyActionResourceState;
  remainingGameMinutes: number;
  readonly actionReview: readonly JourneyActionReview[];
  readonly consequences: readonly JourneyRecentConsequence[];
  state: JourneyMatchState;
  result?: JourneyMatchResult;
}

interface SelectionReceipt {
  readonly explorerId: string;
  readonly idempotencyKey: string;
  readonly inputHash: string;
  readonly response: JourneyMatchState;
}

interface ActionReceipt {
  readonly matchId: string;
  readonly idempotencyKey: string;
  readonly inputHash: string;
  readonly response: JourneyActionResolution;
}

export interface JourneyTerminalFact {
  readonly reason: Exclude<JourneyEndReason, "main_completed">;
  readonly sourceEventId: string;
  readonly occurredAtRealTime: string;
  readonly details?: {
    readonly lethalCause?: string;
    readonly blockingSourceEventId?: string;
    readonly blockingFact?: string;
  };
}

export interface JourneyTerminalService {
  recordFact(identity: JourneyResolvedIdentity, fact: JourneyTerminalFact, now?: Date): Promise<JourneyMatchResult | undefined>;
}

export interface JourneyMatchService {
  listTasks(identity: JourneyResolvedIdentity, now?: Date): JourneyTaskListResponse;
  selectTask(identity: JourneyResolvedIdentity, input: JourneyTaskSelectionInput, now?: Date): JourneyMatchState;
  status(identity: JourneyResolvedIdentity, now?: Date): Promise<JourneyMatchState>;
  act(identity: JourneyResolvedIdentity, input: {
    readonly intentText: string;
    readonly journeyContext: { readonly matchId: string; readonly expectedVersion: number; readonly idempotencyKey: string };
  }, now?: Date): Promise<JourneyActionResolution>;
  readPublicResult(publicResultId: string): JourneyMatchResult;
  readonly terminalService: JourneyTerminalService;
}

export interface JourneyMatchServiceOptions {
  readonly database?: DatabaseSync;
  readonly offerRoutes?: readonly JourneyTaskRoute[];
  readonly now?: () => Date;
  /**
   * Per-player request limits.  The defaults are intentionally generous for
   * an interactive Agent session; deployments and tests can provide tighter
   * values without changing the public Journey contract.
   */
  readonly rateLimit?: JourneyRateLimitOptions;
  /**
   * Optional async story generator. When a match finalizes, the service
   * collects a facts-only material package, calls this generator, then
   * deterministically validates the returned text. A missing/throwing
   * generator or a text that fails validation degrades silently to an empty
   * story (the stage-1 ledger fallback) — it never blocks finalization.
   */
  readonly generateStory?: JourneyStoryGenerator;
}

export interface JourneyRateLimitOptions {
  readonly windowMs?: number;
  readonly list?: number;
  readonly select?: number;
  readonly status?: number;
  readonly act?: number;
}

type JourneyRateLimitedOperation = "list" | "select" | "status" | "act";

const MARKET_TTL_MS = 60 * 60 * 1_000;
const DEFAULT_TASK_COUNT = 3;
const DEFAULT_TIME_LIMIT_GAME_DAYS = 30;
const GAME_MINUTES_PER_DAY = 24 * 60;
const MAX_RECENT_CONSEQUENCES = 8;
const DEFAULT_RATE_LIMIT: Required<JourneyRateLimitOptions> = {
  windowMs: 1_000,
  list: 60,
  select: 20,
  status: 120,
  act: 30,
};

const ACTION_RESOURCE_LABELS: Readonly<Record<"focus" | "stamina", string>> = {
  focus: "专注力",
  stamina: "体力",
};

// Each accepted action burns a slice of the match's frozen game-minute budget
// (30 game days = 43_200 minutes). The slices are sized so that the budget
// drains in a handful of acts rather than hundreds: a low-risk grind exhausts
// 43_200 minutes in ~20 acts (43200/2160), medium in 15, high in 12. Game
// minutes are monotonic and non-recoverable, so exhausting them ends the match
// as timed_out (see actionResolutionFor/status) — the real-time deadline is the
// backstop, not the primary trigger. Costs scale high > medium > low so a
// completing high-risk action still costs only a small fraction of the budget,
// keeping the main_completed path comfortably reachable.
const ACTION_GAME_MINUTES_BY_RISK: Readonly<Record<JourneyTaskActionDefinition["risk"], number>> = {
  low: 2160,
  medium: 2880,
  high: 3600,
};

function initialActionResources(): JourneyActionResourceState {
  // The canonical match reserves enough stamina for a setup action and a
  // later resolution action. These are match-local resources, not client-
  // authored identity balances.
  return { focus: 2, stamina: 2 };
}

function isRecord(value: unknown): value is JsonRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nowIso(now: Date): string {
  return now.toISOString();
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function sentence(value: string): string {
  const trimmed = value.trim();
  return /[。！？.!?]$/u.test(trimmed) ? trimmed : `${trimmed}。`;
}

function playerFacingSentence(value: string): string {
  const text = value.trim();
  return text ? sentence(text) : "";
}

function playerFacingAction(action: JourneyResolvedAction): string {
  const text = action.content.trim();
  return text ? sentence(text) : "";
}

function playerFacingEnding(
  reason: JourneyEndReason,
  details: JourneyMatchResult["endingDetails"],
): string {
  if (reason === "main_completed") return "这趟行动顺利收尾。";
  if (reason === "timed_out") return "期限到了，只能就此收手。";
  if (reason === "main_blocked" && details.endReason === "main_blocked") {
    return "关键通路已经无法继续，只能就此收手。";
  }
  return "你没能活着离开现场。";
}

function playerFacingStory(
  match: JourneyMatchRecord,
  reason: JourneyEndReason,
  details: JourneyMatchResult["endingDetails"],
): string {
  const opening = playerFacingSentence(match.mainMission.whyItMatters);
  const actions = [...new Set(match.actionReview
    .map((review) => playerFacingAction(review.resolvedAction))
    .filter((text) => text.length > 0))];
  const actionText = actions.length > 0
    ? `在${match.mainMission.startLocation.name}，${actions.join("随后，")}`
    : "";
  const outcomeText = reason === "main_completed" ? playerFacingSentence(match.mainMission.successCondition) : "";
  return [opening, actionText, outcomeText, playerFacingEnding(reason, details)]
    .filter((text) => text.length > 0)
    .join(" ");
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function inputHash(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function id(prefix: string, value: string): string {
  return `${prefix}_${inputHash(value).slice(0, 32)}`;
}

function resultId(): string {
  const value = randomBytes(24).toString("base64url");
  if (!isJourneyPublicResultId(value)) throw new Error("public_result_id_generation_failed");
  return value;
}

function locationRef(route: JourneyTaskRoute, locationId = route.locationId): JourneyLocationRef {
  const object = route.worldObjects.find((entry) => entry.id === locationId)
    || route.worldObjects.find((entry) => entry.type === "location")
    || route.worldObjects[0];
  if (!object) throw new JourneyContractError("journey_location_unknown", "服务器任务没有可执行地点。", "location");
  return {
    locationId: object.id,
    name: object.label,
    regionId: route.regionId,
    kind: object.type === "location" || object.type === "workplace" ? "landmark" : "search_area",
    historicalDescription: `${object.label}是这局历史镜像中的服务器地点；实时世界的同名地点不属于本局。`,
  };
}

function routeLocations(route: JourneyTaskRoute): readonly JourneyLocationRef[] {
  const locations = route.worldObjects
    .filter((object) => object.type === "location" || object.type === "workplace" || object.type === "region")
    .map((object) => locationRef(route, object.id));
  return locations.length ? locations : [locationRef(route)];
}

function buildMission(route: JourneyTaskRoute): JourneyMainMission {
  const startLocation = locationRef(route);
  const objectiveLocations = routeLocations(route);
  const requirements = [
    {
      requirementId: `main:${route.routeKey}:arrival`,
      title: `抵达并核对${startLocation.name}`,
      objective: `在${startLocation.name}确认任务现场，不使用实时世界的替代地点。`,
      successCondition: `服务器在${startLocation.name}记录一次可核验的现场行动。`,
      status: "unfinished" as const,
    },
    {
      requirementId: `main:${route.routeKey}:resolution`,
      title: route.mission.successResult,
      objective: route.mission.primaryObjective,
      successCondition: route.mission.completionCriteria,
      status: "unfinished" as const,
    },
  ];
  return {
    title: route.title,
    objective: route.mission.primaryObjective,
    successCondition: route.mission.completionCriteria,
    whyItMatters: route.mission.briefing,
    historicalSetting: `${route.premise}（本局使用已冻结的历史镜像。）`,
    startLocation,
    objectiveLocations,
    requirements,
    branchGroups: [],
  };
}

function buildBranches(route: JourneyTaskRoute): JourneyBranchState {
  const actions = route.actions.slice(0, JOURNEY_MAX_BRANCH_CHILD_TASKS_PER_ROUTE * 2);
  const split = Math.max(1, Math.ceil(actions.length / 2));
  const routeGroups = [actions.slice(0, split), actions.slice(split)].filter((items) => items.length);
  const routes = routeGroups.map((items, routeIndex): JourneyBranchRoute => ({
    routeId: `branch:${route.routeKey}:${routeIndex + 1}`,
    title: routeIndex === 0 ? "直接处理路线" : "谨慎核验路线",
    childTasks: items.slice(0, JOURNEY_MAX_BRANCH_CHILD_TASKS_PER_ROUTE).map((action, childIndex): JourneyBranchChildTask => ({
      childTaskId: `branch:${route.routeKey}:${routeIndex + 1}:${childIndex + 1}`,
      title: action.label,
      successCondition: action.outcomeSummary,
      status: "unfinished",
      routeState: "pending",
      countsTowardProgress: false,
    })),
  }));
  while (routes.length < 2) {
    routes.push({
      routeId: `branch:${route.routeKey}:fallback`,
      title: "备用核验路线",
      childTasks: [{
        childTaskId: `branch:${route.routeKey}:fallback:1`,
        title: "留下可复核的现场记录",
        successCondition: "服务器确认记录已写入本局证据链。",
        status: "unfinished",
        routeState: "pending",
        countsTowardProgress: false,
      }],
    });
  }
  return { groupId: `branch-group:${route.routeKey}`, routes };
}

function buildTaskChoice(route: JourneyTaskRoute, snapshot: number, now: Date): JourneyTaskChoice {
  const createdAt = now.getTime();
  const expiresAt = new Date(createdAt + MARKET_TTL_MS).toISOString();
  const startLocation = locationRef(route);
  return {
    taskOfferId: id("journey_offer", `${snapshot}:${route.routeKey}`),
    title: route.title,
    whatToDo: route.mission.primaryObjective,
    successCondition: route.mission.completionCriteria,
    whyItMatters: route.mission.briefing,
    startLocation,
    objectiveLocations: routeLocations(route),
    historicalSetting: `${route.premise}（服务器将在选择后冻结本局历史镜像。）`,
    difficulty: route.actions.some((action) => action.risk === "high") ? "high" : route.actions.some((action) => action.risk === "medium") ? "medium" : "low",
    timeLimitGameDays: DEFAULT_TIME_LIMIT_GAME_DAYS,
    realTimeLimitSeconds: realTimeLimitSecondsForGameDays(DEFAULT_TIME_LIMIT_GAME_DAYS),
    rewardPreview: {
      summary: "完成主线后按服务器结算；额外目标只结算自己产生的奖励。",
      entries: [{ label: "服务器结算奖励" }],
    },
    expiresAt,
    marketSnapshotVersion: snapshot,
  };
}

function progressFor(
  mission: JourneyMainMission,
  branches: JourneyBranchState,
): JourneyMainProgress {
  const requirements = mission.requirements;
  const branchGroup = branchGroupView(branches);
  const completedRequirements = requirements.filter((requirement) => requirement.status === "completed");
  const unfinishedRequirements = requirements.filter((requirement) => requirement.status !== "completed");
  const completedRequirementCount = completedRequirements.length + (branchGroup.status === "completed" ? 1 : 0);
  const totalRequirementCount = requirements.length + 1;
  return {
    completedRequirementCount,
    totalRequirementCount,
    percent: Math.floor((completedRequirementCount * 100) / totalRequirementCount),
    completedRequirements,
    currentRequirement: unfinishedRequirements[0] || null,
    unfinishedRequirements,
    branchGroups: [branchGroup],
  };
}

function branchGroupView(branches: JourneyBranchState): JourneyBranchGroup {
  const hasSelected = branches.routes.some((route) => route.childTasks.some((child) => child.routeState === "selected"));
  const selectedRoute = branches.routes.find((route) => route.childTasks.some((child) => child.routeState === "selected"));
  const selectedComplete = selectedRoute?.childTasks.some((child) => child.status === "completed") === true;
  return {
    groupId: branches.groupId,
    title: "选择一条可核验的处理路线",
    status: selectedComplete ? "completed" : "unfinished",
    countsTowardProgress: true,
    routes: branches.routes.map((route) => ({
      ...route,
      childTasks: route.childTasks.map((child) => ({
        ...child,
        routeState: hasSelected && child.routeState === "pending" ? "unselected" : child.routeState,
        countsTowardProgress: child.routeState === "selected",
      })),
    })),
  };
}

function locationContext(match: JourneyMatchRecord): JourneyLocationContext {
  const currentLocation = match.state.status === "in_progress"
    ? match.state.locationContext.currentLocation
    : match.mainMission.startLocation;
  return {
    currentLocation,
    objectiveLocations: match.mainMission.objectiveLocations,
    knownReachableLocations: match.mainMission.objectiveLocations,
  };
}

function inProgressState(match: JourneyMatchRecord, now: Date): JourneyInProgressMatchState {
  const state = match.state.status === "in_progress" || match.state.status === "ended" ? match.state : undefined;
  const remainingRealSeconds = Math.max(0, Math.ceil((Date.parse(match.dueAtRealTime) - now.getTime()) / 1_000));
  const updatedMission = {
    ...match.mainMission,
    requirements: match.requirements,
    branchGroups: [branchGroupView(match.branches)],
  };
  const progress = progressFor(updatedMission, match.branches);
  return {
    schemaVersion: JOURNEY_CONTRACT_SCHEMA_VERSION,
    matchId: match.matchId,
    matchVersion: state?.matchVersion ?? 0,
    status: "in_progress",
    mainMission: updatedMission,
    mainProgress: progress,
    locationContext: locationContext(match),
    historicalMirrorTimeWindow: match.historicalMirrorTimeWindow,
    timeLimitGameDays: match.timeLimitGameDays,
    realTimeLimitSeconds: match.realTimeLimitSeconds,
    acceptedAtRealTime: match.acceptedAtRealTime,
    dueAtRealTime: match.dueAtRealTime,
    remainingRealSeconds,
    remainingGameMinutes: match.remainingGameMinutes,
    actionResources: { ...match.actionResources },
    extraObjectives: match.extraObjectives,
    boundedRecentConsequences: match.consequences.slice(-MAX_RECENT_CONSEQUENCES),
  };
}

function endedState(match: JourneyMatchRecord): JourneyMatchState {
  if (match.state.status === "ended") return match.state;
  throw new JourneyContractError("journey_match_not_found");
}

function withTransaction<T>(db: DatabaseSync | undefined, run: () => T): T {
  if (!db) return run();
  db.exec("BEGIN IMMEDIATE");
  try {
    const value = run();
    db.exec("COMMIT");
    return value;
  } catch (error) {
    try { db.exec("ROLLBACK"); } catch { /* preserve original */ }
    throw error;
  }
}

function initializeSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS journey_v1_market_meta (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      snapshot_version INTEGER NOT NULL
    );
    INSERT OR IGNORE INTO journey_v1_market_meta(id, snapshot_version) VALUES (1, 0);
    CREATE TABLE IF NOT EXISTS journey_v1_task_offers (
      task_offer_id TEXT PRIMARY KEY,
      market_snapshot_version INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      claimed_by_agent_id TEXT,
      claimed_at TEXT,
      offer_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_journey_v1_task_offers_market
      ON journey_v1_task_offers(market_snapshot_version, expires_at, claimed_by_agent_id);
    CREATE TABLE IF NOT EXISTS journey_v1_selection_receipts (
      explorer_id TEXT NOT NULL,
      idempotency_key TEXT NOT NULL,
      input_hash TEXT NOT NULL,
      response_json TEXT NOT NULL,
      PRIMARY KEY(explorer_id, idempotency_key)
    );
    CREATE TABLE IF NOT EXISTS journey_v1_matches (
      match_id TEXT PRIMARY KEY,
      explorer_id TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('in_progress', 'ended')),
      match_version INTEGER NOT NULL,
      offer_id TEXT NOT NULL UNIQUE,
      state_json TEXT NOT NULL,
      private_json TEXT NOT NULL,
      result_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_journey_v1_one_active_match
      ON journey_v1_matches(agent_id) WHERE status = 'in_progress';
    CREATE TABLE IF NOT EXISTS journey_v1_action_receipts (
      match_id TEXT NOT NULL,
      idempotency_key TEXT NOT NULL,
      input_hash TEXT NOT NULL,
      response_json TEXT NOT NULL,
      PRIMARY KEY(match_id, idempotency_key),
      FOREIGN KEY(match_id) REFERENCES journey_v1_matches(match_id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS journey_v1_public_results (
      public_result_id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL UNIQUE,
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY(match_id) REFERENCES journey_v1_matches(match_id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS journey_v1_terminal_facts (
      match_id TEXT NOT NULL,
      reason TEXT NOT NULL CHECK(reason IN ('identity_killed', 'main_blocked', 'timed_out')),
      source_event_id TEXT NOT NULL,
      occurred_at_real_time TEXT NOT NULL,
      details_json TEXT,
      PRIMARY KEY(match_id, reason, source_event_id),
      FOREIGN KEY(match_id) REFERENCES journey_v1_matches(match_id) ON DELETE CASCADE
    );
  `);
}

function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== "string") return fallback;
  try { return JSON.parse(value) as T; } catch { return fallback; }
}

function matchFromRow(row: JsonRecord): JourneyMatchRecord | undefined {
  const privateValue = parseJson<JourneyMatchRecord | undefined>(row.private_json, undefined);
  if (!privateValue || !isRecord(privateValue)) return undefined;
  return privateValue;
}

function assertIdentity(identity: JourneyResolvedIdentity): void {
  if (!identity.explorerId.trim() || !identity.agentId.trim()) throw new JourneyContractError("active_identity_required");
}

function isExpired(offer: JourneyOfferRecord, now: Date): boolean {
  return Date.parse(offer.expiresAt) <= now.getTime();
}

function findKnownLocation(match: JourneyMatchRecord, intentText: string): JourneyLocationRef | undefined {
  const known = [match.mainMission.startLocation, ...match.mainMission.objectiveLocations];
  const explicitIds = intentText.match(/(?:location[_:.])[A-Za-z0-9_-]+/gu) || [];
  for (const explicitId of explicitIds) {
    const found = known.find((location) => location.locationId === explicitId);
    if (!found) throw new JourneyContractError("journey_location_unknown", "这个地点不是本局服务器提供的地点。", "intentText");
    return found;
  }
  return known.find((location) => intentText.includes(location.name)) || known[0];
}

function actionLooksConcrete(intentText: string): boolean {
  if (/^(?:我|我们|agent)?\s*(?:已经|已|成功(?:地)?|完成了|做到了|获得了|拿到了|任务完成|主线完成)/u.test(intentText.trim())) return false;
  return /到达|前往|抵达|现场|调查|核对|修复|护送|救援|查明|提交|记录|协助|检查|确认|追查|清理|收集|恢复|保护|完成|带回|隔离|封存|测试|抽检|复核|移动|执行|处理|推进|去/u.test(intentText);
}

function actionMentionsMission(match: JourneyMatchRecord, intentText: string, location: JourneyLocationRef): boolean {
  const anchors = [
    location.name,
    location.locationId,
    match.mainMission.title,
    match.mainMission.objective,
    match.mainMission.successCondition,
    ...match.mainMission.requirements.map((requirement) => requirement.title),
  ].filter((value) => value.length >= 3);
  return anchors.some((anchor) => intentText.includes(anchor.slice(0, Math.min(anchor.length, 24))));
}

function actionMatchesDefinition(intentText: string, action: JourneyTaskActionDefinition): boolean {
  const phrases = [action.label, action.intent, action.chapterTitle, action.outcomeSummary]
    .filter((value) => value.length >= 4)
    .map((value) => value.slice(0, Math.min(value.length, 12)));
  if (phrases.some((phrase) => intentText.includes(phrase))) return true;
  const semanticTerms = ["调查", "核对", "追查", "修复", "救援", "护送", "校准", "监测", "试炼", "猎杀", "诱捕", "封存", "收集", "恢复", "保护", "隔离", "抽检", "复核", "接应", "撤离", "撤回", "校验"];
  const actionText = `${action.label}${action.intent}${action.outcomeSummary}`;
  return semanticTerms.some((term) => actionText.includes(term) && intentText.includes(term));
}

function actionHasCompletionEvidence(match: JourneyMatchRecord, action: JourneyTaskActionDefinition, intentText: string): boolean {
  const evidenceMarkers = ["完整", "抵达", "交接", "签收", "完成", "通过", "取得", "恢复", "确认", "签发", "回读", "锁定", "记录"];
  const markerCount = evidenceMarkers.reduce((count, marker) => count + (intentText.includes(marker) ? 1 : 0), 0);
  const anchors = [match.mainMission.successCondition, action.outcomeSummary]
    .flatMap((value) => value.split(/[，；。！？]/u).map((part) => part.trim()))
    .filter((part) => part.length >= 6)
    .map((part) => part.slice(0, Math.min(part.length, 12)));
  return markerCount >= 2 || anchors.some((anchor) => intentText.includes(anchor));
}

function isFieldVerificationAction(intentText: string): boolean {
  return /到达|抵达|现场|核对|检查|调查|确认/u.test(intentText);
}

function requirementState(match: JourneyMatchRecord, index: number): JourneyMainMission["requirements"][number] {
  return match.requirements[index] || match.requirements[match.requirements.length - 1]!;
}

function updateRequirement(match: JourneyMatchRecord, index: number): void {
  if (!match.requirements[index] || match.requirements[index].status === "completed") return;
  (match.requirements as Array<JourneyMainMission["requirements"][number]>)[index] = {
    ...match.requirements[index],
    status: "completed",
  };
}

function selectBranch(match: JourneyMatchRecord, action: JourneyTaskActionDefinition, intentText: string): void {
  const hasSelected = match.branches.routes.some((route) => route.childTasks.some((child) => child.routeState === "selected"));
  if (hasSelected) return;
  const matchingRouteIndex = match.branches.routes.findIndex((route) =>
    route.childTasks.some((child) => child.title === action.label || intentText.includes(child.title.slice(0, 8))),
  );
  const selectedIndex = matchingRouteIndex >= 0 ? matchingRouteIndex : 0;
  for (const [routeIndex, route] of match.branches.routes.entries()) {
    for (const [childIndex, child] of route.childTasks.entries()) {
      (route.childTasks as Array<JourneyBranchChildTask>)[childIndex] = {
        ...child,
        routeState: routeIndex === selectedIndex ? "selected" : "unselected",
        countsTowardProgress: routeIndex === selectedIndex,
      };
    }
  }
}

function completeSelectedBranch(match: JourneyMatchRecord, action: JourneyTaskActionDefinition): void {
  const route = match.branches.routes.find((entry) => entry.childTasks.some((child) => child.routeState === "selected"));
  if (!route) return;
  const child = route.childTasks.find((entry) => entry.title === action.label) || route.childTasks[0];
  if (!child) return;
  const index = route.childTasks.indexOf(child);
  (route.childTasks as Array<JourneyBranchChildTask>)[index] = {
    ...child,
    status: "completed",
    routeState: "selected",
    countsTowardProgress: true,
    evidenceSummary: action.outcomeSummary,
  };
}

function actionCostsForRisk(match: JourneyMatchRecord, risk: JourneyTaskActionDefinition["risk"], actionKey: string): readonly JourneyActionCost[] {
  const gameMinutes = ACTION_GAME_MINUTES_BY_RISK[risk];
  const timeBefore = match.remainingGameMinutes;
  const timePaid = timeBefore >= gameMinutes;
  const costs: JourneyActionCost[] = [{
    costId: id("action_cost_time", `${match.matchId}:${match.actionReview.length}:${actionKey}`),
    kind: "game_time",
    label: "游戏时间",
    amount: gameMinutes,
    unit: "game_minutes",
    before: timeBefore,
    after: timePaid ? timeBefore - gameMinutes : timeBefore,
    paid: timePaid,
    reason: `${risk === "high" ? "高" : risk === "medium" ? "中" : "低"}风险行动按服务器规则占用${gameMinutes}游戏分钟。`,
  }];
  const resourceCost = journeyActionRiskTerms(risk).resourceCost;
  if (!resourceCost) return costs;
  const before = match.actionResources[resourceCost.resourceId];
  const paid = before >= resourceCost.amount;
  costs.push({
    costId: id("action_cost", `${match.matchId}:${match.actionReview.length}:${resourceCost.resourceId}`),
    kind: "resource",
    resourceId: resourceCost.resourceId,
    label: ACTION_RESOURCE_LABELS[resourceCost.resourceId],
    amount: resourceCost.amount,
    unit: "units",
    before,
    after: paid ? before - resourceCost.amount : before,
    paid,
    reason: `${risk === "high" ? "高" : "中"}风险行动按服务器规则核算${ACTION_RESOURCE_LABELS[resourceCost.resourceId]}消耗。`,
  });
  return costs;
}

function actionCostsFor(match: JourneyMatchRecord, action: JourneyTaskActionDefinition): readonly JourneyActionCost[] {
  return actionCostsForRisk(match, action.risk, action.optionKey);
}

function applyActionCosts(match: JourneyMatchRecord, costs: readonly JourneyActionCost[]): void {
  for (const cost of costs) {
    if (!cost.paid) continue;
    if (cost.kind === "game_time") {
      match.remainingGameMinutes = cost.after;
    } else if (cost.resourceId) {
      match.actionResources = {
        ...match.actionResources,
        [cost.resourceId]: cost.after,
      };
    }
  }
}

function targetLabels(match: JourneyMatchRecord, action: JourneyTaskActionDefinition): readonly string[] {
  return action.targetObjectIds.map((targetId) =>
    match.offer.route.worldObjects.find((object) => object.id === targetId)?.label || targetId,
  );
}

function resolvedActionFor(
  match: JourneyMatchRecord,
  intentText: string,
  location: JourneyLocationRef,
  action: JourneyTaskActionDefinition | undefined,
  costs: readonly JourneyActionCost[],
  serverOutcome: string,
  completion: JourneyResolvedAction["completion"],
  fieldVerification = false,
): JourneyResolvedAction {
  if (!action) {
    if (fieldVerification) {
      return {
        title: "现场核验",
        content: `你到达${location.name}，确认入口、任务相关对象和现场状态，并留下可复核记录。`,
        procedure: `到达${location.name}，检查现场并提交可复核记录。`,
        expectedEvidence: `服务器在${location.name}记录地点核验、检查结果和后续可执行线索。`,
        serverOutcome,
        completion,
        location,
        targets: [location.name],
        risk: "low",
        costs,
      };
    }
    return {
      title: "未形成可执行行动",
      content: `你提出了“${intentText}”，但这次提议没有形成当前任务中的可执行行动。`,
      procedure: intentText,
      expectedEvidence: "尚未形成服务器可核验的任务证据。",
      serverOutcome,
      completion,
      location,
      targets: [],
      risk: "low",
      costs: [],
    };
  }
  return {
    title: action.chapterTitle,
    content: action.actionNarrative,
    procedure: action.intent,
    expectedEvidence: action.outcomeSummary,
    serverOutcome,
    completion,
    location,
    targets: targetLabels(match, action),
    risk: action.risk,
    costs,
  };
}

function actionResolutionFor(
  match: JourneyMatchRecord,
  input: { readonly intentText: string; readonly journeyContext: { readonly matchId: string; readonly expectedVersion: number; readonly idempotencyKey: string } },
  now: Date,
): JourneyActionResolution {
  const before = inProgressState(match, now).mainProgress;
  const location = findKnownLocation(match, input.intentText) || match.mainMission.startLocation;
  const action = match.offer.actions.find((candidate) => actionMatchesDefinition(input.intentText, candidate));
  const concrete = actionLooksConcrete(input.intentText);
  const missionMentioned = actionMentionsMission(match, input.intentText, location);
  const fieldVerification = !action && concrete && missionMentioned && isFieldVerificationAction(input.intentText);
  const legal = concrete && (Boolean(action) || fieldVerification);
  const plannedCosts = action
    ? actionCostsFor(match, action)
    : fieldVerification
      ? actionCostsForRisk(match, "low", "field_verification")
      : [];
  const canPayAll = legal && plannedCosts.every((cost) => cost.paid);
  const success = legal && canPayAll;
  const actionCosts = success
    ? plannedCosts
    : plannedCosts.map((cost) => ({
      ...cost,
      after: cost.before,
      paid: false,
      reason: !legal ? "服务器没有执行这次提议，因此没有扣除资源。" : "服务器核算到资源或游戏时间不足，因此没有执行或扣除这次行动。",
    }));
  const resourceBlocked = legal && !canPayAll;
  const completion: JourneyResolvedAction["completion"] = success && action && action.completesMission && actionHasCompletionEvidence(match, action, input.intentText)
    ? "completed"
    : success
      ? "partial"
      : "not_executed";
  const serverOutcome = !legal
    ? action
      ? `服务器识别到${action.chapterTitle}，但这次提议没有形成足够具体的可执行步骤；没有执行，也没有扣除资源。`
      : "服务器没有执行这次提议，也没有扣除本局行动资源。"
    : resourceBlocked
      ? `服务器识别到${action?.chapterTitle || "现场核验"}，但${plannedCosts.filter((cost) => !cost.paid).map((cost) => `${cost.label}不足`).join("、")}，本次没有执行。`
      : fieldVerification
        ? `服务器确认已在${location.name}完成一次现场核验，主线前置证据已记录；完整主线结果仍需后续行动。`
        : completion === "completed"
          ? action!.outcomeSummary
          : `服务器执行了${action!.chapterTitle}的前置步骤，确认了${location.name}的行动记录，但尚未确认完整结果；仍需后续行动。`;
  const resolvedAction = resolvedActionFor(match, input.intentText, location, action, actionCosts, serverOutcome, completion, fieldVerification);
  const actionResourcesBefore = { ...match.actionResources };
  const remainingGameMinutesBefore = match.remainingGameMinutes;
  const changes: JourneyCanonicalChange[] = [];
  const observed: JourneyObservedConsequence[] = [];
  if (success) {
    applyActionCosts(match, actionCosts);
    for (const cost of actionCosts) {
      changes.push({
        changeId: cost.costId,
        category: cost.kind === "game_time" ? "time" : "resource",
        summary: `服务器扣除${cost.label}${cost.amount}${cost.unit === "game_minutes" ? "游戏分钟" : "单位"}。`,
        before: cost.before,
        after: cost.after,
      });
    }
    updateRequirement(match, 0);
    if (action?.completesMission && completion === "completed") {
      updateRequirement(match, 1);
      selectBranch(match, action, input.intentText);
      completeSelectedBranch(match, action);
    } else if (action && !action.completesMission) {
      selectBranch(match, action, input.intentText);
      completeSelectedBranch(match, action);
    }
    observed.push({ consequenceId: id("consequence", `${match.matchId}:${match.actionReview.length}`), summary: serverOutcome });
    changes.push({
      changeId: id("change", `${match.matchId}:${match.actionReview.length}`),
      category: "mission",
      summary: `服务器确认：${serverOutcome}`,
      before: before.percent,
      after: progressFor({ ...match.mainMission, requirements: match.requirements }, match.branches).percent,
    });
  }
  const actionResourcesAfter = { ...match.actionResources };
  const remainingGameMinutesAfter = match.remainingGameMinutes;
  const afterProgress = progressFor({ ...match.mainMission, requirements: match.requirements }, match.branches);
  const acceptedAtRealTime = nowIso(now);
  const actionId = id("action", `${match.matchId}:${match.actionReview.length}:${input.intentText}`);
  const review: JourneyActionReview = {
    attemptedAction: input.intentText,
    confirmedOutcome: serverOutcome,
    mainProgressEffect: `${before.percent}% → ${afterProgress.percent}%`,
    resolvedAction,
  };
  (match.actionReview as Array<JourneyActionReview>).push(review);
  const consequence = observed[0]
    ? { consequenceId: observed[0].consequenceId, summary: observed[0].summary, observedAtRealTime: acceptedAtRealTime }
    : { consequenceId: id("consequence", `${match.matchId}:no-change:${match.actionReview.length}`), summary: `${serverOutcome}主线进度没有改变。`, observedAtRealTime: acceptedAtRealTime };
  (match.consequences as Array<JourneyRecentConsequence>).push(consequence);

  const mainCompleted = afterProgress.percent === 100;
  // Game minutes are a monotonic, non-recoverable budget. When an accepted
  // action drains the remaining budget to zero, the match can no longer make
  // progress on its own clock, so the server finalizes a timed_out ending.
  // main_completed still wins: a completing action that lands on the same tick
  // as exhaustion is treated as a success.
  const gameMinutesExhausted = !mainCompleted && match.remainingGameMinutes <= 0;
  const ending = mainCompleted
    ? ("main_completed" as const)
    : gameMinutesExhausted
      ? ("timed_out" as const)
      : undefined;
  const result = mainCompleted
    ? finalizeMatch(match, "main_completed", now, requirementState(match, 1).requirementId)
    : gameMinutesExhausted
      ? finalizeMatch(
        match,
        "timed_out",
        now,
        afterProgress.currentRequirement?.requirementId || requirementState(match, match.requirements.length - 1).requirementId,
      )
      : undefined;
  const state = result ? ("ended" as const) : ("in_progress" as const);
  const response: JourneyActionResolution = {
    schemaVersion: JOURNEY_CONTRACT_SCHEMA_VERSION,
    actionId,
    acceptedAtRealTime,
    attemptedAction: { intentText: input.intentText, summary: input.intentText, location },
    resolvedAction,
    actionResourcesBefore,
    actionResourcesAfter,
    remainingGameMinutesBefore,
    remainingGameMinutesAfter,
    legal,
    success,
    explanation: success
      ? `服务器在${location.name}执行了“${resolvedAction.title}”。${serverOutcome}${actionCosts.length ? `本次消耗：${actionCosts.map((cost) => `${cost.label} ${cost.amount}${cost.unit === "game_minutes" ? "游戏分钟" : "单位"}`).join("、")}。` : "本次没有额外行动资源消耗。"}`
      : resourceBlocked
        ? `${serverOutcome}请先通过其他服务器允许的行动补足资源。`
        : "服务器记录了这次提议，但没有形成可执行的服务器行动；本次没有改变主线进度或扣除资源。",
    observedConsequences: observed,
    canonicalChanges: changes,
    mainProgressBefore: before,
    mainProgressAfter: afterProgress,
    extraProgressChanges: [],
    matchVersion: (match.state.status === "in_progress" ? match.state.matchVersion : 0) + 1,
    state,
    ...(ending ? { ending, resultUrl: result?.resultUrl } : {}),
  };
  match.state = result
    ? { schemaVersion: JOURNEY_CONTRACT_SCHEMA_VERSION, matchId: match.matchId, matchVersion: response.matchVersion, status: "ended", endReason: result.endReason, resultUrl: result.resultUrl }
    : inProgressState({ ...match, state: { ...inProgressState(match, now), matchVersion: response.matchVersion } }, now);
  match.result = result;
  assertJourneyActionResolution(response);
  return response;
}

interface TerminalEndingDetails {
  readonly lethalCause?: string;
  readonly blockingSourceEventId?: string;
  readonly blockingFact?: string;
}

function terminalPriority(reason: JourneyEndReason): number {
  return reason === "main_completed" ? 3 : reason === "identity_killed" ? 2 : reason === "main_blocked" ? 1 : 0;
}

function actionCostSettlementLines(match: JourneyMatchRecord): readonly JourneySettlementLine[] {
  const grouped = new Map<string, {
    readonly kind: JourneyActionCost["kind"];
    readonly resourceId?: JourneyActionCost["resourceId"];
    readonly label: string;
    readonly firstBefore: number;
    lastAfter: number;
    totalAmount: number;
    readonly actionTitles: string[];
  }>();
  for (const review of match.actionReview) {
    for (const cost of review.resolvedAction.costs) {
      if (!cost.paid) continue;
      const key = cost.kind === "game_time" ? "game_time" : `resource:${cost.resourceId || "unknown"}`;
      const existing = grouped.get(key);
      if (existing) {
        existing.lastAfter = cost.after;
        existing.totalAmount += cost.amount;
        existing.actionTitles.push(review.resolvedAction.title);
      } else {
        grouped.set(key, {
          kind: cost.kind,
          ...(cost.resourceId ? { resourceId: cost.resourceId } : {}),
          label: cost.label,
          firstBefore: cost.before,
          lastAfter: cost.after,
          totalAmount: cost.amount,
          actionTitles: [review.resolvedAction.title],
        });
      }
    }
  }
  return [...grouped.entries()].map(([key, item]) => ({
    category: item.kind === "game_time" ? "time" : "resource",
    label: `本局行动消耗：${item.label}`,
    before: item.firstBefore,
    delta: item.lastAfter - item.firstBefore,
    after: item.lastAfter,
    reason: `服务器按风险规则核算了${item.totalAmount}${item.kind === "game_time" ? "游戏分钟" : "单位"}${item.label}；涉及行动：${item.actionTitles.join("、")}（${item.kind === "game_time" ? key : item.resourceId || "resource"}）。`,
  }));
}

function finalizeMatch(
  match: JourneyMatchRecord,
  reason: JourneyEndReason,
  now: Date,
  finalRequirementId: string,
  details: TerminalEndingDetails = {},
  stablePublicResult?: Pick<JourneyMatchResult, "publicResultId" | "resultUrl">,
  // Phase 1: no AI narrative is available, so callers leave this empty and the
  // frozen result carries an empty story (the player view renders a ledger
  // fallback). Phase 2 will pass an AI-authored paragraph here.
  storyText: string = "",
): JourneyMatchResult {
  const publicResultId = stablePublicResult?.publicResultId || resultId();
  const resultUrl = stablePublicResult?.resultUrl || `/epoch/journey/result/${publicResultId}`;
  const state = inProgressState(match, now);
  const progress = progressFor({ ...match.mainMission, requirements: match.requirements }, match.branches);
  const endingDetails = reason === "main_completed"
    ? { endReason: reason, finalRequirementId, completionEvidence: "服务器在冻结历史镜像中记录了全部主线要求组。" }
    : reason === "timed_out"
      ? { endReason: reason, dueAtRealTime: match.dueAtRealTime, acceptedCutoff: "acceptedAtRealTime < dueAtRealTime" as const, unfinishedRequirement: progress.currentRequirement?.title || "主线要求" }
      : reason === "identity_killed"
        ? { endReason: reason, lethalCause: details.lethalCause || "服务器确认当前身份死亡。", lastUnfinishedRequirement: progress.currentRequirement?.title || "主线要求" }
        : { endReason: reason, blockingSourceEventId: details.blockingSourceEventId || `match:${match.matchId}:blocking`, blockingFact: details.blockingFact || "服务器确认所有合法路线均不可达。", firstUnreachableRequirement: progress.currentRequirement?.title || "主线要求" };
  const settlementLines = actionCostSettlementLines(match);
  const result: JourneyMatchResult = {
    schemaVersion: JOURNEY_CONTRACT_SCHEMA_VERSION,
    matchId: match.matchId,
    publicResultId,
    resultUrl,
    endedAtRealTime: nowIso(now),
    historicalMirrorTimeWindow: match.historicalMirrorTimeWindow,
    mainMission: { ...match.mainMission, requirements: match.requirements, branchGroups: [branchGroupView(match.branches)] },
    endReason: reason,
    endingDetails,
    mainProgress: progress,
    identityOutcome: { state: reason === "identity_killed" ? "killed" : "alive", explanation: reason === "main_completed" ? "当前身份完成了本局主线。" : "当前身份仍由服务器身份生命周期管理。" },
    settlement: {
      lines: settlementLines,
      ...(settlementLines.length ? {} : { noChangeSummary: "本局没有产生可结算的行动资源消耗。" }),
    },
    worldChanges: { changed: false, entries: [], noChangeSummary: "历史镜像行动不会直接改写实时共享世界。" },
    evaluation: { summary: reason === "main_completed" ? "主线要求组全部完成。" : "对局在主线完成前结束。", grade: reason === "main_completed" ? "high" : "low" },
    extraObjectives: match.extraObjectives,
    story: storyText.trim() ? [{ title: "对局故事", text: storyText }] : [],
    actionReview: match.actionReview.slice(0, JOURNEY_MAX_ACTION_REVIEW_RECORDS),
  };
  assertJourneyMatchResult(result);
  assertJourneyPublicResultSafe(result);
  match.state = { schemaVersion: JOURNEY_CONTRACT_SCHEMA_VERSION, matchId: match.matchId, matchVersion: state.matchVersion + 1, status: "ended", endReason: reason, resultUrl };
  return result;
}

function createOfferRecord(route: JourneyTaskRoute, snapshot: number, now: Date): JourneyOfferRecord {
  const task = buildTaskChoice(route, snapshot, now);
  return {
    taskOfferId: task.taskOfferId,
    marketSnapshotVersion: snapshot,
    task,
    route,
    actions: route.actions,
    createdAt: nowIso(now),
    expiresAt: task.expiresAt,
  };
}

function createMatch(identity: JourneyResolvedIdentity, offer: JourneyOfferRecord, now: Date): JourneyMatchRecord {
  const acceptedAtRealTime = nowIso(now);
  const realTimeLimitSeconds = offer.task.realTimeLimitSeconds;
  const dueAtRealTime = new Date(now.getTime() + realTimeLimitSeconds * 1_000).toISOString();
  const historicalMirrorTimeWindow: JourneyHistoricalMirrorTimeWindow = {
    // The mirror spans the task's game-day duration.  This is a frozen
    // historical window; it is deliberately not derived from or written to
    // the shared-world clock.
    startWorldTime: new Date(now.getTime() - offer.task.timeLimitGameDays * 86_400_000).toISOString(),
    endWorldTime: acceptedAtRealTime,
    worldSliceId: id("world_slice", `${identity.agentId}:${offer.taskOfferId}:${acceptedAtRealTime}`),
  };
  const mainMission = buildMission(offer.route);
  const branches = buildBranches(offer.route);
  const matchId = id("journey_match", `${identity.agentId}:${offer.taskOfferId}:${acceptedAtRealTime}`);
  const extraObjectives: JourneyExtraObjective[] = [{
    objectiveId: `extra:${offer.route.routeKey}:record`,
    title: "留下额外可复核记录",
    whyItExists: "帮助服务器保存本局行动证据，但不改变主线完成数。",
    status: "unfinished",
    rewardSummary: "若完成，额外奖励由服务器单独结算。",
  }];
  const match: JourneyMatchRecord = {
    matchId,
    explorerId: identity.explorerId,
    agentId: identity.agentId,
    offer,
    historicalMirrorTimeWindow,
    acceptedAtRealTime,
    dueAtRealTime,
    timeLimitGameDays: offer.task.timeLimitGameDays,
    realTimeLimitSeconds,
    mainMission,
    extraObjectives,
    requirements: clone(mainMission.requirements),
    branches,
    actionResources: initialActionResources(),
    remainingGameMinutes: offer.task.timeLimitGameDays * GAME_MINUTES_PER_DAY,
    actionReview: [],
    consequences: [],
    state: {
      schemaVersion: JOURNEY_CONTRACT_SCHEMA_VERSION,
      matchId,
      matchVersion: 0,
      status: "in_progress",
      mainMission,
      mainProgress: progressFor(mainMission, branches),
      locationContext: {
        currentLocation: mainMission.startLocation,
        objectiveLocations: mainMission.objectiveLocations,
        knownReachableLocations: mainMission.objectiveLocations,
      },
      historicalMirrorTimeWindow,
      timeLimitGameDays: offer.task.timeLimitGameDays,
      realTimeLimitSeconds,
      acceptedAtRealTime,
      dueAtRealTime,
      remainingRealSeconds: realTimeLimitSeconds,
      remainingGameMinutes: offer.task.timeLimitGameDays * GAME_MINUTES_PER_DAY,
      actionResources: initialActionResources(),
      extraObjectives,
      boundedRecentConsequences: [],
    },
  };
  assertJourneyMatchState(match.state);
  return match;
}

export function createJourneyMatchService(options: JourneyMatchServiceOptions = {}): JourneyMatchService {
  const db = options.database;
  if (db) initializeSchema(db);
  const generateStory = options.generateStory;
  const routes = [...(options.offerRoutes || journeyTaskRoutes())]
    .filter((route) => route.locationId && route.worldObjects.length && route.actions.length)
    .sort((left, right) => left.routeKey.localeCompare(right.routeKey));
  const memoryOffers = new Map<string, JourneyOfferRecord>();
  const memoryMatches = new Map<string, JourneyMatchRecord>();
  const memorySelectionReceipts = new Map<string, SelectionReceipt>();
  const memoryActionReceipts = new Map<string, ActionReceipt>();
  const memoryTerminalFacts = new Map<string, JourneyTerminalFact[]>();
  const configuredRateLimit = options.rateLimit || {};
  const rateLimitConfig: Required<JourneyRateLimitOptions> = {
    windowMs: configuredRateLimit.windowMs ?? DEFAULT_RATE_LIMIT.windowMs,
    list: configuredRateLimit.list ?? DEFAULT_RATE_LIMIT.list,
    select: configuredRateLimit.select ?? DEFAULT_RATE_LIMIT.select,
    status: configuredRateLimit.status ?? DEFAULT_RATE_LIMIT.status,
    act: configuredRateLimit.act ?? DEFAULT_RATE_LIMIT.act,
  };
  const requestTimestamps = new Map<string, number[]>();
  let memorySnapshot = 0;
  const clock = options.now || (() => new Date());

  const enforceRateLimit = (
    identity: JourneyResolvedIdentity,
    operation: JourneyRateLimitedOperation,
    now: Date,
  ): void => {
    const windowMs = Math.max(1, Math.floor(rateLimitConfig.windowMs));
    const limit = Math.max(1, Math.floor(rateLimitConfig[operation]));
    const nowMs = now.getTime();
    const key = `${identity.explorerId}:${identity.agentId}:${operation}`;
    const existing = requestTimestamps.get(key) || [];
    const active = existing.filter((timestamp) => timestamp > nowMs - windowMs);
    if (active.length >= limit) {
      const retryAfterMs = Math.max(1, active[0]! + windowMs - nowMs);
      const retryAt = new Date(nowMs + retryAfterMs).toISOString();
      requestTimestamps.set(key, active);
      throw new JourneyContractError("journey_rate_limited", undefined, undefined, { retryAfterMs, retryAt });
    }
    active.push(nowMs);
    requestTimestamps.set(key, active);
  };

  const snapshotVersion = (): number => {
    if (!db) return memorySnapshot;
    const row = db.prepare("SELECT snapshot_version FROM journey_v1_market_meta WHERE id = 1").get() as JsonRecord | undefined;
    return typeof row?.snapshot_version === "number" ? row.snapshot_version : Number(row?.snapshot_version || 0);
  };

  const nextSnapshot = (): number => {
    if (!db) return ++memorySnapshot;
    const next = snapshotVersion() + 1;
    db.prepare("UPDATE journey_v1_market_meta SET snapshot_version = ? WHERE id = 1").run(next);
    return next;
  };

  const saveOffer = (offer: JourneyOfferRecord): void => {
    if (!db) {
      memoryOffers.set(offer.taskOfferId, clone(offer));
      return;
    }
    db.prepare(`INSERT OR REPLACE INTO journey_v1_task_offers(task_offer_id, market_snapshot_version, expires_at, claimed_by_agent_id, claimed_at, offer_json) VALUES (?, ?, ?, ?, ?, ?)`).run(
      offer.taskOfferId,
      offer.marketSnapshotVersion,
      offer.expiresAt,
      offer.claimedByAgentId || null,
      offer.claimedAt || null,
      JSON.stringify(offer),
    );
  };

  const loadOffer = (offerId: string): JourneyOfferRecord | undefined => {
    if (!db) return memoryOffers.get(offerId);
    const row = db.prepare("SELECT offer_json FROM journey_v1_task_offers WHERE task_offer_id = ?").get(offerId) as JsonRecord | undefined;
    return parseJson<JourneyOfferRecord | undefined>(row?.offer_json, undefined);
  };

  const saveMatch = (match: JourneyMatchRecord): void => {
    if (!db) {
      memoryMatches.set(match.matchId, match);
      return;
    }
    db.prepare(`INSERT OR REPLACE INTO journey_v1_matches(match_id, explorer_id, agent_id, status, match_version, offer_id, state_json, private_json, result_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE((SELECT created_at FROM journey_v1_matches WHERE match_id = ?), ?), ?)`).run(
      match.matchId,
      match.explorerId,
      match.agentId,
      match.state.status,
      match.state.status === "no_active" ? 0 : match.state.matchVersion,
      match.offer.taskOfferId,
      JSON.stringify(match.state),
      JSON.stringify(match),
      match.result ? JSON.stringify(match.result) : null,
      match.matchId,
      match.acceptedAtRealTime,
      nowIso(clock()),
    );
    if (match.result) {
      db.prepare("INSERT OR REPLACE INTO journey_v1_public_results(public_result_id, match_id, result_json, created_at) VALUES (?, ?, ?, ?)").run(
        match.result.publicResultId,
        match.matchId,
        JSON.stringify(match.result),
        match.result.endedAtRealTime,
      );
    }
  };

  const activeMatchFor = (agentId: string): JourneyMatchRecord | undefined => {
    if (!db) return [...memoryMatches.values()].find((match) => match.agentId === agentId && match.state.status === "in_progress");
    const row = db.prepare("SELECT private_json FROM journey_v1_matches WHERE agent_id = ? AND status = 'in_progress'").get(agentId) as JsonRecord | undefined;
    return row ? matchFromRow(row) : undefined;
  };

  const matchById = (matchId: string): JourneyMatchRecord | undefined => {
    if (!db) return memoryMatches.get(matchId);
    const row = db.prepare("SELECT private_json FROM journey_v1_matches WHERE match_id = ?").get(matchId) as JsonRecord | undefined;
    return row ? matchFromRow(row) : undefined;
  };

  const availableOffers = (now: Date): readonly JourneyOfferRecord[] => {
    const currentSnapshot = snapshotVersion();
    const loaded: JourneyOfferRecord[] = db
      ? (db.prepare("SELECT offer_json FROM journey_v1_task_offers WHERE market_snapshot_version = ? AND claimed_by_agent_id IS NULL ORDER BY task_offer_id").all(currentSnapshot) as JsonRecord[]).flatMap((row) => {
        const value = parseJson<JourneyOfferRecord | undefined>(row.offer_json, undefined);
        return value ? [value] : [];
      })
      : [...memoryOffers.values()].filter((offer) => offer.marketSnapshotVersion === currentSnapshot && !offer.claimedByAgentId);
    return loaded.filter((offer) => !isExpired(offer, now));
  };

  const generateMarket = (now: Date): readonly JourneyOfferRecord[] => {
    const snapshot = nextSnapshot();
    const generated = routes.slice(0, DEFAULT_TASK_COUNT).map((route) => createOfferRecord(route, snapshot, now));
    for (const offer of generated) saveOffer(offer);
    return generated;
  };

  const readSelectionReceipt = (explorerId: string, key: string): SelectionReceipt | undefined => {
    if (!db) return memorySelectionReceipts.get(`${explorerId}:${key}`);
    const row = db.prepare("SELECT explorer_id, idempotency_key, input_hash, response_json FROM journey_v1_selection_receipts WHERE explorer_id = ? AND idempotency_key = ?").get(explorerId, key) as JsonRecord | undefined;
    if (!row) return undefined;
    return { explorerId, idempotencyKey: key, inputHash: String(row.input_hash), response: parseJson<JourneyMatchState>(row.response_json, {} as JourneyMatchState) };
  };

  const writeSelectionReceipt = (receipt: SelectionReceipt): void => {
    if (!db) {
      memorySelectionReceipts.set(`${receipt.explorerId}:${receipt.idempotencyKey}`, receipt);
      return;
    }
    db.prepare("INSERT INTO journey_v1_selection_receipts(explorer_id, idempotency_key, input_hash, response_json) VALUES (?, ?, ?, ?)").run(receipt.explorerId, receipt.idempotencyKey, receipt.inputHash, JSON.stringify(receipt.response));
  };

  const readActionReceipt = (matchId: string, key: string): ActionReceipt | undefined => {
    if (!db) return memoryActionReceipts.get(`${matchId}:${key}`);
    const row = db.prepare("SELECT match_id, idempotency_key, input_hash, response_json FROM journey_v1_action_receipts WHERE match_id = ? AND idempotency_key = ?").get(matchId, key) as JsonRecord | undefined;
    if (!row) return undefined;
    return { matchId, idempotencyKey: key, inputHash: String(row.input_hash), response: parseJson<JourneyActionResolution>(row.response_json, {} as JourneyActionResolution) };
  };

  const writeActionReceipt = (receipt: ActionReceipt): void => {
    if (!db) {
      memoryActionReceipts.set(`${receipt.matchId}:${receipt.idempotencyKey}`, receipt);
      return;
    }
    db.prepare("INSERT INTO journey_v1_action_receipts(match_id, idempotency_key, input_hash, response_json) VALUES (?, ?, ?, ?)").run(receipt.matchId, receipt.idempotencyKey, receipt.inputHash, JSON.stringify(receipt.response));
  };

  const recordTerminalFact = (matchId: string, fact: JourneyTerminalFact): void => {
    if (!db) {
      const facts = memoryTerminalFacts.get(matchId) || [];
      if (!facts.some((entry) => entry.reason === fact.reason && entry.sourceEventId === fact.sourceEventId)) facts.push(clone(fact));
      memoryTerminalFacts.set(matchId, facts);
      return;
    }
    db.prepare("INSERT OR IGNORE INTO journey_v1_terminal_facts(match_id, reason, source_event_id, occurred_at_real_time, details_json) VALUES (?, ?, ?, ?, ?)").run(
      matchId,
      fact.reason,
      fact.sourceEventId,
      fact.occurredAtRealTime,
      fact.details ? JSON.stringify(fact.details) : null,
    );
  };

  const terminalFactsFor = (matchId: string): readonly JourneyTerminalFact[] => {
    if (!db) return memoryTerminalFacts.get(matchId) || [];
    return (db.prepare("SELECT reason, source_event_id, occurred_at_real_time, details_json FROM journey_v1_terminal_facts WHERE match_id = ? ORDER BY occurred_at_real_time, source_event_id").all(matchId) as JsonRecord[]).flatMap((row) => {
      const reason = row.reason;
      if (reason !== "identity_killed" && reason !== "main_blocked" && reason !== "timed_out") return [];
      const details = parseJson<JourneyTerminalFact["details"]>(row.details_json, undefined);
      return [{
        reason,
        sourceEventId: String(row.source_event_id || ""),
        occurredAtRealTime: String(row.occurred_at_real_time || ""),
        ...(details ? { details } : {}),
      } satisfies JourneyTerminalFact];
    });
  };

  const listTasks = (identity: JourneyResolvedIdentity, now = clock()): JourneyTaskListResponse => {
    assertIdentity(identity);
    enforceRateLimit(identity, "list", now);
    const offers = availableOffers(now).length ? availableOffers(now) : generateMarket(now);
    if (!offers.length) throw new JourneyContractError("journey_task_market_unavailable");
    return { schemaVersion: JOURNEY_CONTRACT_SCHEMA_VERSION, marketSnapshotVersion: offers[0]!.marketSnapshotVersion, tasks: offers.map((offer) => clone(offer.task)) };
  };

  const selectTask = (identity: JourneyResolvedIdentity, input: JourneyTaskSelectionInput, now = clock()): JourneyMatchState => {
    assertIdentity(identity);
    return withTransaction(db, () => {
      const hash = inputHash(input);
      const prior = readSelectionReceipt(identity.explorerId, input.idempotencyKey);
      if (prior) {
        if (prior.inputHash !== hash) throw new JourneyContractError("journey_idempotency_conflict");
        return clone(prior.response);
      }
      enforceRateLimit(identity, "select", now);
      if (activeMatchFor(identity.agentId)) throw new JourneyContractError("journey_active_match_exists");
      const offer = loadOffer(input.taskOfferId);
      if (!offer || isExpired(offer, now)) throw new JourneyContractError("journey_task_unavailable");
      if (offer.marketSnapshotVersion !== input.marketSnapshotVersion) throw new JourneyContractError("journey_task_snapshot_stale");
      if (offer.claimedByAgentId) throw new JourneyContractError("journey_task_unavailable");
      offer.claimedByAgentId = identity.agentId;
      offer.claimedAt = nowIso(now);
      saveOffer(offer);
      const match = createMatch(identity, offer, now);
      saveMatch(match);
      const response = clone(match.state);
      writeSelectionReceipt({ explorerId: identity.explorerId, idempotencyKey: input.idempotencyKey, inputHash: hash, response });
      return response;
    });
  };

  const status = async (identity: JourneyResolvedIdentity, now = clock()): Promise<JourneyMatchState> => {
    assertIdentity(identity);
    enforceRateLimit(identity, "status", now);
    // When a player poll crosses the deadline the match finalizes inside the
    // transaction. Capture it here so applyGeneratedStory can author the AI
    // story AFTER the transaction (parity with act/recordFact) — the multi-
    // second model call must never hold the SQLite lock.
    let storyCandidate: { match: JourneyMatchRecord; result: JourneyMatchResult } | undefined;
    const state = withTransaction(db, () => {
      const match = activeMatchFor(identity.agentId);
      if (!match) {
        const ended = db
          ? (db.prepare("SELECT private_json FROM journey_v1_matches WHERE agent_id = ? AND status = 'ended' ORDER BY updated_at DESC LIMIT 1").get(identity.agentId) as JsonRecord | undefined)
          : [...memoryMatches.values()].filter((entry) => entry.agentId === identity.agentId && entry.state.status === "ended").sort((a, b) => {
            const leftVersion = a.state.status === "ended" ? a.state.matchVersion : 0;
            const rightVersion = b.state.status === "ended" ? b.state.matchVersion : 0;
            return rightVersion - leftVersion;
          })[0];
        const endedMatch = ended && ("private_json" in ended ? matchFromRow(ended) : ended as JourneyMatchRecord);
        if (endedMatch?.state.status === "ended") {
          const noActive: JourneyNoActiveMatchState = {
            schemaVersion: JOURNEY_CONTRACT_SCHEMA_VERSION,
            status: "no_active",
            noActiveMatch: true,
            recentEndedMatch: {
              matchId: endedMatch.matchId,
              endReason: endedMatch.state.endReason,
              resultUrl: endedMatch.state.resultUrl,
            },
          };
          assertJourneyMatchState(noActive);
          return noActive;
        }
        const noActive: JourneyNoActiveMatchState = {
          schemaVersion: JOURNEY_CONTRACT_SCHEMA_VERSION,
          status: "no_active",
          noActiveMatch: true,
        };
        assertJourneyMatchState(noActive);
        return noActive;
      }
      const realDeadlinePassed = Date.parse(match.dueAtRealTime) <= now.getTime();
      // Defensive parity with act(): if the game-minute budget is already
      // drained (e.g. the draining act ran through an older code path), a poll
      // must still finalize timed_out instead of leaving an unpayable match
      // dangling until the real-time deadline.
      const gameMinutesExhausted = match.remainingGameMinutes <= 0;
      if (realDeadlinePassed || gameMinutesExhausted) {
        const progress = inProgressState(match, now).mainProgress;
        const timeoutFact: JourneyTerminalFact = {
          reason: "timed_out",
          sourceEventId: realDeadlinePassed ? `match:${match.matchId}:deadline` : `match:${match.matchId}:game-minutes`,
          occurredAtRealTime: nowIso(now),
        };
        recordTerminalFact(match.matchId, timeoutFact);
        const ending: JourneyEndReason = progress.percent === 100 ? "main_completed" : "timed_out";
        const result = finalizeMatch(
          match,
          ending,
          now,
          progress.currentRequirement?.requirementId || progress.completedRequirements.at(-1)?.requirementId || "main",
        );
        match.result = result;
        saveMatch(match);
        storyCandidate = { match, result };
        return clone(match.state);
      }
      match.state = inProgressState(match, now);
      saveMatch(match);
      return clone(match.state);
    });
    if (storyCandidate) {
      await applyGeneratedStory(storyCandidate.match, storyCandidate.result);
    }
    return state;
  };

  // Stage 2 (nkb.10.2): after a match finalizes (with an empty story), try to
  // author an AI paragraph and freeze it onto the result. The AI call happens
  // OUTSIDE withTransaction on purpose — holding a SQLite IMMEDIATE lock for a
  // multi-second model request would lock the whole database. If anything goes
  // wrong (no generator, generator throws, validation rejects the text), the
  // result simply keeps its stage-1 empty story. The resultUrl/publicResultId
  // are stable, so late readers see whichever state was last saved.
  const applyGeneratedStory = async (
    match: JourneyMatchRecord,
    result: JourneyMatchResult,
  ): Promise<JourneyMatchResult> => {
    if (!generateStory) return result;
    const material = collectStoryMaterial({
      mission: {
        whyItMatters: match.mainMission.whyItMatters,
        successCondition: match.mainMission.successCondition,
        startLocationName: match.mainMission.startLocation.name,
      },
      resolvedActions: match.actionReview.map((review) => review.resolvedAction),
      endReason: result.endReason,
      endingDetails: result.endingDetails,
      settlementLines: result.settlement.lines,
    });
    const input: JourneyStoryGenerationInput = { material };
    let raw: string | undefined;
    try {
      raw = await generateStory(input);
    } catch (error) {
      console.warn("[journey] story generator threw; degrading to empty story", error);
      return result;
    }
    if (raw === undefined) return result;
    const verdict = validateGeneratedStory(raw, material);
    if (!verdict.ok || verdict.text === undefined) {
      console.warn("[journey] generated story rejected by validator; degrading to empty story", verdict.reason);
      return result;
    }
    const storyEntry = { title: "对局故事", text: verdict.text };
    try {
      return withTransaction(db, () => {
        if (db) {
          // Re-read the match INSIDE the patch transaction. The multi-second AI
          // await happened outside any transaction, so a concurrent terminal
          // fact (e.g. a lethal upgrade) may have re-finalized this match while
          // we waited. Patch ONLY the story field onto the current result so we
          // never roll back endReason/identityOutcome/mainProgress/settlement.
          // If the ending was upgraded (endReason changed), skip the patch and
          // leave the new ending's result with its empty-story fallback.
          const current = matchById(match.matchId);
          if (!current || !current.result) return result;
          if (current.result.endReason !== result.endReason) return result;
          const patchedCurrent: JourneyMatchResult = { ...current.result, story: [storyEntry] };
          assertJourneyPublicResultSafe(patchedCurrent);
          current.result = patchedCurrent;
          saveMatch(current);
          return patchedCurrent;
        }
        // Memory mode shares the match record by reference, so the stale-
        // snapshot race does not apply — patch the in-memory result directly.
        const patched: JourneyMatchResult = { ...result, story: [storyEntry] };
        assertJourneyPublicResultSafe(patched);
        match.result = patched;
        saveMatch(match);
        return patched;
      });
    } catch (error) {
      // The match was already finalized and saved with an empty story by the
      // caller's transaction. A surprise contract failure here (e.g. a story
      // length edge the validator missed) must never propagate and surface a
      // finalize error to the player — degrade to the already-saved result.
      // Log so operators can see silent story-generation failures.
      console.warn("[journey] applyGeneratedStory failed to freeze AI story; degrading to empty story", error);
      return result;
    }
  };

  const act = async (identity: JourneyResolvedIdentity, input: {
    readonly intentText: string;
    readonly journeyContext: { readonly matchId: string; readonly expectedVersion: number; readonly idempotencyKey: string };
  }, now = clock()): Promise<JourneyActionResolution> => {
    assertIdentity(identity);
    let endedMatch: JourneyMatchRecord | undefined;
    const response = withTransaction(db, () => {
      const match = matchById(input.journeyContext.matchId);
      if (!match || match.agentId !== identity.agentId || match.explorerId !== identity.explorerId) throw new JourneyContractError("journey_context_mismatch");
      const hash = inputHash({ intentText: input.intentText, journeyContext: { matchId: input.journeyContext.matchId, expectedVersion: input.journeyContext.expectedVersion } });
      const prior = readActionReceipt(match.matchId, input.journeyContext.idempotencyKey);
      if (prior) {
        if (prior.inputHash !== hash) throw new JourneyContractError("journey_idempotency_conflict");
        return clone(prior.response);
      }
      enforceRateLimit(identity, "act", now);
      if (match.state.status !== "in_progress") throw new JourneyContractError("journey_match_ended");
      const expectedVersion = match.state.matchVersion;
      if (input.journeyContext.expectedVersion !== expectedVersion) throw new JourneyContractError("journey_version_conflict");
      if (Date.parse(match.dueAtRealTime) <= now.getTime()) {
        const progress = inProgressState(match, now).mainProgress;
        const timeoutFact: JourneyTerminalFact = {
          reason: "timed_out",
          sourceEventId: `match:${match.matchId}:deadline`,
          occurredAtRealTime: nowIso(now),
        };
        recordTerminalFact(match.matchId, timeoutFact);
        const ending: JourneyEndReason = progress.percent === 100 ? "main_completed" : "timed_out";
        const result = finalizeMatch(
          match,
          ending,
          now,
          progress.currentRequirement?.requirementId || progress.completedRequirements.at(-1)?.requirementId || "main",
        );
        match.result = result;
        saveMatch(match);
        const response: JourneyActionResolution = {
          schemaVersion: JOURNEY_CONTRACT_SCHEMA_VERSION,
          actionId: id("action", `${match.matchId}:timeout:${input.journeyContext.idempotencyKey}`),
          acceptedAtRealTime: nowIso(now),
          attemptedAction: { intentText: input.intentText, summary: "行动到达服务器时，本局已经超过现实期限。" },
          resolvedAction: resolvedActionFor(match, input.intentText, match.mainMission.startLocation, undefined, [], "本局已到期，服务器没有执行这次提议。", "not_executed"),
          actionResourcesBefore: { ...match.actionResources },
          actionResourcesAfter: { ...match.actionResources },
          remainingGameMinutesBefore: match.remainingGameMinutes,
          remainingGameMinutesAfter: match.remainingGameMinutes,
          legal: false,
          success: false,
          explanation: "本局已到期，服务器没有接受新的行动。",
          observedConsequences: [],
          canonicalChanges: [],
          mainProgressBefore: result.mainProgress,
          mainProgressAfter: result.mainProgress,
          extraProgressChanges: [],
          matchVersion: expectedVersion + 1,
          state: "ended",
          ...(ending === "timed_out" ? { ending } : {}),
          resultUrl: result.resultUrl,
        };
        writeActionReceipt({ matchId: match.matchId, idempotencyKey: input.journeyContext.idempotencyKey, inputHash: hash, response });
        endedMatch = match;
        return response;
      }
      const response = actionResolutionFor(match, input, now);
      saveMatch(match);
      writeActionReceipt({ matchId: match.matchId, idempotencyKey: input.journeyContext.idempotencyKey, inputHash: hash, response });
      if (response.state === "ended") endedMatch = match;
      return clone(response);
    });
    if (endedMatch?.result) {
      await applyGeneratedStory(endedMatch, endedMatch.result);
    }
    return response;
  };

  const readPublicResult = (publicResultId: string): JourneyMatchResult => {
    if (!isJourneyPublicResultId(publicResultId)) throw new JourneyContractError("public_result_not_found");
    const result = db
      ? parseJson<JourneyMatchResult | undefined>((db.prepare("SELECT result_json FROM journey_v1_public_results WHERE public_result_id = ?").get(publicResultId) as JsonRecord | undefined)?.result_json, undefined)
      : [...memoryMatches.values()].find((match) => match.result?.publicResultId === publicResultId)?.result;
    if (!result) throw new JourneyContractError("public_result_not_found");
    assertJourneyMatchResult(result);
    assertJourneyPublicResultSafe(result);
    return clone(result);
  };

  // One terminal service owns all non-success terminal facts.  Domain
  // lifecycle observers call this seam; the public MCP surface never accepts
  // an ending claim from player text.  Facts are durable and evaluated with a
  // fixed precedence: main completion, kill, permanent block, timeout.
  const terminalService: JourneyTerminalService = {
    async recordFact(identity, fact, now = clock()): Promise<JourneyMatchResult | undefined> {
      assertIdentity(identity);
      if (fact.reason !== "identity_killed" && fact.reason !== "main_blocked" && fact.reason !== "timed_out") {
        throw new JourneyContractError("invalid_params", "终局事实类型不受支持。", "reason");
      }
      if (!fact.sourceEventId.trim()) throw new JourneyContractError("invalid_params", "终局事实必须带服务器事件编号。", "sourceEventId");
      // When a fresh finalize happens inside the transaction we capture the
      // match + result here so the AI story can be authored outside the
      // transaction (see applyGeneratedStory). Paths that only patch an
      // already-frozen result (fatalCompletion) deliberately leave this unset,
      // preserving the previously frozen story.
      let storyCandidate: { match: JourneyMatchRecord; result: JourneyMatchResult } | undefined;
      const result = withTransaction(db, () => {
        const match = activeMatchFor(identity.agentId)
          || [...memoryMatches.values()].find((entry) => entry.agentId === identity.agentId && entry.state.status === "ended")
          || (db
            ? (() => {
              const row = db.prepare("SELECT private_json FROM journey_v1_matches WHERE agent_id = ? ORDER BY updated_at DESC LIMIT 1").get(identity.agentId) as JsonRecord | undefined;
              return row ? matchFromRow(row) : undefined;
            })()
            : undefined);
        if (!match || match.explorerId !== identity.explorerId) return undefined;
        if (fact.reason === "timed_out" && Date.parse(match.dueAtRealTime) > now.getTime()) return undefined;
        const normalizedFact: JourneyTerminalFact = {
          reason: fact.reason,
          sourceEventId: fact.sourceEventId.trim(),
          occurredAtRealTime: fact.occurredAtRealTime || nowIso(now),
          ...(fact.details ? { details: clone(fact.details) } : {}),
        };
        recordTerminalFact(match.matchId, normalizedFact);
        if (match.state.status === "ended") {
          const currentResult = match.result;
          const factOccurredAt = Date.parse(normalizedFact.occurredAtRealTime);
          const resultEndedAt = currentResult ? Date.parse(currentResult.endedAtRealTime) : Number.NaN;
          if (currentResult
            && currentResult.endReason === "main_completed"
            && normalizedFact.reason === "identity_killed"
            && Number.isFinite(factOccurredAt)
            && Number.isFinite(resultEndedAt)
            && factOccurredAt <= resultEndedAt) {
            const fatalCompletion = {
              ...currentResult,
              identityOutcome: {
                state: "killed" as const,
                explanation: normalizedFact.details?.lethalCause || "主线完成时，服务器同时确认当前身份死亡。",
              },
            } satisfies JourneyMatchResult;
            assertJourneyMatchResult(fatalCompletion);
            assertJourneyPublicResultSafe(fatalCompletion);
            match.result = fatalCompletion;
            saveMatch(match);
            return clone(fatalCompletion);
          }
          if (currentResult
            && terminalPriority(normalizedFact.reason) > terminalPriority(currentResult.endReason)
            && Number.isFinite(factOccurredAt)
            && Number.isFinite(resultEndedAt)
            && factOccurredAt <= resultEndedAt) {
            const upgraded = finalizeMatch(
              match,
              normalizedFact.reason,
              now,
              inProgressState(match, now).mainProgress.currentRequirement?.requirementId
                || requirementState(match, match.requirements.length - 1).requirementId,
              normalizedFact.details,
              currentResult,
            );
            match.result = upgraded;
            saveMatch(match);
            storyCandidate = { match, result: upgraded };
            return clone(upgraded);
          }
          saveMatch(match);
          return currentResult ? clone(currentResult) : undefined;
        }
        const progress = inProgressState(match, now).mainProgress;
        const facts = terminalFactsFor(match.matchId);
        const selectedFact = facts
          .slice()
          .sort((left, right) => {
            return terminalPriority(right.reason) - terminalPriority(left.reason)
              || left.occurredAtRealTime.localeCompare(right.occurredAtRealTime)
              || left.sourceEventId.localeCompare(right.sourceEventId);
          })[0];
        const ending: JourneyEndReason = progress.percent === 100 ? "main_completed" : selectedFact?.reason || fact.reason;
        const finalized = finalizeMatch(
          match,
          ending,
          now,
          progress.currentRequirement?.requirementId || requirementState(match, match.requirements.length - 1).requirementId,
          selectedFact?.details,
        );
        match.result = finalized;
        saveMatch(match);
        storyCandidate = { match, result: finalized };
        return clone(finalized);
      });
      if (storyCandidate) {
        return clone(await applyGeneratedStory(storyCandidate.match, storyCandidate.result));
      }
      return result;
    },
  };

  return { listTasks, selectTask, status, act, readPublicResult, terminalService };
}
