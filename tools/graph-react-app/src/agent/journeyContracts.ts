/**
 * Journey match v1 client contract.
 *
 * Keep this file transport-only.  The server is authoritative for identity,
 * task content, locations, progress, timing and endings; these types describe
 * only the fields the console may read or send.
 */

export const JOURNEY_CONTRACT_SCHEMA_VERSION = 1 as const;
export const JOURNEY_REAL_SECONDS_PER_GAME_DAY = 30 as const;

export type JourneyEndReason =
  | "main_completed"
  | "identity_killed"
  | "main_blocked"
  | "timed_out";

export type JourneyMatchStatus = "in_progress" | "ended" | "no_active";
export type JourneyActionState = "in_progress" | "ended";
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
  readonly entries: readonly { readonly label: string; readonly amount?: number }[];
}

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

export interface JourneyTaskListResponse {
  readonly schemaVersion: typeof JOURNEY_CONTRACT_SCHEMA_VERSION;
  readonly marketSnapshotVersion: number;
  readonly tasks: readonly JourneyTaskChoice[];
}

export interface JourneyRequirementSummary {
  readonly requirementId: string;
  readonly title: string;
  readonly objective: string;
  readonly successCondition: string;
  readonly status: "completed" | "unfinished";
}

export interface JourneyBranchChildTask {
  readonly childTaskId: string;
  readonly title: string;
  readonly successCondition: string;
  readonly status: "completed" | "unfinished";
  readonly routeState: "pending" | "selected" | "unselected";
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
  readonly status: "completed" | "unfinished";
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
  readonly status: "completed" | "unfinished";
  readonly rewardSummary?: string;
}

export interface JourneyRecentConsequence {
  readonly consequenceId: string;
  readonly summary: string;
  readonly observedAtRealTime: string;
}

export interface JourneyActionResourceState {
  readonly focus: number;
  readonly stamina: number;
}

export interface JourneyActionCost {
  readonly costId: string;
  readonly kind: "resource" | "game_time";
  readonly resourceId?: "focus" | "stamina";
  readonly label: string;
  readonly amount: number;
  readonly unit: "units" | "game_minutes";
  readonly before: number;
  readonly after: number;
  readonly paid: boolean;
  readonly reason: string;
}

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

export interface JourneyNoActiveMatchState {
  readonly schemaVersion: 1;
  readonly status: "no_active";
  readonly noActiveMatch: true;
  readonly recentEndedMatch?: {
    readonly matchId: string;
    readonly endReason: JourneyEndReason;
    readonly resultUrl: string;
  };
}

export type JourneyMatchState = JourneyInProgressMatchState | JourneyEndedMatchState | JourneyNoActiveMatchState;

export interface JourneyTaskSelectionInput {
  readonly taskOfferId: string;
  readonly marketSnapshotVersion: number;
  readonly idempotencyKey: string;
}

export interface JourneyActInput {
  readonly intentText: string;
  readonly journeyContext: JourneyCommandContext;
}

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
  readonly status: "completed" | "unfinished";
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

export interface JourneyPublicResultRoute {
  readonly schemaVersion: typeof JOURNEY_CONTRACT_SCHEMA_VERSION;
  readonly publicResultId: string;
  readonly resultUrl: string;
  readonly access: "anonymous";
  readonly readOnly: true;
}

export interface JourneySettlementLine {
  readonly category: "currency" | "resource" | "time" | "item" | "progression" | "identity" | "npc" | "faction" | "region" | "reward";
  readonly label: string;
  readonly before: string | number | null;
  readonly delta: string | number | null;
  readonly after: string | number | null;
  readonly reason: string;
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
  readonly endingDetails: Record<string, string>;
  readonly mainProgress: JourneyMainProgress;
  readonly identityOutcome: { readonly state: "alive" | "killed"; readonly explanation: string };
  readonly settlement: { readonly lines: readonly JourneySettlementLine[]; readonly noChangeSummary?: string };
  readonly worldChanges: { readonly changed: boolean; readonly entries: readonly { readonly affectedEntity: string; readonly summary: string; readonly before: string; readonly change: string; readonly after: string }[]; readonly noChangeSummary?: string };
  readonly evaluation: { readonly summary: string; readonly grade?: "low" | "medium" | "high" };
  readonly extraObjectives: readonly JourneyExtraObjective[];
  readonly story: readonly { readonly title: string; readonly text: string }[];
  readonly actionReview: readonly {
    readonly attemptedAction: string;
    readonly confirmedOutcome: string;
    readonly mainProgressEffect: string;
    readonly resolvedAction: JourneyResolvedAction;
  }[];
}
