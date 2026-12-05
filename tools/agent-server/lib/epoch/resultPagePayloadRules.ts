import { projectEpochEvents, type EpochProjection } from "./gameCore.ts";
import type { EpochEvent } from "./events.ts";
import { progressView } from "./progressReadModel.ts";
import {
  resultPageFocusHostedSession,
  resultPageFocusTurnCard,
  resultPageRegionId,
  resultPageRegionalContext,
} from "./resultPageContextRules.ts";
import { resultPageReceipt } from "./resultPageReceiptRules.ts";
import {
  focusedResultPageProgress,
  resultPagePublicPages,
  resultPagePublicSafeSummary,
  stableResultPageJson,
} from "./resultPageRuntimeRules.ts";
import { buildEpochResultPageRunSummary } from "./resultRunSummary.ts";
import type {
  EpochInternalResultPageJourney,
  EpochInternalResultPageJourneyEpisode,
  EpochResultPagePayload,
} from "./runtime.ts";
import {
  assertPlayerJourneyView,
  buildPlayerJourneyView,
  composePlayerJourneyOutcomeSummary,
  parsePlayerJourneyGrade,
  type JourneyAttributionLedgerInput,
  type PlayerJourneyView,
} from "./playerJourneyView.ts";
import { revalidatePersistedJourneyNarrative } from "./journeyNarrativeRules.ts";
import {
  buildGroundedJourneyStoryReport,
  type JourneyStoryIdentityInput,
} from "./journeyStoryReport.ts";
import { buildPhase6AuthoritativeCompletion } from "./phase6AuthoritativeCompletionRules.ts";
import { buildJourneyMission } from "./journeyMissionReadModel.ts";
import {
  deriveJourneyHiddenTask,
  nextJourneyTaskObjective,
  type JourneyGeneratedTaskObjective,
  type JourneyGeneratedTaskPlan,
  type JourneyHiddenTaskSeal,
  type JourneyHiddenTaskSealResolver,
  type JourneyRewardBundle,
} from "./journeyGeneratedTaskRules.ts";
import { sha256Hex } from "./runtimeAuth.ts";
import { assertResourceId, type EpochResourceId } from "./protocol.ts";
import type { JourneyWorldCommit } from "./journeyRules.ts";
import {
  CANON_THRESHOLD_BPS,
  SETTLEMENT_POLICY_VERSION,
  CONSEQUENCE_SCORE_POLICY_VERSION,
} from "./journeySettlementRules.ts";
import type { JourneyRunReceipt } from "./journeyRunReceiptRules.ts";
import type { RoleplayDeviationClassification, HiddenPrerequisiteStatus } from "./journeyRoleplayRules.ts";
import { ROLEPLAY_PATTERN_VERSION } from "./journeyRoleplayRules.ts";
import type { ViabilityStatus } from "./journeyViabilityRules.ts";
import { VIABILITY_POLICY_VERSION } from "./journeyViabilityRules.ts";
import { STRATEGY_POLICY_VERSION } from "./journeyStrategyRules.ts";
import { journeyTaskRouteForRegion } from "./journeyTaskCatalog.ts";
import {
  publicV3Text,
  requirePublicRegionLabel,
  requirePublicVocabularyLabel,
} from "./publicVocabulary.ts";

type AnyRecord = Readonly<Record<string, unknown>>;

function resultPageJourneyRunReceipt(value: unknown): JourneyRunReceipt | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  return value as JourneyRunReceipt;
}

function resultPageRewardBundle(value: unknown): JourneyRewardBundle | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("result_page_journey_reward_bundle_invalid");
  }
  const record = value as Record<string, unknown>;
  if (Object.keys(record).some((key) =>
    key !== "resources" && key !== "items" && key !== "attributeProgression")
    || !Array.isArray(record.resources) || record.resources.length > 4
    || !Array.isArray(record.items) || record.items.length > 4
    || record.attributeProgression === undefined) {
    throw new Error("result_page_journey_reward_bundle_invalid");
  }
  const resources = record.resources.map((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error("result_page_journey_reward_bundle_invalid");
    }
    const reward = entry as Record<string, unknown>;
    if (Object.keys(reward).some((key) => key !== "resourceId" && key !== "amount")
      || typeof reward.resourceId !== "string" || !reward.resourceId.trim()
      || typeof reward.amount !== "number" || !Number.isSafeInteger(reward.amount) || reward.amount < 1) {
      throw new Error("result_page_journey_reward_bundle_invalid");
    }
    return { resourceId: reward.resourceId as JourneyRewardBundle["resources"][number]["resourceId"], amount: reward.amount };
  });
  const items = record.items.map((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error("result_page_journey_reward_bundle_invalid");
    }
    const item = entry as Record<string, unknown>;
    if (Object.keys(item).some((key) => !["itemKey", "displayName", "rarity"].includes(key))
      || typeof item.itemKey !== "string" || !item.itemKey.trim()
      || typeof item.displayName !== "string" || !item.displayName.trim()
      || (item.rarity !== "common" && item.rarity !== "rare" && item.rarity !== "legendary")) {
      throw new Error("result_page_journey_reward_bundle_invalid");
    }
    const rarity: JourneyRewardBundle["items"][number]["rarity"] = item.rarity === "legendary"
      ? "legendary"
      : item.rarity === "rare"
        ? "rare"
        : "common";
    return {
      itemKey: item.itemKey,
      displayName: item.displayName,
      rarity,
    };
  });
  const attributeProgression = (() => {
        if (!record.attributeProgression || typeof record.attributeProgression !== "object"
          || Array.isArray(record.attributeProgression)) {
          throw new Error("result_page_journey_reward_bundle_invalid");
        }
        const progression = record.attributeProgression as Record<string, unknown>;
        if (Object.keys(progression).some((key) => !["mode", "evidenceSystem", "summary"].includes(key))
          || progression.mode !== "no-direct-gain"
          || progression.evidenceSystem !== "progressionRules.attributeEvidenceXp"
          || typeof progression.summary !== "string"
          || !progression.summary.trim()
          || progression.summary.length > 500) {
          throw new Error("result_page_journey_reward_bundle_invalid");
        }
        return {
          mode: "no-direct-gain" as const,
          evidenceSystem: "progressionRules.attributeEvidenceXp" as const,
          summary: progression.summary.trim(),
        };
      })();
  return {
    resources,
    items,
    attributeProgression,
  };
}

function resultPageWorldCommit(value: unknown): JourneyWorldCommit | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("result_page_journey_world_commit_invalid");
  }
  const record = value as Record<string, unknown>;
  const status = record.status === "solidified" || record.status === "discarded" ? record.status : undefined;
  const completionTier = record.completionTier === "未及格"
    || record.completionTier === "及格"
    || record.completionTier === "良好"
    || record.completionTier === "优秀"
    || record.completionTier === "惊世"
    ? record.completionTier
    : undefined;
  const reason = record.reason === "main_completed_and_above_threshold"
    || record.reason === "main_incomplete"
    || record.reason === "below_canon_threshold"
    ? record.reason as JourneyWorldCommit["reason"]
    : undefined;
  const regionId = typeof record.regionId === "string" && record.regionId.trim() ? record.regionId.trim() : undefined;
  const committedAtWorldTime = typeof record.committedAtWorldTime === "string"
    && Number.isFinite(Date.parse(record.committedAtWorldTime))
    ? new Date(Date.parse(record.committedAtWorldTime)).toISOString()
    : undefined;
  const sourceEventIds = Array.isArray(record.sourceEventIds)
    && record.sourceEventIds.every((eventId) => typeof eventId === "string" && Boolean(eventId.trim()))
    ? [...new Set(record.sourceEventIds as string[])]
    : undefined;
  const factionStandings = Array.isArray(record.factionStandings) ? record.factionStandings.map((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("result_page_journey_world_commit_invalid");
    }
    const standing = value as Record<string, unknown>;
    if (typeof standing.factionId !== "string" || !standing.factionId.trim()
      || typeof standing.routeId !== "string" || !standing.routeId.trim()
      || typeof standing.standingDelta !== "number" || !Number.isSafeInteger(standing.standingDelta)
      || standing.standingDelta <= 0
      || typeof standing.standingAfter !== "number" || !Number.isSafeInteger(standing.standingAfter)) {
      throw new Error("result_page_journey_world_commit_invalid");
    }
    return {
      factionId: standing.factionId.trim(),
      routeId: standing.routeId.trim(),
      standingDelta: standing.standingDelta,
      standingAfter: standing.standingAfter,
    };
  }) : undefined;
  const npcRelationships = Array.isArray(record.npcRelationships) ? record.npcRelationships.map((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("result_page_journey_world_commit_invalid");
    }
    const relationship = value as Record<string, unknown>;
    if (typeof relationship.npcId !== "string" || !relationship.npcId.trim()
      || typeof relationship.displayName !== "string" || !relationship.displayName.trim()
      || typeof relationship.bondId !== "string" || !relationship.bondId.trim()
      || typeof relationship.memoryId !== "string" || !relationship.memoryId.trim()
      || typeof relationship.scoreDelta !== "number" || !Number.isSafeInteger(relationship.scoreDelta)
      || relationship.scoreDelta <= 0
      || typeof relationship.scoreAfter !== "number" || !Number.isSafeInteger(relationship.scoreAfter)) {
      throw new Error("result_page_journey_world_commit_invalid");
    }
    return {
      npcId: relationship.npcId.trim(),
      displayName: relationship.displayName.trim(),
      bondId: relationship.bondId.trim(),
      scoreDelta: relationship.scoreDelta,
      scoreAfter: relationship.scoreAfter,
      memoryId: relationship.memoryId.trim(),
    };
  }) : undefined;
  const influenceDelta = typeof record.influenceDelta === "number" && Number.isSafeInteger(record.influenceDelta)
    ? record.influenceDelta
    : undefined;
  const commitEventId = typeof record.commitEventId === "string" && record.commitEventId.trim()
    ? record.commitEventId.trim()
    : undefined;
  if (record.mode !== "mirror" || !status || !completionTier || !reason || !regionId || !committedAtWorldTime
    || influenceDelta === undefined || influenceDelta < 0 || !sourceEventIds || !factionStandings || !npcRelationships) {
    throw new Error("result_page_journey_world_commit_invalid");
  }
  const completionScoreBps = typeof record.completionScoreBps === "number"
    && Number.isSafeInteger(record.completionScoreBps)
    && record.completionScoreBps >= 0
    && record.completionScoreBps <= 10_000
    ? record.completionScoreBps
    : undefined;
  const canonThresholdBps = record.canonThresholdBps === CANON_THRESHOLD_BPS
    ? CANON_THRESHOLD_BPS
    : undefined;
  const settlementPolicyVersion = record.settlementPolicyVersion === SETTLEMENT_POLICY_VERSION
    ? SETTLEMENT_POLICY_VERSION
    : undefined;
  const consequenceScorePolicyVersion = record.consequenceScorePolicyVersion === CONSEQUENCE_SCORE_POLICY_VERSION
    ? CONSEQUENCE_SCORE_POLICY_VERSION
    : undefined;
  const settlementId = typeof record.settlementId === "string" && record.settlementId.trim()
    ? record.settlementId.trim()
    : undefined;
  let consequenceScoreBreakdown: {
    readonly resultScoreBps: number;
    readonly selfLossScoreBps: number;
    readonly collateralScoreBps: number;
  } | undefined;
  const breakdownValue = record.consequenceScoreBreakdown;
  if (breakdownValue && typeof breakdownValue === "object" && !Array.isArray(breakdownValue)) {
    const breakdown = breakdownValue as Record<string, unknown>;
    const components = [
      breakdown.resultScoreBps,
      breakdown.selfLossScoreBps,
      breakdown.collateralScoreBps,
    ];
    if (components.every((entry) => typeof entry === "number"
      && Number.isSafeInteger(entry)
      && entry >= -10_000
      && entry <= 10_000)) {
      consequenceScoreBreakdown = {
        resultScoreBps: breakdown.resultScoreBps as number,
        selfLossScoreBps: breakdown.selfLossScoreBps as number,
        collateralScoreBps: breakdown.collateralScoreBps as number,
      };
    }
  }
  if (completionScoreBps === undefined
    || canonThresholdBps === undefined
    || settlementPolicyVersion === undefined
    || consequenceScorePolicyVersion === undefined
    || settlementId === undefined
    || consequenceScoreBreakdown === undefined) {
    throw new Error("result_page_journey_world_commit_invalid");
  }
  if (status === "solidified") {
    if (reason !== "main_completed_and_above_threshold"
      || !commitEventId
      || !sourceEventIds.includes(commitEventId)) {
      throw new Error("result_page_journey_world_commit_invalid");
    }
    if (completionScoreBps < canonThresholdBps) {
      throw new Error("result_page_world_commit_threshold_inconsistent");
    }
  } else {
    if ((reason !== "below_canon_threshold" && reason !== "main_incomplete")
      || commitEventId
      || sourceEventIds.length
      || influenceDelta !== 0 || factionStandings.length || npcRelationships.length) {
      throw new Error("result_page_journey_world_commit_invalid");
    }
    if (reason === "below_canon_threshold" && completionScoreBps >= canonThresholdBps) {
      throw new Error("result_page_world_commit_threshold_inconsistent");
    }
  }
  return {
    mode: "mirror",
    status,
    completionTier,
    reason,
    regionId,
    committedAtWorldTime,
    influenceDelta,
    factionStandings,
    npcRelationships,
    ...(commitEventId ? { commitEventId } : {}),
    sourceEventIds,
    completionScoreBps,
    canonThresholdBps,
    settlementPolicyVersion,
    consequenceScorePolicyVersion,
    settlementId,
    consequenceScoreBreakdown,
  };
}

// ── PR8: Settlement / Roleplay / Viability / Strategy / HiddenPrereq ────

function resultPageSettlementScoreBreakdown(value: unknown): {
  readonly resultScoreBps: number;
  readonly selfLossScoreBps: number;
  readonly collateralScoreBps: number;
  readonly totalBps: number;
} | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const components = [record.resultScoreBps, record.selfLossScoreBps, record.collateralScoreBps, record.totalBps];
  if (components.some((entry) => typeof entry !== "number" || !Number.isSafeInteger(entry) || entry < -10_000 || entry > 10_000)) {
    throw new Error("result_page_settlement_score_breakdown_invalid");
  }
  return {
    resultScoreBps: record.resultScoreBps as number,
    selfLossScoreBps: record.selfLossScoreBps as number,
    collateralScoreBps: record.collateralScoreBps as number,
    totalBps: record.totalBps as number,
  };
}

function resultPageSettlementHiddenClamp(value: unknown): EpochInternalResultPageJourney["settlement"] extends { readonly score?: infer S } ? S extends { readonly hiddenClamp?: infer H } ? H : never : never {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined as never;
  const record = value as Record<string, unknown>;
  const applied = record.applied === true;
  const reason = record.reason === "main_incomplete" || record.reason === "hidden_incomplete" ? record.reason : undefined;
  const tierCap = typeof record.tierCap === "string" ? record.tierCap : undefined;
  if (!tierCap) throw new Error("result_page_settlement_hidden_clamp_invalid");
  const sourceHiddenObjectiveIds = Array.isArray(record.sourceHiddenObjectiveIds)
    ? (record.sourceHiddenObjectiveIds as unknown[]).filter((id): id is string => typeof id === "string" && Boolean(id.trim()))
    : [];
  return {
    applied,
    ...(reason ? { reason } : {}),
    tierCap,
    sourceHiddenObjectiveIds,
  } as never;
}

function resultPageSettlementScore(value: unknown): NonNullable<EpochInternalResultPageJourney["settlement"]>["score"] | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const breakdown = resultPageSettlementScoreBreakdown(record.breakdown);
  if (!breakdown) throw new Error("result_page_settlement_score_invalid");
  if (typeof record.mainLineSucceeded !== "boolean") throw new Error("result_page_settlement_score_invalid");
  if (typeof record.hiddenComplete !== "boolean") throw new Error("result_page_settlement_score_invalid");
  const hiddenClamp = resultPageSettlementHiddenClamp(record.hiddenClamp);
  const roleplaySummary = record.roleplaySummary && typeof record.roleplaySummary === "object" && !Array.isArray(record.roleplaySummary)
    ? (() => {
        const rp = record.roleplaySummary as Record<string, unknown>;
        if (typeof rp.deviationBps !== "number" || !Number.isSafeInteger(rp.deviationBps) || rp.deviationBps < 0 || rp.deviationBps > 10_000) {
          throw new Error("result_page_settlement_roleplay_summary_invalid");
        }
        if (typeof rp.doubtEventCount !== "number" || !Number.isSafeInteger(rp.doubtEventCount) || rp.doubtEventCount < 0) {
          throw new Error("result_page_settlement_roleplay_summary_invalid");
        }
        if (typeof rp.exposed !== "boolean") throw new Error("result_page_settlement_roleplay_summary_invalid");
        return { deviationBps: rp.deviationBps, doubtEventCount: rp.doubtEventCount, exposed: rp.exposed };
      })()
    : undefined;
  const viabilitySummary = record.viabilitySummary && typeof record.viabilitySummary === "object" && !Array.isArray(record.viabilitySummary)
    ? (() => {
        const vs = record.viabilitySummary as Record<string, unknown>;
        if (typeof vs.viabilityScoreBpsBefore !== "number" || !Number.isSafeInteger(vs.viabilityScoreBpsBefore) || vs.viabilityScoreBpsBefore < 0 || vs.viabilityScoreBpsBefore > 10_000) {
          throw new Error("result_page_settlement_viability_summary_invalid");
        }
        if (typeof vs.viabilityScoreBpsAfter !== "number" || !Number.isSafeInteger(vs.viabilityScoreBpsAfter) || vs.viabilityScoreBpsAfter < 0 || vs.viabilityScoreBpsAfter > 10_000) {
          throw new Error("result_page_settlement_viability_summary_invalid");
        }
        if (typeof vs.status !== "string") throw new Error("result_page_settlement_viability_summary_invalid");
        return { viabilityScoreBpsBefore: vs.viabilityScoreBpsBefore, viabilityScoreBpsAfter: vs.viabilityScoreBpsAfter, status: vs.status };
      })()
    : undefined;
  if (typeof record.policyVersion !== "number" || record.policyVersion !== CONSEQUENCE_SCORE_POLICY_VERSION) {
    throw new Error("result_page_settlement_score_policy_version_invalid");
  }
  if (typeof record.computedAt !== "string" || !Number.isFinite(Date.parse(record.computedAt))) {
    throw new Error("result_page_settlement_score_computed_at_invalid");
  }
  return {
    breakdown,
    mainLineSucceeded: record.mainLineSucceeded as boolean,
    hiddenComplete: record.hiddenComplete as boolean,
    ...(hiddenClamp !== undefined ? { hiddenClamp } : {}),
    ...(roleplaySummary ? { roleplaySummary } : {}),
    ...(viabilitySummary ? { viabilitySummary } : {}),
    policyVersion: record.policyVersion as number,
    computedAt: record.computedAt as string,
  };
}

function resultPageSettlementRewardModifier(value: unknown): NonNullable<EpochInternalResultPageJourney["settlement"]>["reward"] extends { readonly modifier?: infer M } ? M : never {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("result_page_settlement_reward_modifier_invalid");
  const record = value as Record<string, unknown>;
  if (typeof record.modifierBps !== "number" || !Number.isSafeInteger(record.modifierBps)) {
    throw new Error("result_page_settlement_reward_modifier_invalid");
  }
  if (typeof record.multiplierBps !== "number" || !Number.isSafeInteger(record.multiplierBps) || record.multiplierBps < 5_000 || record.multiplierBps > 15_000) {
    throw new Error("result_page_settlement_reward_modifier_invalid");
  }
  if (record.reason !== "journey_grade") {
    throw new Error("result_page_settlement_reward_modifier_invalid");
  }
  return {
    modifierBps: record.modifierBps,
    multiplierBps: record.multiplierBps,
    reason: "journey_grade",
  } as never;
}

function resultPageSettlementReward(value: unknown): NonNullable<EpochInternalResultPageJourney["settlement"]>["reward"] | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("result_page_settlement_reward_invalid");
  const record = value as Record<string, unknown>;
  if (typeof record.tier !== "string" || !record.tier.trim()) throw new Error("result_page_settlement_reward_invalid");
  if (typeof record.baseBundleRef !== "string" || !record.baseBundleRef.trim()) throw new Error("result_page_settlement_reward_invalid");
  const modifier = resultPageSettlementRewardModifier(record.modifier);
  const resourceGrants = record.resourceGrants && typeof record.resourceGrants === "object" && !Array.isArray(record.resourceGrants)
    ? Object.freeze(record.resourceGrants as Readonly<Record<string, number>>)
    : undefined;
  const itemGrants = Array.isArray(record.itemGrants)
    ? record.itemGrants.map((entry) => {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("result_page_settlement_reward_invalid");
        const item = entry as Record<string, unknown>;
        if (typeof item.itemId !== "string" || !item.itemId.trim()) throw new Error("result_page_settlement_reward_invalid");
        if (typeof item.quantity !== "number" || !Number.isSafeInteger(item.quantity) || item.quantity < 1) throw new Error("result_page_settlement_reward_invalid");
        if (typeof item.rarityTier !== "number" || !Number.isSafeInteger(item.rarityTier) || item.rarityTier < 0 || item.rarityTier > 3) throw new Error("result_page_settlement_reward_invalid");
        return { itemId: item.itemId.trim(), quantity: item.quantity, rarityTier: item.rarityTier };
      })
    : undefined;
  if (typeof record.idempotencyKey !== "string" || !record.idempotencyKey.trim()) throw new Error("result_page_settlement_reward_invalid");
  if (record.negativeRewardForbidden !== true) throw new Error("result_page_settlement_reward_invalid");
  return {
    tier: record.tier.trim(),
    baseBundleRef: record.baseBundleRef.trim(),
    modifier,
    ...(resourceGrants ? { resourceGrants } : {}),
    ...(itemGrants ? { itemGrants } : {}),
    idempotencyKey: record.idempotencyKey.trim(),
    negativeRewardForbidden: true,
  } as NonNullable<EpochInternalResultPageJourney["settlement"]>["reward"];
}

function resultPageSettlementWorldCommitDecision(value: unknown): NonNullable<EpochInternalResultPageJourney["settlement"]>["worldCommitDecision"] | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("result_page_settlement_world_commit_decision_invalid");
  const record = value as Record<string, unknown>;
  const status = record.status === "solidified" || record.status === "discarded" ? record.status : undefined;
  if (!status) throw new Error("result_page_settlement_world_commit_decision_invalid");
  if (typeof record.canonEligible !== "boolean") throw new Error("result_page_settlement_world_commit_decision_invalid");
  if (typeof record.thresholdBps !== "number" || record.thresholdBps !== CANON_THRESHOLD_BPS) throw new Error("result_page_settlement_world_commit_decision_invalid");
  if (typeof record.policyVersion !== "number" || record.policyVersion !== SETTLEMENT_POLICY_VERSION) throw new Error("result_page_settlement_world_commit_decision_invalid");
  const reason = record.reason === "main_completed_and_above_threshold" || record.reason === "below_canon_threshold" || record.reason === "main_incomplete"
    ? record.reason : undefined;
  if (!reason) throw new Error("result_page_settlement_world_commit_decision_invalid");
  // Invariants: canonEligible iff solidified; threshold check for below_canon_threshold
  if (status === "solidified" && !record.canonEligible) throw new Error("result_page_settlement_world_commit_decision_inconsistent");
  if (reason === "main_incomplete" && record.canonEligible) throw new Error("result_page_settlement_world_commit_decision_inconsistent");
  return { status, canonEligible: record.canonEligible as boolean, thresholdBps: record.thresholdBps as number, policyVersion: record.policyVersion as number, reason };
}

function resultPageSettlement(value: unknown): EpochInternalResultPageJourney["settlement"] | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("result_page_settlement_invalid");
  const record = value as Record<string, unknown>;
  const grade = parsePlayerJourneyGrade(record.grade);
  const score = resultPageSettlementScore(record.score);
  const reward = resultPageSettlementReward(record.reward);
  const worldCommitDecision = resultPageSettlementWorldCommitDecision(record.worldCommitDecision);
  const policyVersion = typeof record.policyVersion === "number" && record.policyVersion === SETTLEMENT_POLICY_VERSION
    ? record.policyVersion : undefined;
  return {
    grade,
    ...(score ? { score } : {}),
    ...(reward ? { reward } : {}),
    ...(worldCommitDecision ? { worldCommitDecision } : {}),
    ...(policyVersion !== undefined ? { policyVersion } : {}),
  };
}

function resultPageRoleplay(value: unknown): EpochInternalResultPageJourney["roleplay"] | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("result_page_roleplay_invalid");
  const record = value as Record<string, unknown>;
  if (typeof record.deviationBps !== "number" || !Number.isSafeInteger(record.deviationBps) || record.deviationBps < 0 || record.deviationBps > 10_000) {
    throw new Error("result_page_roleplay_invalid");
  }
  const validClassifications = new Set<string>(["aligned", "minor_deviation", "major_deviation", "forbidden_action"]);
  if (typeof record.classification !== "string" || !validClassifications.has(record.classification)) {
    throw new Error("result_page_roleplay_invalid");
  }
  const npcDoubtEvents = Array.isArray(record.npcDoubtEvents)
    ? record.npcDoubtEvents.map((entry) => {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("result_page_roleplay_doubt_event_invalid");
        const event = entry as Record<string, unknown>;
        if (typeof event.npcId !== "string" || !event.npcId.trim()) throw new Error("result_page_roleplay_doubt_event_invalid");
        if (typeof event.doubtStrength !== "string") throw new Error("result_page_roleplay_doubt_event_invalid");
        if (typeof event.reason !== "string") throw new Error("result_page_roleplay_doubt_event_invalid");
        return {
          npcId: event.npcId.trim(),
          ...(typeof event.factionId === "string" && event.factionId.trim() ? { factionId: event.factionId.trim() } : {}),
          doubtStrength: event.doubtStrength,
          reason: event.reason,
        };
      })
    : undefined;
  if (typeof record.exposed !== "boolean") throw new Error("result_page_roleplay_invalid");
  if (typeof record.patternVersion !== "number" || record.patternVersion !== ROLEPLAY_PATTERN_VERSION) {
    throw new Error("result_page_roleplay_pattern_version_invalid");
  }
  return {
    deviationBps: record.deviationBps as number,
    classification: record.classification as RoleplayDeviationClassification,
    ...(npcDoubtEvents ? { npcDoubtEvents } : {}),
    exposed: record.exposed as boolean,
    patternVersion: record.patternVersion as number,
  };
}

function resultPageViability(value: unknown): EpochInternalResultPageJourney["viability"] | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("result_page_viability_invalid");
  const record = value as Record<string, unknown>;
  const before = record.before && typeof record.before === "object" && !Array.isArray(record.before)
    ? (() => {
        const b = record.before as Record<string, unknown>;
        if (typeof b.viabilityScoreBps !== "number" || !Number.isSafeInteger(b.viabilityScoreBps) || b.viabilityScoreBps < 0 || b.viabilityScoreBps > 10_000) {
          throw new Error("result_page_viability_before_invalid");
        }
        return { viabilityScoreBps: b.viabilityScoreBps };
      })()
    : undefined;
  const after = record.after && typeof record.after === "object" && !Array.isArray(record.after)
    ? (() => {
        const a = record.after as Record<string, unknown>;
        if (typeof a.viabilityScoreBps !== "number" || !Number.isSafeInteger(a.viabilityScoreBps) || a.viabilityScoreBps < 0 || a.viabilityScoreBps > 10_000) {
          throw new Error("result_page_viability_after_invalid");
        }
        return { viabilityScoreBps: a.viabilityScoreBps };
      })()
    : undefined;
  if (typeof record.deltaBps !== "number" || !Number.isSafeInteger(record.deltaBps)) {
    throw new Error("result_page_viability_invalid");
  }
  if (typeof record.status !== "string") throw new Error("result_page_viability_invalid");
  const lifetimeConsequence = typeof record.lifetimeConsequence === "string" && record.lifetimeConsequence.trim()
    ? record.lifetimeConsequence.trim() : undefined;
  return {
    ...(before ? { before } : {}),
    ...(after ? { after } : {}),
    deltaBps: record.deltaBps as number,
    status: record.status as string,
    ...(lifetimeConsequence ? { lifetimeConsequence } : {}),
  };
}

function resultPageStrategyConsistency(value: unknown): EpochInternalResultPageJourney["strategyConsistency"] | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("result_page_strategy_consistency_invalid");
  const record = value as Record<string, unknown>;
  if (typeof record.matchBps !== "number" || !Number.isSafeInteger(record.matchBps) || record.matchBps < 0 || record.matchBps > 10_000) {
    throw new Error("result_page_strategy_consistency_invalid");
  }
  if (record.classification !== "normal" && record.classification !== "fully_violates") {
    throw new Error("result_page_strategy_consistency_invalid");
  }
  const snapshot = record.snapshot && typeof record.snapshot === "object" && !Array.isArray(record.snapshot)
    ? (() => {
        const s = record.snapshot as Record<string, unknown>;
        if (typeof s.journeyId !== "string" || !s.journeyId.trim()) throw new Error("result_page_strategy_consistency_snapshot_invalid");
        const entries = Array.isArray(s.entries)
          ? s.entries.map((entry) => {
              if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("result_page_strategy_consistency_snapshot_invalid");
              const e = entry as Record<string, unknown>;
              if (typeof e.source !== "string" || !e.source.trim()) throw new Error("result_page_strategy_consistency_snapshot_invalid");
              if (typeof e.sourceId !== "string" || !e.sourceId.trim()) throw new Error("result_page_strategy_consistency_snapshot_invalid");
              if (!Array.isArray(e.approachTags)) throw new Error("result_page_strategy_consistency_snapshot_invalid");
              if (typeof e.recordedAt !== "string" || !Number.isFinite(Date.parse(e.recordedAt))) throw new Error("result_page_strategy_consistency_snapshot_invalid");
              return {
                source: e.source.trim(),
                sourceId: e.sourceId.trim(),
                approachTags: (e.approachTags as unknown[]).filter((t): t is string => typeof t === "string"),
                recordedAt: e.recordedAt,
              };
            })
          : undefined;
        if (typeof s.snapshotVersion !== "number") throw new Error("result_page_strategy_consistency_snapshot_invalid");
        return {
          journeyId: s.journeyId.trim(),
          ...(entries ? { entries } : {}),
          snapshotVersion: s.snapshotVersion,
        };
      })()
    : undefined;
  if (typeof record.strategyPolicyVersion !== "number" || record.strategyPolicyVersion !== STRATEGY_POLICY_VERSION) {
    throw new Error("result_page_strategy_consistency_policy_version_invalid");
  }
  return {
    matchBps: record.matchBps as number,
    classification: record.classification as string,
    ...(snapshot ? { snapshot } : {}),
    strategyPolicyVersion: record.strategyPolicyVersion as number,
  };
}

function resultPageHiddenPrerequisites(value: unknown): EpochInternalResultPageJourney["hiddenPrerequisites"] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new Error("result_page_hidden_prerequisites_invalid");
  const validStatuses = new Set<string>(["intact", "destroyed", "degraded"]);
  return value.map((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("result_page_hidden_prerequisite_invalid");
    const record = entry as Record<string, unknown>;
    if (typeof record.objectiveId !== "string" || !record.objectiveId.trim()) throw new Error("result_page_hidden_prerequisite_invalid");
    if (typeof record.prerequisiteObjectId !== "string" || !record.prerequisiteObjectId.trim()) throw new Error("result_page_hidden_prerequisite_invalid");
    if (typeof record.status !== "string" || !validStatuses.has(record.status)) throw new Error("result_page_hidden_prerequisite_invalid");
    if (typeof record.observedAt !== "string" || !Number.isFinite(Date.parse(record.observedAt))) throw new Error("result_page_hidden_prerequisite_invalid");
    return {
      objectiveId: record.objectiveId.trim(),
      prerequisiteObjectId: record.prerequisiteObjectId.trim(),
      status: record.status as HiddenPrerequisiteStatus,
      ...(typeof record.destroyedAtActionEventId === "string" && record.destroyedAtActionEventId.trim() ? { destroyedAtActionEventId: record.destroyedAtActionEventId.trim() } : {}),
      ...(typeof record.degradedAtActionEventId === "string" && record.degradedAtActionEventId.trim() ? { degradedAtActionEventId: record.degradedAtActionEventId.trim() } : {}),
      ...(typeof record.sourceLedgerEntryId === "string" && record.sourceLedgerEntryId.trim() ? { sourceLedgerEntryId: record.sourceLedgerEntryId.trim() } : {}),
      observedAt: record.observedAt,
    };
  });
}

function resultPageWorldImpact(value: unknown): EpochInternalResultPageJourney["worldImpact"] | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("result_page_world_impact_invalid");
  }
  const record = value as Record<string, unknown>;
  const objectChanges = record.objectChanges === undefined
    ? undefined
    : Array.isArray(record.objectChanges)
      ? record.objectChanges.map((entry) => {
          if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
            throw new Error("result_page_world_impact_object_invalid");
          }
          const object = entry as Record<string, unknown>;
          if (typeof object.objectId !== "string" || !object.objectId.trim()
            || typeof object.regionId !== "string" || !object.regionId.trim()
            || !["intact", "degraded", "destroyed"].includes(String(object.status))
            || typeof object.degree !== "number" || !Number.isSafeInteger(object.degree)
            || object.degree < 1 || object.degree > 5
            || typeof object.sourceActionEventId !== "string" || !object.sourceActionEventId.trim()
            || typeof object.observedAt !== "string" || !Number.isFinite(Date.parse(object.observedAt))) {
            throw new Error("result_page_world_impact_object_invalid");
          }
          return {
            objectId: object.objectId.trim(),
            regionId: object.regionId.trim(),
            status: object.status as "intact" | "degraded" | "destroyed",
            degree: object.degree,
            sourceActionEventId: object.sourceActionEventId.trim(),
            observedAt: object.observedAt,
          };
        })
      : (() => {
          throw new Error("result_page_world_impact_object_invalid");
        })();
  const npcRelationships = record.npcRelationships === undefined
    ? undefined
    : Array.isArray(record.npcRelationships)
      ? record.npcRelationships.map((entry) => {
          if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
            throw new Error("result_page_world_impact_relationship_invalid");
          }
          const relationship = entry as Record<string, unknown>;
          if (typeof relationship.npcId !== "string" || !relationship.npcId.trim()
            || typeof relationship.scoreDelta !== "number" || !Number.isSafeInteger(relationship.scoreDelta)
            || typeof relationship.scoreAfter !== "number" || !Number.isSafeInteger(relationship.scoreAfter)
            || !Array.isArray(relationship.sourceEventIds)
            || relationship.sourceEventIds.length === 0
            || relationship.sourceEventIds.some((eventId) => typeof eventId !== "string" || !eventId.trim())
            || typeof relationship.observedAt !== "string"
            || !Number.isFinite(Date.parse(relationship.observedAt))) {
            throw new Error("result_page_world_impact_relationship_invalid");
          }
          return {
            npcId: relationship.npcId.trim(),
            scoreDelta: relationship.scoreDelta,
            scoreAfter: relationship.scoreAfter,
            sourceEventIds: relationship.sourceEventIds.map((eventId) => (eventId as string).trim()),
            observedAt: relationship.observedAt,
          };
        })
      : (() => {
          throw new Error("result_page_world_impact_relationship_invalid");
        })();
  const hiddenPrerequisiteLinks = record.hiddenPrerequisiteLinks === undefined
    ? undefined
    : resultPageHiddenPrerequisites(record.hiddenPrerequisiteLinks);
  if (objectChanges === undefined && npcRelationships === undefined && hiddenPrerequisiteLinks === undefined) {
    throw new Error("result_page_world_impact_invalid");
  }
  return {
    ...(objectChanges ? { objectChanges } : {}),
    ...(npcRelationships ? { npcRelationships } : {}),
    ...(hiddenPrerequisiteLinks ? { hiddenPrerequisiteLinks } : {}),
  };
}

export interface BuildEpochResultPagePayloadInput {
  readonly projection: EpochProjection;
  readonly input?: AnyRecord;
  readonly generatedAt: string;
  readonly maxDowntimeSeconds?: number;
  readonly resolveJourneyHiddenTaskSeal?: JourneyHiddenTaskSealResolver;
  /**
   * Allocates a private, uncommitted continuation staging record and returns
   * only the descriptor allowed in V3. The result-page store commits it later.
   */
  readonly prepareJourneyContinuation?: (input: {
    readonly journeyId: string;
    readonly agentId: string;
    readonly ownerExplorerId: string;
    readonly identityName: string;
    readonly previousSummary: string;
    readonly nextAction: PlayerJourneyView["nextAction"];
  }) => PlayerJourneyView["continuation"];
}

function journeyAttributedEvents(
  journey: EpochInternalResultPageJourney,
  agentId: string,
  projection: EpochProjection,
): readonly EpochEvent[] {
  const explicitEventIds = new Set([
    ...journey.canonicalEventIds,
    ...journey.episodes.flatMap((episode) => episode.serverFacts?.sourceEventIds ?? []),
    ...(journey.worldCommit?.sourceEventIds ?? []),
  ]);
  const entryReserveReasonPrefix = `journey_entry_reserve:${agentId}:`;
  const entryReserveIdempotencySuffix = `:${journey.journeyId}`;
  return projection.events.filter((event) =>
    explicitEventIds.has(event.eventId)
    || (event.correlationId === journey.correlationId && event.agentId === agentId)
    || (event.eventType === "resource_granted"
      && event.agentId === agentId
      && event.payload.reason.startsWith(entryReserveReasonPrefix)
      && typeof event.idempotencyKey === "string"
      && event.idempotencyKey.endsWith(entryReserveIdempotencySuffix)));
}

function itemCounts(projection: EpochProjection, agentId: string): Readonly<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const itemId of projection.inventoryItemIdsByAgent[agentId] ?? []) {
    const item = projection.inventoryItems[itemId];
    if (item) counts[item.itemKey] = (counts[item.itemKey] ?? 0) + 1;
  }
  return counts;
}

function journeyResolvedResult(
  journey: EpochInternalResultPageJourney,
  position: "first" | "last",
): { readonly actionLabel: string; readonly outcomeSummary: string } {
  if (!journey.taskPlan) throw new Error("result_page_journey_task_plan_required");
  const selectedRouteId = journey.episodes
    .map((episode) => episode.serverFacts?.storyBeat?.selectedAction)
    .flatMap((selectedAction) => selectedAction ? [selectedAction] : [])
    .map((selectedAction) => journey.taskPlan?.objectives
      .find((objective) => objective.objectiveId === selectedAction.taskObjectiveId)
      ?.actions.find((action) => action.optionKey === selectedAction.optionKey)?.selectsRouteId)
    .find((routeId): routeId is string => Boolean(routeId));
  const selectedRoute = journey.taskPlan.routes.find((route) => route.routeId === selectedRouteId);
  const routeObjectiveIds = new Set(selectedRoute?.objectiveIds ?? []);
  const routeBeats = journey.episodes.flatMap((episode) => {
    const beat = episode.serverFacts?.storyBeat;
    return beat?.selectedAction.resolution
      && beat.selectedAction.taskObjectiveId
      && routeObjectiveIds.has(beat.selectedAction.taskObjectiveId)
      ? [beat]
      : [];
  });
  const fallbackBeats = journey.episodes.flatMap((episode) => {
    const beat = episode.serverFacts?.storyBeat;
    return beat?.selectedAction.resolution
      && beat.phase !== "arrival"
      && beat.phase !== "return"
      ? [beat]
      : [];
  });
  const candidates = routeBeats.length ? routeBeats : fallbackBeats;
  const resolvedBeat = position === "first" ? candidates[0] : candidates.at(-1);
  const resolutionSummary = resolvedBeat?.selectedAction.resolution?.summary;
  if (!resolvedBeat || !resolutionSummary) {
    throw new Error("result_page_journey_concrete_result_missing");
  }
  const actionLabel = publicV3Text(resolvedBeat.selectedAction.label).trim();
  const outcomeSummary = publicV3Text(resolutionSummary).trim();
  if (!actionLabel || !outcomeSummary) throw new Error("result_page_journey_concrete_result_missing");
  return { actionLabel, outcomeSummary };
}

function journeyConcreteResultCause(journey: EpochInternalResultPageJourney): string {
  const concrete = journeyResolvedResult(journey, "first");
  const result = concrete.outcomeSummary
    .trim()
    .replace(/^身份/u, "你")
    .replace(/[。；]+$/u, "");
  if (/现场的麻烦|后续行动|对应路线|更有利的位置|刚露出的新线索|带着本局结算|返程/iu.test(`${concrete.actionLabel} ${result}`)) {
    throw new Error("result_page_journey_concrete_result_vague");
  }
  return `你执行了“${concrete.actionLabel}”。${result}。`;
}

function journeyConcreteLedgerReason(cause: string, effect: string): string {
  return publicV3Text(`${cause}${effect}`);
}

function journeyAttributionLedger(
  journey: EpochInternalResultPageJourney,
  agentId: string,
  projection: EpochProjection,
): JourneyAttributionLedgerInput {
  const attributedEvents = journeyAttributedEvents(journey, agentId, projection);
  const attributedIds = new Set(attributedEvents.map((event) => event.eventId));
  const firstAttributedIndex = projection.events.findIndex((event) => attributedIds.has(event.eventId));
  const startProjection = projectEpochEvents(
    firstAttributedIndex < 0 ? projection.events : projection.events.slice(0, firstAttributedIndex),
  );
  const changes: JourneyAttributionLedgerInput["changes"][number][] = [];
  const concreteCause = journeyConcreteResultCause(journey);

  for (const event of attributedEvents) {
    if (event.eventType === "resource_granted" && event.agentId === agentId) {
      const label = requirePublicVocabularyLabel("resource", event.payload.resourceId);
      changes.push({
        eventId: event.eventId,
        category: "resource",
        objectId: event.payload.resourceId,
        label,
        delta: event.payload.amount,
        reason: event.payload.reason.startsWith("journey_entry_reserve:")
          ? `进入任务时补充了${label}，供你完成本次行动。`
          : journeyConcreteLedgerReason(concreteCause, `这笔${label}是完成上述任务后获得的。`),
      });
    } else if (event.eventType === "resource_spent" && event.agentId === agentId) {
      const label = requirePublicVocabularyLabel("resource", event.payload.resourceId);
      changes.push({
        eventId: event.eventId,
        category: "resource",
        objectId: event.payload.resourceId,
        label,
        delta: -event.payload.amount,
        reason: journeyConcreteLedgerReason(concreteCause, `这笔${label}是在上述行动中消耗的。`),
      });
    } else if (event.eventType === "attribute_gained" && event.agentId === agentId) {
      const label = requirePublicVocabularyLabel("progression", event.payload.attributeId);
      changes.push({
        eventId: event.eventId,
        category: "progression",
        objectId: event.payload.attributeId,
        label,
        delta: event.payload.amount,
        reason: journeyConcreteLedgerReason(concreteCause, `上述行动使${label}发生了变化。`),
      });
    } else if (event.eventType === "item_created" && event.payload.agentId === agentId) {
      const label = publicV3Text(event.payload.displayName);
      changes.push({
        eventId: event.eventId,
        category: "item",
        objectId: event.payload.itemKey,
        label,
        delta: 1,
        reason: journeyConcreteLedgerReason(concreteCause, `完成上述行动后获得了“${label}”。`),
      });
    } else if (event.eventType === "agent_faction_standing_changed"
      && event.payload.agentId === agentId
      && event.payload.journeyId === journey.journeyId) {
      const label = requirePublicVocabularyLabel("faction", event.payload.factionId);
      changes.push({
        eventId: event.eventId,
        category: "world",
        objectId: event.payload.factionId,
        label,
        delta: event.payload.standingDelta,
        reason: journeyConcreteLedgerReason(concreteCause, `上述行动使${label}对你的声望发生了变化。`),
        worldKind: "faction",
      });
    } else if (event.eventType === "agent_npc_bond_updated" && event.payload.agentId === agentId) {
      const npc = projection.npcs[event.payload.npcId];
      if (!npc?.displayName) throw new Error(`result_page_journey_public_label_missing:npc:${event.payload.npcId}`);
      changes.push({
        eventId: event.eventId,
        category: "world",
        objectId: event.payload.npcId,
        label: publicV3Text(`${npc.displayName}的关系`),
        delta: event.payload.scoreDelta,
        reason: journeyConcreteLedgerReason(concreteCause, `上述行动使你与${npc.displayName}的关系发生了变化。`),
        worldKind: "npc",
      });
    } else if (event.eventType === "region_influence_changed" && event.payload.agentId === agentId) {
      const label = requirePublicRegionLabel(event.payload.regionId);
      changes.push({
        eventId: event.eventId,
        category: "world",
        objectId: event.payload.regionId,
        label,
        delta: event.payload.influenceDelta,
        reason: journeyConcreteLedgerReason(concreteCause, `上述行动使你在${label}的影响发生了变化。`),
        worldKind: "region",
      });
    } else if (event.eventType === "identity_viability_projected"
      && event.payload.identityId === agentId) {
      changes.push({
        eventId: event.eventId,
        category: "progression",
        objectId: "identity_viability",
        label: requirePublicVocabularyLabel("progression", "identity_viability"),
        delta: event.payload.deltaBps,
        reason: journeyConcreteLedgerReason(concreteCause, "上述行动改变了这个身份还能继续活动的状态。"),
      });
    }
  }

  const before: Record<keyof JourneyAttributionLedgerInput["before"], Record<string, number>> = {
    resource: {},
    item: {},
    progression: {},
    world: {},
  };
  const after: Record<keyof JourneyAttributionLedgerInput["after"], Record<string, number>> = {
    resource: {},
    item: {},
    progression: {},
    world: {},
  };
  const startItems = itemCounts(startProjection, agentId);
  const netByObject = new Map<string, number>();
  for (const change of changes) {
    const key = `${change.category}:${change.objectId}`;
    netByObject.set(key, (netByObject.get(key) ?? 0) + change.delta);
  }

  for (const change of changes) {
    if (before[change.category][change.objectId] !== undefined) continue;
    let startValue = 0;
    if (change.category === "resource") {
      startValue = startProjection.resourceBalances[agentId]?.[change.objectId as EpochResourceId] ?? 0;
    } else if (change.category === "item") {
      startValue = startItems[change.objectId] ?? 0;
    } else if (change.category === "progression" && change.objectId === "identity_viability") {
      startValue = startProjection.identities[agentId]?.identityViability?.viabilityScoreBps ?? 0;
    } else if (change.category === "progression") {
      startValue = startProjection.attributeScores[agentId]?.[change.objectId as keyof NonNullable<typeof startProjection.attributeScores[string]>] ?? 0;
    } else if (change.worldKind === "faction") {
      const standingId = (startProjection.factionStandingIdsByAgent[agentId] ?? [])
        .find((id) => startProjection.agentFactionStandings[id]?.factionId === change.objectId);
      startValue = standingId ? startProjection.agentFactionStandings[standingId]?.score ?? 0 : 0;
    } else if (change.worldKind === "npc") {
      const bondId = (startProjection.agentNpcBondIdsByAgent[agentId] ?? [])
        .find((id) => startProjection.agentNpcBonds[id]?.npcId === change.objectId);
      startValue = bondId ? startProjection.agentNpcBonds[bondId]?.score ?? 0 : 0;
    } else if (change.worldKind === "region") {
      const influenceId = [...(startProjection.regionInfluenceIdsByAgent[agentId] ?? [])]
        .reverse()
        .find((id) => startProjection.regionInfluenceChanges[id]?.regionId === change.objectId);
      startValue = influenceId
        ? startProjection.regionInfluenceChanges[influenceId]?.influenceScoreAfter ?? 0
        : 0;
    }
    before[change.category][change.objectId] = startValue;
    after[change.category][change.objectId] = startValue + (netByObject.get(`${change.category}:${change.objectId}`) ?? 0);
  }

  return Object.freeze({
    before,
    after,
    changes: Object.freeze(changes),
    sourceEventIds: Object.freeze(attributedEvents.map((event) => event.eventId)),
  });
}

function journeyNextAction(journey: EpochInternalResultPageJourney): PlayerJourneyView["nextAction"] {
  if (!journey.taskPlan) throw new Error("result_page_journey_task_plan_required");
  const catalogRoute = journeyTaskRouteForRegion(journey.taskPlan.scenarioMapId);
  if (catalogRoute?.title === journey.taskPlan.title && catalogRoute.mission.nextAction) {
    return Object.freeze({
      label: publicV3Text(catalogRoute.mission.nextAction.label),
      instruction: publicV3Text(catalogRoute.mission.nextAction.instruction),
    });
  }
  const selectedActions = journey.episodes
    .map((episode) => episode.serverFacts?.storyBeat?.selectedAction)
    .flatMap((selectedAction) => selectedAction ? [selectedAction] : []);
  const selectedRouteId = selectedActions
    .map((selectedAction) => journey.taskPlan?.objectives
      .find((objective) => objective.objectiveId === selectedAction.taskObjectiveId)
      ?.actions.find((action) => action.optionKey === selectedAction.optionKey)?.selectsRouteId)
    .find((routeId): routeId is string => Boolean(routeId));
  const route = journey.taskPlan.routes.find((candidate) => candidate.routeId === selectedRouteId);
  const actionLabel = route?.title ?? selectedActions.at(-1)?.label;
  if (!actionLabel) throw new Error("result_page_journey_next_action_evidence_missing");
  const regionLabel = requirePublicRegionLabel(journey.regionId);
  return Object.freeze({
    label: publicV3Text(`追查“${actionLabel}”留下的后续线索`),
    instruction: publicV3Text(`带着本局结论返回${regionLabel}，向相关人物核对“${actionLabel}”留下的下一条线索。`),
  });
}

function playerJourneyViewFromInternal(
  journey: EpochInternalResultPageJourney,
  identity: {
    readonly agentId: string;
    readonly explorerId: string;
    readonly identityName: string;
  } | undefined,
  projection: EpochProjection,
  prepareContinuation: BuildEpochResultPagePayloadInput["prepareJourneyContinuation"],
): PlayerJourneyView {
  if (!identity?.agentId || !identity.identityName || !identity.explorerId
    || !journey.taskPlan || !journey.settlement?.grade || !journey.worldCommit) {
    throw new Error("result_page_player_journey_sources_incomplete");
  }
  if (!prepareContinuation) throw new Error("result_page_journey_continuation_required");
  const episodes = journey.episodes.map((episode) => {
    if (!episode.serverFacts) throw new Error("result_page_journey_server_facts_required");
    return { episodeId: episode.episodeId, serverFacts: episode.serverFacts };
  });
  const finalSummary = journeyResolvedResult(journey, "last").outcomeSummary;
  const previousSummary = composePlayerJourneyOutcomeSummary(
    journeyResolvedResult(journey, "first").outcomeSummary,
    finalSummary,
  );
  const nextAction = journeyNextAction(journey);
  const continuation = prepareContinuation({
    journeyId: journey.journeyId,
    agentId: identity.agentId,
    ownerExplorerId: identity.explorerId,
    identityName: identity.identityName,
    previousSummary,
    nextAction,
  });
  return buildPlayerJourneyView({
    identity: { agentId: identity.agentId, displayName: identity.identityName },
    journeyId: journey.journeyId,
    taskPlan: journey.taskPlan,
    episodes,
    canonicalSettlement: {
      journeyId: journey.journeyId,
      grade: journey.settlement.grade,
    },
    worldCommit: journey.worldCommit,
    attributionLedger: journeyAttributionLedger(journey, identity.agentId, projection),
    nextAction,
    continuation,
  });
}

/**
 * Settlement decisions store the stable reward catalog key in `itemGrants`;
 * inventory events store the generated item instance ID.  Keep both lookup
 * keys internal so a just-created reward can be rendered before any later
 * inventory read model refresh.
 */
export function inventoryCatalogFromProjection(projection: EpochProjection): Readonly<Record<string, {
  readonly displayName: string;
  readonly rarity: string;
} | undefined>> {
  const entries = Object.values(projection.inventoryItems).flatMap((item) => item ? [
    [item.itemId, { displayName: item.displayName, rarity: item.rarity }] as const,
    [item.itemKey, { displayName: item.displayName, rarity: item.rarity }] as const,
  ] : []);
  return Object.fromEntries(entries);
}

function resultPageJourney(
  value: unknown,
  resolveHiddenTaskSeal?: JourneyHiddenTaskSealResolver,
  identity?: JourneyStoryIdentityInput,
  explicitPhase6CompletionInput?: unknown,
): EpochInternalResultPageJourney | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const source = value as Record<string, unknown>;
  const required = (entry: unknown, max = 200) => typeof entry === "string" && entry.trim() ? entry.trim().slice(0, max) : undefined;
  const journeyId = required(source.journeyId);
  const correlationId = required(source.correlationId);
  const status = required(source.status, 80);
  const objective = required(source.objective, 240);
  const regionId = required(source.regionId);
  if (!journeyId || !correlationId || !status || !objective || !regionId) return undefined;
  const worldMode = source.worldMode === "mirror" ? "mirror" as const : undefined;
  if (source.worldMode !== undefined && !worldMode) throw new Error("result_page_journey_world_mode_invalid");
  const worldCommit = resultPageWorldCommit(source.worldCommit);
  if (worldCommit && (worldMode !== "mirror" || worldCommit.regionId !== regionId)) {
    throw new Error("result_page_journey_world_commit_invalid");
  }
  const episodes = Array.isArray(source.episodes) ? source.episodes.slice(0, 12).map((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("result_page_journey_episode_invalid");
    const episode = value as Record<string, unknown>;
    const episodeId = required(episode.episodeId);
    const title = required(episode.title, 240);
    const outcomeKey = required(episode.outcomeKey, 120);
    if (!episodeId || !title || !outcomeKey) throw new Error("result_page_journey_episode_invalid");
    const phase: EpochInternalResultPageJourneyEpisode["phase"] = episode.phase === "arrival" || episode.phase === "main"
      || episode.phase === "side" || episode.phase === "return"
      ? episode.phase
      : undefined;
    if (episode.phase !== undefined && !phase) throw new Error("result_page_journey_episode_invalid");
    const participants = Array.isArray(episode.participants) ? episode.participants.slice(0, 12).flatMap((participantValue) => {
      if (!participantValue || typeof participantValue !== "object" || Array.isArray(participantValue)) return [];
      const participant = participantValue as Record<string, unknown>;
      const id = required(participant.id);
      const type = required(participant.type, 80);
      const label = required(participant.label, 160);
      return id && type && label ? [{ id, type, label }] : [];
    }) : [];
    const sourceEventIds = Array.isArray(episode.sourceEventIds)
      ? episode.sourceEventIds.filter((id): id is string => typeof id === "string" && Boolean(id.trim())).slice(0, 30)
      : [];
    const rawSettlement = episode.settlement && typeof episode.settlement === "object"
      && !Array.isArray(episode.settlement)
      ? episode.settlement as Record<string, unknown>
      : undefined;
    const rawSettlementReward = rawSettlement?.reward && typeof rawSettlement.reward === "object"
      && !Array.isArray(rawSettlement.reward)
      ? rawSettlement.reward as Record<string, unknown>
      : undefined;
    let settlementReward: { readonly resourceId: EpochResourceId; readonly amount: number } | undefined;
    if (rawSettlementReward) {
      if (typeof rawSettlementReward.amount !== "number"
        || !Number.isSafeInteger(rawSettlementReward.amount)
        || rawSettlementReward.amount <= 0) {
        throw new Error("result_page_journey_episode_reward_invalid");
      }
      settlementReward = {
        resourceId: assertResourceId(rawSettlementReward.resourceId),
        amount: rawSettlementReward.amount,
      };
    }
    const grounded = revalidatePersistedJourneyNarrative({
      serverFacts: episode.serverFacts,
      narrative: episode.narrative,
    });
    if (!grounded
      || grounded.serverFacts.journeyId !== journeyId
      || grounded.serverFacts.episodeId !== episodeId
      || !grounded.serverFacts.sourceEventIds.every((eventId) => sourceEventIds.includes(eventId))) {
      throw new Error("result_page_journey_grounding_invalid");
    }
    return {
      episodeId,
      title,
      outcomeKey,
      ...(phase ? { phase } : {}),
      participants,
      sourceEventIds,
      ...(settlementReward ? { settlement: { reward: settlementReward } } : {}),
      ...grounded,
      ...(episode.generatedTaskObjective && typeof episode.generatedTaskObjective === "object"
        && !Array.isArray(episode.generatedTaskObjective)
        ? { generatedTaskObjective: episode.generatedTaskObjective as JourneyGeneratedTaskObjective }
        : {}),
    };
  }) : [];
  const taskPlan = source.taskPlan && typeof source.taskPlan === "object" && !Array.isArray(source.taskPlan)
    ? source.taskPlan as JourneyGeneratedTaskPlan
    : undefined;
  if (!taskPlan || !resolveHiddenTaskSeal) throw new Error("result_page_journey_task_plan_required");
  const hiddenTaskSeal = resolveHiddenTaskSeal(journeyId, taskPlan);
  if (!hiddenTaskSeal) throw new Error("result_page_journey_hidden_task_seal_missing");
  deriveJourneyHiddenTask(taskPlan, hiddenTaskSeal);
  const canonicalEventIds = Array.isArray(source.canonicalEventIds)
    ? source.canonicalEventIds.filter((id): id is string => typeof id === "string" && Boolean(id.trim())).slice(0, 30)
    : [];
  const delta = source.stateDelta && typeof source.stateDelta === "object" && !Array.isArray(source.stateDelta)
    ? source.stateDelta as Record<string, unknown>
    : undefined;
  const reward = delta?.reward && typeof delta.reward === "object" && !Array.isArray(delta.reward)
    ? delta.reward as Record<string, unknown>
    : undefined;
  const publicReward = reward ? {
    ...(required(reward.resourceId, 120) ? { resourceId: required(reward.resourceId, 120) } : {}),
    ...(typeof reward.amount === "number" && Number.isFinite(reward.amount)
      ? { amount: reward.amount }
      : {}),
  } : undefined;
  const publicRewardBundle = resultPageRewardBundle(delta?.rewardBundle);
  const isSettled = ["settled", "completed"].includes(status);
  const settlement = isSettled ? resultPageSettlement(source.settlement) : undefined;
  const roleplay = isSettled ? resultPageRoleplay(source.roleplay) : undefined;
  const viability = isSettled ? resultPageViability(source.viability) : undefined;
  const strategyConsistency = isSettled ? resultPageStrategyConsistency(source.strategyConsistency) : undefined;
  const hiddenPrerequisites = isSettled ? resultPageHiddenPrerequisites(source.hiddenPrerequisites) : undefined;
  const worldImpact = isSettled ? resultPageWorldImpact(source.worldImpact) : undefined;
  if (hiddenPrerequisites && worldImpact?.hiddenPrerequisiteLinks
    && stableResultPageJson(hiddenPrerequisites) !== stableResultPageJson(worldImpact.hiddenPrerequisiteLinks)) {
    throw new Error("result_page_world_impact_hidden_prerequisites_mismatch");
  }
  const hiddenPrerequisiteLinks = hiddenPrerequisites ?? [];
  const groundedEventIds = [...new Set(episodes.flatMap((episode) => episode.serverFacts.sourceEventIds))];
  const episodePathComplete = episodes.length >= 3 && !nextJourneyTaskObjective(taskPlan, episodes);
  if (["settled", "completed"].includes(status)
    && (!episodePathComplete || !sameIds(canonicalEventIds, groundedEventIds))) {
    throw new Error("result_page_journey_grounding_invalid");
  }
  const storyReport = buildGroundedJourneyStoryReport({
    journeyId,
    status,
    objective,
    regionId,
    startedAtWorldTime: required(source.startedAtWorldTime),
    dueAtWorldTime: required(source.dueAtWorldTime),
    worldCommit,
    episodes,
    taskPlan,
    hiddenTaskSeal,
    hiddenPrerequisiteLinks,
    identity,
    ...(strategyConsistency ? {
      strategyConsistencySummary: {
        matchBps: strategyConsistency.matchBps,
        classification: strategyConsistency.classification === "fully_violates"
          ? "fully_violates" as const
          : "normal" as const,
      },
    } : {}),
    ...(roleplay ? {
      roleplaySummary: {
        deviationBps: roleplay.deviationBps,
        doubtEventCount: roleplay.npcDoubtEvents?.length ?? 0,
        exposed: roleplay.exposed,
      },
    } : {}),
    ...(viability ? { viabilityProjection: viability } : {}),
  });
  if (["settled", "completed"].includes(status) && !storyReport) {
    throw new Error("result_page_journey_grounding_invalid");
  }
  const mission = buildJourneyMission({
    journeyId,
    journeyStatus: status,
    playerObjective: objective,
    regionId,
    episodes,
    taskPlan,
    hiddenTaskSeal,
    hiddenPrerequisiteLinks,
    completionTier: worldCommit?.completionTier,
  });
  const phase6AuthoritativeCompletion = explicitPhase6CompletionInput !== undefined
    && ["settled", "completed"].includes(status)
    ? buildPhase6AuthoritativeCompletion(explicitPhase6CompletionInput)
    : undefined;
  return {
    journeyId,
    correlationId,
    status,
    objective,
    regionId,
    ...(worldMode ? { worldMode } : {}),
    ...(worldCommit ? { worldCommit } : {}),
    ...(required(source.startedAtWorldTime) ? { startedAtWorldTime: required(source.startedAtWorldTime) } : {}),
    ...(required(source.dueAtWorldTime) ? { dueAtWorldTime: required(source.dueAtWorldTime) } : {}),
    episodes,
    canonicalEventIds,
    ...(taskPlan ? { taskPlan } : {}),
    mission,
    ...(storyReport ? { storyReport } : {}),
    ...(phase6AuthoritativeCompletion ? { phase6AuthoritativeCompletion } : {}),
    ...(delta ? { stateDelta: {
      ...(required(delta.outcomeSummary, 400) ? { outcomeSummary: required(delta.outcomeSummary, 400) } : {}),
      ...(publicReward && Object.keys(publicReward).length > 0 ? { reward: publicReward } : {}),
      ...(publicRewardBundle ? { rewardBundle: publicRewardBundle } : {}),
    } } : {}),
    ...(settlement ? { settlement } : {}),
    ...(roleplay ? { roleplay } : {}),
    ...(viability ? { viability } : {}),
    ...(strategyConsistency ? { strategyConsistency } : {}),
    ...(hiddenPrerequisites ? { hiddenPrerequisites } : {}),
    ...(worldImpact ? { worldImpact } : {}),
  } as EpochInternalResultPageJourney;
}

function sameIds(left: readonly string[], right: readonly string[]) {
  return left.length === right.length && new Set(left).size === left.length
    && left.every((id) => right.includes(id));
}

function sortedResultPageJson(value: readonly unknown[]): string {
  return stableResultPageJson([...value].sort((left, right) =>
    stableResultPageJson(left).localeCompare(stableResultPageJson(right))));
}

function canonicalHiddenPrerequisiteLinksFromEvents(
  events: readonly EpochEvent[],
): readonly NonNullable<EpochInternalResultPageJourney["hiddenPrerequisites"]>[number][] {
  const latestByLink = new Map<string, NonNullable<EpochInternalResultPageJourney["hiddenPrerequisites"]>[number]>();
  for (const event of events) {
    if (event.eventType !== "hidden_prerequisite_link_changed") continue;
    const key = `${event.payload.objectiveId}:${event.payload.prerequisiteObjectId}`;
    latestByLink.set(key, {
      objectiveId: event.payload.objectiveId,
      prerequisiteObjectId: event.payload.prerequisiteObjectId,
      status: event.payload.statusAfter,
      ...(event.payload.statusAfter === "destroyed"
        ? { destroyedAtActionEventId: event.payload.sourceActionEventId }
        : {}),
      sourceLedgerEntryId: event.payload.sourceLedgerEntryId,
      observedAt: event.payload.changedAt,
    });
  }
  return [...latestByLink.values()].sort((left, right) =>
    `${left.objectiveId}:${left.prerequisiteObjectId}`.localeCompare(
      `${right.objectiveId}:${right.prerequisiteObjectId}`,
    ));
}

function assertResultPageWorldImpactGrounding(
  journey: EpochInternalResultPageJourney,
  effectEvents: readonly EpochEvent[],
): void {
  const worldImpact = journey.worldImpact;
  const expectedObjectChanges = effectEvents.flatMap((event) => event.eventType === "world_object_state_changed"
    ? [{
        objectId: event.payload.objectId,
        regionId: event.payload.regionId,
        status: event.payload.statusAfter,
        degree: event.payload.degree,
        sourceActionEventId: event.payload.sourceActionEventId,
        observedAt: event.payload.changedAt,
      }]
    : []);
  const expectedNpcRelationships = effectEvents.flatMap((event) => event.eventType === "agent_npc_bond_updated"
    ? [{
        npcId: event.payload.npcId,
        scoreDelta: event.payload.scoreDelta,
        scoreAfter: event.payload.scoreAfter,
        sourceEventIds: [event.eventId],
        observedAt: event.payload.updatedAt,
      }]
    : []);
  const expectedHiddenPrerequisiteLinks = canonicalHiddenPrerequisiteLinksFromEvents(effectEvents);
  const pageObjectChanges = worldImpact?.objectChanges ?? [];
  const pageNpcRelationships = worldImpact?.npcRelationships ?? [];
  const pageWorldHiddenLinks = worldImpact?.hiddenPrerequisiteLinks ?? [];
  const pageHiddenLinks = journey.hiddenPrerequisites ?? [];
  if (sortedResultPageJson(pageObjectChanges) !== sortedResultPageJson(expectedObjectChanges)
    || sortedResultPageJson(pageNpcRelationships) !== sortedResultPageJson(expectedNpcRelationships)
    || sortedResultPageJson(pageWorldHiddenLinks) !== sortedResultPageJson(expectedHiddenPrerequisiteLinks)
    || sortedResultPageJson(pageHiddenLinks) !== sortedResultPageJson(expectedHiddenPrerequisiteLinks)) {
    throw new Error("result_page_journey_world_impact_invalid");
  }
}

export function assertEpochResultPagePayload(
  payload: EpochResultPagePayload,
  canonicalEpochEvents: readonly EpochEvent[],
) {
  const { receipt, ...body } = payload;
  const referencedEventIds = [
    ...receipt.canonicalEvents.map((event) => event.eventId),
    ...payload.progress.latestEvents.map((event) => event.eventId),
  ];
  let receiptEventBoundary = -1;
  for (const eventId of referencedEventIds) {
    const eventIndex = canonicalEpochEvents.findIndex((event) => event.eventId === eventId);
    if (eventIndex < 0 || canonicalEpochEvents[eventIndex]!.createdAt > payload.generatedAt) {
      throw new Error("result_page_receipt_invalid");
    }
    receiptEventBoundary = Math.max(receiptEventBoundary, eventIndex);
  }
  for (const event of payload.progress.latestEvents) {
    const canonicalEvent = canonicalEpochEvents.find((candidate) => candidate.eventId === event.eventId);
    if (!canonicalEvent || stableResultPageJson(canonicalEvent) !== stableResultPageJson(event)) {
      throw new Error("result_page_receipt_invalid");
    }
  }
  const expectedReceipt = resultPageReceipt(
    projectEpochEvents(canonicalEpochEvents.slice(0, receiptEventBoundary + 1)),
    body,
  );
  if (receipt.receiptType !== "server_result_receipt"
    || receipt.generatedAt !== payload.generatedAt
    || receipt.payloadHash !== `sha256:${sha256Hex(stableResultPageJson(body))}`
    || stableResultPageJson(receipt) !== stableResultPageJson(expectedReceipt)) {
    throw new Error("result_page_receipt_invalid");
  }
  if (!payload.journey) return;
  try {
    assertPlayerJourneyView(payload.journey);
  } catch {
    throw new Error("result_page_player_journey_invalid");
  }
  const publicJourneyJson = stableResultPageJson(payload.journey);
  if (/(?:taskPlan|generatedTaskObjective|completionCriteria|stateDelta|rewardBundle|journey_reward_|continuationToken|agentId|strategy_score_modifier)/u.test(publicJourneyJson)) {
    throw new Error("result_page_player_journey_internal_field");
  }
  return;
}

export function buildEpochResultPagePayload(options: BuildEpochResultPagePayloadInput): EpochResultPagePayload {
  const input = options.input || {};
  const focusTurnCard = resultPageFocusTurnCard(options.projection, input);
  const focusHostedSession = resultPageFocusHostedSession(options.projection, input);
  if (focusTurnCard && focusHostedSession) throw new Error("result_page_focus_conflict");

  const agentId = typeof input.agentId === "string" && input.agentId.trim()
    ? input.agentId.trim()
    : focusTurnCard?.agentId || focusHostedSession?.agentId;
  const explorerId = typeof input.explorerId === "string" && input.explorerId.trim()
    ? input.explorerId.trim()
    : focusTurnCard?.explorerId || focusHostedSession?.explorerId;
  const progress = focusedResultPageProgress(progressView(options.projection, {
    agentId,
    explorerId,
    limit: Number(input.limit || 30),
    now: options.generatedAt,
    maxDowntimeSeconds: options.maxDowntimeSeconds,
  }), input);
  const regionId = resultPageRegionId({
    input,
    progress,
    focusTurnCard,
    focusHostedSession,
  });
  const regionalContext = resultPageRegionalContext(options.projection, regionId);
  const internalJourney = resultPageJourney(
    input.journeyVerification,
    options.resolveJourneyHiddenTaskSeal,
    progress.identity,
    input.phase6CompletionInput,
  );
  if (input.journeyVerification !== undefined && !internalJourney) {
    throw new Error("result_page_journey_grounding_invalid");
  }
  const payload: Omit<EpochResultPagePayload, "receipt"> = {
    pageType: "agent_result",
    generatedAt: options.generatedAt,
    publicSafeSummary: resultPagePublicSafeSummary({
      progress,
      regionId,
      focusTurnCard,
      focusHostedSession,
    }),
    progress,
    runSummary: buildEpochResultPageRunSummary(input, {
      generatedAt: options.generatedAt,
      progress,
      focusTurnCard,
      focusHostedSession,
      journey: internalJourney,
    }),
    publicPages: resultPagePublicPages(progress),
    ...(regionalContext ? { regionalContext } : {}),
    ...(focusTurnCard ? { focusTurnCard } : {}),
    ...(focusHostedSession ? { focusHostedSession } : {}),
    ...(internalJourney ? { journey: playerJourneyViewFromInternal(
      internalJourney,
      progress.identity,
      options.projection,
      options.prepareJourneyContinuation,
    ) } : {}),
  };
  return {
    ...payload,
    receipt: resultPageReceipt(options.projection, payload),
  };
}
