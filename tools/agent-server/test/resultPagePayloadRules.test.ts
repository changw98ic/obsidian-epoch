import assert from "node:assert/strict";
import test from "node:test";

import type { EpochEvent } from "../lib/epoch/events.ts";
import {
  createEpochGameCore,
  type EpochAgentIdentity,
  type EpochHostedSession,
  type EpochProjection,
  type EpochTurnCard,
} from "../lib/epoch/gameCore.ts";
import {
  buildEpochResultPagePayload,
  inventoryCatalogFromProjection,
} from "../lib/epoch/resultPagePayloadRules.ts";
import { buildFallbackJourneyTaskPlan } from "../lib/epoch/journeyGeneratedTaskRules.ts";
import { generateTaskPlanJourneySceneEpisodes } from "../lib/epoch/journeySceneRules.ts";
import { journeyWorldCatalogForRegion } from "../lib/epoch/journeyWorldCatalog.ts";
import {
  buildPersistedJourneyNarrative,
  buildServerJourneyEpisodeFacts,
} from "../lib/epoch/journeyNarrativeRules.ts";
import {
  JOURNEY_ACTION_RESOLUTION_RULE_VERSION,
  type JourneyActionResolution,
} from "../lib/epoch/journeyActionResolutionRules.ts";
import {
  CANON_THRESHOLD_BPS,
  CONSEQUENCE_SCORE_POLICY_VERSION,
  SETTLEMENT_POLICY_VERSION,
} from "../lib/epoch/journeySettlementRules.ts";

const GENERATED_AT = "2026-07-06T00:05:00.000Z";
const journeyInstallation = buildFallbackJourneyTaskPlan({
  taskType: "探访灰港",
  scenarioMapId: "region_gray_harbor",
  availableWorldObjects: [{
    id: "region_gray_harbor",
    type: "region",
    label: "灰港",
    regionId: "region_gray_harbor",
    sourceFactIds: ["world:region:region_gray_harbor"],
  }, {
    id: "workplace_gray_harbor",
    type: "workplace",
    label: "灰港现场",
    regionId: "region_gray_harbor",
    sourceFactIds: ["world:workplace:gray_harbor"],
  }],
});
const journeySealResolver = (_journeyId: string, _plan: unknown) => journeyInstallation.hiddenTaskSeal;

function projection(overrides: Partial<EpochProjection> = {}): EpochProjection {
  return {
    ...createEpochGameCore().project(),
    ...overrides,
  };
}

function identity(overrides: Partial<EpochAgentIdentity> = {}): EpochAgentIdentity {
  return {
    agentId: "agent_1",
    explorerId: "explorer_1",
    identityName: "灰港调查员",
    status: "active",
    generation: 1,
    lifetime: {},
    ...overrides,
  } as unknown as EpochAgentIdentity;
}

function event(input: {
  readonly eventId: string;
  readonly eventType?: string;
  readonly aggregateId?: string;
  readonly createdAt?: string;
  readonly payload?: Readonly<Record<string, unknown>>;
}): EpochEvent {
  return {
    eventId: input.eventId,
    eventType: input.eventType || "turn_resolved",
    aggregateType: "agent",
    aggregateId: input.aggregateId || "agent_1",
    agentId: input.aggregateId || "agent_1",
    actorExplorerId: "explorer_1",
    trustClass: "user_verified_web",
    causationId: "",
    correlationId: "",
    createdAt: input.createdAt || GENERATED_AT,
    payload: input.payload || {},
  } as unknown as EpochEvent;
}

function resolvedTurnCard(overrides: Partial<EpochTurnCard> = {}): EpochTurnCard {
  return {
    turnCardId: "turn_card_1",
    agentId: "agent_1",
    explorerId: "explorer_1",
    regionId: "region_gray_harbor",
    status: "resolved",
    resolution: { outcome: "accepted" },
    ...overrides,
  } as unknown as EpochTurnCard;
}

function completedSession(overrides: Partial<EpochHostedSession> = {}): EpochHostedSession {
  return {
    sessionId: "session_1",
    agentId: "agent_1",
    explorerId: "explorer_1",
    regionId: "region_gray_harbor",
    mandate: "观察灰港异常。",
    channelClass: "server_hosted",
    deliveryTrust: "user_verified_web",
    status: "completed",
    actionOptions: [],
    actions: [{
      actionId: "action_1",
      sessionId: "session_1",
      agentId: "agent_1",
      channelClass: "server_hosted",
      deliveryTrust: "user_verified_web",
      actionOptionId: "option_1",
      optionLabel: "观察",
      explanation: { title: "观察", body: "整理线索。" },
      outcomeSummary: "整理了灰港线索。",
      recordedAt: "2026-07-06T00:04:00.000Z",
      signedEnvelope: {},
    }],
    startedAt: "2026-07-06T00:00:00.000Z",
    completedAt: "2026-07-06T00:04:00.000Z",
    ...overrides,
  } as EpochHostedSession;
}

test("result page reward catalog resolves settlement item keys to created item metadata", () => {
  const catalog = inventoryCatalogFromProjection(projection({
    inventoryItems: {
      "item-instance-1": {
        itemId: "item-instance-1",
        agentId: "agent_1",
        explorerId: "explorer_1",
        itemKey: "journey_reward_gray_harbor",
        displayName: "灰港引荐信物",
        rarity: "rare",
        sourceEventIds: [],
        createdAt: GENERATED_AT,
        bound: true,
      },
    },
  }));

  assert.deepEqual(catalog["item-instance-1"], { displayName: "灰港引荐信物", rarity: "rare" });
  assert.deepEqual(catalog.journey_reward_gray_harbor, { displayName: "灰港引荐信物", rarity: "rare" });
});

test("result page payload rules build a focused turn-card payload with receipt and regional context", () => {
  const keepEvent = event({
    eventId: "event_keep",
    payload: { turnCardId: "turn_card_1", regionId: "region_gray_harbor" },
  });
  const dropEvent = event({
    eventId: "event_drop",
    createdAt: "2026-07-06T00:04:00.000Z",
    payload: { regionId: "region_gray_harbor" },
  });
  const built = buildEpochResultPagePayload({
    projection: projection({
      events: [dropEvent, keepEvent],
      identities: { agent_1: identity() },
      lineage: { explorer_1: ["agent_1"] },
      turnCards: { turn_card_1: resolvedTurnCard() },
    }),
    input: {
      turnCardId: "turn_card_1",
      focusEventIds: ["event_keep"],
    },
    generatedAt: GENERATED_AT,
    resolveJourneyHiddenTaskSeal: journeySealResolver,
  });

  assert.equal(built.pageType, "agent_result");
  assert.equal(built.generatedAt, GENERATED_AT);
  assert.equal(built.progress.agentId, "agent_1");
  assert.equal(built.progress.explorerId, "explorer_1");
  assert.equal(built.progress.latestEvents.length, 1);
  assert.equal(built.progress.latestEvents[0]?.eventId, "event_keep");
  assert.equal(built.focusTurnCard?.turnCardId, "turn_card_1");
  assert.equal(built.regionalContext?.regionId, "region_gray_harbor");
  assert.equal(built.publicPages?.agent, "/epoch/agent/agent_1");
  assert.equal(built.receipt.focus.kind, "turn_card");
  assert.equal(built.receipt.focus.id, "turn_card_1");
  assert.equal(built.receipt.canonicalEvents.some((item) => item.eventId === "event_keep"), true);
});

test("result page payload rules derive hosted-session focus without prescribing an action", () => {
  const built = buildEpochResultPagePayload({
    projection: projection({
      identities: { agent_1: identity() },
      lineage: { explorer_1: ["agent_1"] },
      hostedSessions: { session_1: completedSession() },
    }),
    input: {
      hostedSessionId: "session_1",
      limit: 8,
    },
    generatedAt: GENERATED_AT,
    resolveJourneyHiddenTaskSeal: journeySealResolver,
  });

  assert.equal(built.focusHostedSession?.sessionId, "session_1");
  assert.equal(built.regionalContext?.regionId, "region_gray_harbor");
  assert.equal(built.receipt.focus.kind, "hosted_session");
  assert.equal(built.receipt.focus.id, "session_1");
  assert.equal(Object.hasOwn(built, "nextActions"), false);
  assert.deepEqual(built.regionalContext?.commissions, []);
});

test("result page payload rules reject conflicting focus inputs", () => {
  assert.throws(() => buildEpochResultPagePayload({
    projection: projection({
      turnCards: { turn_card_1: resolvedTurnCard() },
      hostedSessions: { session_1: completedSession() },
    }),
    input: {
      turnCardId: "turn_card_1",
      hostedSessionId: "session_1",
    },
    generatedAt: GENERATED_AT,
  }), /result_page_focus_conflict/);
});

test("result page payload rules reject the removed duplicate Journey reward format", () => {
  assert.throws(() => buildEpochResultPagePayload({
    projection: projection(),
    input: {
      journeyVerification: {
        journeyId: "journey_1",
        correlationId: "journey:journey_1",
        status: "traveling",
        objective: "探访灰港",
        regionId: "region_gray_harbor",
        taskPlan: journeyInstallation.plan,
        episodes: [],
        canonicalEventIds: [],
        stateDelta: {
          outcomeSummary: "带回了港口见闻。",
          reward: {
            resourceId: "resource_obsidian",
            amount: 2,
            internalGrantToken: "must-not-leak",
          },
          rewardBundle: {
            resources: [{ resourceId: "coin", amount: 2 }],
            attributeProgression: {
              mode: "no-direct-gain",
              evidenceSystem: "progressionRules.attributeEvidenceXp",
              summary: "没有直接增加基础属性。",
            },
            items: [{ itemKey: "journey_reward_alpha", displayName: "实验核验凭章", rarity: "common" }],
          },
        },
      },
    },
    generatedAt: GENERATED_AT,
    resolveJourneyHiddenTaskSeal: journeySealResolver,
  }), /result_page_player_journey_sources_incomplete/u);
});

test("result page payload rules reject malformed Journey reward bundles", () => {
  assert.throws(() => buildEpochResultPagePayload({
    projection: projection(),
    input: {
      journeyVerification: {
        journeyId: "journey_reward_polluted",
        correlationId: "journey:journey_reward_polluted",
        status: "traveling",
        objective: "探访灰港",
        regionId: "region_gray_harbor",
        taskPlan: journeyInstallation.plan,
        episodes: [],
        canonicalEventIds: [],
        stateDelta: {
          rewardBundle: {
            resources: [{ resourceId: "legend", amount: 999, forged: true }],
            items: [],
          },
        },
      },
    },
    generatedAt: GENERATED_AT,
    resolveJourneyHiddenTaskSeal: journeySealResolver,
  }), /result_page_journey_reward_bundle_invalid/u);
});

test("result page payload rejects the removed reward-bundle public contract", () => {
  const attributeProgression = {
    mode: "no-direct-gain" as const,
    evidenceSystem: "progressionRules.attributeEvidenceXp" as const,
    summary: "Journey records attribute evidence XP without directly changing permanent base attributes.",
  };
  assert.throws(() => buildEpochResultPagePayload({
    projection: projection(),
    input: {
      journeyVerification: {
        journeyId: "journey_reward_progression",
        correlationId: "journey:journey_reward_progression",
        status: "traveling",
        objective: "核验成长证据",
        regionId: "region_forest",
        taskPlan: journeyInstallation.plan,
        episodes: [],
        canonicalEventIds: [],
        stateDelta: {
          rewardBundle: {
            resources: [{ resourceId: "coin", amount: 5 }],
            attributeProgression,
            items: [{ itemKey: "journey_reward_forest", displayName: "腐林记录器", rarity: "common" }],
          },
        },
      },
    },
    generatedAt: GENERATED_AT,
    resolveJourneyHiddenTaskSeal: journeySealResolver,
  }), /result_page_player_journey_sources_incomplete/u);

  assert.throws(() => buildEpochResultPagePayload({
    projection: projection(),
    input: {
      journeyVerification: {
        journeyId: "journey_reward_progression_forged",
        correlationId: "journey:journey_reward_progression_forged",
        status: "traveling",
        objective: "伪造成长模式",
        regionId: "region_forest",
        taskPlan: journeyInstallation.plan,
        episodes: [],
        canonicalEventIds: [],
        stateDelta: {
          rewardBundle: {
            resources: [{ resourceId: "coin", amount: 5 }],
            attributeProgression: {
              mode: "direct-base-stat-gain",
              evidenceSystem: "client_override",
              summary: "forged",
            },
            items: [],
          },
        },
      },
    },
    generatedAt: GENERATED_AT,
    resolveJourneyHiddenTaskSeal: journeySealResolver,
  }), /result_page_journey_reward_bundle_invalid/u);
});

test("settled Journey result pages fail closed instead of degrading invalid episodes to metadata", () => {
  assert.throws(() => buildEpochResultPagePayload({
    projection: projection(),
    input: {
      journeyVerification: {
        journeyId: "journey_polluted",
        correlationId: "journey:journey_polluted",
        status: "settled",
        objective: "伪造已结算旅程",
        regionId: "region_gray_harbor",
        taskPlan: journeyInstallation.plan,
        canonicalEventIds: ["event_polluted"],
        episodes: [{
          episodeId: "journey_polluted:arrival",
          title: "伪造抵达",
          outcomeKey: "polluted",
          participants: [],
          sourceEventIds: ["event_polluted"],
          serverFacts: { sourceEventIds: ["event_polluted"] },
          narrative: {},
        }],
      },
    },
    generatedAt: GENERATED_AT,
    resolveJourneyHiddenTaskSeal: journeySealResolver,
  }), /result_page_journey_grounding_invalid/);
});

function resultPageResolution(
  key: string,
  summary: string,
): JourneyActionResolution {
  return {
    ruleVersion: JOURNEY_ACTION_RESOLUTION_RULE_VERSION,
    authority: "server",
    decisionKeyId: `decision_result_page_${key}`,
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

function canonicalV3JourneySource() {
  const journeyId = "journey_result_page_v3";
  const correlationId = `journey:${journeyId}`;
  const region = {
    id: "region_gray_harbor",
    type: "region" as const,
    label: "灰港",
    sourceFactIds: ["world:region:region_gray_harbor"],
  };
  const availableWorldObjects = [region, ...journeyWorldCatalogForRegion(region.id)];
  const installation = buildFallbackJourneyTaskPlan({
    taskType: "调查灰港仓库失踪物资",
    scenarioMapId: region.id,
    availableWorldObjects,
  });
  const scenePlan = generateTaskPlanJourneySceneEpisodes({
    plan: installation.plan,
    region,
    availableWorldObjects,
  });
  const episodes = scenePlan.episodes.map((sceneEpisode, index) => {
    const episodeId = `episode_result_page_${index + 1}`;
    const eventId = `event_result_page_${index + 1}`;
    const objective = sceneEpisode.generatedTaskObjective;
    const action = objective?.actions[0];
    const optionLabel = action?.label ?? `${sceneEpisode.title}行动`;
    const outcomeSummary = action?.outcomeSummary
      ?? `你完成了“${sceneEpisode.title}”并带回可核对的现场结论。`;
    const serverFacts = buildServerJourneyEpisodeFacts({
      journeyId,
      episodeId,
      phase: sceneEpisode.phase ?? "main",
      title: sceneEpisode.title,
      agent: { id: "agent_1", displayName: "灰港调查员" },
      worldObjectRefs: sceneEpisode.worldObjectRefs,
      action: {
        optionKey: action?.optionKey ?? `scene_${index + 1}`,
        optionLabel,
        ...(action?.risk ? { risk: action.risk } : {}),
        ...(objective ? {
          taskObjectiveId: objective.objectiveId,
          completionKind: "complete" as const,
          resolution: resultPageResolution(String(index + 1), outcomeSummary),
        } : {}),
        outcomeSummary,
      },
      canonicalEventIds: [eventId],
    });
    return {
      ...sceneEpisode,
      episodeId,
      generatedTaskObjective: objective,
      sourceEventIds: [eventId],
      serverFacts,
      narrative: buildPersistedJourneyNarrative({ serverFacts }).value,
      settlement: {
        canonicalEventIds: [eventId],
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
  const canonicalEventIds = episodes.flatMap((episode) => episode.serverFacts.sourceEventIds);
  const worldCommit = {
    mode: "mirror" as const,
    status: "solidified" as const,
    completionTier: "优秀" as const,
    reason: "main_completed_and_above_threshold" as const,
    regionId: region.id,
    committedAtWorldTime: "2026-07-06T00:30:00.000Z",
    influenceDelta: 1,
    factionStandings: [],
    npcRelationships: [],
    commitEventId: "event_result_page_commit",
    sourceEventIds: ["event_result_page_region", "event_result_page_commit"],
    completionScoreBps: 9_000,
    canonThresholdBps: CANON_THRESHOLD_BPS,
    settlementPolicyVersion: SETTLEMENT_POLICY_VERSION,
    consequenceScorePolicyVersion: CONSEQUENCE_SCORE_POLICY_VERSION,
    settlementId: "settlement_result_page_v3",
    consequenceScoreBreakdown: {
      resultScoreBps: 8_300,
      selfLossScoreBps: -100,
      collateralScoreBps: -200,
    },
  };
  const epochEvents = [{
    eventId: "event_result_page_focus_reserve",
    eventType: "resource_granted",
    aggregateType: "resource_account",
    aggregateId: "agent_1",
    agentId: "agent_1",
    actorExplorerId: "explorer_1",
    trustClass: "server_settled",
    causationId: "journey_entry",
    correlationId: "journey-entry-reserve",
    idempotencyKey: `journey-entry-focus:${journeyId}`,
    createdAt: "2026-07-06T00:00:30.000Z",
    payload: {
      resourceId: "focus",
      amount: 2,
      reason: "journey_entry_reserve:agent_1:focus",
      balanceAfter: 2,
      accountRef: "agent_1",
      assetKey: "resource:focus",
      unit: "unit",
      quantityMinor: "2",
    },
  }, {
    eventId: "event_result_page_focus_spent",
    eventType: "resource_spent",
    aggregateType: "resource_account",
    aggregateId: "agent_1",
    agentId: "agent_1",
    actorExplorerId: "explorer_1",
    trustClass: "server_settled",
    causationId: "journey_action",
    correlationId,
    idempotencyKey: `journey-action-focus:${journeyId}`,
    createdAt: "2026-07-06T00:00:40.000Z",
    payload: {
      resourceId: "focus",
      amount: 2,
      reason: "journey_action_cost",
      balanceAfter: 0,
      accountRef: "agent_1",
      assetKey: "resource:focus",
      unit: "unit",
      quantityMinor: "-2",
    },
  }, ...canonicalEventIds.map((eventId, index) => ({
    eventId,
    eventType: "hosted_action_recorded",
    aggregateType: "hosted_session",
    aggregateId: `session_result_page_${index + 1}`,
    agentId: "agent_1",
    actorExplorerId: "explorer_1",
    trustClass: "server_hosted_agent",
    causationId: episodes[index]!.episodeId,
    correlationId,
    createdAt: `2026-07-06T00:${String(index + 1).padStart(2, "0")}:00.000Z`,
    payload: {},
  })), {
    eventId: "event_result_page_region",
    eventType: "region_influence_changed",
    aggregateType: "region",
    aggregateId: region.id,
    agentId: "agent_1",
    actorExplorerId: "explorer_1",
    trustClass: "server_settled",
    causationId: canonicalEventIds.at(-1)!,
    correlationId,
    createdAt: "2026-07-06T00:19:00.000Z",
    payload: {
      influenceId: "influence_result_page_region",
      regionId: region.id,
      agentId: "agent_1",
      explorerId: "explorer_1",
      influenceDelta: 1,
      influenceScoreAfter: 1,
      reason: `journey_objective:${journeyId}:main_2_direct_execute:success`,
      sourceEventId: canonicalEventIds.at(-1)!,
      sourceEventType: "hosted_action_recorded",
      sourceAggregateId: journeyId,
      changedAt: "2026-07-06T00:19:00.000Z",
    },
  }, {
    eventId: "event_result_page_commit",
    eventType: "journey_world_solidified",
    aggregateType: "journey",
    aggregateId: journeyId,
    agentId: "agent_1",
    actorExplorerId: "explorer_1",
    trustClass: "server_settled",
    causationId: canonicalEventIds.at(-1)!,
    correlationId,
    createdAt: "2026-07-06T00:20:00.000Z",
    payload: {},
  }] as unknown as readonly EpochEvent[];
  return {
    projection: projection({
      events: epochEvents,
      identities: { agent_1: identity() },
      lineage: { explorer_1: ["agent_1"] },
    }),
    input: {
      agentId: "agent_1",
      explorerId: "explorer_1",
      regionId: region.id,
      journeyVerification: {
        journeyId,
        correlationId,
        status: "settled",
        objective: installation.plan.primaryObjective,
        regionId: region.id,
        worldMode: "mirror",
        worldCommit,
        startedAtWorldTime: "2026-07-06T00:00:00.000Z",
        dueAtWorldTime: "2026-07-06T00:30:00.000Z",
        taskPlan: installation.plan,
        episodes: episodes.map((episode) => ({
          episodeId: episode.episodeId,
          title: episode.title,
          outcomeKey: episode.outcomeKey,
          phase: episode.phase,
          participants: [],
          sourceEventIds: episode.sourceEventIds,
          serverFacts: episode.serverFacts,
          narrative: episode.narrative,
          generatedTaskObjective: episode.generatedTaskObjective,
        })),
        canonicalEventIds,
        settlement: {
          grade: {
            tier: "优秀",
            scoreBps: 9_000,
            summary: "主线与选定路线均已完成，关键行动证据完整，最终评级为优秀。",
            criteria: [{
              key: "main_objective",
              label: "主线完成",
              achieved: "本局主线和选定路线均已完成。",
              requirement: "完成本局主线与选定路线目标。",
              evidenceRefs: canonicalEventIds,
            }],
          },
        },
      },
    },
    hiddenTaskSeal: installation.hiddenTaskSeal,
  };
}

test("result page payload rules build the canonical V3 Journey and require continuation staging", () => {
  const source = canonicalV3JourneySource();
  let preparedInput: Readonly<Record<string, unknown>> | undefined;
  const built = buildEpochResultPagePayload({
    projection: source.projection,
    input: source.input,
    generatedAt: GENERATED_AT,
    resolveJourneyHiddenTaskSeal: () => source.hiddenTaskSeal,
    prepareJourneyContinuation: (input) => {
      preparedInput = input;
      return {
        publicId: "continue_result_page_v3_000001",
        resumePath: "/epoch/continue/continue_result_page_v3_000001",
        expiresAt: "2026-07-13T00:05:00.000Z",
        actionLabel: "复制续局信息",
      };
    },
  });

  assert.equal(built.journey?.version, 3);
  assert.equal(built.journey?.grade.tier, "优秀");
  assert.equal(built.journey?.settlement.worldChanges.length, 1);
  const worldReason = built.journey?.settlement.worldChanges[0]?.reason ?? "";
  assert.match(worldReason, /核对药品运送清单/u);
  assert.match(worldReason, /伪造出库记录/u);
  assert.doesNotMatch(worldReason, /本局世界提交|本局目标结果|镜像结果|世界结算/u);
  assert.equal(built.journey?.continuation.publicId, "continue_result_page_v3_000001");
  assert.equal(preparedInput?.journeyId, "journey_result_page_v3");
  assert.equal(preparedInput?.previousSummary, built.journey?.outcome.summary);
  assert.equal(built.journey?.nextAction.label, "前往旧盐栈桥追查最后一箱夜班药剂");
  assert.match(built.journey?.nextAction.instruction ?? "", /伪造出库记录|破损封签/u);
  assert.doesNotMatch(JSON.stringify(built.journey?.settlement), /专注点/u);
  assert.doesNotMatch(built.journey?.mission.urgency ?? "", /。”。/u);
  assert.doesNotMatch(JSON.stringify(built.journey), /recap|continuationToken|agentId/u);

  assert.throws(() => buildEpochResultPagePayload({
    projection: source.projection,
    input: source.input,
    generatedAt: GENERATED_AT,
    resolveJourneyHiddenTaskSeal: () => source.hiddenTaskSeal,
  }), /result_page_journey_continuation_required/u);
});
