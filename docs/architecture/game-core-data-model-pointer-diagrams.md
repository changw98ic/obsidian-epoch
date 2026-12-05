---
type: "游戏核心数据模型指向图"
status: "待主创整版确认"
version: "1.6-review"
updated: "2026-08-08"
parent: "game-core-target-architecture"
companion: "game-core-data-flow-diagrams"
beads: ["Obsidian-w1s.44", "Obsidian-w1s.45", "Obsidian-w1s.46", "Obsidian-w1s.47", "Obsidian-w1s.49", "Obsidian-w1s.50", "Obsidian-w1s.52"]
---

# 《黑曜纪元》三大核心数据模型指向图

## 1. 文档定位

本文规定《黑曜纪元》逻辑数据模型中的对象指向关系，回答六件事：

1. 每个对象由游戏世界、游戏角色还是游戏对局拥有。
2. 一个对象保存哪个目标对象的 ID。
3. 一对一、一对多和可空关系怎样表达。
4. 哪些指针可以移动，哪些一经建立永不修改。
5. 历史覆盖、地区变化、死亡转世、装备重铸后怎样保留前后关系。
6. 跨核心怎样引用事实而不直接修改对方的数据。

本文是 [完整数据流转图](game-core-data-flow-diagrams.md) 的配套模型。数据流转图回答“先做什么、后做什么”；本文回答“处理完成后，哪些对象通过什么指针连在一起”。

本文定义逻辑关系，不提前强制某一种数据库表结构。事件流、关系表或快照表可以采用不同物理实现，但必须满足本文的指针方向、唯一拥有者和历史保留规则。

权威顺序与目标架构一致：主创已确认设定、目标架构、数据流转图、本文、主创采用后的规则包与权威逻辑伪代码、OpenSpec、当前程序。三份闭环候选在采用前不属于权威合同。

### 1.1 图谱目录

| 图号 | 回答的问题 |
| --- | --- |
| `DM-0` | 三大核心之间允许怎样互相引用 |
| `DM-W1` | 当前共享世界怎样指向不可变世界版本与对象版本 |
| `DM-W2` | 地区迁移、连接、NPC、势力、局部规则和巢穴怎样保持身份连续 |
| `DM-W2B` | 世界 NPC 与势力的知识、策略、行动意图、成本和事实怎样连接 |
| `DM-W3` | 历史节点、正史覆盖、封存、历史惯性和共享故事线怎样串联 |
| `DM-W4` | 世界库存、外部流入与唯一关键物品怎样避免复制 |
| `DM-C1` | 账号凭证、无限轮回线、人生、知识与个人故事线怎样连接 |
| `DM-C2` | 当世成长、资产、货币、关系、传说和社会资格归谁所有 |
| `DM-C3` | 装备、核心、词条与重铸前身怎样保留历史 |
| `DM-M1` | 三任务报价与入场快照怎样固定来源版本 |
| `DM-M1B` | 局内 NPC 怎样冻结世界来源版本、知识和策略，并追加本局观察 |
| `DM-M2` | 行动意图怎样变成事实、评价、结算、候选历史与故事包 |
| `DM-M3` | 个人结算、正史裁决与角色回执怎样做到可重试但不重复 |
| `DM-X1` | 跨核心引用允许携带哪些 ID、版本和哈希 |
| `DM-X2` | 局外服务怎样用双方预留、唯一结算号和双方回执完成资产交易 |
| `DM-X3` | 凌晨四点截止、封存日奖与活动对局期间的人生变化怎样排队和去重 |
| `DM-E1` | 操作、事件、因果、发件箱和投影检查点怎样追踪 |

### 1.2 本版统一结论

| 容易产生歧义的事项 | 唯一正式答案 |
| --- | --- |
| 当前正史 | `currentCanonId` 只保存在不可变 `HistoricalNodeVersion`；覆盖时发布新节点版本 |
| 入场世界来源 | 只保存在 `WorldMatchSlice.sourceWorldRevisionId` |
| 入场角色来源 | 只保存在 `CharacterMatchSlice.sourceLifeIdentityId + sourceLifeVersion` |
| 知识来源 | 全部 `sourceRefs` 合计至少一个；`sourceFactRefs` 只是可为空的对局事实子集 |
| 局外服务 | 使用双方预留、`offerId + serviceSettlementId`、角色回执和世界完成记录 |
| 凌晨四点 | `CutoffSnapshot`、长期 `SealedEntitlement`、单日 `EntitlementDecision` 与五个奖励槽分开 |
| 角色堆叠物 | 使用 `CharacterItemStack`；不得与世界 `StockBatch` 共用类型或 ID |
| 关键物品保管人 | 只允许 NPC、势力、地区或世界地点，禁止角色身份与背包 |
| 世界资源追溯 | 批次先指向来源交易，只有开采交易再直接指向资源点 |
| NPC 与环境行动 | 由对局模块签发系统 `MatchIntent` 后进入统一裁决，不直接写事实 |
| 世界 NPC 与势力行动 | 由 WorldCore 依次生成知识证据、信念版本、策略候选、`WorldActionIntent`、成本预留、裁决和世界行动事实 |
| 活动对局中的 NPC | 冻结 `sourceNpcId + sourceNpcVersionId`；共享世界可继续生成新版本，不建立阻塞世界的待处理队列 |
| 人生终局判定与原因 | CharacterCore 先用 `LifeTerminalDecision` 排除临时失能；`DeathTransaction` 再合并全部已接受来源并作为唯一原因权威，`LifeTerminationRecord` 不保存 `causeRef` |
| 延迟下一世 | `LifeTerminationRecord` 不保存待补的下一世；真正生成后追加唯一 `LifeSuccessionLink` |
| 巢穴术语 | 正式英文对象名统一为 `Lair`，中文显示名为“巢穴”，不采用其他英文别名 |

## 2. 指针类型与图例

### 2.1 八类指针

| 指针类型 | 示例 | 是否可变 | 用途 |
| --- | --- | --- | --- |
| 稳定身份指针 | `regionId`、`identityId`、`nodeId` | 否 | 指向同一个长期对象，不因改名、迁移或状态变化而改变 |
| 当前头指针 | `currentRevisionId`、`currentIdentityId` | 是，但必须原子移动 | 找到当前有效世界或当世身份 |
| 版本内选择指针 | `HistoricalNodeVersion.currentCanonId` | 否 | 表示该节点版本采用哪条正史；覆盖时发布新节点版本，不原地移动 |
| 版本指针 | `worldRevisionId`、`sourceLifeVersion` | 否 | 固定读取某一历史版本，不自动追随当前状态 |
| 前身指针 | `parentRevisionId`、`predecessorEquipmentId` | 否 | 保存版本、地区、势力、故事线或装备的历史来源 |
| 来源指针 | `sourceFactRef`、`sourceCanonId` | 否 | 证明知识、传说、资产、关系或结果从哪里产生 |
| 快照来源指针 | 切片内的 `sourceWorldRevisionId` 加 `sliceHash` | 否 | 证明局内副本来自哪里，但局内只读取自己的副本 |
| 派生反向指针 | “该 NPC 参与过哪些节点” | 可重建 | 供搜索和界面使用，不作为权威关系 |

### 2.2 图中方向

所有实线箭头都从“保存字段的对象”指向“该字段引用的目标对象”。例如：

```text
CharacterLine -- currentIdentityId --> LifeIdentity
```

表示 `currentIdentityId` 保存在 `CharacterLine` 上，不表示 `LifeIdentity` 可以反向修改轮回线。

虚线箭头表示可重建反向索引、读取投影或快照来源说明，不是可写权威指针。

Mermaid 源码中箭头左侧的英文标识只用于排版；方框内可见名称、正文和指针目录使用唯一正式对象名，不允许据排版简称再建立一套类型。

### 2.3 指针基本规则

1. 所有稳定 ID 全局唯一、永不复用。
2. 当前头指针只能指向已经完整写入并通过校验的目标。
3. 当前头指针移动和新目标写入必须在同一个权威事务中完成。
4. 已发布版本、前身指针、来源指针和快照来源永不原地修改。
5. 对象死亡、销毁、失效或被覆盖后保留归档记录，旧指针仍然可解析。
6. 跨核心不建立带级联修改或级联删除的可写数据库外键。
7. 名称、显示标题和文本不能替代稳定 ID。

## 3. DM-0：三大核心总指向图

```mermaid
flowchart LR
    subgraph W["游戏世界"]
        WorldHead["WorldHead"]
        WorldRevision["WorldRevision"]
        HistoricalNodeIdentity["HistoricalNodeIdentity"]
        HistoricalNodeVersion["HistoricalNodeVersion"]
        CanonRecord["CanonRecord"]
        CanonDecision["CanonDecision"]
        SealedEntitlement["SealedEntitlement"]
    end

    subgraph C["游戏角色"]
        Account["Account"]
        CharacterLine["CharacterLine"]
        LifeIdentity["LifeIdentity"]
        KnowledgeRecord["KnowledgeRecord"]
        SettlementReceipt["PersonalSettlementReceipt"]
        CanonEffectReceipt["CanonEffectReceipt"]
    end

    subgraph M["游戏对局"]
        TaskOfferSet["MatchOfferSet"]
        Match["MatchAggregate"]
        MatchSnapshot["MatchSnapshot"]
        WorldMatchSlice["WorldMatchSlice"]
        CharacterMatchSlice["CharacterMatchSlice"]
        FactLedger["FactLedger"]
        MatchFact["MatchFact"]
        PersonalSettlement["PersonalSettlement"]
        CandidateHistory["CandidateHistory"]
    end

    WorldHead -->|"currentRevisionId 1"| WorldRevision
    HistoricalNodeVersion -->|"nodeId 1"| HistoricalNodeIdentity
    HistoricalNodeVersion -->|"currentCanonId 1"| CanonRecord
    CanonRecord -->|"sourceCandidateId 0..1"| CandidateHistory
    CanonDecision -->|"candidateId 1"| CandidateHistory
    CanonDecision -->|"resultCanonId 0..1"| CanonRecord
    SealedEntitlement -->|"sealedCanonId 1"| CanonRecord
    SealedEntitlement -.->|"beneficiaryIdentityId 1"| LifeIdentity

    CharacterLine -->|"accountId 1"| Account
    CharacterLine -->|"currentIdentityId 0..1"| LifeIdentity
    LifeIdentity -->|"characterLineId 1"| CharacterLine
    KnowledgeRecord -->|"characterLineId 1"| CharacterLine

    TaskOfferSet -.->|"nodeId 1"| HistoricalNodeIdentity
    TaskOfferSet -.->|"identityId 1"| LifeIdentity
    Match -->|"offerSetId 1"| TaskOfferSet
    Match -->|"snapshotId 1"| MatchSnapshot
    MatchSnapshot -->|"worldSliceId 1"| WorldMatchSlice
    MatchSnapshot -->|"characterSliceId 1"| CharacterMatchSlice
    Match -->|"factLedgerId 1"| FactLedger
    MatchFact -->|"factLedgerId 1"| FactLedger
    WorldMatchSlice -.->|"sourceWorldRevisionId 1"| WorldRevision
    CharacterMatchSlice -.->|"sourceLifeIdentityId + sourceLifeVersion 1"| LifeIdentity
    PersonalSettlement -->|"matchId 1"| Match
    CandidateHistory -->|"matchId 1"| Match
    SettlementReceipt -.->|"settlementId 1 + hash"| PersonalSettlement
    CanonEffectReceipt -.->|"canonDecisionId 1"| CanonDecision
    KnowledgeRecord -.->|"sourceFactRefs 0..*，是 sourceRefs 的可选子集"| MatchFact
```

总图中的跨核心虚线只表示稳定来源引用。世界不能通过 `beneficiaryIdentityId` 修改角色，角色也不能通过 `sourceFactRefs` 修改对局事实。知识的全部 `sourceRefs` 合计必须至少一个；对局事实只是来源类型之一，因此 `sourceFactRefs` 可以为空。

`currentCanonId` 的唯一权威位置是 `HistoricalNodeVersion`。`sourceWorldRevisionId` 与 `sourceLifeIdentityId + sourceLifeVersion` 的唯一权威位置分别是 `WorldMatchSlice` 和 `CharacterMatchSlice`；`MatchSnapshot` 只保存两个切片 ID，并可保存由切片重新计算的汇总校验哈希，不重复保存来源指针。

## 4. 游戏世界数据模型

### 4.1 DM-W1：世界版本根与对象版本

```mermaid
flowchart TB
    WorldHead["WorldHead<br/>唯一可变世界头"]
    WorldRevision["WorldRevision<br/>发布后不可变"]
    WorldRevisionParent["较早 WorldRevision"]
    ObjectRef["WorldRevisionObjectRef<br/>entityType + stableId + versionId"]
    ObjectVersion["WorldObjectVersion<br/>某对象在该世界版本的状态"]
    PreviousObjectVersion["较早 WorldObjectVersion"]
    StableIdentity["WorldObjectIdentity<br/>稳定身份"]

    WorldHead -->|"currentRevisionId 1"| WorldRevision
    WorldRevision -->|"parentRevisionId 0..1"| WorldRevisionParent
    WorldRevision -->|"objectVersionRefs 1..*"| ObjectRef
    ObjectRef -->|"objectVersionId 1"| ObjectVersion
    ObjectVersion -->|"stableObjectId 1"| StableIdentity
    ObjectVersion -->|"previousVersionId 0..1"| PreviousObjectVersion
```

逻辑规则：

- `WorldHead` 只有一个有效实例，只保存当前已发布世界版本 ID 和头版本号。
- 年度推演与正史覆盖都先创建完整的新 `WorldRevision`，校验通过后才移动 `currentRevisionId`。
- `WorldRevision` 不复制稳定身份，只保存每个稳定对象在本版本采用哪个对象版本。
- 同一个稳定对象在某一 `WorldRevision` 中最多出现一个有效版本。
- 迁移、改名、受伤、换阵营等连续变化通常保留稳定 ID，只生成新对象版本。
- 分裂、平等合并或没有连续性的重建生成新稳定 ID，并使用前身关系说明来源。

世界对象版本至少覆盖：`Region`、`Connection`、`PopulationLedger`、`Npc`、`Faction`、`WorldRule`、`Lair`、`ResourceLedger`、`KeyItem`、`HistoricalNode`、`HistoricalDependency` 和共享 `StoryThread`。

### 4.2 DM-W2：动态地理、连接、NPC、势力、规则与巢穴

```mermaid
flowchart TB
    RegionVersion["RegionVersion"]
    RegionIdentity["RegionIdentity"]
    ParentRegion["父级 RegionIdentity"]
    OriginRegion["前身 RegionIdentity"]

    ConnectionVersion["ConnectionVersion"]
    ConnectionIdentity["ConnectionIdentity"]

    NpcVersion["NpcVersion"]
    NpcIdentity["NpcIdentity"]
    WorldLocation["WorldLocationRef"]
    FactionVersion["FactionVersion"]
    FactionIdentity["FactionIdentity"]
    OriginFaction["前身 FactionIdentity"]

    RuleVersion["WorldRuleVersion"]
    RuleIdentity["WorldRuleIdentity"]
    ScopeEntity["作用域实体稳定 ID"]
    SourceFact["来源事实或正史记录"]

    LairVersion["LairVersion"]
    LairIdentity["LairIdentity"]
    ParentLair["母巢 LairIdentity"]

    RegionVersion -->|"regionId 1"| RegionIdentity
    RegionVersion -->|"parentRegionId 0..1"| ParentRegion
    RegionVersion -->|"originRegionIds 0..*"| OriginRegion

    ConnectionVersion -->|"connectionId 1"| ConnectionIdentity
    ConnectionVersion -->|"fromRegionId 1"| RegionIdentity
    ConnectionVersion -->|"toRegionId 1"| RegionIdentity
    ConnectionVersion -->|"predecessorConnectionId 0..1"| ConnectionIdentity

    NpcVersion -->|"npcId 1"| NpcIdentity
    NpcVersion -->|"locationRef 1"| WorldLocation
    WorldLocation -->|"regionId 1"| RegionIdentity
    WorldLocation -->|"connectionId 0..1"| ConnectionIdentity
    NpcVersion -->|"factionIds 0..*"| FactionIdentity

    FactionVersion -->|"factionId 1"| FactionIdentity
    FactionVersion -->|"originFactionIds 0..*"| OriginFaction
    FactionVersion -->|"controlledRegionIds 0..*"| RegionIdentity

    RuleVersion -->|"ruleId 1"| RuleIdentity
    RuleVersion -->|"scopeRef 1"| ScopeEntity
    RuleVersion -->|"sourceRef 1"| SourceFact

    LairVersion -->|"lairId 1"| LairIdentity
    LairVersion -->|"locationRef 1"| WorldLocation
    LairVersion -->|"parentLairId 0..1"| ParentLair
```

指针解释：

- 地区迁移和毁灭保留 `regionId`；分裂出来的次要部分创建新 `regionId`，并把来源地区写入 `originRegionIds`。
- 合并产生新身份时，新地区指向全部来源地区；吸收式合并则保留主导地区身份。
- 连接始终指向地区稳定身份；连接是否开放、容量、风险和耗时由当前 `ConnectionVersion` 决定。
- NPC 死亡后 `NpcIdentity` 和全部历史版本保留，位置状态改为死亡地点或归档状态，不把旧指针改接到替代 NPC。
- 历史惯性需要替代者时，创建一条新的角色承担关系，原 NPC 指针仍保留在旧记录中。
- 规则的 `scopeRef` 可以指向实体、地图地点、地区或世界；作用范围和首次生效顺序保存在规则版本中。
- 同一层级规则冲突时读取首次生效序号；局部层级始终高于全局层级。

所有“某地区有哪些 NPC”“某势力控制哪些连接”等反向列表，都由当前世界版本建立可重建索引，不再维护第二套可写关系。

### 4.2.1 DM-W2B：世界行动者知识、策略与行动事实

```mermaid
flowchart TB
    NpcVersion["NpcVersion"]
    NpcIdentity["NpcIdentity"]
    FactionVersion["FactionVersion"]
    FactionIdentity["FactionIdentity"]
    ActorRef["WorldActorRef<br/>NpcIdentity 或 FactionIdentity"]
    ActorVersionRef["NpcVersion 或 FactionVersion"]

    Evidence["WorldActorKnowledgeEvidence"]
    SourceRef["世界事实 / 消息 / 文档 / 推断来源"]
    RootFact["RootSourceFactRef"]
    Channel["传播渠道或路线"]
    InferenceRule["InferenceRuleVersion"]
    Belief["WorldActorBeliefVersion"]
    PreviousBelief["前一 WorldActorBeliefVersion"]

    NpcPolicy["NpcPolicyVersion"]
    PreviousNpcPolicy["前一 NpcPolicyVersion"]
    FactionPolicy["FactionPolicyVersion"]
    PreviousFactionPolicy["前一 FactionPolicyVersion"]
    FactionObservationRule["FactionObservationRuleVersion"]
    ActionTemplate["WorldActionTemplateVersion"]
    ActionRule["工时 / 成本 / 效用 / 结果 / 中断规则版本"]
    PolicyRule["前置 / 禁止 / 目标 / 预算 / 同分等策略规则版本"]
    SeedRef["SeedRef"]

    Intent["WorldActionIntent"]
    DecisionTrigger["WorldActorDecisionTrigger"]
    DecisionReceipt["WorldActorDecisionReceipt"]
    Reservation["WorldActionCostReservation"]
    LockedWorldRefs["时间 / 人员 / 库存 / 货币 / 设施 / 权限 / 路线容量"]
    Resolution["WorldActionResolution"]
    ActionFact["WorldActionFact"]
    PreviousActionFact["前一 WorldActionFact"]
    Commitment["WorldActionCommitment"]
    CommitmentClosure["WorldActionCommitmentClosure"]

    NpcVersion -->|"npcId 1"| NpcIdentity
    NpcVersion -->|"currentBeliefVersionIds 0..*"| Belief
    NpcVersion -->|"policyVersionId 1"| NpcPolicy
    FactionVersion -->|"factionId 1"| FactionIdentity
    FactionVersion -->|"currentBeliefVersionIds 0..*"| Belief
    FactionVersion -->|"policyVersionId 1"| FactionPolicy

    Evidence -->|"ownerActorRef 1"| ActorRef
    Evidence -->|"sourceActorRef 0..1"| ActorRef
    Evidence -->|"sourceRefs 1..*"| SourceRef
    Evidence -->|"rootSourceFactRefs 1..*"| RootFact
    Evidence -->|"channelRef 0..1"| Channel
    Evidence -->|"inferenceRuleVersionId 0..1"| InferenceRule
    Evidence -->|"premiseBeliefVersionRefs 0..*"| Belief
    Belief -->|"ownerActorRef 1"| ActorRef
    Belief -->|"evidenceRefs 1..*"| Evidence
    Belief -->|"previousBeliefVersionId 0..1"| PreviousBelief

    NpcPolicy -->|"npcId 1"| NpcIdentity
    NpcPolicy -->|"previousPolicyVersionId 0..1"| PreviousNpcPolicy
    NpcPolicy -->|"inferenceRuleVersionRefs 0..*"| InferenceRule
    NpcPolicy -->|"decisionTriggerRuleVersionRefs 1..*"| PolicyRule
    NpcPolicy -->|"policyRuleRefs 1..*"| PolicyRule
    NpcPolicy -->|"candidateActionTemplateRefs 1..*"| ActionTemplate
    FactionPolicy -->|"factionId 1"| FactionIdentity
    FactionPolicy -->|"previousPolicyVersionId 0..1"| PreviousFactionPolicy
    FactionPolicy -->|"observationAndIntelligenceRuleVersionId 1"| FactionObservationRule
    FactionPolicy -->|"inferenceRuleVersionRefs 0..*"| InferenceRule
    FactionPolicy -->|"decisionTriggerRuleVersionRefs 1..*"| PolicyRule
    FactionPolicy -->|"policyRuleRefs 1..*"| PolicyRule
    FactionPolicy -->|"candidateActionTemplateRefs 1..*"| ActionTemplate
    ActionTemplate -->|"ruleVersionRefs 1..*"| ActionRule
    ActionTemplate -->|"completionActionTemplateId 0..1"| ActionTemplate

    Intent -->|"actorRef 1"| ActorRef
    Intent -->|"actorVersionRef 1"| ActorVersionRef
    Intent -->|"policyVersionRef 1"| NpcPolicy
    Intent -.->|"policyVersionRef 1，二选一"| FactionPolicy
    Intent -->|"actionTemplateId 1"| ActionTemplate
    Intent -->|"requiredBeliefVersionRefs 0..*"| Belief
    Intent -->|"reservationId 1"| Reservation
    Intent -->|"seedRef 1"| SeedRef
    DecisionTrigger -->|"actorRef 1"| ActorRef
    DecisionTrigger -->|"sourceRefs 1..*"| SourceRef
    DecisionTrigger -->|"createdByRuleVersionId 1"| PolicyRule
    DecisionReceipt -->|"decisionTriggerId 1"| DecisionTrigger
    DecisionReceipt -->|"selectedIntentId 0..1"| Intent
    Reservation -->|"lockedWorldRefs 1..*"| LockedWorldRefs
    Resolution -->|"intentId 1"| Intent
    ActionFact -->|"resolutionId 1"| Resolution
    ActionFact -->|"previousFactId 0..1"| PreviousActionFact
    Commitment -->|"startIntentId 1"| Intent
    Commitment -->|"startResolutionId 1"| Resolution
    Commitment -->|"actorRef 1"| ActorRef
    Commitment -->|"reservationId 1"| Reservation
    Commitment -->|"completionActionTemplateId 1"| ActionTemplate
    Commitment -->|"sourcePolicyVersionId 1"| NpcPolicy
    Commitment -.->|"sourcePolicyVersionId 1，二选一"| FactionPolicy
    Commitment -->|"sourceSeedRef 1"| SeedRef
    CommitmentClosure -->|"commitmentId 1"| Commitment
    CommitmentClosure -->|"completionIntentId 1"| Intent
```

世界行动者模型规则：

- `WorldActorRef` 是类型化联合引用，只允许 `NpcIdentity` 或 `FactionIdentity`。每条证据和信念只能有一个拥有者。
- `WorldActorKnowledgeEvidence` 永不修改。直接观察必须指向可观察世界事实；转述必须另有发送者、渠道、发送和到达时刻；推断必须指向规则版本和全部前提信念。旧推断证据只供审计；每次决策都要从直接/转述根证据重新推导，只有本次按当前前提重新成立的推断才能进入当前信念。
- `rootSourceFactRefs` 用于合并同一根事实的重复转述。它不替代 `sourceRefs`；前者防止循环增信，后者保留完整传播路径。
- `WorldActorBeliefVersion` 是可重建的当前投影版本，保存支持、反对和可用可信度。反证生成新版本，不回写旧证据或旧信念。
- `NpcPolicyVersion` 必须保存候选行动模板、硬前置、禁止条件、目标权重、义务与关系规则、风险偏好、`500/300` 可信度门槛、紧急风险加值、行动预算和同分规则。
- `FactionPolicyVersion` 必须保存治理程序、法定人数、授权和预算硬门槛、观察与情报规则、战略目标、候选行动模板、`500/300` 可信度门槛、紧急风险加值和同分规则。
- `WorldActionIntent.policyVersionRef` 必须在 NPC 策略与势力策略中恰好选择一个，并与 `actorRef` 类型一致。图中的两条策略边不是同时存在。
- `WorldActorDecisionTrigger` 不是免费周期 tick；它必须由真实来源和策略触发规则生成，并由唯一回执证明选中了哪个意图或为什么没有行动。
- `WorldActionCommitment.sourcePolicyVersionId` 同样只在 NPC 策略与势力策略中恰好选择一个，且必须与开始意图使用同一策略版本。
- 选中行动先拥有一个完整成本预留，再生成裁决和有序事实。验证失败没有预留与事实；合法失败保留已经形成的成本事实。
- `WorldActionFact` 属于年度世界草稿事实，不是 `MatchFact`。只有完整年度草稿发布后，它才随新 `WorldRevision` 成为当前世界事实。
- 有持续时间的行动先写开始裁决并创建一个不可变 `WorldActionCommitment`；其最终结果只能由唯一 `WorldActionCommitmentClosure` 在真实到期或中断时刻关闭。未到期承诺可跨月、跨年随世界版本延续。

### 4.3 DM-W3：历史节点、正史覆盖、历史惯性与封存

```mermaid
flowchart TB
    NodeIdentity["HistoricalNodeIdentity"]
    NodeVersion["HistoricalNodeVersion<br/>nodeTier / impact / impactTier<br/>frozenTaskOpportunityPoolSize"]
    NodeSeries["HistoricalNodeSeries"]
    TimeAnchor["SharedWorldTimeAnchor"]
    NodeLocation["WorldLocationRef"]
    DefaultHistory["DefaultHistory"]
    CurrentCanon["CanonRecord"]
    PreviousCanon["较早 CanonRecord"]
    Candidate["CandidateHistory<br/>对局拥有"]
    CanonDecision["CanonDecision"]
    WorldRevision["WorldRevision"]
    InertiaPlan["HistoricalInertiaPlan"]
    Dependency["HistoricalDependency"]
    DownstreamNode["后续 HistoricalNodeIdentity"]
    ReplacementRole["替代承担者或路径引用"]
    SealedEntitlement["SealedEntitlement<br/>firstEligibleCutoffRealDate"]
    RewardTemplate["ARepeatableRewardTemplate"]
    Beneficiary["LifeIdentity 稳定 ID<br/>角色拥有"]
    StoryThread["SharedStoryThread"]
    PreviousThread["前身 SharedStoryThread"]
    StorySubject["NPC / Faction / Region / Rule / Item StableRef"]
    StoryEvidence["WorldFact / CanonRecord / Document SourceRef"]
    StoryNode["可介入 HistoricalNodeIdentity"]

    NodeVersion -->|"nodeId 1"| NodeIdentity
    NodeVersion -->|"seriesId 1"| NodeSeries
    NodeVersion -->|"timeAnchorId 1"| TimeAnchor
    NodeVersion -->|"locationRef 1"| NodeLocation
    NodeVersion -->|"defaultHistoryId 1"| DefaultHistory
    NodeVersion -->|"currentCanonId 1"| CurrentCanon

    CurrentCanon -->|"nodeId 1"| NodeIdentity
    CurrentCanon -->|"sourceCandidateId 0..1"| Candidate
    CurrentCanon -->|"defaultHistoryId 0..1"| DefaultHistory
    CurrentCanon -->|"replacesCanonId 0..1"| PreviousCanon
    CurrentCanon -->|"publishedWorldRevisionId 1"| WorldRevision

    CanonDecision -->|"candidateId 1"| Candidate
    CanonDecision -->|"comparedCanonId 1"| PreviousCanon
    CanonDecision -->|"resultCanonId 0..1"| CurrentCanon
    CanonDecision -->|"inertiaPlanId 0..1"| InertiaPlan

    InertiaPlan -->|"oldCanonId 1"| PreviousCanon
    InertiaPlan -->|"newCanonId 1"| CurrentCanon
    InertiaPlan -->|"dependencyIds 0..*"| Dependency
    Dependency -->|"downstreamNodeId 1"| DownstreamNode
    Dependency -->|"replacementRefs 0..*"| ReplacementRole

    SealedEntitlement -->|"nodeId 1"| NodeIdentity
    SealedEntitlement -->|"sealedCanonId 1"| CurrentCanon
    SealedEntitlement -->|"templateVersionId 1"| RewardTemplate
    SealedEntitlement -.->|"beneficiaryIdentityId + lifeVersion 1"| Beneficiary
    NodeVersion -->|"aRepeatableRewardTemplateId 1"| RewardTemplate

    StoryThread -->|"sourceCanonId 1"| CurrentCanon
    StoryThread -->|"predecessorThreadId 0..1"| PreviousThread
    StoryThread -->|"subjectRefs 1..*"| StorySubject
    StoryThread -->|"evidenceRefs 1..*"| StoryEvidence
    StoryThread -->|"candidateNodeRefs 0..*"| StoryNode
```

正史指针规则：

1. `CandidateHistory` 永远属于对局模块；世界接受后创建自己的 `CanonRecord`，不把候选记录改成世界对象。
2. 当前正史指针保存在最新 `HistoricalNodeVersion` 中。覆盖会生成新节点版本和新世界版本，不修改旧节点版本。
3. `CanonRecord.replacesCanonId` 只指向被替代正史；旧正史记录不删除，也不再是当前正史。
4. 默认历史也通过世界拥有的 `CanonRecord` 包装为初始当前正史。每条 `CanonRecord` 必须在 `sourceCandidateId` 与 `defaultHistoryId` 中恰好选择一个来源。
5. 同档或更低评价只生成拒绝的 `CanonDecision`，不创建新 `CanonRecord`。
6. S 级成为当前正史时创建唯一 `SealedEntitlement`；受益身份死亡后只改变收益资格状态，不改换受益人。
7. 历史惯性替代 NPC、组织、路线或原因时，保存新的替代关系；不把旧记录中的目标 ID 原地换掉。
8. 故事线转化生成新 `threadId` 并指向前身；完成或失效的旧故事线保留。
9. 四季攻城、清剿和地区专有事件用 `seriesId` 连接同一覆盖序列；共享时间锚点一致，具体地区状态和位置版本可以不同。
10. 共享故事线必须同时拥有来源、关联主体和未决问题条件；`candidateNodeRefs` 只表示真实介入入口，不能直接创造任务或指定结局。
11. `HistoricalNodeVersion` 冻结三个不同量纲：`nodeTier` 为 `1..10`，`impact` 为 `0..1000`，`impactTier=clamp(CEIL_DIV(impact,200),1,5)`。它还冻结 `frozenTaskOpportunityPoolSize` 与恰好同数目的任务机会定义；对局侧只读，不得按地图或角色重新计算池大小。
12. `SealedEntitlement.firstEligibleCutoffRealDate` 是资格创建时刻之后第一个严格更晚的东八区 `04:00`。`03:55` 创建可进入五分钟后的截止；正好 `04:00:00` 或之后创建只能进入次日截止。

### 4.4 DM-W4：世界资源、外部流入与关键物品

```mermaid
flowchart TB
    Deposit["ResourceDepositVersion"]
    DepositIdentity["ResourceDepositIdentity"]
    Region["RegionIdentity"]
    StockBatch["StockBatch"]
    ItemDefinition["ItemDefinition"]
    OwnerRef["OwnerRef"]
    LocationRef["LocationRef"]
    Reservation["Reservation"]
    Transaction["ResourceTransaction"]
    Operation["operationId"]
    ExternalInflowRecord["ExternalInflowRecord"]
    GrantSource["PersonalSettlement 或 EntitlementDecision"]
    EconomicEntry["EconomicSupplyEntry<br/>只登记外部增量"]

    KeyItemIdentity["KeyItemIdentity"]
    KeyItemVersion["KeyItemVersion"]
    CustodianRef["CustodianRef<br/>NpcIdentity / FactionIdentity / RegionIdentity / WorldLocationRef"]
    KeyItemSourceRef["WorldFact 或 CanonRecord"]
    SnapshotRef["MatchSnapshotRef"]

    Deposit -->|"depositId 1"| DepositIdentity
    Deposit -->|"regionId 1"| Region
    StockBatch -->|"definitionId 1"| ItemDefinition
    StockBatch -->|"ownerRef 1"| OwnerRef
    StockBatch -->|"locationRef 1"| LocationRef
    StockBatch -->|"sourceTransactionId 1"| Transaction

    Reservation -->|"stockBatchIds 0..*"| StockBatch
    Reservation -->|"operationId 1"| Operation
    Transaction -->|"reservationId 0..1"| Reservation
    Transaction -->|"sourceDepositId 0..1，仅 extraction"| DepositIdentity
    Transaction -->|"inputBatchIds 0..*"| StockBatch
    Transaction -->|"outputBatchIds 0..*"| StockBatch

    ExternalInflowRecord -->|"sourceGrantRef 1"| GrantSource
    ExternalInflowRecord -->|"economicEntryIds 1..*"| EconomicEntry

    KeyItemVersion -->|"keyItemId 1"| KeyItemIdentity
    KeyItemVersion -->|"custodianRef 0..1"| CustodianRef
    KeyItemVersion -->|"provenanceRef 1"| KeyItemSourceRef
    SnapshotRef -.->|"keyItemVersionRefs 0..*"| KeyItemVersion
```

资源与关键物品规则：

- `StockBatch` 只表示 NPC、势力、设施、路线和市场等共享世界库存，不表示角色背包中的同一件资产。
- 每个世界库存批次必须先指向生成它的 `ResourceTransaction`。开采交易再通过 `sourceDepositId` 指向资源点；制造批次通过输入批次继续追溯；转移只改变所有者或位置，不改变总量。
- `StockBatch` 不直接重复保存 `depositId`。只有 `type=extraction` 的交易允许设置 `sourceDepositId`，其他交易必须通过输入批次或明确外部来源追溯，避免制造品被错误归到单一矿脉。
- 历史节点携出与封存奖励通过 `ExternalInflowRecord` 登记世界经济外部增量，不回指当前矿脉扣库存，也不取得角色奖励资产的所有权。
- 角色模块根据同一结算条目创建自己的货币或资产记录；世界的 `EconomicSupplyEntry` 与角色资产都指回同一来源，但两者不是两个可交易实例。
- `Reservation` 只锁定库存或服务容量，不等于已经发生所有权转移。
- 关键物品使用单独模型，不进入普通 `StockBatch`、角色永久背包或重复奖励池。
- `CustodianRef` 只允许指向 `NpcIdentity`、`FactionIdentity`、`RegionIdentity` 或 `WorldLocationRef`；禁止指向 `Account`、`CharacterLine`、`LifeIdentity`、角色背包和局内镜像。
- 一个 `keyItemId` 在任一当前世界版本中最多对应一个有效 `KeyItemVersion`。
- 活动对局只保存关键物品版本的快照引用；非正史对局不能移动当前世界关键物品指针。

## 5. 游戏角色数据模型

### 5.1 DM-C1：账号、轮回线、当世身份与知识

```mermaid
flowchart TB
    Account["Account"]
    AccountNodeMark["AccountNodeMark"]
    ChronicleAward["ChronicleMarkAward"]
    PreviousAward["较早 ChronicleMarkAward"]
    ChronicleSpend["ChronicleMarkSpend"]
    LineCreation["CharacterLineCreationRecord"]
    PersonalResultRef["MatchResult / PersonalSettlement SourceRef"]
    HistoricalNodeRef["HistoricalNode stable ref"]
    CharacterLine["CharacterLine"]
    CurrentIdentity["当前 LifeIdentity"]
    ArchivedIdentity["已归档 LifeIdentity"]
    NextIdentity["下一世 LifeIdentity"]
    Succession["LifeSuccessionLink"]
    KnowledgeRecord["KnowledgeRecord"]
    SkillKnowledge["LineSkillKnowledge"]
    SkillDefinition["SkillDefinition"]
    PersonalThread["PersonalStoryThread"]
    PreviousThread["前身 PersonalStoryThread"]
    ThreadIdentity["LifeIdentity owner"]
    ThreadSubject["Person / Region / Faction / Item / Rule StableRef"]
    ThreadSource["Fact / Knowledge / WorldVersion SourceRef"]
    SourceIdentity["取得知识时的 LifeIdentity"]
    SourceRef["Fact / Match / WorldVersion / Document SourceRef"]
    Genesis["IdentityGenesisRecord"]
    GenesisWorld["WorldRevision + Population/Family/Region SourceRef"]
    Termination["LifeTerminationRecord"]
    DeathTransactionRef["DeathTransaction<br/>唯一死亡原因权威"]
    EstateOperation["DeathEstateOperationRef"]

    AccountNodeMark -->|"accountId 1"| Account
    AccountNodeMark -.->|"nodeId 1"| HistoricalNodeRef
    AccountNodeMark -->|"currentBestAwardId 0..1"| ChronicleAward
    ChronicleAward -->|"accountId 1"| Account
    ChronicleAward -.->|"nodeId 1"| HistoricalNodeRef
    ChronicleAward -->|"previousAwardId 0..1"| PreviousAward
    ChronicleAward -.->|"sourceResultRef 1"| PersonalResultRef
    ChronicleSpend -->|"accountId 1"| Account
    LineCreation -->|"accountId 1"| Account
    LineCreation -->|"spendEntryId 1"| ChronicleSpend
    LineCreation -->|"createdLineId 1"| CharacterLine
    LineCreation -->|"firstIdentityId 1"| CurrentIdentity
    CharacterLine -->|"accountId 1"| Account
    CharacterLine -->|"currentIdentityId 0..1"| CurrentIdentity
    CurrentIdentity -->|"characterLineId 1"| CharacterLine
    ArchivedIdentity -->|"characterLineId 1"| CharacterLine
    ArchivedIdentity -.->|"按 generationIndex 派生有序历史"| CharacterLine
    CurrentIdentity -->|"genesisRecordId 1"| Genesis
    ArchivedIdentity -->|"genesisRecordId 1"| Genesis
    Genesis -.->|"sourceWorldRefs 1..*"| GenesisWorld
    Termination -->|"terminatedIdentityId 1"| ArchivedIdentity
    Termination -->|"deathTransactionId 1"| DeathTransactionRef
    Termination -->|"estateOperationRef 1"| EstateOperation
    Succession -->|"terminationRecordId 1"| Termination
    Succession -->|"previousIdentityId 1"| ArchivedIdentity
    Succession -->|"nextIdentityId 1"| NextIdentity

    KnowledgeRecord -->|"characterLineId 1"| CharacterLine
    KnowledgeRecord -->|"originIdentityId 1"| SourceIdentity
    KnowledgeRecord -->|"sourceRefs 1..*"| SourceRef

    SkillKnowledge -->|"characterLineId 1"| CharacterLine
    SkillKnowledge -->|"skillDefinitionId 1"| SkillDefinition
    SkillKnowledge -->|"originIdentityId 1"| SourceIdentity
    SkillKnowledge -->|"sourceRefs 1..*"| SourceRef

    PersonalThread -->|"characterLineId 0..1"| CharacterLine
    PersonalThread -->|"lifeIdentityId 0..1"| ThreadIdentity
    PersonalThread -->|"predecessorThreadId 0..1"| PreviousThread
    PersonalThread -->|"subjectRefs 1..*"| ThreadSubject
    PersonalThread -->|"sourceRefs 1..*"| ThreadSource
```

轮回指针规则：

- `CharacterLine.accountId` 是轮回线归属的规范指针；账号下的轮回线列表可以作为同事务索引或读取投影，不作为第二套独立真相。
- `AccountNodeMark` 以“账号 + 历史节点”唯一，只移动 `currentBestAwardId`；每次严格升档都追加不可变 `ChronicleMarkAward`，同档重复对局不产生第二份凭证。
- 新增轮回线必须保存独立的 `ChronicleMarkSpend` 和 `CharacterLineCreationRecord`；消费、轮回线、第一世身份及其生成来源必须由同一操作串联，失败重试不能重复扣除或重抽身份。
- `currentIdentityId` 是角色模块中唯一会跨世移动的当前身份指针，死亡结算期间允许暂时为空。
- 每个 `LifeIdentity` 永久指回同一 `CharacterLine`，并保存不可重复的 `generationIndex`。
- 已结束人生通过身份状态和 `generationIndex` 排序得到；即使保存 `archivedIdentityIds` 索引，也必须能从身份记录重建。
- 知识直接属于 `CharacterLine`，同时保存取得它的当世身份和来源历史版本；死亡时不再复制一份相同知识。
- 每一世都拥有独立 `IdentityGenesisRecord`，固定其来源世界版本、人口或家庭来源、出生地和宿慧觉醒前事实。
- `LifeTerminationRecord` 固定终止身份、唯一 `deathTransactionId` 和遗产操作，创建后永不修改。
- 下一世可以因当前世界没有合法人口或身体来源而延迟生成。真正生成后追加唯一 `LifeSuccessionLink`，分别指向终局记录、上一世和下一世；该链接只说明人生先后顺序，不代表复活、继承或社会身份连续。
- 人生终局原因只从 `DeathTransaction.lifeTerminalDecisionIds` 合并的已接受来源解析；可选的 `lifeChangeReceiptId` 与 `matchDeathFactRef` 必须已经被其中一条决定验证。`LifeTerminationRecord` 不保存 `causeRef`，界面展示的死亡或不可逆身份结束分类只能读取死亡事务的 `terminalKind`。
- 跨世技能知识保存稳定技能定义、取得身份、来源事实和已证实熟练成长，不保存上一世的已解锁状态。
- `PersonalStoryThread` 必须在 `characterLineId` 与 `lifeIdentityId` 中恰好选择一个拥有范围；跨世未决线属于轮回线，只限当世的生活线属于身份。
- 个人故事线必须指向真实来源与关联主体；非正史亲历可以推进个人追踪状态，但不能借该指针修改共享故事线。
- `CharacterLine` 不能被世界 NPC 看见，也不能拥有货币、装备、房屋、关系、职位、传说或封存收益权。

### 5.2 DM-C2：一段人生的成长、资产与社会状态

```mermaid
flowchart TB
    Life["LifeIdentity"]
    AttributeState["AttributeState"]
    ExperienceState["LevelAndXpState"]
    ExperienceEntry["ExperienceLedgerEntry<br/>APPLIED_TO_ACTIVE_IDENTITY 或 ARCHIVED_HISTORY_ONLY"]
    PreviousExperienceEntry["较早 ExperienceLedgerEntry"]
    ExperienceSource["Settlement / Entitlement / Task / Penalty SourceRef"]
    CoinExtraction["IdentityNodeCoinExtractionRecord"]
    HistoricalNodeRef["HistoricalNode stable ref"]
    SettlementReceipt["PersonalSettlementReceipt"]
    SkillState["LifeSkillState"]
    PowerState["PowerSystemState"]
    Inventory["Inventory"]
    Asset["CharacterAssetInstance 或 CharacterItemStack"]
    AssetLocation["Inventory / PendingClaimWarehouse / Escrow Ref"]
    AssetSource["SettlementEntry / WorldServiceDecision / ManufactureFact SourceRef"]
    Equipment["EquipmentInstance"]
    EquipmentSource["Craft / Loot / Settlement / Reforge SourceRef"]
    Wallet["CurrencyAccount"]
    CurrencyEntry["CurrencyLedgerEntry"]
    PreviousCurrencyEntry["较早 CurrencyLedgerEntry"]
    CurrencySource["SettlementEntry / Trade / Service / Penalty SourceRef"]
    Relation["RelationEdge"]
    RelationEvent["RelationEvent"]
    RelationProjection["RelationStateProjection"]
    LegendDeed["LegendDeed"]
    OfficeLicense["OfficeOrLicense"]
    Property["PropertyClaim"]
    WorldTarget["NPC / Region / Faction / WorldAsset StableRef"]
    CanonSource["CanonRecord 或 CanonDecision"]
    FactSource["MatchFact 或 WorldFact"]
    WorldSource["WorldFact 或 CanonSourceRef"]
    ActiveMatch["MatchAggregate 稳定 ID"]

    AttributeState -->|"identityId 1"| Life
    ExperienceState -->|"identityId 1"| Life
    ExperienceState -.->|"lastAppliedExperienceEntryId 0..1"| ExperienceEntry
    ExperienceEntry -->|"identityId + lifeVersion 1"| Life
    ExperienceEntry -->|"previousIdentityEntryId 0..1"| PreviousExperienceEntry
    ExperienceEntry -.->|"sourceRef 1"| ExperienceSource
    CoinExtraction -->|"identityId + lifeVersion 1"| Life
    CoinExtraction -.->|"nodeId 1"| HistoricalNodeRef
    CoinExtraction -.->|"settlementReceiptId 1"| SettlementReceipt
    SkillState -->|"identityId 1"| Life
    PowerState -->|"identityId 1"| Life
    Inventory -->|"ownerIdentityId 1"| Life
    Inventory -.->|"derivedItemRefs 0..*"| Asset
    Asset -->|"ownerIdentityId 1"| Life
    Asset -->|"locationRef 1"| AssetLocation
    Asset -.->|"sourceRef 1"| AssetSource
    Equipment -->|"ownerIdentityId 1"| Life
    Equipment -->|"locationRef 1"| AssetLocation
    Equipment -.->|"sourceRef 1"| EquipmentSource
    Wallet -->|"ownerIdentityId 1"| Life
    CurrencyEntry -->|"currencyAccountId 1"| Wallet
    CurrencyEntry -->|"previousEntryId 0..1"| PreviousCurrencyEntry
    CurrencyEntry -.->|"sourceRef 1"| CurrencySource

    Relation -->|"sourceIdentityId 1"| Life
    Relation -.->|"targetRef 1"| WorldTarget
    RelationEvent -->|"relationId 1"| Relation
    RelationEvent -.->|"canonSourceId 0..1"| CanonSource
    RelationEvent -.->|"sourceRefs 1..*"| WorldSource
    RelationProjection -.->|"derivedFromRelationId 1"| Relation

    LegendDeed -->|"identityId 1"| Life
    LegendDeed -.->|"actionFactRef 1"| FactSource
    LegendDeed -.->|"canonSourceId 1"| CanonSource

    OfficeLicense -->|"identityId 1"| Life
    OfficeLicense -.->|"issuerRef 1"| WorldTarget
    OfficeLicense -.->|"sourceRef 1"| WorldSource

    Property -->|"claimantIdentityId 1"| Life
    Property -.->|"worldAssetRef 1"| WorldTarget
    Property -.->|"sourceFactRef 1"| FactSource

    Life -.->|"activeMatchId 0..1，仅作互斥锁"| ActiveMatch
```

一生数据规则：

- 等级、当前区间经验、属性、技能解锁、七体系状态、背包、装备和社会状态都绑定具体 `LifeIdentity`。
- 当前经验只保存 `0 <= xpRemainder < XPNext(level)`，不另建可跨世转移的累计经验资产。
- 每次经验取得、技能支付、升级消耗或死亡后迟到奖励都追加不可变 `ExperienceLedgerEntry`。`APPLIED_TO_ACTIVE_IDENTITY` 条目才能推进当前等级与余值；`ARCHIVED_HISTORY_ONLY` 只证明旧身份曾取得该经验，不升级旧身份、不支付技能，也不转给下一世。系统不存在另一套可消费的历史经验余额。
- 重复携币计数不保存为身份上的可改总数。只有个人结算真正带出正数货币时，才为“`identityId + lifeVersion + nodeId + settlementReceiptId`”追加一条 `IdentityNodeCoinExtractionRecord`；入场计数由该身份版本与节点下已提交记录数量重建。新人生和覆盖序列中的新节点身份自然重新计数。
- 普通资产、装备和货币流水都必须指向个人结算条目、制造、交易、服务或其他真实来源；`Inventory.itemRefs` 只能是可重建索引，资产自己的唯一所有者与位置指针才是权威。
- 角色可堆叠物正式命名为 `CharacterItemStack`，世界库存批次正式命名为 `StockBatch`；两者禁止共用表、类型或 ID 空间。
- 角色资产与世界 `StockBatch` 不是同一个可写对象；跨核心购买、出售、携出和封存奖励通过不可变决定及双方回执衔接。
- 关系的稳定边只保存双方身份；每次变化写成独立 `RelationEvent`。关系汇总、职位、许可和传说都必须保存来源，来源正史被覆盖时，只失效对应来源记录，再从剩余有效记录重算。
- 传说总值是当前有效 `LegendDeed` 的投影，不允许只保存一个无法追溯的总分。
- `PropertyClaim` 只表示当前身份能够主张或控制的权利；对应物理资产、位置和世界法律仍由世界对象引用说明。
- 身份死亡后上述记录归档或进入遗产处理，不改挂到下一世。
- `activeMatchId` 只用于阻止同一身份进入第二场对局；对局内容必须通过对局接口读取，不能从该指针跨模块修改。

### 5.3 DM-C3：装备、核心、词条与重铸前身链

```mermaid
flowchart TB
    Equipment["EquipmentInstance"]
    EquipmentDefinition["EquipmentDefinition"]
    Owner["LifeIdentity"]
    EquipmentSource["Craft / Loot / Settlement / Reforge SourceRef"]
    Core["EquipmentCoreInstance"]
    CoreDefinition["CoreDefinition"]
    Affix["EquipmentAffixInstance"]
    AffixDefinition["AffixDefinition"]
    AffixValueRule["AffixValueBudgetRuleVersion<br/>效果预算、数值范围与方向"]

    Reforge["ReforgeOperation"]
    OldEquipment["旧 EquipmentInstance<br/>destroyed"]
    NewEquipment["新 EquipmentInstance"]
    InputItem["投入材料或新核心"]
    ReforgeWorld["冻结 WorldRevision 与局部规则"]
    ServiceDecision["WorldServiceDecision"]
    SeedRef["seedRef"]
    ReplacementPlan["CoreReplacementPlan"]
    ReplacementLine["CoreReplacementLine"]
    TargetCoreSlot["受损旧核心位或合法扩展位"]
    OldAffix["被抽中的旧词条"]
    NewAffix["重新计算数值的新词条"]
    OldCore["受损旧核心"]
    NewCore["降阶保留或新投入核心"]
    Retirement["EquipmentRetirementRecord<br/>retire 或 dismantle"]
    RecoveredAsset["允许回收的非核心材料或完好核心"]

    Equipment -->|"definitionId 1"| EquipmentDefinition
    Equipment -->|"ownerIdentityId 1"| Owner
    Equipment -.->|"sourceRef 1"| EquipmentSource
    Core -->|"equipmentId 1"| Equipment
    Core -->|"definitionId 1"| CoreDefinition
    Affix -->|"equipmentId 1"| Equipment
    Affix -->|"definitionId 1"| AffixDefinition
    AffixDefinition -->|"valueRuleVersionId 1"| AffixValueRule

    Reforge -->|"baseEquipmentId 1"| OldEquipment
    Reforge -->|"inputItemIds 0..*"| InputItem
    Reforge -.->|"worldRevisionId 1"| ReforgeWorld
    Reforge -.->|"serviceDecisionId 1"| ServiceDecision
    Reforge -->|"seedRef 1"| SeedRef
    Reforge -->|"coreReplacementPlanId 1"| ReplacementPlan
    Reforge -->|"resultEquipmentId 0..1"| NewEquipment
    ReplacementPlan -->|"lineIds 0..*"| ReplacementLine
    ReplacementLine -.->|"inputNewCoreId 1"| InputItem
    ReplacementLine -->|"targetSlotRef 1"| TargetCoreSlot
    ReplacementLine -.->|"replacedOldCoreId 0..1"| OldCore

    NewEquipment -->|"predecessorEquipmentId 1"| OldEquipment
    NewAffix -->|"equipmentId 1"| NewEquipment
    NewAffix -->|"inheritedFromAffixId 0..1"| OldAffix
    NewCore -->|"equipmentId 1"| NewEquipment
    NewCore -->|"predecessorCoreId 0..1"| OldCore
    Retirement -->|"retiredEquipmentId 1"| Equipment
    Retirement -.->|"serviceDecisionId 0..1"| ServiceDecision
    Retirement -->|"recoveredAssetIds 0..*"| RecoveredAsset
```

重铸指针规则：

- 重铸接受后，`ReforgeOperation` 固定旧装备、全部投入物、工艺方案、世界版本、局部规则、服务决定、`plannedQualityAttemptCount`、核心替换计划和随机种子。
- 正常完成时旧装备状态变为 `destroyed`，但记录永久保留；新装备生成新 ID，并通过 `predecessorEquipmentId` 指回旧装备。
- 主动取消时 `resultEquipmentId` 为空，旧装备和材料仍按已确认规则消耗；技术故障重试使用原操作与原种子。
- 继承词条只继承类型，`inheritedFromAffixId` 用于追溯来源，新数值不读取旧数值。
- 旧核心降阶保留时，新核心实例指回旧核心；报废核心保留归档状态但不生成可交易残片。
- 每个核心通过 `equipmentId` 只属于一件装备。核心上限按结构类型分别为小型 `3/6`、标准 `4/8`、大型主结构 `5/10`；“极致条件”只指大型主结构达到十核所需的十阶、极致材料、极致工艺、唯一图纸、最高设施和十份真实兼容核心。词条数量不足时仍按已定规则补保底词条。
- 旧词条价值档与保底词条都执行 [核心系统设定 §7.1.6](game-core-system-setting.md#716-继承词条候选词条与保底词条) 的唯一规则。`AffixValueBudgetRuleVersion` 必须给出每个效果组件的 `effectBudgetScore`、正负方向，以及可变数值的最小值、最大值和好坏方向；系统由净效果预算与当前数值按 `7000/3000` 权重计算 `AffixValueScore 0..1000`，再按每 `200` 分一档得到一至五档。缺字段时内容包不得发布。保底池按装备类型至少提供八种互不重复的价值一档功能词条，并执行同一新数值重算公式；普通池和保底池都不足时同样拒绝内容包。
- `CoreReplacementPlan` 在提交时冻结。每份新核心只能指向一个受损旧核心位或合法扩展位；基础位报废必须一对一补齐，扩展位可以补齐或放弃，完好核心位不得被替换。蓝图允许时零核装备可以零核重铸；蓝图要求核心却无法补齐时必须在消耗前拒绝。
- `EquipmentRetirementRecord` 是待重铸装备的不可逆终局，不是修复。`retire` 不产出回收物；`dismantle` 必须引用真实服务决定，只能产出配方声明的非核心材料和可完整拆出的完好核心。受损或报废核心不得生成残片，旧装备不得恢复。
- 装备前身链只允许向过去指向，禁止形成环。

## 6. 游戏对局数据模型

### 6.1 DM-M1：任务报价、冻结快照与活动状态

```mermaid
flowchart TB
    OfferSet["MatchOfferSet"]
    TaskOffer["TaskOffer<br/>固定恰好 3 条"]
    Node["HistoricalNode stable ref"]
    NodeVersion["HistoricalNodeVersion ref"]
    CurrentCanon["CanonRecord ref"]
    Identity["LifeIdentity stable ref"]
    EntryContext["HistoricalNodeEntryContextSnapshot"]
    TaskProfile["CharacterTaskProfileSnapshot"]

    Match["MatchAggregate"]
    Snapshot["MatchSnapshot"]
    WorldSlice["WorldMatchSlice"]
    CharacterSlice["CharacterMatchSlice"]
    MapSnapshot["MatchMapSnapshot"]
    Ruleset["RulesetVersion"]
    SeedBundle["SeedBundle"]
    WorldRevision["来源 WorldRevision"]
    Runtime["MatchRuntime"]
    FactLedger["FactLedger"]

    OfferSet -.->|"nodeId 1"| Node
    OfferSet -.->|"identityId 1"| Identity
    OfferSet -->|"entryContextSnapshotId 1"| EntryContext
    OfferSet -->|"taskProfileSnapshotId 1"| TaskProfile
    OfferSet -->|"taskOfferIds 3"| TaskOffer
    EntryContext -.->|"nodeVersionRef 1"| NodeVersion
    EntryContext -.->|"currentCanonRef 1"| CurrentCanon
    EntryContext -.->|"taskSourceWorldRevisionId 1"| WorldRevision
    TaskProfile -.->|"profileIdentityId + profileLifeVersion 1"| Identity

    Match -->|"offerSetId 1"| OfferSet
    Match -->|"selectedTaskId 1，必须属于 offerSet"| TaskOffer
    Match -->|"snapshotId 1"| Snapshot
    Match -->|"runtimeId 1"| Runtime
    Match -->|"factLedgerId 1"| FactLedger

    Snapshot -->|"worldSliceId 1"| WorldSlice
    Snapshot -->|"characterSliceId 1"| CharacterSlice
    Snapshot -->|"mapSnapshotId 1"| MapSnapshot
    Snapshot -->|"selectedTaskId 1"| TaskOffer
    Snapshot -->|"rulesetVersionId 1"| Ruleset
    Snapshot -->|"seedBundleId 1"| SeedBundle
    WorldSlice -.->|"sourceWorldRevisionId 1"| WorldRevision
    CharacterSlice -.->|"sourceLifeIdentityId + sourceLifeVersion 1"| Identity
    Runtime -->|"snapshotId 1"| Snapshot
    FactLedger -->|"matchId 1"| Match
```

快照规则：

- `MatchOfferSet` 在 `matchId` 产生前建立并持久化；刷新只返回原三条任务。
- 架构与 DFD 中接口输出名 `HistoricalNodeEntryContext`、`CharacterTaskProfile`，在对局模块持久化后分别成为本图的 `HistoricalNodeEntryContextSnapshot`、`CharacterTaskProfileSnapshot`。前者是签名传输对象，后者是其不可变存储记录，字段和哈希一一对应；这不是两套可并存的数据合同，也不能在持久化时重新计算。
- `HistoricalNodeEntryContextSnapshot` 用 `taskSourceWorldRevisionId` 固定任务报价来源；`CharacterTaskProfileSnapshot` 用 `profileIdentityId + profileLifeVersion` 固定任务画像来源。它们属于报价阶段，不是入场切片的权威来源字段。
- `HistoricalNodeEntryContextSnapshot` 复制节点版本冻结的 `nodeTier`、`impact`、`impactTier`、`frozenTaskOpportunityPoolSize` 和恰好同数目的任务机会；这些值只用于报价校验与过滤，对局不得重算。
- `TaskProfileSnapshot` 不含角色属性、装备和战斗力，任务不会因换装重抽。
- `WorldMatchSlice` 保存世界事实副本和 `sourceWorldRevisionId`；`CharacterMatchSlice` 保存角色状态副本、`sourceLifeIdentityId + sourceLifeVersion`、装备锁和携币次数。
- 两个切片建立后都属于对局模块。活动对局不得根据来源指针重新读取最新世界或角色状态。
- `MatchSnapshot` 永不修改；`MatchRuntime` 通过事件版本推进。
- `MissionReadiness` 是从 `MissionContract` 与当前 `FactLedger` 派生的运行状态，只能是 `IN_PROGRESS / SUCCESS_READY / ALTERNATIVE_READY / FAILED_LOCKED`，不是新的权威进度对象。`CONCLUDE_MATCH` 仍是一条普通的类型化 `MatchIntent`；只有服务端接受后产生的结算事实才能成为终点来源。
- 局内 NPC、物品、地图节点和关键物品镜像使用独立运行时 ID，同时保留来源稳定 ID 和来源版本。

### 6.1.1 DM-M1B：局内 NPC 来源、知识覆盖层与策略快照

```mermaid
flowchart TB
    WorldSlice["WorldMatchSlice"]
    MatchNpc["MatchNpcSnapshot"]
    SourceNpc["NpcIdentity"]
    SourceNpcVersion["NpcVersion"]
    FrozenKnowledge["MatchNpcKnowledgeSnapshot"]
    PolicySnapshot["MatchNpcPolicySnapshot"]
    SourcePolicy["NpcPolicyVersion"]
    Overlay["MatchNpcKnowledgeOverlay"]
    ObservedFact["MatchFact"]
    MatchIntent["NPC 签发的 MatchIntent"]
    CandidateHistory["CandidateHistory"]

    WorldSlice -->|"matchNpcSnapshotIds 0..*"| MatchNpc
    MatchNpc -.->|"sourceNpcId 1"| SourceNpc
    MatchNpc -.->|"sourceNpcVersionId 1"| SourceNpcVersion
    MatchNpc -->|"frozenKnowledgeSnapshotId 1"| FrozenKnowledge
    MatchNpc -->|"matchNpcPolicySnapshotId 1"| PolicySnapshot
    PolicySnapshot -.->|"sourceNpcPolicyVersionId 1"| SourcePolicy
    Overlay -->|"matchNpcId 1"| MatchNpc
    Overlay -->|"observedFactId 1"| ObservedFact
    MatchIntent -->|"actorRef 1"| MatchNpc
    MatchIntent -->|"sourceRef 1"| PolicySnapshot
    CandidateHistory -->|"worldActorSnapshotRefs 0..*"| MatchNpc
```

局内 NPC 规则：

- `MatchNpcSnapshot` 属于对局模块。`sourceNpcId + sourceNpcVersionId` 只证明入场时复制自哪个世界人物版本，不允许据此读取该人物的最新世界状态。
- `MatchNpcKnowledgeSnapshot` 保存冻结证据和信念哈希；`MatchNpcKnowledgeOverlay` 只追加 NPC 在本局依法观察到的 `MatchFact`。有效知识由两者按事实序号重建，基础快照永不覆盖。
- `MatchNpcPolicySnapshot` 必须完整复制本局所需策略字段，包含候选模板、硬门槛、`500/300` 可信度门槛、`20/100` 紧急风险加值、`BaseCadenceMinutes 15..1440` 和同分规则；来源策略后来更新不改变本局。
- 年度推演可以发布该 `sourceNpcId` 的新版本，包括迁移、死亡或归档。本局不建立 `PendingNpcChange`，也不阻止世界推进。
- 正史裁决验证 `sourceNpcVersionId` 在来源世界切片中当时存在。当前 NPC 已不存在不是候选无效理由；成为正史后的当前世界差异由历史惯性闭合。

### 6.2 DM-M2：行动意图、事实账与终局结果

```mermaid
flowchart TB
    Match["MatchAggregate"]
    MatchIntent["MatchIntent<br/>玩家 / Agent / NPC / 自动战斗 / 环境"]
    MatchActorRef["MatchActorRef"]
    IntentSourceRef["PlayerCommand / AgentCommand / MatchNpcPolicySnapshot / AutoBattlePolicy / SystemRule SourceRef"]
    ActionResolution["ActionResolution"]
    CostFact["CostFact"]
    OutcomeFact["OutcomeFact"]
    FactLedger["FactLedger"]
    PreviousFact["前一条 MatchFact"]
    Evaluation["MatchEvaluation"]
    MatchResultSnapshot["MatchResultSnapshot"]
    PersonalSettlement["PersonalSettlement"]
    CandidateHistory["CandidateHistory"]
    ResultNarrativePackage["ResultNarrativePackage"]
    GeneratedStoryProjection["GeneratedStoryProjection"]
    SettlementReceipt["PersonalSettlementReceipt"]
    CanonDecision["CanonDecision"]

    MatchIntent -->|"matchId 1"| Match
    MatchIntent -->|"actorRef 1"| MatchActorRef
    MatchIntent -->|"sourceRef 1"| IntentSourceRef
    ActionResolution -->|"intentId 1"| MatchIntent
    ActionResolution -->|"costFactIds 0..*"| CostFact
    ActionResolution -->|"outcomeFactIds 0..*"| OutcomeFact
    CostFact -->|"factLedgerId 1"| FactLedger
    OutcomeFact -->|"factLedgerId 1"| FactLedger
    CostFact -->|"previousFactId 0..1"| PreviousFact
    OutcomeFact -->|"previousFactId 0..1"| PreviousFact

    Evaluation -->|"factLedgerId + frozenHash 1"| FactLedger
    MatchResultSnapshot -->|"evaluationId 1"| Evaluation
    MatchResultSnapshot -->|"factLedgerHash 1"| FactLedger
    PersonalSettlement -->|"resultId 1"| MatchResultSnapshot
    CandidateHistory -->|"resultId 1"| MatchResultSnapshot
    ResultNarrativePackage -->|"resultId 1"| MatchResultSnapshot
    ResultNarrativePackage -.->|"settlementReceiptRef 1"| SettlementReceipt
    ResultNarrativePackage -.->|"canonDecisionRef 1"| CanonDecision
    GeneratedStoryProjection -->|"packageId 1"| ResultNarrativePackage
```

事实规则：

- `MatchIntent` 只保存尝试内容；只有 `ActionResolution` 产生并进入 `FactLedger` 的事实能够改变游戏。
- 玩家、Agent、自动战斗、NPC 自主决策、持续效果和环境变化都必须先由对局模块签发 `MatchIntent`。NPC 意图的 `actorRef` 指向 `MatchNpcSnapshot`，`sourceRef` 指向冻结的 `MatchNpcPolicySnapshot`，必要知识版本另存于意图；它不是玩家或 Agent 指令，但仍走同一裁决路径。
- 时间、资源和生命成本先形成 `CostFact`；成本导致死亡时，不再生成后续技能效果事实。
- 每条事实拥有本局递增序号、局内时间、行动者、目标、来源意图、规则版本和种子用途标签。
- `MatchEvaluation`、`PersonalSettlement` 与 `CandidateHistory` 都读取同一个冻结事实账哈希。
- `PersonalSettlement` 和 `CandidateHistory` 各自不可变，任何一方不能补写另一方缺少的事实。
- 故事只指向已冻结结果和最终结算决定，故事记录没有指回事实写入路径。

### 6.3 DM-M3：个人结算、正史裁决与角色回执

```mermaid
flowchart LR
    MatchResultSnapshot["MatchResultSnapshot"]
    PersonalSettlement["PersonalSettlement"]
    CandidateHistory["CandidateHistory"]

    PersonalSettlementReceipt["PersonalSettlementReceipt<br/>角色拥有"]
    SettlementEffect["CharacterSettlementEffect<br/>经验/资产/耐久/知识/死亡"]
    ExternalInflowRecord["ExternalInflowRecord<br/>世界拥有"]
    CanonDecision["CanonDecision<br/>世界拥有"]
    CanonRecord["CanonRecord<br/>世界拥有"]
    CanonEffects["CanonIdentityEffects"]
    CanonEffectReceipt["CanonEffectReceipt<br/>角色拥有"]
    CharacterCanonEffect["CharacterCanonEffectRecord<br/>传说/关系/职位/许可"]

    PersonalSettlement -->|"resultId 1"| MatchResultSnapshot
    CandidateHistory -->|"resultId 1"| MatchResultSnapshot
    PersonalSettlementReceipt -.->|"settlementId + settlementHash 1"| PersonalSettlement
    SettlementEffect -->|"sourceReceiptId 1"| PersonalSettlementReceipt
    ExternalInflowRecord -.->|"sourceSettlementId + entryIndex 1"| PersonalSettlement
    CanonDecision -.->|"candidateId + candidateHash 1"| CandidateHistory
    CanonDecision -->|"resultCanonId 0..1"| CanonRecord
    CanonEffects -->|"canonDecisionId 1"| CanonDecision
    CanonEffectReceipt -.->|"canonDecisionId + effectHash 1"| CanonEffects
    CharacterCanonEffect -->|"sourceReceiptId 1"| CanonEffectReceipt
```

跨核心回执规则：

- 角色模块不修改 `PersonalSettlement`，只创建带原对象哈希的 `PersonalSettlementReceipt`。
- 经验、资产、货币、耐久、知识和死亡等实际角色记录都指回该回执；同一结算条目只能产生一次角色效果。
- 世界经济流入账不修改个人结算，只通过 `settlementId + entryIndex` 防止重复登记同一携出条目。
- 世界模块不修改 `CandidateHistory`，只创建 `CanonDecision` 和必要的 `CanonRecord`。
- 角色模块不修改正史，只应用 `CanonIdentityEffects` 并保存 `CanonEffectReceipt`。
- 传说、关系、职位和许可的新增或失效记录都指回正史效果回执，不能只改一个无法追溯的汇总值。
- 正史被更高评价覆盖时，新决定引用旧新正史；角色追加失效与新增效果事件，不删除旧回执。

## 7. 跨核心引用模型

### 7.1 DM-X1：允许的跨核心引用形态

```mermaid
flowchart TB
    StableRef["StableEntityRef<br/>ownerCore + entityType + entityId"]
    VersionedRef["VersionedEntityRef<br/>StableEntityRef + version"]
    SnapshotRef["SnapshotSourceRef<br/>VersionedRef + snapshotId + hash"]
    ImmutableResultRef["ImmutableResultRef<br/>ownerCore + entityId + objectHash"]
    FactRef["FactSourceRef<br/>matchId + factId + ledgerHash"]
    CanonRef["CanonSourceRef<br/>nodeId + canonId + canonDecisionId"]
    OperationRef["OperationRef<br/>operationId + resultHash"]

    WorldSlice["WorldMatchSlice"]
    CharacterSlice["CharacterMatchSlice"]
    KnowledgeRecord["KnowledgeRecord"]
    Legend["LegendDeed"]
    SettlementReceipt["PersonalSettlementReceipt"]
    Recovery["RecoveryStep"]

    WorldSlice -->|"source"| SnapshotRef
    CharacterSlice -->|"source"| SnapshotRef
    KnowledgeRecord -->|"subjects"| StableRef
    KnowledgeRecord -->|"sources"| FactRef
    KnowledgeRecord -->|"historical versions"| VersionedRef
    Legend -->|"action source"| FactRef
    Legend -->|"current canon source"| CanonRef
    SettlementReceipt -->|"source settlement"| ImmutableResultRef
    Recovery -->|"resume exact operation"| OperationRef
    VersionedRef -->|"identity"| StableRef
    SnapshotRef -->|"frozen source"| VersionedRef
```

跨核心对象只允许携带：稳定 ID、来源版本、不可变对象 ID、事实哈希、规则版本和必要的状态摘要。禁止携带对方可变对象实例、数据库行引用或可调用的内部规则对象。

### 7.2 DM-X2：局外服务、资产交易与双方回执

```mermaid
flowchart TB
    subgraph World["游戏世界"]
        WorldServiceOffer["WorldServiceOffer"]
        WorldServiceReservation["WorldServiceReservation"]
        WorldServiceDecision["WorldServiceDecision<br/>serviceSettlementId"]
        ServiceTransferLine["ServiceTransferLine<br/>serviceSettlementId + lineIndex"]
        WorldServiceCompletion["WorldServiceCompletion"]
        WorldServiceEffectRecord["WorldServiceEffectRecord"]
    end

    subgraph Character["游戏角色"]
        CharacterServiceReservation["CharacterServiceReservation"]
        LifeIdentity["LifeIdentity"]
        CharacterLockRef["货币 / 物品 / 装备 / 资格锁"]
        CharacterServiceReceipt["CharacterServiceReceipt"]
        CharacterServiceEffectRecord["CharacterServiceEffectRecord"]
    end

    subgraph Technical["技术基础"]
        ServiceOperation["OperationRecord"]
        ServiceRecoveryStep["RecoveryStep"]
    end

    WorldRevision["WorldRevision"]
    WorldLockRef["库存批次 / 设施时段 / 路线 / 交易对手锁"]
    TransferSourceRef["世界库存或角色资产 SourceRef"]
    TransferTargetSpec["目标核心待创建对象规格"]

    WorldServiceOffer -.->|"sourceWorldRevisionId 1"| WorldRevision
    CharacterServiceReservation -.->|"offerId + offerHash 1"| WorldServiceOffer
    CharacterServiceReservation -->|"identityId + lifeVersion 1"| LifeIdentity
    CharacterServiceReservation -->|"lockedCharacterRefs 1..*"| CharacterLockRef

    WorldServiceReservation -->|"offerId 1"| WorldServiceOffer
    WorldServiceReservation -.->|"characterReservationId + hash 1"| CharacterServiceReservation
    WorldServiceReservation -->|"lockedWorldRefs 1..*"| WorldLockRef

    WorldServiceDecision -->|"offerId 1"| WorldServiceOffer
    WorldServiceDecision -.->|"characterReservationId + hash 1"| CharacterServiceReservation
    WorldServiceDecision -->|"worldReservationId 1"| WorldServiceReservation
    WorldServiceDecision -->|"operationId 1"| ServiceOperation
    ServiceTransferLine -->|"decisionId 1"| WorldServiceDecision
    ServiceTransferLine -.->|"sourceAssetRef 1"| TransferSourceRef
    ServiceTransferLine -->|"targetSpecRef 1"| TransferTargetSpec

    CharacterServiceReceipt -.->|"serviceSettlementId + decisionHash 1"| WorldServiceDecision
    CharacterServiceEffectRecord -->|"receiptId 1"| CharacterServiceReceipt
    CharacterServiceEffectRecord -.->|"transferLineRef 0..1"| ServiceTransferLine

    WorldServiceCompletion -->|"decisionId 1"| WorldServiceDecision
    WorldServiceCompletion -.->|"characterReceiptId + hash 1"| CharacterServiceReceipt
    WorldServiceEffectRecord -->|"completionId 1"| WorldServiceCompletion
    WorldServiceEffectRecord -->|"transferLineId 0..1"| ServiceTransferLine

    ServiceRecoveryStep -->|"operationId 1"| ServiceOperation
```

局外服务指针规则：

1. `WorldServiceOffer` 是冻结报价，只引用产生报价时的世界版本、库存、容量、路线、价格和资格；报价过期后生成新报价，不移动旧报价指针。
2. `CharacterServiceReservation` 与 `WorldServiceReservation` 分别锁定各自核心的资产或容量。二者都成功后才允许创建 `WorldServiceDecision`；决定创建前失败可以释放预留，决定创建后只能沿原操作恢复。
3. `serviceSettlementId` 在决定创建时固定，`offerId + serviceSettlementId` 组成唯一成交键；全部恢复步骤、双方回执和转移条目都沿用该编号，不得重新报价、重新扣款或重抽结果。
4. 每条 `ServiceTransferLine` 固定一个方向、一个来源对象和一个目标规格。角色侧效果与世界侧效果必须指向同一 `serviceSettlementId + lineIndex`。
5. 转出方从预留开始就不能再使用来源对象；转入方只有对应效果提交后才能使用目标对象。任何时刻不得存在两个可使用的当前所有者。
6. 同一 `serviceSettlementId` 最多有一条 `CharacterServiceReceipt` 和一条 `WorldServiceCompletion`。角色回执成功后，世界只能继续完成原成交，不能撤销角色已提交结果或另建第二次世界成交。
7. 学习、工作、医疗、住房、制造、维修、市场交易、运输、许可和局外重铸共用这条回执骨架，具体规则隐藏在各自模块实现中。

### 7.3 DM-X3：凌晨四点截止、封存日奖与待处理人生变化

```mermaid
flowchart TB
    subgraph Technical["技术基础"]
        CutoffSnapshot["CutoffSnapshot"]
        CutoffEligibilitySnapshot["CutoffEligibilitySnapshot"]
        OperationRecord["OperationRecord"]
        RecoveryStep["RecoveryStep"]
    end

    subgraph World["游戏世界"]
        SealedEntitlement["SealedEntitlement<br/>长期资格"]
        EntitlementDecision["EntitlementDecision<br/>单日发放决定"]
        RewardSlot["EntitlementRewardSlot<br/>固定 5 个"]
        ExternalInflowRecord["ExternalInflowRecord"]
        WorldAdvanceDecision["WorldAdvanceDecision"]
        MonthSliceAudit["WorldMonthSliceAudit<br/>恰好 12 条"]
        WorldLifeChangeDecision["WorldLifeChangeDecision"]
        PendingLifeChange["PendingLifeChange"]
        EntitlementEligibilityEvent["EntitlementEligibilityEvent"]
        EstateOperation["DeathEstateOperation"]
    end

    subgraph Character["游戏角色"]
        LifeIdentity["LifeIdentity"]
        EntitlementReceipt["EntitlementReceipt"]
        EntitlementEffectRecord["EntitlementEffectRecord"]
        LifeChangeReceipt["LifeChangeReceipt"]
        LifeTerminalDecision["LifeTerminalDecision<br/>角色模块终局分类"]
        DeathTransaction["DeathTransaction"]
        TerminatingIdentityReceipt["TerminatingIdentityReceipt"]
        EstateReferenceSnapshot["EstateReferenceSnapshot"]
        LifeTerminationRecord["LifeTerminationRecord"]
        LifeSuccessionLink["LifeSuccessionLink"]
    end

    SourceWorldRevision["截止时 WorldRevision"]
    OutputWorldRevision["推演后 WorldRevision"]
    ActiveMatch["活动 MatchAggregate"]
    MatchDeathFact["MatchDeathFact"]
    TerminalSourceRef["Committed MatchFact / WorldLifeChangeDecision"]
    RulesetRef["RulesetVersion"]
    WorldEstateRef["WorldAsset / Contract / Debt / Permit / Location StableRef"]

    CutoffSnapshot -->|"operationId 1"| OperationRecord
    CutoffSnapshot -.->|"sourceWorldRevisionId 1"| SourceWorldRevision
    CutoffSnapshot -->|"eligibilitySnapshotIds 0..*"| CutoffEligibilitySnapshot
    CutoffSnapshot -.->|"构建输入：已生效资格事件 0..*"| EntitlementEligibilityEvent
    CutoffEligibilitySnapshot -->|"entitlementId 1"| SealedEntitlement
    CutoffEligibilitySnapshot -.->|"beneficiaryIdentityId + lifeVersion 1"| LifeIdentity

    EntitlementDecision -.->|"cutoffId 1"| CutoffSnapshot
    EntitlementDecision -->|"operationId 1"| OperationRecord
    EntitlementDecision -->|"entitlementId 1"| SealedEntitlement
    RewardSlot -->|"decisionId 1"| EntitlementDecision
    EntitlementReceipt -.->|"decisionId + decisionHash 1"| EntitlementDecision
    EntitlementEffectRecord -->|"receiptId 1"| EntitlementReceipt
    EntitlementEffectRecord -.->|"rewardSlotRef 1"| RewardSlot
    EntitlementEffectRecord -.->|"targetIdentityId + lifeVersion 1"| LifeIdentity
    EntitlementEffectRecord -.->|"estateOperationRef 0..1"| EstateOperation
    ExternalInflowRecord -->|"sourceGrantRef 1"| EntitlementDecision
    ExternalInflowRecord -->|"sourceRewardSlotRef 1"| RewardSlot

    WorldAdvanceDecision -.->|"cutoffId 1"| CutoffSnapshot
    WorldAdvanceDecision -->|"operationId 1"| OperationRecord
    WorldAdvanceDecision -->|"publishedWorldRevisionId 1"| OutputWorldRevision
    MonthSliceAudit -->|"worldAdvanceDecisionId 1"| WorldAdvanceDecision
    WorldLifeChangeDecision -->|"worldAdvanceDecisionId 1"| WorldAdvanceDecision
    WorldLifeChangeDecision -.->|"identityId + expectedLifeVersion 1"| LifeIdentity
    PendingLifeChange -->|"lifeChangeDecisionId 1"| WorldLifeChangeDecision
    PendingLifeChange -.->|"blockedByMatchId 1"| ActiveMatch
    EntitlementEligibilityEvent -.->|"lifeTerminalDecisionId 1"| LifeTerminalDecision
    EntitlementEligibilityEvent -->|"entitlementId 1"| SealedEntitlement

    LifeChangeReceipt -.->|"lifeChangeDecisionId + hash 1"| WorldLifeChangeDecision
    LifeChangeReceipt -.->|"pendingRecordId 0..1"| PendingLifeChange
    LifeTerminalDecision -->|"identityId + lifeVersion 1"| LifeIdentity
    LifeTerminalDecision -.->|"sourceRef 1"| TerminalSourceRef
    LifeTerminalDecision -.->|"rulesetVersionId 1"| RulesetRef
    DeathTransaction -->|"lifeTerminalDecisionIds 1..*"| LifeTerminalDecision
    DeathTransaction -->|"lifeChangeReceiptId 0..1"| LifeChangeReceipt
    DeathTransaction -.->|"matchDeathFactRef 0..1"| MatchDeathFact
    DeathTransaction -->|"identityId + lifeVersion 1"| LifeIdentity
    TerminatingIdentityReceipt -->|"deathTransactionId 1"| DeathTransaction
    TerminatingIdentityReceipt -->|"identityId + lifeVersion 1"| LifeIdentity
    TerminatingIdentityReceipt -->|"estateReferenceSnapshotId 1"| EstateReferenceSnapshot
    EstateReferenceSnapshot -.->|"worldReferenceIds 0..*"| WorldEstateRef
    LifeTerminationRecord -->|"deathTransactionId 1"| DeathTransaction
    LifeTerminationRecord -->|"terminatedIdentityId 1"| LifeIdentity
    LifeTerminationRecord -->|"estateOperationRef 1"| EstateOperation
    LifeSuccessionLink -->|"terminationRecordId 1"| LifeTerminationRecord
    LifeSuccessionLink -->|"previousIdentityId 1"| LifeIdentity
    LifeSuccessionLink -.->|"nextIdentityId 1"| LifeIdentity
    RecoveryStep -->|"operationId 1"| OperationRecord
```

截止与人生变化规则：

1. `CutoffSnapshot` 由技术基础拥有且不可变，同时冻结截止日期、世界版本、正史序号和当时仍有效且已经到达 `firstEligibleCutoffRealDate` 的封存资格；奖励与年度推演读取同一快照，但使用不同操作编号。资格在 `03:55` 创建可进入五分钟后的截止，正好 `04:00:00` 或之后创建只能进入次日截止。
2. `SealedEntitlement` 是长期封存资格，`EntitlementDecision` 是某一天的一次发放决定，两者不能合并。每个决定恰好生成五个 `EntitlementRewardSlot`。
3. 每个奖励槽以“截止日期 + 节点 + 受益身份 + 槽位序号”去重。角色通过 `EntitlementReceipt` 应用奖励，世界通过 `ExternalInflowRecord` 登记经济增量；任一分支失败都不能让另一分支重发。
   `EntitlementEffectRecord` 固定奖励真正进入的身份版本。若该身份在截止后、应用前已经终止，经验只追加一条属于旧身份的 `ExperienceLedgerEntry(disposition=ARCHIVED_HISTORY_ONLY)`，货币、装备和物品指向旧人生遗产操作；它们都不得改投下一世。
4. `WorldAdvanceDecision` 必须恰好拥有十二条有序 `WorldMonthSliceAudit`：`monthIndex=0..11`，每片三十日；`seasonIndex=FLOOR_DIV(monthIndex,3)`，所以 `0..2/3..5/6..8/9..11` 分别对应春夏秋冬。十二片任一失败时不得创建已发布的 `WorldAdvanceDecision`。
5. `WorldLifeChangeDecision` 是年度推演签发的人生变化。身份没有活动对局时立即应用；有活动对局时创建 `PendingLifeChange`，固定阻塞它的 `matchId`，不得修改已经冻结的对局。
6. CharacterCore 是“不可行动终局”的唯一判定者。合法来源只能是同一身份版本的已提交 `MatchFact` 或已发布 `WorldLifeChangeDecision`；来源必须明确声明 `ENDS_LIFE_IDENTITY`，并且不存在等待、治疗、释放、解除状态或其他合法恢复路径，才能创建 `LifeTerminalDecision(PHYSICAL_DEATH | IRREVERSIBLE_IDENTITY_END)`。昏迷、监禁、控制、重伤等临时状态不得创建。`EntitlementEligibilityEvent` 必须指向这条角色决定，不能只凭世界或对局的声明停止收益。
7. 构建下一份 `CutoffSnapshot` 时先冻结资格事件截止序号，再读取序号内所有已生效事件，并从 `CutoffEligibilitySnapshot` 排除对应的“资格 + 身份版本”；已经冻结的旧截止快照不再修改。
8. 对局结束后，角色以 `LifeChangeReceipt` 应用原决定。若对局与世界都产生终局来源，`DeathTransaction` 引用全部已接受 `LifeTerminalDecision`，并按同一 `identityId + lifeVersion` 合并；对局死亡事实或年度 `WorldLifeChangeDecision` 必须分别是其中一条决定已经验证的来源，人生变化回执只证明对应世界决定已经应用，不能再充当第二个终局来源。角色必须先生成唯一 `TerminatingIdentityReceipt` 与 `EstateReferenceSnapshot`，再创建一条 `LifeTerminationRecord`；终局记录只指向该死亡事务、终止身份和遗产操作，不再另存死因。下一世真正生成时再追加唯一 `LifeSuccessionLink`。
9. 没有已接受 `LifeTerminalDecision` 的人生变化不得创建 `DeathTransaction`、资格失效事件或下一世；同一人生变化决定仍最多产生一条角色回执。

### 7.4 跨核心引用的四条限制

1. **不追随当前状态。** `WorldMatchSlice.sourceWorldRevisionId` 与 `CharacterMatchSlice.sourceLifeVersion` 永远指向入场版本，不自动变为最新世界或角色状态；`MatchSnapshot` 本身不重复保存这两项来源。
2. **不拥有目标。** `SealedEntitlement.beneficiaryIdentityId` 不赋予世界模块修改身份的权力。
3. **不级联删除。** 身份死亡、候选被拒绝或正史被覆盖后，来源引用仍可解析到归档记录。
4. **不跨模块重算。** 接收者只能验证并应用对方签发的完整决定，不能通过引用进入对方内部表自行算一次。

## 8. 事件、操作与因果指向

### 8.1 DM-E1：事件信封指针图

```mermaid
flowchart TB
    Operation["OperationRecord"]
    EventBatch["EventBatch"]
    Event["GameEvent"]
    Aggregate["AggregateStream"]
    CauseRef["直接原因 GameEvent 或 OperationRecord"]
    Correlation["CorrelationFlow"]
    Ruleset["RulesetVersion"]
    Seed["SeedCommitment"]
    Outbox["OutboxStep"]
    ProjectionCheckpoint["ProjectionCheckpoint"]
    AggregateSnapshot["AggregateSnapshot"]

    Operation -->|"resultEventBatchId 0..1"| EventBatch
    EventBatch -->|"eventIds 1..*"| Event
    Event -->|"aggregateId 1"| Aggregate
    Event -->|"causationId 0..1"| CauseRef
    Event -->|"correlationId 1"| Correlation
    Event -->|"rulesetVersionId 1"| Ruleset
    Event -->|"seedRef 0..1"| Seed
    Outbox -->|"sourceEventId 1"| Event
    Outbox -->|"nextOperationId 1"| Operation
    ProjectionCheckpoint -->|"lastAppliedEventSequence 1"| Event
    AggregateSnapshot -->|"foldedThroughEventSequence 1"| Event
    AggregateSnapshot -->|"aggregateId 1"| Aggregate
```

事件指针规则：

- `operationId` 先唯一确定一次命令或调度操作；重复操作返回第一次的同一事件批次和结果。
- 同一事件批次只包含一次模块决定的完整事件，不允许只写一半再补另一半。
- `causationId` 指向直接原因，`correlationId` 把整场对局、年度推进或重铸流程串在一起，两者不能混用。
- 聚合快照只是事件折叠加速点；删除快照后必须能从事件重建。
- 投影检查点只表示读取进度，不能成为事实来源。
- 权威事件不可删除、改写或复用 ID。

## 9. 主要指针目录

| 保存对象 | 指针字段 | 目标 | 基数 | 可变性 | 目标终局后的处理 |
| --- | --- | --- | --- | --- | --- |
| `WorldHead` | `currentRevisionId` | `WorldRevision` | 1 | 原子移动 | 旧版本保留 |
| `WorldRevision` | `parentRevisionId` | 较早 `WorldRevision` | 0..1 | 不可变 | 永久可解析 |
| `WorldRevision` | `objectVersionRefs` | 世界对象版本 | 1..* | 不可变 | 旧对象版本保留 |
| `WorldObjectVersion` | `stableObjectId` | 稳定世界对象 | 1 | 不可变 | 稳定对象归档但不删除 |
| `WorldObjectVersion` | `previousVersionId` | 较早对象版本 | 0..1 | 不可变 | 永久可解析 |
| `RegionVersion` | `originRegionIds` | 来源地区 | 0..* | 不可变 | 来源毁灭仍保留 |
| `ConnectionVersion` | `fromRegionId/toRegionId` | 地区稳定身份 | 各 1 | 不可变于本版本 | 地区归档时连接版本转失效 |
| `NpcVersion` | `locationRef` | 世界位置 | 1 | 新版本改变 | 死亡后指死亡地点或归档位置 |
| `NpcVersion` | `currentBeliefVersionIds/policyVersionId` | 当前世界信念版本、NPC 策略版本 | 0..* / 1 | 通过新 NPC 版本改变 | 旧知识和策略版本保留 |
| `FactionVersion` | `currentBeliefVersionIds/policyVersionId` | 当前世界信念版本、势力策略版本 | 0..* / 1 | 通过新势力版本改变 | 旧知识和策略版本保留 |
| `WorldActorKnowledgeEvidence` | `ownerActorRef/sourceActorRef/sourceRefs/rootSourceFactRefs/channelRef/inferenceRuleVersionId/premiseBeliefVersionRefs` | NPC 或势力拥有者、可选来源行动者、完整来源、根事实、可选传播渠道、可选推断规则、推断前提信念 | 1 / 0..1 / 1..* / 1..* / 0..1 / 0..1 / 0..* | 不可变 | 来源失效仍保留传播历史 |
| `WorldActorBeliefVersion` | `ownerActorRef/evidenceRefs/previousBeliefVersionId` | NPC 或势力、全部证据、前一信念版本 | 1 / 1..* / 0..1 | 不可变 | 可从证据重建 |
| `NpcPolicyVersion` | `npcId/previousPolicyVersionId/decisionTriggerRuleVersionRefs/inferenceRuleVersionRefs/policyRuleRefs/candidateActionTemplateRefs` | NPC、前一策略、事实触发规则、无环推断规则、其他策略规则、世界行动模板 | 1 / 0..1 / 1..* / 0..* / 1..* / 1..* | 不可变 | NPC 死亡后仍供旧世界与对局重放 |
| `FactionPolicyVersion` | `factionId/previousPolicyVersionId/observationAndIntelligenceRuleVersionId/decisionTriggerRuleVersionRefs/inferenceRuleVersionRefs/policyRuleRefs/candidateActionTemplateRefs` | 势力、前一策略、观察与情报规则、事实触发规则、无环推断规则、其他策略规则、世界行动模板 | 1 / 0..1 / 1 / 1..* / 0..* / 1..* / 1..* | 不可变 | 势力归档后仍供旧世界重放 |
| `WorldActionTemplateVersion` | `ruleVersionRefs/completionActionTemplateId/interruptionPredicateRefs` | 工时、成本、效用、结果规则；可选完成模板；可选中断事实谓词 | 1..* / 0..1 / 0..* | 不可变 | 被旧策略或承诺引用后永久保留 |
| `WorldActorDecisionTrigger` | `actorRef/sourceRefs/createdByRuleVersionId` | 到期行动者、真实触发来源、策略触发规则 | 1 / 1..* / 1 | 不可变 | 处理后仍保留 |
| `WorldActorDecisionReceipt` | `decisionTriggerId/selectedIntentId` | 被处理触发器、可选选中意图 | 1 / 0..1 | 不可变且每触发器恰好一条 | 无意图时必须保存 noActionReason |
| `WorldActionIntent` | `actorRef + actorVersionRef/policyVersionRef/actionTemplateId/requiredBeliefVersionRefs/reservationId/seedRef` | 世界行动者版本、对应策略、行动模板、知识前提、成本预留、确定性种子 | 1 / 1 / 1 / 0..* / 1 / 1 | 不可变 | 行动者后来终局不改原意图 |
| `WorldActionCostReservation` | `lockedWorldRefs` | 时间、人员、库存、货币、设施、权限和路线容量中的真实成本 | 1..* | 提交前锁定，裁决后消费或释放 | 不能换成另一批成本 |
| `WorldActionResolution` | `intentId` | 世界行动意图 | 1 | 不可变 | 技术重试返回原裁决 |
| `WorldActionFact` | `resolutionId/previousFactId` | 世界行动裁决、较早世界行动事实 | 1 / 0..1 | 不可变 | 仅完整年度发布后成为当前世界事实 |
| `WorldActionCommitment` | `startIntentId/startResolutionId/actorRef/reservationId/completionActionTemplateId/sourcePolicyVersionId/sourceSeedRef` | 开始意图与裁决、行动者、未结成本、完成模板、来源策略与种子 | 各 1 | 不可变 | 未到期可跨月、跨年延续 |
| `WorldActionCommitmentClosure` | `commitmentId/completionIntentId` | 被关闭的承诺、完成或中断意图 | 各 1 | 不可变且每承诺最多一条 | 关闭后永久可审计 |
| `WorldRuleVersion` | `scopeRef` | 世界实体或范围 | 1 | 不可变于本版本 | 目标归档后规则转失效或保留历史 |
| `LairVersion` | `parentLairId` | 母巢 | 0..1 | 不可变 | 母巢清除不重接父指针 |
| `HistoricalNodeVersion` | `seriesId/timeAnchorId/locationRef` | 覆盖序列、共享时间锚点、世界位置 | 各 1 | 不可变于本版本 | 地区变化时生成新节点版本 |
| `HistoricalNodeVersion` | `currentCanonId` | `CanonRecord` | 1 | 只通过新节点版本改变 | 旧正史保留 |
| `HistoricalNodeVersion` | `aRepeatableRewardTemplateId` | `ARepeatableRewardTemplate` | 1 | 不可变于本版本 | 封存时由世界资格固定该模板版本 |
| `CanonRecord` | `defaultHistoryId` | `DefaultHistory` | 0..1 | 不可变 | 与 `sourceCandidateId` 恰好二选一 |
| `CanonRecord` | `sourceCandidateId` | `CandidateHistory` | 0..1 | 不可变 | 候选永不删除 |
| `CanonRecord` | `replacesCanonId` | 旧 `CanonRecord` | 0..1 | 不可变 | 永久形成覆盖链 |
| `HistoricalDependency` | `downstreamNodeId` | 后续历史节点 | 1 | 不可变 | 后续节点关闭仍保留 |
| `SharedStoryThread` | `predecessorThreadId` | 前身故事线 | 0..1 | 不可变 | 前身完成或失效仍保留 |
| `SharedStoryThread` | `subjectRefs/evidenceRefs/candidateNodeRefs` | 世界主体、真实证据、可介入节点 | 1..* / 1..* / 0..* | 新版本追加 | 目标归档后保留历史引用 |
| `ARepeatableRewardTemplate` | `sourceNodeVersionId/sourceRewardTableVersionId` | 冻结它的节点版本、A 级可重复奖励表 | 各 1 | 不可变 | 节点封存或关闭后仍用于每日决定重放 |
| `SealedEntitlement` | `nodeId/sealedCanonId/templateVersionId/beneficiaryIdentityId + lifeVersion` | 封存节点、S 级正史、冻结 A 奖励模板、当世受益身份版本 | 各 1 | 不换人 | 身份死亡后状态停止；`firstEligibleCutoffRealDate` 仍保留审计 |
| `StockBatch` | `sourceTransactionId` | 资源交易 | 1 | 不可变 | 交易永久保留 |
| `ResourceTransaction` | `sourceDepositId` | 资源点稳定身份 | 0..1，仅开采交易 | 不可变 | 资源点耗尽或迁移后仍可追溯 |
| `ExternalInflowRecord` | `sourceGrantRef/sourceRewardSlotRef/economicEntryIds` | 结算或权益决定、可选封存槽、经济增量条目 | 1 / 0..1 / 1..* | 不可变 | 不拥有角色奖励实例 |
| `WorldMonthSliceAudit` | `worldAdvanceDecisionId` | 本次年度推进决定 | 1，成功推进恰好 12 条 | 不可变 | `monthIndex 0..11`，每三片固定属于一季 |
| `KeyItemVersion` | `keyItemId` | 唯一关键物品身份 | 1 | 不可变 | 关键物品不删除 |
| `KeyItemVersion` | `custodianRef` | NPC、势力、地区或世界地点 | 0..1 | 通过新版本改变 | 明确禁止任何角色身份或背包 |
| `CharacterLine` | `accountId` | 账号 | 1 | 不可变 | 账号关闭不转移角色资产 |
| `AccountNodeMark` | `nodeId` | 历史节点 | 1 | 同账号同节点只升高 | 节点关闭后仍保留账号历史 |
| `AccountNodeMark` | `currentBestAwardId` | 当前最佳凭证奖励记录 | 0..1 | 仅严格升档时移动 | 旧奖励记录保留 |
| `ChronicleMarkAward` | `sourceResultRef/previousAwardId` | 个人结果、较早奖励 | 1 / 0..1 | 不可变 | 永久形成升档链 |
| `CharacterLineCreationRecord` | `spendEntryId/createdLineId/firstIdentityId` | 凭证消费、新轮回线、第一世 | 各 1 | 不可变 | 重试不得重复扣除或重抽 |
| `CharacterLine` | `currentIdentityId` | 当前身份 | 0..1 | 转世时原子移动 | 旧身份归档 |
| `LifeIdentity` | `characterLineId` | 轮回线 | 1 | 不可变 | 轮回线关闭仍保留历史 |
| `LifeIdentity` | `genesisRecordId` | 身份生成记录 | 1 | 不可变 | 来源世界后来变化不改出生事实 |
| `IdentityGenesisRecord` | `sourceWorldRefs` | 世界版本、人口或家庭、地区来源 | 1..* | 不可变 | 每一世独立，不能沿用上一世来源 |
| `LifeTerminationRecord` | `terminatedIdentityId/deathTransactionId/estateOperationRef` | 终止身份、死亡事务、遗产操作 | 1 / 1 / 1 | 不可变 | 不保存独立死因或待补下一世；死因只从死亡事务解析 |
| `LifeSuccessionLink` | `terminationRecordId/previousIdentityId/nextIdentityId` | 人生终局、上一世、真正生成的下一世 | 各 1 | 不可变追加 | 可晚于终局记录创建；同一终局最多一条 |
| `KnowledgeRecord` | `sourceRefs` | 事实、对局、文档或历史版本 | 1..* | 不可变追加 | 来源损坏时保留损坏指针 |
| `PersonalStoryThread` | `characterLineId/lifeIdentityId` | 轮回线或当世身份 | 恰好一个 | 不可变于该故事线版本 | 转化时新建故事线并指回前身 |
| `PersonalStoryThread` | `subjectRefs/sourceRefs` | 关联主体与真实来源 | 各 1..* | 新版本追加 | 来源失效仍保留亲历历史 |
| `CharacterAssetInstance` | `ownerIdentityId/locationRef/sourceRef` | 当世身份、互斥位置、取得来源 | 各 1 | 通过资产事件改变 | 死亡后进入遗产而非下一世 |
| `CurrencyLedgerEntry` | `currencyAccountId/sourceRef/previousEntryId` | 货币账户、变化来源、较早流水 | 1 / 1 / 0..1 | 不可变 | 余额从流水重建 |
| `ExperienceLedgerEntry` | `identityId + lifeVersion/sourceRef/previousIdentityEntryId` | 当世身份版本、经验来源、该身份较早经验条目 | 1 / 1 / 0..1 | 不可变 | 终止后保留；`ARCHIVED_HISTORY_ONLY` 不产生可用余额 |
| `IdentityNodeCoinExtractionRecord` | `identityId + lifeVersion/nodeId/settlementReceiptId` | 当世身份版本、历史节点、个人结算回执 | 各 1 | 不可变 | 新人生或新节点身份不沿用计数 |
| `RelationEdge` | `targetRef` | NPC、地区或势力 | 1 | 不可变于关系事件 | 目标归档后关系转历史 |
| `RelationEvent` | `relationId/sourceRefs/canonSourceId` | 稳定关系边、世界事实、可选正史来源 | 1 / 1..* / 0..1 | 不可变 | 来源失效时按剩余事件重算 |
| `LegendDeed` | `canonSourceId` | 当前正史来源 | 1 | 不改写 | 来源被覆盖后该事迹失效 |
| `PropertyClaim` | `worldAssetRef` | 世界资产 | 1 | 新事件改变 | 死亡后进入遗产处理 |
| `EquipmentInstance` | `predecessorEquipmentId` | 旧装备 | 0..1 | 不可变 | 旧装备 destroyed 但保留 |
| `EquipmentInstance` | `sourceRef` | 制造、掉落、结算或重铸来源 | 1 | 不可变 | 来源归档仍可审计 |
| `EquipmentCoreInstance` | `predecessorCoreId` | 旧核心 | 0..1 | 不可变 | 报废核心只归档 |
| `AffixDefinition` | `valueRuleVersionId` | 效果预算、数值范围与好坏方向规则 | 1 | 不可变于定义版本 | 缺失时装备内容包不得发布 |
| `ReforgeOperation` | `baseEquipmentId/inputItemIds/worldRevisionId/serviceDecisionId/coreReplacementPlanId/seedRef/resultEquipmentId` | 旧装备、投入物、冻结世界、服务决定、核心映射、随机、可选新装备 | 1 / 0..* / 1 / 1 / 1 / 1 / 0..1 | 接受后输入不变，只推进状态与结果 | 完成或取消后永久保留；取消时结果为空 |
| `CoreReplacementPlan` | `lineIds` | 核心替换或扩展条目 | 0..* | 提交后不可变 | 结果生成后不得免费换位 |
| `CoreReplacementLine` | `inputNewCoreId/targetSlotRef/replacedOldCoreId` | 新核心、受损旧位或合法扩展位、可选被替换旧核心 | 1 / 1 / 0..1 | 不可变 | 被替换旧核心作为辅助材料消耗 |
| `EquipmentRetirementRecord` | `retiredEquipmentId/serviceDecisionId/recoveredAssetIds` | 终止装备、可选真实拆解服务、允许回收物 | 1 / 0..1 / 0..* | 不可变 | 旧装备不得恢复；受损核心无残片 |
| `MatchOfferSet` | `taskOfferIds` | 三个任务 | 恰好 3 | 不可变 | 过期后仍可审计 |
| `HistoricalNodeEntryContextSnapshot` | `nodeVersionRef/currentCanonRef/taskSourceWorldRevisionId` | 节点版本、正史、任务报价世界版本 | 各 1 | 不可变 | 世界推进不改变已报价任务 |
| `CharacterTaskProfileSnapshot` | `profileIdentityId/profileLifeVersion` | 任务画像身份与版本 | 各 1 | 不可变 | 与真正入场切片来源分开 |
| `MatchAggregate` | `snapshotId` | `MatchSnapshot` | 1 | 不可变 | 对局结束仍保留 |
| `MatchSnapshot` | `worldSliceId/characterSliceId` | 世界切片、角色切片 | 各 1 | 不可变 | 顶层不重复保存来源版本 |
| `WorldMatchSlice` | `sourceWorldRevisionId` | 入场世界版本 | 1 | 不可变 | 世界继续推进不改本局 |
| `CharacterMatchSlice` | `sourceLifeIdentityId/sourceLifeVersion` | 入场身份与版本 | 各 1 | 不可变 | 身份后来变化或死亡不改本局 |
| `MatchNpcSnapshot` | `sourceNpcId/sourceNpcVersionId/frozenKnowledgeSnapshotId/matchNpcPolicySnapshotId` | 世界 NPC 稳定身份与来源版本、冻结知识、冻结策略 | 各 1 | 不可变 | 世界 NPC 后来死亡或迁移不改本局 |
| `MatchNpcPolicySnapshot` | `sourceNpcPolicyVersionId` | 入场时世界 NPC 策略版本 | 1 | 不可变 | 来源策略升级不改本局 |
| `MatchNpcKnowledgeOverlay` | `matchNpcId/observedFactId` | 局内 NPC、依法观察到的本局事实 | 各 1 | 不可变追加 | 不回写世界证据或基础知识快照 |
| `MatchIntent` | `actorRef/sourceRef` | 局内行动者、指令或决策规则来源 | 各 1 | 不可变 | NPC 与环境行动也必须经过该对象 |
| `MatchFact` | `intentId` | 行动意图 | 1 | 不可变 | 意图保留供审计 |
| `MatchEvaluation` | `factLedgerHash` | 冻结事实账 | 1 | 不可变 | 永久可验证 |
| `PersonalSettlement` | `resultId` | 对局结果 | 1 | 不可变 | 正史失败不修改 |
| `CandidateHistory` | `resultId/worldActorSnapshotRefs` | 同一对局结果、参与候选世界变化的局内 NPC 来源快照 | 1 / 0..* | 不可变 | 被拒绝或覆盖仍保留；当前 NPC 终局不改来源事实 |
| `PersonalSettlementReceipt` | `settlementId` | 个人结算 | 1 | 不可变 | 重试返回同一回执 |
| `CharacterSettlementEffect` | `sourceReceiptId` | 个人结算回执 | 1 | 不可变 | 结算失败恢复不重复应用 |
| `CanonEffectReceipt` | `canonDecisionId` | 正史决定 | 1 | 不可变 | 覆盖时追加失效事件 |
| `CharacterCanonEffectRecord` | `sourceReceiptId` | 正史效果回执 | 1 | 不可变 | 覆盖时追加反向效果记录 |
| `CharacterServiceReservation` | `offerId/lockedCharacterRefs` | 世界报价、角色侧锁 | 1 / 1..* | 接受前可释放，接受后冻结 | 不得换报价或换输入 |
| `WorldServiceReservation` | `offerId/characterReservationId/lockedWorldRefs` | 世界报价、角色预留、世界侧锁 | 1 / 1 / 1..* | 接受前可释放，接受后冻结 | 不得生成第二份成交 |
| `WorldServiceDecision` | `offerId/characterReservationId/worldReservationId` | 报价与双方预留 | 各 1 | 不可变 | `serviceSettlementId` 固定 |
| `ServiceTransferLine` | `decisionId/sourceAssetRef/targetSpecRef` | 服务决定、唯一来源、目标规格 | 各 1 | 不可变 | 双方效果使用同一条目编号 |
| `CharacterServiceReceipt` | `serviceSettlementId/decisionHash` | 世界服务决定 | 各 1 | 不可变 | 同一成交最多一条角色回执 |
| `CharacterServiceEffectRecord` | `receiptId/transferLineRef` | 角色服务回执、可选转移条目 | 1 / 0..1 | 不可变 | 不能脱离原成交复制资产效果 |
| `WorldServiceCompletion` | `decisionId/characterReceiptId` | 世界服务决定、角色回执 | 各 1 | 不可变 | 只完成原成交，不重新成交 |
| `WorldServiceEffectRecord` | `completionId/transferLineId` | 世界完成回执、可选转移条目 | 1 / 0..1 | 不可变 | 与角色效果核对同一条目号 |
| `CutoffSnapshot` | `sourceWorldRevisionId/eligibilitySnapshotIds` | 截止世界版本、冻结资格 | 1 / 0..* | 不可变 | 两个凌晨四点分支共用 |
| `CutoffEligibilitySnapshot` | `entitlementId/beneficiaryIdentityId + lifeVersion` | 长期封存资格、原受益身份版本 | 各 1 | 不可变 | 只在达到首次可领截止且未失效时创建 |
| `EntitlementEligibilityEvent` | `lifeTerminalDecisionId/entitlementId` | 已接受角色终局决定、受影响封存资格 | 各 1 | 不可变 | 临时失能不能创建；下一截止排除且不修改旧快照 |
| `EntitlementDecision` | `cutoffId/entitlementId` | 截止快照、长期封存资格 | 各 1 | 不可变 | 每日决定与长期资格分离 |
| `EntitlementRewardSlot` | `decisionId` | 单日发放决定 | 1，每决定恰好 5 条 | 不可变 | 按日期、节点、身份、槽位去重 |
| `EntitlementReceipt` | `decisionId/decisionHash` | 单日发放决定 | 各 1 | 不可变 | 角色奖励不得重复应用 |
| `EntitlementEffectRecord` | `receiptId/rewardSlotRef/targetIdentityId + lifeVersion/estateOperationRef` | 角色回执、奖励槽、原受益身份版本、可选旧人生遗产操作 | 1 / 1 / 1 / 0..1 | 不可变 | 截止后死亡也不得把奖励改投下一世 |
| `WorldLifeChangeDecision` | `worldAdvanceDecisionId/identityId/expectedLifeVersion` | 年度推进、目标身份版本 | 各 1 | 不可变 | 活动对局不改其冻结状态 |
| `PendingLifeChange` | `lifeChangeDecisionId/blockedByMatchId` | 人生变化决定、阻塞对局 | 各 1 | 不可变 | 对局结束后按原决定继续 |
| `LifeChangeReceipt` | `lifeChangeDecisionId/pendingRecordId` | 人生变化决定、可选待处理记录 | 1 / 0..1 | 不可变 | 同一决定只应用一次 |
| `LifeTerminalDecision` | `identityId + lifeVersion/sourceRef/rulesetVersionId` | 被判定身份版本、已提交终局来源、判定规则版本 | 各 1 | 不可变 | 仅 `PHYSICAL_DEATH` 或 `IRREVERSIBLE_IDENTITY_END`；有恢复路径时不得创建 |
| `DeathTransaction` | `identityId/lifeVersion/lifeTerminalDecisionIds/lifeChangeReceiptId/matchDeathFactRef` | 终止身份版本、全部已接受终局决定、可选年度应用回执与对局直接来源 | 1 / 1 / 1..* / 0..1 / 0..1 | 不可变 | 对局来源必须已被决定验证；年度回执必须应用已被决定验证的世界人生变化；同身份版本合并为一次终局 |
| `TerminatingIdentityReceipt` | `deathTransactionId/identityId + lifeVersion/estateReferenceSnapshotId` | 死亡事务、终止身份版本、冻结遗产引用 | 各 1 | 不可变 | 阻止终止后再发起行动或资产转移 |
| `EstateReferenceSnapshot` | `worldReferenceIds` | 终止瞬间世界资产、合同、债务、许可与位置引用 | 0..* | 不可变 | 世界后续变化不改冻结输入 |
| `GameEvent` | `causationId` | 直接原因事件或操作 | 0..1 | 不可变 | 原因记录永不删除 |
| `GameEvent` | `correlationId` | 完整流程 | 1 | 不可变 | 流程结束后仍可追踪 |

## 10. 删除、归档与失效规则

### 10.1 不允许硬删除的对象

以下对象一旦进入权威事件库就不允许硬删除：

- 已发布的世界版本，以及被接受或拒绝的候选历史与正史决定。
- 地区、连接、NPC、势力、规则、巢穴、关键物品及其版本。
- 默认历史、候选历史、正史记录、正史决定和历史惯性计划。
- 账号、轮回线、人生、知识、物品来源、装备前身和重铸记录。
- 已建立的任务报价、对局快照、意图、事实、评价和结算。
- 已接受的局外服务报价与双方预留、服务决定、转移条目和双方回执。
- 截止快照、年度月片审计、封存日奖决定、奖励槽、人生变化决定、待处理记录、角色终局决定和死亡合并事务。
- 权威事件、操作结果和因果指针。

它们只能进入 `archived`、`destroyed`、`invalidated`、`superseded`、`rejected` 或其他明确终局状态。

### 10.2 可以删除重建的对象

可以删除重建的只有：

- 世界地图、角色页、对局页和结果页读取投影。
- 搜索索引、反向索引、缓存和故事展示副本。
- 聚合快照与投影检查点。
- 尚未提交权威事件的临时计算对象。

删除这些对象后，必须能从事件、不可变快照和权威来源指针恢复。

### 10.3 禁止级联行为

- 身份死亡不能级联删除知识来源、旧对局、旧装备或封存记录。
- 正史覆盖不能级联删除旧候选、旧故事线、个人结算或亲历知识。
- 地区毁灭不能级联删除地区身份、出生地记录、连接历史或旧地图知识。
- 装备重铸不能级联删除旧装备记录、旧词条来源或参战历史。
- 投影删除不能级联修改任何产品状态。

## 11. 禁止的数据模型捷径

| 禁止做法 | 会造成的问题 | 正确模型 |
| --- | --- | --- |
| 用名称作为人物、地区、势力或装备身份 | 改名、同名和转世会串错对象 | 稳定 ID 加显示名称 |
| 把当前世界状态直接嵌入所有历史记录并持续更新 | 旧历史会被今天的状态污染 | 固定 `worldRevisionId` 和不可变快照 |
| `MatchSnapshot` 保存指向可变角色/世界行的实时引用 | 局外升级会穿透活动对局 | 复制冻结切片并保存来源版本与哈希 |
| 在 `MatchSnapshot` 顶层再复制一次两个切片的来源版本 | 两层字段可能不一致，无法判断谁是真相 | 来源只存在各自切片，顶层只引用切片并校验哈希 |
| 世界表对角色表建立级联更新外键 | 世界模块可以越权修改角色 | 类型化跨核心引用加角色决定接口 |
| 角色表直接外键更新当前正史 | 角色可以越权改写共享世界 | `CandidateHistory -> CanonDecision` |
| 只保存传说总分、关系总值或库存总量 | 无法在历史覆盖时按来源重算 | 保存来源记录，再投影总值 |
| 把同一奖励同时写成世界库存和角色背包的两个可交易实例 | 外部流入会复制物品并形成双重所有权 | 世界只登记经济增量，角色只创建一份资产实例，双方指回同一结算条目 |
| 关键物品把角色身份或背包写成保管人 | 会形成可携出、可转世或可复制的捷径 | `CustodianRef` 只允许 NPC、势力、地区或世界地点 |
| 局外交易直接同时改两边资产表 | 中途失败会造成重复所有权或重复扣款 | 双方预留、唯一 `serviceSettlementId`、角色回执、世界完成记录 |
| 覆盖正史时改写旧 `CanonRecord` | 无法证明过去发生过覆盖 | 创建新记录并用 `replacesCanonId` 串链 |
| 转世时把旧身份主键换个名字继续用 | 资产、关系和死亡会错误继承 | 新 `identityId`，轮回线只连知识 |
| `LifeTerminationRecord` 与 `DeathTransaction` 各保存一套死因 | 两边可能给出不同答案，无法判断这一世为何结束 | `LifeTerminationRecord.deathTransactionId` 指向唯一死亡事务，死因只由事务的来源事实给出 |
| 重铸时复用旧装备 ID | 无法表达销毁、前身与重新生成 | 新装备 ID 指向旧装备 ID |
| 用故事文本或页面 ID 作为事实来源 | 文案变化会改变游戏结果 | `FactSourceRef`、结算 ID 和对象哈希 |
| NPC 或环境直接向事实账写结果 | 会绕过成本、规则版本和随机审计 | 对局模块先签发系统 `MatchIntent`，再统一裁决 |
| 世界推演让 NPC 或势力直接改对象状态 | 年度结果没有知识前提、成本和裁决来源 | `WorldActionCostReservation -> WorldActionIntent -> WorldActionResolution -> WorldActionFact` |
| 把 NPC 知识保存为一个 `frozenKnowledge` 文本或总分 | 无法判断知道什么、从哪里知道、是否被反证 | 不可变证据、根事实去重和版本化信念投影 |
| 活动对局锁住共享 NPC，或把世界 NPC 变化排队到对局结束 | 玩家可用长对局冻结世界演化 | 对局冻结来源版本；世界继续生成新版本，正史接受后再做历史惯性闭合 |
| 世界或对局把昏迷、监禁、控制、重伤直接写成人生终局 | 会错误停止收益、处理遗产并生成下一世 | 只能提交来源事实，由 CharacterCore 生成或拒绝 `LifeTerminalDecision` |
| 把 `SealedEntitlement` 与每日 `EntitlementDecision` 合成一条记录 | 无法区分长期资格和某日是否已发放 | 长期资格、截止快照、每日决定、五个奖励槽分别保存 |
| 故事线只存标题、摘要和“下一章” | 模型可以凭空续写人物、物品或结局 | 保存来源事实、关联主体、开放条件、前身和真实节点入口 |
| 删除失效来源后把指针静默改接到替代对象 | 历史因果被伪造 | 保留旧指针，另建替代关系与惯性计划 |

## 12. 数据完整性约束

实现必须强制以下约束：

1. `WorldHead` 恰好指向一个已发布且通过校验的世界版本。
2. `WorldRevision.parentRevisionId` 和所有前身链不能形成环。
3. 一个稳定世界对象在同一世界版本中最多有一个有效对象版本。
4. 一个历史节点在一个世界版本中恰好有一个 `HistoricalNodeVersion`，`currentCanonId` 只保存在该版本上，稳定节点身份不得重复保存该指针。
5. `CanonRecord.replacesCanonId` 只能指向同节点旧正史，且评价必须严格升高。
6. 每条 `CanonRecord` 必须在 `defaultHistoryId` 与 `sourceCandidateId` 中恰好选择一个来源。
7. 已封存节点恰好有一个 `SealedEntitlement`；其当前正史和受益身份都不能再次移动。
8. 一个关键物品在当前世界中最多有一个有效实例和一个当前保管或位置状态；只有对局快照可以持有非权威镜像引用。
9. `KeyItemVersion.custodianRef` 只能指向 NPC、势力、地区或世界地点，数据库约束必须拒绝账号、轮回线、当世身份、角色背包和局内镜像类型。
10. 每个 `StockBatch` 恰好指向一个来源交易；只有开采交易允许直接指向一个 `ResourceDepositIdentity`，非开采交易设置 `sourceDepositId` 必须失败。
11. 世界 `StockBatch` 与角色 `CharacterAssetInstance` 或 `CharacterItemStack` 不能成为同一份可写所有权；跨核心转移必须有同一服务决定下的双方效果记录。
12. 每条 `ExternalInflowRecord` 的来源结算条目或封存槽位全局唯一，重复登记必须返回原经济增量条目。
13. 一条轮回线最多有一个当前身份；一个当世身份最多有一场活动对局。
14. `CharacterLine.currentIdentityId` 指向的身份必须属于该轮回线且状态可操作。
15. 每个 `LifeIdentity` 恰好有一个生成记录；每条终局记录恰好指向终止身份、死亡事务和遗产操作，且不得保存独立 `causeRef` 或 `nextIdentityId`。下一世真正生成后，唯一 `LifeSuccessionLink` 必须连接同一轮回线的上一世与下一世，且 `generationIndex` 恰好增加一。
16. `AccountNodeMark.currentBestAwardId` 只能移动到同账号、同节点、严格更高档且拥有真实结果来源的奖励记录。
17. 每个 `CharacterLineCreationRecord` 恰好对应一次凭证消费、一条新轮回线和一名第一世身份；三者不能被其他创建记录复用。
18. `PersonalStoryThread` 必须在轮回线拥有者和当世身份拥有者中恰好选择一个；所有个人与共享故事线都必须至少有一个真实来源和一个关联主体。
19. 跨世知识和技能知识的全部 `sourceRefs` 合计必须至少一个；`sourceFactRefs` 可以为空，但它只能是 `sourceRefs` 的子集。知识不能拥有物品、货币或社会资格。
20. 每件普通物品、装备、核心和库存批次同一时刻最多属于一个所有者或一个互斥预留，并且必须拥有可验证来源。
21. 每条货币流水必须拥有一个来源和同账户内的有序位置；余额只能由有效流水重建。
22. 每条关系变化必须指向稳定关系边和至少一个事实来源；正史绑定变化还必须指向对应正史来源。
23. 装备前身链、核心前身链、正史替换链、凭证升档链和故事线前身链不能形成环。
24. `MatchOfferSet` 必须恰好拥有三个任务；选定任务必须属于该报价，任务生成上下文版本固定。
25. `MatchSnapshot` 必须同时拥有世界切片、角色切片、选定任务、规则版本和种子引用；顶层不得保存 `sourceWorldRevisionId`、`sourceLifeIdentityId` 或 `sourceLifeVersion`。
26. 每个 `WorldMatchSlice` 恰好保存一个 `sourceWorldRevisionId`，每个 `CharacterMatchSlice` 恰好保存一个 `sourceLifeIdentityId + sourceLifeVersion`；顶层汇总哈希必须能由切片重新计算。
27. 每个 `MatchIntent` 必须拥有行动者和来源指令或规则；NPC、自动战斗、持续效果与环境事实不得绕过意图和裁决直接写入事实账。
28. 同一 `FactLedger` 中除第一条外的每条事实都必须指向序号更小的前一事实，且成本事实在同一行动的结果事实之前。
29. `PersonalSettlement` 与 `CandidateHistory` 必须引用同一结果和同一冻结事实账哈希。
30. `PersonalSettlementReceipt`、`CanonDecision` 和 `CanonEffectReceipt` 的来源哈希必须匹配原对象；每个结算或正史效果条目只能应用一次。
31. `WorldServiceDecision` 必须引用同一报价下有效的角色预留和世界预留；`offerId + serviceSettlementId` 全局唯一。
32. 同一 `serviceSettlementId` 最多存在一条 `CharacterServiceReceipt` 和一条 `WorldServiceCompletion`，并且两者必须匹配同一决定哈希。
33. 每条 `ServiceTransferLine` 恰好拥有一个方向、一个来源对象和一个目标规格；世界与角色效果必须使用同一 `serviceSettlementId + lineIndex`，不能产生两个可使用所有者。
34. 同一 `CutoffSnapshot` 的奖励分支和年度推进分支必须读取完全相同的世界版本、正史序号和资格快照，但使用不同操作编号。
35. 每条 `EntitlementDecision` 恰好指向一个截止快照和一项长期封存资格，并恰好拥有五个编号为 `0..4` 的 `EntitlementRewardSlot`。
36. 每个奖励槽最多生成一条角色奖励效果和一条世界外部流入记录；二者分别重试，不得互相回滚或触发重发。
37. 同一 `WorldLifeChangeDecision` 最多有一条 `LifeChangeReceipt`；有活动对局时必须存在一条指向该对局的 `PendingLifeChange`，没有活动对局时不得伪造待处理记录。
38. `DeathTransaction` 必须固定一个 `identityId + lifeVersion` 并引用至少一条同身份版本的已接受 `LifeTerminalDecision`；可选对局死亡事实必须是其中一条决定的来源，可选年度人生变化回执必须应用一条作为决定来源的 `WorldLifeChangeDecision`。回执本身不是第二个终局来源。同一身份版本的多个终局来源必须合并成一条事务和一条终局记录，且终局记录的 `terminatedIdentityId` 必须与事务身份一致。下一世可以延迟，但生成后只能追加一条 `LifeSuccessionLink`。
39. 跨核心引用不能配置级联更新或级联删除。
40. 投影、搜索、故事和缓存记录不得被任何权威决定读取为事实。
41. 所有当前指针移动都必须带期望版本，旧版本并发写入必须失败。
42. 每个 `HistoricalNodeVersion` 的 `nodeTier` 必须位于 `1..10`、`impact` 位于 `0..1000`，且 `impactTier` 必须严格等于 `clamp(CEIL_DIV(impact,200),1,5)`；`frozenTaskOpportunityPoolSize` 必须等于该版本实际任务机会定义数并位于 `6..12`。对局不得保存第二套重算值。
43. `SealedEntitlement.firstEligibleCutoffRealDate` 必须是资格创建时刻之后第一个严格更晚的东八区 `04:00`；更早截止创建 `CutoffEligibilitySnapshot` 必须失败。
44. 每条 `ExperienceLedgerEntry` 恰好属于一个身份版本并拥有一个真实来源。`ARCHIVED_HISTORY_ONLY` 条目不得成为 `LevelAndXpState.lastAppliedExperienceEntryId`，不得改变等级、经验余值、技能或下一世。
45. `IdentityNodeCoinExtractionRecord` 只能在该个人结算真正携出正数货币后创建；同一 `settlementReceiptId` 最多一条。重复衰减计数只能按“身份版本 + 节点”统计这些记录，不能读轮回线总数或客户端计数。
46. 每条 `CoreReplacementLine` 恰好使用一份新核心并占用一个唯一目标位；基础核心报废后必须有一条对应替换，完好核心位不得成为目标。核心替换计划、稳定槽位顺序和 `plannedQualityAttemptCount` 在重铸提交后不可修改。
47. 每件装备最多有一个有效 `EquipmentRetirementRecord`。退役不产生回收物；拆解必须引用真实服务决定，且回收物不得包含受损、报废核心或未在配方中声明的材料。装备终止后不得再次装备、交易为成品或重铸。
48. 每个 `DeathTransaction` 在遗产处理和 `LifeTerminationRecord` 之前必须恰好拥有一条匹配身份版本的 `TerminatingIdentityReceipt`；其 `EstateReferenceSnapshot` 创建后不可修改，身份进入 `TERMINATING` 后不得发起新对局、交易、服务、修复、重铸、技能解锁或自愿资产转移。
49. 成功发布的每个 `WorldAdvanceDecision` 必须恰好拥有 `monthIndex=0..11` 的十二条 `WorldMonthSliceAudit`；每条固定三十日且 `seasonIndex=FLOOR_DIV(monthIndex,3)`。缺片、重复、乱序或季节不匹配都必须阻止世界版本发布。
50. `LifeTerminalDecision` 只能由 CharacterCore 创建，必须指向同一身份版本的已提交 `MatchFact` 或已发布 `WorldLifeChangeDecision` 以及判定规则版本，且 `terminalKind` 只能是 `PHYSICAL_DEATH` 或 `IRREVERSIBLE_IDENTITY_END`。任何仍有等待、治疗、释放、解除状态或其他合法恢复路径的来源都不得产生该对象；`EntitlementEligibilityEvent` 也不得绕过它。
51. 每个可用于重铸继承的 `AffixDefinitionVersion` 必须指向一份完整 `AffixValueBudgetRuleVersion`；效果预算、正负方向、可变数值边界或好坏方向缺失时内容包不得发布。价值档只能由该版本规则重建，不能持久化一份可任意修改的手工档位。
52. 首版规则包不得存在世界铸币对象或铸币事件，年度货币核账中的 `Minted` 必须等于 `0`。历史节点与封存货币只能通过各自 `ExternalInflowRecord` 进入，不得重复记为铸币。
53. 每条 `WorldActorKnowledgeEvidence` 必须拥有一个 NPC 或势力拥有者、至少一个 `sourceRef` 和至少一个 `rootSourceFactRef`。转述证据必须拥有来源行动者、渠道与送达时刻；推断证据必须拥有推断规则版本，且 `premiseBeliefVersionRefs` 必须恰好列出全部前提信念；直接观察和转述的该字段必须为空。同一拥有者、同一传播或推断操作不得重复追加。共享任一根事实的证据必须先组成传递关联组，每组最多贡献一条有效证据，不能按多个根事实重复计数。旧推断证据不得自动进入下一次信念投影，除非当前前提按同一规则重新使该推断成立。
54. 每条 `WorldActorBeliefVersion` 必须由同一拥有者、同一命题的不可变证据重建；支持、反对与可用可信度必须位于 `0..1000`，前身链不得成环。手工修改信念分数而无证据必须失败。
55. 每个当前 `NpcVersion` 和 `FactionVersion` 必须指向一份完整且属于自身稳定身份的策略版本。策略缺候选模板、事实触发规则、硬门槛、可信度门槛、成本规则或同分规则时，世界内容版本不得发布；推断规则依赖图必须无环；势力策略还必须指向完整的观察与情报规则，且只能从真实成员、设施、控制区和传播渠道计算观察能力。每个世界行动模板必须冻结工时、成本、效用、开始/即时结果和中断规则；正工时模板还必须拥有合法完成模板与完成规则。
56. 每个已提交 `WorldActionIntent` 必须指向同类型行动者版本、对应策略版本、一个成本预留和全部必要信念版本；普通意图的行动模板必须由该策略枚举，承诺完成/中断意图的模板必须由对应 `WorldActionCommitment` 指定。每条 `WorldActionFact` 必须指向一条 `WorldActionResolution`。成本事实必须先于同一行动的结果事实，合法失败不得删除已发生成本。
57. 每个 `MatchNpcSnapshot` 必须同时拥有 `sourceNpcId + sourceNpcVersionId`、冻结知识哈希和 `MatchNpcPolicySnapshot`；后者必须冻结 `500/300` 可信度门槛、`20/100` 紧急风险加值，且 `BaseCadenceMinutes` 必须位于 `15..1440`。`MatchNpcKnowledgeOverlay` 只能引用该 NPC 在本局依法观察到、序号更早或同时可见的事实。
58. 共享世界发布同一 `sourceNpcId` 的新版本不得修改任何既有 `MatchNpcSnapshot`，也不得等待活动对局结束。正史裁决必须验证来源版本在世界切片中存在，不能要求当前 NPC 仍存活；当前世界差异只能通过正史裁决与历史惯性处理。
59. `durationMinutes > 0` 的世界行动开始裁决只能产生实际开始成本、`ACTION_STARTED` 和一个唯一 `WorldActionCommitment`，不得提前产生最终结果。每个承诺最多拥有一条 `WorldActionCommitmentClosure`；关闭必须发生在真实到期或更早的已提交中断事实时，先结算已发生成本，再释放未使用预留。跨月、跨年不得删除或提前关闭承诺。
60. 每个 `WorldActorDecisionTrigger` 必须指向真实来源和策略登记的触发规则；同一行动者、来源集合、到期时刻与规则版本只能生成一个稳定触发器。成功年度草稿中的每个到期触发器必须恰好拥有一条 `WorldActorDecisionReceipt`，且 `selectedIntentId` 与 `noActionReason` 恰好一个存在。技术失败不得留下回执。
61. 任务成功、合法替代或不可逆失败谓词只能派生 `MissionReadiness`，不得直接冻结对局。`CONCLUDE_MATCH` 只有在 `ACTIVE_MAP`、非战斗、无即时敌对效果且状态不是 `IN_PROGRESS` 时才能产生接受事实；整场终点只能按“角色终局、付费主动撤离、预声明节点决定性结局、已接受主动结算、时间耗尽”的顺序选择，同一对局最多冻结一个结果。

## 13. 物理实现建议

第一版仍采用一个事务数据库和一个权威事件库，但按拥有者分区：

```text
world streams       -> 世界聚合、世界版本与正史
character streams   -> 账号、轮回线、当世身份与资产
match streams       -> 任务报价、快照、事实账与结果
technical streams   -> operation、outbox、cutoff、recovery、checkpoint
```

实现建议：

- 为不同 ID 建立不同类型，禁止把 `RegionId`、`IdentityId` 和 `MatchId` 当作可互换字符串。
- 当前指针使用期望版本更新；前身、来源和快照指针只允许插入，不允许更新。
- 模块内部可以使用数据库外键和唯一约束；跨核心只使用类型化引用、来源哈希和应用层校验，禁止级联修改。
- 高频反向查询使用投影或索引，不为了查询方便复制第二份可写所有权。
- 事件折叠快照保存“折叠到哪个事件序号”，不能保存无法回到事件来源的独立状态。
- 备份和恢复必须同时验证当前头指针、事件最高序号、稳定 ID 唯一性和跨核心来源哈希。

## 14. 整版确认范围

主创只需要确认五项：

1. 是否采用“稳定身份与版本状态分离”，所有历史对象通过不可变前身指针连接。
2. 是否采用世界、角色、对局各自拥有数据，跨核心只存类型化来源引用而不建立可写级联外键。
3. 是否采用转世新建身份、正史覆盖新建记录、装备重铸新建实例，三者都不复用旧 ID。
4. 是否采用来源记录先于汇总值，传说、关系、库存、结算和故事均能追到事实来源。
5. 是否采用局外服务的双方预留与双方回执，以及凌晨四点长期资格、单日决定、奖励槽和待处理人生变化分离。

字段命名和物理表拆分可以在实现阶段调整，但不得改变本图规定的拥有者、指针方向、基数、可变性和历史保留规则。
