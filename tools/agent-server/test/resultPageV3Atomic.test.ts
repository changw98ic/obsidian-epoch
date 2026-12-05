import assert from "node:assert/strict";
import test from "node:test";

import { projectEpochEvents } from "../lib/epoch/gameCore.ts";
import {
  createInMemoryJourneyContinuationStore,
  createJourneyContinuationService,
} from "../lib/epoch/journeyContinuationSession.ts";
import type { PlayerJourneyView } from "../lib/epoch/playerJourneyView.ts";
import { resultPageReceipt } from "../lib/epoch/resultPageReceiptRules.ts";
import { createResultPageRuntimeStore } from "../lib/epoch/resultPageRuntimeStore.ts";
import type { EpochResultPagePayload } from "../lib/epoch/runtime.ts";
import { journeyResultMaxFixture } from "./fixtures/journeyResultMaxFixture.ts";

const NOW = "2026-08-03T00:00:00.000Z";
const SIGNING_SECRET = "result-page-atomic-signing-secret-0123456789";

function continuationService() {
  return createJourneyContinuationService({
    store: createInMemoryJourneyContinuationStore(),
    signingKey: { keyId: "continuation-key-v1", secret: SIGNING_SECRET },
    now: () => NOW,
    publicIdFactory: () => journeyResultMaxFixture.view.continuation.publicId,
    claimIdFactory: () => "claim_result_page_atomic_00000001",
  });
}

function payload(journey: PlayerJourneyView): EpochResultPagePayload {
  const body = {
    pageType: "agent_result" as const,
    generatedAt: NOW,
    publicSafeSummary: {
      summaryType: "public_safe_summary" as const,
      source: "server_public_summary" as const,
      text: journey.outcome.summary,
      excludedSourceClasses: [],
    },
    progress: {
      agentId: "agent_atomic_private",
      explorerId: "explorer_atomic_private",
      identity: {
        agentId: "agent_atomic_private",
        explorerId: "explorer_atomic_private",
        identityName: journey.identity.displayName,
      },
      identities: [{
        agentId: "agent_atomic_private",
        explorerId: "explorer_atomic_private",
        identityName: journey.identity.displayName,
      }],
      resources: {},
      latestEvents: [],
    },
    journey,
  } as unknown as Omit<EpochResultPagePayload, "receipt">;
  return {
    ...body,
    receipt: resultPageReceipt(projectEpochEvents([]), body),
  };
}

function prepared(service: ReturnType<typeof continuationService>, journey: PlayerJourneyView) {
  return service.prepareSession({
    journeyId: journey.journeyId,
    agentId: "agent_atomic_private",
    ownerExplorerId: "explorer_atomic_private",
    identityName: journey.identity.displayName,
    previousSummary: journey.outcome.summary,
    nextAction: journey.nextAction,
    expiresAt: journey.continuation.expiresAt,
  });
}

function resultStore(service: ReturnType<typeof continuationService> | {
  readonly createPreparedSession: ReturnType<typeof continuationService>["createPreparedSession"];
}) {
  return createResultPageRuntimeStore({
    clock: () => new Date(NOW),
    idFactory: () => "page_result_atomic_00000001",
    canonicalEpochEvents: () => [],
    journeyContinuationService: service,
    assertExplorerAuth: () => undefined,
    assertOperatorKey: () => undefined,
  });
}

test("V3 result page and continuation commit together", async () => {
  const service = continuationService();
  const store = resultStore(service);
  const journey = journeyResultMaxFixture.view as PlayerJourneyView;
  const result = store.createFromPayload(
    { idempotencyKey: "result-page-atomic-success", explorerId: "explorer_atomic_private" },
    payload(journey),
    prepared(service, journey),
  );

  assert.equal(result.page.payload?.journey?.version, 3);
  assert.equal(store.size(), 1);
  const continuation = await service.readPublic(journey.continuation.publicId);
  assert.equal(continuation.status, "ready");
  assert.equal(continuation.previousSummary, journey.outcome.summary);
});

test("narrative, grade, ledger, or continuation validation failure leaves no public page or session", async () => {
  const base = journeyResultMaxFixture.view as PlayerJourneyView;
  const invalidJourneys: readonly PlayerJourneyView[] = [{
    ...base,
    narrativeBeats: [{
      ...base.narrativeBeats[0]!,
      observedConsequence: "任务完成。",
    }, ...base.narrativeBeats.slice(1)],
  }, {
    ...base,
    grade: { ...base.grade, scoreBps: 10_001 },
  }, {
    ...base,
    settlement: {
      ...base.settlement,
      resourceChanges: [{
        ...base.settlement.resourceChanges[0]!,
        after: base.settlement.resourceChanges[0]!.after + 1,
      }, ...base.settlement.resourceChanges.slice(1)],
    },
  }, {
    ...base,
    continuation: {
      ...base.continuation,
      publicId: "continue_different_atomic_0001",
      resumePath: "/epoch/continue/continue_different_atomic_0001",
    },
  }];

  for (const [index, journey] of invalidJourneys.entries()) {
    const service = continuationService();
    const store = resultStore(service);
    assert.throws(() => store.createFromPayload(
      { idempotencyKey: `result-page-atomic-invalid-${index}` },
      payload(journey),
      prepared(service, base),
    ), /result_page_(?:player_journey|journey_continuation)_invalid/u);
    assert.equal(store.size(), 0);
    await assert.rejects(
      () => service.readPublic(base.continuation.publicId),
      /continuation_not_found/u,
    );
  }
});

test("continuation store failure does not commit the already-validated V3 page", () => {
  const service = continuationService();
  const store = resultStore({
    createPreparedSession: () => {
      throw new Error("continuation_store_unavailable");
    },
  });
  const journey = journeyResultMaxFixture.view as PlayerJourneyView;

  assert.throws(() => store.createFromPayload(
    { idempotencyKey: "result-page-atomic-continuation-failure" },
    payload(journey),
    prepared(service, journey),
  ), /continuation_store_unavailable/u);
  assert.equal(store.size(), 0);
});
