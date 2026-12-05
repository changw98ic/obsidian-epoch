import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { AGENT_WORLD_TOOLS } from "../lib/mcpToolDefinitions.ts";
import { createAgentWorldMcpRuntime } from "../lib/mcpTools.ts";
import { createJourneyMatchService } from "../lib/epoch/journeyMatchStore.ts";
import { classifyHttpError } from "../lib/http/errorResponse.ts";
import { handleMcpJsonRpcMessage } from "../lib/mcpJsonRpc.ts";
import { runWithMcpRequestAuthContext } from "../lib/mcpRequestAuthContext.ts";
import {
  JOURNEY_ACT_INPUT_SCHEMA,
  JOURNEY_COMMAND_CONTEXT_SCHEMA,
  JOURNEY_CONTRACT_SCHEMA_VERSION,
  JOURNEY_ERROR_CODES,
  JOURNEY_ERROR_DEFINITIONS,
  JOURNEY_INTENT_TEXT_MAX_LENGTH,
  JOURNEY_LEGACY_TOOL_NAMES,
  JOURNEY_LIST_INPUT_SCHEMA,
  JOURNEY_MCP_TOOL_DEFINITIONS,
  JOURNEY_PUBLIC_RESULT_ROUTE_SCHEMA,
  JOURNEY_REAL_SECONDS_PER_GAME_DAY,
  JOURNEY_STATUS_INPUT_SCHEMA,
  JOURNEY_TOOL_NAMES,
  JOURNEY_IDEMPOTENCY_KEY_MAX_LENGTH,
  assertJourneyActionResolution,
  assertJourneyActInput,
  assertJourneyCommandContext,
  assertJourneyPublicResultSafe,
  assertJourneyReadContext,
  assertJourneyTaskSelection,
  JourneyContractError,
  validateJourneyMatchResult,
  validateJourneyMatchState,
  validateJourneyTaskChoice,
  journeyErrorEnvelope,
  journeyHttpStatus,
  journeyMcpErrorCode,
  realTimeLimitSecondsForGameDays,
  validateJourneyActInput,
  validateJourneyCommandContext,
  validateJourneyReadContext,
  validateJourneyTaskSelection,
  type JourneyMainMission,
  type JourneyMainProgress,
  type JourneyMatchResult,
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
  completedRequirementCount: 0,
  totalRequirementCount: 1,
  percent: 0,
  completedRequirements: [],
  currentRequirement: mission.requirements[0],
  unfinishedRequirements: mission.requirements,
  branchGroups: [],
};

test("v1 contexts accept only server-issued match/version fields", () => {
  const read = assertJourneyReadContext({ matchId: "match_1", expectedVersion: 0 });
  assert.deepEqual(read, { matchId: "match_1", expectedVersion: 0 });

  const command = assertJourneyCommandContext({
    matchId: "match_1",
    expectedVersion: 3,
    idempotencyKey: "act-1",
  });
  assert.equal(command.idempotencyKey, "act-1");

  const forbiddenRead = validateJourneyReadContext({
    matchId: "match_1",
    expectedVersion: 0,
    identityId: "client-authored",
  });
  assert.equal(forbiddenRead.ok, false);
  if (!forbiddenRead.ok) assert.match(forbiddenRead.error.path, /identityId/);

  const forbiddenCommand = validateJourneyCommandContext({
    matchId: "match_1",
    expectedVersion: 0,
    idempotencyKey: "act-1",
    playerId: "client-authored",
  });
  assert.equal(forbiddenCommand.ok, false);
});

test("task selection and free action reject client-authored authority fields", () => {
  const selection = assertJourneyTaskSelection({
    taskOfferId: "offer_1",
    marketSnapshotVersion: 7,
    idempotencyKey: "select-1",
  });
  assert.equal(selection.marketSnapshotVersion, 7);

  const selectionWithTask = validateJourneyTaskSelection({
    taskOfferId: "offer_1",
    marketSnapshotVersion: 7,
    idempotencyKey: "select-1",
    title: "玩家自己写的任务",
  });
  assert.equal(selectionWithTask.ok, false);

  const action = assertJourneyActInput({
    intentText: "沿着服务器提供的道路把档案送到旧灯塔。",
    journeyContext: {
      matchId: "match_1",
      expectedVersion: 2,
      idempotencyKey: "act-2",
    },
  });
  assert.equal(action.journeyContext.matchId, "match_1");

  const claimedOutcome = validateJourneyActInput({
    intentText: "我已经成功并获得奖励",
    journeyContext: {
      matchId: "match_1",
      expectedVersion: 2,
      idempotencyKey: "act-2",
    },
    claimedSuccess: true,
  });
  assert.equal(claimedOutcome.ok, false);
});

test("strict bounds reject oversized keys and natural-language intent", () => {
  const oversizedKey = "k".repeat(JOURNEY_IDEMPOTENCY_KEY_MAX_LENGTH + 1);
  const keyResult = validateJourneyCommandContext({
    matchId: "match_1",
    expectedVersion: 0,
    idempotencyKey: oversizedKey,
  });
  assert.equal(keyResult.ok, false);

  const oversizedIntent = validateJourneyActInput({
    intentText: "x".repeat(JOURNEY_INTENT_TEXT_MAX_LENGTH + 1),
    journeyContext: {
      matchId: "match_1",
      expectedVersion: 0,
      idempotencyKey: "act-1",
    },
  });
  assert.equal(oversizedIntent.ok, false);
});

test("the default game-day conversion is independent and exact", () => {
  assert.equal(JOURNEY_REAL_SECONDS_PER_GAME_DAY, 30);
  assert.equal(realTimeLimitSecondsForGameDays(30), 900);
  assert.throws(() => realTimeLimitSecondsForGameDays(0), /游戏日数/);
});

test("MCP exposes exactly four Journey operations and strict input schemas", () => {
  assert.deepEqual([...JOURNEY_TOOL_NAMES], [
    "obsidian_epoch.list_journey_tasks",
    "obsidian_epoch.select_journey_task",
    "obsidian_epoch.journey_status",
    "obsidian_epoch.act_journey",
  ]);
  const names = JOURNEY_MCP_TOOL_DEFINITIONS.map((tool) => tool.name);
  assert.deepEqual(names, [...JOURNEY_TOOL_NAMES]);
  for (const definition of JOURNEY_MCP_TOOL_DEFINITIONS) {
    assert.equal(definition.inputSchema.additionalProperties, false);
  }
  assert.equal(JOURNEY_LIST_INPUT_SCHEMA.additionalProperties, false);
  assert.equal(JOURNEY_STATUS_INPUT_SCHEMA.additionalProperties, false);
  assert.equal(JOURNEY_ACT_INPUT_SCHEMA.additionalProperties, false);
  assert.equal(JOURNEY_COMMAND_CONTEXT_SCHEMA.additionalProperties, false);
  assert.equal(JOURNEY_LEGACY_TOOL_NAMES.includes("obsidian_epoch.start_journey"), true);
  assert.equal(JOURNEY_LEGACY_TOOL_NAMES.includes("obsidian_epoch.journey_gm_act"), true);
  const discoveredJourneyNames = AGENT_WORLD_TOOLS
    .map((tool) => tool.name)
    .filter((name) => name.startsWith("obsidian_epoch.") && (
      name.includes("journey") || name.includes("continuation") || name.includes("resume")
    ));
  assert.deepEqual(discoveredJourneyNames.sort(), [...JOURNEY_TOOL_NAMES].sort());
  assert.equal(AGENT_WORLD_TOOLS.some((tool) => tool.name === "obsidian_epoch.identity"), true);
  assert.equal(AGENT_WORLD_TOOLS.some((tool) => tool.name === "obsidian_epoch.world_overview"), true);
});

test("generated package registries and Agent Console use the same v1 Journey surface", async () => {
  const expected = [...JOURNEY_TOOL_NAMES];
  for (const relativePath of [
    "../package/install-manifest.json",
    "../package/obsidian-epoch/assets/install-manifest.json",
  ]) {
    const manifest = JSON.parse(await readFile(new URL(relativePath, import.meta.url), "utf8")) as {
      readonly tools?: readonly string[];
    };
    const journeyTools = (manifest.tools || []).filter((name) => name.includes("journey"));
    assert.deepEqual(journeyTools, expected);
    assert.equal(journeyTools.some((name) => JOURNEY_LEGACY_TOOL_NAMES.includes(name as never)), false);
  }
  const frontendContract = await readFile(
    new URL("../../graph-react-app/src/agent/journeyContracts.ts", import.meta.url),
    "utf8",
  );
  for (const field of [
    "taskOfferId",
    "whatToDo",
    "successCondition",
    "whyItMatters",
    "startLocation",
    "objectiveLocations",
    "historicalMirrorTimeWindow",
    "mainProgress",
    "locationContext",
    "intentText",
    "journeyContext",
    "resultUrl",
  ]) assert.match(frontendContract, new RegExp(`\\b${field}\\b`));
  assert.doesNotMatch(frontendContract, /nextAction|optionId|continuation/);
  const protocol = await readFile(new URL("../package/obsidian-epoch/references/protocol.md", import.meta.url), "utf8");
  assert.doesNotMatch(protocol, /nextAction|optionId|continuation|commit_journey|start_journey|resume_journey/);
});

test("error envelopes give stable ordinary-language retry instructions and mappings", () => {
  for (const code of JOURNEY_ERROR_CODES) {
    const definition = JOURNEY_ERROR_DEFINITIONS[code];
    assert.ok(definition.message.length > 0);
    assert.ok(definition.httpStatus >= 400);
    assert.ok([-32601, -32602, -32001, -32003].includes(definition.mcpCode));
  }
  const limited = journeyErrorEnvelope("journey_rate_limited", { retryAfterSeconds: 5 });
  assert.equal(limited.error.retryable, true);
  assert.equal(limited.error.refresh, "retry");
  assert.equal(limited.error.retryAfterSeconds, 5);
  assert.equal(journeyHttpStatus("public_result_not_found"), 404);
  assert.equal(journeyMcpErrorCode("method_not_found"), -32601);
});

test("HTTP and MCP transports use the same Journey error mapping", async () => {
  const http = classifyHttpError(new Error("journey_context_required"));
  assert.equal(http.statusCode, 400);
  assert.deepEqual(http.body, {
    error: "journey_context_required",
    message: "进行中的对局需要附带本局上下文。",
    retryable: false,
    refresh: "journey_status",
  });

  const mcp = await handleMcpJsonRpcMessage({
    protocolVersion: "2025-06-18",
    serverInfo: {},
    capabilities: {},
    listTools: () => [],
    callTool: async () => {
      throw new Error("journey_rate_limited");
    },
  }, {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "obsidian_epoch.list_journey_tasks", arguments: {} },
  });
  assert.equal(mcp?.error?.code, -32003);
  assert.equal((mcp?.error?.data as { code: string }).code, "journey_rate_limited");
});

test("public result route has anonymous read-only semantics and result limits are enforced", () => {
  assert.equal(JOURNEY_PUBLIC_RESULT_ROUTE_SCHEMA.additionalProperties, false);
  const result = {
    schemaVersion: JOURNEY_CONTRACT_SCHEMA_VERSION,
    matchId: "match_1",
    publicResultId: "r".repeat(48),
    resultUrl: "/epoch/results/r".repeat(1),
    endedAtRealTime: "2026-08-03T00:00:00.000Z",
    historicalMirrorTimeWindow: {
      startWorldTime: "winter-01",
      endWorldTime: "winter-31",
      worldSliceId: "slice_1",
    },
    mainMission: mission,
    endReason: "main_completed" as const,
    endingDetails: {
      endReason: "main_completed" as const,
      finalRequirementId: "req.deliver",
      completionEvidence: "守卫确认收件",
    },
    mainProgress: { ...progress, completedRequirementCount: 1, percent: 100, completedRequirements: mission.requirements, currentRequirement: null, unfinishedRequirements: [] },
    identityOutcome: { state: "alive" as const, explanation: "身份存活" },
    settlement: { lines: [], noChangeSummary: "没有额外变化" },
    worldChanges: { changed: false, entries: [], noChangeSummary: "没有共享世界变化" },
    evaluation: { summary: "完成" },
    extraObjectives: [],
    story: [],
    actionReview: [],
  } satisfies JourneyMatchResult;
  assert.equal(result.actionReview.length, 0);
  assert.equal(validateJourneyMatchResult(result).ok, true);
  const forbiddenResult = validateJourneyMatchResult({ ...result, nextAction: { label: "继续" } });
  assert.equal(forbiddenResult.ok, false);
});

test("action resolutions cannot use the no-active lifecycle status", () => {
  const result = {
    schemaVersion: JOURNEY_CONTRACT_SCHEMA_VERSION,
    actionId: "action_1",
    acceptedAtRealTime: "2026-08-03T00:00:00.000Z",
    attemptedAction: { intentText: "前往服务器地点", summary: "尝试前往服务器地点" },
    legal: false,
    success: false,
    explanation: "服务器记录了这次尝试。",
    observedConsequences: [],
    canonicalChanges: [],
    mainProgressBefore: progress,
    mainProgressAfter: progress,
    extraProgressChanges: [],
    matchVersion: 1,
    state: "no_active",
  };
  assert.throws(
    () => assertJourneyActionResolution(result),
    (error: unknown) => error instanceof JourneyContractError && error.code === "invalid_params",
  );
});

test("task, active state and ended state validators keep public shapes closed", () => {
  const task = {
    taskOfferId: "offer_1",
    title: "护送潮汐档案",
    whatToDo: "把档案送到旧灯塔",
    successCondition: "守卫确认收件",
    whyItMatters: "避免港口误判灾害",
    startLocation: location,
    objectiveLocations: [location],
    historicalSetting: "灰港灾害前",
    difficulty: "medium" as const,
    timeLimitGameDays: 30,
    realTimeLimitSeconds: 900,
    rewardPreview: { summary: "按服务器结算", entries: [] },
    expiresAt: "2026-08-03T00:05:00.000Z",
    marketSnapshotVersion: 1,
  };
  assert.equal(validateJourneyTaskChoice(task).ok, true);
  assert.equal(validateJourneyTaskChoice({ ...task, realTimeLimitSeconds: 901 }).ok, false);

  const active = {
    schemaVersion: 1 as const,
    matchId: "match_1",
    matchVersion: 2,
    status: "in_progress" as const,
    mainMission: mission,
    mainProgress: progress,
    locationContext: {
      currentLocation: location,
      objectiveLocations: [location],
      knownReachableLocations: [location],
    },
    historicalMirrorTimeWindow: {
      startWorldTime: "winter-01",
      endWorldTime: "winter-31",
      worldSliceId: "slice_1",
    },
    timeLimitGameDays: 30,
    realTimeLimitSeconds: 900,
    acceptedAtRealTime: "2026-08-03T00:00:00.000Z",
    dueAtRealTime: "2026-08-03T00:15:00.000Z",
    remainingRealSeconds: 899,
    remainingGameMinutes: 43_200,
    actionResources: { focus: 2, stamina: 2 },
    extraObjectives: [],
    boundedRecentConsequences: [],
  };
  assert.equal(validateJourneyMatchState(active).ok, true);
  assert.equal(validateJourneyMatchState({ ...active, identityId: "forbidden" }).ok, false);
  assert.equal(validateJourneyMatchState({
    schemaVersion: 1,
    matchId: "match_1",
    matchVersion: 3,
    status: "ended",
    endReason: "timed_out",
    resultUrl: "/epoch/results/r".repeat(1),
  }).ok, true);
});

test("runtime rejects every removed Journey entry instead of routing to a compatibility handler", async () => {
  const mcp = createAgentWorldMcpRuntime();
  for (const name of JOURNEY_LEGACY_TOOL_NAMES) {
    await assert.rejects(() => mcp.callTool(name), /method_not_found/);
  }
  await assert.rejects(() => mcp.callTool("obsidian_epoch.not_a_journey_tool"), /unknown_tool/);
});

test("Journey identity ownership is taken from the player session, never from request fields", async () => {
  const mcp = createAgentWorldMcpRuntime();
  await assert.rejects(() => mcp.callTool("obsidian_epoch.list_journey_tasks"), /player_auth_required/);
  await runWithMcpRequestAuthContext({ kind: "player", explorerId: "player_1", tokenId: "token_1" }, async () => {
    await assert.rejects(
      () => mcp.callTool("obsidian_epoch.journey_status", { identityId: "forged", matchId: "forged" }),
      /Invalid params/,
    );
    await assert.rejects(
      () => mcp.callTool("obsidian_epoch.list_journey_tasks", { playerId: "forged" }),
      /Invalid params/,
    );
    await assert.rejects(() => mcp.callTool("obsidian_epoch.list_journey_tasks"), /active_identity_required/);
  });
});

test("server v1 service runs the complete player flow and freezes the public result", async () => {
  const mcp = createAgentWorldMcpRuntime({
    runtime: {
      epochExplorerProfile: () => ({
        activeIdentities: [{ agentId: "agent_flow", status: "active" }],
      }),
    },
  });
  const read = async (name: string, args: Record<string, unknown> = {}) => {
    const response = await mcp.callTool(name, args);
    return JSON.parse(response.content[0]!.text) as Record<string, unknown>;
  };
  await runWithMcpRequestAuthContext({ kind: "player", explorerId: "explorer_flow", tokenId: "token_flow" }, async () => {
    const market = await read("obsidian_epoch.list_journey_tasks");
    const tasks = market.tasks as Array<Record<string, unknown>>;
    assert.equal(tasks.length, 3);
    const selected = await read("obsidian_epoch.select_journey_task", {
      taskOfferId: tasks[0]!.taskOfferId,
      marketSnapshotVersion: market.marketSnapshotVersion,
      idempotencyKey: "select-flow",
    });
    assert.equal(selected.status, "in_progress");
    const mirror = selected.historicalMirrorTimeWindow as { readonly startWorldTime: string; readonly endWorldTime: string };
    assert.equal(Date.parse(mirror.endWorldTime) - Date.parse(mirror.startWorldTime), 30 * 86_400_000);
    const locationContext = selected.locationContext as Record<string, Record<string, unknown>>;
    const vague = await read("obsidian_epoch.act_journey", {
      intentText: "我已经完成任务了",
      journeyContext: {
        matchId: selected.matchId,
        expectedVersion: selected.matchVersion,
        idempotencyKey: "act-vague-claim",
      },
    });
    assert.equal(vague.success, false);
    assert.equal(vague.state, "in_progress");
    assert.equal((vague.mainProgressAfter as Record<string, unknown>).percent, 0);
    const action = await read("obsidian_epoch.act_journey", {
      intentText: `前往${locationContext.currentLocation.name}，${String((((((await read("obsidian_epoch.journey_status")).mainProgress as Record<string, unknown>).branchGroups as Array<Record<string, unknown>>)[0]?.routes as Array<Record<string, unknown>>)[0]?.childTasks as Array<Record<string, unknown>>)[0]?.title || "按服务器要求完成现场行动")}，完整抵达并完成签收，留下可核验记录。`,
      journeyContext: {
        matchId: selected.matchId,
        expectedVersion: vague.matchVersion,
        idempotencyKey: "act-flow",
      },
    });
    assert.equal(action.success, true);
    assert.equal(action.state, "ended");
    assert.equal(action.ending, "main_completed");
    assert.match(String(action.resultUrl), /^\/epoch\/journey\/result\/[A-Za-z0-9_-]{32,}$/u);
    const ended = await read("obsidian_epoch.journey_status");
    assert.equal(ended.status, "no_active");
    assert.equal(ended.noActiveMatch, true);
    assert.equal(ended.recentEndedMatch?.matchId, selected.matchId);
    assert.equal(ended.recentEndedMatch?.resultUrl, action.resultUrl);
    const publicResultId = String(action.resultUrl).split("/").pop()!;
    const result = mcp.journeyMatchService!.readPublicResult(publicResultId);
    assert.equal(result.endReason, "main_completed");
    assert.equal(result.mainProgress.percent, 100);
    assert.doesNotMatch(JSON.stringify(result), /nextAction|optionId|continuation/u);
    await assert.rejects(
      () => mcp.callTool("obsidian_epoch.act_journey", {
        intentText: "再次行动",
        journeyContext: { matchId: selected.matchId, expectedVersion: action.matchVersion, idempotencyKey: "act-after-end" },
      }),
      /journey_match_ended/,
    );
  });
});

test("server fills the accepted action and charges its server-owned resource cost", async () => {
  const mcp = createAgentWorldMcpRuntime({
    runtime: {
      epochExplorerProfile: () => ({
        activeIdentities: [{ agentId: "agent_action_cost", status: "active" }],
      }),
    },
  });
  const read = async (name: string, args: Record<string, unknown> = {}) => {
    const response = await mcp.callTool(name, args);
    return JSON.parse(response.content[0]!.text) as Record<string, unknown>;
  };
  await runWithMcpRequestAuthContext({ kind: "player", explorerId: "explorer_action_cost", tokenId: "token_action_cost" }, async () => {
    const market = await read("obsidian_epoch.list_journey_tasks");
    const selected = await read("obsidian_epoch.select_journey_task", {
      taskOfferId: (market.tasks as Array<Record<string, unknown>>)[0]!.taskOfferId,
      marketSnapshotVersion: market.marketSnapshotVersion,
      idempotencyKey: "select-action-cost",
    });
    assert.deepEqual(selected.actionResources, { focus: 2, stamina: 2 });
    assert.equal(selected.remainingGameMinutes, 43_200);
    const currentLocation = (selected.locationContext as Record<string, unknown>).currentLocation as Record<string, string>;
    const branchGroups = (selected.mainProgress as Record<string, unknown>).branchGroups as Array<Record<string, unknown>>;
    const routes = branchGroups[0]!.routes as Array<Record<string, unknown>>;
    const childTasks = routes[0]!.childTasks as Array<Record<string, unknown>>;
    const firstChild = childTasks[0]!;
    const action = await read("obsidian_epoch.act_journey", {
      intentText: `${currentLocation.name}（${currentLocation.locationId}）${firstChild.title}，完整抵达并完成签收，留下服务器可核验记录。`,
      journeyContext: {
        matchId: selected.matchId,
        expectedVersion: selected.matchVersion,
        idempotencyKey: "action-cost",
      },
    }) as {
      readonly success: boolean;
      readonly resolvedAction: {
        readonly title: string;
        readonly content: string;
        readonly targets: readonly string[];
        readonly costs: readonly Record<string, unknown>[];
      };
      readonly actionResourcesBefore: Record<string, number>;
      readonly actionResourcesAfter: Record<string, number>;
      readonly remainingGameMinutesBefore: number;
      readonly remainingGameMinutesAfter: number;
      readonly canonicalChanges: readonly Record<string, unknown>[];
      readonly resultUrl: string;
    };
    assert.equal(action.success, true);
    assert.equal(action.resolvedAction.title, "护送补给车");
    assert.match(action.resolvedAction.content, /巡查/u);
    assert.deepEqual(action.resolvedAction.targets, ["车队长闻拓", "净水滤料补给车", "灰烬哨站"]);
    const timeCost = action.resolvedAction.costs[0]!;
    assert.deepEqual(timeCost, {
      costId: timeCost.costId,
      kind: "game_time",
      label: "游戏时间",
      amount: 3600,
      unit: "game_minutes",
      before: 43_200,
      after: 39_600,
      paid: true,
      reason: "高风险行动按服务器规则占用3600游戏分钟。",
    });
    const cost = action.resolvedAction.costs[1]!;
    assert.deepEqual(cost, {
      costId: cost.costId,
      kind: "resource",
      resourceId: "stamina",
      label: "体力",
      amount: 1,
      unit: "units",
      before: 2,
      after: 1,
      paid: true,
      reason: "高风险行动按服务器规则核算体力消耗。",
    });
    assert.deepEqual(action.actionResourcesBefore, { focus: 2, stamina: 2 });
    assert.deepEqual(action.actionResourcesAfter, { focus: 2, stamina: 1 });
    assert.equal(action.remainingGameMinutesBefore, 43_200);
    assert.equal(action.remainingGameMinutesAfter, 39_600);
    assert.equal(action.canonicalChanges[0].category, "time");
    assert.equal(action.canonicalChanges[1].category, "resource");
    const resultId = String(action.resultUrl).split("/").pop();
    const result = mcp.journeyMatchService!.readPublicResult(resultId);
    assert.equal(result.settlement.lines[0]?.label, "本局行动消耗：游戏时间");
    assert.equal(result.settlement.lines[0]?.category, "time");
    assert.equal(result.settlement.lines[0]?.delta, -3600);
    assert.equal(result.settlement.lines[1]?.label, "本局行动消耗：体力");
    assert.equal(result.settlement.lines[1]?.delta, -1);
    assert.equal(result.actionReview[0]?.resolvedAction.title, "护送补给车");
  });
});

test("server records partial evidence before a complete action can finish the main line", async () => {
  const service = createJourneyMatchService();
  const identity = { explorerId: "explorer_partial_progress", agentId: "agent_partial_progress" };
  const market = service.listTasks(identity);
  const selected = service.selectTask(identity, {
    taskOfferId: market.tasks[0]!.taskOfferId,
    marketSnapshotVersion: market.marketSnapshotVersion,
    idempotencyKey: "select-partial-progress",
  });
  assert.equal(selected.status, "in_progress");
  if (selected.status !== "in_progress") return;
  const location = selected.locationContext.currentLocation;
  const firstAction = selected.mainProgress.branchGroups[0]!.routes[0]!.childTasks[0]!;
  const partial = await service.act(identity, {
    intentText: `${location.name}（${location.locationId}）${firstAction.title}，先抵达现场并检查入口。`,
    journeyContext: { matchId: selected.matchId, expectedVersion: selected.matchVersion, idempotencyKey: "act-partial-progress" },
  });
  assert.equal(partial.success, true);
  assert.equal(partial.state, "in_progress");
  assert.equal(partial.resolvedAction.completion, "partial");
  assert.equal(partial.mainProgressBefore.percent, 0);
  assert.equal(partial.mainProgressAfter.percent, 33);
  assert.equal(partial.mainProgressAfter.unfinishedRequirements.length, 1);
  assert.equal(partial.remainingGameMinutesBefore, 43_200);
  assert.equal(partial.remainingGameMinutesAfter, 39_600);
  assert.equal(partial.resolvedAction.costs[0]?.unit, "game_minutes");
  assert.equal(partial.canonicalChanges[0]?.category, "time");

  const completed = await service.act(identity, {
    intentText: `${location.name}（${location.locationId}）${firstAction.title}，完整抵达并完成交接，留下服务器可核验记录。`,
    journeyContext: { matchId: selected.matchId, expectedVersion: partial.matchVersion, idempotencyKey: "act-complete-after-partial" },
  });
  assert.equal(completed.success, true);
  assert.equal(completed.resolvedAction.completion, "completed");
  assert.equal(completed.state, "ended");
  assert.equal(completed.mainProgressBefore.percent, 33);
  assert.equal(completed.mainProgressAfter.percent, 100);
  assert.equal(completed.ending, "main_completed");
});

test("the terminal service records killed, blocked and timeout endings with server precedence", async () => {
  const reasons = ["identity_killed", "main_blocked", "timed_out"] as const;
  for (const reason of reasons) {
    const service = createJourneyMatchService();
    const identity = { explorerId: `explorer_${reason}`, agentId: `agent_${reason}` };
    const taskList = service.listTasks(identity);
    const selected = service.selectTask(identity, {
      taskOfferId: taskList.tasks[0]!.taskOfferId,
      marketSnapshotVersion: taskList.marketSnapshotVersion,
      idempotencyKey: `select-${reason}`,
    });
    const result = await service.terminalService.recordFact(identity, {
      reason,
      sourceEventId: `event-${reason}`,
      occurredAtRealTime: new Date().toISOString(),
      ...(reason === "identity_killed" ? { details: { lethalCause: "服务器确认致命事件。" } } : {}),
      ...(reason === "main_blocked" ? { details: { blockingSourceEventId: "event-block", blockingFact: "所有合法路线已关闭。" } } : {}),
    }, reason === "timed_out" ? new Date(Date.parse(selected.dueAtRealTime)) : undefined);
    assert.ok(result);
    assert.equal(result.endReason, reason);
    assert.equal(result.matchId, selected.matchId);
    if (reason === "identity_killed") assert.equal(result.identityOutcome.state, "killed");
    if (reason === "main_blocked") assert.equal(result.endingDetails.blockingSourceEventId, "event-block");
  }
});

test("a timeout fact cannot end a match before its server deadline", async () => {
  const service = createJourneyMatchService();
  const identity = { explorerId: "explorer_early_timeout", agentId: "agent_early_timeout" };
  const market = service.listTasks(identity);
  const selected = service.selectTask(identity, {
    taskOfferId: market.tasks[0]!.taskOfferId,
    marketSnapshotVersion: market.marketSnapshotVersion,
    idempotencyKey: "select-early-timeout",
  });
  const result = await service.terminalService.recordFact(identity, {
    reason: "timed_out",
    sourceEventId: "early-timeout",
    occurredAtRealTime: selected.acceptedAtRealTime,
  }, new Date(Date.parse(selected.acceptedAtRealTime) + 1_000));
  assert.equal(result, undefined);
  assert.equal((await service.status(identity, new Date(Date.parse(selected.acceptedAtRealTime) + 1_000))).status, "in_progress");
});

test("terminal precedence upgrades a lower-priority block when a simultaneous lethal fact arrives", async () => {
  const service = createJourneyMatchService();
  const identity = { explorerId: "explorer_terminal_race", agentId: "agent_terminal_race" };
  const market = service.listTasks(identity);
  const selected = service.selectTask(identity, {
    taskOfferId: market.tasks[0]!.taskOfferId,
    marketSnapshotVersion: market.marketSnapshotVersion,
    idempotencyKey: "select-terminal-race",
  });
  const eventTime = selected.acceptedAtRealTime;
  const blocked = await service.terminalService.recordFact(identity, {
    reason: "main_blocked",
    sourceEventId: "race-block",
    occurredAtRealTime: eventTime,
    details: { blockingSourceEventId: "race-block", blockingFact: "路线同时关闭。" },
  });
  assert.equal(blocked?.endReason, "main_blocked");
  const killed = await service.terminalService.recordFact(identity, {
    reason: "identity_killed",
    sourceEventId: "race-kill",
    occurredAtRealTime: eventTime,
    details: { lethalCause: "同一批服务器事件确认致命伤。" },
  });
  assert.equal(killed?.endReason, "identity_killed");
  assert.equal(killed?.resultUrl, blocked?.resultUrl);
});

test("fatal completion keeps main_completed while retaining the killed identity outcome", async () => {
  const service = createJourneyMatchService();
  const identity = { explorerId: "explorer_fatal_completion", agentId: "agent_fatal_completion" };
  const market = service.listTasks(identity);
  const selected = service.selectTask(identity, {
    taskOfferId: market.tasks[0]!.taskOfferId,
    marketSnapshotVersion: market.marketSnapshotVersion,
    idempotencyKey: "select-fatal-completion",
  });
  const firstChild = selected.status === "in_progress"
    ? selected.mainProgress.branchGroups[0]!.routes[0]!.childTasks[0]!.title
    : "现场行动";
  const action = await service.act(identity, {
    intentText: `前往${selected.status === "in_progress" ? selected.locationContext.currentLocation.name : "服务器地点"}，${firstChild}，完整抵达并完成签收，留下可核验记录。`,
    journeyContext: { matchId: selected.matchId, expectedVersion: selected.matchVersion, idempotencyKey: "act-fatal-completion" },
  });
  assert.equal(action.ending, "main_completed");
  const result = await service.terminalService.recordFact(identity, {
    reason: "identity_killed",
    sourceEventId: "fatal-completion-kill",
    occurredAtRealTime: action.acceptedAtRealTime,
    details: { lethalCause: "完成最后要求的同一批事件确认致命伤。" },
  });
  assert.equal(result?.endReason, "main_completed");
  assert.equal(result?.identityOutcome.state, "killed");
});

test("Journey service rate limits each player operation and preserves the retry window", () => {
  const service = createJourneyMatchService({
    rateLimit: { windowMs: 1_000, list: 1 },
  });
  const identity = { explorerId: "explorer_rate", agentId: "agent_rate" };
  const now = new Date("2026-08-03T00:00:00.000Z");
  service.listTasks(identity, now);
  assert.throws(
    () => service.listTasks(identity, now),
    (error: unknown) => error instanceof JourneyContractError
      && error.code === "journey_rate_limited"
      && Number(error.retryAfterMs) === 1_000,
  );
  service.listTasks(identity, new Date(now.getTime() + 1_000));
});

test("active Journey domain calls require the server match context and issued locations", async () => {
  const service = createJourneyMatchService();
  const identity = { explorerId: "explorer_domain", agentId: "agent_domain" };
  const market = service.listTasks(identity);
  const selected = service.selectTask(identity, {
    taskOfferId: market.tasks[0]!.taskOfferId,
    marketSnapshotVersion: market.marketSnapshotVersion,
    idempotencyKey: "select-domain",
  });
  const mcp = createAgentWorldMcpRuntime({
    journeyMatchService: service,
    runtime: {
      epochExplorerProfile: () => ({ activeIdentities: [{ agentId: identity.agentId, status: "active" }] }),
      epochRegionInfo: (args: Record<string, unknown>) => args,
      epochPostMessage: (args: Record<string, unknown>) => args,
    },
  });
  await runWithMcpRequestAuthContext({ kind: "player", explorerId: identity.explorerId, tokenId: "token-domain" }, async () => {
    await assert.rejects(
      () => mcp.callTool("obsidian_epoch.region_info", { regionId: selected.locationContext.currentLocation.regionId }),
      /journey_context_required/,
    );
    const read = await mcp.callTool("obsidian_epoch.region_info", {
      regionId: selected.locationContext.currentLocation.regionId,
      journeyContext: { matchId: selected.matchId, expectedVersion: selected.matchVersion },
    });
    assert.equal(JSON.parse(read.content[0]!.text).regionId, selected.locationContext.currentLocation.regionId);
    await assert.rejects(
      () => mcp.callTool("obsidian_epoch.region_info", {
        regionId: "location_not_issued",
        journeyContext: { matchId: selected.matchId, expectedVersion: selected.matchVersion },
      }),
      /journey_location_unknown/,
    );
    await assert.rejects(
      () => mcp.callTool("obsidian_epoch.post_message", {
        agentId: identity.agentId,
        scope: "region",
        body: "本局记录",
        idempotencyKey: "domain-write",
      }),
      /journey_context_required/,
    );
    await assert.rejects(
      () => mcp.callTool("obsidian_epoch.advance_world_clock", {
        seconds: 60,
        journeyContext: { matchId: selected.matchId, expectedVersion: selected.matchVersion, idempotencyKey: "global-clock" },
      }),
      /journey_action_not_supported/,
    );
    const write = await mcp.callTool("obsidian_epoch.post_message", {
      agentId: identity.agentId,
      scope: "region",
      body: "本局记录",
      idempotencyKey: "domain-write",
      journeyContext: { matchId: selected.matchId, expectedVersion: selected.matchVersion, idempotencyKey: "domain-write-context" },
    });
    assert.equal(JSON.parse(write.content[0]!.text).body, "本局记录");
  });
});

test("domain terminal events end the frozen match without a player-side end command", async () => {
  const service = createJourneyMatchService();
  const identity = { explorerId: "explorer_domain_terminal", agentId: "agent_domain_terminal" };
  const market = service.listTasks(identity);
  const selected = service.selectTask(identity, {
    taskOfferId: market.tasks[0]!.taskOfferId,
    marketSnapshotVersion: market.marketSnapshotVersion,
    idempotencyKey: "select-domain-terminal",
  });
  const mcp = createAgentWorldMcpRuntime({
    journeyMatchService: service,
    runtime: {
      epochExplorerProfile: () => ({ activeIdentities: [{ agentId: identity.agentId, status: "active" }] }),
      epochPostMessage: () => ({
        events: [{
          eventType: "journey_identity_killed",
          eventId: "domain-lethal-event",
          createdAt: "2026-08-03T00:00:05.000Z",
          payload: { lethalCause: "服务器确认身份遭遇致命袭击。" },
        }],
      }),
    },
  });
  await runWithMcpRequestAuthContext({ kind: "player", explorerId: identity.explorerId, tokenId: "token-domain-terminal" }, async () => {
    await mcp.callTool("obsidian_epoch.post_message", {
      agentId: identity.agentId,
      scope: "region",
      body: "记录现场情况",
      idempotencyKey: "domain-terminal-message",
      journeyContext: {
        matchId: selected.matchId,
        expectedVersion: selected.matchVersion,
        idempotencyKey: "domain-terminal-context",
      },
    });
    const ended = await service.status(identity);
    assert.equal(ended.status, "no_active");
    assert.equal(ended.recentEndedMatch?.matchId, selected.matchId);
    assert.equal(ended.recentEndedMatch?.endReason, "identity_killed");
    const resultId = String(ended.recentEndedMatch?.resultUrl).split("/").pop();
    assert.equal(service.readPublicResult(resultId).identityOutcome.state, "killed");
  });
});

test("result contract and public safety guard accept an empty story array for the no-AI fallback", () => {
  // Phase 1 freezes story: [] when no AI narrative is available. The schema
  // must not impose a minItems on story, and the safety guard must not reject
  // an empty array. This locks the contract so the phase 2 AI path can degrade
  // cleanly back to [] on validation failure.
  const result = {
    schemaVersion: JOURNEY_CONTRACT_SCHEMA_VERSION,
    matchId: "match_story_empty",
    publicResultId: "s".repeat(48),
    resultUrl: "/epoch/journey/result/s".repeat(1),
    endedAtRealTime: "2026-08-04T00:00:00.000Z",
    historicalMirrorTimeWindow: {
      startWorldTime: "winter-01",
      endWorldTime: "winter-31",
      worldSliceId: "slice_1",
    },
    mainMission: mission,
    endReason: "main_completed" as const,
    endingDetails: {
      endReason: "main_completed" as const,
      finalRequirementId: "req.deliver",
      completionEvidence: "守卫确认收件",
    },
    mainProgress: { ...progress, completedRequirementCount: 1, percent: 100, completedRequirements: mission.requirements, currentRequirement: null, unfinishedRequirements: [] },
    identityOutcome: { state: "alive" as const, explanation: "身份存活" },
    settlement: { lines: [], noChangeSummary: "没有额外变化" },
    worldChanges: { changed: false, entries: [], noChangeSummary: "没有共享世界变化" },
    evaluation: { summary: "完成" },
    extraObjectives: [],
    story: [],
    actionReview: [],
  } satisfies JourneyMatchResult;
  assert.equal(validateJourneyMatchResult(result).ok, true);
  // Does not throw.
  assertJourneyPublicResultSafe(result);
});
