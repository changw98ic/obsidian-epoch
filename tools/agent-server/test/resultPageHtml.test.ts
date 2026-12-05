import assert from "node:assert/strict";
import test from "node:test";

import { renderEpochResultPageHtml } from "../lib/resultPageHtml.ts";
import { buildEpochGameRunReadModelForResultPage } from "../lib/epoch/gameRunReadModel.ts";
import { buildPublicResultViewModel } from "../lib/epoch/publicResultViewModel.ts";
import type { PlayerJourneyView } from "../lib/epoch/playerJourneyView.ts";
import type { EpochSharedResultPage } from "../lib/epoch/runtime.ts";
import { journeyResultMaxFixture } from "./fixtures/journeyResultMaxFixture.ts";

const EXPECTED_SECTION_ORDER = [
  "summary",
  "causality",
  "settlement",
  "continuation",
  "links",
  "verification",
];

interface ContinuationCopyData {
  readonly identityName: string;
  readonly previousSummary: string;
  readonly nextAction: {
    readonly label: string;
    readonly instruction: string;
  };
  readonly resumePath: string;
}

function occurrenceCount(source: string, value: string) {
  return source.split(value).length - 1;
}

function defaultVisibleMarkup(html: string) {
  const body = html.split("<body>")[1] || "";
  return body
    .replace(/<script\b[\s\S]*?<\/script>/gu, "")
    .replace(/<details\b[\s\S]*?<\/details>/gu, "");
}

function continuationCopyData(html: string) {
  const match = html.match(/<script id="journey-continuation-copy-data" type="application\/json">([\s\S]*?)<\/script>/u);
  assert.ok(match?.[1], "missing continuation copy data");
  return JSON.parse(match[1]) as ContinuationCopyData;
}

function page() {
  const journey = journeyResultMaxFixture.view as PlayerJourneyView;
  return {
    pageId: "page_html_1",
    createdAt: "2026-08-02T00:00:00.000Z",
    urlPath: "/epoch/result/page_html_1?shareToken=share-html&shareVersion=1",
    status: "active",
    shareVersion: 1,
    publicSafeSummary: { summaryType: "public_safe_summary", source: "server_public_summary", text: "药单已送回。", excludedSourceClasses: [] },
    payload: {
      pageType: "agent_result",
      generatedAt: "2026-08-02T00:00:00.000Z",
      publicSafeSummary: { summaryType: "public_safe_summary", source: "server_public_summary", text: "药单已送回。", excludedSourceClasses: [] },
      progress: {
        agentId: "agent_html_1",
        explorerId: "explorer_html_1",
        identity: { agentId: "agent_html_1", explorerId: "explorer_html_1", identityName: "灰港调查员" },
        identities: [],
        latestEvents: [],
        resources: {},
        inventoryItems: [],
      },
      journey,
      regionalContext: {
        regionId: "region_gray_harbor",
        regionControl: null,
        messages: [],
        news: [],
        commissions: [],
        raids: [],
        retaliations: [],
        traces: [{ sourceEventType: "journey_episode_recorded", summary: "非战斗托管记录" }],
      },
      receipt: {
        receiptType: "server_result_receipt",
        payloadHash: "sha256:html",
        generatedAt: "2026-08-02T00:00:00.000Z",
        channelClass: "agent_native",
        deliveryTrust: "user_verified_web",
        playMode: "agent_native",
        trustTier: "server_settled",
        focus: { kind: "journey", id: "journey_html_1" },
        trustClasses: [],
        trustedExecution: [],
        canonicalEvents: [{
          eventId: "event_html_private",
          eventType: "information_acquisition",
          aggregateType: "journey",
          aggregateId: "journey_html_1",
          trustClass: "server_settled",
          createdAt: "2026-08-02T00:00:00.000Z",
          auditUrl: "/epoch/audit/event_html_private",
        }],
      },
    },
  } as unknown as Parameters<typeof renderEpochResultPageHtml>[0];
}

test("Journey result HTML consumes the canonical V3 result and hides removed fields", () => {
  const html = renderEpochResultPageHtml(page());
  assert.equal((html.match(/任务目标：/gu) || []).length, 1);
  assert.match(html, /药单和篡改证据都已送回诊疗站/u);
  assert.match(html, /评级：优秀 · 91\.80%/u);
  assert.match(html, /8 → 6（-2）/u);
  assert.match(html, /林舟的信任/u);
  assert.doesNotMatch(html, /冲突轨迹|冲突战况/u);
  assert.match(html, /\/epoch\/continue\/continue_fixture_max/u);
  assert.doesNotMatch(html, /recap|decisiveChoice|continuationToken|taskPlan|generatedTaskObjective|completionCriteria|stateDelta|rewardBundle|journey_reward_/u);
});

test("Journey result HTML renders every player-facing field once in the canonical order", () => {
  const html = renderEpochResultPageHtml(page());
  const visible = defaultVisibleMarkup(html);
  const sectionOrder = [...html.matchAll(/data-result-section="([^"]+)"/gu)]
    .map((match) => match[1]);
  const journey = journeyResultMaxFixture.view;
  const ledgerLines = [
    ...journey.settlement.resourceChanges,
    ...journey.settlement.itemChanges,
    ...journey.settlement.progressionChanges,
    ...journey.settlement.worldChanges,
  ];

  assert.deepEqual(sectionOrder, EXPECTED_SECTION_ORDER);
  assert.equal(occurrenceCount(visible, journey.mission.objective), 1);
  assert.equal(occurrenceCount(visible, journey.outcome.summary), 1);
  assert.equal(occurrenceCount(visible, `评级：${journey.grade.tier}`), 1);
  ledgerLines.forEach((line) => assert.equal(occurrenceCount(visible, `<b>${line.label}</b>`), 1, line.label));
  assert.equal(occurrenceCount(visible, "复制续局信息"), 1);
  assert.equal((visible.match(/<button\b/gu) || []).length, 1);
  assert.equal(visible.indexOf("完整结算") < visible.indexOf("相关链接"), true);
  assert.doesNotMatch(visible, /继续当前身份|带着本局结论继续|MCP 观察|安装 MCP/u);
});

test("Journey continuation copy data contains only the public handoff and an absolute URL recipe", () => {
  const html = renderEpochResultPageHtml(page());
  const copyData = continuationCopyData(html);
  const journey = journeyResultMaxFixture.view;

  assert.deepEqual(Object.keys(copyData), ["identityName", "previousSummary", "nextAction", "resumePath"]);
  assert.equal(copyData.identityName, journey.identity.displayName);
  assert.equal(copyData.previousSummary, journey.outcome.summary);
  assert.deepEqual(copyData.nextAction, journey.nextAction);
  assert.equal(copyData.resumePath, journey.continuation.resumePath);
  assert.match(copyData.resumePath, /^\/epoch\/continue\/[A-Za-z0-9_-]+$/u);
  assert.doesNotMatch(
    JSON.stringify(copyData),
    /agentId|explorerId|publicId|obsidian_epoch|resume_journey|playerToken|continuationToken|token|signature|MCP|已同步|已续局/iu,
  );
  assert.match(html, /"续局地址：" \+ new URL\(payload\.resumePath, window\.location\.origin\)\.href/u);
  assert.match(html, /已复制；交给已连接黑曜纪元 MCP 的 Agent 后才会续局/u);
});

test("Journey verification keeps raw evidence inside the closed technical region", () => {
  const html = renderEpochResultPageHtml(page());
  const visible = defaultVisibleMarkup(html);
  const detailsStart = html.indexOf("<details data-result-verification>");
  const technicalStart = html.indexOf("<div class=\"journey-technical-record\"");
  const rawEventIndex = html.indexOf("information_acquisition");
  const detailsEnd = html.indexOf("</details>", detailsStart);

  assert.equal(detailsStart >= 0, true);
  assert.equal(technicalStart > detailsStart, true);
  assert.equal(rawEventIndex > technicalStart, true);
  assert.equal(rawEventIndex < detailsEnd, true);
  assert.equal(occurrenceCount(html, "information_acquisition"), 1);
  assert.doesNotMatch(visible, /information_acquisition|event_html_private|payloadHash|receiptType/u);
  assert.match(visible, /服务器已把签名行动、评级依据和完整结算绑定到这份结果/u);
  assert.equal(
    html.includes(`查看“${journeyResultMaxFixture.technicalEvidence.publicLabel}”对应的审计记录`),
    true,
  );
  assert.doesNotMatch(html, />公开记录</u);
});

test("public result and game-run consumers preserve V3 narrative, outcome, and ledger values", () => {
  const source = page() as unknown as EpochSharedResultPage & {
    readonly payload: NonNullable<EpochSharedResultPage["payload"]>;
  };
  const publicView = buildPublicResultViewModel(source);
  const run = buildEpochGameRunReadModelForResultPage(source);
  const journey = journeyResultMaxFixture.view;

  assert.deepEqual(
    publicView.timeline.map((item) => item.body),
    journey.narrativeBeats.map((beat) => beat.observedConsequence),
  );
  assert.equal(publicView.heroSummary, journey.outcome.summary);
  assert.equal(publicView.consequences[0]?.value, "8 → 6（-2）");
  assert.deepEqual(
    run?.acts.map((act) => act.summary),
    journey.narrativeBeats.map((beat) => beat.observedConsequence),
  );
  assert.equal(run?.finalOutcome?.summary, journey.outcome.summary);
});
