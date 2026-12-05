import assert from "node:assert/strict";
import test from "node:test";

import {
  JOURNEY_ACTION_RESOLUTION_RULE_VERSION,
  type JourneyActionResolution,
} from "../lib/epoch/journeyActionResolutionRules.ts";
import { buildFallbackJourneyTaskPlan } from "../lib/epoch/journeyGeneratedTaskRules.ts";
import * as playerJourneyViewModule from "../lib/epoch/playerJourneyView.ts";
import type {
  BuildPlayerJourneyViewInput,
  PlayerJourneyEpisode,
} from "../lib/epoch/playerJourneyView.ts";
import { journeyResultMaxFixture } from "./fixtures/journeyResultMaxFixture.ts";

const { buildPlayerJourneyView } = playerJourneyViewModule;

const RESOLUTION_FACTORS = {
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
} as const;

function resolution(
  key: string,
  summary: string,
  completionKind: "complete" | "failed" = "complete",
): JourneyActionResolution {
  return {
    ruleVersion: JOURNEY_ACTION_RESOLUTION_RULE_VERSION,
    authority: "server",
    decisionKeyId: `decision_${key}`,
    inputHash: `sha256:${(key === "choice" ? "c" : "d").repeat(64)}`,
    outcome: completionKind === "complete" ? "success" : "failure",
    completionKind,
    score: completionKind === "complete" ? 80 : 20,
    difficulty: 50,
    margin: completionKind === "complete" ? 30 : -30,
    factors: RESOLUTION_FACTORS,
    summary,
  };
}

function canonicalEpisode(input: {
  readonly episodeId: string;
  readonly phase: "arrival" | "main" | "side" | "return";
  readonly title: string;
  readonly outcomeSummary: string;
  readonly selectedAction?: {
    readonly optionKey: string;
    readonly label: string;
    readonly risk: "low" | "medium" | "high";
    readonly taskObjectiveId: string;
    readonly resolution: JourneyActionResolution;
  };
}): PlayerJourneyEpisode {
  const eventId = `event_${input.episodeId}`;
  return {
    episodeId: input.episodeId,
    serverFacts: {
      journeyId: "journey_1",
      episodeId: input.episodeId,
      allowedEntities: [],
      confirmedFacts: [{
        factId: `fact_${input.episodeId}`,
        text: input.outcomeSummary,
        entityIds: [],
        sourceEventIds: [eventId],
      }],
      rumors: [],
      stateChanges: [],
      sourceEventIds: [eventId],
      verification: {
        url: `/epoch/journey/journey_1#episode-${input.episodeId}`,
        journeyId: "journey_1",
        episodeId: input.episodeId,
        fragment: `episode-${input.episodeId}`,
      },
      storyBeat: {
        phase: input.phase,
        sceneTitle: input.title,
        selectedAction: input.selectedAction
          ? {
              optionKey: input.selectedAction.optionKey,
              label: input.selectedAction.label,
              risk: input.selectedAction.risk,
              taskObjectiveId: input.selectedAction.taskObjectiveId,
              completionKind: input.selectedAction.resolution.completionKind,
              resolution: input.selectedAction.resolution,
            }
          : { label: input.title },
        outcomeSummary: input.outcomeSummary,
      },
    },
  };
}

function input(): BuildPlayerJourneyViewInput {
  const installation = buildFallbackJourneyTaskPlan({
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
  const taskPlan = installation.plan;
  const choiceObjective = taskPlan.objectives.find((objective) => objective.kind === "choice")!;
  const choiceAction = choiceObjective.actions[0]!;
  const route = taskPlan.routes.find((candidate) => candidate.routeId === choiceAction.selectsRouteId)!;
  const routeObjective = taskPlan.objectives.find((objective) => route.objectiveIds.includes(objective.objectiveId))!;
  const routeAction = routeObjective.actions[0]!;
  return {
    identity: { agentId: "agent_1", displayName: "灰港调查员" },
    journeyId: "journey_1",
    taskPlan,
    episodes: [canonicalEpisode({
      episodeId: "arrival",
      phase: "arrival",
      title: "抵达灰港",
      outcomeSummary: "你赶到码头，发现联络人正在等候。",
    }), canonicalEpisode({
      episodeId: "choice",
      phase: "main",
      title: choiceObjective.title,
      outcomeSummary: "你核对旧仓库的潮汐记录，确认失踪药单经由北侧货道转运。",
      selectedAction: {
        optionKey: choiceAction.optionKey,
        label: choiceAction.label,
        risk: choiceAction.risk,
        taskObjectiveId: choiceObjective.objectiveId,
        resolution: resolution(
          "choice",
          "你核对旧仓库的潮汐记录，确认失踪药单经由北侧货道转运。",
        ),
      },
    }), canonicalEpisode({
      episodeId: "route",
      phase: "main",
      title: routeObjective.title,
      outcomeSummary: "你沿北侧货道找到封蜡碎片，并取得可交给联络人的实物证据。",
      selectedAction: {
        optionKey: routeAction.optionKey,
        label: routeAction.label,
        risk: routeAction.risk,
        taskObjectiveId: routeObjective.objectiveId,
        resolution: resolution(
          "route",
          "你沿北侧货道找到封蜡碎片，并取得可交给联络人的实物证据。",
        ),
      },
    }), canonicalEpisode({
      episodeId: "return",
      phase: "return",
      title: "返回灰港",
      outcomeSummary: "联络人收下证据，灰港的局势开始转向。",
    })],
    canonicalSettlement: {
      journeyId: "journey_1",
      grade: {
        tier: "优秀",
        scoreBps: 8_000,
        summary: "主线和适用路线均已完成，证据完整，最终评级为优秀。",
        criteria: [{
          key: "main_objective",
          label: "主线完成",
          achieved: "主线目标已经完成。",
          requirement: "完成本局主线目标。",
          evidenceRefs: ["evidence:episode:return"],
        }, {
          key: "execution_quality",
          label: "执行质量",
          achieved: "关键行动均有完整结果。",
          requirement: "关键行动结果证据完整。",
          evidenceRefs: ["evidence:episode:choice", "evidence:episode:route"],
        }],
      },
    },
    worldCommit: {
      mode: "mirror",
      status: "solidified",
      completionTier: "优秀",
      reason: "main_completed_and_above_threshold",
      regionId: "region_gray_harbor",
      committedAtWorldTime: "2026-08-02T00:00:00.000Z",
      influenceDelta: 1,
      factionStandings: [{ factionId: "gray_watch", routeId: route.routeId, standingDelta: 2, standingAfter: 4 }],
      npcRelationships: [{
        npcId: "npc_1",
        displayName: "林舟",
        bondId: "bond_1",
        scoreDelta: 1,
        scoreAfter: 3,
        memoryId: "memory_1",
      }],
      commitEventId: "event_commit_1",
      sourceEventIds: ["event_commit_1"],
      completionScoreBps: 8_000,
      canonThresholdBps: 6_500,
      settlementPolicyVersion: 1,
      consequenceScorePolicyVersion: 1,
      settlementId: "settlement_1",
      consequenceScoreBreakdown: { resultScoreBps: 8_500, selfLossScoreBps: -200, collateralScoreBps: -300 },
    },
    attributionLedger: {
      before: {
        resource: { aether: 4, coin: 5 },
        item: { gray_harbor_token: 0 },
        progression: {},
        world: { npc_lin_zhou: 2, gray_watch: 2, region_gray_harbor: 3 },
      },
      after: {
        resource: { aether: 7, coin: 7 },
        item: { gray_harbor_token: 1 },
        progression: {},
        world: { npc_lin_zhou: 3, gray_watch: 4, region_gray_harbor: 4 },
      },
      changes: [{
        eventId: "evidence:settlement:aether",
        category: "resource",
        objectId: "aether",
        label: "灵质",
        delta: 3,
        reason: "完成本局任务后获得的规范结算。",
      }, {
        eventId: "evidence:settlement:coin",
        category: "resource",
        objectId: "coin",
        label: "钱币",
        delta: 2,
        reason: "联络人支付的任务报酬已经入账。",
      }, {
        eventId: "evidence:settlement:item",
        category: "item",
        objectId: "gray_harbor_token",
        label: "灰港引荐信物",
        delta: 1,
        reason: "灰港守望认可本局提交的证据。",
      }, {
        eventId: "event_commit_1",
        category: "world",
        objectId: "npc_lin_zhou",
        label: "林舟的信任",
        delta: 1,
        reason: "你按约定带回了可核对的证据。",
        worldKind: "npc",
      }, {
        eventId: "event_commit_1",
        category: "world",
        objectId: "gray_watch",
        label: "灰港守望",
        delta: 2,
        reason: "守望确认本局路线推动了调查。",
        worldKind: "faction",
      }, {
        eventId: "event_commit_1",
        category: "world",
        objectId: "region_gray_harbor",
        label: "灰港",
        delta: 1,
        reason: "任务结果已经固化到灰港局势。",
        worldKind: "region",
      }],
      sourceEventIds: [
        "evidence:settlement:aether",
        "evidence:settlement:coin",
        "evidence:settlement:item",
        "event_commit_1",
      ],
    },
    nextAction: {
      label: "追查灰港后续线索",
      instruction: "带着这次结论继续追查灰港局势的下一步变化。",
    },
    continuation: {
      publicId: "continue_journey_test_00000001",
      resumePath: "/epoch/continue/continue_journey_test_00000001",
      expiresAt: "2026-08-10T00:00:00.000Z",
      actionLabel: "复制续局信息",
    },
  };
}

test("buildPlayerJourneyView produces one public V3 settlement without duplicate causal beats", () => {
  const view = buildPlayerJourneyView(input());
  assert.equal(view.version, 3);
  assert.equal(view.narrativeBeats.length, 3);
  assert.deepEqual(view.narrativeBeats.map((item) => item.kind), ["setup", "decision", "resolution"]);
  assert.equal(view.grade.tier, "优秀");
  assert.deepEqual(view.settlement.resourceChanges.map((line) => line.label), ["灵质", "钱币"]);
  assert.deepEqual(view.settlement.worldChanges.map((change) => change.kind), ["region", "faction", "npc"]);
  assert.equal(view.continuation.actionLabel, "复制续局信息");
  assert.equal(JSON.stringify(view).includes("agent_1"), false);
  assert.equal(JSON.stringify(view).includes("continuationToken"), false);
});

test("buildPlayerJourneyView uses the completed mission result instead of return travel", () => {
  const concrete = input();
  concrete.episodes = concrete.episodes.map((episode) => {
    const beat = episode.serverFacts.storyBeat!;
    if (beat.phase !== "return") return episode;
    return {
      ...episode,
      serverFacts: {
        ...episode.serverFacts,
        storyBeat: {
          ...beat,
          outcomeSummary: "身份沿已经确认的路线离开灰港，带着本局结算结果返程。",
        },
      },
    };
  });

  const view = buildPlayerJourneyView(concrete);
  const resolutionBeat = view.narrativeBeats.find((beat) => beat.kind === "resolution");
  assert.match(view.outcome.summary, /封蜡碎片/u);
  assert.doesNotMatch(view.outcome.summary, /离开灰港|返程/u);
  assert.match(resolutionBeat?.observedConsequence ?? "", /封蜡碎片/u);
  assert.doesNotMatch(JSON.stringify(view.narrativeBeats), /你选择“选择/u);
});

test("buildPlayerJourneyView keeps both the core finding and the final verification in the outcome", () => {
  const concrete = input();
  const choiceEpisode = concrete.episodes.find((episode) =>
    episode.serverFacts.storyBeat?.selectedAction.taskObjectiveId
      === concrete.taskPlan.objectives.find((objective) => objective.kind === "choice")?.objectiveId)!;
  const choiceAction = concrete.taskPlan.objectives
    .find((objective) => objective.kind === "choice")?.actions
    .find((action) => action.optionKey === choiceEpisode.serverFacts.storyBeat?.selectedAction.optionKey)!;
  const route = concrete.taskPlan.routes.find((candidate) =>
    candidate.routeId === choiceAction.selectsRouteId)!;
  const existingObjectiveId = concrete.episodes
    .find((episode) => episode.serverFacts.storyBeat?.phase === "main"
      && episode !== choiceEpisode)?.serverFacts.storyBeat?.selectedAction.taskObjectiveId;
  const finalObjective = concrete.taskPlan.objectives.find((objective) =>
    route.objectiveIds.includes(objective.objectiveId)
      && objective.objectiveId !== existingObjectiveId)!;
  const finalAction = finalObjective.actions[0]!;
  const finalEpisode = canonicalEpisode({
    episodeId: "route-final",
    phase: "main",
    title: finalObjective.title,
    outcomeSummary: "你对照仓单和封签，确认两箱药剂还在北侧货道，最后一箱被运往旧盐栈桥。",
    selectedAction: {
      optionKey: finalAction.optionKey,
      label: finalAction.label,
      risk: finalAction.risk,
      taskObjectiveId: finalObjective.objectiveId,
      resolution: resolution(
        "route-final",
        "你对照仓单和封签，确认两箱药剂还在北侧货道，最后一箱被运往旧盐栈桥。",
      ),
    },
  });
  concrete.episodes = [
    ...concrete.episodes.slice(0, -1),
    finalEpisode,
    concrete.episodes.at(-1)!,
  ];

  const view = buildPlayerJourneyView(concrete);
  assert.match(view.outcome.summary, /封蜡碎片/u);
  assert.match(view.outcome.summary, /最后一箱被运往旧盐栈桥/u);
  const visibleNarrative = JSON.stringify(view.narrativeBeats);
  assert.match(visibleNarrative, /你完成了这项操作：/u);
  assert.doesNotMatch(visibleNarrative, /若未完成.*如果没有|你完成了“/u);
});

test("buildPlayerJourneyView omits zero-delta progression bookkeeping", () => {
  const zeroDelta = input();
  zeroDelta.attributionLedger = {
    ...zeroDelta.attributionLedger,
    before: {
      ...zeroDelta.attributionLedger.before,
      progression: { identity_viability: 10_000 },
    },
    after: {
      ...zeroDelta.attributionLedger.after,
      progression: { identity_viability: 10_000 },
    },
    changes: [...zeroDelta.attributionLedger.changes, {
      eventId: "evidence:settlement:identity-viability",
      category: "progression",
      objectId: "identity_viability",
      label: "身份延续状态",
      delta: 0,
      reason: "本局结算更新了身份延续状态。",
    }],
    sourceEventIds: [
      ...zeroDelta.attributionLedger.sourceEventIds,
      "evidence:settlement:identity-viability",
    ],
  };

  const view = buildPlayerJourneyView(zeroDelta);
  assert.deepEqual(view.settlement.progressionChanges, []);
  assert.doesNotMatch(JSON.stringify(view.settlement), /身份延续状态/u);
});

test("buildPlayerJourneyView omits entry reserves that were fully spent in the same journey", () => {
  const balanced = input();
  balanced.attributionLedger = {
    ...balanced.attributionLedger,
    before: {
      ...balanced.attributionLedger.before,
      resource: { ...balanced.attributionLedger.before.resource, focus: 0 },
    },
    after: {
      ...balanced.attributionLedger.after,
      resource: { ...balanced.attributionLedger.after.resource, focus: 0 },
    },
    changes: [...balanced.attributionLedger.changes, {
      eventId: "event_focus_reserve",
      category: "resource",
      objectId: "focus",
      label: "专注点",
      delta: 2,
      reason: "进入任务时补充了专注点，供你完成本次行动。",
    }, {
      eventId: "event_focus_spent",
      category: "resource",
      objectId: "focus",
      label: "专注点",
      delta: -2,
      reason: "核对仓单和封签时消耗了专注点。",
    }],
    sourceEventIds: [
      ...balanced.attributionLedger.sourceEventIds,
      "event_focus_reserve",
      "event_focus_spent",
    ],
  };

  const view = buildPlayerJourneyView(balanced);
  assert.doesNotMatch(JSON.stringify(view.settlement), /专注点/u);
});

test("buildPlayerJourneyView rejects conflicting grades and unrealized choices", () => {
  const gradeConflict = input();
  gradeConflict.worldCommit = { ...gradeConflict.worldCommit, completionTier: "良好" };
  assert.throws(() => buildPlayerJourneyView(gradeConflict), /player_journey_view_grade_conflict/);

  const unrealized = input();
  unrealized.episodes = unrealized.episodes.filter((episode) => {
    const selected = episode.serverFacts.storyBeat?.selectedAction;
    return episode.serverFacts.storyBeat?.phase !== "main" || !selected?.taskObjectiveId
      || selected.taskObjectiveId === unrealized.taskPlan.objectives.find((objective) =>
        objective.kind === "choice")?.objectiveId;
  });
  assert.throws(() => buildPlayerJourneyView(unrealized), /player_journey_view_choice_route_not_realized/);
});

test("buildPlayerJourneyView rejects an invalid V3 continuation path", () => {
  const invalid = input();
  invalid.continuation = {
    ...invalid.continuation,
    resumePath: "/epoch/continue/a-different-public-id",
  };
  assert.throws(() => buildPlayerJourneyView(invalid), /player_journey_view_continuation_resume_path_invalid/);
});

test("maximum Journey result fixture pins the audited content boundary", () => {
  const { auditSource, technicalEvidence, view } = journeyResultMaxFixture;
  const ledgerLines = [
    ...view.settlement.resourceChanges,
    ...view.settlement.itemChanges,
    ...view.settlement.progressionChanges,
    ...view.settlement.worldChanges,
  ];

  assert.equal(view.version, 3);
  assert.equal(view.narrativeBeats.length, 4);
  assert.equal(ledgerLines.length, 8);
  assert.equal(view.mission.title.length > 24, true);
  assert.equal(auditSource.internalEventType, "information_acquisition");
  assert.equal(technicalEvidence.eventType, "information_acquisition");
  assert.equal(view.continuation.actionLabel, "复制续局信息");
  assert.equal(view.nextAction.instruction.length > 0, true);
  ledgerLines.forEach((line) => assert.equal(line.before + line.delta, line.after));
});

test("buildPlayerJourneyView emits the required V3 public result fields", () => {
  const view = buildPlayerJourneyView(input()) as unknown as {
    readonly version: number;
    readonly outcome?: unknown;
    readonly narrativeBeats?: readonly unknown[];
    readonly grade?: unknown;
    readonly settlement?: unknown;
    readonly continuation?: unknown;
  };

  assert.equal(view.version, 3);
  assert.ok(view.outcome);
  assert.ok(view.narrativeBeats);
  assert.ok(view.grade);
  assert.ok(view.settlement);
  assert.ok(view.continuation);
});

test("buildPlayerJourneyView emits three to four evidence-backed causal beats", () => {
  const view = buildPlayerJourneyView(input()) as unknown as {
    readonly narrativeBeats?: readonly {
      readonly kind?: unknown;
      readonly observedConsequence?: unknown;
      readonly whyItMatters?: unknown;
      readonly evidenceRefs?: readonly unknown[];
    }[];
  };
  const beats = view.narrativeBeats;

  assert.ok(beats);
  assert.equal(beats.length >= 3 && beats.length <= 4, true);
  beats.forEach((beat) => {
    assert.equal(typeof beat.kind, "string");
    assert.equal(typeof beat.observedConsequence, "string");
    assert.equal(typeof beat.whyItMatters, "string");
    assert.equal(Boolean(beat.evidenceRefs?.length), true);
  });
  const decision = beats.find((beat) => beat.kind === "decision");
  const resolutionBeat = beats.find((beat) => beat.kind === "resolution");
  assert.equal(decision?.evidenceRefs?.includes("decision_choice"), true);
  assert.equal(decision?.evidenceRefs?.some((ref) => String(ref).startsWith("sha256:")), true);
  assert.equal(resolutionBeat?.evidenceRefs?.includes("event_commit_1"), true);
  assert.equal(resolutionBeat?.evidenceRefs?.includes("settlement_1"), true);
});

test("buildPlayerJourneyView rejects duplicated and fragmentary causal prose", () => {
  const duplicated = input();
  const duplicateSentence = "联络人核对封蜡碎片后，确认这条货运路线曾经运送失踪药单。";
  duplicated.episodes = duplicated.episodes.map((episode) => {
    const beat = episode.serverFacts.storyBeat!;
    const resolution = beat.selectedAction.resolution;
    return {
      ...episode,
      serverFacts: {
        ...episode.serverFacts,
        storyBeat: {
          ...beat,
          selectedAction: {
            ...beat.selectedAction,
            ...(resolution ? { resolution: { ...resolution, summary: duplicateSentence } } : {}),
          },
          outcomeSummary: duplicateSentence,
        },
      },
    };
  });
  assert.throws(
    () => buildPlayerJourneyView(duplicated),
    /player_journey_view_narrative_content_duplicate/,
  );

  const fragment = input();
  fragment.episodes = fragment.episodes.map((episode, index) => {
    if (index !== 1) return episode;
    const beat = episode.serverFacts.storyBeat!;
    return {
      ...episode,
      serverFacts: {
        ...episode.serverFacts,
        storyBeat: {
          ...beat,
          selectedAction: {
            ...beat.selectedAction,
            resolution: { ...beat.selectedAction.resolution!, summary: "局势转折" },
          },
        },
      },
    };
  });
  assert.throws(
    () => buildPlayerJourneyView(fragment),
    /player_journey_view_narrative_content_fragment/,
  );
});

test("buildPlayerJourneyView rejects vague outcomes and action episodes without server resolution", () => {
  const vague = input();
  vague.episodes = vague.episodes.map((episode, index) => {
    if (index !== 1) return episode;
    const beat = episode.serverFacts.storyBeat!;
    return {
      ...episode,
      serverFacts: {
        ...episode.serverFacts,
        storyBeat: {
          ...beat,
          selectedAction: {
            ...beat.selectedAction,
            resolution: {
              ...beat.selectedAction.resolution!,
              summary: "你做出了关键选择，现场局势随之改变。",
            },
          },
        },
      },
    };
  });
  assert.throws(
    () => buildPlayerJourneyView(vague),
    /player_journey_view_narrative_content_vague/,
  );

  const unsigned = input();
  unsigned.episodes = unsigned.episodes.map((episode, index) => {
    if (index !== 1) return episode;
    const beat = episode.serverFacts.storyBeat!;
    const { resolution: _resolution, ...selectedAction } = beat.selectedAction;
    return {
      ...episode,
      serverFacts: {
        ...episode.serverFacts,
        storyBeat: { ...beat, selectedAction },
      },
    };
  });
  assert.throws(
    () => buildPlayerJourneyView(unsigned),
    /player_journey_view_choice_episode_resolution_missing/,
  );
});

test("buildPlayerJourneyView rejects episode binding drift and missing solidified commit evidence", () => {
  const wrongJourney = input();
  wrongJourney.episodes = wrongJourney.episodes.map((episode, index) => index === 0
    ? {
        ...episode,
        serverFacts: { ...episode.serverFacts, journeyId: "journey_other" },
      }
    : episode);
  assert.throws(
    () => buildPlayerJourneyView(wrongJourney),
    /player_journey_view_episode_0_binding_invalid/,
  );

  const missingCommit = input();
  const { commitEventId: _commitEventId, ...worldCommit } = missingCommit.worldCommit;
  missingCommit.worldCommit = worldCommit;
  assert.throws(
    () => buildPlayerJourneyView(missingCommit),
    /player_journey_view_world_commit_event_missing/,
  );
});

test("buildPlayerJourneyView fails closed when a public vocabulary mapping is missing", () => {
  const unmapped = input();
  unmapped.worldCommit = {
    ...unmapped.worldCommit,
    regionId: "region_unmapped_fixture",
    influenceDelta: 1,
  };

  assert.throws(
    () => buildPlayerJourneyView(unmapped),
    /player_journey_view_public_vocabulary_missing:region:region_unmapped_fixture/,
  );
});

test("V3 validation rejects V2 fields instead of publishing a legacy result", () => {
  const moduleWithValidator = playerJourneyViewModule as unknown as {
    readonly assertPlayerJourneyView?: (value: unknown) => unknown;
  };
  assert.equal(typeof moduleWithValidator.assertPlayerJourneyView, "function");
  const oldView = {
    version: 2,
    journeyId: "journey_old_v2",
    identity: { agentId: "agent_old_v2", displayName: "旧身份" },
    recap: [],
    decisiveChoice: {},
    resolution: { grade: "优秀" },
    nextAction: { continuationToken: "jct.old" },
  };
  assert.throws(
    () => moduleWithValidator.assertPlayerJourneyView?.(oldView),
    /player_journey_view_(?:version_unsupported|legacy_field)/,
  );
});
