import assert from "node:assert/strict";
import test from "node:test";

import * as continuationModule from "../lib/epoch/journeyContinuationSession.ts";

type ContinuationStatus = "ready" | "claimed" | "expired" | "revoked";

interface PublicContinuation {
  readonly continuationId: string;
  readonly identityName: string;
  readonly previousSummary: string;
  readonly nextAction: {
    readonly label: string;
    readonly instruction: string;
  };
  readonly status: ContinuationStatus;
  readonly expiresAt: string;
}

interface PlayerAuth {
  readonly kind: "player" | "bootstrap";
  readonly explorerId?: string;
  readonly ownedAgentIds?: readonly string[];
  readonly rawTokenForRedactionTest?: string;
}

interface ClaimResult {
  readonly claimId: string;
  readonly continuationId: string;
  readonly journeyId: string;
  readonly agentId: string;
  readonly identityName: string;
  readonly previousSummary: string;
  readonly nextAction: {
    readonly label: string;
    readonly instruction: string;
  };
  readonly resumeContext: string;
  readonly expiresAt: string;
  readonly duplicate: boolean;
}

interface ContinuationService {
  readonly createSession: (input: {
    readonly journeyId: string;
    readonly resultPageId: string;
    readonly agentId: string;
    readonly ownerExplorerId: string;
    readonly identityName: string;
    readonly previousSummary: string;
    readonly nextAction: {
      readonly label: string;
      readonly instruction: string;
    };
    readonly expiresAt: string;
  }) => Promise<PublicContinuation>;
  readonly readPublic: (continuationId: string) => Promise<PublicContinuation>;
  readonly claim: (input: {
    readonly continuationId: string;
    readonly idempotencyKey: string;
  }, auth?: PlayerAuth) => Promise<ClaimResult>;
  readonly revoke: (continuationId: string) => Promise<void>;
  readonly verifyResumeContext: (resumeContext: string, auth?: PlayerAuth) => Promise<{
    readonly continuationId: string;
    readonly journeyId: string;
    readonly agentId: string;
    readonly claimId: string;
  }>;
}

interface ServiceOptions {
  readonly store: unknown;
  readonly signingKey: {
    readonly keyId: string;
    readonly secret: string;
  };
  readonly now: () => string;
  readonly publicIdFactory: () => string;
  readonly claimIdFactory: () => string;
  readonly logger?: (entry: Readonly<Record<string, unknown>>) => void;
}

const sessionModule = continuationModule as unknown as {
  readonly createInMemoryJourneyContinuationStore?: () => unknown;
  readonly createJourneyContinuationService?: (
    options: ServiceOptions,
  ) => ContinuationService;
};

const NOW = "2026-08-03T00:00:00.000Z";
const FUTURE = "2026-08-10T00:00:00.000Z";
const PAST = "2026-08-02T00:00:00.000Z";
const SIGNING_SECRET = "continuation-signing-secret-private-0123456789";
const OWNER_ID = "explorer_continuation_private";
const AGENT_ID = "agent_continuation_private";

function requireFactories() {
  const createStore = sessionModule.createInMemoryJourneyContinuationStore;
  const createService = sessionModule.createJourneyContinuationService;
  if (!createStore || !createService) {
    assert.fail("persistent Journey continuation store and service factories must be exported");
  }
  return { createStore, createService };
}

function idSequence(prefix: string) {
  let next = 0;
  return () => `${prefix}_${String(++next).padStart(32, "0")}`;
}

function service(
  store: unknown,
  overrides: Partial<ServiceOptions> = {},
): ContinuationService {
  const { createService } = requireFactories();
  return createService({
    store,
    signingKey: {
      keyId: "continuation-key-v1",
      secret: SIGNING_SECRET,
    },
    now: () => NOW,
    publicIdFactory: idSequence("continue"),
    claimIdFactory: idSequence("claim"),
    ...overrides,
  });
}

function sessionInput(overrides: Partial<Parameters<ContinuationService["createSession"]>[0]> = {}) {
  return {
    journeyId: "journey_continuation_contract",
    resultPageId: "page_continuation_contract",
    agentId: AGENT_ID,
    ownerExplorerId: OWNER_ID,
    identityName: "灰港调查员",
    previousSummary: "药单和篡改证据已经送回诊疗站。",
    nextAction: {
      label: "追查封港名单背后的内应",
      instruction: "向灰港守望核对下一批闸门值守记录。",
    },
    expiresAt: FUTURE,
    ...overrides,
  };
}

function playerAuth(overrides: Partial<PlayerAuth> = {}): PlayerAuth {
  return {
    kind: "player",
    explorerId: OWNER_ID,
    ownedAgentIds: [AGENT_ID],
    rawTokenForRedactionTest: "player-token-private",
    ...overrides,
  };
}

test("continuation public read is safe and survives service restart", async () => {
  const { createStore } = requireFactories();
  const store = createStore();
  const publicIds = idSequence("continue_restart");
  const first = service(store, { publicIdFactory: publicIds });
  const created = await first.createSession(sessionInput());
  const restarted = service(store, { publicIdFactory: publicIds });
  const publicView = await restarted.readPublic(created.continuationId);

  assert.deepEqual(Object.keys(publicView).sort(), [
    "continuationId",
    "expiresAt",
    "identityName",
    "nextAction",
    "previousSummary",
    "status",
  ]);
  assert.equal(publicView.status, "ready");
  assert.equal(publicView.identityName, "灰港调查员");
  assert.doesNotMatch(
    JSON.stringify(publicView),
    /agentId|owner|player.?token|resumeContext|signature|continuation-signing-secret/iu,
  );

  const claimed = await restarted.claim({
    continuationId: created.continuationId,
    idempotencyKey: "claim-restart-1",
  }, playerAuth());
  assert.equal(claimed.agentId, AGENT_ID);
  assert.equal(claimed.continuationId, created.continuationId);
  assert.equal(claimed.expiresAt, FUTURE);
  assert.equal(claimed.duplicate, false);

  const afterSecondRestart = service(store, { publicIdFactory: publicIds });
  const verified = await afterSecondRestart.verifyResumeContext(
    claimed.resumeContext,
    playerAuth(),
  );
  assert.equal(verified.claimId, claimed.claimId);
  assert.equal(verified.agentId, AGENT_ID);
});

test("continuation claim enforces auth, ownership, states, and idempotency", async () => {
  const { createStore } = requireFactories();
  const store = createStore();
  const current = service(store, { publicIdFactory: idSequence("continue_matrix") });
  const ready = await current.createSession(sessionInput());

  await assert.rejects(
    () => current.claim({ continuationId: ready.continuationId, idempotencyKey: "claim-no-auth" }),
    /player_auth_required/,
  );
  await assert.rejects(
    () => current.claim(
      { continuationId: ready.continuationId, idempotencyKey: "claim-bootstrap" },
      { kind: "bootstrap" },
    ),
    /player_auth_required/,
  );
  await assert.rejects(
    () => current.claim(
      { continuationId: ready.continuationId, idempotencyKey: "claim-wrong-owner" },
      playerAuth({ explorerId: "explorer_other", ownedAgentIds: ["agent_other"] }),
    ),
    /continuation_identity_mismatch/,
  );
  assert.equal((await current.readPublic(ready.continuationId)).status, "ready");

  await assert.rejects(
    () => current.readPublic("continue_not_found_0000000000000000"),
    /continuation_not_found/,
  );

  const expired = await current.createSession(sessionInput({
    journeyId: "journey_expired",
    resultPageId: "page_expired",
    expiresAt: PAST,
  }));
  await assert.rejects(() => current.readPublic(expired.continuationId), /continuation_expired/);
  await assert.rejects(
    () => current.claim(
      { continuationId: expired.continuationId, idempotencyKey: "claim-expired" },
      playerAuth(),
    ),
    /continuation_expired/,
  );

  const revoked = await current.createSession(sessionInput({
    journeyId: "journey_revoked",
    resultPageId: "page_revoked",
  }));
  await current.revoke(revoked.continuationId);
  await assert.rejects(() => current.readPublic(revoked.continuationId), /continuation_revoked/);
  await assert.rejects(
    () => current.claim(
      { continuationId: revoked.continuationId, idempotencyKey: "claim-revoked" },
      playerAuth(),
    ),
    /continuation_revoked/,
  );

  const firstClaim = await current.claim({
    continuationId: ready.continuationId,
    idempotencyKey: "claim-stable",
  }, playerAuth());
  const duplicate = await current.claim({
    continuationId: ready.continuationId,
    idempotencyKey: "claim-stable",
  }, playerAuth());
  assert.equal(duplicate.claimId, firstClaim.claimId);
  assert.equal(duplicate.resumeContext, firstClaim.resumeContext);
  assert.equal(duplicate.duplicate, true);
  await assert.rejects(
    () => current.claim({
      continuationId: ready.continuationId,
      idempotencyKey: "claim-different",
    }, playerAuth()),
    /continuation_already_claimed/,
  );

  const secondReady = await current.createSession(sessionInput({
    journeyId: "journey_idempotency_conflict",
    resultPageId: "page_idempotency_conflict",
  }));
  await assert.rejects(
    () => current.claim({
      continuationId: secondReady.continuationId,
      idempotencyKey: "claim-stable",
    }, playerAuth()),
    /continuation_idempotency_conflict/,
  );
  assert.equal((await current.readPublic(secondReady.continuationId)).status, "ready");
});

test("continuation resume signatures fail closed and logs redact private values", async () => {
  const { createStore } = requireFactories();
  const logs: Readonly<Record<string, unknown>>[] = [];
  const store = createStore();
  const current = service(store, {
    logger: (entry) => logs.push(entry),
    publicIdFactory: idSequence("continue_redaction"),
  });
  const created = await current.createSession(sessionInput());
  const claimed = await current.claim({
    continuationId: created.continuationId,
    idempotencyKey: "claim-redaction",
  }, playerAuth());

  await assert.rejects(
    () => current.verifyResumeContext(`${claimed.resumeContext}tampered`, playerAuth()),
    /continuation_resume_signature_invalid/,
  );
  await assert.rejects(
    () => current.verifyResumeContext(claimed.resumeContext),
    /player_auth_required/,
  );
  await assert.rejects(
    () => current.verifyResumeContext(
      claimed.resumeContext,
      playerAuth({ explorerId: "explorer_other", ownedAgentIds: ["agent_other"] }),
    ),
    /continuation_identity_mismatch/,
  );

  const serializedLogs = JSON.stringify(logs);
  assert.equal(logs.length > 0, true);
  assert.doesNotMatch(serializedLogs, new RegExp([
    SIGNING_SECRET,
    "player-token-private",
    AGENT_ID,
    OWNER_ID,
    created.continuationId,
    claimed.resumeContext,
  ].join("|"), "u"));
});
