## ADDED Requirements

### Requirement: 物理战斗档案 combatProfile

系统 SHALL 提供 `combatProfile(input)` 纯函数，从**物理属性 + 寿元 + 体力 + 装备**派生一份物理战斗子维度档案。档案 MUST 包含下列维度，各维度由指明的来源派生：

- `attack`（单次攻击伤害）← `strength` + 装备攻击加成
- `attackSpeed`（攻击速度/先手）← `agility`
- `moveSpeed`（移动速度）← `agility`
- `maxLife`（生命上限）← `lifetime`（基础）+ `physique`（加成）
- `defense`（防御/减伤）← `physique` + 装备防御加成
- `lifeRegen`（生命恢复/体质自愈）← `physique`
- `stamina`（体力）← `stamina` 资源值
- `range`（攻击射程）← 武器类型/装备（近战：相邻 1 格；远程：N 格）

#### Scenario: 各维度从对应属性派生

- **WHEN** 给定 strength/agility/physique/lifetime/stamina 与装备
- **THEN** `combatProfile` 返回含上述全部维度的档案，每个维度按其来源属性计算

#### Scenario: 装备加成计入攻击与防御

- **WHEN** 输入包含提供攻击/防御加成的装备
- **THEN** `attack` 与 `defense` 维度计入装备加成

#### Scenario: 缺失字段按默认处理

- **WHEN** 某些属性/资源/装备缺失
- **THEN** 缺失部分按 0 或默认值计入，函数仍返回有效档案

#### Scenario: 确定性可重放

- **WHEN** 同一份输入被多次传入
- **THEN** 每次返回完全相同的档案

### Requirement: 法力体系与物理战斗分离

`combatProfile` SHALL 只覆盖**物理战斗维度**（来源仅限 `strength`/`agility`/`physique`/`lifetime`/`stamina` 及装备）。法力属性 `intellect`/`willpower`/`spirituality` SHALL NOT 进入 `combatProfile`，它们属于独立的法力/法术体系，留给 T2（法术与技能）。

#### Scenario: 法力属性不影响物理档案

- **WHEN** 输入包含 intellect/willpower/spirituality 数值
- **THEN** 这些数值不改变 `combatProfile` 的任何物理维度

#### Scenario: 档案不含法力维度

- **WHEN** 审查 `combatProfile` 输出类型
- **THEN** 它不包含法力、法术强度等法力体系字段

### Requirement: 闪避由速度差值衍生

`dodge`（闪避）SHALL NOT 是 `combatProfile` 的独立维度，而由**自己的 `moveSpeed` 与对方的 `attackSpeed` 的差值**计算：自己移速越快于对方攻速，闪避越高。计算 MUST 为纯函数、确定性。

#### Scenario: 移速远快于对方攻速则高闪避

- **WHEN** 自己 `moveSpeed` 明显大于对方 `attackSpeed`
- **THEN** 闪避值高

#### Scenario: 移速慢于对方攻速则低闪避

- **WHEN** 自己 `moveSpeed` 不大于对方 `attackSpeed`
- **THEN** 闪避值低或为零

#### Scenario: 闪避计算确定性

- **WHEN** 相同的 `(self.moveSpeed, opponent.attackSpeed)` 多次计算
- **THEN** 闪避结果完全一致

### Requirement: 体力消耗与随时间恢复

战斗中**每次行动 SHALL 消耗 `stamina`**；`stamina` SHALL **随时间恢复**（恢复速率由实现定，可在配置中调整）。`stamina` 不足时行动受限（无力进攻或撤退）。

#### Scenario: 行动消耗体力

- **WHEN** 一次战斗行动发生
- **THEN** 当前 `stamina` 按该行动的消耗量减少

#### Scenario: 体力随时间恢复

- **WHEN** 时间推进
- **THEN** `stamina` 按恢复速率增加，不超过其上限

#### Scenario: 体力不足限制行动

- **WHEN** `stamina` 低于某行动所需
- **THEN** 该行动不可执行或降级（无力进攻/无法撤退）

### Requirement: 战斗档案不依赖共享世界投影

`combatProfile` MUST 接受已提取的输入（物理属性、寿元、体力、装备），SHALL NOT 接受或引用 epoch `projection`（共享世界投影）。

#### Scenario: 投影提取与手动构造等价

- **WHEN** 调用方从 `projection` 提取出属性/寿元/体力/装备后传入
- **THEN** 结果与用相同数值手动构造的输入完全相同

#### Scenario: 函数不持有投影引用

- **WHEN** 审查 `combatRules.ts` 的 `combatProfile` 签名与实现
- **THEN** 其入参类型不包含 `projection`、`EpochProjection` 或任何共享世界类型

### Requirement: 战力差分流（碾压秒杀 vs 进入多回合）

系统 SHALL 提供 `resolveCombatEncounter(input)` 纯函数，给定双方 `combatProfile`，按**三维全压制**判定碾压：当且仅当 `attack ≥ 对方 maxLife`（一击致死）**且** `attackSpeed > 对方`（先手）**且** `moveSpeed > 对方`（逃不掉）同时成立时，为碾压秒杀；否则为势均力敌，返回「需进入多回合战斗」指示（多回合循环由 T2 实现）。

#### Scenario: 三维全压制判为碾压

- **WHEN** 一方 attack≥对方maxLife 且 attackSpeed>对方 且 moveSpeed>对方
- **THEN** 判定为碾压秒杀

#### Scenario: 缺任一维则不碾压

- **WHEN** 三个条件中有任一不满足（如能一击致死但攻速不占优）
- **THEN** 不判为碾压，返回需多回合指示

#### Scenario: 势均力敌返回多回合指示

- **WHEN** 不构成碾压
- **THEN** 结局标注为「需进入多回合」，携带双方档案与遭遇上下文供 T2 接管

### Requirement: 碾压秒杀与致死信号

碾压时 `resolveCombatEncounter` MUST 产出秒杀结局：三维占优方胜，劣势方被秒杀。若被秒杀方为致命遭遇主体（默认 agent 处于劣势），结局 MUST 携带 `identity_killed` 信号及 `lethalCause`。函数 SHALL NOT 自行终结对局或写状态，终局接入由 T5 负责。

#### Scenario: 碾压劣势方产出致死信号

- **WHEN** agent 被三维碾压且遭遇为致命
- **THEN** 结局携带 `identity_killed` 与致死原因，但函数不 finalize、不写库

#### Scenario: 碾压优势方不致死

- **WHEN** agent 三维碾压对方
- **THEN** 结局为 agent 秒杀获胜，不携带 agent 致死信号

#### Scenario: 判定函数无副作用

- **WHEN** `resolveCombatEncounter` 被调用
- **THEN** 它不修改外部状态、不提交事件、不终结对局，只返回纯数据结局

### Requirement: 暴击由攻击速度衍生触发

暴击（命中弱点造成的额外伤害）SHALL 从攻击方 `attackSpeed` 衍生暴击概率（攻速越快，暴击率越高）。暴击 SHALL NOT 使用 a/(a+b) 对抗模型（暴击无「抗暴」对抗项）。暴击是否触发 MUST 由确定性种子（双方身份 + 回合）按暴击概率决定；触发时伤害按暴击倍率放大。

#### Scenario: 攻速越高暴击率越高

- **WHEN** 攻击方 `attackSpeed` 较高
- **THEN** 衍生出的暴击概率较高

#### Scenario: 暴击触发确定性

- **WHEN** 相同的双方身份与回合多次判定
- **THEN** 暴击是否触发结果完全一致（由确定性种子按概率决定）

#### Scenario: 暴击无对抗项

- **WHEN** 审查暴击判定算法
- **THEN** 它不使用 a/(a+b)，而是从 `attackSpeed` 直接衍生概率

#### Scenario: 暴击放大伤害

- **WHEN** 暴击触发
- **THEN** 本次伤害按暴击倍率放大

### Requirement: 破甲由对方状态触发

破甲（无视对方 `defense`）SHALL NOT 是攻击方固定属性，而由**对方状态**触发：对方当前生命不足（低血量）或对方带有负面 buff（T7 buff 系统）时，攻击产生破甲（无视 `defense` 的一部分或全部）。在 T7 buff 系统就绪前，破甲 SHALL 只基于「对方生命不足」条件；负面 buff 触发部分待 T7 接入。判定 MUST 确定性。

#### Scenario: 对方低血量触发破甲

- **WHEN** 对方当前生命低于其 `maxLife` 的某阈值
- **THEN** 攻击产生破甲，无视对方部分 `defense`

#### Scenario: 对方负面 buff 触发破甲（T7 后）

- **WHEN** 对方带有负面 buff 且 T7 已接入
- **THEN** 攻击产生破甲

#### Scenario: 对方满血且无负面 buff 不破甲

- **WHEN** 对方生命充足且无负面 buff
- **THEN** 攻击不产生破甲，正常受 `defense` 减伤

#### Scenario: 破甲判定确定性

- **WHEN** 相同的对方状态多次判定
- **THEN** 破甲结果完全一致

### Requirement: 战斗判定接受空间修正（背击 / 地形）

`resolveCombatEncounter` 与伤害判定 SHALL 接受**空间修正**作为可选输入（由 T2 网格引擎判定后传入），包括：

- **背击标记**：攻击从目标侧翼/后方发起时，加成伤害或无视部分 `defense`。
- **地形攻击修正**：攻击方所处地形的攻击加成（如高地）。
- **地形防御修正**：目标所处地形的防御加成（如掩体）。

缺省时按无修正计算。空间修正本身由 T2/T_grid 计算，T1 只接收并纳入数值判定。判定 MUST 确定性。

#### Scenario: 背击加成伤害

- **WHEN** 攻击带有背击标记
- **THEN** 伤害按背击加成放大，或无视目标部分 `defense`

#### Scenario: 高地攻击修正

- **WHEN** 攻击方处于高地（地形攻击修正）
- **THEN** 攻击数值获得高地加成

#### Scenario: 掩体防御修正

- **WHEN** 目标处于掩体（地形防御修正）
- **THEN** 目标 `defense` 获得掩体加成，减免伤害

#### Scenario: 无空间修正时按默认

- **WHEN** 未提供任何空间修正
- **THEN** 判定按无修正的基础数值计算

### Requirement: 纯函数、确定性与可重放

`combatRules.ts` 导出的所有函数（`combatProfile`、`resolveCombatEncounter`、dodge 计算等）MUST 为纯函数：相同输入永远产生相同输出，无副作用，不读可变全局，不依赖时间或随机源。

#### Scenario: 无随机源

- **WHEN** 审查 `combatRules.ts` 实现
- **THEN** 不调用 `Math.random`、`Date.now` 或任何非确定性来源

#### Scenario: 输入完全决定输出

- **WHEN** 两次调用使用完全相同的输入
- **THEN** 两次返回的结构与数值完全一致
