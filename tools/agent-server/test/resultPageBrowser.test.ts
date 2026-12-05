import assert from "node:assert/strict";
import { before, test } from "node:test";

import { renderEpochResultPageHtml } from "../lib/resultPageHtml.ts";
import { journeyResultMaxFixture } from "./fixtures/journeyResultMaxFixture.ts";
import {
  auditResultPageHtml,
  type ResultPageBrowserMetric,
  type ResultPageViewportSpec,
} from "./support/resultPageBrowserAudit.ts";

const VIEWPORTS: readonly ResultPageViewportSpec[] = [{
  name: "desktop-wide",
  width: 1_440,
  height: 900,
  mobile: false,
}, {
  name: "desktop",
  width: 1_280,
  height: 800,
  mobile: false,
}, {
  name: "mobile",
  width: 390,
  height: 844,
  mobile: true,
}];

const EXPECTED_SECTION_ORDER = [
  "summary",
  "causality",
  "settlement",
  "continuation",
  "links",
  "verification",
];

function pageForBrowserTest() {
  const fixture = journeyResultMaxFixture.view;
  return {
    pageId: "page_browser_fixture",
    createdAt: "2026-08-03T00:00:00.000Z",
    urlPath: "/epoch/result/page_browser_fixture?shareToken=browser-fixture&shareVersion=1",
    status: "active",
    shareVersion: 1,
    publicSafeSummary: {
      summaryType: "public_safe_summary",
      source: "server_public_summary",
      text: fixture.outcome.summary,
      excludedSourceClasses: [],
    },
    payload: {
      pageType: "agent_result",
      generatedAt: "2026-08-03T00:00:00.000Z",
      publicSafeSummary: {
        summaryType: "public_safe_summary",
        source: "server_public_summary",
        text: fixture.outcome.summary,
        excludedSourceClasses: [],
      },
      progress: {
        agentId: "agent_browser_fixture_private",
        explorerId: "explorer_browser_fixture_private",
        identity: {
          agentId: "agent_browser_fixture_private",
          explorerId: "explorer_browser_fixture_private",
          identityName: fixture.identity.displayName,
        },
        identities: [],
        latestEvents: [{
          eventId: "event_browser_fixture_private",
          eventType: journeyResultMaxFixture.auditSource.internalEventType,
          aggregateType: "journey",
          aggregateId: fixture.journeyId,
          createdAt: "2026-08-03T00:00:00.000Z",
          payload: { outcomeSummary: fixture.outcome.summary },
        }],
        resources: { stamina: 6, coin: 8 },
        inventoryItems: [],
      },
      journey: fixture,
      regionalContext: {
        regionId: "region_gray_harbor",
        regionControl: null,
        messages: [],
        news: [],
        commissions: [],
        raids: [],
        retaliations: [],
        traces: [],
      },
      publicPages: {
        world: "/epoch/world",
        agent: "/epoch/agent/public-browser-fixture",
        explorer: "/epoch/explorer/public-browser-fixture",
      },
      receipt: {
        receiptType: "server_result_receipt",
        payloadHash: "sha256:browser-fixture",
        generatedAt: "2026-08-03T00:00:00.000Z",
        channelClass: "agent_native",
        deliveryTrust: "user_verified_web",
        playMode: "agent_native",
        trustTier: "server_settled",
        focus: { kind: "journey", id: fixture.journeyId },
        trustClasses: [],
        trustedExecution: [],
        canonicalEvents: [{
          eventId: "event_browser_fixture_private",
          eventType: "information_acquisition",
          aggregateType: "journey",
          aggregateId: fixture.journeyId,
          trustClass: "server_settled",
          createdAt: "2026-08-03T00:00:00.000Z",
          auditUrl: "/epoch/audit/event_browser_fixture_private",
        }],
      },
    },
  } as unknown as Parameters<typeof renderEpochResultPageHtml>[0];
}

let metrics: readonly ResultPageBrowserMetric[] = [];

before(async () => {
  metrics = await auditResultPageHtml(
    renderEpochResultPageHtml(pageForBrowserTest()),
    VIEWPORTS,
  );
});

function metric(name: ResultPageViewportSpec["name"]) {
  const found = metrics.find((candidate) => candidate.name === name);
  assert.ok(found, `missing browser metric: ${name}`);
  return found;
}

function occurrenceCount(source: string, value: string) {
  return source.split(value).length - 1;
}

test("result page browser keeps the player decision sections in one canonical order", () => {
  for (const current of metrics) {
    assert.deepEqual(current.sectionOrder, EXPECTED_SECTION_ORDER);
    assert.equal(current.continuationButtonCount, 1);
    assert.equal(current.continuationButtonText, "复制续局信息");
    assert.equal(current.forbiddenCtaCount, 0);
    assert.equal(current.ledgerLineCount, 8);
  }
});

test("result page desktop geometry keeps the title and grade in the first screen", () => {
  for (const name of ["desktop-wide", "desktop"] as const) {
    const current = metric(name);
    assert.notEqual(current.h1Top, null);
    assert.equal((current.h1Top || 0) <= 160, true, `${name}: h1Top=${current.h1Top}`);
    assert.equal(
      current.h1Lines.some((line) => /^\p{Script=Han}$/u.test(line)),
      false,
      `${name}: h1Lines=${JSON.stringify(current.h1Lines)}`,
    );
    assert.notEqual(current.summaryTop, null);
    assert.equal((current.summaryTop || 0) < current.height, true, `${name}: summaryTop=${current.summaryTop}`);
  }
});

test("result page mobile geometry reaches settlement and continuation within three screens", () => {
  const mobile = metric("mobile");
  assert.equal(mobile.scrollWidth <= mobile.width, true, `scrollWidth=${mobile.scrollWidth}`);
  assert.notEqual(mobile.summaryTop, null);
  assert.equal((mobile.summaryTop || 0) < mobile.height, true, `summaryTop=${mobile.summaryTop}`);
  assert.notEqual(mobile.settlementTop, null);
  assert.equal((mobile.settlementTop || 0) < mobile.height * 2, true, `settlementTop=${mobile.settlementTop}`);
  assert.notEqual(mobile.continuationBottom, null);
  assert.equal(
    (mobile.continuationBottom || 0) <= mobile.height * 3,
    true,
    `continuationBottom=${mobile.continuationBottom}`,
  );
});

test("result page browser shows each canonical result and settlement field once", () => {
  const visible = metric("desktop").defaultVisibleText;
  const journey = journeyResultMaxFixture.view;
  const ledgerLines = [
    ...journey.settlement.resourceChanges,
    ...journey.settlement.itemChanges,
    ...journey.settlement.progressionChanges,
    ...journey.settlement.worldChanges,
  ];

  assert.equal(occurrenceCount(visible, journey.mission.objective), 1);
  assert.equal(occurrenceCount(visible, journey.outcome.summary), 1);
  assert.equal(occurrenceCount(visible, `评级：${journey.grade.tier}`), 1);
  assert.deepEqual(metric("desktop").ledgerLabels, ledgerLines.map((line) => line.label));
});

test("result page copies the same credential-free handoff through clipboard and fallback", () => {
  const current = metric("mobile");
  const journey = journeyResultMaxFixture.view;
  const expectedStatus = "已复制；交给已连接黑曜纪元 MCP 的 Agent 后才会续局";

  assert.equal(current.copiedText, current.fallbackCopiedText);
  assert.match(current.copiedText, new RegExp(`^身份：${journey.identity.displayName}$`, "mu"));
  assert.match(current.copiedText, new RegExp(`^上一局结论：${journey.outcome.summary}$`, "mu"));
  assert.match(current.copiedText, new RegExp(`^下一行动：${journey.nextAction.label}——${journey.nextAction.instruction}$`, "mu"));
  assert.match(
    current.copiedText,
    /^续局地址：http:\/\/127\.0\.0\.1:\d+\/epoch\/continue\/continue_fixture_max$/mu,
  );
  assert.doesNotMatch(
    current.copiedText,
    /agentId|explorerId|obsidian_epoch|resume_journey|playerToken|continuationToken|token|signature|MCP|已同步|已续局/iu,
  );
  assert.equal(current.copyStatusText, expectedStatus);
  assert.equal(current.fallbackCopyStatusText, expectedStatus);
  assert.match(current.locationAfterCopy, /^http:\/\/127\.0\.0\.1:\d+\/epoch\/result\/browser-audit$/u);
});

test("result page browser exposes one main landmark, ordered headings, and named related navigation", () => {
  for (const current of metrics) {
    assert.equal(current.mainCount, 1);
    assert.equal(current.h1Count, 1);
    assert.equal(current.relatedNavCount, 1);
    assert.equal(current.headings[0]?.level, 1);
    for (let index = 1; index < current.headings.length; index += 1) {
      const previous = current.headings[index - 1]!;
      const next = current.headings[index]!;
      assert.equal(next.level <= previous.level + 1, true, `${previous.text} -> ${next.text}`);
    }
  }
});

test("result page browser keeps meaningful image alternatives and 44px interaction targets", () => {
  for (const current of metrics) {
    assert.equal(current.imageAlts.some((alt) => /^(图片|结果图)$/u.test(alt)), false);
    assert.equal(current.targetSizes.length > 0, true);
    current.targetSizes.forEach((target) => {
      assert.equal(target.width >= 44, true, `${target.label}:width=${target.width}`);
      assert.equal(target.height >= 44, true, `${target.label}:height=${target.height}`);
    });
    assert.equal(current.verificationDetailsCount >= 1, true);
    assert.equal(current.openVerificationDetailsCount, 0);
  }
});

test("result page browser hides internal vocabulary from the default visible flow", () => {
  for (const current of metrics) {
    assert.doesNotMatch(
      current.defaultVisibleText,
      /information_acquisition|agentId|continuationToken|journey_reward_/u,
    );
    assert.match(current.defaultVisibleText, /服务器已把签名行动、评级依据和完整结算绑定到这份结果/u);
  }
});

test("result page keyboard focus reaches continuation, related links, then verification", () => {
  const order = metric("mobile").focusOrder;
  const continuationIndex = order.indexOf("continuation");
  const relatedLinkIndex = order.indexOf("related-link");
  const verificationIndex = order.indexOf("verification");
  assert.equal(continuationIndex >= 0, true);
  assert.equal(relatedLinkIndex > continuationIndex, true);
  assert.equal(verificationIndex > relatedLinkIndex, true);
});

test("result page browser audit records a screenshot for every viewport", () => {
  assert.equal(metrics.length, VIEWPORTS.length);
  metrics.forEach((current) => assert.equal(current.screenshotBytes > 1_000, true));
});
