# 结局剧情生成设计（nkb.10.2）

> 日期：2026-08-04　关联：bd `Obsidian-nkb.10.2`、epic `Obsidian-nkb`、OpenSpec `rebuild-journey-match-flow`

## 1. 背景与问题

当前 Journey 结局（result page）呈现的是 `PlayerJourneyView`（v3）的**分段叙事节拍**：`setup/decision/consequence/return`，每段带 `observedConsequence / whyItMatters / resolution / evidenceRefs / grade` 等系统视角字段。这是「系统在解释每个阶段发生了什么、为什么重要」——是**审计/分析报告视角**，不是人类玩家想沉浸的剧情。

nkb.10.2 验收标准要求：默认结果页只显示**一段不重复的连贯中文故事**和结局状态，不出现任务开始/行动经过/身份/主线要求组/服务器核验/进度百分比/成本/内部编号；故事须交代背景/地点、玩家实际做了什么、结果和结局；死亡/阻塞/超时也须自然收束；`?view=audit` 保留完整行动、判定、花费、进度和内部记录。

当前实现与验收标准矛盾：分段节拍 ≠ 一段连贯故事，且公开层暴露系统字段。

## 2. 核心决策

1. **形态**：默认页给人看一段**单一连贯剧情**（第二人称散文，按时间/因果自然流动），不暴露任何阶段切分与系统术语。
2. **生成**：剧情由 `ServerQuestAi` 在**服务端**生成；生成后冻结进结果页 payload，由 receipt 覆盖，之后只读、重启不重生。
3. **强依赖 AI**：AI 可用 → 生成 `story`；AI 不可用 → **不生成任何故事文本**，默认页只报告**收获与消耗账本**（资源/道具/成长/世界变化）+ 终局状态。绝不用规则编织「假剧情」。
4. **账本始终公开**：`settlement`（收获消耗）从 audit 专属提为公开层（无 AI 时它是默认页主内容）。
5. **系统判定移入 audit**：行动判定（resolution/score/factors）、进度百分比、内部编号、evidence、narrativeBeats 原始素材仅 `?view=audit` 输出。

底层服务端核算（玩家实际做了什么、结果、花费、终局）不变，仍是对账与防伪的真相来源。

## 3. 数据模型（PlayerJourneyView 合同变更，breaking）

公开默认层（跨公开边界唯一允许的 Journey 结果表示）：

```ts
interface PlayerJourneyView {
  version: 4;                       // 升版本，标记 breaking
  journeyId: string;
  identity: { displayName: string };
  mission: { title; hook; objective; stakes; urgency };  // 任务背景（剧情所需最小背景）
  outcome: { status: "completed" | "failed"; summary: string }; // 结局状态
  story?: string;                   // AI 生成的一段连贯剧情；AI 不可用时缺省
  settlement: PlayerJourneySettlement;  // 收获消耗账本，始终公开
  nextAction: { label; instruction };
  continuation: { publicId; resumePath; expiresAt; actionLabel };
  storySource: "ai" | "unavailable"; // 生成方式，公开（让前端知道有没有 story）
}
```

audit 专属（不进公开 PlayerJourneyView，仅 `?view=audit` 由内部结构输出）：

- 行动判定：每步 `resolution`（outcome/completionKind/score/factors）、风险、资源花费
- 进度：主线进度、分支状态
- 内部：eventId 编号、evidence refs
- narrativeBeats 原始素材（setup/decision/consequence/return 的系统视角素材，作为 AI 输入与审计留存）
- 生成元数据：`storySource`、AI 模型版本、素材锚点、生成时间、是否经过降级

**移除/降级**：原 v3 公开的 `narrativeBeats`、`grade`（评级）从公开层整体移除，仅 `?view=audit` 输出。`LEGACY_KEYS` 校验相应更新。

## 4. 生成时序（关键技术约束）

`buildEpochResultPagePayload`（`resultPagePayloadRules.ts`）是**同步**函数，而 AI 生成是**异步**。因此 story 不能在 payload 构建时同步调用 AI，必须在更早的终局阶段异步生成、冻结，payload 构建时读取已生成的 story。

```
终局（四种 endReason 之一）→ finalizeJourney（async）
  1. 收集【核算素材包】（确定性，见 §5）
  2. 若 ServerQuestAi 可用 → 调 AI 生成 story（§6 提示词 + §7 校验）
     若不可用 → storySource = "unavailable"，不生成 story
  3. 把 story（或空）+ storySource 冻结写入 journey 的结算数据
  4. buildEpochResultPagePayload 读取已冻结的 story → 组装公开 PlayerJourneyView
  5. resultPageReceipt 覆盖整个 payload（含 story）→ 入库只读
```

receipt 在 story 写入之后计算，因此 story 文本受 receipt 防篡改保护。重启/重放只读取冻结值，不重新生成。

## 5. 核算素材包（AI 的唯一事实来源）

终局时确定性收集，作为 AI 输入与 audit 留存：

- 任务背景：`title / hook / objective / stakes / urgency / region`
- 玩家实际行动序列：每步 `地点 / 行动 / 结果 / 风险 / 资源花费`（来自 `serverFacts` 与 `resolution`）
- 关键选择（choice）与后果、所选路线
- 终局原因：`main_completed / identity_killed / main_blocked / timed_out`
- 资源与世界变化账本（`settlement` 素材）

AI 只能使用这些事实，不得编造未发生的事件或捏造地点/人物。

## 6. AI 提示词约束（硬约束）

- 第二人称（「你」）、连贯中文散文，**单一自然段**，按时间/因果流动
- 只能使用素材包中的事实；不得加入素材外的情节
- 不得出现任何系统术语（resolution/score/grade/evidence/agentId/completion/进度百分比/内部编号/资源 ID 等）
- 交代：任务背景与地点、玩家实际做了什么、发生了什么结果、结局如何
- 四终局各自自然收束（被杀/阻塞/超时不可生硬截断）
- 长度上下限（建议约 120–400 字）

## 7. 生成后确定性校验（防伪 / 质量）

AI 产出生成后，在冻结前过确定性校验；不通过则降级为 `storySource = "unavailable"`（不写 story）：

1. **禁词正则**：`resolution|score|evidence|agentId|grade|completion|journey_reward_|continuationToken|strategy_score_modifier|taskPlan|进度|%` 等系统/内部词，命中即拒。
2. **事实锚点存在**：产出的剧情必须含素材包里的关键锚点（至少：任务涉及的地点、终局状态对应的事实）。
3. **长度上下限**与**完整性**（句号收束、非碎片）。
4. **反套话**：拒绝空洞句（沿用现有 `publicSentence` 的反套话清单思路）。

校验是确定性的，可复现、可测试。

## 8. 渲染

- **默认页（有 AI）**：以 `story` 为主，`outcome.status` 收束；`settlement` 账本默认折叠、可展开。
- **默认页（无 AI）**：无 `story`，主内容为 `settlement` 账本（收获与消耗）+ `outcome.status`；明确不显示「剧情占位」或假故事。
- **`?view=audit`**：默认页内容 + 完整行动判定、进度、内部编号、evidence、narrativeBeats 原始素材、生成元数据。

渲染层需统一到单一公开合同（消除当前 `JourneyMatchResult` 旧结构与 `PlayerJourneyView` v3 两套并存的状况）。

## 9. 影响的代码

- `lib/epoch/playerJourneyView.ts`：PlayerJourneyView 公开合同改（升 v4、去公开 `narrativeBeats`、加 `story?` / `storySource`）；`assertPlayerJourneyView` 更新；`buildPlayerJourneyView` 拆出「素材收集」供 AI 与 audit 共用。
- `lib/epoch/resultPagePayloadRules.ts`：`playerJourneyViewFromInternal` 改为读取已冻结的 story 组装公开层；`assertEpochResultPagePayload` 的 journey 校验适配新合同。
- **新增 story 生成模块**：终局 finalize 阶段 async 调 `ServerQuestAi`/`modelAdapter`，含提示词组装 + §7 校验 + 降级。
- finalize 链路：终局时触发 story 生成并把结果冻结写入结算数据。
- 渲染：`journeyResultHtml.ts` / `http/resultRoutes` 默认页（story 主 + 折叠账本 / 无 story 时账本主）、audit 页；统一到 PlayerJourneyView。
- 测试：PlayerJourneyView v4 合同测试、story 生成与校验测试、无 AI 降级测试、receipt 覆盖 story 测试。

## 10. 验收

- **账本路径（当前 serverAi 未配置即可验）**：打一局真实新对局 → 结果 URL 可打开 → 默认页 = 收获消耗账本 + 终局状态，无 story、无系统术语；`?view=audit` 留完整核算。
- **剧情路径（需先配置 AI 模型）**：配好模型后打一局 → 默认页 = 一段连贯第二人称剧情 + 折叠账本，四终局（含被杀/超时）自然收束，零系统术语；`?view=audit` 含生成元数据。
- **防伪**：story 冻结后受 receipt 覆盖，篡改 payload 应导致 `result_page_receipt_invalid`。
- **回归**：canonical Journey/HTTP 测试、PlayerJourneyView 合同测试、typecheck、install smoke 通过。

## 11. Breaking 与迁移

- PlayerJourneyView 公开合同从 v3 → v4，公开 `narrativeBeats` 移除。旧 v3 数据（如已持久化的结果页）需走 nkb 已有的结果页迁移/隔离工具（`journeyPublicResultMigration.ts`）处理，或在重置后的库中只产出 v4。
- 当前运行库已重置为干净库（见会话记录），新对局将直接产出 v4。

## 12. 待实现计划细化（交给 writing-plans）

- ServerQuestAi/modelAdapter 的具体调用接口与提示词模板
- story 在结算数据中的冻结存储字段
- finalize 链路中 story 生成的确切插入点与超时/失败处理
- 降级时 `storySource = "unavailable"` 的前端呈现细节
