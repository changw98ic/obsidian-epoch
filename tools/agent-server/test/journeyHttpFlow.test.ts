import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { createAgentHttpServer } from "../lib/httpServer.ts";
import { createAgentWorldRuntime } from "../lib/mcpRuntimeCore.ts";
import { PlayerMcpAccessTokenStore } from "../lib/playerMcpAccessTokenStore.ts";

function recoveryCode(explorerId: string): string {
  return Buffer.from(JSON.stringify({ explorerId, localSecret: `${explorerId}:secret` }), "utf8").toString("base64");
}

test("HTTP exposes the canonical player flow and an anonymous visible result page", async () => {
  const explorerId = "explorer_journey_http_flow";
  const runtime = createAgentWorldRuntime({ journey: { worldNow: () => "2026-01-01T08:00:00.000Z" } });
  const issued = runtime.epochIdentity({
    explorerId,
    recoveryCode: recoveryCode(explorerId),
    identityName: "测试身份",
    idempotencyKey: "journey-http-identity",
  });
  assert.ok("value" in issued);
  const tokenStore = await PlayerMcpAccessTokenStore.open();
  const token = await tokenStore.issue({ explorerId, ttlMs: 60_000 });
  const server = createAgentHttpServer({ runtime, playerMcpAccessTokens: tokenStore });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const request = async (path: string, init: RequestInit = {}) => {
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...(init.headers || {}),
      },
    });
    return { response, text: await response.text() };
  };
  const playerRequest = (path: string, init: RequestInit = {}) => request(path, {
    ...init,
    headers: { authorization: `Bearer ${token.bearerToken}`, ...(init.headers || {}) },
  });

  try {
    const unauthenticated = await request("/api/epoch/journey/tasks");
    assert.equal(unauthenticated.response.status, 401);
    assert.equal(JSON.parse(unauthenticated.text).error, "player_auth_required");

    const marketResponse = await playerRequest("/api/epoch/journey/tasks");
    assert.equal(marketResponse.response.status, 200, marketResponse.text);
    const market = JSON.parse(marketResponse.text) as { readonly marketSnapshotVersion: number; readonly tasks: readonly Record<string, unknown>[] };
    const selectedResponse = await playerRequest("/api/epoch/journey/tasks/select", {
      method: "POST",
      body: JSON.stringify({
        taskOfferId: market.tasks[0]!.taskOfferId,
        marketSnapshotVersion: market.marketSnapshotVersion,
        idempotencyKey: "journey-http-select",
      }),
    });
    assert.equal(selectedResponse.response.status, 200, selectedResponse.text);
    const selected = JSON.parse(selectedResponse.text) as Record<string, unknown>;
    const locationContext = selected.locationContext as { readonly currentLocation: { readonly name: string } };
    const statusResponse = await playerRequest("/api/epoch/journey/status");
    const active = JSON.parse(statusResponse.text) as Record<string, unknown>;
    const firstBranchTitle = ((((active.mainProgress as Record<string, unknown>).branchGroups as Array<Record<string, unknown>>)[0]?.routes as Array<Record<string, unknown>>)[0]?.childTasks as Array<Record<string, unknown>>)[0]?.title;
    const actionResponse = await playerRequest("/api/epoch/journey/act", {
      method: "POST",
      body: JSON.stringify({
        intentText: `前往${locationContext.currentLocation.name}，${String(firstBranchTitle || "按服务器要求完成现场行动")}，完整抵达并完成签收，留下可核验记录。`,
        journeyContext: { matchId: selected.matchId, expectedVersion: selected.matchVersion, idempotencyKey: "journey-http-action" },
      }),
    });
    assert.equal(actionResponse.response.status, 200, actionResponse.text);
    const action = JSON.parse(actionResponse.text) as { readonly state: string; readonly resultUrl: string; readonly matchVersion: number };
    assert.equal(action.state, "ended");
    assert.match(action.resultUrl, /^\/epoch\/journey\/result\/[A-Za-z0-9_-]{32,}$/u);

    const html = await request(action.resultUrl);
    assert.equal(html.response.status, 200, html.text);
    assert.match(html.response.headers.get("content-type") || "", /text\/html/);
    assert.match(html.text, /本局收获与消耗/);
    assert.match(html.text, /任务完成/);
    assert.doesNotMatch(html.text, /审计模式/);
    assert.doesNotMatch(html.text, /任务开始|行动经过|结果|结局|主线进度|共享世界变化|行动花费|公开结果编号/);
    assert.doesNotMatch(html.text, /身份|主线要求组|服务器核验|服务器执行了/);
    assert.doesNotMatch(html.text, /下一行动|续局|optionId|continuation/);

    const auditHtml = await request(`${action.resultUrl}?view=audit`);
    assert.equal(auditHtml.response.status, 200, auditHtml.text);
    assert.match(auditHtml.text, /审计模式/);
    assert.match(auditHtml.text, /主线进度/);
    assert.match(auditHtml.text, /共享世界变化/);
    assert.match(auditHtml.text, /行动花费/);
    assert.match(auditHtml.text, /服务器结果/);
    assert.doesNotMatch(auditHtml.text, /下一行动|续局|optionId|continuation/);

    const json = await request(action.resultUrl, { headers: { accept: "application/json" } });
    assert.equal(json.response.status, 200, json.text);
    const result = JSON.parse(json.text) as Record<string, unknown>;
    assert.equal(result.endReason, "main_completed");
    assert.equal((result.mainProgress as Record<string, unknown>).percent, 100);
    const actionReview = result.actionReview as Array<Record<string, unknown>>;
    assert.equal((actionReview[0]?.resolvedAction as Record<string, unknown>).title, "护送补给车");

    const oldContinuation = await request("/epoch/continue/old-result-token");
    assert.equal(oldContinuation.response.status, 404);
    const oldResult = await request("/epoch/result/old-page-id");
    assert.equal(oldResult.response.status, 404);

    const afterEnd = await playerRequest("/api/epoch/journey/act", {
      method: "POST",
      body: JSON.stringify({
        intentText: "再次行动",
        journeyContext: { matchId: selected.matchId, expectedVersion: action.matchVersion, idempotencyKey: "journey-http-after-end" },
      }),
    });
    assert.equal(afterEnd.response.status, 409);
    assert.equal(JSON.parse(afterEnd.text).error, "journey_match_ended");
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
