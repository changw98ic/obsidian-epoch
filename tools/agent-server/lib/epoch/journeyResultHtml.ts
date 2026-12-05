import type { JourneyBranchChildTask, JourneyMatchResult, JourneySettlementLine } from "./journeyMatchContracts.ts";

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function endReasonLabel(reason: JourneyMatchResult["endReason"]): string {
  return {
    main_completed: "主线任务完成",
    identity_killed: "当前身份被杀",
    main_blocked: "主线被强制阻塞",
    timed_out: "对局时间到期",
  }[reason];
}

function statusLabel(status: JourneyBranchChildTask["status"], routeState: JourneyBranchChildTask["routeState"]): string {
  if (routeState === "selected") return status === "completed" ? "已完成（计入主线）" : "已选路线（计入主线）";
  if (routeState === "unselected") return "未完成（未选路线，不计入进度）";
  return "未选择（暂不计入进度）";
}

function riskLabel(risk: JourneyMatchResult["actionReview"][number]["resolvedAction"]["risk"]): string {
  return risk === "high" ? "高风险" : risk === "medium" ? "中风险" : "低风险";
}

function list(items: readonly string[], empty = "无") {
  return items.length ? `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : `<p class="muted">${empty}</p>`;
}

function renderJourneyResultAuditHtml(result: JourneyMatchResult): string {
  const mission = result.mainMission;
  const progress = result.mainProgress;
  const branches = progress.branchGroups.flatMap((group) => group.routes.flatMap((route) => route.childTasks.map((child) => ({ group, route, child }))));
  const story = result.story.map((beat) => `<li><strong>${escapeHtml(beat.title)}</strong><span>${escapeHtml(beat.text)}</span></li>`).join("");
  const reviews = result.actionReview.map((review) => {
    const action = review.resolvedAction;
    const costs = action.costs.length
      ? action.costs.map((cost) => `${cost.label}：${cost.paid ? `-${cost.amount}（${cost.before} → ${cost.after}）` : `未扣除（当前 ${cost.before}，需要 ${cost.amount}）`} ${cost.unit === "game_minutes" ? "游戏分钟" : "单位"}`).join("；")
      : "本次没有额外行动资源消耗";
    const completion = action.completion === "completed" ? "完整执行" : action.completion === "partial" ? "部分执行" : "未执行";
    return `<li><strong>${escapeHtml(action.title)}</strong><span>执行状态：${escapeHtml(completion)}</span><span>${escapeHtml(action.content)}</span><span>地点：${escapeHtml(action.location.name)} · 风险：${escapeHtml(riskLabel(action.risk))}</span><span>服务器结果：${escapeHtml(action.serverOutcome)}</span><span>游戏时间：${escapeHtml(action.costs.find((cost) => cost.unit === "game_minutes")?.before ?? "未知")} → ${escapeHtml(action.costs.find((cost) => cost.unit === "game_minutes")?.after ?? "未知")} 分钟</span><span>行动花费：${escapeHtml(costs)}</span><span>主线进度：${escapeHtml(review.mainProgressEffect)}</span></li>`;
  }).join("");
  const settlement = result.settlement.lines.map((line) => `<li><strong>${escapeHtml(line.label)}</strong><span>${escapeHtml(line.reason)} · ${escapeHtml(line.before)} → ${escapeHtml(line.after)}（变化 ${escapeHtml(line.delta)}）</span></li>`).join("");
  const worldChanges = result.worldChanges.entries.map((entry) => `<li><strong>${escapeHtml(entry.affectedEntity)}</strong><span>${escapeHtml(entry.summary)} · ${escapeHtml(entry.before)} → ${escapeHtml(entry.after)}</span></li>`).join("");
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${escapeHtml(mission.title)} · 对局结果</title>
<style>
:root{color-scheme:dark;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;background:#101318;color:#edf1f7}*{box-sizing:border-box}body{margin:0;background:radial-gradient(circle at 20% 0,#25334a,#101318 45%);line-height:1.6}main{width:min(920px,100% - 32px);margin:0 auto;padding:48px 0 72px}header,.card{background:#171c25;border:1px solid #2c3747;border-radius:18px;padding:24px;box-shadow:0 16px 42px #0004;margin-bottom:18px}h1,h2{line-height:1.25;margin:0 0 12px}h1{font-size:clamp(28px,5vw,46px)}h2{font-size:21px}h3{font-size:16px;margin:18px 0 4px}p{margin:7px 0}.eyebrow{color:#9cb7d8;font-size:13px;letter-spacing:.08em;text-transform:uppercase}.reason{display:inline-block;margin-top:12px;padding:7px 12px;border-radius:99px;background:#2a5360;color:#c9f6ed;font-weight:700}.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;margin-top:18px}.fact{padding:12px;border:1px solid #2c3747;border-radius:12px}.fact small{display:block;color:#99a8bb}.fact strong{display:block;margin-top:3px}.bar{height:10px;border-radius:99px;background:#2a3340;overflow:hidden}.bar i{display:block;height:100%;width:${Math.max(0, Math.min(100, progress.percent))}%;background:#55c7ad}.location{font-family:ui-monospace,SFMono-Regular,monospace;color:#b9d9ff}.muted{color:#a8b3c2}ul{margin:8px 0 0;padding-left:22px}li{margin:8px 0}li span{display:block;color:#c2cad5}.branch{border-left:3px solid #4a627f;padding-left:14px;margin:12px 0}.branch.selected{border-color:#55c7ad}.branch.unselected{opacity:.75}.route-state{color:#a9b8cb;font-size:13px}details summary{cursor:pointer;color:#c7d8ed;font-weight:700}.footer{color:#8996a8;font-size:12px;margin-top:26px;word-break:break-all}@media(max-width:600px){main{width:min(100% - 20px,920px);padding-top:20px}header,.card{padding:18px;border-radius:14px}}
</style></head><body><main>
<header><div class="mode-tag">审计模式</div><div class="eyebrow">历史镜像对局结果</div><h1>${escapeHtml(mission.title)}</h1><p>${escapeHtml(mission.objective)}</p><span class="reason">${escapeHtml(endReasonLabel(result.endReason))}</span>
<div class="facts"><div class="fact"><small>成功条件</small><strong>${escapeHtml(mission.successCondition)}</strong></div><div class="fact"><small>为什么重要</small><strong>${escapeHtml(mission.whyItMatters)}</strong></div><div class="fact"><small>历史背景</small><strong>${escapeHtml(mission.historicalSetting)}</strong></div><div class="fact"><small>起始地点</small><strong class="location">${escapeHtml(mission.startLocation.locationId)} · ${escapeHtml(mission.startLocation.name)}</strong></div><div class="fact"><small>目标地点</small><strong class="location">${escapeHtml(mission.objectiveLocations.map((location) => location.locationId).join("、"))}</strong></div></div></header>
<section class="card"><h2>结束原因</h2><p>${escapeHtml(result.endingDetails.endReason === "main_completed" ? result.endingDetails.completionEvidence : result.endingDetails.endReason === "timed_out" ? `服务器期限为 ${result.endingDetails.dueAtRealTime}。` : result.endingDetails.endReason === "identity_killed" ? result.endingDetails.lethalCause : result.endingDetails.blockingFact)}</p><p class="muted">这局已经结束，不能再次提交操作。</p></section>
<section class="card"><h2>主线进度</h2><p><strong>${progress.completedRequirementCount} / ${progress.totalRequirementCount} 个主线要求 · ${progress.percent}%</strong></p><div class="bar" aria-label="主线完成度 ${progress.percent}%"><i></i></div><h3>已完成要求</h3>${list(progress.completedRequirements.map((requirement) => requirement.title))}<h3>未完成要求</h3>${list(progress.unfinishedRequirements.map((requirement) => requirement.title))}</section>
<section class="card"><h2>分支任务</h2>${branches.length ? branches.map(({ group, route, child }) => `<div class="branch ${child.routeState}"><strong>${escapeHtml(child.title)}</strong><div class="route-state">${escapeHtml(group.title)} · ${escapeHtml(route.title)} · ${escapeHtml(statusLabel(child.status, child.routeState))}</div><span>${escapeHtml(child.successCondition)}</span></div>`).join("") : `<p class="muted">本局没有分支任务。</p>`}</section>
<section class="card"><h2>身份结果</h2><p>${escapeHtml(result.identityOutcome.explanation)}</p><p><strong>${result.identityOutcome.state === "killed" ? "身份已死亡" : "身份存活"}</strong></p></section>
<section class="card"><h2>收益与损失</h2>${settlement ? `<ul>${settlement}</ul>` : `<p class="muted">${escapeHtml(result.settlement.noChangeSummary)}</p>`}</section>
<section class="card"><h2>共享世界变化</h2>${worldChanges ? `<ul>${worldChanges}</ul>` : `<p class="muted">${escapeHtml(result.worldChanges.noChangeSummary)}</p>`}</section>
<section class="card"><h2>评价</h2><p>${escapeHtml(result.evaluation.summary)}</p>${result.evaluation.grade ? `<p class="muted">等级：${escapeHtml(result.evaluation.grade)}</p>` : ""}</section>
<section class="card"><h2>额外目标</h2>${result.extraObjectives.length ? `<ul>${result.extraObjectives.map((objective) => `<li><strong>${escapeHtml(objective.title)}</strong><span>${escapeHtml(objective.status === "completed" ? "已完成" : "未完成")} · ${escapeHtml(objective.whyItExists)}</span></li>`).join("")}</ul>` : `<p class="muted">本局没有额外目标。</p>`}</section>
<section class="card"><h2>故事记录</h2>${story ? `<ul>${story}</ul>` : `<p class="muted">没有额外故事记录。</p>`}</section>
<section class="card"><details><summary>行动回顾（只读）</summary>${reviews ? `<ul>${reviews}</ul>` : `<p class="muted">没有行动记录。</p>`}</details></section>
<p class="footer">公开结果编号：${escapeHtml(result.publicResultId)} · 只读 URL，知道链接即可查看，不提供身份或行动权限。</p>
</main></body></html>`;
}

export type JourneyResultHtmlView = "player" | "audit";

function playerEndReasonLabel(reason: JourneyMatchResult["endReason"]): string {
  return {
    main_completed: "任务完成",
    identity_killed: "你没有活下来",
    main_blocked: "任务被迫中止",
    timed_out: "时间耗尽",
  }[reason];
}

// When no AI-authored story is available, the player view falls back to a
// plain-language ledger of what the match cost and earned, plus a one-line
// ending status. System-only terms (server verdicts, requirement groups,
// percentages, progress) are intentionally absent from this view.
function playerEndReasonSentence(reason: JourneyMatchResult["endReason"]): string {
  return {
    main_completed: "这局任务完成了。",
    identity_killed: "这局你没能活着离开。",
    main_blocked: "这局任务被迫中止，无法继续推进。",
    timed_out: "这局时间到了，只能就此收手。",
  }[reason];
}

function playerSettlementChangeText(line: JourneySettlementLine): string {
  if (line.before === null || line.after === null) return "";
  return `${line.before} → ${line.after}`;
}

function renderPlayerLedgerMarkup(result: JourneyMatchResult): string {
  const lines = result.settlement.lines;
  const ledger = lines.length
    ? lines.map((line) => {
      const change = playerSettlementChangeText(line);
      return `<p><strong>${escapeHtml(line.label)}</strong>${change ? `<span>${escapeHtml(change)}</span>` : ""}</p>`;
    }).join("")
    : `<p class="muted">${escapeHtml(result.settlement.noChangeSummary || "本局没有额外的资源变化。")}</p>`;
  return `<section class="story" aria-label="本局收获与消耗"><p class="eyebrow">本局收获与消耗</p>${ledger}</section>
<section class="closing"><p>${escapeHtml(playerEndReasonSentence(result.endReason))}</p></section>`;
}

function renderJourneyResultPlayerHtml(result: JourneyMatchResult): string {
  const mission = result.mainMission;
  const storyText = result.story.map((beat) => beat.text.trim()).filter(Boolean).join(" ");
  const bodyMarkup = storyText
    ? `<section class="story" aria-label="对局故事"><p>${escapeHtml(storyText)}</p></section>`
    : renderPlayerLedgerMarkup(result);
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${escapeHtml(mission.title)} · 对局回顾</title>
<style>
:root{color-scheme:dark;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;background:#101318;color:#edf1f7}*{box-sizing:border-box}body{margin:0;background:radial-gradient(circle at 20% 0,#25334a,#101318 48%);line-height:1.7}main{width:min(720px,100% - 32px);margin:0 auto;padding:64px 0 72px}header,.story,.closing{background:#171c25;border:1px solid #2c3747;border-radius:20px;padding:28px;box-shadow:0 16px 42px #0004;margin-bottom:16px}.eyebrow{color:#9cb7d8;font-size:13px;letter-spacing:.08em;text-transform:uppercase}h1{font-size:clamp(28px,6vw,46px);line-height:1.2;margin:8px 0 12px}h2{font-size:20px;line-height:1.3;margin:0 0 12px}.reason{display:inline-block;margin-top:8px;padding:7px 12px;border-radius:99px;background:#2a5360;color:#c9f6ed;font-weight:700}.story p{margin:0;padding:14px 0;border-top:1px solid #2c3747}.story p:first-of-type{border-top:0;padding-top:0}.story p:last-of-type{padding-bottom:0}.story strong,.story span{display:block}.story strong{color:#9cb7d8;font-size:13px;letter-spacing:.04em}.story span{margin-top:3px;color:#d8e0ea}.closing{color:#c2cad5}.muted{color:#a8b3c2}.footer{color:#8996a8;font-size:12px;margin-top:24px}@media(max-width:600px){main{width:min(100% - 20px,720px);padding-top:20px}header,.story,.closing{padding:20px;border-radius:16px}}
</style></head><body><main>
<header><div class="eyebrow">对局回顾</div><h1>${escapeHtml(mission.title)}</h1><span class="reason">${escapeHtml(playerEndReasonLabel(result.endReason))}</span></header>
${bodyMarkup}
</main></body></html>`;
}

export function renderJourneyResultHtml(
  result: JourneyMatchResult,
  view: JourneyResultHtmlView = "player",
): string {
  return view === "audit" ? renderJourneyResultAuditHtml(result) : renderJourneyResultPlayerHtml(result);
}
