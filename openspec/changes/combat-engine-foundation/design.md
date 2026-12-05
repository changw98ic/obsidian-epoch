## Context

游戏战斗判定散在 raid、retaliation、exploration、journey 四套，没有共享权威定义。其中 `explorationCombatPower` 把六属性（strength/agility/physique/intellect/willpower/spirituality）揉成一个综合分，**无法表达单次伤害、攻速、移速、闪避这些独立战斗子维度**，因此判不了「碾压式一击必杀」。游戏 identity 有寿元 `lifetime`（生命）、stamina 资源（体力）、装备；match flow 是密封镜像，不持有共享世界。

T1 要把这四套收敛的**第一步**：建立物理战斗档案 + 三维碾压分流，做成不依赖 projection 的纯函数，作为 T2–T5 的地基。

## Goals / Non-Goals

**Goals:**
- 提供物理战斗档案 `combatProfile`（从 strength/agility/physique + lifetime + stamina + 装备派生子维度）。
- 闪避由速度差值衍生；体力消耗与随时间恢复；三维碾压秒杀 vs 进入多回合分流。
- 法力体系（intellect/willpower/spirituality）与物理战斗分离。
- 全部纯函数、确定性、可重放、无副作用；纯新增，不改现有行为。

**Non-Goals（归属其他子任务）：**
- 多回合战斗循环 → T2
- 法术/技能（法力体系消费）→ T2
- 道具主动使用效果 → T3
- match flow 接入 / 快照冻结 → T4
- 终局 finalize / 事件注册 → T5
- 现有系统迁移 → T6

## Decisions

### 决策 1：用「物理战斗档案 combatProfile」而非综合战力分

碾压判定需要单次伤害、攻速、移速等**独立子维度**（综合分无法表达「单次伤害能否一击覆盖对方生命」）。故 `combatProfile` 派生 7 个物理维度：`attack`/`attackSpeed`/`moveSpeed`/`maxLife`/`defense`/`lifeRegen`/`stamina`。
- **替代（否决）**：沿用 `explorationCombatPower` 的单一综合分 —— 无法支撑碾压三维判定。

### 决策 2：属性 → 物理维度映射

- `strength` → `attack`（+装备攻击）
- `agility` → `attackSpeed`、`moveSpeed`
- `physique` → `maxLife` 加成、`defense`（+装备防御）、`lifeRegen`（体质自愈）
- `lifetime` → `maxLife` 基础
- `stamina` 资源 → `stamina` 维度

具体系数（线性/权重）在实现中给默认值，留待 T4 实战调参；spec 只锁映射规则与确定性。

### 决策 3：法力体系与物理战斗分离

`intellect`/`willpower`/`spirituality` 属于**法力/法术体系，与物理战斗是两套**（用户明确）。`combatProfile` 不含法力属性，法术战斗由 T2 另立法力档案处理。避免物理与法力维度混淆。

### 决策 4：闪避由速度差值衍生（非独立维度）

`dodge = f(self.moveSpeed, opponent.attackSpeed)`：自己移速越快于对方攻速，闪避越高。闪避不是 `combatProfile` 的独立属性，而是遭遇时按双方速度差纯计算。符合确定性（无随机）。

### 决策 5：体力消耗与随时间恢复

每次战斗行动消耗 `stamina`；`stamina` 随时间按恢复速率回升；不足时行动受限（无力进攻/撤退）。恢复速率为可配置参数。

### 决策 6：碾压 = 三维全压制

碾压判定：`attack ≥ 对方 maxLife`（一击致死）**且** `attackSpeed > 对方`（先手）**且** `moveSpeed > 对方`（逃不掉），三者全满足才碾压秒杀。这保证「稳定的碾压式一击必杀」（攻速/移速不占优则对方能反击或逃跑，不算碾压）。

### 决策 7：`combatProfile` 接受提取输入，不接 projection

入参是已提取的物理属性/寿元/体力/装备纯数据，不接 `EpochProjection`。这样 match flow（冻结快照）与现有系统（从 projection 提取）共用同一权威实现。现有 `explorationCombatPower` 暂保留，T6 迁移时改为提取 + 调 `combatProfile`。

### 决策 8：碾压致死信号不 finalize

`resolveCombatEncounter` 产出 `identity_killed` 信号 + `lethalCause`，但不终结对局、不写库。终局接入（recordFact→finalize）是 T5 职责。

### 决策 9：纯新增，不改现有代码

只新建 `combatRules.ts` + 测试；raid/exploration/journey/retaliation 既有代码与行为不动，迁移在 T6（带行为等价测试）。

### 决策 10：combatProfile 加射程 range；战斗判定接受空间修正（精确网格战边界）

战斗形态定为**精确网格战（六边形）**。相应地：

- `combatProfile` 加 `range`（攻击射程，←武器类型/装备：近战相邻 1 格 / 远程 N 格）—— 网格战需要攻击距离。
- `resolveCombatEncounter` 与伤害判定接受**空间修正**（背击标记、地形攻击修正、地形防御修正）作为可选输入，由 T2 网格引擎判定后传入。**T1 只接收并纳入数值，不做任何空间计算**。
- 边界：T1 = 纯数值判定（combatProfile/命中/暴击/破甲/碾压/伤害）；T_grid = 网格结构与地形效果；T2 = 网格战引擎（位置/朝向/移动/射程判定/行动顺序/借机/多单位），调 T1 做数值、调 T_grid 查地形。空间上下文（是否背击、所处地形）由 T2 算出后传给 T1。

## Risks / Trade-offs

- **[维度多、公式系数待定]** → spec 锁映射规则与确定性，实现给默认线性系数，T4 实战调参。
- **[dodge 映射曲线 / stamina 恢复速率 待定]** → 实现给默认值，可配置，T4 调参。
- **[法力分离后，法术战斗暂无档案]** → 法术战斗由 T2 另建法力档案；T1 只管物理，不阻断。
- **[combatProfile 与 explorationCombatPower 综合分并存]** → T6 迁移；若存量代码需要综合分，可由 combatProfile 派生一个「总战力」便利值（Open Question）。

## Migration Plan

T1 无迁移（纯新增）。现有系统迁移在 T6。

## Open Questions

- 各维度公式系数、dodge 映射曲线、stamina 恢复速率 —— 待 T4 实战调参。
- 是否需要由 `combatProfile` 派生一个「总战力」便利值供存量用途 —— 待 T6 迁移时定。
