import type {
  JourneyDifficulty,
  JourneyEndReason,
  JourneyEndingDetails,
  JourneySettlementLine,
} from "./journeyMatchContracts.ts";

// Stage 2 (nkb.10.2): AI-authored ending story.
//
// This module is deliberately pure and side-effect free. It gathers a
// facts-only "material" package from a finalized match, assembles a tightly
// constrained second-person prompt, and deterministically validates whatever
// text the model returns. The service (journeyMatchStore) owns the actual
// model call and the save; everything here must stay deterministic so a mock
// generator can exercise it in tests without touching the network.

/** Lower bound (inclusive) for an accepted story, in characters. */
export const STORY_MIN_CHARS = 80;
/**
 * Upper bound (inclusive) for an accepted story, in characters. Kept well
 * below the wire-contract story-text ceiling (2000) so a validated paragraph
 * always satisfies `assertJourneyPublicResultSafe`.
 */
export const STORY_MAX_CHARS = 600;

const RISK_LABELS: Readonly<Record<JourneyDifficulty, string>> = Object.freeze({
  low: "风险较低",
  medium: "风险中等",
  high: "风险较高",
});

/**
 * Structural subset of {@link JourneyResolvedAction} — only the fields the
 * story material needs. The real resolved-action type satisfies this shape,
 * so the service can pass its internal records through directly.
 */
export interface StoryMaterialAction {
  readonly title: string;
  readonly content: string;
  readonly location: { readonly name: string };
  readonly risk: JourneyDifficulty;
}

/** Input to {@link collectStoryMaterial}: already-computed, server-owned facts. */
export interface StoryMaterialSource {
  readonly mission: {
    readonly whyItMatters: string;
    readonly successCondition: string;
    readonly startLocationName: string;
  };
  readonly resolvedActions: readonly StoryMaterialAction[];
  readonly endReason: JourneyEndReason;
  readonly endingDetails: JourneyEndingDetails;
  readonly settlementLines: readonly JourneySettlementLine[];
}

/**
 * Curated, facts-only material package handed to the prompt builder. Nothing
 * here is invented: every field is a trimmed copy of a server-owned fact.
 */
export interface JourneyStoryMaterial {
  readonly mission: {
    readonly whyItMatters: string;
    readonly successCondition: string;
    readonly startLocationName: string;
  };
  readonly actions: readonly {
    readonly title: string;
    readonly content: string;
    readonly locationName: string;
    readonly riskLabel: string;
  }[];
  readonly keyChoices: readonly string[];
  readonly endReason: JourneyEndReason;
  readonly endingDetails: JourneyEndingDetails;
  readonly settlementLines: readonly JourneySettlementLine[];
}

/**
 * Payload handed to an injected story generator. The service pre-collects the
 * material so generators (e.g. the modelAdapter-backed one in the MCP runtime)
 * only need to build a prompt and call the model — they never see internal,
 * mutable service records.
 */
export interface JourneyStoryGenerationInput {
  readonly material: JourneyStoryMaterial;
}

/**
 * Async generator injected at service construction. Returns the raw model text
 * (the service validates it), or `undefined` to signal "no story this time".
 * Throwing is also tolerated and degrades to an empty story.
 */
export type JourneyStoryGenerator = (input: JourneyStoryGenerationInput) => Promise<string | undefined>;

/**
 * Gather a facts-only material package. Repeated actions (same title + content)
 * are collapsed so the prompt never feeds the model duplicates. This function
 * only collects and trims; it must never synthesize narrative of its own.
 */
export function collectStoryMaterial(source: StoryMaterialSource): JourneyStoryMaterial {
  const seen = new Set<string>();
  const actions: Array<{
    readonly title: string;
    readonly content: string;
    readonly locationName: string;
    readonly riskLabel: string;
  }> = [];
  for (const action of source.resolvedActions) {
    const title = action.title.trim();
    const content = action.content.trim();
    if (!title && !content) continue;
    const key = `${title}::${content}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const locationName = action.location.name.trim();
    actions.push({
      title: title || content,
      content: content || title,
      locationName,
      riskLabel: RISK_LABELS[action.risk] ?? "风险未明",
    });
  }
  const keyChoices = [...new Set(actions.map((entry) => entry.title).filter((title) => title.length > 0))];
  return {
    mission: {
      whyItMatters: source.mission.whyItMatters.trim(),
      successCondition: source.mission.successCondition.trim(),
      startLocationName: source.mission.startLocationName.trim(),
    },
    actions,
    keyChoices,
    endReason: source.endReason,
    endingDetails: source.endingDetails,
    settlementLines: source.settlementLines,
  };
}

/**
 * Normalize raw model output before validation/storage: trim and strip any
 * surrounding quotation marks the model may have wrapped the paragraph in.
 */
export function cleanStoryText(raw: string): string {
  return raw.trim().replace(/^["“”'`’]+|["“”'`’]+$/gu, "").trim();
}

// English system terms are matched case-insensitively against the lowercased
// text; Chinese system terms are matched verbatim. Anything in this set is a
// server-internal label that must never surface in a player-facing paragraph.
// The set mirrors every system word the prompt (constraint #5) tells the model
// to avoid, so a leak is caught no matter which language the model lands on.
const BANNED_TERMS = /resolution|score|evidence|agentid|agent|grade|completion|progress|percent|continuation|optionid|requirementid|publicresultid|matchid|schemaversion|endreason|explorerid|token|服务器|主线要求|历史镜像|签名行动|身份生命周期|签名记录|schema|身份生命周期管理|进度|完成度|评分|证据|百分比/u;

// The literal percent sign is a number-leak on its own (e.g. "50%"); check it
// against the separator-stripped text so a model can't dodge by spacing it.
// Match BOTH ASCII % (U+0025) and fullwidth ％ (U+FF05) — Chinese IMEs/models
// far more often emit the fullwidth form, which a bare /%/u silently lets through.
const BANNED_PERCENT = /[％%]/u;

// Field separators a model might insert inside a compound token to dodge the
// ban (e.g. "option id", "match-id", "agent_id"). Stripping them before the
// banned-term check turns such compounds back into their contiguous form. The
// global flag is mandatory: without it only the first separator run is removed.
// '/' and '|' are included so "option/id" and "match|id" collapse too.
const FIELD_SEPARATORS = /[\s\-_:./|]+/gu;

/**
 * Strip inter-token separators so a spaced/hyphenated compound system term
 * (e.g. "option id", "match-id", "end_reason") matches its banned contiguous
 * form. Used only for the banned-term scan; length and grounding checks run
 * against the original cleaned text.
 */
function stripFieldSeparators(text: string): string {
  return text.replace(FIELD_SEPARATORS, "");
}

/**
 * Collect the server-owned location names a grounded story must reference.
 * At least one of these (the start location or any action location) must
 * appear in the paragraph; otherwise the model is narrating off-script.
 */
function storyLocationAnchors(material: JourneyStoryMaterial): readonly string[] {
  const names = [material.mission.startLocationName, ...material.actions.map((action) => action.locationName)];
  const seen = new Set<string>();
  const anchors: string[] = [];
  for (const name of names) {
    const trimmed = name.trim();
    // Ignore trivially short labels — they would match as misleading substrings.
    if (trimmed.length < 2) continue;
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    anchors.push(trimmed);
  }
  return anchors;
}

// Vague, filler phrasings the model tends to emit when it is hedging. Lifted
// from the same anti-cliché philosophy as playerJourneyView's narrative gate.
const CLICHE_PHRASES = /做出了关键选择[，,]?现场局势随之改变|任务(?:已经)?完成[，,]?现场局势随之改变|(?:这次)?(?:行动|选择)(?:已经)?(?:取得了结果|产生了影响|带来了变化)|现场的麻烦(?:暂时)?(?:被)?(?:压住|稳住)|后续行动(?:转入|按)[^。，！？]{0,12}路线|推向了更有利的位置|带着本局(?:已经)?结算[^。！？]{0,12}返程|开启了新的篇章|命运的齿轮/u;

export interface StoryValidation {
  readonly ok: boolean;
  readonly reason?:
    | "story_missing"
    | "story_too_short"
    | "story_too_long"
    | "story_not_complete_sentence"
    | "story_banned_term"
    | "story_cliche"
    | "story_not_grounded";
  /** Cleaned text when `ok`; `undefined` otherwise. */
  readonly text?: string;
}

/**
 * Deterministic validation of generated story text.
 *
 * The `material` argument drives a positive fact-grounding check: when the
 * server-owned material carries at least one location name, the paragraph must
 * mention one of them. A story that invents places/people outside the material
 * and names no real location is rejected as `story_not_grounded`. (We do not
 * attempt Chinese-NER fabrication detection — it is unreliable; requiring a
 * real anchor is the stable, deterministic inverse.)
 *
 * The banned-term scan runs against separator-stripped text so a spaced or
 * hyphenated compound ("option id", "match-id") cannot slip past.
 */
export function validateGeneratedStory(text: string | undefined, material?: JourneyStoryMaterial): StoryValidation {
  if (text === undefined || text === null) return { ok: false, reason: "story_missing" };
  const cleaned = cleanStoryText(String(text));
  if (cleaned.length === 0) return { ok: false, reason: "story_missing" };
  if (cleaned.length < STORY_MIN_CHARS) return { ok: false, reason: "story_too_short" };
  if (cleaned.length > STORY_MAX_CHARS) return { ok: false, reason: "story_too_long" };
  if (!/[。！？!?]$/u.test(cleaned)) return { ok: false, reason: "story_not_complete_sentence" };
  const separatorStripped = stripFieldSeparators(cleaned);
  if (BANNED_TERMS.test(separatorStripped.toLocaleLowerCase("en-US"))) return { ok: false, reason: "story_banned_term" };
  if (BANNED_PERCENT.test(separatorStripped)) return { ok: false, reason: "story_banned_term" };
  if (CLICHE_PHRASES.test(cleaned)) return { ok: false, reason: "story_cliche" };
  if (material) {
    const anchors = storyLocationAnchors(material);
    if (anchors.length > 0 && !anchors.some((anchor) => cleaned.includes(anchor))) {
      return { ok: false, reason: "story_not_grounded" };
    }
  }
  return { ok: true, text: cleaned };
}

function endingTone(reason: JourneyEndReason): string {
  switch (reason) {
    case "main_completed": return "你完成了这次托付，可以平稳收束这一程。";
    case "identity_killed": return "你没能活着离开，故事在这里戛然而止。";
    case "main_blocked": return "眼前的路被堵死，你只能中止这次行动。";
    case "timed_out": return "时间耗尽，你不得不就此收手。";
    default: return "这一程到此为止。";
  }
}

/**
 * Assemble the system prompt for the model. The constraints are intentionally
 * strict and restated at the end so a reasoning model (whose planning tokens
 * precede the visible answer) still lands inside the contract.
 */
export function buildStoryPrompt(material: JourneyStoryMaterial): string {
  const actionLines = material.actions.length > 0
    ? material.actions.map((action, index) => {
      return `行动${index + 1}：${action.title}（地点：${action.locationName || "未知"}；${action.riskLabel}）。${action.content}`;
    }).join("\n")
    : "（这次对局没有形成可记叙的具体行动；请围绕出发和结局自然成段。）";

  const ledgerLines = material.settlementLines.length > 0
    ? material.settlementLines
      .map((line) => `- ${line.label}：${line.before} → ${line.after}`)
      .join("\n")
    : "（本局没有产生明显的资源变化。）";

  return [
    "你是一名中文叙事作者。请根据下面这份服务器核对过的素材，为一名玩家写他刚刚结束的一局对局的故事段落。",
    "",
    "【硬性约束】",
    "1. 只用第二人称（“你”）叙述，全程把读者当成亲历者。",
    "2. 只能使用下方素材里出现过的事实，绝不要编造素材里没有的人物、地点、能力、道具或数字。",
    "3. 单一自然段，连贯散文，不要分点、不要标题、不要小节。",
    "4. 字数控制在 80 到 600 字之间；不要写得太短，也不要超过 600 字。",
    "5. 绝不能出现任何系统术语或服务器措辞，例如：服务器、主线要求、进度、完成度、评分、证据、resolution、score、evidence、agentId、grade、percent、% 等。",
    "6. 不要套话，尤其不要用“做出了关键选择，现场局势随之改变”“行动取得了结果”“开启了新的篇章”这类空泛句子。",
    "7. 段落必须以完整句号、感叹号或问号收尾。",
    `8. 结局基调：${endingTone(material.endReason)} 让段落顺着这个基调自然落到结尾。`,
    "",
    "【素材】",
    `任务背景：${material.mission.whyItMatters || "（无背景说明）"}`,
    `成功条件：${material.mission.successCondition || "（无明确成功条件）"}`,
    `出发地点：${material.mission.startLocationName || "（未记录）"}`,
    "实际行动（按发生顺序，已去重）：",
    actionLines,
    "资源与消耗（仅供你把握分寸，不必逐条复述数字）：",
    ledgerLines,
    "",
    "现在请直接输出故事正文，不要任何前言、解释、 Markdown 或引号包裹。",
  ].join("\n");
}
