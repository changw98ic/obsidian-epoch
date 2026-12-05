import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";

import {
  createInMemoryJourneyContinuationStore,
  createJourneyContinuationService,
} from "../lib/epoch/journeyContinuationSession.ts";
import { createAgentHttpServer } from "../lib/httpServer.ts";
import { handleMcpJsonRpcMessage } from "../lib/mcpJsonRpc.ts";
import { runWithMcpRequestAuthContext } from "../lib/mcpRequestAuthContext.ts";
import { createAgentWorldMcpRuntime } from "../lib/mcpTools.ts";
import { PlayerMcpAccessTokenStore } from "../lib/playerMcpAccessTokenStore.ts";

const EXPLORER_ID = "explorer_continuation_mcp_owner";
const OTHER_EXPLORER_ID = "explorer_continuation_mcp_other";
const NOW = "2026-08-03T00:00:00.000Z";
let continuationSequence = 0;

function recoveryCode(explorerId: string, localSecret: string): string {
  return Buffer.from(JSON.stringify({ explorerId, localSecret }), "utf8").toString("base64");
}

function textPayload(
  result: Awaited<ReturnType<ReturnType<typeof createAgentWorldMcpRuntime>["callTool"]>>,
) {
  return JSON.parse(result.content[0]?.text || "{}") as Record<string, unknown>;
}

function continuationService() {
  return createJourneyContinuationService({
    store: createInMemoryJourneyContinuationStore(),
    signingKey: {
      keyId: "continuation-mcp-test-v1",
      secret: "continuation-mcp-test-signing-key-0123456789",
    },
    now: () => NOW,
    publicIdFactory: () => `continue_mcp_${String(++continuationSequence).padStart(32, "0")}`,
    claimIdFactory: () => `claim_mcp_${String(continuationSequence).padStart(32, "0")}`,
  });
}

async function createIdentity(
  mcp: ReturnType<typeof createAgentWorldMcpRuntime>,
  explorerId: string,
  suffix: string,
) {
  const result = textPayload(await mcp.callTool("obsidian_epoch.identity", {
    explorerId,
    recoveryCode: recoveryCode(explorerId, `continuation-mcp-secret-${suffix}`),
    identityName: suffix.includes("owner") ? "灰港调查员" : "异乡观察员",
    idempotencyKey: `continuation-mcp-identity-${suffix}`,
  }));
  return String((result.value as Record<string, unknown>).agentId);
}

function sessionInput(agentId: string, suffix: string) {
  return {
    journeyId: `journey_continuation_mcp_${suffix}`,
    resultPageId: `page_continuation_mcp_${suffix}`,
    agentId,
    ownerExplorerId: EXPLORER_ID,
    identityName: "灰港调查员",
    previousSummary: "药单和证据已经送回诊疗站。",
    nextAction: {
      label: "追查封港名单背后的内应",
      instruction: "向灰港守望核对下一批闸门值守记录。",
    },
    expiresAt: "2026-08-10T00:00:00.000Z",
  };
}

async function postTool(
  baseUrl: string,
  bearerToken: string | undefined,
  args: Record<string, unknown>,
) {
  const response = await fetch(`${baseUrl}/api/epoch/mcp/tools/call`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(bearerToken ? { authorization: `Bearer ${bearerToken}` } : {}),
    },
    body: JSON.stringify({ name: "obsidian_epoch.resume_journey", arguments: args }),
  });
  return {
    status: response.status,
    body: await response.json() as Record<string, unknown>,
  };
}

test("resume_journey registry uses player auth and returns the persisted claim contract", async () => {
  const service = continuationService();
  const mcp = createAgentWorldMcpRuntime({ journeyContinuationService: service });
  const ownerAgentId = await createIdentity(mcp, EXPLORER_ID, "owner");
  await createIdentity(mcp, OTHER_EXPLORER_ID, "other");
  const created = await service.createSession(sessionInput(ownerAgentId, "direct"));
  const tool = mcp.listTools().find((entry) => entry.name === "obsidian_epoch.resume_journey");
  assert.ok(tool);
  assert.equal(tool.inputSchema.additionalProperties, false);
  assert.deepEqual(tool.inputSchema.required, ["continuationId", "idempotencyKey"]);

  const stdioError = await handleMcpJsonRpcMessage(mcp, {
    jsonrpc: "2.0",
    id: "resume-stdio-anonymous",
    method: "tools/call",
    params: {
      name: "obsidian_epoch.resume_journey",
      arguments: {
        continuationId: created.continuationId,
        idempotencyKey: "continuation-stdio-anonymous",
      },
    },
  });
  assert.deepEqual((stdioError as Record<string, unknown>).error, {
    code: -32001,
    message: "player_auth_required",
  });

  await assert.rejects(
    () => mcp.callTool("obsidian_epoch.resume_journey", {
      continuationId: created.continuationId,
      idempotencyKey: "continuation-direct-anonymous",
    }),
    /player_auth_required/u,
  );
  await assert.rejects(
    () => runWithMcpRequestAuthContext({ kind: "bootstrap" }, () => mcp.callTool(
      "obsidian_epoch.resume_journey",
      { continuationId: created.continuationId, idempotencyKey: "continuation-direct-bootstrap" },
    )),
    /player_auth_required/u,
  );
  await assert.rejects(
    () => runWithMcpRequestAuthContext({
      kind: "player",
      explorerId: OTHER_EXPLORER_ID,
      tokenId: "token_other",
    }, () => mcp.callTool("obsidian_epoch.resume_journey", {
      continuationId: created.continuationId,
      idempotencyKey: "continuation-direct-other",
    })),
    /continuation_identity_mismatch/u,
  );

  const claimed = textPayload(await runWithMcpRequestAuthContext({
    kind: "player",
    explorerId: EXPLORER_ID,
    tokenId: "token_owner",
  }, () => mcp.callTool("obsidian_epoch.resume_journey", {
    continuationId: created.continuationId,
    idempotencyKey: "continuation-direct-owner",
  })));
  const continuation = claimed.continuation as Record<string, unknown>;
  assert.equal(claimed.ok, true);
  assert.equal(claimed.duplicate, false);
  assert.equal(continuation.status, "claimed");
  assert.equal(continuation.continuationId, created.continuationId);
  assert.equal((continuation.identity as Record<string, unknown>).agentId, ownerAgentId);
  assert.equal(typeof continuation.resumeContext, "string");

  const replay = textPayload(await runWithMcpRequestAuthContext({
    kind: "player",
    explorerId: EXPLORER_ID,
    tokenId: "token_owner",
  }, () => mcp.callTool("obsidian_epoch.resume_journey", {
    continuationId: created.continuationId,
    idempotencyKey: "continuation-direct-owner",
  })));
  assert.equal(replay.duplicate, true);
  assert.equal(
    (replay.continuation as Record<string, unknown>).resumeContext,
    continuation.resumeContext,
  );

  const ownerAuth = {
    kind: "player" as const,
    explorerId: EXPLORER_ID,
    tokenId: "token_owner",
  };
  const briefing = textPayload(await runWithMcpRequestAuthContext(ownerAuth, () => mcp.callTool(
    "obsidian_epoch.agent_briefing",
    { resumeContext: continuation.resumeContext },
  )));
  assert.equal(briefing.canonicalAgentId, ownerAgentId);
  assert.equal(briefing.identityExists, true);

  const prepared = textPayload(await runWithMcpRequestAuthContext(ownerAuth, () => mcp.callTool(
    "obsidian_epoch.prepare_journey",
    {
      resumeContext: continuation.resumeContext,
      destinationRegionId: "region_gray_harbor",
      mandate: { objective: "追查封港名单背后的内应" },
      idempotencyKey: "continuation-prepare-next-journey",
    },
  )));
  assert.equal(
    ((prepared.journey as Record<string, unknown>).agentId),
    ownerAgentId,
  );

  await assert.rejects(
    () => runWithMcpRequestAuthContext(ownerAuth, () => mcp.callTool(
      "obsidian_epoch.agent_briefing",
      { resumeContext: `${continuation.resumeContext}tampered` },
    )),
    /continuation_resume_signature_invalid/u,
  );
  const tamperedResumeContext = `${continuation.resumeContext}tampered-for-audit`;
  await assert.rejects(
    () => runWithMcpRequestAuthContext(ownerAuth, () => mcp.callTool(
      "obsidian_epoch.prepare_journey",
      {
        resumeContext: tamperedResumeContext,
        destinationRegionId: "region_gray_harbor",
        mandate: { objective: "尝试绕过续局签名" },
        idempotencyKey: "continuation-prepare-tampered-context",
      },
    )),
    /continuation_resume_signature_invalid/u,
  );
  const rejectedEvents = mcp.runtime.epochEvents({
    eventType: "command_rejected",
    limit: 20,
  }).events;
  const rejectedContinuation = rejectedEvents.find((event) => (
    event.payload.command === "obsidian_epoch.prepare_journey"
    && event.payload.errorCode === "continuation_resume_signature_invalid"
  ));
  assert.ok(rejectedContinuation);
  const rejectedPayload = JSON.stringify(rejectedContinuation.payload);
  assert.equal(rejectedPayload.includes(tamperedResumeContext), false);
  assert.equal(rejectedPayload.includes(created.continuationId), false);
  assert.equal(
    (rejectedContinuation.payload.inputSummary as Record<string, unknown>).resumeContext,
    "[redacted]",
  );
  const tamperedJsonRpc = await runWithMcpRequestAuthContext(ownerAuth, () => (
    handleMcpJsonRpcMessage(mcp, {
      jsonrpc: "2.0",
      id: "continuation-tampered-json-rpc",
      method: "tools/call",
      params: {
        name: "obsidian_epoch.agent_briefing",
        arguments: { resumeContext: tamperedResumeContext },
      },
    })
  ));
  assert.deepEqual((tamperedJsonRpc as Record<string, unknown>).error, {
    code: -32602,
    message: "continuation_resume_signature_invalid",
  });
  const tamperedErrorPayload = JSON.stringify(tamperedJsonRpc);
  assert.equal(tamperedErrorPayload.includes(tamperedResumeContext), false);
  assert.equal(tamperedErrorPayload.includes(created.continuationId), false);
  await assert.rejects(
    () => runWithMcpRequestAuthContext(ownerAuth, () => mcp.callTool(
      "obsidian_epoch.agent_briefing",
      { agentId: "agent_other_identity", resumeContext: continuation.resumeContext },
    )),
    /continuation_identity_mismatch/u,
  );

  await service.revoke(created.continuationId);
  await assert.rejects(
    () => runWithMcpRequestAuthContext(ownerAuth, () => mcp.callTool(
      "obsidian_epoch.agent_briefing",
      { resumeContext: continuation.resumeContext },
    )),
    /continuation_revoked/u,
  );
});

test("HTTP MCP forwards only a valid owning player token to resume_journey", async () => {
  const service = continuationService();
  const runtimeMcp = createAgentWorldMcpRuntime({ journeyContinuationService: service });
  const ownerAgentId = await createIdentity(runtimeMcp, EXPLORER_ID, "http-owner");
  await createIdentity(runtimeMcp, OTHER_EXPLORER_ID, "http-other");
  const ownerContinuation = await service.createSession(sessionInput(ownerAgentId, "http-owner"));
  const mismatchContinuation = await service.createSession(sessionInput(
    ownerAgentId,
    "http-other-attempt",
  ));
  const tokenStore = await PlayerMcpAccessTokenStore.open();
  const ownerToken = await tokenStore.issue({ explorerId: EXPLORER_ID, ttlMs: 60_000 });
  const otherToken = await tokenStore.issue({ explorerId: OTHER_EXPLORER_ID, ttlMs: 60_000 });
  const bootstrapToken = "continuation-bootstrap-token-at-least-32-characters";
  const server = createAgentHttpServer({
    runtime: runtimeMcp.runtime,
    journeyContinuationService: service,
    playerMcpAccessTokens: tokenStore,
    mcpBearerToken: bootstrapToken,
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    for (const bearerToken of [undefined, "invalid-player-token", bootstrapToken]) {
      const rejected = await postTool(baseUrl, bearerToken, {
        continuationId: ownerContinuation.continuationId,
        idempotencyKey: `continuation-http-rejected-${bearerToken || "anonymous"}`,
      });
      assert.equal(rejected.status, 401);
      assert.equal(rejected.body.error, "player_auth_required");
    }

    const mismatch = await postTool(baseUrl, otherToken.bearerToken, {
      continuationId: mismatchContinuation.continuationId,
      idempotencyKey: "continuation-http-other-player",
    });
    assert.equal(mismatch.status, 403);
    assert.equal(mismatch.body.error, "continuation_identity_mismatch");
    const mismatchErrorPayload = JSON.stringify(mismatch.body);
    assert.equal(mismatchErrorPayload.includes(mismatchContinuation.continuationId), false);
    assert.equal(mismatchErrorPayload.includes(otherToken.bearerToken), false);

    const rejectedEvents = runtimeMcp.runtime.epochEvents({
      eventType: "command_rejected",
      limit: 20,
    }).events;
    const rejectedMismatch = rejectedEvents.find((event) => (
      event.payload.command === "obsidian_epoch.resume_journey"
      && event.payload.errorCode === "continuation_identity_mismatch"
    ));
    assert.ok(rejectedMismatch);
    assert.equal(
      (rejectedMismatch.payload.inputSummary as Record<string, unknown>).continuationId,
      "[redacted]",
    );
    const rejectedMismatchPayload = JSON.stringify(rejectedMismatch.payload);
    assert.equal(rejectedMismatchPayload.includes(mismatchContinuation.continuationId), false);
    assert.equal(rejectedMismatchPayload.includes(otherToken.bearerToken), false);

    const accepted = await postTool(baseUrl, ownerToken.bearerToken, {
      continuationId: ownerContinuation.continuationId,
      idempotencyKey: "continuation-http-owner-player",
    });
    assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
    const payload = JSON.parse(String(
      (accepted.body.content as readonly { readonly text: string }[])[0]?.text,
    )) as Record<string, unknown>;
    assert.equal(payload.ok, true);
    assert.equal(
      (payload.continuation as Record<string, unknown>).continuationId,
      ownerContinuation.continuationId,
    );
    const acceptedResumeContext = String(
      (payload.continuation as Record<string, unknown>).resumeContext,
    );
    const healthResponse = await fetch(`${baseUrl}/api/health`);
    const healthPayload = await healthResponse.json() as Record<string, unknown>;
    const serializedMetrics = JSON.stringify(
      ((healthPayload.checks as Record<string, unknown>).mcp as Record<string, unknown>),
    );
    for (const sensitiveValue of [
      ownerContinuation.continuationId,
      acceptedResumeContext,
      ownerToken.bearerToken,
      otherToken.bearerToken,
      bootstrapToken,
    ]) {
      assert.equal(serializedMetrics.includes(sensitiveValue), false);
    }
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});
