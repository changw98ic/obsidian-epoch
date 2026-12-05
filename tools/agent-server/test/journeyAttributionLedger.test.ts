import assert from "node:assert/strict";
import test from "node:test";

import * as playerJourneyViewModule from "../lib/epoch/playerJourneyView.ts";

type LedgerCategory = "resource" | "item" | "progression" | "world";

interface JourneyAttributionLedgerInput {
  readonly before: Readonly<Record<LedgerCategory, Readonly<Record<string, number>>>>;
  readonly after: Readonly<Record<LedgerCategory, Readonly<Record<string, number>>>>;
  readonly changes: readonly {
    readonly eventId: string;
    readonly category: LedgerCategory;
    readonly objectId: string;
    readonly label: string;
    readonly delta: number;
    readonly reason: string;
    readonly worldKind?: "npc" | "faction" | "region";
  }[];
  readonly sourceEventIds: readonly string[];
}

interface PublicLedgerLine {
  readonly label: string;
  readonly before: number;
  readonly delta: number;
  readonly after: number;
  readonly reason: string;
  readonly evidenceRefs: readonly string[];
}

interface JourneyAttributionLedger {
  readonly resourceChanges: readonly PublicLedgerLine[];
  readonly itemChanges: readonly PublicLedgerLine[];
  readonly progressionChanges: readonly PublicLedgerLine[];
  readonly worldChanges: readonly (PublicLedgerLine & {
    readonly kind: "npc" | "faction" | "region";
  })[];
  readonly noChangeSummary?: string;
}

const ledgerModule = playerJourneyViewModule as unknown as {
  readonly buildJourneyAttributionLedger?: (
    input: JourneyAttributionLedgerInput,
  ) => JourneyAttributionLedger;
};

function snapshots(overrides: Partial<JourneyAttributionLedgerInput> = {}): JourneyAttributionLedgerInput {
  return {
    before: {
      resource: {},
      item: {},
      progression: {},
      world: {},
    },
    after: {
      resource: {},
      item: {},
      progression: {},
      world: {},
    },
    changes: [],
    sourceEventIds: [],
    ...overrides,
  };
}

function build(input: JourneyAttributionLedgerInput): JourneyAttributionLedger {
  const buildJourneyAttributionLedger = ledgerModule.buildJourneyAttributionLedger;
  if (!buildJourneyAttributionLedger) {
    assert.fail("buildJourneyAttributionLedger must be exported by the V3 result builder");
  }
  return buildJourneyAttributionLedger(input);
}

test("Journey attribution ledger shows resource costs and rewards in one closed table", () => {
  const ledger = build(snapshots({
    before: {
      resource: { stamina: 8, coin: 5 },
      item: {},
      progression: {},
      world: {},
    },
    after: {
      resource: { stamina: 6, coin: 8 },
      item: {},
      progression: {},
      world: {},
    },
    changes: [{
      eventId: "event_stamina_cost",
      category: "resource",
      objectId: "stamina",
      label: "体力",
      delta: -2,
      reason: "绕行仓库的行动成本。",
    }, {
      eventId: "event_coin_reward",
      category: "resource",
      objectId: "coin",
      label: "钱币",
      delta: 3,
      reason: "完成护送的结算报酬。",
    }],
    sourceEventIds: ["event_stamina_cost", "event_coin_reward"],
  }));

  assert.deepEqual(ledger.resourceChanges.map((line) => ({
    label: line.label,
    before: line.before,
    delta: line.delta,
    after: line.after,
  })), [{ label: "钱币", before: 5, delta: 3, after: 8 }, {
    label: "体力", before: 8, delta: -2, after: 6,
  }]);
});

test("Journey attribution ledger includes item, progression, and world changes", () => {
  const ledger = build(snapshots({
    before: {
      resource: {},
      item: { bandage: 2 },
      progression: { investigation: 42 },
      world: { lin_zhou: 1, region_gray_harbor: 4 },
    },
    after: {
      resource: {},
      item: { bandage: 1 },
      progression: { investigation: 48 },
      world: { lin_zhou: 3, region_gray_harbor: 5 },
    },
    changes: [{
      eventId: "event_bandage",
      category: "item",
      objectId: "bandage",
      label: "急救绷带",
      delta: -1,
      reason: "为林舟止血。",
    }, {
      eventId: "event_progress",
      category: "progression",
      objectId: "investigation",
      label: "调查进度",
      delta: 6,
      reason: "保留了封港名单残页。",
    }, {
      eventId: "event_npc",
      category: "world",
      objectId: "lin_zhou",
      label: "林舟的信任",
      delta: 2,
      reason: "完成救援。",
      worldKind: "npc",
    }, {
      eventId: "event_region",
      category: "world",
      objectId: "region_gray_harbor",
      label: "灰港",
      delta: 1,
      reason: "夜班避免断药。",
      worldKind: "region",
    }],
    sourceEventIds: ["event_bandage", "event_progress", "event_npc", "event_region"],
  }));

  assert.equal(ledger.itemChanges.length, 1);
  assert.equal(ledger.progressionChanges.length, 1);
  assert.deepEqual(ledger.worldChanges.map((line) => line.kind), ["region", "npc"]);
});

test("Journey attribution ledger rejects a line that does not satisfy before + delta = after", () => {
  assert.throws(() => build(snapshots({
    before: { resource: { coin: 5 }, item: {}, progression: {}, world: {} },
    after: { resource: { coin: 9 }, item: {}, progression: {}, world: {} },
    changes: [{
      eventId: "event_coin_reward",
      category: "resource",
      objectId: "coin",
      label: "钱币",
      delta: 3,
      reason: "完成护送的结算报酬。",
    }],
    sourceEventIds: ["event_coin_reward"],
  })), /journey_attribution_ledger_not_closed:resource:coin:5:3:9/);
});

test("Journey attribution ledger merges duplicate object changes into one net line", () => {
  const ledger = build(snapshots({
    before: { resource: { coin: 5 }, item: {}, progression: {}, world: {} },
    after: { resource: { coin: 8 }, item: {}, progression: {}, world: {} },
    changes: [{
      eventId: "event_coin_first",
      category: "resource",
      objectId: "coin",
      label: "钱币",
      delta: 1,
      reason: "找回药单。",
    }, {
      eventId: "event_coin_second",
      category: "resource",
      objectId: "coin",
      label: "钱币",
      delta: 2,
      reason: "安全护送。",
    }],
    sourceEventIds: ["event_coin_first", "event_coin_second"],
  }));

  assert.equal(ledger.resourceChanges.length, 1);
  assert.equal(ledger.resourceChanges[0]?.delta, 3);
  assert.deepEqual(
    ledger.resourceChanges[0]?.evidenceRefs,
    ["event_coin_first", "event_coin_second"],
  );
});

test("Journey attribution ledger gives an explicit summary when nothing changed", () => {
  const ledger = build(snapshots());
  assert.deepEqual(ledger.resourceChanges, []);
  assert.deepEqual(ledger.itemChanges, []);
  assert.deepEqual(ledger.progressionChanges, []);
  assert.deepEqual(ledger.worldChanges, []);
  assert.match(ledger.noChangeSummary || "", /本局.*无变化/u);
});

test("Journey attribution ledger excludes unrelated concurrent events", () => {
  const ledger = build(snapshots({
    before: { resource: { coin: 5 }, item: {}, progression: {}, world: {} },
    after: { resource: { coin: 8 }, item: {}, progression: {}, world: {} },
    changes: [{
      eventId: "event_journey_reward",
      category: "resource",
      objectId: "coin",
      label: "钱币",
      delta: 3,
      reason: "本局护送报酬。",
    }, {
      eventId: "event_unrelated_trade",
      category: "resource",
      objectId: "coin",
      label: "钱币",
      delta: 100,
      reason: "同时发生但不属于本局的交易。",
    }],
    sourceEventIds: ["event_journey_reward"],
  }));

  assert.equal(ledger.resourceChanges[0]?.delta, 3);
  assert.deepEqual(ledger.resourceChanges[0]?.evidenceRefs, ["event_journey_reward"]);
  assert.equal(JSON.stringify(ledger).includes("event_unrelated_trade"), false);
});
