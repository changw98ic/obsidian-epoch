## Why

游戏当前没有统一的战斗判定模组 —— 战斗/战力判定散在四套各自为政的系统里：raid（`combatSettlementRules.raidBattleSettlement`，PVP 双方 power 对比）、retaliation（`retaliationBattleSettlement`，另一套 power 对比）、exploration（`explorationRuntime.explorationCombatPower`，把六属性揉成一个综合分）、journey（`journeyActionResolutionRules.resolveJourneyAction`，10 因素打分）。它们没有共享的权威战斗定义，任何新玩法想用战斗都要重造。

更关键的是：现有战力模型（如 `explorationCombatPower`）把属性揉成**一个综合分**，无法表达「单次伤害、攻速、移速、闪避」这些战斗机制需要的独立子维度，因此连「碾压式一击必杀」都判不了。T1 是整个战斗系统（epic Obsidian-3dp）的地基：先建立**物理战斗档案 `combatProfile`** 与**三维碾压分流**，做成不依赖 projection 的纯函数，供 T2（多回合引擎）、T3（道具效果）、T4（match flow 接入）、T5（终局）复用。

## What Changes

- 新建 `lib/epoch/combatRules.ts`，提供确定性纯函数：
  - `combatProfile(input)`：从**物理属性**（strength/agility/physique）+ 寿元（lifetime）+ 体力（stamina）+ 装备，派生物理战斗子维度档案：`attack`（单次伤害）、`attackSpeed`、`moveSpeed`、`maxLife`、`defense`、`lifeRegen`（体质自愈）、`stamina`。
  - 闪避 `dodge` 不作为独立维度，而由**自己的 `moveSpeed` 与对方 `attackSpeed` 的差值**衍生计算。
  - `resolveCombatEncounter(input)`：按**三维全压制**判定碾压（`attack ≥ 对方maxLife` 且 `attackSpeed > 对方` 且 `moveSpeed > 对方`）→ 秒杀 + 劣势方 `identity_killed` 信号；否则返回「需进入多回合」指示（多回合循环由 T2 实现）。
- **法力体系与物理战斗分离**：`intellect`/`willpower`/`spirituality` 不进入 `combatProfile`，留给 T2 的法术/技能。
- **体力机制**：每次战斗行动消耗 `stamina`，`stamina` 随时间恢复，不足时行动受限。
- 定义 `CombatProfileInput` / `CombatProfile` / `CombatEncounterInput` / `CombatEncounterOutcome` 类型契约，配完整单元测试。

T1 纯新增，**不改动现有 raid/exploration/journey 代码**（迁移在 T6），不改任何既有行为。

## Capabilities

### New Capabilities

- `combat-resolution`：物理战斗档案（从属性派生攻击/攻速/移速/生命/防御/恢复/体力）+ 闪避速度差值衍生 + 三维碾压秒杀与多回合分流。

### Modified Capabilities

（无 —— T1 是纯新增地基。现有系统迁移在 T6。）

## Impact

- 新增：`lib/epoch/combatRules.ts`、`test/combatRules.test.ts`。
- 不碰：match flow、共享世界、commit、现有 raid/exploration/journey/retaliation 代码。
- 受益：epic Obsidian-3dp 的 T2–T5 依赖此地基；T6 迁移时现有系统改调 `combatProfile`。
- 约束：纯函数、确定性可重放、无副作用、不持有 projection 引用、法力属性不混入物理档案。
