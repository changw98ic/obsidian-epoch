import { type EpochSharedResultPage } from "./epoch/runtime.ts";
import {
  publicEventTypeLabel,
  publicFactionLabel,
  publicCommissionSecretRevealLabel,
  publicPlayModeLabel,
  publicRarityLabel,
  publicReceiptFocusLabel,
  publicRegionLabel,
  publicResourceDescriptions,
  publicResourceLabels,
  publicSecretTierLabel,
  publicSourceTypeLabel,
  publicStatusLabel,
  publicText,
  publicTrustedRunnerLabel,
  publicTrustTierLabel,
} from "./epoch/publicVocabulary.ts";
import { buildPublicResultViewModel } from "./epoch/publicResultViewModel.ts";
import { epochPageSceneMediaForKey } from "./pageSceneAssets.ts";
import { obsidianEpochPublicSurfaceMarkerHtml } from "./publicSurfaceContract.ts";

type ResultPagePayload = NonNullable<EpochSharedResultPage["payload"]>;
type RenderableResultPage = EpochSharedResultPage & {
  readonly payload: ResultPagePayload;
};

const resourceLabels = publicResourceLabels;
const resourceDescriptions = publicResourceDescriptions;
const shortRegionLabel = publicRegionLabel;
const secretTierLabel = publicSecretTierLabel;
const sourceTypeLabel = publicSourceTypeLabel;
const playModeLabel = publicPlayModeLabel;
const trustTierLabel = publicTrustTierLabel;
const receiptFocusLabel = publicReceiptFocusLabel;
const trustedRunnerLabel = publicTrustedRunnerLabel;
const eventTypeLabel = publicEventTypeLabel;
const statusLabel = publicStatusLabel;
const factionLabel = publicFactionLabel;
const rarityLabel = publicRarityLabel;

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeJsonScript(value: unknown) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function dateLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return escapeHtml(value);
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Shanghai",
  }).format(date);
}

function shortTimeLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return escapeHtml(value);
  return new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Shanghai",
  }).format(date);
}

function publicNarrativeText(value: unknown) {
  const text = publicText(value)
    .replace(/\s*地点母题偏向：.*$/s, "")
    .replace(/\s*奖励偏向.*$/s, "")
    .replace(/^服务器记录为一次稳健观察，区域信息被整理。$/, "灰港局势与可见线索已整理为服务器记录。")
    .replace(/^服务器结算为一次有效协助，获得少量钱币。$/, "协助处理区域事务，换来少量钱币和更清楚的地方关系。")
    .replace(/^服务器记录了这一段探索。$/, "这一段探索已归入当前历程。")
    .trim();
  return text || "服务器已记录这条线索。";
}

function publicIdentityLabel(value: unknown) {
  const text = publicText(value);
  return isInternalResultName(text) ? "行动身份" : text;
}

function eventPayload(event: ResultPagePayload["progress"]["latestEvents"][number]) {
  return event.payload && typeof event.payload === "object" && !Array.isArray(event.payload)
    ? event.payload as unknown as Record<string, unknown>
    : {};
}

function stringPayload(payload: Record<string, unknown>, key: string) {
  const value = payload[key];
  return typeof value === "string" ? value : undefined;
}

function numberPayload(payload: Record<string, unknown>, key: string) {
  const value = payload[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function publicActionLabel(value: unknown) {
  const text = publicText(value);
  const labels: Record<string, string> = {
    预档未来钩子: "整理后续线索",
  };
  return labels[text] || text;
}

function isInternalResultName(value: string | undefined) {
  return !value
    || /^install[_\s-]?smoke/i.test(value)
    || /^epoch_agent_/i.test(value)
    || /^install_smoke_/i.test(value)
    || /^explorer_/i.test(value);
}

function commissionSecretRevealBudgetLabel(commission: { secretRevealBudget: { chapterLocked: boolean; remaining: number } }) {
  return publicCommissionSecretRevealLabel(commission);
}

function resourceRewardLabel(reward?: { readonly resourceId: string; readonly amount: number }) {
  if (!reward) return "无公开奖励";
  return `${resourceLabels[reward.resourceId] || publicText(reward.resourceId)} +${reward.amount}`;
}

function riskLabel(value: string | undefined) {
  const labels: Record<string, string> = {
    low: "低",
    medium: "中",
    high: "高",
  };
  return labels[value || ""] || value || "未知";
}

function lifetimeDeltaLabel(value: number | undefined) {
  return value ? `寿命 ${value}` : "寿命无公开变化";
}

function publicVisibleText(value: string | undefined) {
  if (!value) return "";
  return /install[_\s-]?smoke/i.test(value) ? "" : value;
}

function journeyStepPrefix(value: string | undefined) {
  const match = publicText(value).match(/第\s*(\d+)\s*段/);
  return match ? `第 ${match[1]} 段：` : "";
}

function actionPlainSummary(actionLabel: string, outcome: string) {
  if (/观察/.test(actionLabel)) {
    return "这一段探索先查看区域局势，整理出可以继续行动的线索。";
  }
  if (/托管|冥想|修炼|锻炼|摸鱼|外出/.test(actionLabel)) {
    return "这一段把空档时间交给服务器结算，稍后再回来看收益。";
  }
  return outcome || "服务器已经记录本次行动。";
}

function resultFocusSummary(payload: ResultPagePayload) {
  if (payload.focusTurnCard?.resolution) {
    const selectedOption = payload.focusTurnCard.actionOptions.find((option) =>
      option.actionOptionId === payload.focusTurnCard?.resolution?.actionOptionId);
    return {
      regionId: payload.focusTurnCard.regionId,
      actionLabel: payload.focusTurnCard.resolution.optionLabel,
      risk: riskLabel(selectedOption?.risk),
      reward: resourceRewardLabel(payload.focusTurnCard.resolution.reward),
      lifetime: lifetimeDeltaLabel(payload.focusTurnCard.resolution.lifetimeDelta),
      outcome: payload.focusTurnCard.resolution.outcomeSummary,
    };
  }
  const session = payload.focusHostedSession;
  const latestAction = session?.actions.at(-1);
  if (session && latestAction) {
    const selectedOption = session.actionOptions.find((option) => option.actionOptionId === latestAction.actionOptionId);
    return {
      regionId: session.regionId,
      actionLabel: latestAction.optionLabel,
      risk: riskLabel(selectedOption?.risk),
      reward: resourceRewardLabel(latestAction.reward),
      lifetime: lifetimeDeltaLabel(latestAction.lifetimeDelta),
      outcome: latestAction.outcomeSummary,
    };
  }
  if (payload.journey) {
    const decision = payload.journey.narrativeBeats.find((beat) => beat.kind === "decision");
    return {
      regionId: payload.regionalContext?.regionId,
      actionLabel: decision?.title || payload.journey.nextAction.label,
      risk: "见评级依据",
      reward: "本局完整得失已列在下方结算区",
      lifetime: "寿命无公开变化",
      outcome: payload.journey.outcome.summary,
    };
  }
  return {
    regionId: payload.regionalContext?.regionId,
    actionLabel: "公开结果",
    risk: "未知",
    reward: "无公开奖励",
    lifetime: "寿命无公开变化",
    outcome: payload.publicSafeSummary.text,
  };
}

function resultHeroTitle(payload: ResultPagePayload) {
  const focus = resultFocusSummary(payload);
  const region = shortRegionLabel(focus.regionId);
  if (region !== "未知区域") return `${region}探索历程`;
  const identity = payload.progress.identity || payload.progress.identities.at(-1);
  if (!isInternalResultName(identity?.identityName)) return `${identity?.identityName}的探索历程`;
  return "探索历程已更新";
}

function resultHeroSummary(payload: ResultPagePayload) {
  const focus = resultFocusSummary(payload);
  const region = shortRegionLabel(focus.regionId);
  if (focus.outcome && focus.outcome !== payload.publicSafeSummary.text) {
    return `${region} · ${publicText(focus.outcome)}`;
  }
  const summary = payload.publicSafeSummary.text;
  return isInternalResultName(summary) || /install[_\s-]?smoke/i.test(summary)
    ? `${region} · 本次探索已整理为可分享的历程摘要。`
    : publicText(summary);
}

function resourceRows(
  resources: ResultPagePayload["progress"]["resources"],
  resourceMedia: ResultPagePayload["progress"]["resourceMedia"] = {},
) {
  const entries = Object.entries(resources).filter(([, amount]) => Number(amount || 0) !== 0);
  if (!entries.length) return "<span class=\"empty\">暂无资源变化</span>";
  return entries
    .map(([resourceId, amount]) => {
      const media = resourceMedia[resourceId as keyof typeof resourceMedia];
      const image = media
        ? `<img class="resource-media-image" src="${escapeHtml(media.imageUrl)}" alt="${escapeHtml(media.publicAlt)}" loading="lazy">`
        : "";
      const label = resourceLabels[resourceId] || publicText(resourceId);
      const description = resourceDescriptions[resourceId];
      return `<span>${image}<b>${escapeHtml(amount)}</b><em>${escapeHtml(label)}</em>${description ? `<small>${escapeHtml(description)}</small>` : ""}</span>`;
    })
    .join("");
}

function inventoryRows(items: ResultPagePayload["progress"]["inventoryItems"]) {
  if (!items.length) return "<span class=\"empty\">暂无服务器发放物品</span>";
  return items
    .slice(0, 8)
    .map((item) => {
      const text = `<b>${escapeHtml(publicText(item.displayName))}</b><em>${escapeHtml(rarityLabel(item.rarity))} · ${item.bound ? "已绑定" : "未绑定"}</em>`;
      if (!item.media) return `<span>${text}</span>`;
      const image = `<img class="item-media-image" src="${escapeHtml(item.media.imageUrl)}" alt="${escapeHtml(item.media.publicAlt)}" loading="lazy">`;
      return `<span class="item-media-row">${image}<span>${text}</span></span>`;
    })
    .join("");
}

function activityMediaImageHtml(media?: { readonly imageUrl: string; readonly publicAlt: string }) {
  if (!media) return "";
  return `<img class="activity-media-image" src="${escapeHtml(media.imageUrl)}" alt="${escapeHtml(media.publicAlt)}" loading="lazy">`;
}

function surfaceMediaImageHtml(media?: { readonly imageUrl: string; readonly publicAlt: string }) {
  if (!media) return "";
  return `<img class="surface-media-image" src="${escapeHtml(media.imageUrl)}" alt="${escapeHtml(media.publicAlt)}" loading="lazy">`;
}

function resultPageLinks(payload: ResultPagePayload) {
  const identity = payload.progress.identity || payload.progress.identities.at(-1);
  return {
    world: payload.publicPages?.world || "/epoch/world",
    console: payload.publicPages?.console || "/epoch/web-play",
    agent: payload.publicPages?.agent
      || (payload.progress.agentId || identity?.agentId
        ? `/epoch/agent/${encodeURIComponent(payload.progress.agentId || identity?.agentId || "")}`
        : undefined),
    explorer: payload.publicPages?.explorer
      || (payload.progress.explorerId || identity?.explorerId
        ? `/epoch/explorer/${encodeURIComponent(payload.progress.explorerId || identity?.explorerId || "")}`
        : undefined),
  };
}

function navigationSection(payload: ResultPagePayload) {
  const links = resultPageLinks(payload);
  const tiles = [
    {
      href: links.console,
      label: "MCP 观察",
      detail: "网页只查看进度和凭证；已连接的 Agent 可读取服务器状态，并依据自己的计划决定行动。",
    },
    {
      href: links.world,
      label: "世界概览",
      detail: "查看公开世界、新闻和其他历程。",
    },
    ...(links.agent ? [{
      href: links.agent,
      label: "行动身份档案",
      detail: "查看这个行动身份的公开状态。",
    }] : []),
    ...(links.explorer ? [{
      href: links.explorer,
      label: "探索者档案",
      detail: "查看探索者名下的公开记录。",
    }] : []),
  ];
  return `
    <section class="journey-navigation">
      <div>
        <span class="eyebrow">页面入口</span>
        <h2>相关页面</h2>
      </div>
      <div class="nav-grid">
        ${tiles.map((tile) => `
          <a class="nav-tile" href="${escapeHtml(tile.href)}">
            <b>${escapeHtml(tile.label)}</b>
            <span>${escapeHtml(tile.detail)}</span>
          </a>
        `).join("")}
      </div>
    </section>
  `;
}

interface JourneyTimelineEntry {
  readonly entryId: string;
  readonly occurredAt: string;
  readonly title: string;
  readonly body: string;
  readonly meta?: string;
}

function rewardBody(resourceId: string | undefined, amount: number | undefined) {
  if (!resourceId || typeof amount !== "number") return "服务器记录了一项探索收获。";
  const label = resourceLabels[resourceId] || publicText(resourceId);
  return `${label} +${amount}`;
}

function journeyEventEntry(event: ResultPagePayload["progress"]["latestEvents"][number]): JourneyTimelineEntry | undefined {
  const payload = eventPayload(event);
  const region = shortRegionLabel(stringPayload(payload, "regionId"));
  const occurredAt = stringPayload(payload, "resolvedAt")
    || stringPayload(payload, "createdAt")
    || event.createdAt;
  switch (event.eventType) {
    case "identity_issued": {
      const name = stringPayload(payload, "identityName") || stringPayload(payload, "agentId") || event.agentId || event.aggregateId;
      return {
        entryId: event.eventId,
        occurredAt,
        title: "身份入场",
        body: `${publicIdentityLabel(name)} 获得行动身份，探索历程开始。`,
      };
    }
    case "turn_card_created":
      return {
        entryId: event.eventId,
        occurredAt,
        title: "探索节点生成",
        body: `${region} 出现新的可行动线索。`,
      };
    case "turn_resolved": {
      const action = publicActionLabel(stringPayload(payload, "optionLabel") || "行动完成");
      return {
        entryId: event.eventId,
        occurredAt,
        title: `完成行动：${action}`,
        body: publicNarrativeText(stringPayload(payload, "outcomeSummary") || stringPayload(payload, "visibleText")),
      };
    }
    case "hosted_action_recorded": {
      const action = publicActionLabel(stringPayload(payload, "optionLabel") || "托管行动");
      const stepPrefix = journeyStepPrefix(stringPayload(payload, "visibleText"));
      return {
        entryId: event.eventId,
        occurredAt,
        title: `${stepPrefix}${action}`,
        body: publicNarrativeText(stringPayload(payload, "outcomeSummary") || stringPayload(payload, "visibleText")),
      };
    }
    case "journey_world_solidified":
      return {
        entryId: event.eventId,
        occurredAt,
        title: "镜像对局固化",
        body: `主线完成并安全返程，${region}地区影响 +${numberPayload(payload, "influenceDelta")}，NPC 关系 ${Array.isArray(payload.npcRelationships) ? payload.npcRelationships.length : 0} 项。`,
      };
    case "hosted_session_started":
      return undefined;
    case "resource_granted":
      return {
        entryId: event.eventId,
        occurredAt,
        title: "收获入账",
        body: rewardBody(stringPayload(payload, "resourceId"), numberPayload(payload, "amount")),
      };
    case "identity_archived":
      return {
        entryId: event.eventId,
        occurredAt,
        title: "身份定档",
        body: publicNarrativeText(stringPayload(payload, "archiveReason") || stringPayload(payload, "finalTitle")),
      };
    default:
      return {
        entryId: event.eventId,
        occurredAt,
        title: eventTypeLabel(event.eventType),
        body: "服务器记录了这一段探索。",
      };
  }
}

function hostedActionEntry(action: NonNullable<ResultPagePayload["focusHostedSession"]>["actions"][number]): JourneyTimelineEntry {
  const stepPrefix = journeyStepPrefix(action.visibleText);
  return {
    entryId: action.actionId,
    occurredAt: action.recordedAt,
    title: `${stepPrefix}${publicActionLabel(action.optionLabel)}`,
    body: publicNarrativeText(action.outcomeSummary || action.visibleText),
    meta: action.reward ? rewardBody(action.reward.resourceId, action.reward.amount) : undefined,
  };
}

function journeyTimelineEntries(payload: ResultPagePayload) {
  const entries = new Map<string, JourneyTimelineEntry>();
  const addEntry = (entry: JourneyTimelineEntry | undefined) => {
    if (!entry) return;
    entries.set(entry.entryId, entry);
  };
  payload.progress.latestEvents.forEach((event) => addEntry(journeyEventEntry(event)));
  payload.focusHostedSession?.actions.forEach((action) => addEntry(hostedActionEntry(action)));
  const playerJourney = payload.journey;
  playerJourney?.narrativeBeats.forEach((item, index) => addEntry({
    entryId: `${playerJourney.journeyId}:${item.kind}`,
    occurredAt: payload.generatedAt,
    title: `第 ${index + 1} 段：${item.title}`,
    body: item.observedConsequence,
  }));
  return [...entries.values()]
    .sort((left, right) => left.occurredAt.localeCompare(right.occurredAt) || left.entryId.localeCompare(right.entryId))
    .slice(-24);
}

function journeyTimelineDisplay(entry: JourneyTimelineEntry) {
  const stepMatch = /^第\s*(\d+)\s*段：\s*(.+)$/.exec(entry.title);
  if (!stepMatch) {
    return {
      marker: shortTimeLabel(entry.occurredAt),
      title: entry.title,
    };
  }
  return {
    marker: `第 ${stepMatch[1]} 段`,
    title: stepMatch[2],
  };
}

function journeyTimelineSection(payload: ResultPagePayload) {
  const entries = journeyTimelineEntries(payload);
  if (!entries.length) return "";
  return `
    <section class="journey-timeline">
      <div>
        <span class="eyebrow">探索历程</span>
        <h2>历程时间线</h2>
      </div>
      <ol>
        ${entries.map((entry) => {
          const display = journeyTimelineDisplay(entry);
          return `
            <li id="episode-${escapeHtml(encodeURIComponent(entry.entryId))}">
              <time>${escapeHtml(display.marker)}</time>
              <b>${escapeHtml(display.title)}</b>
              <span>${escapeHtml(entry.body)}</span>
              ${entry.meta ? `<em>${escapeHtml(entry.meta)}</em>` : ""}
            </li>
          `;
        }).join("")}
      </ol>
    </section>
  `;
}

function regionalContextSection(context: ResultPagePayload["regionalContext"]) {
  if (!context) return "";
  const news = context.news.slice(0, 4).map((item) => `<li>${surfaceMediaImageHtml(item.media)}<b>区域新闻</b><span>${escapeHtml(publicText(item.headline))}</span><em>传说 +${escapeHtml(item.legendDelta)}</em></li>`).join("");
  const commissions = context.commissions.slice(0, 4).map((commission) => `
      <li>
        ${activityMediaImageHtml(commission.media)}
        <b>${escapeHtml(publicText(commission.title))}</b>
        <span>${escapeHtml(`${secretTierLabel(commission.secretExposureTier)} · ${commissionSecretRevealBudgetLabel(commission)} · ${publicActionLabel(commission.actionLabel)} · ${sourceTypeLabel(commission.sourceType)}`)}</span>
        <em>${escapeHtml(publicNarrativeText(commission.summary))}</em>
      </li>
    `).join("");
  const regionControl = context.regionControl
    ? `
      <li>
        <b>控制阵营</b>
        <span>${escapeHtml(factionLabel(context.regionControl.controllingFactionId))}</span>
        <em>${escapeHtml(`控制分 ${context.regionControl.controlScore} · 优势差 ${context.regionControl.controlMargin}`)}</em>
      </li>
      ${context.regionControl.contestedByFactionId ? `
        <li>
          <b>挑战者</b>
          <span>${escapeHtml(factionLabel(context.regionControl.contestedByFactionId))}</span>
          <em>赛季压力已记录</em>
        </li>
      ` : ""}
    `
    : "";
  const hostileEventType = (value: string) => /battle|combat|raid|retaliat|conflict|attack|ambush|siege|hostile|敌|战斗|袭击|冲突/iu.test(value);
  const conflicts = [
    ...context.raids.slice(0, 3).map((raid) => `
      <li>
        <b>对抗战报</b>
        <span>${escapeHtml(statusLabel(raid.outcome))}</span>
        <em>${escapeHtml(`双方行动身份已记录 · 传说 +${raid.reward.amount}`)}</em>
      </li>
    `),
    ...context.retaliations.slice(0, 3).map((retaliation) => `
      <li>
        <b>复仇契机</b>
        <span>${escapeHtml(statusLabel(retaliation.status))}</span>
        <em>相关行动身份已记录</em>
      </li>
    `),
    ...context.traces.filter((trace) => hostileEventType(trace.sourceEventType)).slice(0, 3).map((trace) => `
      <li>
        <b>冲突轨迹</b>
        <span>${escapeHtml(eventTypeLabel(trace.sourceEventType))}</span>
        <em>${escapeHtml(publicText(trace.summary))}</em>
      </li>
    `),
  ].slice(0, 6).join("");
  const groups = [
    news ? `<div><h3>最新新闻</h3><ul>${news}</ul></div>` : "",
    commissions ? `<div><h3>区域委托</h3><ul>${commissions}</ul></div>` : "",
    regionControl ? `<div><h3>区域控制</h3><ul>${regionControl}</ul></div>` : "",
    conflicts ? `<div><h3>冲突战况</h3><ul>${conflicts}</ul></div>` : "",
  ].filter(Boolean).join("");
  if (!groups) return "";

  return `
    <section class="regional-context">
      <div>
        <span class="eyebrow">区域动态</span>
        <h2>区域动态</h2>
        <p>${escapeHtml(shortRegionLabel(context.regionId))}</p>
      </div>
      <div class="context-grid">${groups}</div>
    </section>
  `;
}

function turnCardSection(card: ResultPagePayload["focusTurnCard"]) {
  if (!card?.resolution) return "";
  const selectedOption = card.actionOptions.find((option) => option.actionOptionId === card.resolution?.actionOptionId);
  const reward = resourceRewardLabel(card.resolution.reward);
  const lifetime = lifetimeDeltaLabel(card.resolution.lifetimeDelta);
  const visibleText = publicVisibleText(card.resolution.visibleText);
  const plainSummary = actionPlainSummary(card.resolution.optionLabel, card.resolution.outcomeSummary);

  return `
    <section class="turn-card">
      <div>
        <span class="eyebrow">探索历程</span>
        <h2>历程节点</h2>
      </div>
      <dl>
        <div><dt>区域</dt><dd>${escapeHtml(shortRegionLabel(card.regionId))}</dd></div>
        <div><dt>行动</dt><dd>${escapeHtml(publicActionLabel(card.resolution.optionLabel))}</dd></div>
        <div><dt>风险</dt><dd>${escapeHtml(riskLabel(selectedOption?.risk))}</dd></div>
        <div><dt>行动说明</dt><dd>${escapeHtml(plainSummary)}</dd></div>
        <div><dt>结算</dt><dd>${escapeHtml(publicText(card.resolution.outcomeSummary))}</dd></div>
        <div><dt>奖励</dt><dd>${escapeHtml(`${reward} / ${lifetime}`)}</dd></div>
      </dl>
      ${visibleText ? `<p>${escapeHtml(publicText(visibleText))}</p>` : ""}
    </section>
  `;
}

function hostedSessionSection(session: ResultPagePayload["focusHostedSession"]) {
  if (!session?.actions.length) return "";
  const latestAction = session.actions.at(-1);
  if (!latestAction) return "";
  const heading = session.channelClass === "browser_copy_paste" ? "网页桥接结算" : "托管行动结算";
  const selectedOption = session.actionOptions.find((option) => option.actionOptionId === latestAction.actionOptionId);
  const reward = resourceRewardLabel(latestAction.reward);
  const lifetime = lifetimeDeltaLabel(latestAction.lifetimeDelta);
  const visibleText = publicVisibleText(latestAction.visibleText);
  const plainSummary = actionPlainSummary(latestAction.optionLabel, latestAction.outcomeSummary);

  return `
    <section class="turn-card">
      <div>
        <span class="eyebrow">探索历程</span>
        <h2>${escapeHtml(heading)}</h2>
      </div>
      <dl>
        <div><dt>区域</dt><dd>${escapeHtml(shortRegionLabel(session.regionId))}</dd></div>
        <div><dt>行动</dt><dd>${escapeHtml(publicActionLabel(latestAction.optionLabel))}</dd></div>
        <div><dt>风险</dt><dd>${escapeHtml(riskLabel(selectedOption?.risk))}</dd></div>
        <div><dt>行动说明</dt><dd>${escapeHtml(plainSummary)}</dd></div>
        <div><dt>结算</dt><dd>${escapeHtml(publicText(latestAction.outcomeSummary))}</dd></div>
        <div><dt>奖励</dt><dd>${escapeHtml(`${reward} / ${lifetime}`)}</dd></div>
      </dl>
      ${visibleText ? `<p>${escapeHtml(publicText(visibleText))}</p>` : ""}
    </section>
  `;
}

function trustedExecutionRows(receipt: ResultPagePayload["receipt"]) {
  if (!receipt.trustedExecution.length) return "";
  const rows = receipt.trustedExecution.map((trusted) => `
    <li>
      <b>${escapeHtml(trustedRunnerLabel(trusted.runnerId))}</b>
      <span>凭据已通过服务器验签</span>
      <em>执行记录、签名摘要和页面校验已封存</em>
      <span>${trusted.attestationAuditUrl ? `<a href="${escapeHtml(trusted.attestationAuditUrl)}">凭据审计</a>` : ""}${trusted.actionAuditUrl ? ` · <a href="${escapeHtml(trusted.actionAuditUrl)}">行动审计</a>` : ""}</span>
    </li>
  `).join("");
  return `
    <div>
      <h3>受信执行凭据</h3>
      <ul class="receipt-events trusted-execution">${rows}</ul>
    </div>
  `;
}

type Phase6Record = Readonly<Record<string, unknown>>;
type Phase6SidecarLike = {
  readonly ok?: unknown;
  readonly page?: unknown;
  readonly findings?: unknown;
};

const phase6ScoreLabels: Record<string, string> = {
  world_impact: "世界影响",
  identity_continuity: "身份连续性",
  progression_delta: "进度变化",
  economy_integrity: "经济完整性",
  settlement_quality: "结算质量",
  rag_grounding: "RAG 依据",
  auditability: "可审计性",
  integrity: "完整性",
};

function phase6Record(value: unknown): Phase6Record {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Phase6Record : {};
}

function phase6Array(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

function phase6Text(value: unknown) {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function phase6TextList(value: unknown, limit = 8) {
  return phase6Array(value)
    .map(phase6Text)
    .filter(Boolean)
    .slice(0, limit);
}

function phase6SecretLikeKey(key: string) {
  return /(secret|token|password|private|credential|signature|runnerKey|apiKey|challenge)/i.test(key);
}

function phase6PublicDetails(details: unknown) {
  const record = phase6Record(details);
  const rows = Object.entries(record)
    .filter(([key, value]) => !phase6SecretLikeKey(key) && ["string", "number", "boolean"].includes(typeof value))
    .slice(0, 6);
  if (!rows.length) return "";
  return rows.map(([key, value]) => `${key}: ${phase6Text(value)}`).join(" · ");
}

function phase6EventRefs(eventIds: readonly string[]) {
  if (!eventIds.length) return "<em>event refs: none</em>";
  return `<em>event refs: ${escapeHtml(eventIds.join(" / "))}</em>`;
}

function phase6ChangeRows(changeSet: Phase6Record) {
  const changes = phase6Array(changeSet.changes);
  if (changes.length === 0) {
    return `<li class="empty"><b>无变化</b><span>${escapeHtml(phase6Text(changeSet.noChangeReason) || "server-settled receipt reported no change")}</span>${phase6EventRefs(phase6TextList(changeSet.eventIds))}</li>`;
  }
  return changes.slice(0, 6).map((change) => {
    const record = phase6Record(change);
    const eventIds = phase6TextList(record.eventIds);
    return `
      <li>
        <b>${escapeHtml(phase6Text(record.label) || phase6Text(record.id) || "变更")}</b>
        <span>${escapeHtml(phase6Text(record.id))}</span>
        ${phase6EventRefs(eventIds)}
      </li>
    `;
  }).join("");
}

function phase6ChangeBlock(title: string, changeSet: unknown) {
  return `
    <div>
      <h3>${escapeHtml(title)}</h3>
      <ul class="phase6-list">${phase6ChangeRows(phase6Record(changeSet))}</ul>
    </div>
  `;
}

function phase6SettlementBlock(settlement: unknown) {
  const record = phase6Record(settlement);
  const economy = phase6Record(record.economyConservation);
  const eventIds = phase6TextList(record.eventIds);
  const assets = phase6Array(economy.assets).length;
  const auditFindings = phase6Array(economy.auditFindingIds).length;
  return `
    <div>
      <h3>Run / Economy</h3>
      <dl>
        <div><dt>状态</dt><dd>${escapeHtml(phase6Text(record.status) || "unknown")}</dd></div>
        <div><dt>结算</dt><dd>${escapeHtml(phase6Text(record.settlementId) || "unavailable")}</dd></div>
        <div><dt>守恒</dt><dd>${escapeHtml(economy.conserved === true ? "通过" : "未通过或未声明")}</dd></div>
        <div><dt>经济项</dt><dd>${escapeHtml(`${assets} assets · ${auditFindings} audit findings`)}</dd></div>
      </dl>
      <ul class="phase6-list"><li><b>event refs</b><span>${escapeHtml(eventIds.join(" / ") || "none")}</span></li></ul>
    </div>
  `;
}

function phase6ScoresBlock(scores: unknown) {
  const rows = phase6Array(scores).slice(0, 8).map((score) => {
    const record = phase6Record(score);
    const dimension = phase6Text(record.dimension);
    const value = typeof record.score === "number" ? record.score : phase6Text(record.score);
    const eventIds = phase6TextList(record.eventIds, 4);
    return `
      <li>
        <b>${escapeHtml(phase6ScoreLabels[dimension] || dimension || "score")}</b>
        <span>${escapeHtml(value === "" ? "未声明" : value)}</span>
        <em>${escapeHtml(phase6Text(record.basis) || phase6Text(record.source) || "server-settled metric")}</em>
        ${phase6EventRefs(eventIds)}
      </li>
    `;
  }).join("");
  return `
    <div>
      <h3>八维 Score</h3>
      <ul class="phase6-scores">${rows || "<li class=\"empty\"><b>无 score</b><span>Phase 6 sidecar 未提供评分</span></li>"}</ul>
    </div>
  `;
}

function phase6RagBlock(rag: unknown) {
  const record = phase6Record(rag);
  const evidenceIds = phase6TextList(record.evidenceIds, 8);
  return `
    <div>
      <h3>RAG</h3>
      <dl>
        <div><dt>检索快照</dt><dd>${escapeHtml(phase6Text(record.retrievalSnapshotId) || "unavailable")}</dd></div>
        <div><dt>证据</dt><dd>${escapeHtml(evidenceIds.join(" / ") || "none")}</dd></div>
      </dl>
      <ul class="phase6-list">${phase6ChangeRows(record)}</ul>
    </div>
  `;
}

function phase6AuditBlock(audit: unknown) {
  const record = phase6Record(audit);
  const integrity = phase6Record(record.integrity);
  const eventIds = phase6TextList(integrity.canonicalEventIds || record.eventIds);
  return `
    <div>
      <h3>Audit / Integrity</h3>
      <dl>
        <div><dt>审计</dt><dd>${escapeHtml(phase6Text(record.auditId) || "unavailable")}</dd></div>
        <div><dt>完整性</dt><dd>${escapeHtml(integrity.ok === true ? "通过" : "未通过或未声明")}</dd></div>
        <div><dt>Receipt Hash</dt><dd>${escapeHtml(phase6Text(integrity.receiptPayloadHash) || "unavailable")}</dd></div>
        <div><dt>Page Hash</dt><dd>${escapeHtml(phase6Text(integrity.resultPagePayloadHash) || "unavailable")}</dd></div>
        <div><dt>检查时间</dt><dd>${escapeHtml(phase6Text(integrity.checkedAt) || "unavailable")}</dd></div>
      </dl>
      <ul class="phase6-list"><li><b>event refs</b><span>${escapeHtml(eventIds.join(" / ") || "none")}</span></li></ul>
    </div>
  `;
}

function phase6EventRefBlock(receipt: Phase6Record) {
  const canonicalEvents = phase6Array(receipt.canonicalEvents);
  const rows = canonicalEvents.slice(0, 8).map((event) => {
    const record = phase6Record(event);
    return `
      <li>
        <b>${escapeHtml(phase6Text(record.eventType) || "event")}</b>
        <span>${escapeHtml(phase6Text(record.eventId) || "unknown_event")}</span>
        <em>${escapeHtml(phase6Text(record.runId) || phase6Text(receipt.runId) || "unknown_run")}</em>
      </li>
    `;
  }).join("");
  return `
    <div>
      <h3>Event Refs</h3>
      <ul class="phase6-list">${rows || "<li class=\"empty\"><b>无事件引用</b><span>Phase 6 sidecar 未提供 canonical events</span></li>"}</ul>
    </div>
  `;
}

function phase6FindingsRows(findings: unknown) {
  const rows = phase6Array(findings).map((finding) => {
    const record = phase6Record(finding);
    const publicDetails = phase6PublicDetails(record.details);
    return `
      <li>
        <b>${escapeHtml(phase6Text(record.code) || "PHASE6_FINDING")}</b>
        <span>${escapeHtml(phase6Text(record.message) || "Phase 6 sidecar rejected this result page")}</span>
        <em>${escapeHtml([phase6Text(record.path), publicDetails].filter(Boolean).join(" · ") || phase6Text(record.severity) || "error")}</em>
      </li>
    `;
  }).join("");
  return rows || "<li class=\"empty\"><b>Phase 6 未通过</b><span>未提供 findings；不会按成功结果展示。</span></li>";
}

function phase6ResultSection(page: RenderableResultPage) {
  const phase6 = (page.payload.receipt as { readonly phase6?: Phase6SidecarLike }).phase6;
  if (!phase6) return "";
  if (phase6.ok !== true) {
    return `
      <details class="server-receipt phase6-receipt" open>
        <summary>
          <b>Phase 6 结果页校验未通过</b>
          <span>仅展示 findings；不显示默认分数或成功状态</span>
        </summary>
        <ul class="phase6-list phase6-findings">${phase6FindingsRows(phase6.findings)}</ul>
      </details>
    `;
  }
  const phase6Page = phase6Record(phase6.page);
  const sections = phase6Record(phase6Page.sections);
  const identityProgression = phase6Record(sections.identityProgression);
  const receipt = phase6Record(phase6Page.receipt);
  return `
    <details class="server-receipt phase6-receipt" open>
      <summary>
        <b>Phase 6 机器可读结果</b>
        <span>六域、八维 score、RAG 和完整性依据来自 server-settled sidecar</span>
      </summary>
      <dl>
        <div><dt>规则</dt><dd>${escapeHtml(phase6Text(phase6Page.rulesetVersion) || "unknown")}</dd></div>
        <div><dt>确定性</dt><dd>${escapeHtml(phase6Page.deterministic === true ? "true" : "false")}</dd></div>
        <div><dt>Receipt</dt><dd>${escapeHtml(phase6Text(receipt.receiptId) || "unavailable")}</dd></div>
        <div><dt>Run</dt><dd>${escapeHtml(phase6Text(receipt.runId) || "unavailable")}</dd></div>
      </dl>
      <div class="phase6-grid">
        ${phase6ChangeBlock("World", sections.world)}
        ${phase6ChangeBlock("Identity", identityProgression.identity)}
        ${phase6ChangeBlock("Progression", identityProgression.progression)}
        ${phase6SettlementBlock(sections.settlement)}
        ${phase6ScoresBlock(sections.scores)}
        ${phase6RagBlock(sections.rag)}
        ${phase6AuditBlock(sections.audit)}
        ${phase6EventRefBlock(receipt)}
      </div>
    </details>
  `;
}

function receiptSection(page: RenderableResultPage) {
  const receipt = page.payload.receipt;
  if (!receipt) return "";
  const events = receipt.canonicalEvents.length
    ? receipt.canonicalEvents.slice(0, 8).map((event, index) => `
      <li>
        <b>${escapeHtml(eventTypeLabel(event.eventType))}</b>
        <span>审计记录 ${escapeHtml(index + 1)}</span>
        <a href="${escapeHtml(event.auditUrl)}">查看审计</a>
      </li>
    `).join("")
    : "<li class=\"empty\">暂无可公开审计事件</li>";
  return `
    <details class="server-receipt">
      <summary>
        <b>校验证明</b>
        <span>给需要核验结果的人展开查看</span>
      </summary>
      <dl>
        <div><dt>结果</dt><dd>校验材料已封存</dd></div>
        <div><dt>结算对象</dt><dd>${escapeHtml(receiptFocusLabel(receipt.focus.kind))}</dd></div>
        <div><dt>模式</dt><dd>${escapeHtml(playModeLabel(receipt.playMode))}</dd></div>
        <div><dt>可信度</dt><dd>${escapeHtml(trustTierLabel(receipt.trustTier))}</dd></div>
        <div><dt>生成时间</dt><dd>${dateLabel(receipt.generatedAt)}</dd></div>
      </dl>
      ${trustedExecutionRows(receipt)}
      <ul class="receipt-events">${events}</ul>
    </details>
  `;
}

function receiptJsonScript(receipt: ResultPagePayload["receipt"] | undefined) {
  if (!receipt) return "";
  const publicReceipt = {
    receiptType: "公开校验证明",
    generatedAt: receipt.generatedAt,
    playMode: playModeLabel(receipt.playMode),
    trustTier: trustTierLabel(receipt.trustTier),
    focus: {
      kind: receiptFocusLabel(receipt.focus.kind),
    },
    events: receipt.canonicalEvents.map((event, index) => ({
      labelIndex: index + 1,
      label: eventTypeLabel(event.eventType),
      auditUrl: event.auditUrl,
    })),
  };
  return `<script id="obsidian-epoch-result-receipt-json" type="application/json">${escapeJsonScript(publicReceipt)}</script>`;
}

type JourneyResult = NonNullable<ResultPagePayload["journey"]>;
type JourneyLedgerLine = {
  readonly label: string;
  readonly before: number;
  readonly delta: number;
  readonly after: number;
  readonly reason: string;
};

function journeyLedgerGroup(title: string, lines: readonly JourneyLedgerLine[]) {
  if (!lines.length) return "";
  return `
    <div class="journey-ledger-group">
      <h3>${escapeHtml(title)}</h3>
      <ul>
        ${lines.map((line) => `
          <li data-ledger-line>
            <div>
              <b>${escapeHtml(line.label)}</b>
              <span>${escapeHtml(line.before)} → ${escapeHtml(line.after)}（${line.delta > 0 ? "+" : ""}${escapeHtml(line.delta)}）</span>
            </div>
            <p>${escapeHtml(line.reason)}</p>
          </li>`).join("")}
      </ul>
    </div>`;
}

function journeyRelatedLinksSection(payload: ResultPagePayload, journey: JourneyResult) {
  const links = resultPageLinks(payload);
  const tiles = [{
    href: links.world,
    label: "查看世界概览",
    detail: "了解这次结算之后的公开世界状态。",
  }, ...(links.agent ? [{
    href: links.agent,
    label: `查看${journey.identity.displayName}的身份档案`,
    detail: "查看这个行动身份的公开状态。",
  }] : []), ...(links.explorer ? [{
    href: links.explorer,
    label: "查看所属探索者档案",
    detail: "查看探索者名下已经公开的历程。",
  }] : [])];
  return `
    <section class="journey-related" data-result-section="links" aria-labelledby="journey-related-title">
      <h2 id="journey-related-title">相关链接</h2>
      <nav class="journey-related-grid" data-result-links aria-label="相关链接">
        ${tiles.map((tile) => `
          <a href="${escapeHtml(tile.href)}">
            <b>${escapeHtml(tile.label)}</b>
            <span>${escapeHtml(tile.detail)}</span>
          </a>`).join("")}
      </nav>
    </section>`;
}

function journeyVerificationSection(page: RenderableResultPage) {
  const receipt = page.payload.receipt;
  const publicEvents = receipt.canonicalEvents.map((event) => ({
    label: eventTypeLabel(event.eventType),
    eventType: event.eventType,
    auditUrl: event.auditUrl,
  }));
  return `
    <section class="journey-verification" data-result-section="verification" aria-labelledby="journey-verification-title">
      <h2 id="journey-verification-title">这份结果怎样可信</h2>
      <p class="journey-trust-note">服务器已把签名行动、评级依据和完整结算绑定到这份结果；下面的验证材料默认收起，不影响阅读本局故事。</p>
      <details data-result-verification>
        <summary>
          <span>查看验证摘要</span>
          <small>结算方式、可信级别和审计入口</small>
        </summary>
        <div class="journey-verification-body">
          <h3>验证摘要</h3>
          <dl>
            <div><dt>结算对象</dt><dd>${escapeHtml(receiptFocusLabel(receipt.focus.kind))}</dd></div>
            <div><dt>行动方式</dt><dd>${escapeHtml(playModeLabel(receipt.playMode))}</dd></div>
            <div><dt>可信级别</dt><dd>${escapeHtml(trustTierLabel(receipt.trustTier))}</dd></div>
            <div><dt>生成时间</dt><dd>${dateLabel(receipt.generatedAt)}</dd></div>
          </dl>
          <ul class="journey-audit-links">
            ${publicEvents.length ? publicEvents.map((event) => `
              <li>
                <b>${escapeHtml(event.label)}</b>
                <a href="${escapeHtml(event.auditUrl)}">查看“${escapeHtml(event.label)}”对应的审计记录</a>
              </li>`).join("") : "<li><span>暂无需要单独公开的事件审计条目。</span></li>"}
          </ul>
          <div class="journey-technical-record" aria-labelledby="journey-technical-title">
            <h3 id="journey-technical-title">技术记录</h3>
            <p>以下内容供核验工具或审查者使用，不属于玩家故事正文。</p>
            <dl>
              <div><dt>收据类型</dt><dd><code>${escapeHtml(receipt.receiptType)}</code></dd></div>
              <div><dt>内容摘要</dt><dd><code>${escapeHtml(receipt.payloadHash)}</code></dd></div>
              ${publicEvents.map((event) => `
                <div><dt>事件类型</dt><dd><code>${escapeHtml(event.eventType)}</code></dd></div>`).join("")}
            </dl>
          </div>
        </div>
      </details>
    </section>`;
}

function journeyContinuationScript(journey: JourneyResult) {
  const copyPayload = {
    identityName: journey.identity.displayName,
    previousSummary: journey.outcome.summary,
    nextAction: journey.nextAction,
    resumePath: journey.continuation.resumePath,
  };
  return `
    <script id="journey-continuation-copy-data" type="application/json">${escapeJsonScript(copyPayload)}</script>
    <script>
      (() => {
        const button = document.querySelector("[data-continuation-copy]");
        const status = document.querySelector("[data-continuation-status]");
        const source = document.getElementById("journey-continuation-copy-data");
        if (!(button instanceof HTMLButtonElement) || !(status instanceof HTMLElement) || !source?.textContent) return;
        const payload = JSON.parse(source.textContent);
        const copyText = [
          "身份：" + payload.identityName,
          "上一局结论：" + payload.previousSummary,
          "下一行动：" + payload.nextAction.label + "——" + payload.nextAction.instruction,
          "续局地址：" + new URL(payload.resumePath, window.location.origin).href,
        ].join("\\n");
        const fallbackCopy = () => {
          const textarea = document.createElement("textarea");
          textarea.value = copyText;
          textarea.setAttribute("aria-label", "续局信息");
          textarea.style.position = "fixed";
          textarea.style.inset = "0 auto auto -9999px";
          document.body.append(textarea);
          textarea.focus();
          textarea.select();
          const copied = document.execCommand("copy");
          textarea.remove();
          return copied;
        };
        button.addEventListener("click", async () => {
          let copied = false;
          try {
            if (navigator.clipboard?.writeText) {
              await navigator.clipboard.writeText(copyText);
              copied = true;
            } else {
              copied = fallbackCopy();
            }
          } catch {
            copied = fallbackCopy();
          }
          if (copied) {
            status.textContent = "已复制；交给已连接黑曜纪元 MCP 的 Agent 后才会续局";
            return;
          }
          const manual = document.createElement("textarea");
          manual.className = "journey-manual-copy";
          manual.setAttribute("aria-label", "请手动复制续局信息");
          manual.value = copyText;
          button.insertAdjacentElement("afterend", manual);
          manual.focus();
          manual.select();
          status.textContent = "未能自动复制；续局信息已选中，请手动复制";
        });
      })();
    </script>`;
}

function renderJourneyResultPageHtml(page: RenderableResultPage) {
  const journey = page.payload.journey;
  if (!journey) throw new Error("journey_result_page_v3_required");
  const score = (journey.grade.scoreBps / 100).toFixed(2);
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  ${obsidianEpochPublicSurfaceMarkerHtml()}
  <title>${escapeHtml(journey.mission.title)} - 黑曜纪元结果页</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #080b0a;
      --panel: #111715;
      --panel-strong: #171e1b;
      --line: #31413c;
      --text: #f1f6f2;
      --soft: #c2cec8;
      --muted: #91a19a;
      --cyan: #79ddd1;
      --gold: #e2b66e;
      --focus: #f5d28f;
    }
    * { box-sizing: border-box; }
    html { background: var(--bg); scroll-behavior: smooth; }
    body {
      margin: 0;
      min-height: 100vh;
      color: var(--text);
      font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: radial-gradient(circle at 18% 0%, rgba(121, 221, 209, .1), transparent 26%), var(--bg);
      overflow-x: clip;
    }
    :where(h1, h2, h3, p, li, a, button, summary, dd, code) {
      overflow-wrap: anywhere;
    }
    main {
      width: min(960px, calc(100vw - 32px));
      margin: 0 auto;
      padding: 28px 0 56px;
    }
    section {
      margin-top: 12px;
      padding: 22px;
      border: 1px solid var(--line);
      border-radius: 14px;
      background: rgba(17, 23, 21, .94);
    }
    section:first-child { margin-top: 0; }
    h1, h2, h3, p { margin-top: 0; }
    h1 {
      max-width: 19ch;
      margin-bottom: 16px;
      font-size: clamp(36px, 4.6vw, 58px);
      line-height: 1.1;
      letter-spacing: -.035em;
      text-wrap: balance;
      word-break: normal;
    }
    h2 {
      margin-bottom: 14px;
      font-size: clamp(21px, 2.4vw, 28px);
      line-height: 1.25;
    }
    h3 {
      margin-bottom: 8px;
      color: var(--gold);
      font-size: 15px;
      line-height: 1.35;
    }
    p { margin-bottom: 0; line-height: 1.58; }
    b, strong { color: var(--gold); }
    .journey-kicker {
      margin-bottom: 7px;
      color: var(--cyan);
      font-size: 12px;
      font-weight: 800;
    }
    .journey-result-lead {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 9px;
    }
    .journey-result-lead p,
    .journey-grade {
      padding: 12px 14px;
      border: 1px solid var(--line);
      border-radius: 10px;
      background: var(--panel-strong);
    }
    .journey-result-lead strong { display: block; margin-bottom: 3px; }
    .journey-grade { margin-top: 9px; }
    .journey-grade-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
    }
    .journey-grade-head b { font-size: 20px; }
    .journey-grade > p { margin-top: 4px; color: var(--soft); }
    .journey-grade ul {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px 12px;
      margin: 9px 0 0;
      padding: 0;
      list-style: none;
    }
    .journey-grade li { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 7px; color: var(--soft); font-size: 13px; line-height: 1.42; }
    .journey-causality-list {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 9px;
      margin: 0;
      padding: 0;
      list-style: none;
      counter-reset: cause;
    }
    .journey-causality-list > li {
      min-width: 0;
      padding: 13px 14px;
      border: 1px solid var(--line);
      border-radius: 10px;
      background: var(--panel-strong);
      counter-increment: cause;
    }
    .journey-causality-list h3::before { content: counter(cause) ". "; color: var(--cyan); }
    .journey-causality-list p { color: var(--soft); font-size: 14px; }
    .journey-causality-list p + p { margin-top: 5px; }
    .journey-causality-list strong { color: var(--text); }
    .journey-ledger-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }
    .journey-ledger-group {
      min-width: 0;
      padding: 12px;
      border: 1px solid var(--line);
      border-radius: 10px;
      background: var(--panel-strong);
    }
    .journey-ledger-group ul { display: grid; gap: 7px; margin: 0; padding: 0; list-style: none; }
    .journey-ledger-group li { padding-top: 7px; border-top: 1px solid rgba(145, 161, 154, .22); }
    .journey-ledger-group li:first-child { padding-top: 0; border-top: 0; }
    .journey-ledger-group li div { display: flex; justify-content: space-between; gap: 9px; }
    .journey-ledger-group li span { color: var(--cyan); font-size: 13px; font-variant-numeric: tabular-nums; }
    .journey-ledger-group li p { margin-top: 2px; color: var(--muted); font-size: 13px; }
    .journey-continuation { background: linear-gradient(135deg, rgba(121, 221, 209, .1), rgba(226, 182, 110, .08)), var(--panel); }
    .journey-next-action { max-width: 760px; color: var(--soft); }
    .journey-next-action strong { color: var(--text); }
    .journey-copy-row { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; margin-top: 13px; }
    button,
    .journey-related a,
    summary {
      min-height: 44px;
      border-radius: 9px;
    }
    button {
      border: 1px solid var(--gold);
      padding: 10px 18px;
      color: #17120a;
      background: var(--gold);
      font: inherit;
      font-weight: 800;
      cursor: pointer;
    }
    [data-continuation-status] { color: var(--soft); font-size: 13px; }
    .journey-manual-copy { width: 100%; min-height: 120px; margin-top: 10px; }
    .journey-related-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 9px; }
    .journey-related a {
      display: grid;
      align-content: center;
      gap: 3px;
      min-width: 0;
      padding: 11px 13px;
      border: 1px solid var(--line);
      color: var(--text);
      background: var(--panel-strong);
      text-decoration: none;
    }
    .journey-related a span { color: var(--muted); font-size: 13px; line-height: 1.4; }
    .journey-trust-note { color: var(--soft); }
    details { margin-top: 10px; border: 1px solid var(--line); border-radius: 10px; background: var(--panel-strong); }
    summary {
      display: grid;
      align-content: center;
      gap: 1px;
      padding: 9px 13px;
      cursor: pointer;
    }
    summary span { color: var(--text); font-weight: 800; }
    summary small { color: var(--muted); }
    .journey-verification-body { padding: 0 13px 13px; }
    dl { display: grid; gap: 5px; margin: 0; }
    dl div { display: grid; grid-template-columns: 92px minmax(0, 1fr); gap: 8px; }
    dt { color: var(--muted); }
    dd { margin: 0; color: var(--soft); }
    .journey-audit-links { display: grid; gap: 6px; margin: 10px 0 0; padding: 0; list-style: none; }
    .journey-audit-links li { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .journey-audit-links a { min-height: 44px; display: inline-flex; align-items: center; color: var(--cyan); }
    .journey-technical-record { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--line); }
    .journey-technical-record p { color: var(--muted); font-size: 13px; }
    .journey-technical-record dl { margin-top: 8px; }
    code { display: inline-block; max-width: 100%; overflow-x: auto; color: var(--soft); }
    :where(button, a, summary):focus-visible { outline: 3px solid var(--focus); outline-offset: 3px; }
    @media (max-width: 600px) {
      main { width: min(100vw - 16px, 960px); padding: 8px 0 28px; }
      section { margin-top: 8px; padding: 14px; border-radius: 11px; }
      h1 { margin-bottom: 11px; font-size: clamp(31px, 9vw, 39px); line-height: 1.08; }
      h2 { margin-bottom: 10px; font-size: 20px; }
      .journey-result-lead { grid-template-columns: 1fr; gap: 6px; }
      .journey-result-lead p, .journey-grade { padding: 9px 10px; }
      .journey-grade { margin-top: 6px; }
      .journey-grade-head b { font-size: 18px; }
      .journey-grade ul { gap: 4px 8px; margin-top: 6px; }
      .journey-grade li { display: block; font-size: 12px; }
      .journey-grade li b::after { content: "："; }
      .journey-causality-list, .journey-ledger-grid, .journey-related-grid { grid-template-columns: 1fr; gap: 6px; }
      .journey-causality-list > li { padding: 10px; }
      .journey-causality-list p { font-size: 13px; line-height: 1.45; }
      .journey-causality-list p + p { margin-top: 3px; }
      .journey-ledger-group { padding: 9px 10px; }
      .journey-ledger-group li { padding-top: 5px; }
      .journey-ledger-group li p { line-height: 1.4; }
      .journey-related a { padding: 9px 11px; }
      .journey-audit-links li { align-items: flex-start; flex-direction: column; gap: 2px; }
      dl div { grid-template-columns: 1fr; gap: 1px; }
    }
    @media (prefers-reduced-motion: reduce) {
      html { scroll-behavior: auto; }
      *, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; }
    }
  </style>
</head>
<body>
  <main>
    <section class="journey-summary" data-result-section="summary" aria-labelledby="journey-title">
      <p class="journey-kicker">黑曜纪元 · Journey 结算</p>
      <h1 id="journey-title">${escapeHtml(journey.mission.title)}</h1>
      <div class="journey-result-lead">
        <p><strong>任务目标：</strong>${escapeHtml(journey.mission.objective)}</p>
        <p><strong>最终结果：</strong>${escapeHtml(journey.outcome.summary)}</p>
      </div>
      <div class="journey-grade" aria-label="评级与理由">
        <div class="journey-grade-head">
          <b>评级：${escapeHtml(journey.grade.tier)} · ${escapeHtml(score)}%</b>
        </div>
        <p>${escapeHtml(journey.grade.summary)}</p>
        <ul>
          ${journey.grade.criteria.map((criterion) => `
            <li><b>${escapeHtml(criterion.label)}</b><span>${escapeHtml(criterion.achieved)}</span></li>`).join("")}
        </ul>
      </div>
    </section>
    <section class="journey-causality" data-result-section="causality" aria-labelledby="journey-causality-title">
      <h2 id="journey-causality-title">选择与因果</h2>
      <ol class="journey-causality-list">
        ${journey.narrativeBeats.map((beat) => `
          <li>
            <article>
              <h3>${escapeHtml(beat.title)}</h3>
              ${beat.playerAction ? `<p><strong>你的选择：</strong>${escapeHtml(beat.playerAction)}</p>` : ""}
              <p><strong>实际后果：</strong>${escapeHtml(beat.observedConsequence)}</p>
              <p><strong>为什么重要：</strong>${escapeHtml(beat.whyItMatters)}</p>
            </article>
          </li>`).join("")}
      </ol>
    </section>
    <section class="journey-settlement" data-result-section="settlement" aria-labelledby="journey-settlement-title">
      <h2 id="journey-settlement-title">完整结算</h2>
      <div class="journey-ledger-grid">
        ${journeyLedgerGroup("资源变化", journey.settlement.resourceChanges)}
        ${journeyLedgerGroup("道具变化", journey.settlement.itemChanges)}
        ${journeyLedgerGroup("成长变化", journey.settlement.progressionChanges)}
        ${journeyLedgerGroup("世界变化", journey.settlement.worldChanges)}
      </div>
      ${journey.settlement.noChangeSummary ? `<p>${escapeHtml(journey.settlement.noChangeSummary)}</p>` : ""}
    </section>
    <section class="journey-continuation" data-result-section="continuation" aria-labelledby="journey-continuation-title">
      <h2 id="journey-continuation-title">下一行动</h2>
      <p class="journey-next-action"><strong>${escapeHtml(journey.nextAction.label)}</strong>：${escapeHtml(journey.nextAction.instruction)}</p>
      <div class="journey-copy-row">
        <button type="button" data-continuation-copy>复制续局信息</button>
        <span data-continuation-status role="status" aria-live="polite" aria-atomic="true"></span>
      </div>
    </section>
    ${journeyRelatedLinksSection(page.payload, journey)}
    ${journeyVerificationSection(page)}
    ${receiptJsonScript(page.payload.receipt)}
    ${journeyContinuationScript(journey)}
  </main>
</body>
</html>`;
}

export function renderEpochResultPageHtml(page: RenderableResultPage) {
  if (page.payload.journey) return renderJourneyResultPageHtml(page);
  const progress = page.payload.progress;
  const focus = resultFocusSummary(page.payload);
  const view = buildPublicResultViewModel(page);
  const title = view.heroTitle;
  const heroSummary = view.heroSummary;
  const trustLabel = view.verification.label;
  const heroMedia = epochPageSceneMediaForKey("result_page");
  if (!heroMedia) throw new Error("epoch_page_scene_media_missing:result_page");

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${obsidianEpochPublicSurfaceMarkerHtml()}
  <title>${escapeHtml(title)} - 黑曜纪元结果页</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #050706;
      --panel: rgba(12, 17, 16, .82);
      --line: rgba(135, 169, 161, .22);
      --text: #eef5ee;
      --soft: #aec1ba;
      --muted: #7f928d;
      --cyan: #72d8ce;
      --gold: #d8a65e;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      color: var(--text);
      font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: radial-gradient(circle at 20% 0%, rgba(114, 216, 206, .14), transparent 30%),
        linear-gradient(135deg, #050706 0%, #101312 58%, #14120d 100%);
      overflow-x: hidden;
    }
    :where(h1, h2, h3, p, b, span, em, dd, a, li, summary, time) {
      overflow-wrap: anywhere;
      word-break: break-word;
    }
    main {
      width: min(1040px, calc(100vw - 32px));
      margin: 0 auto;
      padding: 36px 0;
    }
    header, section, .server-receipt {
      border: 1px solid var(--line);
      border-radius: 8px;
      background: var(--panel);
      box-shadow: 0 24px 80px rgba(0, 0, 0, .42);
      backdrop-filter: blur(16px);
    }
    header {
      position: relative;
      overflow: hidden;
      min-height: 260px;
      display: grid;
      align-content: end;
      gap: 20px;
      padding: clamp(22px, 4vw, 42px);
    }
    header::after {
      content: "";
      position: absolute;
      inset: 0;
      z-index: 0;
      background: linear-gradient(90deg, rgba(5, 7, 6, .92), rgba(5, 7, 6, .62) 46%, rgba(5, 7, 6, .3));
      pointer-events: none;
    }
    header > * {
      position: relative;
      z-index: 1;
    }
    .page-scene-hero-image {
      position: absolute;
      right: 28px;
      bottom: 24px;
      z-index: 0;
      width: min(360px, 42%);
      max-height: 72%;
      object-fit: contain;
      opacity: .2;
      filter: saturate(.85);
    }
    .eyebrow {
      color: var(--cyan);
      font-size: 12px;
      font-weight: 800;
      letter-spacing: 0;
      text-transform: none;
    }
    h1 {
      margin: 0;
      max-width: 720px;
      font-size: clamp(34px, 6vw, 68px);
      line-height: 1;
      letter-spacing: 0;
      overflow-wrap: anywhere;
    }
    .public-safe-summary {
      margin: 0;
      max-width: 760px;
      color: var(--soft);
      line-height: 1.6;
      overflow-wrap: anywhere;
    }
    .summary {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 10px;
    }
    .summary span, .resource-grid span, li {
      min-width: 0;
      border: 1px solid var(--line);
      border-radius: 6px;
      background: rgba(255, 255, 255, .04);
    }
    .summary span, .resource-grid span {
      display: grid;
      gap: 4px;
      padding: 12px;
    }
    dl {
      display: grid;
      gap: 8px;
      margin: 0;
    }
    dl div {
      display: grid;
      grid-template-columns: 92px minmax(0, 1fr);
      gap: 12px;
    }
    dt {
      color: var(--muted);
    }
    dd {
      margin: 0;
      color: var(--soft);
      overflow-wrap: anywhere;
    }
    b { color: var(--gold); }
    small {
      color: var(--muted);
      line-height: 1.4;
    }
    em {
      color: var(--muted);
      font-style: normal;
    }
    .grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 14px;
      margin-top: 14px;
    }
    section {
      padding: 20px;
    }
    .turn-card {
      display: grid;
      gap: 14px;
      margin-top: 14px;
    }
    .turn-card p {
      margin: 0;
      color: var(--soft);
      line-height: 1.6;
      overflow-wrap: anywhere;
    }
    .journey-navigation, .journey-timeline, .next-actions, .regional-context {
      display: grid;
      gap: 14px;
      margin-top: 14px;
    }
    .server-receipt {
      gap: 14px;
      margin-top: 14px;
      padding: 20px;
    }
    .server-receipt[open] {
      display: grid;
    }
    .server-receipt > summary {
      cursor: pointer;
      display: grid;
      gap: 4px;
      color: var(--soft);
    }
    .server-receipt > summary b {
      color: var(--text);
    }
    .server-receipt > summary span {
      color: var(--muted);
      font-size: 14px;
    }
    .technical-receipt {
      border: 1px solid var(--line);
      border-radius: 6px;
      padding: 10px 12px;
      background: rgba(255, 255, 255, .035);
    }
    .technical-receipt summary {
      cursor: pointer;
      color: var(--soft);
      font-weight: 700;
    }
    .server-receipt > dl,
    .technical-receipt dl {
      margin-top: 10px;
    }
    .journey-timeline ol, .next-actions ul, .regional-context ul {
      align-content: start;
    }
    .journey-timeline li, .next-actions li, .regional-context li {
      display: grid;
      align-items: start;
      justify-content: stretch;
    }
    .journey-timeline li {
      grid-template-columns: 72px minmax(160px, .55fr) minmax(0, 1fr);
    }
    .journey-timeline li em {
      grid-column: 3;
    }
    .journey-story h3 {
      margin: 22px 0 8px;
      font-size: clamp(20px, 3vw, 28px);
    }
    .journey-story-profile, .journey-story-evaluation {
      margin-top: 20px;
      padding: 16px 18px;
      border: 1px solid var(--line);
      border-radius: 6px;
      background: rgba(255, 255, 255, .025);
    }
    .journey-story-profile p, .journey-story-evaluation p {
      margin: 6px 0;
      color: var(--text);
      line-height: 1.65;
    }
    .journey-story-content-heading { color: var(--gold); }
    .journey-story-evaluation h3 { margin-top: 0; }
    .journey-world-changes, .journey-rewards, .journey-next-action {
      display: grid;
      gap: 10px;
      margin-top: 20px;
    }
    .journey-world-changes {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .journey-world-changes > div, .journey-rewards, .journey-next-action {
      min-width: 0;
      padding: 14px;
      border: 1px solid var(--line);
      border-radius: 6px;
      background: rgba(255, 255, 255, .025);
    }
    .journey-world-changes h3, .journey-rewards h3, .journey-next-action h3 {
      margin: 0;
      color: var(--soft);
      font-size: 14px;
    }
    .journey-next-action p { margin: 0; color: var(--soft); line-height: 1.6; }
    .journey-next-action .nav-tile { display: inline-grid; width: fit-content; }
    .journey-story-warning { color: #eea08f !important; }
    .journey-story-summary {
      color: var(--soft);
      font-size: 16px;
      line-height: 1.7;
    }
    .journey-story-body {
      margin-top: 20px;
      padding-left: 18px;
      border-left: 2px solid rgba(216, 166, 94, .48);
    }
    .journey-story-chapter + .journey-story-chapter { margin-top: 24px; }
    .journey-story-chapter h4 {
      margin: 0 0 8px;
      color: var(--gold);
      font-size: 14px;
      letter-spacing: .08em;
    }
    .journey-story-chapter p {
      margin: 0;
      color: var(--text);
      font-size: 17px;
      line-height: 1.9;
    }
    .journey-timeline time {
      color: var(--muted);
      font-size: 13px;
    }
    .receipt-events li {
      display: grid;
      grid-template-columns: minmax(110px, .65fr) minmax(0, 1fr) auto;
      align-items: center;
    }
    .trusted-execution li {
      grid-template-columns: 1fr;
      align-items: start;
    }
    .server-receipt h3 {
      margin: 6px 0 8px;
      color: var(--soft);
      font-size: 14px;
      letter-spacing: 0;
    }
    .phase6-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
      margin-top: 14px;
    }
    .phase6-grid > div {
      min-width: 0;
      border: 1px solid var(--line);
      border-radius: 6px;
      padding: 12px;
      background: rgba(255, 255, 255, .025);
    }
    .phase6-list, .phase6-scores {
      margin-top: 8px;
    }
    .phase6-list li, .phase6-scores li {
      display: grid;
      grid-template-columns: minmax(120px, .55fr) minmax(0, 1fr);
      align-items: start;
    }
    .phase6-list li em, .phase6-scores li em {
      grid-column: 1 / -1;
    }
    .phase6-findings li b {
      color: #eea08f;
    }
    a {
      color: var(--cyan);
      text-decoration: none;
    }
    .nav-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 10px;
    }
    .nav-tile {
      min-width: 0;
      display: grid;
      gap: 6px;
      border: 1px solid var(--line);
      border-radius: 6px;
      padding: 12px;
      background: rgba(255, 255, 255, .04);
    }
    .nav-tile b {
      color: var(--gold);
    }
    .nav-tile span {
      color: var(--muted);
      line-height: 1.45;
    }
    .context-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
    }
    .context-grid h3 {
      margin: 0 0 8px;
      color: var(--soft);
      font-size: 14px;
      letter-spacing: 0;
    }
    .regional-context p {
      margin: 0;
      color: var(--muted);
    }
    h2 {
      margin: 0 0 12px;
      font-size: 18px;
      letter-spacing: 0;
    }
    .resource-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .item-media-row {
      display: grid;
      grid-template-columns: 52px minmax(0, 1fr);
      align-items: center;
      gap: 10px;
    }
    .item-media-image {
      width: 52px;
      aspect-ratio: 1;
      object-fit: cover;
      border-radius: 6px;
      border: 1px solid var(--line);
      background: rgba(0, 0, 0, .35);
    }
    .resource-media-image {
      width: 36px;
      aspect-ratio: 1;
      object-fit: cover;
      border-radius: 6px;
      border: 1px solid var(--line);
      background: rgba(0, 0, 0, .35);
    }
    .activity-media-image {
      width: 42px;
      aspect-ratio: 1;
      object-fit: cover;
      flex: 0 0 auto;
      border-radius: 6px;
      border: 1px solid var(--line);
      background: rgba(0, 0, 0, .35);
    }
    .surface-media-image {
      width: 42px;
      aspect-ratio: 1;
      object-fit: cover;
      flex: 0 0 auto;
      border-radius: 6px;
      border: 1px solid var(--line);
      background: rgba(0, 0, 0, .35);
    }
    ul, ol {
      display: grid;
      gap: 8px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px;
      color: var(--soft);
      overflow-wrap: anywhere;
    }
    li span, .meta {
      color: var(--muted);
    }
    .empty {
      color: var(--muted);
    }
    @media (max-width: 720px) {
      main { width: min(100vw - 20px, 1040px); padding: 10px 0; }
      header { min-height: 240px; }
      .summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .grid, .context-grid, .nav-grid, .phase6-grid, .journey-world-changes { grid-template-columns: 1fr; }
      .journey-timeline li, .receipt-events li { grid-template-columns: 1fr; }
      .phase6-list li, .phase6-scores li { grid-template-columns: 1fr; }
      .journey-timeline li em { grid-column: auto; }
      dl div { grid-template-columns: 1fr; }
      h1 { font-size: clamp(32px, 10vw, 48px); }
      .page-scene-hero-image {
        right: 10px;
        bottom: 46px;
        width: min(58%, 300px);
        opacity: .12;
      }
    }
    @media (max-width: 460px) {
      .summary { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <main>
    <header class="result-hero-shell">
      <img class="page-scene-hero-image" src="${escapeHtml(heroMedia.imageUrl)}" alt="${escapeHtml(heroMedia.publicAlt)}" loading="eager">
      <div class="eyebrow">黑曜纪元 / 公共结果页</div>
      <h1>${escapeHtml(title)}</h1>
      <p class="public-safe-summary">${escapeHtml(heroSummary)}</p>
      <div class="summary">
        <span><em>行动</em><b>${escapeHtml(publicActionLabel(focus.actionLabel))}</b></span>
        <span><em>区域</em><b>${escapeHtml(shortRegionLabel(focus.regionId))}</b></span>
        <span><em>奖励</em><b>${escapeHtml(`${focus.reward} / ${focus.lifetime}`)}</b></span>
        <span><em>结算</em><b>${escapeHtml(`${trustLabel} · ${playModeLabel(page.payload.receipt.playMode)}`)}</b></span>
        <span><em>生成</em><b>${dateLabel(page.createdAt)}</b></span>
      </div>
      <div class="meta">这是一张可分享的探索历程摘要。</div>
    </header>
    ${navigationSection(page.payload)}
    ${journeyTimelineSection(page.payload)}
    ${turnCardSection(page.payload.focusTurnCard)}
    ${hostedSessionSection(page.payload.focusHostedSession)}
    ${regionalContextSection(page.payload.regionalContext)}
    ${receiptJsonScript(page.payload.receipt)}
    <div class="grid">
      <section>
        <h2>资源</h2>
        <div class="resource-grid">${resourceRows(progress.resources, progress.resourceMedia)}</div>
      </section>
      <section>
        <h2>背包</h2>
        <div class="resource-grid">${inventoryRows(progress.inventoryItems)}</div>
      </section>
    </div>
    ${receiptSection(page)}
    ${phase6ResultSection(page)}
  </main>
</body>
</html>`;
}
