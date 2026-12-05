import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";

import {
  createInMemoryJourneyContinuationStore,
  createJourneyContinuationService,
} from "../lib/epoch/journeyContinuationSession.ts";
import { createAgentHttpServer } from "../lib/httpServer.ts";
import { createAgentWorldRuntime } from "../lib/mcpRuntimeCore.ts";

const NOW = "2026-08-03T00:00:00.000Z";
const FUTURE = "2026-08-10T00:00:00.000Z";
let publicIdSequence = 0;

function continuationService() {
  return createJourneyContinuationService({
    store: createInMemoryJourneyContinuationStore(),
    signingKey: {
      keyId: "continuation-http-test-v1",
      secret: "continuation-http-test-signing-key-0123456789",
    },
    now: () => NOW,
    publicIdFactory: () => `continue_http_${String(++publicIdSequence).padStart(32, "0")}`,
    claimIdFactory: () => "claim_http_000000000000000000000000000001",
  });
}

function input(overrides: Readonly<Record<string, unknown>> = {}) {
  return {
    journeyId: `journey_http_${publicIdSequence + 1}`,
    resultPageId: `page_http_${publicIdSequence + 1}`,
    agentId: "agent_http_private",
    ownerExplorerId: "explorer_http_private",
    identityName: "灰港<调查员>",
    previousSummary: "药单与证据已经安全送回。",
    nextAction: {
      label: "追查被改写的账页",
      instruction: "回到灰港民务所核对下一页账目。",
    },
    expiresAt: FUTURE,
    ...overrides,
  };
}

async function listen(server: ReturnType<typeof createAgentHttpServer>) {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.address() as AddressInfo;
  return `http://127.0.0.1:${address.port}`;
}

async function close(server: ReturnType<typeof createAgentHttpServer>) {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}

test("public continuation JSON and HTML expose only safe no-store context", async () => {
  const service = continuationService();
  const created = await service.createSession(input());
  const server = createAgentHttpServer({
    runtime: createAgentWorldRuntime(),
    journeyContinuationService: service,
  });
  const baseUrl = await listen(server);
  try {
    const apiResponse = await fetch(`${baseUrl}/api/epoch/continuations/${created.continuationId}`);
    assert.equal(apiResponse.status, 200);
    assert.match(apiResponse.headers.get("cache-control") || "", /no-store/u);
    assert.equal(apiResponse.headers.get("referrer-policy"), "no-referrer");
    const api = await apiResponse.json() as Record<string, unknown>;
    assert.deepEqual(api, {
      ok: true,
      continuation: {
        identityName: "灰港<调查员>",
        previousSummary: "药单与证据已经安全送回。",
        nextAction: {
          label: "追查被改写的账页",
          instruction: "回到灰港民务所核对下一页账目。",
        },
        status: "ready",
        expiresAt: FUTURE,
      },
    });

    const pageResponse = await fetch(`${baseUrl}/epoch/continue/${created.continuationId}`);
    assert.equal(pageResponse.status, 200);
    assert.match(pageResponse.headers.get("cache-control") || "", /no-store/u);
    assert.equal(pageResponse.headers.get("referrer-policy"), "no-referrer");
    const html = await pageResponse.text();
    assert.match(html, /灰港&lt;调查员&gt;/u);
    assert.match(html, /上一局结论/u);
    assert.match(html, /下一行动/u);
    assert.doesNotMatch(html, /agent_http_private|explorer_http_private|resumeContext|player.?token/iu);
    assert.doesNotMatch(JSON.stringify(api), /agent_http_private|explorer_http_private|resumeContext|player.?token/iu);
  } finally {
    await close(server);
  }
});

test("public continuation routes distinguish missing, expired, revoked, and malformed ids", async () => {
  const service = continuationService();
  const expired = await service.createSession(input({
    journeyId: "journey_http_expired",
    resultPageId: "page_http_expired",
    expiresAt: "2026-08-02T00:00:00.000Z",
  }));
  const revoked = await service.createSession(input({
    journeyId: "journey_http_revoked",
    resultPageId: "page_http_revoked",
  }));
  await service.revoke(revoked.continuationId);
  const server = createAgentHttpServer({
    runtime: createAgentWorldRuntime(),
    journeyContinuationService: service,
  });
  const baseUrl = await listen(server);
  try {
    const cases = [
      ["/api/epoch/continuations/continue_missing_000000000000000000", 404, "continuation_not_found"],
      [`/api/epoch/continuations/${expired.continuationId}`, 410, "continuation_expired"],
      [`/api/epoch/continuations/${revoked.continuationId}`, 410, "continuation_revoked"],
      ["/api/epoch/continuations/short", 400, "continuation_request_invalid"],
    ] as const;
    for (const [path, status, error] of cases) {
      const response = await fetch(`${baseUrl}${path}`);
      assert.equal(response.status, status, path);
      assert.equal(response.headers.get("referrer-policy"), "no-referrer");
      assert.match(response.headers.get("cache-control") || "", /no-store/u);
      assert.deepEqual(await response.json(), { error });
    }

    const expiredPage = await fetch(`${baseUrl}/epoch/continue/${expired.continuationId}`);
    assert.equal(expiredPage.status, 410);
    assert.match(await expiredPage.text(), /这段续局已过期/u);
    const revokedPage = await fetch(`${baseUrl}/epoch/continue/${revoked.continuationId}`);
    assert.equal(revokedPage.status, 410);
    assert.match(await revokedPage.text(), /这段续局已撤销/u);
  } finally {
    await close(server);
  }
});
