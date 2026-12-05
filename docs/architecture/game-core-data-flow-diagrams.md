---
type: "游戏核心完整数据流转图"
status: "待主创整版确认"
version: "1.5-review"
updated: "2026-08-08"
parent: "game-core-target-architecture"
beads: ["Obsidian-w1s.43", "Obsidian-w1s.46", "Obsidian-w1s.47", "Obsidian-w1s.49", "Obsidian-w1s.50", "Obsidian-w1s.52"]
---

# 《黑曜纪元》游戏核心完整数据流转图

## 1. 文档定位

本文是《黑曜纪元》三大核心目标架构的完整数据流转图，负责把“谁提供什么数据、谁有权修改、写到哪里、失败后从哪里继续”固定下来。对象字段、基数、版本与前身指向见 [三大核心数据模型指向图](game-core-data-model-pointer-diagrams.md)。

本文覆盖第一版所有会改变游戏结果的主流程：

- 历史节点与角色入场。
- 对局内叙事、移动、技能、道具、普通自动战斗和六边形战斗。
- 对局终局、个人结算、正史裁决和历史覆盖。
- 每天东八区凌晨四点的封存收益与年度世界推演。
- 角色死亡、人生终止、知识继承和下一世签发。
- 局外经验、装备、维修、重铸和商城撤离道具。
- 读取页面、故事生成、搜索记忆、失败重试和数据重建。

本文不重复每个模块内部的数值公式。公式由世界、角色、对局三份闭环方案拥有；无论公式怎样调整，都必须走本文规定的数据路径。

权威顺序固定为：

```text
主创已经确认的核心设定
> 三大核心目标架构
> 本数据流转图
> 数据模型指向图
> 主创采用后的规则包与权威逻辑伪代码
> OpenSpec 实施规格
> 当前程序
```

世界、角色、对局三份闭环候选在采用前只是规则来源，不进入权威链。

## 2. 图例与总原则

### 2.1 图例

| 图形或线条 | 含义 |
| --- | --- |
| 方框 `[ ]` | 玩家、Agent、调度器、叙事模型等外部参与者 |
| 圆角框 `([ ])` | 处理过程；只有三个产品核心可以作出游戏决定 |
| 圆柱 `[( )]` | 数据存储 |
| 实线箭头 | 当前请求中的同步读取、决定、确认或权威写入 |
| 虚线箭头 | 可延后、可重试或可重建的数据流 |
| 箭头文字 | 真正跨越模块的数据对象，不表示对方内部表 |

图中的“世界事件流”“角色事件流”和“对局事件流”是同一个权威事件库内的逻辑分区，不是三套互相复制的数据库。

### 2.2 六条不可破坏的规则

1. 产品状态只有三个拥有者：游戏世界、游戏角色、游戏对局。
2. 每份可变数据只有一个拥有者；其他模块只能得到不可变切片、决定或事件。
3. 玩家、Agent、界面、故事文本和模型输出只能表达意图，不能直接建立事实。
4. 所有事实先形成完整事件批次，再一次写入权威事件库。
5. 读取页面和故事都能从事件重建，不能反向修复或修改权威状态。
6. 已经成功的个人结算不会因后续正史失败、历史覆盖或故事生成失败而撤销。

## 3. DFD-0：系统上下文

这一层只回答系统与外界交换什么，不展开内部模块。

```mermaid
flowchart LR
    Player["玩家或 Agent"]
    Scheduler["系统调度器"]
    Designer["策划与内容发布者"]
    StoryModel["叙事模型"]

    Runtime(["黑曜纪元权威游戏运行时"])
    Content[("版本化世界内容与规则集")]
    EventStore[("权威事件库")]
    ReadStore[("读取与故事投影")]

    Player -->|"命令、行动意图、读取请求"| Runtime
    Runtime -->|"服务器确认、可见状态、结算与故事"| Player

    Scheduler -->|"自动战斗 tick、04:00 截止、年度推进、重铸到期"| Runtime
    Runtime -->|"调度执行结果与失败通知"| Scheduler

    Designer -->|"经过审核的新内容与规则版本"| Content
    Content -->|"冻结规则和内容引用"| Runtime

    Runtime -->|"结构化事实与允许视角"| StoryModel
    StoryModel -->|"不具备写入权的故事草稿"| Runtime

    Runtime -->|"不可变事件批次"| EventStore
    EventStore -->|"聚合状态与重放输入"| Runtime
    EventStore -.->|"事件订阅与重建"| ReadStore
    ReadStore -->|"地图、角色、对局、结果和故事视图"| Runtime
```

结论：任何外部参与者都不能直接写世界、角色、对局或事件库。叙事模型也只是受约束的文字生成者。

## 4. DFD-1：三大核心与共同技术基础

```mermaid
flowchart TB
    External["玩家、Agent、调度器"]
    Gateway(["认证、权限、请求格式与版本检查"])
    App(["应用编排：只安排顺序，不保存产品状态"])

    World(["游戏世界核心"])
    Character(["游戏角色核心"])
    Match(["游戏对局核心"])

    Writer(["唯一写入协调器"])
    WorldStream[("世界事件流")]
    CharacterStream[("角色事件流")]
    MatchStream[("对局事件流")]
    OperationLedger[("操作去重与执行结果账")]
    RecoveryQueue[("待继续流程与事件发件箱")]
    Projection[("可重建读取投影")]

    External -->|"命令或定时触发"| Gateway
    Gateway -->|"已认证请求、operationId、expectedVersion"| App

    App -->|"世界请求"| World
    App -->|"角色请求"| Character
    App -->|"对局请求"| Match

    World -->|"WorldDecision 与世界事件批次"| Writer
    Character -->|"CharacterDecision 与角色事件批次"| Writer
    Match -->|"MatchDecision 与对局事件批次"| Writer

    WorldStream -->|"当前世界聚合状态"| World
    CharacterStream -->|"当前角色聚合状态"| Character
    MatchStream -->|"当前对局聚合状态"| Match

    Writer -->|"仅当 ownerCore=world"| WorldStream
    Writer -->|"仅当 ownerCore=character"| CharacterStream
    Writer -->|"仅当 ownerCore=match"| MatchStream
    Writer -->|"登记操作结果"| OperationLedger
    Writer -->|"登记下一步"| RecoveryQueue

    RecoveryQueue -.->|"同一操作继续执行"| App
    WorldStream -.-> Projection
    CharacterStream -.-> Projection
    MatchStream -.-> Projection
    Projection -->|"读取结果"| Gateway
    Gateway -->|"服务器签发的读取响应"| External
```

三个核心的外部接口必须足够小：调用者只提交完整请求，并取得完整决定；不能读取另一核心的内部记录后在外部重新拼规则。

## 5. DFD-2A：所有权威写入的统一路径

无论是玩家行动、自动战斗、结算、年度推演还是重铸完成，真正写入都走同一条路径。

```mermaid
flowchart TB
    Trigger["外部命令或调度触发"]
    Validate(["认证、所有权、格式和规则版本检查"])
    Seen{"operationId 已处理？"}
    Ledger[("操作去重与执行结果账")]
    Version(["读取拥有者事件流并检查 expectedVersion"])
    Conflict{"版本是否仍有效？"}
    Owner(["唯一拥有者核心作出完整决定"])
    Decision{"决定是否允许写入？"}
    Batch["不可变事件批次、结果摘要、后续步骤"]
    Commit(["一个本地事务：追加事件、保存操作结果、写入发件箱"])
    EventStore[("权威事件库")]
    Outbox[("事件发件箱与恢复队列")]
    Projection[("读取投影")]
    Reject["明确错误；不产生游戏事实"]
    Reply["服务器签发的确认结果"]

    Trigger --> Validate
    Validate -->|"通过"| Seen
    Validate -->|"失败"| Reject
    Seen -->|"是"| Ledger -->|"返回第一次的同一结果"| Reply
    Seen -->|"否"| Version --> Conflict
    Conflict -->|"否"| Reject
    Conflict -->|"是"| Owner --> Decision
    Decision -->|"拒绝"| Reject
    Decision -->|"接受"| Batch --> Commit
    Commit --> EventStore
    Commit --> Ledger
    Commit --> Outbox
    EventStore -.-> Projection
    Commit --> Reply
    Reject --> Reply
```

这条路径保证：刷新、断线、网络重发和技术重试都不会重复扣费、重复掉落、重复发奖或重新抽随机数。

## 6. DFD-2B：历史节点入场与三任务生成

```mermaid
flowchart TB
    Player["玩家或 Agent"]
    App(["入场编排"])
    World(["游戏世界核心"])
    Character(["游戏角色核心"])
    Match(["游戏对局核心"])

    WorldState[("当前 WorldRevision、HistoricalNode、默认历史")]
    CharacterState[("CharacterLine 与 LifeIdentity")]
    MatchState[("MatchOfferSet、MatchSnapshot、MatchRuntime")]
    Recovery[("入场锁恢复队列")]
    PowerGate{"entryCombatPower <= maxEntryPower？"}
    WorldSlice["不可变 WorldMatchSlice"]
    PowerExceeded["ENTRY_POWER_EXCEEDED<br/>返回 currentPower 与 maxEntryPower"]

    Player -->|"HistoricalNodeId 与 LifeIdentityId"| App
    App -->|"NodeEntryRequest"| World
    WorldState --> World
    World -->|"HistoricalNodeEntryContext：机会池、节点档位、默认主角、开放状态"| App

    App -->|"TaskProfileRequest"| Character
    CharacterState --> Character
    Character -->|"CharacterTaskProfile：身份、关系、知识、当前正史传说主题"| App

    App -->|"两个冻结上下文"| Match
    Match -->|"恰好三个任务与固定 taskOfferId"| MatchState
    Match -->|"MatchOfferSet"| App
    App -->|"固定的三个任务"| Player

    Player -->|"选择一个任务；可主动卸装"| App
    App -->|"CharacterEntryRequest"| Character
    Character -->|"锁定身份、入场装备与可带道具"| CharacterState
    Character -->|"CharacterMatchSlice、同身份同节点携币次数与 entryLockId"| App

    App -->|"MatchSliceRequest 与已签发战力"| World
    World -->|"比较节点冻结上限"| PowerGate
    PowerGate -->|"是"| WorldSlice
    WorldSlice --> App
    PowerGate -->|"否；不建世界切片"| PowerExceeded
    PowerExceeded -->|"释放 entryLockId"| Recovery
    PowerExceeded -->|"原任务报价仍有效；要求局外卸装后重试"| App

    App -->|"选定任务、两个切片、规则版本、seedRef"| Match
    Match -->|"原子建立快照和运行状态"| MatchState
    Match -->|"matchId 与初始可见状态"| App
    App -->|"服务器签发的建局结果"| Player

    App -.->|"世界切片或建局失败"| Recovery
    Recovery -.->|"按 entryLockId 释放角色入场锁"| Character
```

入场数据边界：

- 任务生成发生在角色确定之后、装备准入之前。
- `CharacterTaskProfile` 不含属性、装备和当前战斗力，卸装不能刷新任务。
- `CharacterMatchSlice` 建立后不能再补带额外装备。
- 入场战力超过节点冻结的默认主角战力 `1.5` 倍时，世界模块必须返回 `ENTRY_POWER_EXCEEDED`，不得生成 `WorldMatchSlice` 或建立 `MatchSnapshot`。编排层释放本次角色入场锁，不扣资源、不自动卸装、不改变原三任务；玩家在局外主动降低装备后才能重新提交。
- 同一 `identityId + lifeVersion + nodeId` 此前成功携出正数货币的次数，由已提交 `IdentityNodeCoinExtractionRecord` 数量重建并随 `CharacterMatchSlice` 冻结；对局只据此计算本局货币倍率。材料、装备、物品和经验不读取这项次数，也不衰减。
- `WorldMatchSlice` 冻结规则解析顺序：局部规则高于全局规则，同层规则按本局第一次生效的顺序取得优先权。
- `WorldMatchSlice`、`CharacterMatchSlice` 和 `MatchSnapshot` 一旦提交便永不跟随局外状态变化。
- `MatchOfferSet` 和所有随机输入必须保存，刷新页面只返回原来的三个任务。

## 7. DFD-2C：对局内行动、叙事与战斗

```mermaid
flowchart TB
    Player["玩家或 Agent"]
    Scheduler["普通自动战斗调度器"]
    NpcClock["局内 NPC 到期时钟"]
    Gateway(["认证与 matchVersion 检查"])
    Match(["游戏对局核心"])
    Snapshot[("不可变 MatchSnapshot")]
    Runtime[("MatchRuntime 与 FactLedger")]
    Seed[("规则版本与确定性 seedRef")]
    NpcDecision(["冻结知识 + 本局观察<br/>MatchNpcPolicySnapshot → 门槛 → 效用 → 唯一同分顺序"])

    Normalize(["把文本或指令规范化为尝试，不把声明当事实"])
    Legal{"位置、目标、知识、能力、资源、状态和剩余时间是否合法？"}
    Invalid["拒绝非法意图；不扣未发生的成本"]
    Pay(["先锁定或支付已经发生的时间与资源成本"])
    CostDeath{"支付成本后生命是否归零？"}
    Resolve(["统一行动解析：叙事、移动、技能、道具、自动战斗、六边形战斗"])
    Atomic(["逐个产生原子效果：命中、伤害、状态、耐久、取得、关系、证据"])
    Death{"每个原子效果后生命是否归零？"}
    Readiness(["按事实派生 MissionReadiness<br/>任务谓词本身不终止对局"])
    Terminal{"人生终局、付费撤离、节点决胜、<br/>已接受主动结算或时间耗尽？"}
    Persist(["原子追加 MatchEventBatch"])
    End(["冻结本局并进入终局流程"])
    Continue["返回新的玩家可见状态"]

    Player -->|"MatchActionRequest：行动意图"| Gateway
    Scheduler -->|"MatchTickRequest：只推进已进入的普通战斗"| Gateway
    NpcClock --> NpcDecision
    Snapshot --> NpcDecision
    Runtime --> NpcDecision
    Seed --> NpcDecision
    NpcDecision -->|"系统签发 MatchIntent"| Match
    Gateway --> Match
    Snapshot --> Match
    Runtime --> Match
    Match --> Normalize --> Legal
    Legal -->|"否"| Invalid --> Player
    Legal -->|"是"| Pay --> CostDeath
    CostDeath -->|"是"| Terminal
    CostDeath -->|"否"| Resolve
    Seed --> Resolve
    Resolve --> Atomic --> Death
    Death -->|"是"| Terminal
    Death -->|"否"| Readiness --> Terminal
    Runtime --> Readiness
    Terminal -->|"否"| Persist
    Terminal -->|"是"| Persist
    Persist --> Runtime
    Persist -->|"未终局"| Continue --> Player
    Persist -->|"已终局"| End
```

局内必须满足：

- 只读取建局时的快照和本局后来产生的事实，不读取最新世界或最新角色状态。
- 自由叙事等待玩家决定时不自动扣局内时间；各行动按自己的真实耗时扣除。
- 行动先结算已经发生的成本；若支付生命、过载或献祭成本后生命归零，立即死亡，后续技能效果不再发生。
- 普通自动战斗每完整一现实秒推进两局内小时；这一倍率不用于叙事、移动和六边形回合。
- 普通战斗开始后不能用普通指令退出。主动撤离道具只可在非战斗状态发动，连续一现实秒后成立。
- 战斗、叙事、技能、道具、掉落、装备耐久和任务进度写入同一 `FactLedger`。
- 任务谓词按“主成功、合法替代、不可逆失败、仍进行中”派生 `SUCCESS_READY / ALTERNATIVE_READY / FAILED_LOCKED / IN_PROGRESS`。前三种状态允许玩家在安全 `ACTIVE_MAP` 免费提交 `CONCLUDE_MATCH`；状态本身不冻结结果，继续行动后必须从最新事实重新派生。
- 每个原子效果后的整场终点严格按“角色死亡/不可逆人生终局、付费主动撤离完成、内容预声明的不可逆节点决定性结局、已接受的 `CONCLUDE_MATCH`、时间耗尽”检查。普通任务门槛、地点或遭遇完成、技术错误都不属于终点。
- 每次有效行动或时间推进都会让到期 NPC 先把冻结知识与本局合法观察合成有效知识，再按冻结 `MatchNpcPolicySnapshot` 枚举候选。普通行动的必要知识可信度至少为 `500/1000`，效用必须大于零；紧急例外和同分顺序只读取权威伪代码第 7.5 节。
- NPC 选择结果仍由对局模块签发系统 `MatchIntent`，再进入和玩家相同的合法性、成本、随机与事实路径；NPC 结果进入同一 `FactLedger`，不会等待玩家逐个触发。
- `BaseCadenceMinutes` 是 `15..1440` 的局内整数分钟。活动对局使用冻结的 NPC 来源版本；世界侧后来迁移、死亡或归档不会穿透本局。
- 故事文本不能补写一次未发生的攻击、死亡、取得物或任务结果。

## 8. DFD-2D：终局、个人结算与正史裁决

```mermaid
flowchart TB
    Terminal["终局事实：人生终局、付费撤离、节点决胜、主动结算或时间耗尽"]
    Match(["游戏对局核心：冻结 FactLedger"])
    MatchStore[("不可变结果快照")]
    App(["结算编排与恢复状态机"])
    Character(["游戏角色核心"])
    CharacterStore[("角色事件流")]
    World(["游戏世界核心"])
    WorldStore[("世界事件流")]
    InflowLedger[("世界经济外部流入账")]
    Recovery[("待继续流程")]
    Projection[("结果与故事投影")]

    Terminal --> Match
    Match -->|"同一事实账计算评价、任务结局、死亡与携出资格"| Match
    Match -->|"PersonalSettlement"| MatchStore
    Match -->|"CandidateHistory"| MatchStore
    MatchStore --> App

    App -->|"settlementId：先提交个人结果"| Character
    Character -->|"经验、普通携出、消耗、耐久、知识、死亡和个人惩罚事件"| CharacterStore
    CharacterStore -->|"PersonalSettlementCommitted"| App

    App -->|"ExternalInflowRecord：historical_node_extracted"| World
    World -->|"按 settlementId 登记实际携出"| InflowLedger

    App -->|"candidateId：随后裁决候选历史"| World
    World -->|"严格比较节点当前正史"| World
    World -->|"CanonDecision：接受、拒绝或待恢复"| WorldStore
    WorldStore -->|"canonDecisionId"| App

    App -->|"应用或失效传说、关系、职位、许可等正史绑定效果"| Character
    Character --> CharacterStore

    App -.->|"任一步暂时失败，只登记下一步"| Recovery
    Recovery -.->|"用原 settlementId、candidateId 或 canonDecisionId 重试"| App

    MatchStore -.-> Projection
    CharacterStore -.-> Projection
    WorldStore -.-> Projection
```

事务切分固定如下：

| 步骤 | 成功后能否被后一步回滚 | 失败时怎样继续 |
| --- | --- | --- |
| 冻结事实与结果快照 | 不能 | 同一对局只允许冻结一次 |
| 提交个人结算 | 不能 | 只重试同一 `settlementId` |
| 登记历史节点外部流入 | 不能影响个人结算 | 只重试该 `settlementId` 的世界经济记录 |
| 正史裁决 | 不能回滚个人结算 | 只重试同一 `candidateId`，重新读取节点最新正史 |
| 应用正史绑定角色效果 | 不能回滚已提交正史 | 只重试同一 `canonDecisionId` |
| 生成故事与页面 | 不能影响任何事实 | 重建或改用确定性模板 |

死亡结算的特殊规则：死亡前已经成立的知识和世界事实继续参与结算与评分；未成功携出的普通货币、材料、物品和装备不进入角色资产。牺牲仍可能形成高评价甚至 S 级正史。

关键物品永远不进入 `PersonalSettlement` 的携出清单。它在 `CandidateHistory` 中只保存候选去向，最终仍由世界核心移动唯一指针；候选没有成为正史时，当前关键物品状态不变。

角色存活时，本局伤势和标记为 `match_temporary` 的状态在结算中清除；已经发生的装备耐久、物品消耗、债务、污染、誓约和其他明确持久代价继续保留。

## 9. DFD-2E：正史覆盖、封存与历史惯性

```mermaid
flowchart TB
    Candidate["CandidateHistory：评价、事实哈希、世界变化请求、关键物品去向"]
    Lock(["按 HistoricalNodeId 串行锁定"])
    World(["游戏世界核心"])
    Current[("当前正史指针与节点状态")]
    Compare{"候选评价是否严格高于当前正史？"}
    Reject["拒绝覆盖；个人结算保持不变"]
    Inertia(["根据后续历史指针构造 HistoricalInertiaPlan"])
    WorldState[("当前 WorldRevision、NPC、势力、地区、规则、资源、关键物品")]
    Validate{"能否在不复活、不复制、不造负库存的前提下闭合？"}
    Pending["不发布半套历史；进入待恢复与审计"]
    Publish(["一个世界事务发布新正史与世界变化"])
    Canon[("新正史指针、历史依赖图、共享 StoryThread")]
    Effects["旧正史绑定效果失效；新效果生效"]
    Seal{"新正史是否为 S？"}
    Entitlement[("封存节点与唯一受益身份")]

    Candidate --> Lock --> World
    Current --> World
    World --> Compare
    Compare -->|"否：同档或更低"| Reject
    Compare -->|"是"| Inertia
    WorldState --> Inertia
    Inertia --> Validate
    Validate -->|"否"| Pending
    Validate -->|"是"| Publish
    Publish --> Canon
    Publish --> Effects
    Publish --> Seal
    Seal -->|"是"| Entitlement
    Seal -->|"否"| Current
```

历史惯性只允许修补“谁承担后续行为、关键物品通过什么可能重新出现、某个地区如何留下相近结果”等因果连接：

- 已死亡 NPC 不复活；需要同一历史职能时，由仍存活且条件成立的 NPC 替代。
- 关键物品不消失、不复制，只能移动当前唯一指针，或通过另一条真实可能重新出现。
- 旧正史角色的传说、关系、职位和许可按当前正史真实行为失效或重算；言论不产生传说。
- 旧参与者的亲历知识、普通携出物、经验、货币和个人结算全部保留。
- 同档评价永不覆盖；只有成为当前正史的 S 级候选才能封存。
- 角色以 S 级正史封存节点但本局同时死亡时，封存和完成者记录仍成立，但该死亡身份不产生后续每日收益。
- 覆盖性小节点可以最高 A，并在同一覆盖序列的新节点发布时关闭；重大可回顾节点保持开放，直到 S 正史封存。

## 10. DFD-2F：凌晨四点截止、封存收益与年度推演

```mermaid
flowchart TB
    Scheduler["东八区每天 04:00 调度器"]
    Cutoff(["建立唯一 cutoffId"])
    EligibilityEvents[("读取截止序号内已生效的 EntitlementEligibilityEvent")]
    CutoffStore[("冻结 WorldRevision、正史序号与可在本截止首次领取的封存资格")]

    Reward(["分支 A：计算封存权益"])
    RewardSlots["每节点五个冻结 A 级奖励槽"]
    Character(["游戏角色核心"])
    CharacterStore[("货币、经验、装备、物品、材料与待领取仓库")]
    RewardLedger[("历史节点外部流入账")]
    RewardRetry[("奖励分支独立重试")]

    Advance(["分支 B：十二个月片世界推演"])
    MonthSlices["12 × 30 日月片<br/>每连续 3 片映射一个季节"]
    Simulate(["人口、生产物流、Lair（巢穴）、<br/>战争前置、地理、规则与事件"])
    DecisionTriggers[("WorldActorDecisionTrigger<br/>真实来源 + 策略触发规则")]
    DecisionReceipts[("WorldActorDecisionReceipt<br/>选中意图或无行动原因")]
    ActorQueue(["共享世界级 NPC／势力到期队列<br/>按 commitmentId / decisionTriggerId 去重"])
    ActorQueueKind{"承诺关闭事件<br/>还是新决策触发？"}
    ActorEvidence[("WorldActorKnowledgeEvidence<br/>与 WorldActorBeliefVersion")]
    ActorPolicy[("NpcPolicyVersion / FactionPolicyVersion")]
    KnowledgeUpdate(["直接观察 → 已送达消息 → 前提信念重建<br/>→ 无环推断 → 结论信念重建"])
    CandidateGate{"候选是否满足知识、能力、<br/>路线、权限和真实资源？"}
    ActionReservation[("WorldActionCostReservation")]
    WorldIntent[("WorldActionIntent")]
    ActorResolution(["新决策：战略效用与唯一同分<br/>承诺关闭：完成／中断规则裁决"])
    WorldActionFacts[("WorldActionResolution<br/>先成本事实、后结果事实")]
    ActionCommitments[("WorldActionCommitment / Closure<br/>跨月、跨年持续行动")]
    Validate{"完整新世界是否通过前后指针、资源和唯一性检查？"}
    WorldStore[("新的 WorldRevision、节点批次与人生变化")]
    LifeChange["签发 WorldLifeChangeDecision；立即应用或排队 PendingLifeChange"]
    AdvanceRetry[("年度分支用同一输入和种子最多重试三次")]
    Failure["三次失败：年份不变，不发布局部结果，发系统通知"]

    Scheduler --> Cutoff
    EligibilityEvents --> Cutoff
    Cutoff --> CutoffStore

    CutoffStore --> Reward
    Reward --> RewardSlots
    RewardSlots -->|"日期、节点、身份、槽位组成去重键"| Character
    Character --> CharacterStore
    Character -->|"EntitlementReceipt"| Reward
    Reward -->|"sealed_node_daily_reward"| RewardLedger
    Reward -.->|"失败"| RewardRetry
    RewardRetry -.-> Reward

    CutoffStore --> Advance
    Advance --> MonthSlices --> Simulate --> DecisionTriggers --> ActorQueue --> ActorQueueKind
    ActorQueueKind -->|"新决策"| KnowledgeUpdate
    ActorQueueKind -->|"承诺真实到期或中断；复用原预留"| WorldIntent
    ActorEvidence --> KnowledgeUpdate
    ActorPolicy --> KnowledgeUpdate
    KnowledgeUpdate --> CandidateGate
    CandidateGate -->|"否；不锁成本"| DecisionReceipts --> ActorQueue
    CandidateGate -->|"是"| ActionReservation --> WorldIntent --> ActorResolution --> WorldActionFacts
    WorldIntent -->|"新决策意图；同批写回执"| DecisionReceipts
    WorldActionFacts -->|"持续行动只写开始事实"| ActionCommitments
    ActionCommitments -->|"真实到期或有中断事实"| ActorQueue
    WorldActionFacts -->|"真实事实命中策略触发规则"| DecisionTriggers
    ActorQueue -->|"本月队列耗尽"| Validate
    Validate -->|"是"| WorldStore
    WorldStore --> LifeChange
    LifeChange --> Character
    Validate -->|"否"| AdvanceRetry
    AdvanceRetry -.->|"未满三次"| Simulate
    AdvanceRetry -->|"已满三次"| Failure
```

两个分支共享同一截止输入，但使用不同操作编号、事务和重试，互不回滚：

- 分支 A 已发奖励，分支 B 失败时不得收回或重发奖励。
- 封存资格的 `firstEligibleCutoffRealDate` 固定为创建时刻之后第一个严格更晚的东八区 `04:00`。`03:55` 创建可进入五分钟后的截止；正好 `04:00:00` 或之后创建只能进入次日截止。截止快照不得仅按自然日期把新资格提前纳入。
- 截止时仍有资格的身份即使在随后推演的一年内死亡，也取得当天奖励；下一次截止不再有资格。
- 活动对局继续使用旧快照。货币和经验进入局外身份；装备、物品和材料进入待领取仓库；本局战力不变。
- 封存奖励不含传说和关键物品。关键、唯一、剧情绑定物品不占奖励槽。
- 当天封存流入不参与正在计算的本次年度经济，从下一次年度推演起进入库存、消费和市场输入。
- 一年固定为十二个三十日月片，`monthIndex=0..11`；`0..2` 为春、`3..5` 为夏、`6..8` 为秋、`9..11` 为冬，每季恰好连续三片。四个季节攻城容器只能读取该映射；任一月片失败都丢弃整份年度草稿。
- 年度推演恰好生成四个季节攻城容器，不得生成第五个；一个容器可以同时影响多个地区。系统再按各地区真实战损、资源和治理能力计算清剿频率与地区专有事件。
- 年度 NPC 与势力不允许用两行未展开函数跳过裁决。每个到期行动必须经过知识更新、策略枚举、可信度与硬条件校验、真实成本预留、`WorldActionIntent`、`WorldActionResolution`、成本事实和结果事实。
- 全部地区本月经济状态先成立，再处理一个共享世界级行动者队列；跨地区的同一 `commitmentId` 或 `decisionTriggerId` 只能执行一次。
- 新决策触发器必须来自真实事实和策略规则，每个到期触发器恰好写一条回执：指向选中意图或记录无合法行动原因；技术失败不写回执。
- `durationMinutes > 0` 的行动开始时只写实际开始成本和 `ACTION_STARTED`，其完成或中断由唯一承诺关闭记录在真实时刻结算；未到期承诺可跨月、跨年，不能提前产出结果。
- 世界 NPC 使用 `0..1000` 的八项个人战略效用；势力使用独立的组织战略效用；局内 NPC 使用 `0..100` 的六项即时效用。三套用途与量纲不能互换。
- 直接观察、转述和推断都形成不可变证据。消息必须有发送者、渠道、发出与到达时刻；同一根事实的重复转述不能重复增信。

## 11. DFD-2G：死亡、人生终止与下一世

```mermaid
flowchart TB
    MatchDeath["来源一：对局已提交的 killed 或 ENDS_LIFE_IDENTITY 事实"]
    WorldDeath["来源二：WorldLifeChangeDecision 中的死亡或永久身份结束事实"]
    Classify(["CharacterCore.classifyLifeTerminal"])
    TerminalDecision[("LifeTerminalDecision<br/>PHYSICAL_DEATH 或 IRREVERSIBLE_IDENTITY_END")]
    NotTerminal["NotTerminal：按普通临时失能继续"]
    Active{"身份是否仍有活动对局？"}
    Pending[("PendingLifeChange 与下一截止失效标记")]
    MatchEnd(["先完成活动对局终局与个人结算"])
    Merge(["按 identityId + lifeVersion 合并为唯一 DeathTransaction"])
    Character(["游戏角色核心"])
    Freeze["冻结终止身份与遗产引用"]
    TerminatingReceipt[("TerminatingIdentityReceipt 与 EstateReferenceSnapshot")]
    World(["游戏世界核心"])
    LifeStore[("LifeIdentity、CharacterLine 与知识记录")]
    WorldAssets[("旧人生资产的世界位置、法律和所有权指针")]
    Entitlement[("封存收益资格")]
    NewLife["角色核心按世界合法来源签发新的 LifeIdentity"]
    Succession[("LifeSuccessionLink")]
    Awaiting["awaiting_population"]

    MatchDeath --> Classify
    WorldDeath --> Classify
    Classify -->|"不满足永久性规则"| NotTerminal
    Classify -->|"接受"| TerminalDecision
    TerminalDecision -->|"来源为对局"| MatchEnd --> Merge
    TerminalDecision -->|"来源为世界"| Active
    TerminalDecision -->|"请求写入 EntitlementEligibilityEvent"| World
    Active -->|"是"| Pending
    Pending --> MatchEnd
    Active -->|"否"| Merge

    Merge -->|"deathTransactionId"| Character
    Character --> Freeze --> TerminatingReceipt
    TerminatingReceipt -->|"归档并终止旧 LifeIdentity"| LifeStore
    Character -.->|"LifeTerminationRecord"| World
    World -->|"停止未来封存收益"| Entitlement
    World -->|"按死亡地点、法律和所有权处理旧资产"| WorldAssets
    Character -->|"完整知识与技能知识写入 CharacterLine"| LifeStore
    World -->|"预留当前世界合法人口、身体或机构来源"| NewLife
    World -->|"暂无合法来源"| Awaiting
    Awaiting -.->|"以后重试原签发流程"| World
    Character -->|"验证来源并建立下一世"| NewLife
    NewLife -->|"追加唯一后继链接"| Succession
    Succession -->|"一级、零经验、无旧属性装备货币关系职位传说"| LifeStore
    LifeStore -->|"继承技能知识全部重新锁定"| NewLife
```

`CharacterCore.classifyLifeTerminal` 是唯一终局分类入口：来源必须指向同一 `identityId + lifeVersion` 的已提交事实并明确声明 `ENDS_LIFE_IDENTITY`，且该结果不能通过等待、治疗、释放、解除状态或其他合法行动恢复同一身份的玩家行动权。昏迷、监禁、控制、重伤和其他临时失能返回 `NotTerminal`。接受后只允许 `PHYSICAL_DEATH` 或 `IRREVERSIBLE_IDENTITY_END`，两者都进入同一冻结、遗产、终局记录与下一世链，具体判定见 [角色闭环候选 8.6](game-core-character-closure-candidate.md#86-年度推进衰老与死亡)。

如果年度推演产生死亡或其他永久人生结束候选，必须先由角色模块接受为 `LifeTerminalDecision`；只有接受后才立即写入下一次截止的封存资格失效事件。该身份仍在旧快照对局中时，原始世界人生变化进入待处理队列，对局可以按旧快照结束；结束后先提交本局终局，再应用待处理变化。若本局也产生终局事实，只能合并成一次人生终止。任何遗产或转世动作前都必须先冻结 `TerminatingIdentityReceipt`，其 `EstateReferenceSnapshot` 是后续资产处理的唯一输入。当前世界暂时没有合法新身份来源时，终局记录保持不可变并进入 `awaiting_population`；以后真正生成下一世时只追加一条 `LifeSuccessionLink`。

## 12. DFD-2H：局外生活、交易、成长与装备服务

### 12.1 DFD-2H1：共享世界服务与资产交易

学习、工作、医疗、住房、制造、维修、市场交易、运输和许可同时涉及世界真实服务与角色资产，必须经过双重预留，不能让任一核心直接修改另一核心的表。

```mermaid
flowchart TB
    Player["玩家或 Agent"]
    App(["局外行动编排"])
    World(["游戏世界核心"])
    Character(["游戏角色核心"])
    WorldStore[("库存、服务容量、设施时段、价格、许可与世界所有权")]
    CharacterStore[("货币、物品、装备、资产、资格与操作锁")]
    Recovery[("局外事务恢复队列")]

    Player -->|"购买、出售、学习、工作、住房、制造、维修、运输或许可请求"| App
    App -->|"WorldServiceRequest"| World
    WorldStore --> World
    World -->|"WorldServiceOffer：真实库存、容量、地点、价格、时段和资格"| App

    App -->|"按 offerId 预留角色付款、材料、物品或资产"| Character
    CharacterStore --> Character
    Character -->|"CharacterServiceReservation 与 characterReservationId"| App

    App -->|"接受报价与角色预留证明"| World
    World -->|"创建 WorldServiceReservation，锁定世界库存、设施时段、交易对手和待结算所有权变化"| WorldStore
    World -->|"WorldServiceDecision 与 serviceSettlementId"| App

    App -->|"应用扣款、取得、交付、维修结果、职位或许可结果"| Character
    Character --> CharacterStore
    Character -->|"CharacterServiceReceipt"| App
    App -->|"完成同一 serviceSettlementId"| World
    World -->|"提交世界侧变化并释放预留"| WorldStore
    World -->|"WorldServiceCompletion"| App
    App -->|"服务器签发结果"| Player

    App -.->|"接受前失败：释放两侧预留"| Recovery
    App -.->|"接受后失败：保持预留并只继续未完成步骤"| Recovery
    Recovery -.-> App
```

共享服务规则：

- `WorldServiceOffer` 是有版本和有效期的冻结报价；库存、路线、设施或资格变化后必须生成新报价。
- 报价成立不等于交易成立。世界和角色两侧预留都成功后，才能接受服务。
- 服务接受后若最后一步暂时失败，恢复队列继续同一个 `serviceSettlementId`，不能重新成交、重复扣款或让同一物品同时属于两人。
- `WorldServiceDecision` 固定 `offerId + serviceSettlementId`；角色提交唯一 `CharacterServiceReceipt` 后，世界只提交唯一 `WorldServiceCompletion`。双方资产效果按相同的转移条目序号核对。
- 交易、赠与、运输和税收只改变位置或所有者；制造、维修、研究、生活消费、手续费和销毁才改变总量。
- 角色知识可以显示配方或旧资产线索，但不能替代真实材料、设施、路线、许可、工时和所有权。

### 12.2 DFD-2H2：经验、撤离道具、维修与重铸

```mermaid
flowchart TB
    Player["玩家或 Agent"]
    App(["局外装备服务编排"])
    World(["游戏世界核心：签发物品服务报价与结果规格"])
    Character(["游戏角色核心"])
    Match(["游戏对局核心"])
    Scheduler["局外重铸到期调度器"]
    CharacterStore[("经验、技能、货币、材料、装备与操作锁")]
    MatchStore[("局内时间、材料、装备镜像与 FactLedger")]
    Seed[("冻结输入、工艺、材料、规则版本与 seedRef")]
    ReforgeDue[("ReforgeDueTask")]

    Experience(["统一经验入口"])
    SkillQueue(["先按队首支付合法技能解锁，再用余值自动升级"])
    ReforgeStart(["局外重铸开始：锁定并消耗旧装备、材料和可选核心"])
    ReforgeFinish(["十现实秒后必定完成；离线继续"])
    NewEquipment["新名称、新数值、新词条；旧品质保底；保留 predecessor 指针"]
    MatchReforge(["局内重铸：先检查剩余局内时间，再消耗材料和局内时间"])

    Player -->|"经验入账或技能队列操作"| Character
    Character --> Experience --> SkillQueue --> CharacterStore

    Player -->|"维修或商城购买请求"| App
    App -->|"WorldServiceRequest"| World
    World -->|"维修报价或固定价撤离道具报价"| App
    App -->|"维修：消耗货币材料并恢复耐久"| Character
    App -->|"购买：扣除 1,000,000 货币并取得撤离道具"| Character
    Character --> CharacterStore

    Player -->|"局外重铸请求"| App
    App -->|"材料、工艺、设施与服务请求"| World
    World -->|"ReforgeServiceDecision：工艺输入、时间、结果规则和 seedRef"| App
    App --> Character
    CharacterStore --> ReforgeStart
    Character --> ReforgeStart
    Seed --> ReforgeStart
    ReforgeStart --> CharacterStore
    ReforgeStart -->|"登记十秒到期任务"| ReforgeDue
    ReforgeDue -.-> Scheduler
    Scheduler --> ReforgeFinish
    Seed --> ReforgeFinish
    ReforgeFinish --> NewEquipment
    NewEquipment -->|"EquipmentGrant"| Character

    Player -->|"对局内重铸意图"| Match
    MatchStore --> MatchReforge
    Match --> MatchReforge
    Seed --> MatchReforge
    MatchReforge --> MatchStore
```

这一图固定以下边界：

- 所有来源的经验都进入同一个角色算法，外部不能自行拆分技能支付和升级顺序。
- 世界核心只签发真实服务条件、容量、价格和装备结果规格；角色核心仍是装备实例、材料、货币和背包的唯一拥有者。
- 局外重铸一旦接受便立即锁定结果所需的随机输入；取消时旧装备和已投入材料不返还，重试不能重抽。
- 旧装备在重铸中销毁；新装备只继承一条按权重随机抽取的旧词条，并保留前身历史指针。旧数值不参与新数值计算。
- 耐久首次降到零时，每个核心独立进行一次 50% 损毁判定；核心损毁的装备只能重铸。
- 局内重铸属于对局事实，必须有足够剩余局内时间才能开始；所得装备是否能带出仍由终局结算和死亡规则决定。
- 局外维修、重铸、购买和经验处理不能改变任何已经建立的 `MatchSnapshot`。

## 13. DFD-2I：读取、故事与世界记忆

```mermaid
flowchart TB
    EventStore[("权威事件库")]
    ResultStore[("不可变结果快照")]
    Projector(["读取投影器"])
    ReadStore[("世界、角色、对局、结果与搜索投影")]
    Query(["读取认证与可见范围过滤"])
    Player["玩家或 Agent"]

    Package(["构造 ResultNarrativePackage：事实、结算、正史决定、允许视角"])
    StoryModel["叙事模型"]
    Validate(["实体、生死、物品、数字、因果和视角校验"])
    Valid{"草稿是否完全受事实支持？"}
    StoryStore[("故事与公开结果投影")]
    Template["确定性模板故事"]

    EventStore -.-> Projector
    ResultStore -.-> Projector
    Projector -.-> ReadStore
    Player -->|"地图、角色、对局、结果、搜索请求"| Query
    ReadStore --> Query --> Player

    ResultStore --> Package
    EventStore --> Package
    Package --> StoryModel
    StoryModel --> Validate --> Valid
    Valid -->|"是"| StoryStore
    Valid -->|"否或模型不可用"| Template --> StoryStore
    StoryStore --> ReadStore
```

读取与叙事规则：

- 世界地图只读取当前 `WorldRevision` 投影；角色页只读取角色投影；活动对局页只读取玩家可知的快照和事实投影。
- 最终结果故事必须在事实冻结、个人结算和正史裁决全部完成后生成。正史尚未裁决时只能显示结构化的“裁决中”状态，不能先写一个猜测世界结果的故事。
- 故事草稿出现不存在的物品、死亡、奖励、数字或世界变化时必须拒绝，改用模板或重新生成。
- 搜索索引、世界记忆和公开页面都可删除重建；删除它们不会丢失游戏事实。
- 每个投影器保存自己的事件序号检查点；重复收到同一事件时覆盖为同一结果，漏失或损坏时从最后可信序号继续或全量重建。
- 故事模型永远没有通向写入协调器或权威事件库的路径。
- 最终页面固定先展示历史对局故事，再展示评价、正史结果、个人得失、共享世界变化，最后折叠详细事实。

## 14. DFD-2J：失败恢复、继续执行与重建

```mermaid
flowchart LR
    Commit(["某一步权威事务成功"])
    Outbox[("事件发件箱与待继续流程")]
    Worker(["恢复工作器"])
    Ledger[("操作去重与步骤状态账")]
    Next(["按同一 ID 执行唯一下一步"])
    Success{"下一步是否成功？"}
    Retry["保留原输入、原 seedRef 和原步骤；稍后重试"]
    Complete["流程完成"]
    EventStore[("权威事件库")]
    Rebuild(["从头重放投影"])
    Projection[("新读取投影")]

    Commit --> Outbox
    Outbox -.-> Worker
    Ledger --> Worker
    Worker --> Next --> Success
    Success -->|"否"| Retry -.-> Outbox
    Success -->|"是"| Ledger
    Ledger --> Complete

    EventStore -.-> Rebuild -.-> Projection
```

对局结算恢复状态固定为两个独立后续分支。个人结算成功后，经济流入登记和正史裁决可以分别重试，任何一边都不得再次执行个人结算：

```text
FACTS_FROZEN
-> PERSONAL_PENDING
-> PERSONAL_COMMITTED
   ├─ ECONOMY_INFLOW_PENDING
   │  -> ECONOMY_INFLOW_RECORDED
   └─ CANON_PENDING
      -> CANON_COMMITTED 或 CANON_REJECTED
      -> CANON_EFFECTS_PENDING
      -> CANON_EFFECTS_COMMITTED
-> COMPLETE（两个分支均结束）
-> STORY_PROJECTED
```

恢复工作器只能继续尚未完成的下一步，不能回到较早步骤重算奖励。读取投影损坏时从权威事件库重建，不允许从页面内容反推事实。

## 15. 权威数据存储清单

| 存储编号 | 逻辑数据 | 唯一拥有者 | 主要写入来源 | 能否从其他数据重建 |
| --- | --- | --- | --- | --- |
| W1 | `WorldRevision`、地区、连接、NPC、势力、规则、`Lair`（巢穴） | 游戏世界 | 世界推进、正史裁决、世界事实 | 否；它本身由世界事件流重放 |
| W2 | `HistoricalNode`、默认历史、当前正史指针、评价、开放/关闭/封存状态 | 游戏世界 | 节点生成、正史裁决、封存 | 否；由世界事件流重放 |
| W3 | 世界资源、物流、市场设施、经济流入流出、关键物品唯一指针 | 游戏世界 | 年度推演、交易世界侧、正史变化 | 否；由世界事件流重放 |
| W4 | 共享 `StoryThread`、历史依赖图、世界行动者知识/策略、行动意图/裁决/事实与跨月跨年承诺 | 游戏世界 | 正史、世界模拟、真实传播与 NPC／势力行动 | 否；由世界事件流重放 |
| C1 | `AccountCharacterRoster`、`CharacterLine`、`LifeIdentity` | 游戏角色 | 建角、人生推进、死亡、转世 | 否；由角色事件流重放 |
| C2 | 知识、等级、区间经验、属性、技能与七套力量状态 | 游戏角色 | 经验入口、个人结算、人生变化 | 否；由角色事件流重放 |
| C3 | 普通物品、装备、货币、材料、住房等人生资产与活动锁 | 游戏角色 | 个人结算、维修、重铸、购买、局外行动 | 否；由角色事件流重放 |
| C4 | 关系、许可、职位、职业、通缉、传说与个人 `StoryThread` | 游戏角色 | 个人事实与 `CanonDecision` | 否；由角色事件流重放 |
| M1 | `MatchOfferSet`、`MatchSnapshot`、`MatchRuntime` | 游戏对局 | 报价、建局、行动与 tick | 否；由对局事件流重放 |
| M2 | `FactLedger`、评价证据、终局状态 | 游戏对局 | 每个经过裁决的原子效果 | 否；由对局事件流重放 |
| M3 | `PersonalSettlement`、`CandidateHistory`、不可变结果快照 | 游戏对局 | 终局冻结 | 否；由对局事件流重放 |
| T1 | `operationId`、步骤状态、第一次执行结果 | 技术基础 | 唯一写入协调器 | 可以从事件与发件箱核对，但不应随意删除 |
| T2 | 发件箱、恢复队列、截止屏障和到期任务 | 技术基础 | 权威事务与调度器 | 可以从未完成流程事件重建 |
| P1 | 世界、角色、对局、结果、搜索与故事投影 | 技术基础 | 投影器 | 是；必须可从事件和结果快照重建 |

`W1～W4`、`C1～C4`、`M1～M3` 在物理上可以共用同一个事务数据库和事件表，但每条记录必须声明 `ownerCore`，且只有对应核心能产生修改它的事件。

## 16. 跨核心数据对象字典

| 数据对象 | 产生者 | 使用者 | 是否不可变 | 关键内容 |
| --- | --- | --- | --- | --- |
| `HistoricalNodeEntryContext` | 世界 | 对局 | 是 | 节点、默认历史、恰好 `6..12` 条冻结机会、`NodeTier`、`Impact`、`ImpactTier`、开放状态与默认主角基准 |
| `CharacterTaskProfile` | 角色 | 对局 | 是 | 身份、关系、知识、正史传说主题；不含属性装备战力 |
| `EntryLockReceipt` | 角色 | 建局编排、恢复流程 | 是 | 被锁身份版本、装备与道具引用、锁状态和释放结果 |
| `MatchOfferSet` | 对局 | 玩家、后续建局 | 是 | 恰好三个任务、报价版本、随机引用与过期条件 |
| `CharacterMatchSlice` | 角色 | 对局、世界准入 | 是 | 唯一保存 `sourceLifeIdentityId + sourceLifeVersion`，并复制属性、物理档案、技能、七体系资源、装备道具锁、入场战力与同身份同节点携币次数 |
| `WorldMatchSlice` | 世界 | 对局 | 是 | 唯一保存 `sourceWorldRevisionId`，并复制地图、NPC、势力、局部优先规则、资源来源、关键物品引用和正史指针 |
| `MatchSnapshot` | 对局 | 对局内部 | 是 | 选定任务、两个切片、地图、局内时间、规则版本、种子引用与切片汇总校验；不重复保存切片来源版本 |
| `MatchEventBatch` | 对局 | 事件库、投影 | 是 | 已付成本、行动结果、事实、版本和玩家可见变化 |
| `PersonalSettlement` | 对局 | 角色 | 是 | 经验、实际消耗、耐久、成功携出、携币次数增量、知识、死亡和个人惩罚；不含关键物品 |
| `PersonalSettlementReceipt` | 角色 | 世界裁决、恢复流程、结果投影 | 是 | 原结算编号与哈希、逐项应用状态；重试返回同一回执 |
| `CharacterSettlementEffect` | 角色 | 恢复流程、审计 | 是 | 指向个人结算回执的单项经验、资产、耐久、知识或惩罚效果 |
| `CandidateHistory` | 对局 | 世界 | 是 | 评价、事实哈希、世界变化请求、关键物品去向和共享故事候选 |
| `CanonDecision` | 世界 | 角色、结果投影 | 是 | 接受/拒绝、旧新正史指针、世界结果与决定 ID |
| `CanonIdentityEffects` | 世界 | 角色 | 是 | 传说、关系、职位、许可及其来源增删 |
| `CanonEffectReceipt` | 角色 | 世界、恢复流程、结果投影 | 是 | 正史效果决定编号与哈希、逐项应用状态 |
| `CharacterCanonEffectRecord` | 角色 | 恢复流程、审计 | 是 | 指向正史效果回执的传说、关系、职位或许可增删记录 |
| `CutoffSnapshot` | 调度编排 | 世界、角色 | 是 | 日期、世界版本、正史序号、当时收益资格 |
| `CutoffEligibilitySnapshot` | 世界 | 角色、恢复流程 | 是 | 截止时真正可领取的封存资格、原受益身份版本与首次可领截止 |
| `EntitlementEligibilityEvent` | 世界 | 下一次截止计算 | 是 | 只因已接受 `LifeTerminalDecision` 而失去未来资格；不修改已经冻结的旧截止，临时失能不能创建 |
| `EntitlementDecision` | 世界 | 角色 | 是 | 节点、身份、五个冻结 A 级奖励槽与外部流入来源 |
| `EntitlementRewardSlot` | 世界 | 角色、外部流入账 | 是 | 决定内稳定槽位序号、奖励类型、数量与来源规格 |
| `EntitlementReceipt` | 角色 | 世界、恢复流程 | 是 | 单日发放决定、决定哈希与五个槽位的角色侧应用结果 |
| `EntitlementEffectRecord` | 角色 | 世界、遗产流程、恢复流程 | 是 | 每个奖励槽的原受益身份版本、实际去向；截止后死亡时经验留在旧身份历史账，资产进入旧人生遗产 |
| `ExperienceDecision` | 角色 | 调用者、恢复流程、结果投影 | 是 | 经验来源哈希、技能队列支付、升级、属性点、余值和不可变经验账条目 |
| `WorldAdvanceDecision` | 世界 | 角色、投影 | 是 | 完整下一世界版本、节点批次、人生变化与审计总账 |
| `WorldLifeChangeDecision` | 世界 | 角色 | 是 | 年度推进来源、目标身份与期望人生版本、具体人生变化和终局影响 |
| `PendingLifeChange` | 世界 | 角色 | 是 | 指向原人生变化决定和阻塞它的活动对局，不复制或改写原决定 |
| `LifeChangeReceipt` | 角色 | 世界、恢复流程 | 是 | 原人生变化决定、可选待处理记录与实际应用结果 |
| `DeathTransaction` | 角色 | 世界、下一世签发 | 是 | `identityId + lifeVersion`、年度与对局死亡来源、唯一终局记录 |
| `TerminatingIdentityReceipt` | 角色 | 世界遗产处理、下一世签发、恢复流程 | 是 | 被冻结身份版本、死亡事务和遗产引用快照；阻止终止后新行动 |
| `EstateReferenceSnapshot` | 角色 | 世界遗产处理 | 是 | 终止瞬间该身份持有或控制的世界资产、合同、许可与位置引用 |
| `LifeTerminationRecord` | 角色 | 世界、下一世签发、人生报告 | 是 | 终止身份、唯一死亡事务和遗产操作；不保存独立死因或下一世字段 |
| `LifeSuccessionLink` | 角色 | 人生报告、轮回线读取 | 是 | 终局记录、上一世和真正生成的下一世；人口不足时可以晚于终局追加 |
| `IdentityGenesisRequest` | 世界 | 角色、下一世签发 | 是 | 当前世界中的合法人口、身体或机构来源及其版本；不得由角色改写 |
| `DeathEstateDecision` | 世界 | 角色、遗产恢复流程 | 是 | 死亡事务、冻结遗产引用、法律与所有权处置及世界侧操作编号 |
| `WorldServiceOffer` | 世界 | 角色、局外编排 | 是 | 地点、库存、容量、价格、资格、时段和有效版本 |
| `CharacterServiceReservation` | 角色 | 世界、局外编排 | 是 | 已锁定付款、材料、物品、资产或资格的证明 |
| `ReservationReceipt` | 角色 | 局外编排、恢复流程 | 是 | 接受前释放角色预留的幂等结果；接受后不得用它撤销成交 |
| `WorldServiceReservation` | 世界 | 局外编排 | 是 | 报价、角色预留证明、世界库存、容量、设施时段和交易对手锁 |
| `WorldServiceDecision` | 世界 | 角色 | 是 | `offerId + serviceSettlementId`、双方预留、转移条目和待应用结果 |
| `ServiceTransferLine` | 世界 | 角色、世界完成流程 | 是 | 同一成交内稳定条目号、方向、唯一来源对象与目标规格 |
| `CharacterServiceReceipt` | 角色 | 世界、恢复流程 | 是 | 服务决定哈希、角色侧扣除与取得结果、逐转移条目状态 |
| `CharacterServiceEffectRecord` | 角色 | 世界完成流程、审计 | 是 | 角色侧应用的转移条目及其回执引用 |
| `WorldServiceCompletion` | 世界 | 结果投影、恢复流程 | 是 | 同一服务决定、角色回执哈希与最终世界侧变化 |
| `WorldServiceEffectRecord` | 世界 | 结果投影、审计 | 是 | 世界侧应用的转移条目及其完成回执引用 |
| `ReforgeOperation` | 角色 | 调度器、世界服务完成、结果投影 | 接受后输入不可变 | 旧装备、全部投入物、冻结世界与工艺、随机、状态以及可选新装备；完成和取消竞争同一操作锁 |
| `EquipmentRetirementRecord` | 角色 | 世界服务完成、结果投影 | 是 | 退役或拆解模式、被终止装备、真实服务决定与允许回收物；不得恢复旧装备 |
| `ExternalInflowRecord` | 角色结算或封存收益流程 | 世界 | 是 | `historical_node_extracted` 或 `sealed_node_daily_reward` 的实际入账量 |
| `ImmutableMatchResult` | 对局 | 角色、世界、结果投影 | 是 | 同一冻结事实账生成的个人结算、候选历史、终局与结果哈希 |
| `ResultNarrativePackage` | 结果投影器 | 叙事模型 | 是 | 事实、个人结果、正史决定、允许视角和可引用实体 |

任何跨核心对象都必须带有来源版本、规则版本、关联流程 ID 和必要的事实哈希。接收者只能验证和应用，不能偷偷改写后再称为原对象。

每条权威事件至少携带：`eventId`、`eventType`、`ownerCore`、`aggregateId`、`operationId`、`causationId`、`correlationId`、输入与结果版本、`rulesetVersion`、`seedRef`、现实时间，以及适用时的世界时间或局内时间。货币、经验、生命、耐久、属性、物品数量和坐标使用整数；概率和百分比使用万分位整数，避免不同环境重放出不同结果。

## 17. 操作编号、串行对象与失败规则

| 流程 | 去重编号 | 必须串行的对象 | 失败后保留什么 | 重试时禁止什么 |
| --- | --- | --- | --- | --- |
| 任务报价 | `taskOfferOperationId` | 身份与节点组合 | 原三个任务与随机引用 | 刷新重抽 |
| 入场锁定 | `entryLockId` | 身份、装备、道具 | 已建立的报价；失败时释放未转正锁 | 同一资产进入第二场对局 |
| 对局行动 | `operationId` + `matchVersion` | `MatchRuntime` | 第一次行动结果 | 重复扣时间、资源或重抽 |
| 个人结算 | `settlementId` | `LifeIdentity` | 已提交全部个人得失 | 因正史失败重新发奖 |
| 历史外部流入登记 | 来源类型 + 原结算编号 + 条目编号 | 世界经济流入账 | 已提交角色资产 | 重复增加世界商品或货币总量 |
| 正史裁决 | `candidateId` | `HistoricalNode` | 当前最新正史和个人结算 | 同档覆盖、用旧正史比较结果强写 |
| 正史绑定效果 | `canonDecisionId` | `LifeIdentity` | 已提交世界正史 | 重复增减传说关系职位 |
| 封存日奖 | 日期 + 节点 + 身份 + 槽位 | `LifeIdentity` 与奖励槽 | 另一 04:00 分支的成功结果 | 因年度失败重发 |
| 年度推进 | `worldAdvanceOperationId` | `WorldRevision` | 旧完整世界版本 | 发布半个世界或换种子重试 |
| 死亡与转世 | `deathTransactionId` + `lifeVersion` | `LifeIdentity` | 已成立的知识和世界事实 | 一次死亡生成两世 |
| 局外重铸 | `reforgeOperationId` | 旧装备、投入材料与核心 | 已接受的消耗、输入和随机结果 | 取消返还、断线重抽 |
| 世界服务与交易 | `offerId` + `serviceSettlementId` | 世界库存/服务容量与角色资产 | 已成功预留或提交的步骤 | 半次所有权转移、重复扣款或重复交付 |

所有随机操作的 `seedRef` 必须由规则版本、操作类型、稳定对象身份、输入版本、服务器秘密承诺和尝试序号共同确定。同一正式操作的技术重试始终使用同一输入与种子。

## 18. 明确禁止的数据路径

| 禁止路径 | 为什么禁止 | 正确路径 |
| --- | --- | --- |
| 玩家或 Agent 直接写事件库 | 文本声明会变成作弊事实 | 意图进入拥有者核心，裁决后写事件 |
| 故事模型直接更新人物、奖励或历史 | 文案可能幻觉或遗漏 | 只返回草稿，由结构化事实校验 |
| 对局读取最新世界或角色内部表 | 会让活动对局在中途变规则 | 只读不可变 `MatchSnapshot` |
| 对局直接修改局外背包和世界正史 | 会把终局、死亡和历史覆盖混成一个事务 | 先产出两个结算对象，再由各自拥有者应用 |
| 世界直接修改角色传说、关系和职位表 | 会产生两份角色权威 | 世界签发 `CanonIdentityEffects`，角色应用 |
| 世界服务直接写角色背包，或角色直接扣世界库存 | 会产生第二份资产权威和半次交易 | 两侧先预留，世界签发决定，角色按结算号应用 |
| 角色直接移动关键物品指针 | 关键物品属于共享世界且必须唯一 | 对局提交候选去向，世界正史裁决决定 |
| 读取投影反向修复事件 | 页面可能过期或损坏 | 删除投影并从事件重建 |
| 正史覆盖撤销个人奖励或记忆 | 玩家已经真实经历并完成个人结算 | 只重算共享世界和正史绑定效果 |
| 两个服务器进程各自写 SQLite 世界 | 无法保证全局事件顺序与唯一正史 | 第一版单写入者；扩展前先换共享事务事件库 |
| 为旧 Journey 保留双写或双读 | 两套合同会持续产生冲突事实 | 一次迁移到新合同后删除旧路径 |

## 19. 一场完整对局的端到端追踪

下面用一个关联编号说明所有数据最终怎样闭环：

```text
correlationId = match-灰港-黑曜15秋-角色B-0001

1. 世界签发 HistoricalNodeEntryContext。
2. 角色签发 CharacterTaskProfile。
3. 对局保存固定的三个任务；玩家选择“引导民众前往避难所”。
4. 角色锁定入场身份、装备和道具，签发 CharacterMatchSlice。
5. 世界校验战力上限并签发 WorldMatchSlice。
6. 对局建立 MatchSnapshot；以后世界推进、局外升级均不改变本局。
7. 每次叙事行动、移动、战斗、道具使用和 NPC 自主行动写入同一 FactLedger。
8. 任务谓词只更新可结算状态；玩家主动结算、节点不可逆决胜、主动撤离、死亡或时间耗尽形成真实终局后，FactLedger 一次冻结。
9. 同一事实账生成 PersonalSettlement 与 CandidateHistory。
10. 角色先按 settlementId 提交经验、损耗、知识和成功携出。
11. 世界再按 candidateId 与灰港节点最新正史比较。
12. 若严格更高，则发布新正史、历史惯性和关键物品唯一去向；否则拒绝覆盖。
13. 角色按 canonDecisionId 应用或失效传说、关系、职位与许可。
14. 投影器生成故事优先结果页；生成失败只影响文字，不影响前十三步。
```

这十四步共用一个 `correlationId` 便于追踪，但使用不同的 `operationId`、`settlementId`、`candidateId` 和 `canonDecisionId`，因此可以知道整场流程属于同一局，也能安全地只重试失败的那一步。

## 20. 实施验收门槛

实现必须用自动测试证明以下结果，才算符合本文：

1. 每份游戏记录都能唯一映射到世界、角色或对局拥有者。
2. 所有修改都经过统一写入路径，重复 `operationId` 返回第一次结果。
3. 任务刷新不变，卸装不能刷新任务，入场失败会释放锁。
4. 活动对局在世界推进、局外升级和装备变化后仍能按原快照完整重放。
5. 个人结算成功而正史裁决失败时，不重复发奖、不回滚个人结果。
6. 同节点并发候选按服务器顺序裁决，同档永不覆盖。
7. 历史覆盖不复活 NPC、不复制关键物品、不制造负库存，也不追回个人携出物。
8. 凌晨四点两个分支可分别失败与重试，任何一边成功都不被另一边回滚。
9. 年度推演三次失败不推进年份，不发布任何局部世界结果。
10. 活动对局期间发生年度死亡时，最终只终止一次人生、只签发一个下一世。
11. 所有随机流程用保存的输入与种子重放得到相同结果。
12. 故事故意写入错误死亡、物品和奖励时会被拒绝，权威结果不变。
13. 删除全部读取投影后，可以从事件和不可变结果快照恢复相同页面数据。
14. 旧 Journey、旧战斗和旧版本合同不能再产生真实写入。

## 21. 整版确认范围

主创审阅本图时，只需要确认四件事：

1. 三个核心的数据拥有权是否符合产品理解。
2. 一场对局是否必须按“个人结算先完成，正史随后独立裁决”执行。
3. 凌晨四点是否必须保持一个截止输入、两个互不回滚的分支。
4. 历史覆盖、死亡、知识继承和故事生成是否严格遵守本文的数据边界。

内部字段名可以在实现时优化，但不得新增第二条权威写入路径，也不得让任何读取页面、故事文本或旧版本合同成为事实来源。
