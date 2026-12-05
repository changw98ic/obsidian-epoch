import assert from "node:assert/strict";
import test from "node:test";
import { renderJourneyResultHtml } from "../lib/epoch/journeyResultHtml.ts";
import {
  JOURNEY_CONTRACT_SCHEMA_VERSION,
  type JourneyMainMission,
  type JourneyMainProgress,
  type JourneyMatchResult,
  type JourneySettlement,
  type JourneyStoryBeat,
} from "../lib/epoch/journeyMatchContracts.ts";

const location = {
  locationId: "loc.grey-harbor",
  name: "灰港旧码头",
  regionId: "region.grey-harbor",
  kind: "settlement" as const,
  historicalDescription: "历史镜像中的旧码头，潮汐退去后露出石阶。",
};

const mission: JourneyMainMission = {
  title: "护送潮汐档案",
  objective: "把档案送到旧灯塔",
  successCondition: "档案在旧灯塔被服务器确认接收",
  whyItMatters: "档案能阻止港口误判潮汐灾害",
  historicalSetting: "灰港潮汐灾害前的一个冬夜",
  startLocation: location,
  objectiveLocations: [location],
  requirements: [{
    requirementId: "req.deliver",
    title: "送达档案",
    objective: "抵达旧灯塔",
    successCondition: "灯塔守卫确认收件",
    status: "unfinished",
  }],
  branchGroups: [],
};

const progress: JourneyMainProgress = {
  completedRequirementCount: 1,
  totalRequirementCount: 1,
  percent: 100,
  completedRequirements: mission.requirements,
  currentRequirement: null,
  unfinishedRequirements: [],
  branchGroups: [],
};

function buildResult(overrides: {
  readonly story?: readonly JourneyStoryBeat[];
  readonly settlement?: JourneySettlement;
  readonly endReason?: JourneyMatchResult["endReason"];
  readonly endingDetails?: JourneyMatchResult["endingDetails"];
} = {}): JourneyMatchResult {
  return {
    schemaVersion: JOURNEY_CONTRACT_SCHEMA_VERSION,
    matchId: "match_html",
    publicResultId: "h".repeat(48),
    resultUrl: "/epoch/journey/result/h".repeat(1),
    endedAtRealTime: "2026-08-04T00:00:00.000Z",
    historicalMirrorTimeWindow: {
      startWorldTime: "winter-01",
      endWorldTime: "winter-31",
      worldSliceId: "slice_1",
    },
    mainMission: mission,
    endReason: "main_completed",
    endingDetails: {
      endReason: "main_completed",
      finalRequirementId: "req.deliver",
      completionEvidence: "守卫确认收件",
    },
    mainProgress: progress,
    identityOutcome: { state: "alive", explanation: "当前身份完成了本局主线。" },
    settlement: { lines: [] },
    worldChanges: { changed: false, entries: [], noChangeSummary: "历史镜像行动不会直接改写实时共享世界。" },
    evaluation: { summary: "主线要求组全部完成。", grade: "high" },
    extraObjectives: [],
    story: [],
    actionReview: [],
    ...overrides,
  };
}

test("player view renders the settlement ledger and ending status when story is empty", () => {
  const result = buildResult({
    story: [],
    settlement: {
      lines: [
        {
          category: "resource",
          label: "本局行动消耗：体力",
          before: 2,
          delta: -1,
          after: 1,
          reason: "服务器按风险规则核算了体力消耗。",
        },
        {
          category: "time",
          label: "本局行动消耗：游戏时间",
          before: 43200,
          delta: -3600,
          after: 39600,
          reason: "服务器按风险规则核算了游戏时间。",
        },
      ],
    },
  });
  const html = renderJourneyResultHtml(result, "player");
  assert.match(html, /本局行动消耗：体力/);
  assert.match(html, /本局行动消耗：游戏时间/);
  assert.match(html, /2 → 1/);
  assert.match(html, /43200 → 39600/);
  // ending status sentence is shown in player-readable wording
  assert.match(html, /这局任务完成了/);
  // the no-story fallback placeholder must NOT appear
  assert.doesNotMatch(html, /这局没有留下可展示的故事记录。/);
  // system terms from the settlement reason must NOT leak into the player view
  assert.doesNotMatch(html, /服务器/);
});

test("player view shows the no-change summary when the ledger is empty and there is no story", () => {
  const result = buildResult({
    story: [],
    settlement: { lines: [], noChangeSummary: "本局没有产生可结算的行动资源消耗。" },
  });
  const html = renderJourneyResultHtml(result, "player");
  assert.match(html, /本局没有产生可结算的行动资源消耗。/);
  assert.doesNotMatch(html, /这局没有留下可展示的故事记录。/);
  assert.match(html, /这局任务完成了/);
});

test("player view still renders story text when story beats are present", () => {
  const result = buildResult({
    story: [{ title: "对局故事", text: "你在灰港完成了一次护送。" }],
  });
  const html = renderJourneyResultHtml(result, "player");
  assert.match(html, /你在灰港完成了一次护送。/);
  // ledger must NOT appear when there is a story
  assert.doesNotMatch(html, /本局收获与消耗/);
});

test("player view uses player-readable ending wording for every terminal reason", () => {
  const cases: Array<{ readonly reason: JourneyMatchResult["endReason"]; readonly endingDetails: JourneyMatchResult["endingDetails"]; readonly needle: RegExp }> = [
    {
      reason: "main_completed",
      endingDetails: { endReason: "main_completed", finalRequirementId: "req.deliver", completionEvidence: "守卫确认收件" },
      needle: /这局任务完成了/,
    },
    {
      reason: "identity_killed",
      endingDetails: { endReason: "identity_killed", lethalCause: "服务器确认致命事件。", lastUnfinishedRequirement: "送达档案" },
      needle: /这局你没能活着离开/,
    },
    {
      reason: "main_blocked",
      endingDetails: {
        endReason: "main_blocked",
        blockingSourceEventId: "event-block",
        blockingFact: "所有合法路线已关闭。",
        firstUnreachableRequirement: "送达档案",
      },
      needle: /这局任务被迫中止/,
    },
    {
      reason: "timed_out",
      endingDetails: {
        endReason: "timed_out",
        dueAtRealTime: "2026-08-04T00:15:00.000Z",
        acceptedCutoff: "acceptedAtRealTime < dueAtRealTime" as const,
        unfinishedRequirement: "送达档案",
      },
      needle: /这局时间到了/,
    },
  ];
  for (const { reason, endingDetails, needle } of cases) {
    const html = renderJourneyResultHtml(buildResult({ story: [], endReason: reason, endingDetails }), "player");
    assert.match(html, needle, `reason ${reason} should render player-readable ending wording`);
  }
});
