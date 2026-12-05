# Implementation Tasks — combat-engine-foundation (T1)

> 对应 beads: Obsidian-3dp.1。地基模块，纯新增，不改 raid/exploration/journey/retaliation 既有代码。

## 1. 类型契约与模块骨架

- [ ] 1.1 新建 `tools/agent-server/lib/epoch/combatRules.ts`，定义规则版本常量（如 `COMBAT_RESOLUTION_RULESET_VERSION`）
- [ ] 1.2 定义 `CombatProfileInput`（物理属性 strength/agility/physique、lifetime、stamina、装备攻击/防御加成）与 `CombatProfile`（attack/attackSpeed/moveSpeed/maxLife/defense/lifeRegen/stamina 七维度）
- [ ] 1.3 定义 `CombatEncounterInput`（双方 `CombatProfile`、致命遭遇标记、遭遇上下文、stamina 恢复/消耗配置）与 `CombatEncounterOutcome`（碾压秒杀结局 / 势均力敌需多回合结局，含 `identity_killed` 信号与 `lethalCause`）

## 2. combatProfile 实现

- [ ] 2.1 实现 `combatProfile(input)`：`attack`←strength+装备攻击；`attackSpeed`/`moveSpeed`←agility；`maxLife`←lifetime+physique；`defense`←physique+装备防御；`lifeRegen`←physique（体质自愈）；`stamina`←stamina 资源值
- [ ] 2.2 缺失字段按默认（0）处理；装备加成计入 attack/defense
- [ ] 2.3 实现给默认线性系数，集中为可配置常量，便于 T4 调参

## 3. 闪避衍生实现

- [ ] 3.1 实现 `dodge(selfMoveSpeed, opponentAttackSpeed)`：按速度差值映射闪避值（移速越快于对方攻速闪避越高），纯函数确定性

## 4. 体力机制

- [ ] 4.1 实现每次行动的 stamina 消耗规则（行动消耗量）
- [ ] 4.2 实现 stamina 随时间恢复（恢复速率为可配置参数，带上限）
- [ ] 4.3 实现 stamina 不足时的行动受限（无力进攻/无法撤退）

## 5. resolveCombatEncounter 实现

- [ ] 5.1 实现碾压三维全压制判定：`attack ≥ 对方 maxLife` 且 `attackSpeed > 对方` 且 `moveSpeed > 对方`，三者全满足才碾压
- [ ] 5.2 碾压级：产出秒杀结局（占优方胜），劣势方为致命遭遇主体时携带 `identity_killed` + `lethalCause`；优势方不携带致死信号
- [ ] 5.3 势均力敌级：返回「需进入多回合」结局，携带双方档案与遭遇上下文供 T2 接管
- [ ] 5.4 确保纯数据返回：不 finalize、不写库、不提交事件

## 6. 法力分离保证

- [ ] 6.1 确保 `combatProfile` 入参与输出均不含 intellect/willpower/spirituality；这些法力属性不影响任何物理维度（用类型与测试锁定）

## 7. 纯函数与确定性

- [ ] 7.1 审查实现：无 `Math.random` / `Date.now` / 可变全局；相同输入完全决定输出

## 8. 测试

- [ ] 8.1 新建 `tools/agent-server/test/combatRules.test.ts`
- [ ] 8.2 `combatProfile` 单测：各维度从对应属性派生、装备加成、缺失默认、确定性可重放
- [ ] 8.3 法力分离测试：intellect/willpower/spirituality 不改变物理档案任何维度
- [ ] 8.4 `dodge` 单测：移速远快于攻速高闪避、移速慢于攻速低闪避、确定性
- [ ] 8.5 stamina 机制测试：行动消耗、随时间恢复、不足时行动受限
- [ ] 8.6 `resolveCombatEncounter` 单测：三维全压制碾压秒杀+劣势致死、缺任一维不碾压、势均力敌返回多回合指示、碾压优势方不致死、无副作用（不 finalize/不写库）
- [ ] 8.7 纯函数约束测试：签名不含 projection/EpochProjection/数据库类型

## 9. 验证门禁

- [ ] 9.1 从 `tools/graph-react-app` 运行 `npm run typecheck`
- [ ] 9.2 运行 combatRules 目标测试与完整 `npm test`
- [ ] 9.3 确认 `git diff` 仅新增 `combatRules.ts` + 测试，未触碰 raid/exploration/journey/retaliation 既有文件
