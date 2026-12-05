/**
 * journeySettlementDecision.ts — PR4 pure settlement decision derivation.
 *
 * Single responsibility: turn a {@link ConsequenceScore} (produced by
 * `journeyConsequenceScoring.ts`) into a frozen {@link SettlementDecision}.
 * Tier, reward, and world-commit are all derived here exactly once; downstream
 * layers (chronicle, reward grantor, world commit, identity projection) only
 * READ the artifacts produced here.
 *
 * Hard constraints enforced here:
 * - **Pure function.** No IO, no eventFactory, no gameCore imports.
 * - **Single derivation.** Tier / reward / worldCommit / replayDigest are
 *   all derived inside {@link deriveSettlementDecision}. No other module may
 *   re-derive any of these.
 * - **Physical verdict floor.** Required-main evidence must agree with
 *   `mainLineSucceeded`; an incomplete main line forces `未及格` regardless
 *   of additive score.
 * - **Zero-affinity / zero-strategy.** The reward modifier is derived from
 *   the score's `totalBps` only; the audit-only `strategyConsistencySnapshot`
 *   on the ctx is structurally ignored.
 * - **Replay determinism.** {@link replaySettlement} re-derives from
 *   `(persisted, ctx)` and asserts byte-equal tier / reward / worldCommit.
 *   Divergence throws `settlement_replay_divergence` with the diffing field.
 */

import {
  CANON_THRESHOLD_BPS,
  SETTLEMENT_POLICY_VERSION,
  type BaseRewardBundle,
  type ConsequenceScore,
  type JourneyGradeCriterion,
  type JourneyGradeDecision,
  type JourneyGradeInput,
  type RewardGrant,
  type RewardModifier,
  type SettlementContext,
  type SettlementDecision,
  type SettlementTier,
  type WorldCommitDecision,
} from "./journeySettlementRules.ts";
import {
  buildConsequenceScore,
  computeSettlementContextReplayDigest,
} from "./journeyConsequenceScoring.ts";

// ---------------------------------------------------------------------------
// Versioned placeholder constants (Step 16 tunes; bumping ships as a
// SETTLEMENT_POLICY_VERSION bump → replaySettlement divergence detection).
// ---------------------------------------------------------------------------

/**
 * Tier-threshold placeholder table, versioned via
 * {@link SETTLEMENT_POLICY_VERSION}. Maps totalBps to a tier:
 * - `< 4000` (or `!mainLineSucceeded`) → `未及格`
 * - `4000 ..< 5500` → `及格`
 * - `5500 ..< 7000` → `良好`
 * - `7000 ..< 9400` → `优秀`
 * - `>= 9400` AND all Journey grade eligibility rules pass → `惊世`
 *
 * `完美` is intentionally absent from the canonical tier vocabulary.
 */
export const TIER_THRESHOLDS_V1 = Object.freeze({
  未及格_MAX: 4_000,
  及格_MAX: 5_500,
  良好_MAX: 7_000,
  优秀_MAX: 9_400,
  惊世_MIN: 9_400,
} as const);

/** Minimum canonical delta that qualifies a low-risk route for major impact. */
export const JOURNEY_MAJOR_WORLD_IMPACT_MIN_ABS_DELTA = 3 as const;

function gradeEvidenceRefs(values: readonly { readonly evidenceRefs: readonly string[] }[]) {
  return [...new Set(values.flatMap((value) => value.evidenceRefs))];
}

function gradeCriterion(
  key: string,
  label: string,
  achieved: string,
  requirement: string,
  evidenceRefs: readonly string[],
): JourneyGradeCriterion {
  return Object.freeze({ key, label, achieved, requirement, evidenceRefs: Object.freeze([...evidenceRefs]) });
}

function baseJourneyGradeTier(scoreBps: number, mainComplete: boolean): SettlementTier {
  if (!mainComplete || scoreBps < TIER_THRESHOLDS_V1.未及格_MAX) return "未及格";
  if (scoreBps < TIER_THRESHOLDS_V1.及格_MAX) return "及格";
  if (scoreBps < TIER_THRESHOLDS_V1.良好_MAX) return "良好";
  return "优秀";
}

function gradePercent(bps: number): string {
  return `${(bps / 100).toFixed(2)}%`;
}

/**
 * Produces the one Journey grade consumed by settlement, world commit, and
 * the public V3 result. No caller may infer a tier from score or risk again.
 */
export function deriveJourneyGrade(input: JourneyGradeInput): JourneyGradeDecision {
  if (!Number.isSafeInteger(input.scoreBps) || input.scoreBps < 0 || input.scoreBps > 10_000) {
    throw new Error(`journey_grade_score_invalid:${String(input.scoreBps)}`);
  }
  if (!Number.isSafeInteger(input.executionQualityBps)
    || input.executionQualityBps < 0
    || input.executionQualityBps > 10_000) {
    throw new Error(
      `journey_grade_execution_quality_invalid:${String(input.executionQualityBps)}`,
    );
  }
  const objectiveIds = input.objectives.map((objective) => objective.objectiveId);
  if (objectiveIds.some((objectiveId) => !objectiveId.trim())
    || new Set(objectiveIds).size !== objectiveIds.length) {
    throw new Error("journey_grade_objective_evidence_invalid");
  }
  const actionIds = input.actions.map((action) => action.actionId);
  if (actionIds.some((actionId) => !actionId.trim()) || new Set(actionIds).size !== actionIds.length) {
    throw new Error("journey_grade_action_evidence_invalid");
  }

  const applicableObjectives = input.objectives.filter((objective) => objective.applicable);
  const requiredMainObjectives = applicableObjectives.filter((objective) => objective.kind === "main");
  const unlockedMainObjectives = applicableObjectives.filter((objective) =>
    objective.kind === "unlocked_main");
  const mainObjectives = [...requiredMainObjectives, ...unlockedMainObjectives];
  const sideObjectives = applicableObjectives.filter((objective) => objective.kind === "side");
  const requiredMainComplete = requiredMainObjectives.length > 0
    && requiredMainObjectives.every((objective) => objective.completed);
  const mainComplete = requiredMainComplete
    && unlockedMainObjectives.every((objective) => objective.completed);
  const incompleteUnlockedMainCount = unlockedMainObjectives.filter((objective) =>
    !objective.completed).length;
  const sidesComplete = sideObjectives.every((objective) => objective.completed);
  const failedActions = input.actions.filter((action) => !action.succeeded);
  const exceptionalActions = input.actions.filter((action) => action.exceptionalSuccess && action.succeeded);
  const successfulRiskyActions = input.actions.filter((action) =>
    action.succeeded && (action.risk === "medium" || action.risk === "high"));
  const objectiveEvidenceMissing = applicableObjectives.filter((objective) => objective.evidenceRefs.length === 0);
  const actionEvidenceMissing = input.actions.filter((action) => action.evidenceRefs.length === 0);
  const majorImpact = input.majorWorldImpact?.achieved === true;
  const majorImpactEvidenceMissing = majorImpact && !input.majorWorldImpact?.evidenceRefs.length;
  const missingEvidenceCount = objectiveEvidenceMissing.length
    + actionEvidenceMissing.length
    + (majorImpactEvidenceMissing ? 1 : 0);
  const scoreEligible = input.scoreBps >= TIER_THRESHOLDS_V1.惊世_MIN;
  const decisiveImpactEligible = successfulRiskyActions.length > 0 || majorImpact;
  const astonishingEligible = mainComplete
    && sidesComplete
    && failedActions.length === 0
    && missingEvidenceCount === 0
    && exceptionalActions.length > 0
    && scoreEligible
    && decisiveImpactEligible;
  const baseTier = baseJourneyGradeTier(input.scoreBps, requiredMainComplete);
  const tier: SettlementTier = astonishingEligible ? "惊世" : baseTier;

  const decisiveEvidence = successfulRiskyActions.length > 0
    ? gradeEvidenceRefs(successfulRiskyActions)
    : input.majorWorldImpact?.evidenceRefs || [];
  const criteria = Object.freeze([
    gradeCriterion(
      "main_objectives",
      "任务目标",
      !requiredMainComplete
        ? "主线目标尚未完成。"
        : incompleteUnlockedMainCount > 0
          ? `主线已完成，但有 ${incompleteUnlockedMainCount} 个追加目标未完成。`
          : "主线目标和已经开启的追加目标都已完成。",
      "完成本局主线和已经开启的追加目标。",
      gradeEvidenceRefs(mainObjectives),
    ),
    gradeCriterion(
      "applicable_side_objectives",
      "额外目标",
      sidesComplete ? "本局出现的额外目标都已完成。" : "仍有额外目标未完成。",
      "完成本局实际出现的额外目标。",
      gradeEvidenceRefs(sideObjectives),
    ),
    gradeCriterion(
      "execution_quality",
      "行动表现",
      `关键行动的平均完成质量为 ${gradePercent(input.executionQualityBps)}。`,
      "行动越稳妥、结果越完整，这一项越高。",
      gradeEvidenceRefs(input.actions),
    ),
    gradeCriterion(
      "failed_actions",
      "行动失误",
      failedActions.length === 0 ? "本局没有失败行动。" : `本局有 ${failedActions.length} 次失败行动。`,
      "没有失败行动。",
      gradeEvidenceRefs(input.actions),
    ),
    gradeCriterion(
      "evidence_completeness",
      "结果记录",
      missingEvidenceCount === 0 ? "每个目标和行动都有对应结果记录。" : `缺少 ${missingEvidenceCount} 项结果记录。`,
      "每个目标、行动和重大变化都能在本局记录中找到对应结果。",
      [...new Set([
        ...gradeEvidenceRefs([...applicableObjectives, ...input.actions]),
        ...(input.majorWorldImpact?.evidenceRefs || []),
      ])],
    ),
    gradeCriterion(
      "exceptional_success",
      "突出表现",
      exceptionalActions.length > 0 ? `本局有 ${exceptionalActions.length} 次行动取得突出结果。` : "本局没有取得突出结果的行动。",
      "至少一次行动取得明显超出目标的结果。",
      gradeEvidenceRefs(exceptionalActions),
    ),
    gradeCriterion(
      "score_threshold",
      "综合得分",
      scoreEligible
        ? `综合得分 ${gradePercent(input.scoreBps)}，达到最高评级分数线。`
        : `综合得分 ${gradePercent(input.scoreBps)}，未达到最高评级所需的 94.00%。`,
      "综合得分至少达到 94.00%。",
      gradeEvidenceRefs([...applicableObjectives, ...input.actions]),
    ),
    gradeCriterion(
      "decisive_impact",
      "行动难度与影响",
      successfulRiskyActions.length > 0
        ? "本局完成了需要承担明显风险的行动。"
        : majorImpact
          ? "本局造成了足以影响后续任务的重大变化。"
          : "本局全程采用低风险做法，也没有造成足够大的后续影响。",
      "完成需要承担明显风险的行动，或造成足以影响后续任务的重大变化。",
      decisiveEvidence,
    ),
    gradeCriterion(
      "astonishing_eligibility",
      "最高评级条件",
      astonishingEligible
        ? "所有最高评级条件都已满足。"
        : !decisiveImpactEligible
          ? "本局全程采用低风险做法且没有足够大的后续影响，因此未满足最高评级条件。"
          : "仍有最高评级条件未满足。",
      "任务完成、结果记录、突出表现、综合得分和实际影响全部达标。",
      [...new Set([
        ...gradeEvidenceRefs([...applicableObjectives, ...input.actions]),
        ...decisiveEvidence,
      ])],
    ),
  ]);

  for (const [field, persisted] of Object.entries(input.persistedTiers || {})) {
    if (persisted !== undefined && persisted !== tier) {
      throw new Error(`journey_grade_persisted_conflict:${field}:${persisted}:${tier}`);
    }
  }

  const completionSummary = !requiredMainComplete
    ? "主线尚未完成"
    : incompleteUnlockedMainCount > 0
      ? `主线已完成，但有 ${incompleteUnlockedMainCount} 个追加目标未完成`
      : sidesComplete
        ? "主线和额外目标都已完成"
        : "主线已完成，但仍有额外目标未完成";
  const failureSummary = failedActions.length === 0
    ? "没有失败行动"
    : `有 ${failedActions.length} 次失败行动`;
  const summary = tier === "惊世"
    ? `${completionSummary}，${failureSummary}；综合得分 ${gradePercent(input.scoreBps)}，并满足最高评级条件，最终评级为惊世。`
    : tier === "优秀" && input.scoreBps >= TIER_THRESHOLDS_V1.惊世_MIN
      ? `${completionSummary}，${failureSummary}；综合得分 ${gradePercent(input.scoreBps)}，但最高评级条件未全部满足，最终评级为优秀。`
      : `${completionSummary}，${failureSummary}；综合得分 ${gradePercent(input.scoreBps)}，最终评级为${tier}。`;
  return Object.freeze({ tier, scoreBps: input.scoreBps, summary, criteria });
}

/**
 * Threshold above which the reward modifier bumps item rarity one step within
 * the tier's allowed cap. Placeholder tuned in Step 16.
 */
export const ITEM_RARITY_BOOST_THRESHOLD_BPS = 12_000 as const;

/** Lower clamp on the reward multiplier (0.5x). */
export const REWARD_MULTIPLIER_FLOOR_BPS = 5_000 as const;

/** Upper clamp on the reward multiplier (1.5x). */
export const REWARD_MULTIPLIER_CAP_BPS = 15_000 as const;

/**
 * Reference score for the multiplier's neutral point (1.0x). At
 * `totalBps === 4000` the linear map yields `multiplierBps === 5000` (the
 * floor); at `totalBps === 10000` it yields `multiplierBps === 15000` (the
 * cap). The slope is `10000 / 6000`.
 */
export const REWARD_MULTIPLIER_NEUTRAL_TOTAL_BPS = 4_000 as const;

/**
 * Per-tier base item rarity (numeric form, matches {@link BaseRewardBundle.items.baseRarityTier}):
 * - `及格` → 0 (no item)
 * - `良好` → 1 (common)
 * - `优秀` → 2 (rare)
 * - `惊世` → 3 (legendary)
 *
 * `未及格` is excluded because no reward is granted at that tier.
 */
export const ITEM_RARITY_BY_TIER: Readonly<Record<Exclude<SettlementTier, "未及格">, 0 | 1 | 2 | 3>> = Object.freeze({
  及格: 0,
  良好: 1,
  优秀: 2,
  惊世: 3,
});

/** Maximum allowed rarity per tier (the bump rule cannot exceed this). */
export const ITEM_RARITY_CAP_BY_TIER: Readonly<Record<Exclude<SettlementTier, "未及格">, 0 | 1 | 2 | 3>> = Object.freeze({
  及格: 0,
  良好: 1,
  优秀: 2,
  惊世: 3,
});

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function clamp(value: number, floor: number, ceil: number): number {
  if (!Number.isFinite(value)) return floor;
  if (value < floor) return floor;
  if (value > ceil) return ceil;
  return value;
}

/**
 * Compute the reward modifier (multiplier + reason) from `totalBps`. The
 * multiplier is a linear map of `totalBps` into `[5000, 15000]` bps
 * (i.e. `[0.5x, 1.5x]`); the linear map is anchored at
 * `totalBps === 4000` → `5000` and saturates at `totalBps === 10000` →
 * `15000`.
 *
 * The modifier reads ONLY `totalBps`. Affinity / strategy / expectedApproach
 * are forbidden by the banlist on {@link SettlementContext} (enforced in
 * `journeyConsequenceScoring.ts`).
 *
 * Returned `modifierBps` is the absolute delta over 1.0x (i.e.
 * `multiplierBps - 10_000`); the field exists for chronicle readability.
 */
function deriveRewardModifier(totalBps: number): RewardModifier {
  const slope = 10_000 / 6_000; // 10000 / (10000 - 4000)
  const raw = REWARD_MULTIPLIER_FLOOR_BPS
    + (totalBps - REWARD_MULTIPLIER_NEUTRAL_TOTAL_BPS) * slope;
  const multiplierBps = clamp(Math.round(raw), REWARD_MULTIPLIER_FLOOR_BPS, REWARD_MULTIPLIER_CAP_BPS);
  return {
    modifierBps: multiplierBps - 10_000,
    multiplierBps,
    reason: "journey_grade",
  };
}

/**
 * Bump item rarity one step within the tier's allowed cap, iff the modifier
 * multiplier exceeds {@link ITEM_RARITY_BOOST_THRESHOLD_BPS}. The bump never
 * crosses the tier's cap (e.g. `优秀` cannot reach `legendary`).
 */
function bumpItemRarity(
  baseRarity: 0 | 1 | 2 | 3,
  tier: Exclude<SettlementTier, "未及格">,
  multiplierBps: number,
): 0 | 1 | 2 | 3 {
  const cap = ITEM_RARITY_CAP_BY_TIER[tier];
  const clamped = Math.min(baseRarity, cap);
  if (multiplierBps < ITEM_RARITY_BOOST_THRESHOLD_BPS) {
    return rarityFromInt(clamped);
  }
  if (baseRarity >= cap) return cap;
  return rarityFromInt(Math.min(baseRarity + 1, cap));
}

function rarityFromInt(value: number): 0 | 1 | 2 | 3 {
  if (value <= 0) return 0;
  if (value === 1) return 1;
  if (value === 2) return 2;
  return 3;
}

/**
 * Derive the {@link RewardGrant} from (tier, score, baseBundle, journeyId).
 *
 * Rules (PR4 rewardPolicy):
 * - `未及格` → no grant (caller does not call this function; this function
 *   throws so the contract is enforced at the type level).
 * - `resourceGrants[rId] = max(base.amount, floor(base.amount * multiplier / 10000))`
 *   so the floor invariant holds: multiplier `<1x` cannot reduce below base.
 * - All amounts are non-negative ({@link RewardGrant.negativeRewardForbidden}
 *   is the permanent contract invariant).
 * - Item rarity = `bumpItemRarity(baseRarity, tier, multiplier)`; quantity
 *   is unchanged.
 * - Idempotency key = `${journeyId}:${settlementId}:reward` so the grantor
 *   collapses duplicate calls.
 */
function deriveRewardGrant(
  tier: SettlementTier,
  score: ConsequenceScore,
  baseBundle: BaseRewardBundle,
  journeyId: string,
  settlementId: string,
): RewardGrant {
  if (tier === "未及格") {
    throw new Error("journey_settlement_reward_called_for_failed_tier");
  }
  const modifier = deriveRewardModifier(score.breakdown.totalBps);
  const resourceGrants: Record<string, number> = {};
  for (const [resourceId, baseAmount] of Object.entries(baseBundle.resources)) {
    const scaled = Math.floor((baseAmount * modifier.multiplierBps) / 10_000);
    // Floor protects the "reward >= tier base" invariant: multiplier <1x
    // cannot reduce below base. Negative rewards are forbidden by the
    // max() (base is non-negative by contract).
    resourceGrants[resourceId] = Math.max(baseAmount, scaled);
  }
  const itemGrants = baseBundle.items.map((item) => {
    const rarity = bumpItemRarity(item.baseRarityTier, tier, modifier.multiplierBps);
    return {
      itemId: item.itemId,
      quantity: item.quantity,
      rarityTier: rarity,
    };
  });
  return {
    tier,
    baseBundleRef: baseBundle.baseBundleRef,
    modifier,
    resourceGrants: Object.freeze(resourceGrants),
    itemGrants: Object.freeze(itemGrants),
    idempotencyKey: `${journeyId}:${settlementId}:reward`,
    negativeRewardForbidden: true,
  };
}

/**
 * Derive the {@link WorldCommitDecision} from the canonical grade and score.
 *
 * - `canonEligible = mainLineSucceeded && totalBps >= CANON_THRESHOLD_BPS`.
 * - `status = canonEligible ? 'solidified' : 'discarded'`.
 * - `reason` reflects which condition fired:
 *   - `main_completed_and_above_threshold` (solidified)
 *   - `below_canon_threshold` (discarded despite main completion)
 *   - `main_incomplete` (discarded because main failed)
 */
function deriveWorldCommit(
  mainLineSucceeded: boolean,
  totalBps: number,
  grade: JourneyGradeDecision,
): WorldCommitDecision {
  if (!mainLineSucceeded || grade.tier === "未及格") {
    return {
      status: "discarded",
      canonEligible: false,
      thresholdBps: CANON_THRESHOLD_BPS,
      policyVersion: SETTLEMENT_POLICY_VERSION,
      reason: "main_incomplete",
    };
  }
  if (totalBps < CANON_THRESHOLD_BPS) {
    return {
      status: "discarded",
      canonEligible: false,
      thresholdBps: CANON_THRESHOLD_BPS,
      policyVersion: SETTLEMENT_POLICY_VERSION,
      reason: "below_canon_threshold",
    };
  }
  return {
    status: "solidified",
    canonEligible: true,
    thresholdBps: CANON_THRESHOLD_BPS,
    policyVersion: SETTLEMENT_POLICY_VERSION,
    reason: "main_completed_and_above_threshold",
  };
}

/**
 * Derive the stable settlement id for one journey settlement. The id is
 * scoped to the journey + policy version so a policy bump re-derives the
 * decision (and idempotently re-grants the reward under the new key).
 */
export function deriveSettlementId(journeyId: string): string {
  return `settlement:${journeyId}:v${SETTLEMENT_POLICY_VERSION}`;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Derive the single-point {@link SettlementDecision} for one journey.
 *
 * Order of operations:
 * 1. Validate physical outcome and execution-quality evidence consistency.
 * 2. Produce the one structured Journey grade.
 * 3. Derive reward and world commit from that grade and the canonical score.
 * 4. Bind the decision to its evidence with the replay digest.
 *
 * Single-derivation invariant: tier / reward / worldCommit / replayDigest
 * are all derived here. Downstream layers MUST read but never mutate them.
 *
 * @param ctx Frozen settlement context (the canonical input).
 * @param score Frozen consequence score (output of `buildConsequenceScore`).
 */
export function deriveSettlementDecision(
  ctx: SettlementContext,
  score: ConsequenceScore,
): SettlementDecision {
  const evidencedRequiredMain = ctx.gradeEvidence.objectives.filter((objective) =>
    objective.applicable && objective.kind === "main");
  const evidencedMainSucceeded = evidencedRequiredMain.length > 0
    && evidencedRequiredMain.every((objective) => objective.completed);
  if (evidencedMainSucceeded !== ctx.mainLineSucceeded) {
    throw new Error(
      `journey_grade_main_line_conflict:${ctx.mainLineSucceeded}:${evidencedMainSucceeded}`,
    );
  }
  if (ctx.gradeEvidence.executionQualityBps !== ctx.resultComponentInputs.executionQualityBps) {
    throw new Error(
      "journey_grade_execution_quality_conflict:"
      + `${ctx.resultComponentInputs.executionQualityBps}:${ctx.gradeEvidence.executionQualityBps}`,
    );
  }
  const grade = deriveJourneyGrade({
    scoreBps: score.breakdown.totalBps,
    ...ctx.gradeEvidence,
  });
  const tier = grade.tier;
  const settlementId = deriveSettlementId(ctx.journeyId);
  const reward = tier === "未及格"
    ? makeNoRewardGrant(ctx, settlementId)
    : deriveRewardGrant(tier, score, ctx.baseRewardBundle, ctx.journeyId, settlementId);
  const worldCommit = deriveWorldCommit(
    score.mainLineSucceeded,
    score.breakdown.totalBps,
    grade,
  );
  const replayDigest = computeSettlementContextReplayDigest(ctx);
  return {
    journeyId: ctx.journeyId,
    score,
    grade,
    tier,
    reward,
    worldCommit,
    hiddenClamp: score.hiddenClamp,
    policyVersion: SETTLEMENT_POLICY_VERSION,
    settledAt: "1970-01-01T00:00:00.000Z",
    replayDigest,
  };
}

/**
 * Build the empty reward grant used when the tier is `未及格`. The grant
 * carries no resources / items and the journey-grade modifier; downstream
 * grantors do not call it. The permanent
 * {@link RewardGrant.negativeRewardForbidden} marker is preserved.
 */
function makeNoRewardGrant(ctx: SettlementContext, settlementId: string): RewardGrant {
  return {
    tier: "未及格",
    baseBundleRef: ctx.baseRewardBundle.baseBundleRef,
    modifier: {
      modifierBps: 0,
      multiplierBps: 0,
      reason: "journey_grade",
    },
    resourceGrants: Object.freeze({}),
    itemGrants: Object.freeze([]),
    idempotencyKey: `${ctx.journeyId}:${settlementId}:reward`,
    negativeRewardForbidden: true,
  };
}

/**
 * Re-derive a {@link SettlementDecision} from `(persisted, ctx)` and assert
 * byte-equal tier / reward / worldCommit. Used by receipt validation and by
 * `journeyPersistence` restart replay.
 *
 * Contract:
 * - The re-derivation runs the FULL pipeline: {@link buildConsequenceScore}
 *   on the ctx, then {@link deriveSettlementDecision}. This catches drift
 *   in either the score inputs OR the decision derivation.
 * - The re-derivation uses the {@link SETTLEMENT_POLICY_VERSION} recorded on
 *   the persisted decision (NOT the current default). For the first version
 *   this is identical; bumping the policy version is the documented
 *   migration path.
 * - Divergence throws `settlement_replay_divergence` with the diffing field
 *   name in the message so the operator can locate the drift.
 */
export function replaySettlement(
  persisted: SettlementDecision,
  ctx: SettlementContext,
): void {
  if (persisted.policyVersion !== SETTLEMENT_POLICY_VERSION) {
    throw new Error(
      `settlement_replay_policy_version_mismatch:${persisted.policyVersion}:${SETTLEMENT_POLICY_VERSION}`,
    );
  }
  const rederivedScore = buildConsequenceScore(ctx);
  const redecision = deriveSettlementDecision(ctx, rederivedScore);
  if (redecision.tier !== persisted.tier) {
    throw new Error(
      `settlement_replay_divergence:tier:persisted=${persisted.tier}:rederived=${redecision.tier}`,
    );
  }
  assertScoreEqual(persisted.score, redecision.score);
  if (JSON.stringify(persisted.grade) !== JSON.stringify(redecision.grade)) {
    throw new Error("settlement_replay_divergence:grade");
  }
  assertRewardEqual(persisted.reward, redecision.reward);
  assertWorldCommitEqual(persisted.worldCommit, redecision.worldCommit);
  if (persisted.replayDigest !== undefined && redecision.replayDigest !== persisted.replayDigest) {
    throw new Error(
      `settlement_replay_divergence:replayDigest:persisted=${persisted.replayDigest}:rederived=${redecision.replayDigest}`,
    );
  }
}

function assertScoreEqual(a: ConsequenceScore, b: ConsequenceScore): void {
  if (a.breakdown.totalBps !== b.breakdown.totalBps) {
    throw new Error(
      `settlement_replay_divergence:score_total:${a.breakdown.totalBps}:${b.breakdown.totalBps}`,
    );
  }
  // PR4 replay hardening: verify each breakdown component individually so a
  // shift that leaves totalBps coincidentally unchanged (e.g. result+10 /
  // selfLoss-10) is still flagged. The total-only check is a coincidental
  // pass; the per-component check closes the gap.
  if (a.breakdown.resultScoreBps !== b.breakdown.resultScoreBps) {
    throw new Error(
      `settlement_replay_divergence:score_result:${a.breakdown.resultScoreBps}:${b.breakdown.resultScoreBps}`,
    );
  }
  if (a.breakdown.selfLossScoreBps !== b.breakdown.selfLossScoreBps) {
    throw new Error(
      `settlement_replay_divergence:score_self_loss:${a.breakdown.selfLossScoreBps}:${b.breakdown.selfLossScoreBps}`,
    );
  }
  if (a.breakdown.collateralScoreBps !== b.breakdown.collateralScoreBps) {
    throw new Error(
      `settlement_replay_divergence:score_collateral:${a.breakdown.collateralScoreBps}:${b.breakdown.collateralScoreBps}`,
    );
  }
  if (a.mainLineSucceeded !== b.mainLineSucceeded) {
    throw new Error(
      `settlement_replay_divergence:score_main_line:${a.mainLineSucceeded}:${b.mainLineSucceeded}`,
    );
  }
  if (a.hiddenComplete !== b.hiddenComplete) {
    throw new Error(
      `settlement_replay_divergence:score_hidden:${a.hiddenComplete}:${b.hiddenComplete}`,
    );
  }
}

function assertRewardEqual(a: RewardGrant, b: RewardGrant): void {
  if (a.tier !== b.tier) {
    throw new Error(`settlement_replay_divergence:reward_tier:${a.tier}:${b.tier}`);
  }
  if (a.modifier.multiplierBps !== b.modifier.multiplierBps) {
    throw new Error(
      `settlement_replay_divergence:reward_multiplier:${a.modifier.multiplierBps}:${b.modifier.multiplierBps}`,
    );
  }
  if (a.modifier.modifierBps !== b.modifier.modifierBps) {
    throw new Error(
      `settlement_replay_divergence:reward_modifier:${a.modifier.modifierBps}:${b.modifier.modifierBps}`,
    );
  }
  const aResourceIds = Object.keys(a.resourceGrants).sort();
  const bResourceIds = Object.keys(b.resourceGrants).sort();
  if (JSON.stringify(aResourceIds) !== JSON.stringify(bResourceIds)) {
    throw new Error("settlement_replay_divergence:reward_resource_ids");
  }
  for (const resourceId of aResourceIds) {
    if (a.resourceGrants[resourceId] !== b.resourceGrants[resourceId]) {
      throw new Error(
        `settlement_replay_divergence:reward_resource:${resourceId}:${a.resourceGrants[resourceId]}:${b.resourceGrants[resourceId]}`,
      );
    }
  }
  const aItems = [...a.itemGrants].sort((x, y) => x.itemId < y.itemId ? -1 : x.itemId > y.itemId ? 1 : 0);
  const bItems = [...b.itemGrants].sort((x, y) => x.itemId < y.itemId ? -1 : x.itemId > y.itemId ? 1 : 0);
  if (aItems.length !== bItems.length) {
    throw new Error(`settlement_replay_divergence:reward_item_count:${aItems.length}:${bItems.length}`);
  }
  for (let i = 0; i < aItems.length; i += 1) {
    const aItem = aItems[i]!;
    const bItem = bItems[i]!;
    if (aItem.itemId !== bItem.itemId || aItem.quantity !== bItem.quantity || aItem.rarityTier !== bItem.rarityTier) {
      throw new Error(`settlement_replay_divergence:reward_item:${aItem.itemId}:${bItem.itemId}`);
    }
  }
}

function assertWorldCommitEqual(a: WorldCommitDecision, b: WorldCommitDecision): void {
  if (a.status !== b.status) {
    throw new Error(`settlement_replay_divergence:world_commit_status:${a.status}:${b.status}`);
  }
  if (a.canonEligible !== b.canonEligible) {
    throw new Error(
      `settlement_replay_divergence:world_commit_canon:${a.canonEligible}:${b.canonEligible}`,
    );
  }
  if (a.reason !== b.reason) {
    throw new Error(`settlement_replay_divergence:world_commit_reason:${a.reason}:${b.reason}`);
  }
  // PR4 replay hardening: verify the threshold and policyVersion so a future
  // change that points deriveWorldCommit at the wrong constant (or a persisted
  // record replayed under a bumped policy) is caught here, not just by the
  // digest. The two are derived from versioned constants inside
  // deriveWorldCommit, so any drift is a real contract violation.
  if (a.thresholdBps !== b.thresholdBps) {
    throw new Error(
      `settlement_replay_divergence:world_commit_threshold:${a.thresholdBps}:${b.thresholdBps}`,
    );
  }
  if (a.policyVersion !== b.policyVersion) {
    throw new Error(
      `settlement_replay_divergence:world_commit_policy:${a.policyVersion}:${b.policyVersion}`,
    );
  }
}
