import { useEffect, useMemo, useState } from "react";
import {
  actJourney,
  clearJourneyPlayerToken,
  getJourneyStatus,
  listJourneyTasks,
  journeyPlayerTokenConfigured,
  saveJourneyPlayerToken,
  selectJourneyTask,
  type JourneyActionResolution,
  type JourneyMatchState,
  type JourneyNoActiveMatchState,
  type JourneyTaskChoice,
} from "../api";

function idempotencyKey(prefix: string): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return `${prefix}-${crypto.randomUUID()}`;
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function statusText(state: JourneyMatchState): string {
  if (state.status === "no_active") return "当前没有进行中的对局；服务器不会替你自动选择下一项任务。";
  if (state.status === "ended") {
    return state.endReason === "main_completed" ? "主线完成，对局已结束。" : state.endReason === "identity_killed" ? "当前身份已死亡，对局已结束。" : state.endReason === "main_blocked" ? "主线被服务器确认阻塞，对局已结束。" : "现实期限已到，对局已结束。";
  }
  return "进行中：先看主线，再决定 Agent 要尝试的行动。";
}

function difficultyLabel(difficulty: JourneyTaskChoice["difficulty"]): string {
  return difficulty === "high" ? "高难度" : difficulty === "medium" ? "中等" : "低难度";
}

function actionStateLabel(state: JourneyActionResolution["state"]): string {
  return state === "ended" ? "对局已结束" : "对局进行中";
}

function completionLabel(completion: JourneyActionResolution["resolvedAction"]["completion"]): string {
  return completion === "completed" ? "完整执行" : completion === "partial" ? "部分执行" : "未执行";
}

function riskLabel(risk: JourneyActionResolution["resolvedAction"]["risk"]): string {
  return risk === "high" ? "高风险" : risk === "medium" ? "中风险" : "低风险";
}

function actionOutcomeLabel(action: JourneyActionResolution): string {
  if (!action.success) return "服务器记录了这次尝试";
  return action.resolvedAction.completion === "completed" ? "服务器确认行动完成" : "服务器确认行动已部分执行";
}

function resolvedActionView(action: JourneyActionResolution) {
  return <div className="journey-resolved-action"><h4>服务器核算后的行动</h4><strong>{action.resolvedAction.title}</strong><p><b>执行状态：</b>{completionLabel(action.resolvedAction.completion)} · <b>风险：</b>{riskLabel(action.resolvedAction.risk)}</p><p>{action.resolvedAction.content}</p><p><b>操作要求：</b>{action.resolvedAction.procedure}</p><p><b>核验证据：</b>{action.resolvedAction.expectedEvidence}</p><p><b>服务器结果：</b>{action.resolvedAction.serverOutcome}</p>{action.resolvedAction.targets.length ? <p><b>涉及对象：</b>{action.resolvedAction.targets.join("、")}</p> : null}<p><b>游戏时间：</b>{action.remainingGameMinutesBefore} → {action.remainingGameMinutesAfter} 分钟</p>{action.resolvedAction.costs.length ? <ul>{action.resolvedAction.costs.map((cost) => <li key={cost.costId}>{cost.label}：{cost.paid ? `-${cost.amount}（${cost.before} → ${cost.after}）` : `未扣除，当前 ${cost.before}，不足以支付 ${cost.amount}`} {cost.unit === "game_minutes" ? "游戏分钟" : "单位"} · {cost.reason}</li>)}</ul> : <p>本次没有额外行动资源消耗。</p>}</div>;
}

function taskCard(task: JourneyTaskChoice, onSelect: (task: JourneyTaskChoice) => void, disabled: boolean) {
  return <article className="journey-task-card" key={task.taskOfferId}>
    <div className="journey-task-card-heading"><span>{difficultyLabel(task.difficulty)}</span><h3>{task.title}</h3></div>
    <p>{task.whatToDo}</p>
    <dl>
      <div><dt>成功条件</dt><dd>{task.successCondition}</dd></div>
      <div><dt>为什么重要</dt><dd>{task.whyItMatters}</dd></div>
      <div><dt>服务器起点</dt><dd><code>{task.startLocation.locationId}</code> · {task.startLocation.name}</dd></div>
      <div><dt>目标地点</dt><dd className="journey-location-list">{task.objectiveLocations.map((location) => <span key={location.locationId}><code>{location.locationId}</code><small>{location.name}</small></span>)}</dd></div>
      <div><dt>历史时长</dt><dd>{task.timeLimitGameDays} 游戏日 · 现实 {Math.round(task.realTimeLimitSeconds / 60)} 分钟</dd></div>
    </dl>
    <button type="button" onClick={() => onSelect(task)} disabled={disabled}>选择这项任务</button>
  </article>;
}

export function JourneyMatchPanel() {
  const [tasks, setTasks] = useState<readonly JourneyTaskChoice[]>([]);
  const [marketSnapshotVersion, setMarketSnapshotVersion] = useState(0);
  const [state, setState] = useState<JourneyMatchState | null>(null);
  const [recentEnded, setRecentEnded] = useState<JourneyNoActiveMatchState["recentEndedMatch"]>(undefined);
  const [action, setAction] = useState<JourneyActionResolution | null>(null);
  const [intentText, setIntentText] = useState("");
  const [token, setToken] = useState(() => journeyPlayerTokenConfigured() ? "configured" : "");
  const [tokenDraft, setTokenDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const remaining = useMemo(() => state?.status === "in_progress" ? state.remainingRealSeconds : null, [state]);
  const flowStep = state?.status === "ended" ? 4 : state?.status === "in_progress" ? 3 : tasks.length ? 2 : 1;

  async function load() {
    setLoading(true);
    setError("");
    try {
      const current = await getJourneyStatus();
      if (current.status === "no_active") {
        setRecentEnded(current.recentEndedMatch);
        const market = await listJourneyTasks();
        setTasks(market.tasks);
        setMarketSnapshotVersion(market.marketSnapshotVersion);
        setState(null);
      } else {
        setRecentEnded(undefined);
        setState(current);
        setTasks([]);
      }
    } catch (statusError: unknown) {
      try {
        const market = await listJourneyTasks();
        setTasks(market.tasks);
        setMarketSnapshotVersion(market.marketSnapshotVersion);
        setRecentEnded(undefined);
        setState(null);
      } catch (marketError: unknown) {
        setError(marketError instanceof Error ? marketError.message : statusError instanceof Error ? statusError.message : "无法读取服务器任务。");
      }
    } finally {
      setLoading(false);
    }
  }

  async function loadMarket() {
    setLoading(true);
    setError("");
    try {
      const market = await listJourneyTasks();
      setTasks(market.tasks);
      setMarketSnapshotVersion(market.marketSnapshotVersion);
      setState(null);
    } catch (marketError: unknown) {
      setError(marketError instanceof Error ? marketError.message : "无法读取服务器任务。");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!token) return;
    void load();
  }, [token]);

  async function choose(task: JourneyTaskChoice) {
    setLoading(true);
    setError("");
    try {
      setState(await selectJourneyTask({ taskOfferId: task.taskOfferId, marketSnapshotVersion, idempotencyKey: idempotencyKey("journey-select") }));
      setTasks([]);
    } catch (selectionError: unknown) {
      setError(selectionError instanceof Error ? selectionError.message : "任务选择失败。");
    } finally {
      setLoading(false);
    }
  }

  async function submitAction() {
    if (state?.status !== "in_progress" || !intentText.trim()) return;
    setLoading(true);
    setError("");
    setAction(null);
    try {
      const resolution = await actJourney({
        intentText: intentText.trim(),
        journeyContext: { matchId: state.matchId, expectedVersion: state.matchVersion, idempotencyKey: idempotencyKey("journey-act") },
      });
      setAction(resolution);
      if (resolution.state === "ended") setState({ schemaVersion: 1, matchId: state.matchId, matchVersion: resolution.matchVersion, status: "ended", endReason: resolution.ending || "timed_out", resultUrl: resolution.resultUrl || "" });
      else await load();
      setIntentText("");
    } catch (actionError: unknown) {
      setError(actionError instanceof Error ? actionError.message : "服务器没有接受这次行动。");
    } finally {
      setLoading(false);
    }
  }

  function saveToken() {
    saveJourneyPlayerToken(tokenDraft);
    setToken(tokenDraft.trim());
  }

  return <section className="journey-match-panel" aria-labelledby="journey-match-title">
    <div className="journey-match-heading"><div><span className="journey-eyebrow">服务器驱动 Journey</span><h2 id="journey-match-title">一局完整对局</h2><p>服务器发任务，玩家只选一项；Agent 用自然语言尝试，主线完成或终局后这局就结束。</p></div><button type="button" onClick={() => void load()} disabled={loading || !token}>刷新</button></div>
    <ol className="journey-flow-steps" aria-label="对局流程">
      {([
        [1, "服务器发任务", "任务和地点由服务器提供"],
        [2, "玩家选任务", "只选择，不改写任务内容"],
        [3, "Agent 自由行动", "用自然语言调用 MCP"],
        [4, "一次性结束", "主线、死亡、阻塞或超时"],
      ] as const).map(([step, title, detail]) => <li className={flowStep === step ? "is-current" : flowStep > step ? "is-done" : undefined} key={step}><b>{step}</b><span><strong>{title}</strong><small>{detail}</small></span></li>)}
    </ol>
    {!token ? <div className="journey-token-box"><label htmlFor="journey-player-token">Player token（仅保存在当前浏览器会话）</label><div><input id="journey-player-token" type="password" value={tokenDraft} onChange={(event) => setTokenDraft(event.currentTarget.value)} placeholder="粘贴服务器签发的 player token" autoComplete="off" /><button type="button" onClick={saveToken} disabled={!tokenDraft.trim()}>连接</button></div><small>任务、选择和行动需要玩家令牌；公开结果链接不需要令牌。</small></div> : null}
    {error ? <p className="journey-error" role="alert">{error}</p> : null}
    {state?.status === "ended" ? <div className="journey-ended-box"><div><strong>{statusText(state)}</strong><p>本局已经完整结束，不会自动开始下一局。</p>{action ? resolvedActionView(action) : null}</div><div>{state.resultUrl ? <a href={`${window.location.origin}${state.resultUrl}`} target="_blank" rel="noreferrer">打开公开结果页</a> : null}<button type="button" onClick={() => { setState(null); setAction(null); void loadMarket(); }}>读取服务器任务</button></div></div> : null}
    {!state && recentEnded ? <div className="journey-ended-box"><strong>上一局已结束</strong><p>服务器不会替你自动开始下一局；你可以查看历史结果，再明确选择新的服务器任务。</p><a href={`${window.location.origin}${recentEnded.resultUrl}`} target="_blank" rel="noreferrer">打开上一局公开结果页</a></div> : null}
    {!state && tasks.length ? <div className="journey-task-grid">{tasks.map((task) => taskCard(task, choose, loading))}</div> : null}
    {state?.status === "in_progress" ? <div className="journey-active-flow">
      <div className="journey-active-summary"><div><span className="journey-eyebrow">主线任务（最高优先级）</span><h3>{state.mainMission.title}</h3><p>{state.mainMission.objective}</p><p><strong>成功条件：</strong>{state.mainMission.successCondition}</p><p><strong>为什么重要：</strong>{state.mainMission.whyItMatters}</p></div><div className="journey-progress-number"><strong>{state.mainProgress.percent}%</strong><span>{state.mainProgress.completedRequirementCount}/{state.mainProgress.totalRequirementCount} 个主线要求</span><small>剩余约 {remaining} 秒</small><small>游戏时间余额：{state.remainingGameMinutes} 分钟</small><small>本局资源：专注力 {state.actionResources.focus} · 体力 {state.actionResources.stamina}</small></div></div>
      <div className="journey-location-grid"><div><small>当前地点</small><code>{state.locationContext.currentLocation.locationId}</code><span>{state.locationContext.currentLocation.name}</span></div><div><small>目标地点</small>{state.locationContext.objectiveLocations.map((location) => <span className="journey-location-ref" key={location.locationId}><code>{location.locationId}</code><em>{location.name}</em></span>)}</div><div><small>已知可达地点</small>{state.locationContext.knownReachableLocations.map((location) => <span className="journey-location-ref" key={location.locationId}><code>{location.locationId}</code><em>{location.name}</em></span>)}</div></div>
      <div className="journey-requirements"><h3>主线要求</h3>{state.mainProgress.unfinishedRequirements.map((requirement) => <div key={requirement.requirementId}><span>未完成</span><strong>{requirement.title}</strong><small>{requirement.successCondition}</small></div>)}{state.mainProgress.completedRequirements.map((requirement) => <div className="is-complete" key={requirement.requirementId}><span>已完成</span><strong>{requirement.title}</strong></div>)}</div>
      <div className="journey-branches"><h3>分支（未选路线仍显示，但不计入进度）</h3>{state.mainProgress.branchGroups.flatMap((group) => group.routes.flatMap((route) => route.childTasks.map((child) => <div className={`journey-branch ${child.routeState}`} key={child.childTaskId}><span>{child.routeState === "selected" ? "已选" : child.routeState === "unselected" ? "未选" : "待定"}</span><strong>{child.title}</strong><small>{child.countsTowardProgress ? "计入主线" : "不计入主线"}</small></div>)))}</div>
      <div className="journey-action-box"><h3>用自然语言说明 Agent 要尝试什么</h3><textarea value={intentText} onChange={(event) => setIntentText(event.currentTarget.value)} placeholder="例如：前往服务器给出的地点，先核对现场记录，再按可行路线完成主线要求。" maxLength={4000} /><button type="button" onClick={() => void submitAction()} disabled={loading || !intentText.trim()}>提交行动</button></div>
      {action ? <div className="journey-resolution" role="status"><strong>{actionOutcomeLabel(action)}</strong><p>{action.explanation}</p><small>主线：{action.mainProgressBefore.percent}% → {action.mainProgressAfter.percent}% · {actionStateLabel(action.state)}</small>{resolvedActionView(action)}</div> : null}
      <div className="journey-extra-box"><h3>额外目标（不参与主线完成度）</h3>{state.extraObjectives.map((objective) => <div key={objective.objectiveId}><strong>{objective.title}</strong><span>{objective.status === "completed" ? "已完成" : "未完成"} · {objective.whyItExists}</span></div>)}</div>
    </div> : null}
    {!state && !tasks.length && !error && !loading ? <p className="journey-empty">当前没有可显示的对局或任务。</p> : null}
    {token ? <button className="journey-disconnect" type="button" onClick={() => { clearJourneyPlayerToken(); setToken(""); setTokenDraft(""); setState(null); setTasks([]); }}>断开本次玩家会话</button> : null}
  </section>;
}
