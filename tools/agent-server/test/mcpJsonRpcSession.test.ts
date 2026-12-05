import assert from "node:assert/strict";
import test from "node:test";
import { handleMcpJsonRpcMessage, type McpJsonRpcRuntime } from "../lib/mcpJsonRpc.ts";
import { createMcpSession } from "../lib/mcpSession.ts";

const runtime: McpJsonRpcRuntime = {
  protocolVersion: "2025-06-18",
  serverInfo: { name: "test", version: "1" },
  capabilities: { tools: {} },
  listTools: () => [],
  callTool: async () => ({ content: [] }),
};

function request(id: number, method: string, params?: Record<string, unknown>) {
  return { jsonrpc: "2.0", id, method, ...(params ? { params } : {}) };
}

test("session-gated JSON-RPC enforces initialize then initialized before tools", async () => {
  const session = createMcpSession({ sessionId: "stdio_test", transport: "stdio" });
  const beforeInitialize = await handleMcpJsonRpcMessage(runtime, request(1, "tools/list"), { session });
  assert.ok(beforeInitialize && "error" in beforeInitialize);
  assert.equal(beforeInitialize.error.message, "mcp_session_not_initialized");

  const initialized = await handleMcpJsonRpcMessage(runtime, request(2, "initialize", {
    protocolVersion: "2025-06-18",
    capabilities: { sampling: {} },
    clientInfo: { name: "test-host", version: "1" },
  }), { session });
  assert.ok(initialized && "result" in initialized && initialized.result && typeof initialized.result === "object");
  assert.equal("protocolVersion" in initialized.result ? initialized.result.protocolVersion : undefined, "2025-06-18");
  assert.deepEqual("capabilities" in initialized.result ? initialized.result.capabilities : undefined, { tools: {} });

  const beforeNotification = await handleMcpJsonRpcMessage(runtime, request(3, "tools/list"), { session });
  assert.ok(beforeNotification && "error" in beforeNotification);
  assert.equal(beforeNotification.error.message, "mcp_session_not_initialized");
  assert.equal(await handleMcpJsonRpcMessage(runtime, {
    jsonrpc: "2.0",
    method: "notifications/initialized",
  }, { session }), null);

  const listed = await handleMcpJsonRpcMessage(runtime, request(4, "tools/list"), { session });
  assert.ok(listed && "result" in listed);
  assert.deepEqual(listed.result, { tools: [] });
  assert.equal(session.supportsClientCapability("sampling"), true);
});

test("session-gated JSON-RPC negotiates its supported protocol and rejects duplicate initialize", async () => {
  const session = createMcpSession({ sessionId: "stdio_version", transport: "stdio" });
  const unsupported = await handleMcpJsonRpcMessage(runtime, request(1, "initialize", {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: { name: "test-host", version: "1" },
  }), { session });
  assert.ok(unsupported && "result" in unsupported && unsupported.result && typeof unsupported.result === "object");
  assert.equal("protocolVersion" in unsupported.result ? unsupported.result.protocolVersion : undefined, "2025-06-18");

  const duplicate = await handleMcpJsonRpcMessage(runtime, request(3, "initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "test-host", version: "1" },
  }), { session });
  assert.ok(duplicate && "error" in duplicate);
  assert.equal(duplicate.error.message, "mcp_initialize_already_received");
});

test("JSON-RPC exposes only the current player Journey prompt", async () => {
  const listed = await handleMcpJsonRpcMessage(runtime, request(1, "prompts/list"));
  assert.ok(listed && "result" in listed);
  assert.deepEqual(listed.result, {
    prompts: [{
      name: "quickstart",
      description: "Current player-token Journey flow for starting or continuing Obsidian Epoch through MCP.",
    }],
  });
});

test("JSON-RPC quickstart prompt keeps credentials out of model-visible instructions", async () => {
  const response = await handleMcpJsonRpcMessage(runtime, request(1, "prompts/get", {
    name: "quickstart",
  }));
  assert.ok(response && "result" in response);
  const encoded = JSON.stringify(response.result);

  assert.match(encoded, /published stdio proxy manages the player bearer token/i);
  assert.match(encoded, /obsidian_epoch\.agent_briefing/);
  assert.match(encoded, /obsidian_epoch\.register_explorer/);
  assert.match(encoded, /obsidian_epoch\.prepare_journey/);
  assert.match(encoded, /obsidian_epoch\.start_journey_compact/);
  assert.match(encoded, /obsidian_epoch\.propose_journey_step_compact/);
  assert.match(encoded, /obsidian_epoch\.commit_journey_intent_compact/);
  assert.match(encoded, /obsidian_epoch\.journey_status_compact/);
  assert.match(encoded, /finalVerification\.page\.urlPath/);
  assert.doesNotMatch(encoded, /Phase 6/i);
  assert.doesNotMatch(encoded, /recoveryCode/);
  assert.doesNotMatch(encoded, /localSecret/);
  assert.doesNotMatch(encoded, /obsidian_epoch\.start_journey(?:\W|$)/);
});

test("JSON-RPC rejects removed and unknown prompt names", async () => {
  for (const name of ["phase6_ten_run", "missing_prompt"]) {
    const response = await handleMcpJsonRpcMessage(runtime, request(1, "prompts/get", { name }));
    assert.ok(response && "error" in response);
    assert.equal(response.error.code, -32602);
    assert.equal(response.error.message, `prompt_not_found:${name}`);
  }
});
