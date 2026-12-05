import assert from "node:assert/strict";
import test from "node:test";

import * as settlementDecisionModule from "../lib/epoch/journeySettlementDecision.ts";
import type { SettlementTier } from "../lib/epoch/journeySettlementRules.ts";

interface JourneyGradeInput {
  readonly scoreBps: number;
  readonly executionQualityBps: number;
  readonly objectives: readonly {
    readonly objectiveId: string;
    readonly kind: "main" | "unlocked_main" | "side";
    readonly applicable: boolean;
    readonly completed: boolean;
    readonly evidenceRefs: readonly string[];
  }[];
  readonly actions: readonly {
    readonly actionId: string;
    readonly risk: "low" | "medium" | "high";
    readonly succeeded: boolean;
    readonly exceptionalSuccess: boolean;
    readonly evidenceRefs: readonly string[];
  }[];
  readonly majorWorldImpact?: {
    readonly achieved: boolean;
    readonly evidenceRefs: readonly string[];
  };
  readonly persistedTiers?: {
    readonly settlement?: SettlementTier;
    readonly worldCommit?: SettlementTier;
    readonly historicalResult?: SettlementTier;
  };
}

interface JourneyGradeResult {
  readonly tier: SettlementTier;
  readonly scoreBps: number;
  readonly summary: string;
  readonly criteria: readonly {
    readonly key: string;
    readonly label: string;
    readonly achieved: string;
    readonly requirement: string;
    readonly evidenceRefs: readonly string[];
  }[];
}

const gradeModule = settlementDecisionModule as unknown as {
  readonly deriveJourneyGrade?: (input: JourneyGradeInput) => JourneyGradeResult;
};

function baseInput(overrides: Partial<JourneyGradeInput> = {}): JourneyGradeInput {
  return {
    scoreBps: 9_600,
    executionQualityBps: 9_750,
    objectives: [{
      objectiveId: "objective_main",
      kind: "main",
      applicable: true,
      completed: true,
      evidenceRefs: ["evidence:objective:main"],
    }, {
      objectiveId: "objective_side",
      kind: "side",
      applicable: true,
      completed: true,
      evidenceRefs: ["evidence:objective:side"],
    }],
    actions: [{
      actionId: "action_primary",
      risk: "low",
      succeeded: true,
      exceptionalSuccess: true,
      evidenceRefs: ["evidence:action:primary"],
    }],
    majorWorldImpact: {
      achieved: false,
      evidenceRefs: [],
    },
    ...overrides,
  };
}

function derive(input: JourneyGradeInput): JourneyGradeResult {
  const deriveJourneyGrade = gradeModule.deriveJourneyGrade;
  if (!deriveJourneyGrade) {
    assert.fail("deriveJourneyGrade must be the single exported Journey grade adjudicator");
  }
  return deriveJourneyGrade(input);
}

function criterion(result: JourneyGradeResult, key: string) {
  const found = result.criteria.find((item) => item.key === key);
  assert.ok(found, `missing grade criterion: ${key}`);
  return found;
}

test("deriveJourneyGrade caps a pure low-risk route at 优秀", () => {
  const result = derive(baseInput());
  assert.equal(result.tier, "优秀");
  assert.equal(result.scoreBps, 9_600);
  assert.match(criterion(result, "astonishing_eligibility").achieved, /低风险|未满足/u);
});

test("deriveJourneyGrade awards 惊世 for complete evidence-backed medium/high-risk play", () => {
  const result = derive(baseInput({
    actions: [{
      actionId: "action_medium",
      risk: "medium",
      succeeded: true,
      exceptionalSuccess: true,
      evidenceRefs: ["evidence:action:medium"],
    }, {
      actionId: "action_high",
      risk: "high",
      succeeded: true,
      exceptionalSuccess: false,
      evidenceRefs: ["evidence:action:high"],
    }],
  }));

  assert.equal(result.tier, "惊世");
  assert.equal(criterion(result, "failed_actions").evidenceRefs.length, 2);
  assert.match(criterion(result, "execution_quality").achieved, /97\.50%/u);
});

test("deriveJourneyGrade explains the rating without internal scoring jargon", () => {
  const result = derive(baseInput({ scoreBps: 9_249, executionQualityBps: 6_786 }));
  const visibleText = [
    result.summary,
    ...result.criteria.flatMap((item) => [item.label, item.achieved, item.requirement]),
  ].join(" ");

  assert.match(visibleText, /92\.49%/u);
  assert.match(visibleText, /67\.86%/u);
  assert.doesNotMatch(
    visibleText,
    /服务器裁决|规范证据|规范世界变化|执行质量为 6786|证据完整度|惊世资格/u,
  );
});

test("deriveJourneyGrade allows a low-risk 惊世 result only with proven major world impact", () => {
  const result = derive(baseInput({
    majorWorldImpact: {
      achieved: true,
      evidenceRefs: ["evidence:world-impact:major"],
    },
  }));

  assert.equal(result.tier, "惊世");
  assert.deepEqual(
    criterion(result, "decisive_impact").evidenceRefs,
    ["evidence:world-impact:major"],
  );
});

test("deriveJourneyGrade withholds 惊世 when resolution evidence is missing", () => {
  const result = derive(baseInput({
    actions: [{
      actionId: "action_missing_evidence",
      risk: "high",
      succeeded: true,
      exceptionalSuccess: true,
      evidenceRefs: [],
    }],
  }));

  assert.equal(result.tier, "优秀");
  assert.match(criterion(result, "evidence_completeness").achieved, /缺少/u);
});

test("deriveJourneyGrade withholds 惊世 when any action failed", () => {
  const result = derive(baseInput({
    actions: [{
      actionId: "action_success",
      risk: "high",
      succeeded: true,
      exceptionalSuccess: true,
      evidenceRefs: ["evidence:action:success"],
    }, {
      actionId: "action_failed",
      risk: "medium",
      succeeded: false,
      exceptionalSuccess: false,
      evidenceRefs: ["evidence:action:failed"],
    }],
  }));

  assert.equal(result.tier, "优秀");
  assert.match(criterion(result, "failed_actions").achieved, /1 次失败/u);
});

test("deriveJourneyGrade distinguishes a completed main line from an unfinished added objective", () => {
  const result = derive(baseInput({
    objectives: [{
      objectiveId: "objective_main",
      kind: "main",
      applicable: true,
      completed: true,
      evidenceRefs: ["evidence:objective:main"],
    }, {
      objectiveId: "objective_unlocked",
      kind: "unlocked_main",
      applicable: true,
      completed: false,
      evidenceRefs: ["evidence:objective:unlocked"],
    }],
    actions: [{
      actionId: "action_success",
      risk: "medium",
      succeeded: true,
      exceptionalSuccess: false,
      evidenceRefs: ["evidence:action:success"],
    }, {
      actionId: "action_failed",
      risk: "medium",
      succeeded: false,
      exceptionalSuccess: false,
      evidenceRefs: ["evidence:action:failed"],
    }],
  }));

  assert.match(result.summary, /主线已完成，但有 1 个追加目标未完成/u);
  assert.match(result.summary, /有 1 次失败行动/u);
  assert.match(criterion(result, "main_objectives").achieved, /主线已完成/u);
  assert.doesNotMatch(result.summary, /主线尚未完成|没有失败行动/u);
  assert.match(criterion(result, "decisive_impact").achieved, /完成了需要承担明显风险的行动/u);
});

test("deriveJourneyGrade rejects persisted tier conflicts", () => {
  assert.throws(
    () => derive(baseInput({
      actions: [{
        actionId: "action_medium",
        risk: "medium",
        succeeded: true,
        exceptionalSuccess: true,
        evidenceRefs: ["evidence:action:medium"],
      }],
      persistedTiers: {
        settlement: "优秀",
        worldCommit: "惊世",
        historicalResult: "惊世",
      },
    })),
    /journey_grade_persisted_conflict:settlement:优秀:惊世/,
  );
});
