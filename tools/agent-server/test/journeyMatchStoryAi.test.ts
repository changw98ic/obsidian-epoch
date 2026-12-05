import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";

import { createJourneyMatchService } from "../lib/epoch/journeyMatchStore.ts";
import type {
  JourneyEndReason,
  JourneyEndingDetails,
  JourneyMatchResult,
} from "../lib/epoch/journeyMatchContracts.ts";
import type {
  JourneyStoryGenerationInput,
  JourneyStoryMaterial,
} from "../lib/epoch/journeyStoryGeneration.ts";

// Stage 2 (nkb.10.2): the service grows an optional async story generator.
// When a generator returns a clean, validated paragraph, the frozen result
// carries it; when the generator is absent, returns a banned term, or throws,
// the result silently degrades to an empty story (stage-1 fallback). These
// tests mock the generator so they never touch a real model.

const CLEAN_STORY_BODY =
  "，沿商道上的车辙一路向北追踪。夜风里夹着松脂和铁锈的气味，你在山口发现了被劫的货物残骸，与守卫短兵相接后夺回了大部分货品。天亮前你把盗匪窝点的位置和剩余货物一起带回商队，掌柜清点无误后向你郑重道谢。";

/**
 * Build a clean story that names the match's real start location, so the
 * stage-2 fact-anchor grounding check accepts it. The body is otherwise the
 * canonical fixture used across these tests.
 */
function groundedStory(material: JourneyStoryMaterial): string {
  return `你趁着夜色离开${material.mission.startLocationName}${CLEAN_STORY_BODY}`;
}

const BANNED_STORY =
  "你回到关口时天色微明，服务器确认了你的主线要求已经全部记入历史镜像。掌柜清点货物后向你郑重道谢，把这次托付的酬金如数交到你手里，你还了礼，转身离开商道，沿途的晨雾慢慢散开。";

function selectFirstTask(service: ReturnType<typeof createJourneyMatchService>, identity: { explorerId: string; agentId: string }, key: string): string {
  const market = service.listTasks(identity);
  const selected = service.selectTask(identity, {
    taskOfferId: market.tasks[0]!.taskOfferId,
    marketSnapshotVersion: market.marketSnapshotVersion,
    idempotencyKey: key,
  });
  assert.equal(selected.status, "in_progress");
  if (selected.status !== "in_progress") throw new Error("select failed");
  return selected.matchId;
}

async function dueDateFor(service: ReturnType<typeof createJourneyMatchService>, identity: { explorerId: string; agentId: string }): Promise<Date> {
  const selected = await service.status(identity);
  if (selected.status !== "in_progress") throw new Error("status not in_progress");
  return new Date(Date.parse(selected.dueAtRealTime));
}

test("a main_completed match freezes the AI story when the generator returns clean text", async () => {
  let receivedMaterial: JourneyStoryMaterial | undefined;
  const service = createJourneyMatchService({
    generateStory: async (input: JourneyStoryGenerationInput): Promise<string> => {
      receivedMaterial = input.material;
      return groundedStory(input.material);
    },
  });
  const identity = { explorerId: "explorer_ai_main", agentId: "agent_ai_main" };
  const matchId = selectFirstTask(service, identity, "select-ai-main");
  const selected = await service.status(identity);
  if (selected.status !== "in_progress") throw new Error("status not in_progress");
  const currentLocation = selected.locationContext.currentLocation;
  const firstChild = selected.mainProgress.branchGroups[0]!.routes[0]!.childTasks[0]!;
  const action = await service.act(identity, {
    intentText: `${currentLocation.name}（${currentLocation.locationId}）${firstChild.title}，完整抵达并完成签收，留下可核验记录。`,
    journeyContext: { matchId, expectedVersion: selected.matchVersion, idempotencyKey: "act-ai-main" },
  });
  assert.equal(action.ending, "main_completed");
  const publicResultId = String(action.resultUrl).split("/").pop();
  const result = service.readPublicResult(publicResultId);
  assert.equal(result.story.length, 1);
  assert.equal(result.story[0]!.title, "对局故事");
  assert.ok(receivedMaterial, "generator must receive a material package");
  assert.equal(result.story[0]!.text, groundedStory(receivedMaterial!));
  assert.equal(receivedMaterial!.endReason, "main_completed");
});

test("a main_completed match degrades to empty story when the generator returns a banned term", async () => {
  const service = createJourneyMatchService({
    generateStory: async (): Promise<string> => BANNED_STORY,
  });
  const identity = { explorerId: "explorer_ai_banned", agentId: "agent_ai_banned" };
  const matchId = selectFirstTask(service, identity, "select-ai-banned");
  const selected = await service.status(identity);
  if (selected.status !== "in_progress") throw new Error("status not in_progress");
  const currentLocation = selected.locationContext.currentLocation;
  const firstChild = selected.mainProgress.branchGroups[0]!.routes[0]!.childTasks[0]!;
  const action = await service.act(identity, {
    intentText: `${currentLocation.name}（${currentLocation.locationId}）${firstChild.title}，完整抵达并完成签收，留下可核验记录。`,
    journeyContext: { matchId, expectedVersion: selected.matchVersion, idempotencyKey: "act-ai-banned" },
  });
  assert.equal(action.ending, "main_completed");
  const publicResultId = String(action.resultUrl).split("/").pop();
  const result = service.readPublicResult(publicResultId);
  assert.deepEqual(result.story, []);
});

test("absence of a generator leaves the story empty (stage-1 fallback)", async () => {
  const service = createJourneyMatchService();
  const identity = { explorerId: "explorer_ai_none", agentId: "agent_ai_none" };
  const matchId = selectFirstTask(service, identity, "select-ai-none");
  const selected = await service.status(identity);
  if (selected.status !== "in_progress") throw new Error("status not in_progress");
  const currentLocation = selected.locationContext.currentLocation;
  const firstChild = selected.mainProgress.branchGroups[0]!.routes[0]!.childTasks[0]!;
  const action = await service.act(identity, {
    intentText: `${currentLocation.name}（${currentLocation.locationId}）${firstChild.title}，完整抵达并完成签收，留下可核验记录。`,
    journeyContext: { matchId, expectedVersion: selected.matchVersion, idempotencyKey: "act-ai-none" },
  });
  assert.equal(action.ending, "main_completed");
  const publicResultId = String(action.resultUrl).split("/").pop();
  assert.deepEqual(service.readPublicResult(publicResultId).story, []);
});

test("every non-completion terminal ending runs the generator and freezes its story", async () => {
  const reasons = ["identity_killed", "main_blocked", "timed_out"] as const satisfies readonly JourneyEndReason[];
  const seen: JourneyEndReason[] = [];
  for (const reason of reasons) {
    let receivedMaterial: JourneyStoryMaterial | undefined;
    const service = createJourneyMatchService({
      generateStory: async (input: JourneyStoryGenerationInput): Promise<string> => {
        seen.push(input.material.endReason);
        receivedMaterial = input.material;
        return groundedStory(input.material);
      },
    });
    const identity = { explorerId: `explorer_ai_${reason}`, agentId: `agent_ai_${reason}` };
    selectFirstTask(service, identity, `select-ai-${reason}`);
    const result = await service.terminalService.recordFact(identity, {
      reason,
      sourceEventId: `event-ai-${reason}`,
      occurredAtRealTime: new Date().toISOString(),
      ...(reason === "identity_killed" ? { details: { lethalCause: "服务器确认致命事件。" } } : {}),
      ...(reason === "main_blocked" ? { details: { blockingSourceEventId: "event-block", blockingFact: "所有合法路线已关闭。" } } : {}),
    }, reason === "timed_out" ? await dueDateFor(service, identity) : undefined);
    assert.ok(result, `expected a finalized result for ${reason}`);
    assert.equal(result!.story.length, 1, `expected AI story for ${reason}`);
    assert.ok(receivedMaterial, `generator must receive material for ${reason}`);
    assert.equal(result!.story[0]!.text, groundedStory(receivedMaterial!));
  }
  assert.deepEqual([...seen].sort(), [...reasons].sort());
});

test("a generator that throws degrades gracefully to an empty story without blocking finalize", async () => {
  const service = createJourneyMatchService({
    generateStory: async (): Promise<string> => {
      throw new Error("model unavailable");
    },
  });
  const identity = { explorerId: "explorer_ai_throw", agentId: "agent_ai_throw" };
  selectFirstTask(service, identity, "select-ai-throw");
  const result = await service.terminalService.recordFact(identity, {
    reason: "identity_killed",
    sourceEventId: "event-ai-throw",
    occurredAtRealTime: new Date().toISOString(),
    details: { lethalCause: "服务器确认致命事件。" },
  });
  assert.ok(result);
  assert.deepEqual(result!.story, []);
});

test("the generator receives the finalized ending details for each ending shape", async () => {
  const captured: Partial<Record<JourneyEndReason, JourneyEndingDetails>> = {};
  const service = createJourneyMatchService({
    generateStory: async (input: JourneyStoryGenerationInput): Promise<string> => {
      captured[input.material.endReason] = input.material.endingDetails;
      return groundedStory(input.material);
    },
  });
  const identity = { explorerId: "explorer_ai_details", agentId: "agent_ai_details" };
  selectFirstTask(service, identity, "select-ai-details");
  const result = (await service.terminalService.recordFact(identity, {
    reason: "main_blocked",
    sourceEventId: "event-ai-details",
    occurredAtRealTime: new Date().toISOString(),
    details: { blockingSourceEventId: "event-block", blockingFact: "所有合法路线已关闭。" },
  })) as JourneyMatchResult | undefined;
  assert.ok(result);
  assert.equal(captured.main_blocked!.endReason, "main_blocked");
});

// ── Issue #4 (nkb.10.2 stage-2 adversarial): a player poll that crosses the
// deadline must also author an AI story, parity with act/recordFact. The
// status() path is async so the generator can run before the poll returns.

test("a status() poll past the deadline finalizes with an AI story", async () => {
  let receivedMaterial: JourneyStoryMaterial | undefined;
  const service = createJourneyMatchService({
    generateStory: async (input: JourneyStoryGenerationInput): Promise<string> => {
      receivedMaterial = input.material;
      return groundedStory(input.material);
    },
  });
  const identity = { explorerId: "explorer_ai_status_timeout", agentId: "agent_ai_status_timeout" };
  const matchId = selectFirstTask(service, identity, "select-ai-status-timeout");
  const inProgress = await service.status(identity);
  if (inProgress.status !== "in_progress") throw new Error("status not in_progress");
  assert.equal(inProgress.matchId, matchId);
  const due = new Date(Date.parse(inProgress.dueAtRealTime));
  // A poll AT the deadline trips the timed_out finalize branch inside status().
  const ended = await service.status(identity, due);
  assert.equal(ended.status, "ended");
  if (ended.status !== "ended") throw new Error("status not ended");
  const publicResultId = String(ended.resultUrl).split("/").pop();
  const result = service.readPublicResult(publicResultId);
  assert.equal(result.endReason, "timed_out");
  assert.equal(result.story.length, 1, "status-triggered timeout must still freeze the AI story");
  assert.ok(receivedMaterial, "generator must receive material for the status-triggered timeout");
  assert.equal(result.story[0]!.text, groundedStory(receivedMaterial!));
});

// ── Issue #2 (nkb.10.2 stage-2 adversarial): the applyGeneratedStory patch
// must not clobber a concurrent terminal change. These DB-mode tests block the
// generator on a deferred promise so a second terminal fact can land during the
// AI await, then assert the late change survives the story patch.

function completeMissionIntent(selected: { locationContext: { currentLocation: { name: string; locationId: string } }; mainProgress: { branchGroups: readonly { routes: readonly { childTasks: readonly { title: string }[] }[] }[] } }): string {
  const currentLocation = selected.locationContext.currentLocation;
  const firstChild = selected.mainProgress.branchGroups[0]!.routes[0]!.childTasks[0]!;
  return `${currentLocation.name}（${currentLocation.locationId}）${firstChild.title}，完整抵达并完成签收，留下可核验记录。`;
}

test("applyGeneratedStory does not roll back a concurrent identity outcome (DB mode)", async () => {
  let resolveFirst!: (text: string) => void;
  const firstCall = new Promise<string>((resolve) => { resolveFirst = resolve; });
  let receivedMaterial: JourneyStoryMaterial | undefined;
  const service = createJourneyMatchService({
    database: new DatabaseSync(":memory:"),
    generateStory: async (input: JourneyStoryGenerationInput): Promise<string> => {
      receivedMaterial = input.material;
      return firstCall;
    },
  });
  const identity = { explorerId: "explorer_race_identity", agentId: "agent_race_identity" };
  const matchId = selectFirstTask(service, identity, "select-race-identity");
  const selected = await service.status(identity);
  if (selected.status !== "in_progress") throw new Error("status not in_progress");
  const lethalTime = selected.acceptedAtRealTime;
  // act finalizes main_completed (identityOutcome "alive") and then awaits the
  // (blocked) generator inside applyGeneratedStory.
  const actPromise = service.act(identity, {
    intentText: completeMissionIntent(selected),
    journeyContext: { matchId, expectedVersion: selected.matchVersion, idempotencyKey: "act-race-identity" },
  });
  // While the generator is blocked, a fatal-completion fact rewrites only the
  // identity outcome to "killed" (endReason stays main_completed). This path
  // does NOT re-enter the generator, so it lands cleanly during the await.
  await service.terminalService.recordFact(identity, {
    reason: "identity_killed",
    sourceEventId: "event-race-identity",
    occurredAtRealTime: lethalTime,
    details: { lethalCause: "主线完成时同时确认致命事件。" },
  });
  assert.ok(receivedMaterial, "generator must receive material before the concurrent fact lands");
  resolveFirst(groundedStory(receivedMaterial!));
  const action = await actPromise;
  const publicResultId = String(action.resultUrl).split("/").pop();
  const result = service.readPublicResult(publicResultId);
  assert.equal(result.endReason, "main_completed");
  assert.equal(result.identityOutcome.state, "killed", "concurrent kill must survive the story patch");
  assert.equal(result.story.length, 1, "story is patched onto the current (killed) result");
  assert.equal(result.story[0]!.text, groundedStory(receivedMaterial!));
});

test("applyGeneratedStory skips the patch when a concurrent terminal upgrade changed the end reason (DB mode)", async () => {
  let calls = 0;
  let resolveFirst!: (text: string) => void;
  const firstCall = new Promise<string>((resolve) => { resolveFirst = resolve; });
  let firstMaterial: JourneyStoryMaterial | undefined;
  const service = createJourneyMatchService({
    database: new DatabaseSync(":memory:"),
    // First generator call (initial finalize) blocks; the upgrade's call is a no-op.
    generateStory: async (input: JourneyStoryGenerationInput): Promise<string | undefined> => {
      calls += 1;
      if (calls === 1) {
        firstMaterial = input.material;
        return firstCall;
      }
      return Promise.resolve(undefined);
    },
  });
  const identity = { explorerId: "explorer_race_upgrade", agentId: "agent_race_upgrade" };
  selectFirstTask(service, identity, "select-race-upgrade");
  const selected = await service.status(identity);
  if (selected.status !== "in_progress") throw new Error("status not in_progress");
  const eventTime = selected.acceptedAtRealTime;
  // First fact finalizes main_blocked and blocks on the generator.
  const blockedPromise = service.terminalService.recordFact(identity, {
    reason: "main_blocked",
    sourceEventId: "event-race-block",
    occurredAtRealTime: eventTime,
    details: { blockingSourceEventId: "event-race-block", blockingFact: "所有合法路线已关闭。" },
  });
  // During the block, a higher-priority lethal fact upgrades the ending. Its
  // own applyGeneratedStory call returns no story, so the DB ends up with
  // identity_killed and an empty story.
  const killed = await service.terminalService.recordFact(identity, {
    reason: "identity_killed",
    sourceEventId: "event-race-kill",
    occurredAtRealTime: eventTime,
    details: { lethalCause: "同一批服务器事件确认致命伤。" },
  });
  assert.equal(killed?.endReason, "identity_killed");
  // Now unblock the first generator with a GROUNDED story (so it clears
  // validation and reaches the patch transaction where the endReason-divergence
  // skip is decided). The stale result it holds is main_blocked; the DB result
  // is identity_killed. The patch must detect the divergence and SKIP, leaving
  // the upgraded ending intact with no story.
  assert.ok(firstMaterial, "first generator call must capture its material");
  resolveFirst(groundedStory(firstMaterial!));
  await blockedPromise;
  const publicResultId = String(killed!.resultUrl).split("/").pop();
  const result = service.readPublicResult(publicResultId);
  assert.equal(result.endReason, "identity_killed", "upgrade must not be rolled back to main_blocked");
  assert.deepEqual(result.story, [], "story patch must be skipped on concurrent endReason change");
});
