import { type EpochSharedResultPage } from "./runtime.ts";
import type { PlayerJourneyView } from "./playerJourneyView.ts";
import { publicEventTypeLabel, publicResourceDescriptions, publicResourceLabel, publicText } from "./publicVocabulary.ts";

type ResultPagePayload = NonNullable<EpochSharedResultPage["payload"]>;

export interface PublicResultTimelineItem {
  readonly title: string;
  readonly body: string;
  readonly marker: string;
  readonly meta?: string;
}

export interface PublicResultConsequence {
  readonly label: string;
  readonly value: string;
  readonly note?: string;
}

export interface PublicResultVerificationSummary {
  readonly label: string;
  readonly note: string;
  readonly eventCount: number;
  readonly payloadHash?: string;
}

export interface PublicResultViewModel {
  readonly pageTitle: string;
  readonly heroTitle: string;
  readonly heroSummary: string;
  readonly statusLabel: string;
  readonly agentName: string;
  readonly generatedAt: string;
  readonly timeline: readonly PublicResultTimelineItem[];
  readonly consequences: readonly PublicResultConsequence[];
  readonly verification: PublicResultVerificationSummary;
  readonly journey?: PlayerJourneyView;
}

function payloadRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function payloadString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function isInternalResultName(value: string | undefined) {
  return !value
    || /^install[_\s-]?smoke/i.test(value)
    || /^epoch_agent_/i.test(value)
    || /^install_smoke_/i.test(value)
    || /^explorer_/i.test(value);
}

function publicIdentityName(payload: ResultPagePayload) {
  if (payload.journey) return payload.journey.identity.displayName;
  const identity = payload.progress.identity || payload.progress.identities.at(-1);
  const name = publicText(identity?.identityName || payload.progress.agentId || "行动身份");
  return isInternalResultName(name) ? "行动身份" : name;
}

function heroTitle(payload: ResultPagePayload) {
  if (payload.journey?.mission?.title) return publicText(payload.journey.mission.title);
  const identityName = publicIdentityName(payload);
  return identityName === "行动身份" ? "探索历程已更新" : `${identityName}的探索历程`;
}

function heroSummary(payload: ResultPagePayload) {
  if (payload.journey) return payload.journey.outcome.summary;
  const latestHostedAction = payload.focusHostedSession?.actions.at(-1);
  const outcome = payload.focusTurnCard?.resolution?.outcomeSummary || latestHostedAction?.outcomeSummary;
  if (outcome && outcome !== payload.publicSafeSummary.text) {
    return publicText(outcome);
  }
  const summary = publicText(payload.publicSafeSummary.text);
  return isInternalResultName(summary) || /install[_\s-]?smoke/i.test(summary)
    ? "本次探索已整理为可分享的历程摘要。"
    : summary;
}

function eventBody(event: ResultPagePayload["progress"]["latestEvents"][number], index: number) {
  const payload = payloadRecord(event.payload);
  const summary = payloadString(payload.summary)
    || payloadString(payload.outcomeSummary)
    || payloadString(payload.visibleText)
    || payloadString(payload.reason)
    || `第 ${index + 1} 段探索已记录。`;
  return publicText(summary);
}

function eventTimeline(payload: ResultPagePayload): readonly PublicResultTimelineItem[] {
  if (payload.journey) {
    return payload.journey.narrativeBeats.map((item, index) => ({
      title: item.title,
      body: item.observedConsequence,
      marker: `第 ${index + 1} 段`,
      meta: item.whyItMatters,
    }));
  }
  const entries = payload.progress.latestEvents.slice(0, 12).map((event, index) => ({
    title: publicEventTypeLabel(event.eventType),
    body: eventBody(event, index),
    marker: `第 ${index + 1} 段`,
    meta: event.createdAt,
  }));
  if (entries.length >= 4) return entries;
  return [
    { title: "身份入场", body: `${publicIdentityName(payload)}进入本次历程。`, marker: "开局", meta: payload.generatedAt },
    { title: "探索展开", body: "服务器整理了本局可见线索。", marker: "前段", meta: payload.generatedAt },
    { title: "行动结算", body: "关键行动已进入服务器记录。", marker: "中段", meta: payload.generatedAt },
    { title: "结果归档", body: "本页整理为可分享的公开战报。", marker: "结局", meta: payload.generatedAt },
  ];
}

function consequences(payload: ResultPagePayload): readonly PublicResultConsequence[] {
  if (payload.journey) {
    const settlement = payload.journey.settlement;
    const lines = [
      ...settlement.resourceChanges,
      ...settlement.itemChanges,
      ...settlement.progressionChanges,
      ...settlement.worldChanges,
    ];
    if (lines.length === 0) {
      return [{ label: "本局结算", value: "无变化", note: settlement.noChangeSummary }];
    }
    return lines.map((line) => ({
      label: line.label,
      value: `${line.before} → ${line.after}（${line.delta > 0 ? "+" : ""}${line.delta}）`,
      note: line.reason,
    }));
  }
  const resources = Object.entries(payload.progress.resources)
    .filter(([, amount]) => Number(amount || 0) !== 0)
    .map(([resourceId, amount]) => ({
      label: publicResourceLabel(resourceId),
      value: Number(amount) > 0 ? `+${amount}` : String(amount),
      note: publicResourceDescriptions[resourceId],
    }));
  if (resources.length) return resources;
  return [{ label: "结果", value: "已记录", note: "本局没有公开资源变化。" }];
}

export function buildPublicResultViewModel(page: EpochSharedResultPage & { readonly payload: ResultPagePayload }): PublicResultViewModel {
  const payload = page.payload;
  const title = heroTitle(payload);
  const eventCount = payload.receipt.canonicalEvents.length;
  const statusLabel = payload.journey?.outcome.status === "completed"
    ? "任务完成"
    : payload.journey?.outcome.status === "failed"
      ? "任务失败"
      : payload.runSummary?.runKind === "one_shot_journey" && payload.runSummary.endingReason === "completed"
        ? "完整历程已结算"
        : eventCount
          ? "服务器已结算"
          : "服务器已记录";
  return {
    pageTitle: `${title} - 黑曜纪元结果页`,
    heroTitle: title,
    heroSummary: heroSummary(payload),
    statusLabel,
    agentName: publicIdentityName(payload),
    generatedAt: payload.generatedAt,
    timeline: eventTimeline(payload),
    consequences: consequences(payload),
    verification: {
      label: statusLabel,
      note: "这些信息用于确认本页来自服务器结算，不影响阅读故事。",
      eventCount,
      payloadHash: payload.receipt.payloadHash,
    },
    ...(payload.journey ? { journey: payload.journey } : {}),
  };
}
