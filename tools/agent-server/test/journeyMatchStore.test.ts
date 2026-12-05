import assert from "node:assert/strict";
import test from "node:test";
import { createJourneyMatchService } from "../lib/epoch/journeyMatchStore.ts";
import type { JourneyEndReason } from "../lib/epoch/journeyMatchContracts.ts";

// The frozen match opens with a 30-game-day budget (43_200 game minutes).
// Each accepted act burns a risk-scaled slice (low/medium/high). These tests
// lock the n8u fix: draining the budget must finalize a timed_out ending from
// act() itself, without waiting for the 900-second real-time deadline.

// Phase 1: when no AI is available, finalize freezes an empty story instead of
// fabricating a rule-assembled narrative. The player view renders a ledger
// fallback (covered in journeyResultHtml.test.ts); the contract still accepts
// an empty story array (covered in journeyMatchContracts.test.ts). These tests
// lock the finalize-side behaviour: every ending path must produce story: [].

test("a main_completed match freezes an empty story when no AI narrative is supplied", async () => {
  const service = createJourneyMatchService();
  const identity = { explorerId: "explorer_story_main", agentId: "agent_story_main" };
  const market = service.listTasks(identity);
  const selected = service.selectTask(identity, {
    taskOfferId: market.tasks[0]!.taskOfferId,
    marketSnapshotVersion: market.marketSnapshotVersion,
    idempotencyKey: "select-story-main",
  });
  assert.equal(selected.status, "in_progress");
  if (selected.status !== "in_progress") return;
  const currentLocation = selected.locationContext.currentLocation;
  const firstChild = selected.mainProgress.branchGroups[0]!.routes[0]!.childTasks[0]!;
  const action = await service.act(identity, {
    intentText: `${currentLocation.name}（${currentLocation.locationId}）${firstChild.title}，完整抵达并完成签收，留下可核验记录。`,
    journeyContext: { matchId: selected.matchId, expectedVersion: selected.matchVersion, idempotencyKey: "act-story-main" },
  });
  assert.equal(action.ending, "main_completed");
  assert.ok(action.resultUrl);
  const publicResultId = String(action.resultUrl).split("/").pop();
  const result = service.readPublicResult(publicResultId);
  assert.deepEqual(result.story, []);
});

test("every non-completion terminal ending freezes an empty story when no AI narrative is supplied", async () => {
  const reasons = ["identity_killed", "main_blocked", "timed_out"] as const satisfies readonly JourneyEndReason[];
  for (const reason of reasons) {
    const service = createJourneyMatchService();
    const identity = { explorerId: `explorer_story_${reason}`, agentId: `agent_story_${reason}` };
    const market = service.listTasks(identity);
    const selected = service.selectTask(identity, {
      taskOfferId: market.tasks[0]!.taskOfferId,
      marketSnapshotVersion: market.marketSnapshotVersion,
      idempotencyKey: `select-story-${reason}`,
    });
    const result = await service.terminalService.recordFact(identity, {
      reason,
      sourceEventId: `event-story-${reason}`,
      occurredAtRealTime: new Date().toISOString(),
      ...(reason === "identity_killed" ? { details: { lethalCause: "服务器确认致命事件。" } } : {}),
      ...(reason === "main_blocked" ? { details: { blockingSourceEventId: "event-block", blockingFact: "所有合法路线已关闭。" } } : {}),
    }, reason === "timed_out" ? new Date(Date.parse(selected.dueAtRealTime)) : undefined);
    assert.ok(result, `expected a finalized result for ${reason}`);
    assert.deepEqual(result?.story, [], `expected empty story for ${reason}`);
  }
});

// Field-verification intents (concrete, mission-anchored, no matching action
// option) are the lowest-risk grindable act: they cost only game time, with no
// focus/stamina resource cost, so they can be repeated until the budget drains.
function fieldVerificationIntent(locationName: string, suffix: string): string {
  return `到达${locationName}现场核对补给痕迹并记录${suffix}。`;
}

test("act game_time cost scales high > medium > low and drains the budget in 15-25 low-risk acts", async () => {
  const acceptedAt = new Date("2026-08-04T00:00:00.000Z");

  async function gameMinutesForAct(intentBuilder: (locationName: string) => string, key: string): Promise<number> {
    const identity = { explorerId: `explorer_cost_${key}`, agentId: `agent_cost_${key}` };
    const service = createJourneyMatchService({ rateLimit: { act: 200 } });
    const market = service.listTasks(identity, acceptedAt);
    const selected = service.selectTask(identity, {
      taskOfferId: market.tasks[0]!.taskOfferId,
      marketSnapshotVersion: market.marketSnapshotVersion,
      idempotencyKey: `select-cost-${key}`,
    }, acceptedAt);
    if (selected.status !== "in_progress") throw new Error(`select failed for ${key}`);
    const locationName = selected.locationContext.currentLocation.name;
    const act = await service.act(identity, {
      intentText: intentBuilder(locationName),
      journeyContext: { matchId: selected.matchId, expectedVersion: selected.matchVersion, idempotencyKey: `act-cost-${key}` },
    }, acceptedAt);
    const timeCost = act.resolvedAction.costs.find((cost) => cost.kind === "game_time");
    assert.ok(timeCost, `expected a game_time cost for ${key}`);
    return timeCost!.amount;
  }

  // low: field verification. medium/high: the first route's two completing
  // options, submitted without completion evidence so they only charge cost.
  const low = await gameMinutesForAct((name) => fieldVerificationIntent(name, ""), "low");
  const medium = await gameMinutesForAct((name) => `为闻拓勘查${name}并引导车队绕开塌段，先抵达现场。`, "medium");
  const high = await gameMinutesForAct((name) => `协助闻拓护送净水滤料补给车穿过${name}，先抵达现场。`, "high");

  assert.equal(low, 2160);
  assert.equal(medium, 2880);
  assert.equal(high, 3600);
  assert.ok(low < medium && medium < high, `expected low<medium<high, got ${low}/${medium}/${high}`);
  // The grindable low-risk slice must drain 43_200 minutes in 15-25 acts.
  const actsToExhaust = Math.floor(43_200 / low);
  assert.equal(actsToExhaust, 20);
  assert.ok(actsToExhaust >= 15 && actsToExhaust <= 25, `expected 15-25 acts, got ${actsToExhaust}`);
});

test("draining the game-minute budget via low-risk acts finalizes timed_out from act()", async () => {
  const service = createJourneyMatchService({ rateLimit: { act: 200 } });
  const identity = { explorerId: "explorer_timeout_budget", agentId: "agent_timeout_budget" };
  const acceptedAt = new Date("2026-08-04T00:00:00.000Z");
  const market = service.listTasks(identity, acceptedAt);
  const selected = service.selectTask(identity, {
    taskOfferId: market.tasks[0]!.taskOfferId,
    marketSnapshotVersion: market.marketSnapshotVersion,
    idempotencyKey: "select-timeout-budget",
  }, acceptedAt);
  assert.equal(selected.status, "in_progress");
  if (selected.status !== "in_progress") return;
  const location = selected.locationContext.currentLocation;
  const dueAtRealTime = selected.dueAtRealTime;
  // Pin every act to the accept time so the 900s real-time deadline never
  // trips — only the game-minute budget should end this match.
  let version = selected.matchVersion;
  const expectedActs = Math.floor(43_200 / 2160);
  let timedOutAct: { readonly ending?: string; readonly state: string; readonly success: boolean; readonly remainingGameMinutesAfter: number; readonly resultUrl?: string } | undefined;
  for (let index = 1; index <= expectedActs + 2; index += 1) {
    const act = await service.act(identity, {
      intentText: fieldVerificationIntent(location.name, `（第${index}次）`),
      journeyContext: { matchId: selected.matchId, expectedVersion: version, idempotencyKey: `act-timeout-${index}` },
    }, acceptedAt);
    version = act.matchVersion;
    if (act.ending === "timed_out") {
      assert.equal(index, expectedActs, "exhaustion should land exactly on the budget-dividing act");
      timedOutAct = act;
      break;
    }
  }
  assert.ok(timedOutAct, "the game-minute budget must drain to a timed_out ending");
  assert.equal(timedOutAct!.state, "ended");
  // The draining act still executed (it paid its slice), then ended the match.
  assert.equal(timedOutAct!.success, true);
  assert.equal(timedOutAct!.remainingGameMinutesAfter, 0);
  assert.ok(timedOutAct!.resultUrl);
  const publicResultId = String(timedOutAct!.resultUrl).split("/").pop();
  const result = service.readPublicResult(publicResultId);
  assert.equal(result.endReason, "timed_out");
  const details = result.endingDetails;
  assert.equal(details.endReason, "timed_out");
  if (details.endReason === "timed_out") {
    assert.equal(details.dueAtRealTime, dueAtRealTime);
    assert.ok(details.unfinishedRequirement.length > 0);
  }
});

test("a completing high-risk act still ends main_completed under the new game_time balance", async () => {
  const service = createJourneyMatchService({ rateLimit: { act: 200 } });
  const identity = { explorerId: "explorer_balance_main_completed", agentId: "agent_balance_main_completed" };
  const acceptedAt = new Date("2026-08-04T00:00:00.000Z");
  const market = service.listTasks(identity, acceptedAt);
  const selected = service.selectTask(identity, {
    taskOfferId: market.tasks[0]!.taskOfferId,
    marketSnapshotVersion: market.marketSnapshotVersion,
    idempotencyKey: "select-balance-main-completed",
  }, acceptedAt);
  if (selected.status !== "in_progress") throw new Error("select failed");
  const currentLocation = selected.locationContext.currentLocation;
  const firstChild = selected.mainProgress.branchGroups[0]!.routes[0]!.childTasks[0]!;
  const action = await service.act(identity, {
    intentText: `${currentLocation.name}（${currentLocation.locationId}）${firstChild.title}，完整抵达并完成签收，留下可核验记录。`,
    journeyContext: { matchId: selected.matchId, expectedVersion: selected.matchVersion, idempotencyKey: "act-balance-main-completed" },
  }, acceptedAt);
  assert.equal(action.ending, "main_completed");
  assert.equal(action.state, "ended");
  // The completing high-risk slice (3600) is a small fraction of the 43_200
  // budget, so the main line stays comfortably reachable.
  const timeCost = action.resolvedAction.costs.find((cost) => cost.kind === "game_time")!;
  assert.equal(timeCost.amount, 3600);
  assert.ok(action.remainingGameMinutesAfter > 0);
});
