import { createHash, randomBytes } from "node:crypto";
import type { EpochResourceId } from "./protocol.ts";
import type { JourneyActionResolution } from "./journeyActionResolutionRules.ts";
import type { JourneySceneType } from "./journeySceneCatalog.ts";
import type {
  JourneyAvailableWorldObject,
} from "./journeySceneRules.ts";
import type { HiddenPrerequisiteLink } from "./journeyRoleplayRules.ts";
import {
  journeyTaskRouteForRegion,
  type JourneyTaskActionDefinition,
  type JourneyTaskEffectKind,
  type JourneyTaskRisk,
  type JourneyTaskRoute,
} from "./journeyTaskCatalog.ts";
import { type ApproachTag, isApproachTag } from "./journeyStrategyRules.ts";

type JsonRecord = Readonly<Record<string, unknown>>;

export const JOURNEY_TASK_PLAN_VERSION = 2 as const;
export const JOURNEY_TASK_ADJUDICATION_VERSION = 2 as const;
export const JOURNEY_TASK_OBJECTIVE_LIMITS = Object.freeze({
  mainMin: 3,
  mainMax: 9,
  sideMin: 2,
  sideMax: 4,
  choiceMax: 2,
  routeMax: 5,
  actionsPerObjective: 2,
});

export type JourneyTaskPlanSource = "model_sampling" | "server_fallback";
export type JourneyTaskObjectiveKind = "main" | "side" | "choice";
export type JourneyTaskGraphRouteKind = "choice" | "unlock";
export type JourneyCompletionTier = "未及格" | "及格" | "良好" | "优秀" | "惊世";
export type JourneyCompletionResultKind = "item" | "knowledge" | "world_state" | "service" | "relationship";
export type JourneyCompletionReturnMode = "carry" | "report" | "none";

export interface JourneyCompletionResult {
  readonly kind: JourneyCompletionResultKind;
  readonly returnMode: JourneyCompletionReturnMode;
  readonly summary: string;
}

export interface JourneyTaskRequest {
  readonly taskType: string;
  readonly scenarioMapId: string;
  readonly generationRequested?: boolean;
  /**
   * PR1 additive. Server-side task-family binding for offer-bound requests.
   * INTERNAL-only — never surfaces on PublicQuestOffer / PublicActionOption
   * (zero-bonus boundary).
   */
  readonly taskFamilyId?: string;
  /**
   * PR1 additive. Quest-offer id that produced this request, when the request
   * was bound to a specific offer. INTERNAL-only.
   */
  readonly questOfferId?: string;
  /** PR1 additive. sha256 of the offer the request was bound to, for replay. */
  readonly offerHash?: `sha256:${string}`;
  /**
   * PR1 additive (journeyStrategyRules). Server-expected approach tag for
   * strategy auditing. INTERNAL-only; not the public `expectedApproach` bonus
   * marker — the plural {@link ExpectedLifePattern.expectedApproaches} lives
   * on the identity payload.
   */
  readonly expectedApproach?: ApproachTag;
  /** PR1 additive. Market-snapshot version the request was grounded against. */
  readonly marketSnapshotVersion?: number;
}

export interface JourneyGeneratedTaskAction {
  readonly optionKey: string;
  readonly label: string;
  readonly intent: string;
  readonly risk: "low" | "medium" | "high";
  readonly allowedEffectKinds: readonly JourneyTaskEffectKind[];
  readonly targetObjectIds: readonly string[];
  readonly outcomeSummary: string;
  /** Server-validated route selected only when this signed action completes. */
  readonly selectsRouteId?: string;
  /**
   * PR1 additive (journeyStrategyRules). Approach tags observed for this
   * action; recorded into the approach-snapshot log for audit-only strategy
   * consistency scoring. INTERNAL-only — never surfaces on PublicActionOption.
   */
  readonly approachTags?: readonly ApproachTag[];
  /**
   * PR1 additive (journeyStrategyRules). Single expected approach tag for
   * this action, when the server pre-declared one. INTERNAL-only; this is the
   * singular form distinct from the public plural
   * {@link ExpectedLifePattern.expectedApproaches}.
   */
  readonly expectedApproach?: ApproachTag;
  /**
   * PR1 additive. Server-side mechanic id this action instantiates; used for
   * audit correlation only. INTERNAL-only.
   */
  readonly mechanicId?: string;
  /**
   * PR5c additive. Structured object-impact descriptor for this action.
   * INTERNAL-only — never surfaces on PublicActionOption. When present,
   * the mirror-mode submit path calls planJourneyObjectImpactBlueprints
   * to produce a mirror-ledger entry for the physical object mutation.
   */
  readonly objectImpact?: {
    readonly targetEntityId: string;
    readonly effectKind: "object_mutation" | "object_destroy";
    readonly degree: number;
  };
}

export interface JourneyGeneratedTaskObjective {
  readonly objectiveId: string;
  readonly kind: JourneyTaskObjectiveKind;
  readonly sequence: number;
  /** Global task-graph order. */
  readonly stage: number;
  /** All listed objectives must have server completion evidence before this node is available. */
  readonly prerequisiteObjectiveIds: readonly string[];
  readonly title: string;
  readonly objective: string;
  readonly completionCriteria: string;
  readonly sceneType: Exclude<JourneySceneType, "travel" | "relationship">;
  readonly locationId: string;
  readonly worldObjectIds: readonly string[];
  readonly actions: readonly JourneyGeneratedTaskAction[];
  /**
   * PR5c additive. World objects whose existence is required for this
   * objective to remain reachable as a hidden requirement. DISJOINT from
   * `prerequisiteObjectiveIds` (the existing objective-to-objective DAG).
   * INTERNAL-only — never surfaces on PublicActionOption.
   */
  readonly hiddenPrerequisiteObjectIds?: readonly string[];
}

export interface JourneyTaskGraphRoute {
  readonly routeId: string;
  readonly kind: JourneyTaskGraphRouteKind;
  readonly title: string;
  /** Optional map-grounded organization or person represented by this route. */
  readonly factionObjectId?: string;
  readonly objectiveIds: readonly string[];
  /** `unlock` routes activate only after all of these side objectives complete. */
  readonly unlockedByObjectiveIds: readonly string[];
}

/**
 * Untrusted model output. Completion, grades, rewards and hidden objectives are
 * intentionally absent: accepting any of them from a client would cross the
 * server-authority boundary.
 */
export interface JourneyTaskProposal {
  readonly title: string;
  readonly premise: string;
  /** Player-facing setup, deliberately separate from server completion evidence. */
  readonly playerBrief: JourneyPlayerBrief;
  readonly primaryObjective: string;
  readonly successResult: string;
  readonly completionResult: JourneyCompletionResult;
  readonly objectives: readonly JourneyGeneratedTaskObjective[];
  readonly routes: readonly JourneyTaskGraphRoute[];
}

export interface JourneyPlayerBrief {
  readonly actor: string;
  readonly incident: string;
  readonly urgency: string;
  readonly failureConsequence: string;
}

export interface JourneyGeneratedTaskPlan extends JourneyTaskProposal {
  readonly completionResult: JourneyCompletionResult;
  readonly version: typeof JOURNEY_TASK_PLAN_VERSION;
  readonly source: JourneyTaskPlanSource;
  readonly adjudicationVersion: typeof JOURNEY_TASK_ADJUDICATION_VERSION;
  readonly taskType: string;
  readonly scenarioMapId: string;
  /** SHA-256 commitment only. The hidden requirement is not sent before settlement. */
  readonly hiddenTaskCommitment: `sha256:${string}`;
}

export interface JourneyHiddenTaskSpec {
  readonly description: string;
  readonly requiredActions: readonly {
    readonly objectiveId: string;
    readonly optionKey: string;
  }[];
}

/** Server-only material persisted with the task-plan installation event. */
export interface JourneyHiddenTaskSeal {
  readonly version: 1;
  readonly commitment: `sha256:${string}`;
  readonly planHash: `sha256:${string}`;
  readonly nonce: string;
  readonly hiddenTask: JourneyHiddenTaskSpec;
}

/** Server-only installation material. Only `plan` may cross the public boundary. */
export interface JourneyTaskPlanInstallation {
  readonly plan: JourneyGeneratedTaskPlan;
  readonly hiddenTaskSeal: JourneyHiddenTaskSeal;
  /**
   * PR1 additive. Server-side task-family id the installed plan belongs to.
   * INTERNAL-only — never crosses the public boundary.
   */
  readonly taskFamilyId?: string;
  /**
   * PR1 additive. Quest-offer id that produced this installation, when bound
   * to a specific offer. INTERNAL-only.
   */
  readonly questOfferId?: string;
  /** PR1 additive. sha256 of the offer this installation was bound to. */
  readonly offerHash?: `sha256:${string}`;
  /** PR1 additive. Market-snapshot version the installation was grounded against. */
  readonly marketSnapshotVersion?: number;
  /** PR1 additive. sha256 of the world slice the installation was grounded against. */
  readonly worldSliceHash?: `sha256:${string}`;
  /**
   * PR1 additive. sha256 of the broader source context (world content,
   * region, narrative) the installation was generated from.
   */
  readonly sourceContextHash?: `sha256:${string}`;
  /** PR1 additive. Server-side generation batch id for audit correlation. */
  readonly generationBatchId?: string;
}

export type JourneyFallbackRiskProfile = "low" | "medium" | "high" | "dynamic";

export function journeyFallbackRiskForScenario(input: {
  readonly profile: JourneyFallbackRiskProfile;
  readonly objectiveKind: JourneyGeneratedTaskObjective["kind"];
  readonly objectiveSequence: number;
  readonly actionIndex: number;
  readonly baseRisk: JourneyTaskRisk;
}): JourneyTaskRisk {
  if (input.profile === "low") return "low";
  if (input.profile === "medium") {
    if (input.objectiveKind === "choice") return "low";
    return input.actionIndex === 0 ? "medium" : "low";
  }
  if (input.profile === "high") {
    if (input.objectiveKind === "choice") return input.actionIndex === 0 ? "medium" : "low";
    return input.actionIndex === 0 ? "high" : "medium";
  }
  const dynamic = ["low", "medium", "high"] as const;
  return dynamic[(input.objectiveSequence + input.actionIndex) % dynamic.length] ?? input.baseRisk;
}

export type JourneyHiddenTaskSealResolver = (
  journeyId: string,
  plan: JourneyGeneratedTaskPlan,
) => JourneyHiddenTaskSeal;

export interface JourneyTierReward {
  readonly resourceId: EpochResourceId;
  readonly amount: number;
}

export interface JourneyRewardItem {
  readonly itemKey: string;
  readonly displayName: string;
  readonly rarity: "common" | "rare" | "legendary";
}

export interface JourneyRewardBundle {
  readonly resources: readonly JourneyTierReward[];
  readonly items: readonly JourneyRewardItem[];
  readonly attributeProgression: {
    readonly mode: "no-direct-gain";
    readonly evidenceSystem: "progressionRules.attributeEvidenceXp";
    readonly summary: string;
  };
}

export function normalizeJourneyCompletionTier(value: unknown): JourneyCompletionTier | undefined {
  return value === "未及格"
    || value === "及格"
    || value === "良好"
    || value === "优秀"
    || value === "惊世"
    ? value
    : undefined;
}

export const JOURNEY_TIER_REWARDS: Readonly<Record<Exclude<JourneyCompletionTier, "未及格">, JourneyTierReward>> = {
  及格: { resourceId: "coin", amount: 2 },
  良好: { resourceId: "coin", amount: 5 },
  优秀: { resourceId: "aether", amount: 3 },
  惊世: { resourceId: "legend", amount: 1 },
};

function rewardItemName(plan: JourneyGeneratedTaskPlan): string {
  const completion = plan.completionResult;
  switch (completion.kind) {
    case "knowledge": return `${plan.title}便携记录器`;
    case "relationship": return `${plan.title}引荐信物`;
    case "service": return `${plan.title}应急工具包`;
    case "item": return `${plan.title}回收装备`;
    default: return `${plan.title}纪念铭牌`;
  }
}

const ITEM_REWARD_RARITY_BY_TIER: Readonly<Record<Exclude<JourneyCompletionTier, "未及格">, JourneyRewardItem["rarity"] | undefined>> = {
  及格: undefined,
  良好: "common",
  优秀: "rare",
  惊世: "legendary",
};

export function journeyRewardBundleForPlan(
  plan: JourneyGeneratedTaskPlan,
  tier: Exclude<JourneyCompletionTier, "未及格">,
): JourneyRewardBundle {
  const reward = JOURNEY_TIER_REWARDS[tier];
  const itemRarity = ITEM_REWARD_RARITY_BY_TIER[tier];
  const itemHash = createHash("sha256")
    // The catalog identity is stable across settlement tiers.  Tier changes
    // the public rarity, not which underlying reward item was granted.
    .update(plan.hiddenTaskCommitment)
    .digest("hex")
    .slice(0, 20);
  return {
    resources: [reward],
    attributeProgression: {
      mode: "no-direct-gain",
      evidenceSystem: "progressionRules.attributeEvidenceXp",
      summary: "Journey completion records server evidence and material/resource rewards only; it does not directly grant permanent base attributes.",
    },
    items: itemRarity ? [{
      itemKey: `journey_reward_${itemHash}`,
      displayName: rewardItemName(plan),
      rarity: itemRarity,
    }] : [],
  };
}

export interface JourneyTaskAdjudication {
  readonly authority: "server";
  readonly mainCompleted: number;
  readonly mainTotal: number;
  readonly bonusMainCompleted: number;
  readonly bonusMainTotal: number;
  readonly sideCompleted: number;
  readonly sideTotal: number;
  readonly completedObjectiveIds: readonly string[];
  readonly performance: JourneyTaskPerformance;
  readonly hiddenTask: {
    readonly commitment: string;
    readonly revealed: boolean;
    readonly completed?: boolean;
    /**
     * PR5c: reachability signal for the hidden tier. `false` when any
     * prerequisite object for any requiredAction is destroyed in canonical
     * state. Audit-only; the result page reads this to render WHY the hidden
     * tier was not awarded. Does not leak to PublicActionOption.
     */
    readonly prerequisiteReachable?: boolean;
    /**
     * PR5c: objectiveIds whose destroyed prerequisite blocked the hidden
     * tier. Empty when the hidden tier was awarded or when no prereqs are
     * destroyed. Audit-only.
     */
    readonly destroyedPrerequisiteObjectIds?: readonly string[];
    readonly description?: string;
    readonly requiredActions?: JourneyHiddenTaskSpec["requiredActions"];
  };
}

export interface JourneyTaskPerformance {
  readonly version: typeof JOURNEY_TASK_ADJUDICATION_VERSION;
  readonly scoreBps: number;
  readonly mainCompletionBps: number;
  readonly bonusMainCompletionBps: number;
  readonly sideCompletionBps: number;
  readonly executionQualityBps: number;
  readonly completedByRisk: Readonly<Record<JourneyTaskRisk, number>>;
  readonly exceptionalSuccesses: number;
  readonly failedActions: number;
  readonly paidResourceCosts: number;
  readonly missingResolutionEvidence: number;
  readonly perfectEligible: boolean;
  readonly reasons: readonly string[];
}

export interface JourneyTaskEvidenceEpisode {
  readonly phase?: "arrival" | "main" | "side" | "return";
  readonly generatedTaskObjective?: JourneyGeneratedTaskObjective;
  readonly settlement?: {
    readonly taskObjective?: {
      readonly objectiveId: string;
      readonly completionKind: "complete" | "failed";
    };
    readonly reward?: {
      readonly resourceId?: EpochResourceId;
      readonly amount?: number;
    };
  };
  readonly serverFacts?: {
    readonly storyBeat?: {
      readonly selectedAction: {
        readonly optionKey?: string;
        readonly risk?: "low" | "medium" | "high";
        readonly taskObjectiveId?: string;
        readonly completionKind?: "complete" | "failed";
        readonly resolution?: JourneyActionResolution;
      };
    };
  };
}

const PROPOSAL_FIELDS = new Set(["title", "premise", "playerBrief", "primaryObjective", "successResult", "completionResult", "objectives", "routes"]);
const PLAYER_BRIEF_FIELDS = new Set(["actor", "incident", "urgency", "failureConsequence"]);
const COMPLETION_RESULT_FIELDS = new Set(["kind", "returnMode", "summary"]);
const ROUTE_FIELDS = new Set([
  "routeId",
  "kind",
  "title",
  "factionObjectId",
  "objectiveIds",
  "unlockedByObjectiveIds",
]);
const OBJECTIVE_FIELDS = new Set([
  "objectiveId",
  "kind",
  "sequence",
  "stage",
  "prerequisiteObjectiveIds",
  "title",
  "objective",
  "completionCriteria",
  "sceneType",
  "locationId",
  "worldObjectIds",
  "actions",
  // PR5c: hiddenPrerequisiteObjectIds is whitelisted so server-emitted
  // proposals that carry hidden-prerequisite metadata pass validation.
  "hiddenPrerequisiteObjectIds",
]);
const ACTION_FIELDS = new Set([
  "optionKey",
  "label",
  "intent",
  "risk",
  "allowedEffectKinds",
  "targetObjectIds",
  "outcomeSummary",
  "selectsRouteId",
  // PR5b: approachTags is whitelisted so the fallback path can re-validate
  // its own calibrated proposal (which carries server-derived approachTags
  // from fallbackAction). The parser NEVER trusts a client-supplied value
  // — it ALWAYS re-derives approachTags from text + structured signals via
  // deriveActionApproachTags below. The whitelist entry only prevents the
  // field-not-allowed guard from firing on server-emitted proposals.
  "approachTags",
  // PR5c: objectImpact is whitelisted so server-emitted proposals that carry
  // object-impact metadata pass validation. The parser does NOT trust a
  // client-supplied value — the server derives objectImpact from the task
  // generation context. The whitelist entry only prevents the field-not-allowed
  // guard from firing on server-emitted proposals.
  "objectImpact",
]);
const ALLOWED_SCENE_TYPES = new Set<JourneyGeneratedTaskObjective["sceneType"]>([
  "livelihood",
  "commission",
  "world_event",
  "discovery",
  "health",
  "conflict",
]);
const ALLOWED_EFFECT_KINDS = new Set<JourneyTaskEffectKind>([
  "commission_offer",
  "journey_progress",
  "resource_delta",
  "clue_created",
  "relationship_signal",
  "world_reference",
]);
const ALLOWED_COMPLETION_RESULT_KINDS = new Set<JourneyCompletionResultKind>([
  "item", "knowledge", "world_state", "service", "relationship",
]);
const ALLOWED_COMPLETION_RETURN_MODES = new Set<JourneyCompletionReturnMode>(["carry", "report", "none"]);
const PLAYER_TEXT_FORBIDDEN = [
  "可核验",
  "签名行动",
  "服务器",
  "对象状态",
  "执行边界",
  "交付记录",
] as const;

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function assertOnlyFields(value: JsonRecord, fields: ReadonlySet<string>, code: string): void {
  if (Object.keys(value).some((key) => !fields.has(key))) throw new Error(code);
}

function text(value: unknown, field: string, max = 600): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) {
    throw new Error(`journey_task_${field}_invalid`);
  }
  return value.trim();
}

function playerText(value: unknown, field: string, max = 600): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`journey_task_${field}_invalid`);
  }
  const normalized = value.trim();
  if ([...normalized].length > max) {
    throw new Error(`journey_task_${field}_too_long`);
  }
  if (PLAYER_TEXT_FORBIDDEN.some((forbidden) => normalized.includes(forbidden))) {
    throw new Error("journey_task_player_text_forbidden");
  }
  return normalized;
}

function playerBrief(value: unknown): JourneyPlayerBrief {
  if (!isRecord(value)) throw new Error("journey_task_player_brief_invalid");
  assertOnlyFields(value, PLAYER_BRIEF_FIELDS, "journey_task_player_brief_field_not_allowed");
  const actor = playerText(value.actor, "player_brief_actor", 80);
  const incident = playerText(value.incident, "player_brief_incident", 260);
  const urgency = playerText(value.urgency, "player_brief_urgency", 180);
  const failureConsequence = playerText(value.failureConsequence, "player_brief_failure_consequence", 260);
  if ([...incident].length < 6 || [...urgency].length < 6 || [...failureConsequence].length < 6) {
    throw new Error("journey_task_player_brief_invalid");
  }
  return { actor, incident, urgency, failureConsequence };
}

function hasVisibleChoiceTradeoff(left: JourneyGeneratedTaskAction, right: JourneyGeneratedTaskAction): boolean {
  if (left.risk !== right.risk) return true;
  if (left.allowedEffectKinds.join("|") !== right.allowedEffectKinds.join("|")) return true;
  return left.targetObjectIds.join("|") !== right.targetObjectIds.join("|");
}

export function inferJourneyCompletionResult(successResult: string): JourneyCompletionResult {
  const summary = text(successResult, "success_result", 300);
  if (/记录|报告|数据|图谱|图|清单|复核单|凭证|档案|结论|回执/u.test(summary)) {
    return { kind: "knowledge", returnMode: "report", summary };
  }
  if (/样本|物资|器材|芯片|钥匙|药剂|战利品|兽核|道具|遗物/u.test(summary)) {
    return { kind: "item", returnMode: "carry", summary };
  }
  if (/许可|资格|信任|关系|盟约|引荐/u.test(summary)) {
    return { kind: "relationship", returnMode: "none", summary };
  }
  if (/修复|恢复|护送|交接|通过|救援|净化|稳定|供水|复航/u.test(summary)) {
    return { kind: "service", returnMode: "none", summary };
  }
  return { kind: "world_state", returnMode: "none", summary };
}

function completionResult(value: unknown, successResult: string): JourneyCompletionResult {
  if (!isRecord(value)) throw new Error("journey_task_completion_result_invalid");
  assertOnlyFields(value, COMPLETION_RESULT_FIELDS, "journey_task_completion_result_field_not_allowed");
  if (typeof value.kind !== "string" || !ALLOWED_COMPLETION_RESULT_KINDS.has(value.kind as JourneyCompletionResultKind)) {
    throw new Error("journey_task_completion_result_kind_invalid");
  }
  if (typeof value.returnMode !== "string"
    || !ALLOWED_COMPLETION_RETURN_MODES.has(value.returnMode as JourneyCompletionReturnMode)) {
    throw new Error("journey_task_completion_return_mode_invalid");
  }
  if (value.returnMode === "carry" && value.kind !== "item") {
    throw new Error("journey_task_completion_return_mode_invalid");
  }
  return {
    kind: value.kind as JourneyCompletionResultKind,
    returnMode: value.returnMode as JourneyCompletionReturnMode,
    summary: text(value.summary, "completion_result_summary", 300),
  };
}

function slug(value: unknown, field: string): string {
  const normalized = text(value, field, 96);
  if (!/^[a-z0-9][a-z0-9_-]*$/u.test(normalized)) throw new Error(`journey_task_${field}_invalid`);
  return normalized;
}

function uniqueTexts(value: unknown, field: string, min: number, max: number): readonly string[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    throw new Error(`journey_task_${field}_invalid`);
  }
  const values = value.map((entry) => text(entry, field, 128));
  if (new Set(values).size !== values.length) throw new Error(`journey_task_${field}_duplicate`);
  return values;
}

/**
 * Sampling may describe an action, but its risk label is not authoritative.
 * The server recomputes risk from semantics, persists that result in the task
 * plan, and signs it into every later scene contract.
 */
export function normalizeJourneyTaskActionRisk(input: {
  readonly proposedRisk: JourneyTaskRisk;
  readonly taskType: string;
  readonly actionText?: string;
  readonly objectiveKind?: JourneyTaskObjectiveKind;
  readonly objectiveStage?: number;
  readonly sceneType: JourneyGeneratedTaskObjective["sceneType"];
  readonly targetObjects: readonly JourneyAvailableWorldObject[];
  readonly allowedEffectKinds: readonly JourneyTaskEffectKind[];
}): JourneyTaskRisk {
  const objectText = input.targetObjects.map((object) =>
    `${object.type} ${object.label} ${(object.tags ?? []).join(" ")}`).join(" ");
  const taskText = input.taskType.toLocaleLowerCase("en-US");
  const actionText = `${input.actionText ?? ""} ${objectText}`.toLocaleLowerCase("en-US");
  const dangerousObject = input.targetObjects.some((object) =>
    /^(?:creature|monster|anomaly|hazard|weapon|mutant|beast|hostile)$/u.test(object.type.toLocaleLowerCase("en-US"))
    || (object.tags ?? []).some((tag) => /(?:hostile|hazard|anomaly|boss|mutant|combat|危险|敌对|异常|变异)/iu.test(tag)));
  const dangerousTask = /(?:猎杀|狩猎|清剿|战斗|突袭|镇压|击杀|活捉|变异兽|怪物|收容|异常|失控|污染|hostile|hunt|kill|combat|raid|mutant|beast|anomal|containment|hazard)/iu.test(taskText);
  const violentAction = /(?:猎杀|狩猎|清剿|战斗|突袭|镇压|击杀|活捉|攻击|hostile|hunt|kill|combat|raid|capture)/iu.test(actionText);
  const anomalyAction = /(?:高风险|危险|致命|收容|异常|失控|污染|爆炸|辐射|high-risk|danger|lethal|anomal|containment|hazard)/iu.test(actionText);
  if (input.objectiveKind === "choice") return "low";
  const preparationAction = input.objectiveStage === 1
    && /(?:核对.+(?:步骤|顺序|边界)|检查.+(?:状态|记录)|执行前准备|确认.+(?:条件|边界)|check|inspect|verify.+condition|prepar)/iu.test(actionText);
  if (preparationAction) return input.proposedRisk;
  let floor: JourneyTaskRisk = "low";
  if (["conflict", "world_event", "health"].includes(input.sceneType)
    || dangerousObject
    || dangerousTask
    || input.allowedEffectKinds.includes("resource_delta")) {
    floor = "medium";
  }
  if ((input.sceneType === "conflict" && (dangerousObject || violentAction))
    || (dangerousObject && (violentAction || anomalyAction))
    || (input.sceneType === "world_event" && (dangerousObject || anomalyAction))) {
    floor = "high";
  }
  const weight: Readonly<Record<JourneyTaskRisk, number>> = { low: 0, medium: 1, high: 2 };
  return weight[input.proposedRisk] >= weight[floor] ? input.proposedRisk : floor;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (!isRecord(value)) return JSON.stringify(value);
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(",")}}`;
}

function unsignedPlanHash(plan: Omit<JourneyGeneratedTaskPlan, "hiddenTaskCommitment">): `sha256:${string}` {
  return `sha256:${createHash("sha256").update(stableJson(plan)).digest("hex")}`;
}

function deriveHiddenFromUnsignedPlan(
  plan: Omit<JourneyGeneratedTaskPlan, "hiddenTaskCommitment">,
  entropy: Uint8Array,
): JourneyHiddenTaskSpec {
  const routedObjectiveIds = new Set(plan.routes.flatMap((route) => route.objectiveIds));
  const allMain = plan.objectives.filter((objective) => objective.kind === "main");
  // A hidden requirement must remain achievable regardless of which mutually
  // exclusive route is selected. Graph plans therefore seal a common main node.
  const commonMain = allMain.filter((objective) => !routedObjectiveIds.has(objective.objectiveId));
  const main = commonMain.length ? commonMain : allMain;
  const allSides = plan.objectives.filter((objective) => objective.kind === "side");
  const routeNeutralSides = allSides.filter((objective) =>
    !objective.prerequisiteObjectiveIds.some((objectiveId) => routedObjectiveIds.has(objectiveId)));
  const sides = routeNeutralSides.length ? routeNeutralSides : allSides;
  const selected = [
    main[entropy[0] % main.length],
    sides[entropy[1] % sides.length],
  ];
  const requiredActions = selected.map((objective, index) => ({
    objectiveId: objective.objectiveId,
    optionKey: objective.actions[entropy[index + 2] % objective.actions.length].optionKey,
  }));
  return {
    description: `以服务器封存的特定方式完成“${selected[0].title}”与支线“${selected[1].title}”。`,
    requiredActions,
  };
}

function sealedHiddenCommitment(input: {
  readonly nonce: string;
  readonly planHash: string;
  readonly hiddenTask: JourneyHiddenTaskSpec;
}): `sha256:${string}` {
  return `sha256:${createHash("sha256")
    .update(`${input.nonce}:${input.planHash}:${stableJson(input.hiddenTask)}`)
    .digest("hex")}`;
}

function assertHiddenTaskSpecForPlan(
  plan: Omit<JourneyGeneratedTaskPlan, "hiddenTaskCommitment">,
  spec: JourneyHiddenTaskSpec,
) {
  if (typeof spec.description !== "string" || !spec.description.trim()
    || !Array.isArray(spec.requiredActions) || spec.requiredActions.length !== 2) {
    throw new Error("journey_hidden_task_seal_invalid");
  }
  const selected = spec.requiredActions.map((required) => {
    const objective = plan.objectives.find((candidate) => candidate.objectiveId === required.objectiveId);
    if (!objective || !objective.actions.some((action) => action.optionKey === required.optionKey)) {
      throw new Error("journey_hidden_task_seal_invalid");
    }
    return objective;
  });
  if (selected[0]?.kind !== "main" || selected[1]?.kind !== "side"
    || spec.description !== `以服务器封存的特定方式完成“${selected[0].title}”与支线“${selected[1].title}”。`) {
    throw new Error("journey_hidden_task_seal_invalid");
  }
}

export function normalizeJourneyHiddenTaskSeal(
  plan: JourneyGeneratedTaskPlan,
  seal: JourneyHiddenTaskSeal,
): JourneyHiddenTaskSeal {
  const { hiddenTaskCommitment: _commitment, ...unsigned } = plan;
  if (!seal || seal.version !== 1
    || !/^[A-Za-z0-9_-]{32,128}$/u.test(seal.nonce)
    || !/^sha256:[a-f0-9]{64}$/u.test(seal.planHash)
    || !/^sha256:[a-f0-9]{64}$/u.test(seal.commitment)
    || seal.planHash !== unsignedPlanHash(unsigned)
    || seal.commitment !== plan.hiddenTaskCommitment) {
    throw new Error("journey_hidden_task_seal_invalid");
  }
  assertHiddenTaskSpecForPlan(unsigned, seal.hiddenTask);
  if (sealedHiddenCommitment(seal) !== seal.commitment) {
    throw new Error("journey_hidden_task_seal_invalid");
  }
  return {
    version: 1,
    commitment: seal.commitment,
    planHash: seal.planHash,
    nonce: seal.nonce,
    hiddenTask: {
      description: seal.hiddenTask.description,
      requiredActions: seal.hiddenTask.requiredActions.map((required) => ({ ...required })),
    },
  };
}

export function deriveJourneyHiddenTask(
  plan: JourneyGeneratedTaskPlan,
  hiddenTaskSeal: JourneyHiddenTaskSeal,
): JourneyHiddenTaskSpec {
  return normalizeJourneyHiddenTaskSeal(plan, hiddenTaskSeal).hiddenTask;
}

export function validateJourneyTaskProposal(input: {
  readonly proposal: unknown;
  readonly taskType: string;
  readonly scenarioMapId: string;
  readonly availableWorldObjects: readonly JourneyAvailableWorldObject[];
  readonly source: JourneyTaskPlanSource;
}): JourneyTaskPlanInstallation {
  if (!isRecord(input.proposal)) throw new Error("journey_task_proposal_invalid");
  assertOnlyFields(input.proposal, PROPOSAL_FIELDS, "journey_task_proposal_field_not_allowed");
  const knownObjects = new Map(input.availableWorldObjects.map((object) => [object.id, object]));
  if (!knownObjects.has(input.scenarioMapId)) throw new Error("journey_task_scenario_map_not_grounded");
  const normalizedTaskType = text(input.taskType, "task_type", 160);
  const publicBrief = playerBrief(input.proposal.playerBrief);
  if (!Array.isArray(input.proposal.objectives)) throw new Error("journey_task_objectives_invalid");
  const rawObjectives = input.proposal.objectives;
  const objectiveIds = new Set<string>();
  const optionKeys = new Set<string>();
  const objectives = rawObjectives.map((rawObjective, index): JourneyGeneratedTaskObjective => {
    if (!isRecord(rawObjective)) throw new Error("journey_task_objective_invalid");
    assertOnlyFields(rawObjective, OBJECTIVE_FIELDS, "journey_task_objective_field_not_allowed");
    const objectiveId = slug(rawObjective.objectiveId, `objective_id_${index}`);
    if (objectiveIds.has(objectiveId)) throw new Error("journey_task_objective_id_duplicate");
    objectiveIds.add(objectiveId);
    if (rawObjective.kind !== "main" && rawObjective.kind !== "side" && rawObjective.kind !== "choice") {
      throw new Error("journey_task_objective_kind_invalid");
    }
    const objectiveKind = rawObjective.kind;
    if (!Number.isSafeInteger(rawObjective.sequence) || Number(rawObjective.sequence) < 1) {
      throw new Error("journey_task_objective_sequence_invalid");
    }
    const stage = Number(rawObjective.stage);
    if (!Number.isSafeInteger(stage) || stage < 1 || stage > 32) {
      throw new Error("journey_task_objective_stage_invalid");
    }
    const prerequisiteObjectiveIds = uniqueTexts(
      rawObjective.prerequisiteObjectiveIds,
      `prerequisite_objective_ids_${index}`,
      0,
      8,
    );
    if (typeof rawObjective.sceneType !== "string" || !ALLOWED_SCENE_TYPES.has(rawObjective.sceneType as JourneyGeneratedTaskObjective["sceneType"])) {
      throw new Error("journey_task_scene_type_invalid");
    }
    const locationId = text(rawObjective.locationId, `location_id_${index}`, 128);
    if (!knownObjects.has(locationId)) throw new Error(`journey_task_location_not_grounded:${locationId}`);
    const worldObjectIds = uniqueTexts(rawObjective.worldObjectIds, `world_object_ids_${index}`, 1, 8);
    const ungroundedObjectIds = worldObjectIds.filter((objectId) => !knownObjects.has(objectId));
    const locationMissingFromObjects = !worldObjectIds.includes(locationId);
    if (locationMissingFromObjects || ungroundedObjectIds.length > 0) {
      const detail: string[] = [];
      if (locationMissingFromObjects) detail.push(`locationId:${locationId}`);
      if (ungroundedObjectIds.length > 0) detail.push(`objects:${ungroundedObjectIds.join(",")}`);
      throw new Error(`journey_task_world_object_not_grounded:${detail.join(";")}`);
    }
    // PR5c: reject any proposal whose objective.worldObjectIds references a
    // destroyed object. A destroyed object is no longer eligible as a
    // grounding target — the next journey's planner refuses to ground on
    // destroyed objects (spec §6.10 持久作用域 → grounded context loop).
    const destroyedObjectIds = worldObjectIds.filter((objectId) => {
      const candidate = knownObjects.get(objectId);
      return candidate?.canonicalStatusDigest?.status === "destroyed";
    });
    if (destroyedObjectIds.length > 0) {
      throw new Error(`journey_task_plan_references_destroyed_object:${destroyedObjectIds.join(",")}`);
    }
    if (!Array.isArray(rawObjective.actions)
      || rawObjective.actions.length !== JOURNEY_TASK_OBJECTIVE_LIMITS.actionsPerObjective) {
      throw new Error("journey_task_actions_invalid");
    }
    const actions = rawObjective.actions.map((rawAction, actionIndex): JourneyGeneratedTaskAction => {
      if (!isRecord(rawAction)) throw new Error("journey_task_action_invalid");
      assertOnlyFields(rawAction, ACTION_FIELDS, "journey_task_action_field_not_allowed");
      const optionKey = slug(rawAction.optionKey, `option_key_${index}_${actionIndex}`);
      if (optionKeys.has(optionKey)) throw new Error("journey_task_option_key_duplicate");
      optionKeys.add(optionKey);
      if (rawAction.risk !== "low" && rawAction.risk !== "medium" && rawAction.risk !== "high") {
        throw new Error("journey_task_action_risk_invalid");
      }
      const allowedEffectKinds = uniqueTexts(rawAction.allowedEffectKinds, `allowed_effect_kinds_${index}_${actionIndex}`, 1, 4);
      if (allowedEffectKinds.some((kind) => !ALLOWED_EFFECT_KINDS.has(kind as JourneyTaskEffectKind))) {
        throw new Error("journey_task_action_effect_invalid");
      }
      const targetObjectIds = uniqueTexts(rawAction.targetObjectIds, `target_object_ids_${index}_${actionIndex}`, 1, 6);
      if (targetObjectIds.some((objectId) => !worldObjectIds.includes(objectId))) {
        throw new Error("journey_task_action_target_not_grounded");
      }
      const selectsRouteId = rawAction.selectsRouteId === undefined
        ? undefined
        : slug(rawAction.selectsRouteId, `selects_route_id_${index}_${actionIndex}`);
      const actionLabel = playerText(rawAction.label, `action_label_${index}_${actionIndex}`, 220);
      const actionIntent = playerText(rawAction.intent, `action_intent_${index}_${actionIndex}`, 500);
      const actionOutcomeSummary = playerText(rawAction.outcomeSummary, `outcome_summary_${index}_${actionIndex}`, 900);
      // PR5b: derive approach tags server-side from text + structured signals.
      // INTERNAL-only — the field never appears in PublicActionOption and is
      // never accepted from the raw proposal (ACTION_FIELDS gates it out).
      const approachTags = deriveActionApproachTags({
        actionLabel,
        actionIntent,
        actionOutcomeSummary,
        sceneType: rawObjective.sceneType as JourneyGeneratedTaskObjective["sceneType"],
        objectiveKind,
        allowedEffectKinds: allowedEffectKinds as readonly JourneyTaskEffectKind[],
        ...(selectsRouteId ? { selectsRouteId } : {}),
      });
      return {
        optionKey,
        label: actionLabel,
        intent: actionIntent,
        risk: input.source === "server_fallback"
          ? rawAction.risk
          : normalizeJourneyTaskActionRisk({
              proposedRisk: rawAction.risk,
              taskType: normalizedTaskType,
              actionText: `${String(rawAction.label ?? "")} ${String(rawAction.intent ?? "")}`,
              objectiveKind,
              objectiveStage: stage,
              sceneType: rawObjective.sceneType as JourneyGeneratedTaskObjective["sceneType"],
              targetObjects: targetObjectIds
                .map((objectId) => knownObjects.get(objectId))
                .filter((object): object is JourneyAvailableWorldObject => Boolean(object)),
              allowedEffectKinds: allowedEffectKinds as readonly JourneyTaskEffectKind[],
            }),
        allowedEffectKinds: allowedEffectKinds as readonly JourneyTaskEffectKind[],
        targetObjectIds,
        outcomeSummary: actionOutcomeSummary,
        ...(selectsRouteId ? { selectsRouteId } : {}),
        ...(approachTags.length > 0 ? { approachTags } : {}),
      };
    });
    return {
      objectiveId,
      kind: objectiveKind,
      sequence: Number(rawObjective.sequence),
      stage,
      prerequisiteObjectiveIds,
      title: playerText(rawObjective.title, `objective_title_${index}`, 180),
      objective: playerText(rawObjective.objective, `objective_${index}`, 500),
      completionCriteria: text(rawObjective.completionCriteria, `completion_criteria_${index}`, 500),
      sceneType: rawObjective.sceneType as JourneyGeneratedTaskObjective["sceneType"],
      locationId,
      worldObjectIds,
      actions,
    };
  });
  const main = objectives.filter((objective) => objective.kind === "main");
  const side = objectives.filter((objective) => objective.kind === "side");
  const choices = objectives.filter((objective) => objective.kind === "choice");
  if (main.length < JOURNEY_TASK_OBJECTIVE_LIMITS.mainMin || main.length > JOURNEY_TASK_OBJECTIVE_LIMITS.mainMax) {
    throw new Error("journey_task_main_objective_count_invalid");
  }
  if (side.length < JOURNEY_TASK_OBJECTIVE_LIMITS.sideMin || side.length > JOURNEY_TASK_OBJECTIVE_LIMITS.sideMax) {
    throw new Error("journey_task_side_objective_count_invalid");
  }
  if (choices.length > JOURNEY_TASK_OBJECTIVE_LIMITS.choiceMax) {
    throw new Error("journey_task_choice_objective_count_invalid");
  }
  for (const kind of ["main", "side", "choice"] as const) {
    const sequences = objectives.filter((objective) => objective.kind === kind).map((objective) => objective.sequence).sort((a, b) => a - b);
    if (sequences.some((sequence, index) => sequence !== index + 1)) {
      throw new Error(`journey_task_${kind}_sequence_invalid`);
    }
  }

  if (!Array.isArray(input.proposal.routes)
    || input.proposal.routes.length < 1
    || input.proposal.routes.length > JOURNEY_TASK_OBJECTIVE_LIMITS.routeMax) {
    throw new Error("journey_task_routes_invalid");
  }
  const routeIds = new Set<string>();
  const routes: readonly JourneyTaskGraphRoute[] = input.proposal.routes.map((rawRoute, routeIndex): JourneyTaskGraphRoute => {
      if (!isRecord(rawRoute)) throw new Error("journey_task_route_invalid");
      assertOnlyFields(rawRoute, ROUTE_FIELDS, "journey_task_route_field_not_allowed");
      const routeId = slug(rawRoute.routeId, `route_id_${routeIndex}`);
      if (routeIds.has(routeId)) throw new Error("journey_task_route_id_duplicate");
      routeIds.add(routeId);
      if (rawRoute.kind !== "choice" && rawRoute.kind !== "unlock") {
        throw new Error("journey_task_route_kind_invalid");
      }
      const objectiveIdsForRoute = uniqueTexts(rawRoute.objectiveIds, `route_objective_ids_${routeIndex}`, 1, 4);
      const unlockedByObjectiveIds = uniqueTexts(
        rawRoute.unlockedByObjectiveIds,
        `route_unlocked_by_objective_ids_${routeIndex}`,
        rawRoute.kind === "unlock" ? 1 : 0,
        4,
      );
      const factionObjectId = rawRoute.factionObjectId === undefined
        ? undefined
        : text(rawRoute.factionObjectId, `route_faction_object_id_${routeIndex}`, 128);
      if (factionObjectId && !knownObjects.has(factionObjectId)) {
        throw new Error("journey_task_route_faction_not_grounded");
      }
      return {
        routeId,
        kind: rawRoute.kind,
        title: text(rawRoute.title, `route_title_${routeIndex}`, 180),
        ...(factionObjectId ? { factionObjectId } : {}),
        objectiveIds: objectiveIdsForRoute,
        unlockedByObjectiveIds,
      };
  });

  const objectiveById = new Map(objectives.map((objective) => [objective.objectiveId, objective]));
  const objectiveRouteIds = new Map<string, string>();
  for (const route of routes) {
      if (route.kind === "choice" && route.unlockedByObjectiveIds.length > 0) {
        throw new Error("journey_task_choice_route_unlock_invalid");
      }
      if (route.kind === "choice" && route.objectiveIds.length < 2) {
        throw new Error("journey_task_choice_route_too_short");
      }
    for (const objectiveId of route.objectiveIds) {
        const objective = objectiveById.get(objectiveId);
        if (!objective || objective.kind !== "main") throw new Error("journey_task_route_objective_invalid");
        if (objectiveRouteIds.has(objectiveId)) throw new Error("journey_task_route_objective_duplicate");
        objectiveRouteIds.set(objectiveId, route.routeId);
      }
    for (const unlockId of route.unlockedByObjectiveIds) {
        const unlock = objectiveById.get(unlockId);
        if (!unlock || unlock.kind !== "side") throw new Error("journey_task_route_unlock_objective_invalid");
        if (route.objectiveIds.some((objectiveId) =>
          Number(objectiveById.get(objectiveId)?.stage) <= Number(unlock.stage))) {
          throw new Error("journey_task_route_unlock_stage_invalid");
        }
      }
    }
  if (!main.some((objective) => !objectiveRouteIds.has(objective.objectiveId))) {
    throw new Error("journey_task_graph_common_main_required");
  }
  const selectedRouteIds = new Set<string>();
  for (const objective of objectives) {
    for (const prerequisiteId of objective.prerequisiteObjectiveIds) {
      const prerequisite = objectiveById.get(prerequisiteId);
      if (!prerequisite || prerequisite.objectiveId === objective.objectiveId) {
        throw new Error("journey_task_prerequisite_invalid");
      }
      if (prerequisite.stage >= objective.stage) {
        throw new Error("journey_task_prerequisite_stage_invalid");
      }
    }
    const routeSelections = objective.actions.map((action) => action.selectsRouteId).filter(Boolean) as string[];
    if (objective.kind === "choice") {
      if (routeSelections.length !== objective.actions.length || new Set(routeSelections).size !== routeSelections.length) {
        throw new Error("journey_task_choice_routes_invalid");
      }
      if (!hasVisibleChoiceTradeoff(objective.actions[0]!, objective.actions[1]!)) {
        throw new Error("journey_task_choice_tradeoff_invalid");
      }
      for (const routeId of routeSelections) {
        const route = routes.find((candidate) => candidate.routeId === routeId);
        if (!route || route.kind !== "choice") throw new Error("journey_task_choice_route_invalid");
        if (route.objectiveIds.some((objectiveId) =>
          Number(objectiveById.get(objectiveId)?.stage) <= Number(objective.stage))) {
          throw new Error("journey_task_choice_route_stage_invalid");
        }
        const factionObjectId = route.factionObjectId;
        const action = objective.actions.find((candidate) => candidate.selectsRouteId === routeId);
        if (factionObjectId && !action?.targetObjectIds.includes(factionObjectId)) {
          throw new Error("journey_task_choice_faction_target_invalid");
        }
        selectedRouteIds.add(routeId);
      }
    } else if (routeSelections.length > 0) {
      throw new Error("journey_task_route_selection_not_allowed");
    }
  }
  if (routes.some((route) => route.kind === "choice" && !selectedRouteIds.has(route.routeId))) {
    throw new Error("journey_task_choice_route_unreachable");
  }
  const successResult = text(input.proposal.successResult, "success_result", 300);
  const unsigned: Omit<JourneyGeneratedTaskPlan, "hiddenTaskCommitment"> = {
    version: JOURNEY_TASK_PLAN_VERSION,
    source: input.source,
    adjudicationVersion: JOURNEY_TASK_ADJUDICATION_VERSION,
    taskType: normalizedTaskType,
    scenarioMapId: text(input.scenarioMapId, "scenario_map_id", 128),
    title: playerText(input.proposal.title, "title", 24),
    premise: text(input.proposal.premise, "premise", 900),
    playerBrief: publicBrief,
    primaryObjective: text(input.proposal.primaryObjective, "primary_objective", 600),
    successResult,
    completionResult: completionResult(input.proposal.completionResult, successResult),
    objectives: objectives.sort((left, right) => left.stage - right.stage
      || left.sequence - right.sequence
      || left.objectiveId.localeCompare(right.objectiveId)),
    routes,
  };
  const hiddenTask = deriveHiddenFromUnsignedPlan(unsigned, randomBytes(4));
  const nonce = randomBytes(32).toString("base64url");
  const planHash = unsignedPlanHash(unsigned);
  const commitment = sealedHiddenCommitment({ nonce, planHash, hiddenTask });
  const plan = Object.freeze({ ...unsigned, hiddenTaskCommitment: commitment });
  const hiddenTaskSeal = normalizeJourneyHiddenTaskSeal(plan, {
    version: 1,
    commitment,
    planHash,
    nonce,
    hiddenTask,
  });
  return { plan, hiddenTaskSeal };
}

/**
 * PR5b additive (journeyRoleplayRules integration). Internal-only approach-tag
 * derivation for a single journey task action.
 *
 * The function is the single server-owned source for the `approachTags`
 * field written onto {@link JourneyGeneratedTaskAction}. The derivation is
 * deterministic and LLM-free: it inspects the action's text + structured
 * signals (allowed effect kinds, scene type, objective kind, selected route)
 * and emits at most one approach tag for the first signal that fires. The
 * output is gated through {@link isApproachTag} so any heuristic drift
 * surfaces as an empty array (fail-closed) rather than an invalid tag.
 *
 * Zero-bonus boundary: this field is INTERNAL — it does NOT surface on
 * `PublicActionOption` / `PublicQuestOffer`. The roleplay-doubt hook in
 * `submitHostedAction` reads it server-side; an action without a matching
 * signal simply contributes no roleplay deviation.
 *
 * Mapping v1 (PR5b spec §6.9):
 *  - escort/aid/rescue/protect signal → ['support']
 *  - stealth/avoid/sneak signal → ['stealth']
 *  - supply/logistics/deliver signal → ['logistics']
 *  - scout/recon/investigate signal OR discovery scene → ['scout']
 *  - faction route selection (factionObjectId present) → ['diplomacy']
 *  - diplomacy/negotiate/liaison signal → ['diplomacy']
 *  - combat/fight/strike/hunt signal OR conflict scene → ['combat']
 *  - no signal → [] (no observable roleplay approach)
 *
 * Bumping the signal regexes / ordering MUST bump
 * {@link ROLEPLAY_PATTERN_VERSION} in journeyRoleplayRules so existing
 * identities re-issue their patterns against the new mapping (action tags
 * feed the comparator).
 */
export interface DeriveActionApproachTagsInput {
  /** Action label and intent — mined for approach-tag signal keywords. */
  readonly actionLabel?: string;
  readonly actionIntent?: string;
  readonly actionOutcomeSummary?: string;
  readonly sceneType?: JourneyGeneratedTaskObjective["sceneType"];
  readonly objectiveKind?: JourneyTaskObjectiveKind;
  readonly allowedEffectKinds: readonly JourneyTaskEffectKind[];
  /**
   * Route selection signal. PR5b v1 does NOT auto-derive 'diplomacy' from
   * route selection alone — only explicit text signals trigger the diplomacy
   * tag. The spec's "faction route → ['diplomacy'] 或按
   * routeSelection.factionObjectId" is permissive; v1 picks the
   * text-only path so generic routing actions (e.g. "接受 faction 提出的
   * 路线") do not drag the acting identity into a roleplay-doubt penalty
   * before the text-mining is calibrated against live telemetry. These
   * fields are retained as audit context but are not consulted here.
   */
  readonly selectsRouteId?: string;
  readonly routeFactionObjectId?: string;
}

const APPROACH_SIGNAL_COMBAT = /combat|fight|strike|assault|hunt|battle|战斗|猎杀|袭击|刺杀|攻击|交战|剿|突围/iu;
const APPROACH_SIGNAL_SCOUT = /scout|recon|investigate|survey|勘探|侦察|调查|勘测|测绘|监控/iu;
const APPROACH_SIGNAL_LOGISTICS = /supply|logistics|deliver|cargo|补给|物流|运送|交付|运输|调度/iu;
const APPROACH_SIGNAL_SUPPORT = /escort|aid|rescue|assist|protect|护送|救援|协助|援助|保护|照料|治疗/iu;
const APPROACH_SIGNAL_STEALTH = /stealth|avoid|sneak|hide|evade|潜行|回避|避开|隐匿|悄|无声/iu;
const APPROACH_SIGNAL_DIPLOMACY = /diplomacy|negotiate|parley|liaison|外交|谈判|联络|斡旋|交涉/iu;

export function deriveActionApproachTags(input: DeriveActionApproachTagsInput): readonly ApproachTag[] {
  const text = `${input.actionLabel ?? ""} ${input.actionIntent ?? ""} ${input.actionOutcomeSummary ?? ""}`;
  // Ordered checks: support/stealth/logistics/diplomacy by text first (the
  // highest-signal action verbs), then scout/combat (text or scene-type
  // inference), then effect-kind fallbacks. First match wins. The order is
  // versioned via ROLEPLAY_PATTERN_VERSION.
  if (APPROACH_SIGNAL_SUPPORT.test(text)) return filterTags(["support"]);
  if (APPROACH_SIGNAL_STEALTH.test(text)) return filterTags(["stealth"]);
  if (APPROACH_SIGNAL_LOGISTICS.test(text)) return filterTags(["logistics"]);
  if (APPROACH_SIGNAL_DIPLOMACY.test(text)) return filterTags(["diplomacy"]);
  if (APPROACH_SIGNAL_SCOUT.test(text) || input.sceneType === "discovery") {
    return filterTags(["scout"]);
  }
  if (APPROACH_SIGNAL_COMBAT.test(text) || input.sceneType === "conflict") {
    return filterTags(["combat"]);
  }
  // resource_delta effect on a non-combat/non-scout scene defaults to
  // logistics (procurement / foraging). relationship_signal defaults to
  // diplomacy. These are weak signals — they only fire when no stronger
  // text/scene signal matched.
  if (input.allowedEffectKinds.includes("resource_delta")) return filterTags(["logistics"]);
  if (input.allowedEffectKinds.includes("relationship_signal")) return filterTags(["diplomacy"]);
  // No observable signal produces no roleplay approach tag.
  return [];
}

/** Defence-in-depth: drop any tag that is not a member of APPROACH_TAGS. */
function filterTags(tags: readonly string[]): readonly ApproachTag[] {
  const out: ApproachTag[] = [];
  for (const tag of tags) {
    if (isApproachTag(tag)) out.push(tag);
  }
  return out;
}

/**
 * Extended context for {@link fallbackAction} so the PR5b approach-tag
 * derivation has access to scene / objective / route signals. All fields
 * are optional; when absent the corresponding signal is omitted (the
 * derivation falls back to text + effect-kind signals).
 */
export interface FallbackActionContext {
  readonly sceneType?: JourneyGeneratedTaskObjective["sceneType"];
  readonly objectiveKind?: JourneyTaskObjectiveKind;
  /**
   * Faction object id of the route this action selects, when the action
   * carries a `selectsRouteId` that resolves to a faction-bearing route.
   * Drives the diplomacy signal in {@link deriveActionApproachTags}.
   */
  readonly routeFactionObjectId?: string;
}

function fallbackAction(
  action: JourneyTaskActionDefinition,
  optionKey: string,
  label: string,
  intent: string,
  outcomeSummary: string,
  context: FallbackActionContext = {},
): JourneyGeneratedTaskAction {
  const approachTags = deriveActionApproachTags({
    actionLabel: label,
    actionIntent: intent,
    actionOutcomeSummary: outcomeSummary,
    sceneType: context.sceneType,
    objectiveKind: context.objectiveKind,
    allowedEffectKinds: action.allowedEffectKinds,
    ...(action.targetObjectIds ? {} : {}),
    routeFactionObjectId: context.routeFactionObjectId,
  });
  return {
    optionKey,
    label,
    intent,
    risk: action.risk,
    allowedEffectKinds: action.allowedEffectKinds,
    targetObjectIds: action.targetObjectIds,
    outcomeSummary,
    // PR5b: server-derived approach tags for the roleplay-doubt hook.
    // INTERNAL-only — never surfaces on PublicActionOption.
    ...(approachTags.length > 0 ? { approachTags } : {}),
  };
}

function fallbackObjective(input: {
  readonly route: JourneyTaskRoute;
  readonly kind: JourneyTaskObjectiveKind;
  readonly sequence: number;
  readonly stage: number;
  readonly prerequisiteObjectiveIds: readonly string[];
  readonly suffix: string;
  readonly title: string;
  readonly objective: string;
  readonly completionCriteria: string;
  readonly sceneType?: JourneyGeneratedTaskObjective["sceneType"];
  readonly actions: readonly JourneyGeneratedTaskAction[];
}): JourneyGeneratedTaskObjective {
  const objectIds = [...new Set([input.route.locationId, ...input.actions.flatMap((action) => action.targetObjectIds)])];
  return {
    objectiveId: `${input.kind}_${input.sequence}_${input.suffix}`,
    kind: input.kind,
    sequence: input.sequence,
    stage: input.stage,
    prerequisiteObjectiveIds: input.prerequisiteObjectiveIds,
    title: input.title,
    objective: input.objective,
    completionCriteria: input.completionCriteria,
    sceneType: input.sceneType ?? input.route.sceneType,
    locationId: input.route.locationId,
    worldObjectIds: objectIds,
    actions: input.actions,
  };
}

const CATALOG_TASK_SIGNALS = [
  /实验|研究|样本|校准/iu,
  /试炼|考核|入门/iu,
  /猎杀|狩猎|变异兽|悬赏/iu,
  /救援|受困|撤离/iu,
  /护送|药品|交付/iu,
  /收容|失控|隔离/iu,
  /修复|中继|通信|维护/iu,
  /打捞|回收|残骸/iu,
  /清障|通道|绕行/iu,
  /调查|勘测|测绘|异常/iu,
  /档案|修复页|玻璃页/iu,
  /采样|月井|光质/iu,
  /车队|护卫|补给/iu,
  /预言|校验|审计/iu,
  /排练|剧场|演出/iu,
  /商队|贸易|查验/iu,
] as const;

function catalogFallbackRoute(input: {
  readonly taskType: string;
  readonly scenarioMapId: string;
  readonly availableWorldObjects: readonly JourneyAvailableWorldObject[];
}): JourneyTaskRoute | undefined {
  const catalog = journeyTaskRouteForRegion(input.scenarioMapId);
  if (!catalog) return undefined;
  const availableById = new Map(input.availableWorldObjects.map((object) => [object.id, object]));
  if (!availableById.has(catalog.locationId)) return undefined;
  const catalogText = [
    catalog.title,
    catalog.premise,
    catalog.mission.primaryObjective,
    ...catalog.actions.map((action) => `${action.label} ${action.intent}`),
  ].join(" ");
  const taskTypeMatchesCatalogMission = input.taskType.trim() === catalog.mission.primaryObjective.trim();
  if (!taskTypeMatchesCatalogMission
    && !CATALOG_TASK_SIGNALS.some((signal) => signal.test(input.taskType) && signal.test(catalogText))) {
    return undefined;
  }

  const worldObjects = catalog.worldObjects
    .map((object) => availableById.get(object.id))
    .filter((object): object is JourneyAvailableWorldObject => Boolean(object));
  const participantIds = catalog.participantIds.filter((participantId) => availableById.has(participantId));
  return {
    ...catalog,
    title: playerSafeFallbackText(catalog.title),
    premise: playerSafeFallbackText(catalog.premise),
    participantIds,
    worldObjects,
    actions: catalog.actions.map((action) => ({
      ...action,
      label: playerSafeFallbackText(action.label),
      intent: playerSafeFallbackText(action.intent),
      targetObjectIds: action.targetObjectIds.filter((objectId) => availableById.has(objectId)),
      outcomeSummary: playerSafeFallbackText(action.outcomeSummary),
      chapterTitle: playerSafeFallbackText(action.chapterTitle),
      actionNarrative: playerSafeFallbackText(action.actionNarrative),
    })),
    mission: {
      briefing: playerSafeFallbackText(catalog.mission.briefing),
      primaryObjective: playerSafeFallbackText(catalog.mission.primaryObjective),
      completionCriteria: playerSafeFallbackText(catalog.mission.completionCriteria),
      successResult: playerSafeFallbackText(catalog.mission.successResult),
    },
  };
}

function playerSafeFallbackText(value: string): string {
  return value
    .replaceAll("可核验", "可获认可的")
    .replaceAll("签名行动", "行动")
    .replaceAll("服务器", "主机")
    .replaceAll("对象状态", "现场状况")
    .replaceAll("执行边界", "风险范围")
    .replaceAll("交付记录", "交接说明");
}

function fallbackPlayerBrief(route: JourneyTaskRoute): JourneyPlayerBrief {
  const actorId = route.participantIds[0];
  const actor = route.worldObjects.find((object) => object.id === actorId)?.label
    ?? `${route.title}的现场负责人`;
  const locationLabel = route.worldObjects.find((object) => object.id === route.locationId)?.label ?? route.title;
  const primaryObjective = playerSafeFallbackText(route.mission.primaryObjective)
    .replace(/[。！？]+$/u, "");
  return {
    actor: playerSafeFallbackText(actor),
    incident: playerSafeFallbackText(route.premise),
    urgency: `你需要在离开${playerSafeFallbackText(locationLabel)}前完成“${primaryObjective}”。`,
    failureConsequence: `如果没有取得“${playerSafeFallbackText(route.mission.successResult)}”，本次任务会记为未完成，${playerSafeFallbackText(actor)}也无法按现有记录继续处理。`,
  };
}

/** Server-owned, map-grounded fallback used only when Sampling is unavailable or invalid. */
export function buildFallbackJourneyTaskPlan(input: {
  readonly taskType: string;
  readonly scenarioMapId: string;
  readonly availableWorldObjects: readonly JourneyAvailableWorldObject[];
  readonly riskProfile?: JourneyFallbackRiskProfile;
  /**
   * PR3. Optional world slice the fallback is grounded against. Used only to
   * carry `sliceHash` into the installation's `worldSliceHash`; absence
   * produces a deterministic sentinel hash. NEVER influences the plan content
   * itself (the plan is grounded on `availableWorldObjects` only).
   */
  readonly worldSlice?: { readonly sliceHash: `sha256:${string}` };
}): JourneyTaskPlanInstallation {
  const catalogRoute = catalogFallbackRoute(input);
  const route = catalogRoute ?? fallbackRouteFromMap(input);
  if (process.env.EPOCH_DIAG) console.error("[region-fallback]", JSON.stringify({
    scenarioMapId: input.scenarioMapId, taskType: input.taskType,
    catalogHit: Boolean(catalogRoute), catalogRouteKey: catalogRoute?.routeKey, catalogRegionId: catalogRoute?.regionId,
    finalRouteKey: route.routeKey, finalRegionId: route.regionId, locationId: route.locationId,
    objectsCount: route.worldObjects.length, actionsCount: route.actions.length,
    worldObjectsIds: route.worldObjects.map((o) => o.id).slice(0, 5),
  }));
  const primary = route.actions.find((action) => action.completesMission) ?? route.actions[0];
  const alternate = route.actions.find((action) => action.completesMission && action.optionKey !== primary.optionKey)
    ?? route.actions[1]
    ?? primary;
  const cautiousActions = [primary, alternate].sort((left, right) => {
    const riskWeight: Readonly<Record<JourneyTaskRisk, number>> = { low: 0, medium: 1, high: 2 };
    return riskWeight[left.risk] - riskWeight[right.risk] || left.optionKey.localeCompare(right.optionKey);
  });
  const cautiousPrimary = cautiousActions[0] ?? primary;
  const cautiousAlternate = cautiousActions[1] ?? alternate;
  const availableObjectIds = new Set(route.worldObjects.map((object) => object.id));
  const groundedActionTargets = (action: JourneyTaskActionDefinition) => [...new Set([
    route.locationId,
    ...action.targetObjectIds,
  ].filter((objectId) => availableObjectIds.has(objectId)))];
  const stageAction = (
    action: JourneyTaskActionDefinition,
    _stage: number,
    optionKey: string,
    label: string,
    intent: string,
    outcomeSummary: string,
    risk: JourneyTaskRisk = action.risk,
    context: FallbackActionContext = {},
  ) => fallbackAction(
    { ...action, risk, targetObjectIds: groundedActionTargets(action) },
    optionKey,
    label,
    intent,
    outcomeSummary,
    { sceneType: route.sceneType, ...context },
  );
  const branchTargetIds = new Set([...primary.targetObjectIds, ...alternate.targetObjectIds]);
  const branchObjects = route.worldObjects.filter((object) =>
    object.id !== route.locationId
    && branchTargetIds.has(object.id)
    && ["organization", "faction", "npc", "agent"].includes(object.type));
  const routeObjectById = new Map(route.worldObjects.map((object) => [object.id, object]));
  const affiliationSponsors = branchObjects.filter((object) =>
    object.type === "organization" || object.type === "faction")
    .sort((left, right) => Number(right.tags?.includes("agent_affiliated")) - Number(left.tags?.includes("agent_affiliated"))
      || Number(right.type === "faction") - Number(left.type === "faction")
      || left.id.localeCompare(right.id));
  const primarySponsor = affiliationSponsors[0] ?? branchObjects[0];
  const alternateSponsor = affiliationSponsors.find((object) => object.id !== primarySponsor?.id)
    ?? branchObjects.find((object) => object.id !== primarySponsor?.id);
  const primaryRouteId = `${route.routeKey}_route_direct`;
  const alternateRouteId = `${route.routeKey}_route_cautious`;
  const unlockedRouteId = `${route.routeKey}_route_unlocked`;
  const prepareId = "main_1_prepare";
  const choiceId = "choice_1_route";
  const sideUnlockId = "side_1_assist";
  const primaryExecuteId = "main_2_direct_execute";
  const primaryVerifyId = "main_3_direct_verify";
  const alternateExecuteId = "main_4_cautious_execute";
  const alternateVerifyId = "main_5_cautious_verify";
  const unlockedMainId = "main_6_unlocked_followup";
  const choiceAction = (
    action: JourneyTaskActionDefinition,
    sponsor: JourneyAvailableWorldObject | undefined,
    routeId: string,
    suffix: string,
    _routeLabel: string,
    risk: JourneyTaskRisk,
  ): JourneyGeneratedTaskAction => {
    // PR5b: a choice action selects a route; when the sponsor is a faction /
    // organization, propagate its id so deriveActionApproachTags emits
    // 'diplomacy' for the roleplay-doubt comparator. The choice action's
    const sponsorFactionId = sponsor && ["organization", "faction"].includes(sponsor.type)
      ? sponsor.id
      : undefined;
    const base = stageAction(
      { ...action, risk },
      1,
      `${route.routeKey}_choose_${suffix}`,
      `选择“${action.label}”`,
      action.intent,
      sponsor
        ? `身份与${sponsor.label}确认先执行“${action.label}”，另一种做法暂不执行。`
        : `身份确认先执行“${action.label}”，另一种做法暂不执行。`,
      risk,
      {
        objectiveKind: "choice",
        ...(sponsorFactionId ? { routeFactionObjectId: sponsorFactionId } : {}),
      },
    );
    const focusTargetId = action.targetObjectIds.find((objectId) => {
      const target = routeObjectById.get(objectId);
      return target && !["organization", "faction", "npc", "agent"].includes(target.type);
    }) ?? action.targetObjectIds[0];
    return {
      ...base,
      targetObjectIds: [...new Set([
        route.locationId,
        ...(focusTargetId ? [focusTargetId] : []),
        ...(sponsor ? [sponsor.id] : []),
      ])],
      selectsRouteId: routeId,
    };
  };
  const leadParticipant = route.worldObjects.find((object) => object.id === route.participantIds[0]);
  const leadLabel = leadParticipant?.label ?? "现场负责人";
  const objectives: JourneyGeneratedTaskObjective[] = [
    fallbackObjective({
      route, kind: "main", sequence: 1, stage: 1, prerequisiteObjectiveIds: [], suffix: "prepare", title: `确认${route.title}的已知情况`,
      objective: `先与${leadLabel}核对任务目标、现有记录和必须保留的现场痕迹。`,
      completionCriteria: `明确“${route.mission.primaryObjective}”所需的行动和证据。`,
      actions: [
        stageAction(primary, 0, `${route.routeKey}_prepare_primary`, `与${leadLabel}核对任务目标和现有记录`, `先确认“${route.mission.primaryObjective}”涉及的人、物和时间顺序。`, `身份与${leadLabel}核对了现有记录，并列出取得“${route.mission.successResult}”必须查清的事项。`, "low"),
        stageAction(alternate, 0, `${route.routeKey}_prepare_alternate`, `检查取得${route.mission.successResult}所需的现场条件`, `先保护与“${route.mission.successResult}”有关的痕迹，再选择调查方法。`, `身份确认了哪些现场痕迹必须保留，避免后续调查失去“${route.mission.successResult}”所需的依据。`, "low"),
      ],
    }),
    fallbackObjective({
      route, kind: "choice", sequence: 1, stage: 2, prerequisiteObjectiveIds: [prepareId], suffix: "route",
      title: `决定如何完成${route.title}`,
      objective: `在“${primary.label}”与“${alternate.label}”之间选择一种具体做法。`,
      completionCriteria: "明确选定一种做法，另一种做法不再同时执行。",
      sceneType: "commission",
      actions: [
        choiceAction(primary, primarySponsor, primaryRouteId, "direct", primary.chapterTitle, primary.risk),
        choiceAction(alternate, alternateSponsor, alternateRouteId, "cautious", alternate.chapterTitle, alternate.risk),
      ],
    }),
    fallbackObjective({
      route, kind: "side", sequence: 1, stage: 3, prerequisiteObjectiveIds: [choiceId], suffix: "assist", title: `补齐${route.mission.successResult}的旁证`,
      objective: `在主线之外，再为“${route.mission.successResult}”保留一条独立记录。`,
      completionCriteria: `新增记录能够单独说明“${route.mission.successResult}”的一部分来源。`,
      sceneType: "commission",
      actions: [
        stageAction(alternate, 3, `${route.routeKey}_side_assist_primary`, `为“${alternate.chapterTitle}”补查一处旁证`, `只补查与“${route.mission.successResult}”直接相关的记录。`, `身份为“${alternate.chapterTitle}”补查了一处旁证，使“${route.mission.successResult}”多了一条独立依据。`, "medium"),
        stageAction(primary, 3, `${route.routeKey}_side_assist_alternate`, `保护“${primary.chapterTitle}”涉及的现场痕迹`, `先保护已经发现的记录和实物，不让后续核对失去依据。`, `身份保护了“${primary.chapterTitle}”涉及的现场痕迹，使后续仍能核对“${route.mission.successResult}”。`, "low"),
      ],
    }),
    fallbackObjective({
      route, kind: "main", sequence: 2, stage: 4, prerequisiteObjectiveIds: [choiceId], suffix: "direct_execute", title: `${route.title}：直接执行`,
      objective: route.mission.primaryObjective,
      completionCriteria: route.mission.completionCriteria,
      actions: [
        stageAction(primary, 1, `${route.routeKey}_direct_execute_primary`, primary.label, primary.intent, primary.outcomeSummary),
        stageAction(alternate, 2, `${route.routeKey}_direct_execute_alternate`, alternate.label, alternate.intent, alternate.outcomeSummary),
      ],
    }),
    fallbackObjective({
      route, kind: "main", sequence: 4, stage: 4, prerequisiteObjectiveIds: [choiceId], suffix: "cautious_execute", title: `${route.title}：稳住局面`,
      objective: `先摸清关键风险，再以更稳妥的方式完成“${route.mission.primaryObjective}”。`,
      completionCriteria: route.mission.completionCriteria,
      actions: [
        stageAction(cautiousPrimary, 1, `${route.routeKey}_cautious_execute_primary`, cautiousPrimary.label, cautiousPrimary.intent, cautiousPrimary.outcomeSummary),
        stageAction(cautiousAlternate, 2, `${route.routeKey}_cautious_execute_alternate`, cautiousAlternate.label, cautiousAlternate.intent, cautiousAlternate.outcomeSummary),
      ],
    }),
    fallbackObjective({
      route, kind: "main", sequence: 6, stage: 5, prerequisiteObjectiveIds: [sideUnlockId], suffix: "unlocked_followup", title: `复核${route.mission.successResult}`,
      objective: `把“${primary.chapterTitle}”与“${alternate.chapterTitle}”留下的记录逐项对照，确认“${route.mission.successResult}”可以交给接手人员继续使用。`,
      completionCriteria: `至少复核一组原始记录，并确认其内容与“${route.mission.successResult}”一致。`,
      sceneType: "discovery",
      actions: [
        stageAction(primary, 4, `${route.routeKey}_unlocked_followup_primary`, `复核“${primary.chapterTitle}”的原始记录`, `把执行“${primary.label}”时留下的记录逐项对照，确认没有漏记。`, `身份复核了“${primary.chapterTitle}”的原始记录，确认记录内容与“${route.mission.successResult}”一致。`),
        stageAction(alternate, 4, `${route.routeKey}_unlocked_followup_alternate`, `复核“${alternate.chapterTitle}”的原始记录`, `把执行“${alternate.label}”时留下的记录逐项对照，确认没有漏记。`, `身份复核了“${alternate.chapterTitle}”的原始记录，确认记录内容与“${route.mission.successResult}”一致。`),
      ],
    }),
    fallbackObjective({
      route, kind: "main", sequence: 3, stage: 6, prerequisiteObjectiveIds: [primaryExecuteId], suffix: "direct_verify", title: `登记${primary.chapterTitle}的结果`,
      objective: `把“${primary.chapterTitle}”的结果交给${leadLabel}登记，说明已经查明的内容和仍待处理的部分。`,
      completionCriteria: `${leadLabel}完成登记，并确认记录结果为“${route.mission.successResult}”。`,
      actions: [
        stageAction(primary, 2, `${route.routeKey}_direct_verify_primary`, `请${leadLabel}登记“${primary.chapterTitle}”的结果`, `出示“${primary.chapterTitle}”的原始记录，并逐项说明“${route.mission.successResult}”是怎样得到的。`, `${leadLabel}登记了“${primary.chapterTitle}”的原始记录，并确认结果为“${route.mission.successResult}”。`),
        stageAction(primary, 3, `${route.routeKey}_direct_verify_alternate`, `列明“${primary.chapterTitle}”之后仍待处理的事项`, `把本次已经完成的内容与尚未完成的内容分开记录，避免接手人员误判。`, `身份列明了“${primary.chapterTitle}”之后仍待处理的事项，${leadLabel}知道下一步要从哪份记录继续。`, "low"),
      ],
    }),
    fallbackObjective({
      route, kind: "main", sequence: 5, stage: 6, prerequisiteObjectiveIds: [alternateExecuteId], suffix: "cautious_verify", title: `登记${alternate.chapterTitle}的结果`,
      objective: `把“${alternate.chapterTitle}”的结果交给${leadLabel}登记，说明已经查明的内容和仍待处理的部分。`,
      completionCriteria: `${leadLabel}完成登记，并确认记录结果为“${route.mission.successResult}”。`,
      actions: [
        stageAction(alternate, 2, `${route.routeKey}_cautious_verify_primary`, `请${leadLabel}登记“${alternate.chapterTitle}”的结果`, `出示“${alternate.chapterTitle}”的原始记录，并逐项说明“${route.mission.successResult}”是怎样得到的。`, `${leadLabel}登记了“${alternate.chapterTitle}”的原始记录，并确认结果为“${route.mission.successResult}”。`),
        stageAction(alternate, 3, `${route.routeKey}_cautious_verify_alternate`, `列明“${alternate.chapterTitle}”之后仍待处理的事项`, `把本次已经完成的内容与尚未完成的内容分开记录，避免接手人员误判。`, `身份列明了“${alternate.chapterTitle}”之后仍待处理的事项，${leadLabel}知道下一步要从哪份记录继续。`, "medium"),
      ],
    }),
    fallbackObjective({
      route, kind: "side", sequence: 2, stage: 7, prerequisiteObjectiveIds: [sideUnlockId], suffix: "evidence", title: `整理${route.mission.successResult}的原始记录`,
      objective: `分别整理“${primary.chapterTitle}”和“${alternate.chapterTitle}”用到的原始记录，方便后来的人复查。`,
      completionCriteria: `每份保留记录都能对应到一个具体行动和“${route.mission.successResult}”。`,
      sceneType: "discovery",
      actions: [
        stageAction(primary, 4, `${route.routeKey}_side_evidence_primary`, `整理“${primary.chapterTitle}”用到的原始记录`, `按时间顺序整理执行“${primary.label}”时留下的记录，不补写没有发生的内容。`, `身份按时间顺序整理了“${primary.chapterTitle}”用到的原始记录，后来的人可以逐项复查。`),
        stageAction(alternate, 4, `${route.routeKey}_side_evidence_alternate`, `整理“${alternate.chapterTitle}”用到的原始记录`, `按时间顺序整理执行“${alternate.label}”时留下的记录，不补写没有发生的内容。`, `身份按时间顺序整理了“${alternate.chapterTitle}”用到的原始记录，后来的人可以逐项复查。`),
      ],
    }),
  ];
  const routes: readonly JourneyTaskGraphRoute[] = [
    {
      routeId: primaryRouteId,
      kind: "choice",
      title: `${primary.chapterTitle}方案`,
      ...(primarySponsor && ["organization", "faction"].includes(primarySponsor.type)
        ? { factionObjectId: primarySponsor.id }
        : {}),
      objectiveIds: [primaryExecuteId, primaryVerifyId],
      unlockedByObjectiveIds: [],
    },
    {
      routeId: alternateRouteId,
      kind: "choice",
      title: `${alternate.chapterTitle}方案`,
      ...(alternateSponsor && ["organization", "faction"].includes(alternateSponsor.type)
        ? { factionObjectId: alternateSponsor.id }
        : {}),
      objectiveIds: [alternateExecuteId, alternateVerifyId],
      unlockedByObjectiveIds: [],
    },
    {
      routeId: unlockedRouteId,
      kind: "unlock",
      title: `复核${route.mission.successResult}`,
      objectiveIds: [unlockedMainId],
      unlockedByObjectiveIds: [sideUnlockId],
    },
  ];
  const proposal: JourneyTaskProposal = {
    title: route.title,
    premise: route.premise,
    playerBrief: fallbackPlayerBrief(route),
    primaryObjective: route.mission.primaryObjective,
    successResult: route.mission.successResult,
    completionResult: inferJourneyCompletionResult(route.mission.successResult),
    objectives,
    routes,
  };
  const calibratedProposal: JourneyTaskProposal = input.riskProfile
    ? {
        ...proposal,
        objectives: proposal.objectives.map((objective) => ({
          ...objective,
          actions: objective.actions.map((action, actionIndex) => ({
            ...action,
            risk: journeyFallbackRiskForScenario({
              profile: input.riskProfile as JourneyFallbackRiskProfile,
              objectiveKind: objective.kind,
              objectiveSequence: objective.sequence,
              actionIndex,
              baseRisk: action.risk,
            }),
          })),
        })),
      }
    : proposal;
  const installation = validateJourneyTaskProposal({
    ...input,
    proposal: calibratedProposal,
    source: "server_fallback",
  });
  // PR3: the fallback path populates every PR1 additive source-binding field
  // so the journeyRules.ts source-binding lock treats fallback and
  // offer-driven plans by the same rule. The distinction is journey.questOfferId
  // (set for offer-driven; UNDEF for fallback). The fallback's `questOfferId`
  // is intentionally omitted on the installation: this is a grounded seed,
  // NOT a market claim. No time salt is mixed into the hashes so restart
  // replay produces bit-identical installations.
  const fallbackTaskFamilyId = `catalog:${route.routeKey}`;
  const fallbackOfferHash = `sha256:${installation.hiddenTaskSeal.planHash.slice("sha256:".length)}:${input.scenarioMapId}` as `sha256:${string}`;
  const fallbackWorldSliceHash = input.worldSlice?.sliceHash
    ?? (`sha256:fallback:${input.scenarioMapId}` as `sha256:${string}`);
  const fallbackSourceContextHash = `sha256:${createHash("sha256")
    .update(`catalog-fallback:${route.routeKey}:${route.regionId}:${route.locationId}`)
    .digest("hex")}` as `sha256:${string}`;
  const fallbackGenerationBatchId = `fallback:${input.scenarioMapId}:${input.taskType}`;
  // marketSnapshotVersion = 0 is the sentinel meaning "no published snapshot;
  // fallback seed". Offer-driven journeys always carry a real snapshot version.
  return {
    ...installation,
    taskFamilyId: fallbackTaskFamilyId,
    offerHash: fallbackOfferHash,
    worldSliceHash: fallbackWorldSliceHash,
    marketSnapshotVersion: 0,
    sourceContextHash: fallbackSourceContextHash,
    generationBatchId: fallbackGenerationBatchId,
  };
}

function fallbackRouteFromMap(input: {
  readonly taskType: string;
  readonly scenarioMapId: string;
  readonly availableWorldObjects: readonly JourneyAvailableWorldObject[];
}): JourneyTaskRoute {
  const region = input.availableWorldObjects.find((object) => object.id === input.scenarioMapId);
  if (!region) throw new Error("journey_task_fallback_map_missing");
  // PR5c: filter OUT destroyed objects from the candidate pool. A destroyed
  // object is no longer eligible as a targetObjectIds entry — a fallback-
  // generated action can never again point the agent at an already-destroyed
  // object. Degraded objects remain eligible (informational; no score impact).
  const eligibleObjects = input.availableWorldObjects.filter((object) =>
    object.canonicalStatusDigest?.status !== "destroyed");
  const location = eligibleObjects.find((object) =>
    object.id !== region.id && ["location", "workplace", "commission", "objective"].includes(object.type)) ?? region;
  const rawPeople = eligibleObjects.filter((object) =>
    object.id !== region.id && object.id !== location.id && ["npc", "agent"].includes(object.type));
  const socialTask = /拜访|社交|会面|同伴|探索者|朋友|visit|social/iu.test(input.taskType);
  const jobTask = /找工作|岗位|求职|就业|稳定工作|job|work/iu.test(input.taskType);
  const people = socialTask
    ? [...rawPeople].sort((left, right) => Number(right.type === "agent") - Number(left.type === "agent"))
    : rawPeople;
  const otherObjects = eligibleObjects.filter((object) =>
    object.id !== region.id && object.id !== location.id && !["npc", "agent"].includes(object.type));
  const supporting = [...people.slice(0, 3), ...otherObjects].slice(0, 5);
  const targetObjectIds = [...new Set([location.id, ...supporting.map((object) => object.id)])];
  const taskLabel = playerSafeFallbackText(input.taskType);
  const actor = people[0]?.label ?? `${location.label}的现场负责人`;
  const routeKey = `map_${input.scenarioMapId.replace(/[^a-z0-9_-]/giu, "_").toLocaleLowerCase("en-US")}`;
  const focusLabels = supporting
    .filter((object) => !["npc", "agent"].includes(object.type))
    .slice(0, 2)
    .map((object) => object.label);
  const focusText = focusLabels.length ? focusLabels.join("和") : location.label;
  const baseAction = (
    suffix: string,
    label: string,
    intent: string,
    outcomeSummary: string,
    risk: JourneyTaskRisk,
    completesMission = true,
  ): JourneyTaskActionDefinition => ({
    optionKey: `${routeKey}_${suffix}`,
    label,
    intent,
    risk,
    allowedEffectKinds: ["journey_progress", "world_reference"],
    targetObjectIds,
    outcomeSummary,
    completesMission,
    chapterTitle: label,
    actionNarrative: intent,
  });
  const directAction = jobTask
    ? baseAction(
        "execute",
        `向${actor}询问${location.label}的岗位、工作时段和负责事项`,
        `逐项问清可申请岗位、每天的工作时段、负责事项和申请条件。`,
        `身份向${actor}问清了${location.label}现有岗位、工作时段、负责事项和申请条件，并写入求职记录。`,
        "medium",
      )
    : socialTask
      ? baseAction(
          "execute",
          `与${actor}当面确认见面时间和交流事项`,
          `先确认双方愿意见面，再把这次要谈的事情逐项说清。`,
          `身份在${location.label}见到${actor}，双方确认了见面时间和本次交流事项。`,
          "medium",
        )
      : baseAction(
          "execute",
          `与${actor}逐项核对“${taskLabel}”涉及的${focusText}`,
          `逐项检查${focusText}，当场记录已经确认和仍未确认的内容。`,
          `身份与${actor}检查了${focusText}，把“${taskLabel}”已经完成的步骤和仍未确认的内容写入交接记录。`,
          "medium",
        );
  const verifyAction = jobTask
    ? baseAction(
        "verify",
        `先查看${location.label}的岗位记录，再请${actor}核对`,
        `先抄下公开岗位、工作时段和负责事项，再请${actor}逐项纠正。`,
        `身份整理了${location.label}的公开岗位、工作时段和负责事项，${actor}随后完成了逐项核对。`,
        "low",
      )
    : socialTask
      ? baseAction(
          "verify",
          `先请${actor}确认是否愿意见面，再约定交流内容`,
          `先取得对方同意，再确定见面时间和双方愿意谈的事情。`,
          `身份取得了${actor}的见面确认，并约定了时间与双方愿意交流的事项。`,
          "low",
        )
      : baseAction(
          "verify",
          `先检查${focusText}，再请${actor}复核“${taskLabel}”`,
          `先独立记录${focusText}的当前情况，再请${actor}指出遗漏。`,
          `身份先检查了${focusText}，再由${actor}复核；“${taskLabel}”的已完成步骤和待处理事项都写入了交接记录。`,
          "low",
        );
  const successResult = jobTask
    ? `${location.label}岗位、工作时段、负责事项与申请条件记录`
    : socialTask
      ? `与${actor}见面的时间和交流事项记录`
      : `“${taskLabel}”的已完成步骤与待处理事项记录`;
  const primaryObjective = jobTask
    ? `在${location.label}问清可申请岗位、工作时段、负责事项和申请条件。`
    : socialTask
      ? `在${location.label}见到${actor}，确认见面时间和双方愿意交流的事项。`
      : `在${location.label}完成“${taskLabel}”的现场核对，分别记录已完成步骤和待处理事项。`;
  return {
    routeKey,
    regionId: region.id,
    sceneType: "commission",
    title: [...(jobTask
      ? `${location.label}岗位询问`
      : socialTask
        ? `${actor}拜访`
        : `${location.label}现场核对`)].slice(0, 24).join(""),
    premise: jobTask
      ? `${actor}掌握${location.label}现有岗位、工作时段和负责事项，申请前需要当面核对条件。`
      : socialTask
        ? `${actor}目前在${location.label}，这次拜访需要先确认见面时间和双方愿意交流的事项。`
        : `${actor}正在${location.label}处理“${taskLabel}”，需要有人核对${focusText}并留下交接记录。`,
    locationId: location.id,
    participantIds: supporting.filter((object) => ["npc", "agent"].includes(object.type)).map((object) => object.id),
    worldObjects: input.availableWorldObjects,
    actions: [
      directAction,
      verifyAction,
      baseAction(
        "withdraw",
        `向${actor}说明后暂时退出${location.label}`,
        `说明当前无法完成“${taskLabel}”，保留现有记录后停止继续。`,
        `身份向${actor}说明后退出${location.label}；“${taskLabel}”没有完成，现有记录已交给${actor}保管。`,
        "low",
        false,
      ),
    ],
    safeFallbackOptionKey: `${routeKey}_withdraw`,
    mission: {
      briefing: jobTask
        ? `${location.label}有岗位信息可询问，需要当面核对工作时段、负责事项和申请条件。`
        : socialTask
          ? `${actor}目前在${location.label}，可以在取得同意后完成这次拜访。`
          : `${location.label}需要有人完成“${taskLabel}”的现场核对与交接记录。`,
      primaryObjective,
      completionCriteria: `明确记录至少一项已完成步骤和一项仍待处理事项，并由${actor}复核。`,
      successResult,
    },
  };
}

function selectedActionByObjective(
  plan: JourneyGeneratedTaskPlan,
  episodes: readonly JourneyTaskEvidenceEpisode[],
): ReadonlyMap<string, {
  readonly optionKey: string;
  readonly completionKind: "complete" | "failed";
  readonly resolution?: JourneyActionResolution;
}> {
  const objectiveIds = new Set(plan.objectives.map((objective) => objective.objectiveId));
  return new Map(episodes.flatMap((episode) => {
    const objectiveId = episode.generatedTaskObjective?.objectiveId;
    const selectedAction = episode.serverFacts?.storyBeat?.selectedAction;
    const optionKey = selectedAction?.optionKey;
    const completionKind = selectedAction?.completionKind;
    const signedObjectiveId = selectedAction?.taskObjectiveId;
    return objectiveId
      && signedObjectiveId === objectiveId
      && optionKey
      && (completionKind === "complete" || completionKind === "failed")
      && objectiveIds.has(objectiveId)
      ? [[objectiveId, {
          optionKey,
          completionKind,
          ...(selectedAction.resolution?.authority === "server"
            && selectedAction.resolution.completionKind === completionKind
            ? { resolution: selectedAction.resolution }
            : {}),
        }] as const]
      : [];
  }));
}

function completedActionQualityBps(
  risk: JourneyTaskRisk,
  resolution: JourneyActionResolution | undefined,
): number {
  if (!resolution || resolution.completionKind !== "complete") return 0;
  if (resolution.outcome === "exceptional_success") return 10_000;
  if (resolution.outcome !== "success") return 0;
  const cap: Readonly<Record<JourneyTaskRisk, number>> = {
    low: 7_000,
    medium: 8_500,
    high: 9_500,
  };
  return Math.min(cap[risk], 5_500 + Math.max(0, Math.min(3_500, resolution.margin * 200)));
}

function journeyTaskPerformance(input: {
  readonly plan: JourneyGeneratedTaskPlan;
  readonly selected: ReturnType<typeof selectedActionByObjective>;
  readonly requiredMainObjectiveIds: readonly string[];
  readonly bonusMainObjectiveIds: readonly string[];
  readonly relevantSideObjectiveIds: readonly string[];
}): JourneyTaskPerformance {
  const mainSet = new Set(input.requiredMainObjectiveIds);
  const bonusMainSet = new Set(input.bonusMainObjectiveIds);
  const sideSet = new Set(input.relevantSideObjectiveIds);
  const relevant = input.plan.objectives.filter((objective) =>
    mainSet.has(objective.objectiveId)
      || bonusMainSet.has(objective.objectiveId)
      || sideSet.has(objective.objectiveId));
  const mainCompleted = input.requiredMainObjectiveIds.filter((objectiveId) =>
    input.selected.get(objectiveId)?.completionKind === "complete").length;
  const bonusMainCompleted = input.bonusMainObjectiveIds.filter((objectiveId) =>
    input.selected.get(objectiveId)?.completionKind === "complete").length;
  const sideCompleted = input.relevantSideObjectiveIds.filter((objectiveId) =>
    input.selected.get(objectiveId)?.completionKind === "complete").length;
  const completedByRisk: Record<JourneyTaskRisk, number> = { low: 0, medium: 0, high: 0 };
  const qualities: number[] = [];
  let exceptionalSuccesses = 0;
  let failedActions = 0;
  let paidResourceCosts = 0;
  let missingResolutionEvidence = 0;
  for (const objective of relevant) {
    const evidence = input.selected.get(objective.objectiveId);
    if (!evidence) continue;
    if (evidence.completionKind === "failed") failedActions += 1;
    if (evidence.completionKind !== "complete") continue;
    const action = objective.actions.find((candidate) => candidate.optionKey === evidence.optionKey);
    if (!action) continue;
    completedByRisk[action.risk] += 1;
    if (!evidence.resolution) missingResolutionEvidence += 1;
    if (evidence.resolution?.outcome === "exceptional_success") exceptionalSuccesses += 1;
    if (evidence.resolution?.resourceCost?.paid) paidResourceCosts += 1;
    qualities.push(completedActionQualityBps(action.risk, evidence.resolution));
  }
  const ratio = (count: number, total: number) => total > 0 ? Math.round(count / total * 10_000) : 0;
  const mainCompletionBps = ratio(mainCompleted, input.requiredMainObjectiveIds.length);
  const bonusMainCompletionBps = ratio(bonusMainCompleted, input.bonusMainObjectiveIds.length);
  const sideCompletionBps = ratio(sideCompleted, input.relevantSideObjectiveIds.length);
  const executionQualityBps = qualities.length
    ? Math.round(qualities.reduce((sum, quality) => sum + quality, 0) / qualities.length)
    : 0;
  const penaltyBps = failedActions * 750;
  const scoreBps = Math.max(0, Math.min(10_000, Math.round(
    mainCompletionBps * 0.6 + sideCompletionBps * 0.2 + executionQualityBps * 0.2 - penaltyBps,
  )));
  const perfectEligible = mainCompletionBps === 10_000
    && (input.bonusMainObjectiveIds.length === 0 || bonusMainCompletionBps === 10_000)
    && sideCompletionBps === 10_000
    && failedActions === 0
    && missingResolutionEvidence === 0
    && exceptionalSuccesses > 0
    && executionQualityBps >= 7_500
    && scoreBps >= 9_400;
  const reasons = [
    `主线完成 ${mainCompleted}/${input.requiredMainObjectiveIds.length}`,
    ...(input.bonusMainObjectiveIds.length
      ? [`解锁主线完成 ${bonusMainCompleted}/${input.bonusMainObjectiveIds.length}`]
      : []),
    `支线完成 ${sideCompleted}/${input.relevantSideObjectiveIds.length}`,
    `执行质量 ${Math.round(executionQualityBps / 100)}%`,
    `卓越成功 ${exceptionalSuccesses} 次`,
    ...(failedActions ? [`失败行动 ${failedActions} 次`] : []),
    ...(missingResolutionEvidence ? [`缺少服务端行动质量证据 ${missingResolutionEvidence} 项`] : []),
    perfectEligible ? "满足优秀评价条件" : "未满足优秀评价条件",
  ];
  return {
    version: JOURNEY_TASK_ADJUDICATION_VERSION,
    scoreBps,
    mainCompletionBps,
    bonusMainCompletionBps,
    sideCompletionBps,
    executionQualityBps,
    completedByRisk,
    exceptionalSuccesses,
    failedActions,
    paidResourceCosts,
    missingResolutionEvidence,
    perfectEligible,
    reasons,
  };
}

export interface JourneyTaskGraphState {
  readonly recordedObjectiveIds: readonly string[];
  readonly completedObjectiveIds: readonly string[];
  readonly selectedRouteIds: readonly string[];
  readonly activeRouteIds: readonly string[];
  readonly lockedRouteIds: readonly string[];
  readonly availableObjectiveIds: readonly string[];
  readonly requiredMainObjectiveIds: readonly string[];
  readonly bonusMainObjectiveIds: readonly string[];
  readonly relevantSideObjectiveIds: readonly string[];
}

/** Derives all route state from signed objective evidence; no mutable client route flag is trusted. */
export function journeyTaskGraphState(
  plan: JourneyGeneratedTaskPlan,
  episodes: readonly JourneyTaskEvidenceEpisode[],
): JourneyTaskGraphState {
  const selected = selectedActionByObjective(plan, episodes);
  const validSelection = (objective: JourneyGeneratedTaskObjective) => {
    const evidence = selected.get(objective.objectiveId);
    return evidence && objective.actions.some((action) => action.optionKey === evidence.optionKey)
      ? evidence
      : undefined;
  };
  const recordedObjectiveIds = plan.objectives
    .filter((objective) => validSelection(objective))
    .map((objective) => objective.objectiveId);
  const recorded = new Set(recordedObjectiveIds);
  const completedObjectiveIds = plan.objectives
    .filter((objective) => validSelection(objective)?.completionKind === "complete")
    .map((objective) => objective.objectiveId);
  const completed = new Set(completedObjectiveIds);
  const routes = plan.routes;
  const routeById = new Map(routes.map((route) => [route.routeId, route]));
  const routeIdByObjectiveId = new Map(routes.flatMap((route) =>
    route.objectiveIds.map((objectiveId) => [objectiveId, route.routeId] as const)));
  const selectedRouteIds = [...new Set(plan.objectives.flatMap((objective) => {
    const evidence = validSelection(objective);
    if (objective.kind !== "choice" || evidence?.completionKind !== "complete") return [];
    const routeId = objective.actions.find((action) => action.optionKey === evidence.optionKey)?.selectsRouteId;
    return routeId && routeById.get(routeId)?.kind === "choice" ? [routeId] : [];
  }))];
  const activeRouteIds = [...new Set([
    ...selectedRouteIds,
    ...routes.filter((route) => route.kind === "unlock"
      && route.unlockedByObjectiveIds.every((objectiveId) => completed.has(objectiveId)))
      .map((route) => route.routeId),
  ])];
  const activeRoutes = new Set(activeRouteIds);
  const lockedRouteIds = routes.filter((route) => !activeRoutes.has(route.routeId)).map((route) => route.routeId);
  const objectiveIsRelevant = (objective: JourneyGeneratedTaskObjective) => {
    const routeId = routeIdByObjectiveId.get(objective.objectiveId);
    if (routeId && !activeRoutes.has(routeId)) return false;
    return !objective.prerequisiteObjectiveIds.some((prerequisiteId) => {
      const prerequisiteRouteId = routeIdByObjectiveId.get(prerequisiteId);
      return prerequisiteRouteId && !activeRoutes.has(prerequisiteRouteId);
    });
  };
  const requiredMainObjectiveIds = plan.objectives.filter((objective) =>
    (objective.kind === "main" || objective.kind === "choice")
      && objectiveIsRelevant(objective)
      && routeById.get(routeIdByObjectiveId.get(objective.objectiveId) ?? "")?.kind !== "unlock")
    .map((objective) => objective.objectiveId);
  const bonusMainObjectiveIds = plan.objectives.filter((objective) =>
    objective.kind === "main"
      && objectiveIsRelevant(objective)
      && routeById.get(routeIdByObjectiveId.get(objective.objectiveId) ?? "")?.kind === "unlock")
    .map((objective) => objective.objectiveId);
  const relevantSideObjectiveIds = plan.objectives.filter((objective) =>
    objective.kind === "side" && objectiveIsRelevant(objective))
    .map((objective) => objective.objectiveId);
  const recallOnlyMain = episodes.some((episode) =>
    episode.phase === "main"
      && episode.settlement?.taskObjective === undefined
      && episode.serverFacts?.storyBeat?.selectedAction.taskObjectiveId === undefined);
  const availableObjectiveIds = recallOnlyMain
    ? []
    : plan.objectives.filter((objective) =>
        !recorded.has(objective.objectiveId)
        && objectiveIsRelevant(objective)
        && objective.prerequisiteObjectiveIds.every((objectiveId) => completed.has(objectiveId)))
      .map((objective) => objective.objectiveId);
  return {
    recordedObjectiveIds,
    completedObjectiveIds,
    selectedRouteIds,
    activeRouteIds,
    lockedRouteIds,
    availableObjectiveIds,
    requiredMainObjectiveIds,
    bonusMainObjectiveIds,
    relevantSideObjectiveIds,
  };
}

export function nextJourneyTaskObjective(
  plan: JourneyGeneratedTaskPlan,
  episodes: readonly JourneyTaskEvidenceEpisode[],
): JourneyGeneratedTaskObjective | undefined {
  const nextId = journeyTaskGraphState(plan, episodes).availableObjectiveIds[0];
  return nextId ? plan.objectives.find((objective) => objective.objectiveId === nextId) : undefined;
}

export function adjudicateJourneyTask(input: {
  readonly plan: JourneyGeneratedTaskPlan;
  readonly episodes: readonly JourneyTaskEvidenceEpisode[];
  readonly hiddenTaskSeal: JourneyHiddenTaskSeal;
  readonly revealHidden?: boolean;
  /** Canonical hidden-prerequisite link snapshot for this installed plan. */
  readonly hiddenPrerequisiteLinks: readonly HiddenPrerequisiteLink[];
}): JourneyTaskAdjudication {
  const selected = selectedActionByObjective(input.plan, input.episodes);
  const graphState = journeyTaskGraphState(input.plan, input.episodes);
  const completedObjectiveIds = graphState.completedObjectiveIds;
  const completed = new Set(completedObjectiveIds);
  const requiredMain = new Set(graphState.requiredMainObjectiveIds);
  const relevantSides = new Set(graphState.relevantSideObjectiveIds);
  const main = input.plan.objectives.filter((objective) => requiredMain.has(objective.objectiveId));
  const bonusMain = input.plan.objectives.filter((objective) =>
    graphState.bonusMainObjectiveIds.includes(objective.objectiveId));
  const sides = input.plan.objectives.filter((objective) => relevantSides.has(objective.objectiveId));
  const mainCompleted = main.filter((objective) => completed.has(objective.objectiveId)).length;
  const bonusMainCompleted = bonusMain.filter((objective) => completed.has(objective.objectiveId)).length;
  const sideCompleted = sides.filter((objective) => completed.has(objective.objectiveId)).length;
  const hidden = deriveJourneyHiddenTask(input.plan, input.hiddenTaskSeal);
  // The link snapshot is the canonical projection's view of which hidden
  // prerequisites are destroyed.
  const links = input.hiddenPrerequisiteLinks;
  const destroyedObjectiveIds = new Set<string>();
  for (const link of links) {
    if (link.status === "destroyed") {
      destroyedObjectiveIds.add(link.objectiveId);
    }
  }
  const hiddenCompleted = hidden.requiredActions.every((required) => {
    const action = selected.get(required.objectiveId);
    const prereqDestroyed = destroyedObjectiveIds.has(required.objectiveId);
    return action?.completionKind === "complete"
      && action.optionKey === required.optionKey
      && !prereqDestroyed;
  });
  // Audit set: which objectiveIds had a destroyed prereq blocking the hidden
  // tier. Computed across every requiredAction so the result page can render
  // WHY the hidden tier was not awarded without leaking prereq identity.
  const destroyedPrerequisiteObjectIds = hidden.requiredActions
    .filter((required) => destroyedObjectiveIds.has(required.objectiveId))
    .map((required) => required.objectiveId);
  const prerequisiteReachable = destroyedPrerequisiteObjectIds.length === 0;
  const performance = journeyTaskPerformance({
    plan: input.plan,
    selected,
    requiredMainObjectiveIds: graphState.requiredMainObjectiveIds,
    bonusMainObjectiveIds: graphState.bonusMainObjectiveIds,
    relevantSideObjectiveIds: graphState.relevantSideObjectiveIds,
  });
  const revealHidden = input.revealHidden === true;
  return {
    authority: "server",
    mainCompleted,
    mainTotal: main.length,
    bonusMainCompleted,
    bonusMainTotal: bonusMain.length,
    sideCompleted,
    sideTotal: sides.length,
    completedObjectiveIds,
    performance,
    hiddenTask: revealHidden
      ? {
        commitment: input.plan.hiddenTaskCommitment,
        revealed: true,
        completed: hiddenCompleted,
        prerequisiteReachable,
        destroyedPrerequisiteObjectIds,
        description: hidden.description,
        requiredActions: hidden.requiredActions,
      }
      : {
        commitment: input.plan.hiddenTaskCommitment,
        revealed: false,
      },
  };
}
