---
type: "三大核心权威逻辑伪代码"
status: "待主创整版确认"
version: "0.5-review"
updated: "2026-08-08"
authority: "game-core-system-setting.md"
companions:
  - "game-core-target-architecture.md"
  - "game-core-data-flow-diagrams.md"
  - "game-core-data-model-pointer-diagrams.md"
beads: ["Obsidian-w1s.47", "Obsidian-w1s.49", "Obsidian-w1s.50", "Obsidian-w1s.52"]
---

# 《黑曜纪元》三大核心权威逻辑伪代码（审阅版）

## 1. 文档定位

本文把已经完成的系统设定、目标架构、数据流转图和数据指向图翻译成可以直接实现和测试的逻辑伪代码。它规定：

1. 每个命令由哪个核心决定。
2. 输入必须包含什么，先检查什么。
3. 时间、随机、公式和取整怎样执行。
4. 哪些事件必须在同一次提交中写入。
5. 中途失败后从哪一步继续，哪些结果绝不能重算。
6. 每个流程完成后必须满足哪些数据规则。

本文当前仍是审阅版。标为 `BASELINE` 的规则来自主创已经确认的核心设定；标为 `PROPOSED` 的公式和参数来自整版候选，只有主创整版采用后才升级为正式实现规则；标为 `TECHNICAL` 的内容是为了保证不重复发奖、不复制资产、可重放和版本一致所必需的执行规则。

本文不允许用故事文本、页面内容、模型推断或旧 Journey 数据补充缺失事实。若版本化内容缺少必须配置，正确结果是拒绝发布该内容或拒绝开始流程，而不是在运行时临时编造。若多个现有文档给出了会改变结果的不同答案，则标为 `UNRESOLVED`；在主创选择前，不得发布依赖该规则的新规则包。

### 1.1 权威顺序

```text
主创确认的核心系统设定
> 三大核心目标架构
> 完整数据流转图
> 数据模型指向图
> 主创采用后的规则包与本权威伪代码
> OpenSpec 行为规格
> 当前程序
```

三份闭环候选只提供尚待采用的设计来源，不进入权威链。本文中的 `BASELINE` 必须能追溯到第一位的已确认设定，`PROPOSED` 只有被主创采用并写入带版本规则包后才进入上述第五位。出现冲突时，低位内容必须修改；不得通过兼容分支同时保留两种行为。

### 1.2 规则状态

| 标记 | 含义 | 实现处理 |
| --- | --- | --- |
| `BASELINE` | 已经确认的产品规则 | 不得被候选公式改写 |
| `PROPOSED` | 本轮给出的完整候选参数 | 主创采用后进入带版本规则包 |
| `TECHNICAL` | 为一致性、重试和审计固定的执行规则 | 实现必须遵守 |
| `CONTENT_REQUIRED` | 必须由节点、技能、物品、地区或规则内容显式提供 | 缺失时拒绝发布或拒绝执行，不使用隐含默认值 |
| `UNRESOLVED` | 现有规则冲突，且不同选择会改变玩法结果 | 保留明确问题与候选解法；确认前阻止相关规则包发布 |

### 1.3 目标读者与完成标准

目标读者是实现三个核心的开发人员和编写验收测试的人员。任一流程只有同时具备以下内容才算被本文覆盖：

```text
输入 + 前置检查 + 版本与锁 + 确定性随机 + 精确顺序
+ 权威写入 + 失败恢复 + 输出 + 不变量 + 可执行算例
```

## 2. DFD 全覆盖矩阵

| DFD | 权威伪代码入口 | 主要拥有者 | 本文位置 |
| --- | --- | --- | --- |
| `DFD-0` 系统上下文 | `ROUTE_EXTERNAL_REQUEST` | 技术基础 | 4.4 |
| `DFD-1` 三大核心 | `DISPATCH_TO_OWNER` | 技术基础 | 4.5 |
| `DFD-2A` 统一写入 | `EXECUTE_OWNED_COMMAND` | 技术基础 | 4.6 |
| `DFD-2B` 节点入场 | `OFFER_NODE_TASKS`、`START_HISTORICAL_MATCH` | 世界、角色、对局 | 5.2、6.2、7.1～7.2、8.1 |
| `DFD-2C` 局内行动 | `SUBMIT_MATCH_INTENT`、`ADVANCE_MATCH_TIMELINE` | 对局 | 7.3～7.10 |
| `DFD-2D` 终局结算 | `SETTLE_ENDED_MATCH` | 对局、角色、世界 | 5.9、6.6、7.12、8.2 |
| `DFD-2E` 正史覆盖 | `ARBITRATE_CANON`、`BUILD_HISTORICAL_INERTIA_PLAN` | 世界 | 5.9～5.10、8.2 |
| `DFD-2F` 凌晨四点 | `RUN_DAILY_CUTOFF` | 世界、角色、技术基础 | 5.3～5.5、6.10～6.11、8.3 |
| `DFD-2G` 死亡转世 | `CLASSIFY_LIFE_TERMINAL`、`MERGE_DEATH_SOURCES`、`TERMINATE_LIFE` | 角色、世界 | 6.11、8.4 |
| `DFD-2H1` 世界服务 | `EXECUTE_WORLD_SERVICE` | 世界、角色、技术基础 | 5.11、8.5 |
| `DFD-2H2` 成长装备 | `APPLY_EXPERIENCE`、`QUOTE_REPAIR`、`START_REFORGE` | 角色、世界、对局 | 6.3～6.8、8.5 |
| `DFD-2I` 读取故事 | `PROJECT_READ_MODEL`、`BUILD_VALIDATED_STORY` | 技术基础 | 7.12、8.6 |
| `DFD-2J` 失败恢复 | `RECOVER_NEXT_STEP`、`REBUILD_PROJECTION` | 技术基础 | 8.7 |

## 3. 三个核心的唯一外部接口

复杂算法全部留在各自模块内部。调用者只允许使用以下决定接口，不能跨越接口读取内部表后自行拼装结果。

物理实现可以让每个核心只暴露一个 `decide(command)` 入口。下列具名操作是该入口接受的命令种类，为了让伪代码可读而写成 `WorldCore.xxx`、`CharacterCore.xxx` 和 `MatchCore.xxx`；它们不是给客户端逐个调用的公开端点。认证层和客户端仍只看到目标架构规定的少量产品操作。

### 3.1 游戏世界模块

```text
WorldCore.prepareNodeEntry(request)          -> HistoricalNodeEntryContext | Rejection
WorldCore.createMatchSlice(request)          -> WorldMatchSlice | Rejection
WorldCore.arbitrateCanon(request)            -> CanonDecision | RecoverableFailure
WorldCore.advanceYear(request)               -> WorldAdvanceDecision | RecoverableFailure
WorldCore.calculateDailyEntitlements(request)-> EntitlementDecision[]
WorldCore.reserveIdentityGenesisSource(request)-> IdentityGenesisRequest | AwaitingPopulation
WorldCore.recordExternalInflow(request)       -> ExternalInflowRecord
WorldCore.recordPendingLifeChange(request)    -> PendingLifeChange
WorldCore.recordEntitlementEligibilityEvent(request) -> EntitlementEligibilityEvent
WorldCore.stopFutureEntitlements(request)     -> EntitlementEligibilityEvent
WorldCore.offerWorldService(request)          -> WorldServiceOffer | Rejection
WorldCore.acceptWorldService(request)         -> WorldServiceDecision | Rejection
WorldCore.completeWorldService(request)       -> WorldServiceCompletion
WorldCore.settleDeathEstate(request)          -> DeathEstateDecision | RecoverableFailure
```

### 3.2 游戏角色模块

```text
CharacterCore.createCharacterLine(request)     -> CharacterLine | AwaitingPopulation
CharacterCore.prepareTaskProfile(request)       -> CharacterTaskProfile | Rejection
CharacterCore.prepareMatchEntry(request)         -> CharacterMatchSlice | Rejection
CharacterCore.commitEntryLock(request)           -> EntryLockReceipt
CharacterCore.releaseEntryLock(request)          -> EntryLockReceipt
CharacterCore.applyExperience(request)           -> ExperienceDecision
CharacterCore.applyPersonalSettlement(request)   -> PersonalSettlementReceipt
CharacterCore.applyCanonEffects(request)         -> CanonEffectReceipt
CharacterCore.applyEntitlement(request)          -> EntitlementReceipt
CharacterCore.applyLifeChange(request)            -> LifeChangeReceipt
CharacterCore.startReforge(request)                -> ReforgeOperation | Rejection
CharacterCore.cancelReforge(request)               -> ReforgeOperation | Rejection
CharacterCore.completeReforge(request)             -> EquipmentInstance | RecoverableFailure
CharacterCore.retireOrDismantleEquipment(request)  -> EquipmentRetirementRecord | Rejection
CharacterCore.classifyLifeTerminal(request)         -> LifeTerminalDecision | NotTerminal
CharacterCore.mergeDeathSources(request)           -> DeathTransaction
CharacterCore.freezeTerminatingIdentity(request)   -> TerminatingIdentityReceipt
CharacterCore.terminateLife(request)              -> LifeTerminationRecord
CharacterCore.issueNextLife(request)              -> LifeIdentity | AwaitingPopulation
CharacterCore.reserveWorldService(request)        -> CharacterServiceReservation
CharacterCore.releaseReservation(request)         -> ReservationReceipt
CharacterCore.applyWorldService(request)          -> CharacterServiceReceipt
```

### 3.3 游戏对局模块

```text
MatchCore.offerTasks(request) -> MatchOfferSet | Rejection
MatchCore.start(request)      -> MatchView | Rejection
MatchCore.act(request)        -> ActionResolution | Rejection
MatchCore.tick(request)       -> MatchDecision
MatchCore.freezeResult(request)-> ImmutableMatchResult
MatchCore.readResult(matchId) -> ImmutableMatchResult
```

`readResult` 只读取已经冻结的结果。评分器、故事生成器、战斗子系统和任务谓词都不是外部可调用接口。

### 3.4 技术编排器（不拥有产品规则）

```text
CutoffCoordinator.capture(request) -> CutoffSnapshot
```

`CutoffCoordinator` 只在全局事件序号上建立不可变截止屏障，不判断谁应获奖、世界怎样推演或角色怎样入账。`CutoffSnapshot` 因而由技术基础拥有；世界模块读取它计算封存奖励和年度推演，角色模块只应用世界已经签发的奖励决定。

## 4. 共同执行基础

### 4.1 数值和单位

```text
BASELINE:
  coin、xp、life、durability、attribute、itemQuantity = 非负整数
  probability、ratio、percentage = 0..10000 基点整数
  matchTime = 非负整数分钟
  worldTime = 年、月片、日的整数索引
  hexPosition = 整数轴坐标 (q, r)

TECHNICAL:
  公式中间值允许使用任意精度整数或有理数
  每条公式只在其明确写出的最后一步取整一次
  未写明取整的公式不得发布到规则包
  不允许依赖宿主语言浮点舍入
```

共同数学函数：

```text
FUNCTION CLAMP(value, minimum, maximum):
  RETURN min(max(value, minimum), maximum)

FUNCTION FLOOR_DIV(numerator, denominator):
  REQUIRE denominator > 0
  RETURN 向负无穷取整(numerator / denominator)

FUNCTION CEIL_DIV(numerator, denominator):
  REQUIRE numerator >= 0 AND denominator > 0
  RETURN FLOOR_DIV(numerator + denominator - 1, denominator)

FUNCTION ROUND_HALF_UP(numerator, denominator):
  REQUIRE numerator >= 0 AND denominator > 0
  RETURN FLOOR_DIV(2 * numerator + denominator, 2 * denominator)

FUNCTION ROUND_HALF_AWAY_ZERO(numerator, denominator):
  REQUIRE denominator > 0
  IF numerator >= 0:
    RETURN ROUND_HALF_UP(numerator, denominator)
  RETURN -ROUND_HALF_UP(-numerator, denominator)

FUNCTION ROUND_SQRT_INT(nonNegativeInteger):
  REQUIRE nonNegativeInteger >= 0
  lower = integer floor square root of nonNegativeInteger
  // 用四倍整数平方阈值判断是否进到相邻整数，不构造半数小数。
  IF 4 * nonNegativeInteger >= 4*lower*lower + 4*lower + 1:
    RETURN lower + 1
  RETURN lower

FUNCTION MUL_DIV_FLOOR(value, multiplier, denominator):
  REQUIRE value >= 0 AND multiplier >= 0 AND denominator > 0
  RETURN FLOOR_DIV(value * multiplier, denominator)

FUNCTION MUL_DIV_CEIL(value, multiplier, denominator):
  REQUIRE value >= 0 AND multiplier >= 0 AND denominator > 0
  RETURN CEIL_DIV(value * multiplier, denominator)

FUNCTION NEXT_STRICT_04_DATE(committedAtUtc, timezone):
  REQUIRE timezone == Asia/Shanghai
  local = CONVERT_UTC_TO_FIXED_TIMEZONE(committedAtUtc, timezone)
  IF local.timeOfDay < 04:00:00:
    RETURN local.calendarDate
  RETURN local.calendarDate + 1 day
```

本文中的可执行伪代码不得再使用单参数 `ROUND(...)`、`CEIL(...)`、`FLOOR(...)` 或小数系数。所有比例统一先换成基点或明确整数分子、分母，再调用本节函数；需要指数、根号或其他无法直接表示为有理数的曲线时，只能读取带规则版本和内容哈希的定点查表。正文中的 `1.5 倍` 等自然语言仅是展示标签，对应可执行输入必须写成 `15000` 基点。任何未展开的公式不得发布到规则包。

### 4.2 稳定 ID、版本和哈希

```text
TECHNICAL:
  stableId       全局唯一且永不复用
  version        每个可写聚合严格递增
  operationId    一次外部命令或调度操作的去重编号
  causationId    直接导致本事件的事件或操作
  correlationId  一整条跨核心流程的关联编号
  rulesetVersion 本次计算使用的完整规则包版本
  inputHash      对规范化输入做的稳定哈希
  resultHash     对不可变决定或结果做的稳定哈希

FUNCTION CANONICAL_HASH(value):
  normalized = 按字段名排序、稳定 ID 排序和明确空值规则进行规范化
  RETURN SHA256(UTF8(normalized))
```

所有跨核心对象必须携带来源对象 ID、来源版本、`rulesetVersion`、`operationId` 或关联流程 ID，以及接收者需要验证的哈希。

### 4.3 确定性随机

```text
FUNCTION CREATE_SEED_REF(
  purpose,
  rulesetVersion,
  stableEntityIds,
  inputVersions,
  operationId,
  logicalAttemptOrdinal
):
  REQUIRE purpose is registered in rulesetVersion
  normalized = CANONICAL_ENCODE(
    purpose,
    rulesetVersion,
    SORT(stableEntityIds),
    SORT(inputVersions),
    operationId,
    logicalAttemptOrdinal
  )
  seedRefId = STABLE_ID("seed-ref", CANONICAL_HASH(normalized))
  IF SeedRef(seedRefId) already exists:
    REQUIRE its normalized inputs and purpose exactly match this request
    RETURN existing SeedRef(seedRefId)
  seedKeyVersion = ActiveSeedKey.version
  secretMaterial = HMAC_SHA256(SeedKey(seedKeyVersion), normalized)
  commitment = SHA256(secretMaterial)
  PERSIST SeedRef(
    seedRefId, purpose, rulesetVersion, operationId,
    logicalAttemptOrdinal, commitment, normalized inputs, seedKeyVersion
  )
  RETURN seedRef

FUNCTION DERIVE_CHILD_SEED_REF(
  parentSeedRef,
  purpose,
  normalizedInputs = [],
  logicalAttemptOrdinal = 0
):
  REQUIRE parentSeedRef exists and its commitment can be verified
  REQUIRE purpose is registered in parentSeedRef.rulesetVersion
  childOperationId = STABLE_ID(
    "child-seed",
    parentSeedRef.seedRefId,
    purpose,
    CANONICAL_HASH(normalizedInputs),
    logicalAttemptOrdinal
  )
  RETURN CREATE_SEED_REF(
    purpose = purpose,
    rulesetVersion = parentSeedRef.rulesetVersion,
    stableEntityIds = [parentSeedRef.seedRefId],
    inputVersions = [parentSeedRef.seedKeyVersion],
    operationId = childOperationId,
    logicalAttemptOrdinal = logicalAttemptOrdinal
  )

FUNCTION DRAW_INT(seedRef, purposeLabel, drawIndex, minimum, maximum):
  REQUIRE purposeLabel is registered in rulesetVersion
  REQUIRE drawIndex >= 0
  REQUIRE minimum <= maximum
  secretMaterial = HMAC_SHA256(
    SeedKey(seedRef.seedKeyVersion),
    seedRef.normalizedInputs
  )
  REQUIRE SHA256(secretMaterial) == seedRef.commitment
  bytes = HMAC_SHA256(secretMaterial, purposeLabel, drawIndex)
  RETURN UNBIASED_RANGE(bytes, minimum, maximum)

FUNCTION DRAW_BASIS_POINTS(seedRef, purposeLabel, drawIndex):
  RETURN DRAW_INT(seedRef, purposeLabel, drawIndex, 0, 9999)

FUNCTION WEIGHTED_PICK_WITHOUT_REPLACEMENT(seedRef, purposeLabel, entries, count):
  REQUIRE every entry has stableId and positive integer weight
  REQUIRE count <= number of distinct eligible entries
  ordered = SORT(entries by stableId)
  selected = []
  FOR drawIndex FROM 0 TO count - 1:
    candidates = ordered excluding selected
    totalWeight = sum candidates.weight
    ticket = DRAW_INT(seedRef, purposeLabel, drawIndex, 1, totalWeight)
    selectedEntry = first candidate whose cumulative weight >= ticket
    APPEND selectedEntry TO selected
  RETURN selected

FUNCTION WEIGHTED_PICK_ONE(seedRef, purposeLabel, drawIndex, entries):
  REQUIRE entries is non-empty and every integer weight > 0
  ordered = SORT(entries by stableId)
  totalWeight = sum ordered.weight
  ticket = DRAW_INT(seedRef, purposeLabel, drawIndex, 1, totalWeight)
  RETURN first entry whose cumulative weight >= ticket
```

随机用途标签彼此独立。某一标签少抽或多抽不能改变其他标签结果。`WORLD_MONTH_SLICE`、`WORLD_NPC_ACTION_TIE_BREAK`、`WORLD_FACTION_ACTION_TIE_BREAK`、`WORLD_ACTION_COMPLETION`、`MATCH_NPC_ACTION_TIE_BREAK` 和 `HEX_COMBAT_AI_TIE_BREAK` 必须像其他用途标签一样登记在规则包中；未登记就拒绝执行。`logicalAttemptOrdinal` 只表示规则允许的一次新抽取、新奖励槽或新算法尝试；网络、进程和存储失败使用单独的 `technicalRetryNumber`，该编号永不进入种子。刷新、断线、技术重试和恢复工作器必须复用原 `seedRef`。年度推演允许最多三个逻辑尝试，序号 `0..2` 在同一年度操作中预先固定；对某个尝试的技术重试仍得到同一结果。种子密钥轮换必须保留只读旧版本，直到所有引用该版本的权威记录超过法定保留期；缺失旧密钥属于不可继续发布的完整性故障，不能换新密钥重抽。

### 4.4 外部请求路由

```text
FUNCTION ROUTE_EXTERNAL_REQUEST(rawRequest):
  authenticated = AUTHENTICATE(rawRequest.credentials)
  IF authenticated failed:
    RETURN Rejection(AUTHENTICATION_FAILED)

  normalized = VALIDATE_AND_NORMALIZE_CONTRACT(rawRequest)
  IF normalized failed:
    RETURN Rejection(INVALID_REQUEST)

  ownerCore = OWNER_FOR_COMMAND(normalized.commandType)
  IF ownerCore NOT IN {world, character, match}:
    RETURN Rejection(NO_PRODUCT_OWNER)

  RETURN DISPATCH_TO_OWNER(ownerCore, normalized)
```

故事模型、投影器、客户端和调度器都只能成为请求来源，不能成为 `ownerCore`。

### 4.5 核心分派

```text
FUNCTION DISPATCH_TO_OWNER(ownerCore, command):
  REQUIRE command.operationId is present
  REQUIRE command.expectedVersion is present when command mutates an existing aggregate
  REQUIRE command.rulesetVersion is published and active for this operation

  SWITCH ownerCore:
    CASE world:     RETURN EXECUTE_OWNED_COMMAND(WorldCore, command)
    CASE character: RETURN EXECUTE_OWNED_COMMAND(CharacterCore, command)
    CASE match:     RETURN EXECUTE_OWNED_COMMAND(MatchCore, command)
```

### 4.6 所有权威写入的唯一入口

```text
FUNCTION EXECUTE_OWNED_COMMAND(ownerModule, command):
  existing = OperationLedger.find(command.operationId)
  IF existing exists:
    REQUIRE existing.commandType == command.commandType
    REQUIRE existing.inputHash == CANONICAL_HASH(command.normalizedInput)
    RETURN existing.firstResult

  REQUIRE OWNER_FOR_COMMAND(command.commandType) == ownerModule.name

  lockSet = ownerModule.requiredLocks(command)
  ACQUIRE lockSet IN stable global order

  TRY:
    existingAfterLock = OperationLedger.find(command.operationId)
    IF existingAfterLock exists:
      RETURN existingAfterLock.firstResult

    aggregateState = ownerModule.loadAuthoritativeState(command.aggregateId)
    IF command.expectedVersion exists
       AND aggregateState.version != command.expectedVersion:
      RETURN Rejection(VERSION_CONFLICT, currentVersion = aggregateState.version)

    decision = ownerModule.decide(aggregateState, command)

    IF decision is Rejection:
      PERSIST nonGameplayAudit(command, decision)
      RETURN decision

    REQUIRE decision.eventBatch is complete
    REQUIRE every event.ownerCore == ownerModule.name
    REQUIRE every event.operationId == command.operationId
    REQUIRE decision.resultHash == CANONICAL_HASH(decision.publicResult)
    ASSERT_OWNER_INVARIANTS(ownerModule.name, aggregateState, decision)

    ATOMIC_TRANSACTION:
      EventStore.append(decision.eventBatch, expectedStreamVersion)
      OperationLedger.insert(
        operationId = command.operationId,
        commandType = command.commandType,
        inputHash = CANONICAL_HASH(command.normalizedInput),
        firstResult = decision.publicResult,
        resultHash = decision.resultHash
      )
      Outbox.append(decision.followUpSteps)

    RETURN decision.publicResult
  FINALLY:
    RELEASE lockSet
```

禁止先写一部分事件、返回成功后再补另一部分。同一个事件批次中的成本事实必须排在结果事实之前。

### 4.7 跨核心决定验证

```text
FUNCTION VERIFY_FOREIGN_DECISION(decision, expectedProducer, expectedPurpose):
  REQUIRE decision.producerCore == expectedProducer
  REQUIRE decision.purpose == expectedPurpose
  REQUIRE decision.rulesetVersion is recognized
  REQUIRE decision.sourceVersions are immutable and resolvable
  REQUIRE decision.resultHash == CANONICAL_HASH(decision.payload)
  REQUIRE decision.signature is valid server signature
  RETURN ValidatedForeignDecision(decision)
```

接收模块只能验证并应用决定，不能重新读取产生者内部数据后修改决定内容。

### 4.8 内容发布门槛

```text
FUNCTION PUBLISH_RULE_OR_CONTENT(candidate):
  REQUIRE every formula declares integer units and final rounding
  REQUIRE every probability is integer basis points
  REQUIRE every random draw has stable purposeLabel
  REQUIRE every item use declares target, range, costTiming, effect, failureBehavior
  REQUIRE every state declares source, target, strength, durationUnit,
          stackingRule, resistanceChannel, removalRule, persistence
  REQUIRE every mission declares success, alternative, failure predicates,
          failure consequences and evaluation evidence
  REQUIRE every S-enabled node has at least one mechanically reachable S path
  REQUIRE every cross-object reference resolves to a stable ID and allowed type

  IF any requirement fails:
    RETURN Rejection(CONTENT_INCOMPLETE, missingFields)

  PERSIST immutable content version
  RETURN PublishedVersion
```

## 5. 游戏世界核心伪代码

游戏世界拥有唯一共享世界、不可变世界版本、地区与连接、人口与 NPC、势力、世界规则、巢穴、资源库存、关键物品、历史节点、当前正史、封存资格和世界服务。角色或对局只能提交事实与请求，不能直接移动世界指针。

### 5.1 世界头、写入屏障与读取规则

```text
FUNCTION READ_CURRENT_WORLD():
  revision = WorldRevision.load(WorldHead.currentRevisionId)
  REQUIRE revision.status == PUBLISHED
  RETURN revision

FUNCTION PUBLISH_WORLD_REVISION(draft, expectedHeadRevisionId, operationId):
  REQUIRE VALIDATE_WORLD_DRAFT(draft) == valid
  ACQUIRE WorldHead lock
  REQUIRE WorldHead.currentRevisionId == expectedHeadRevisionId

  ATOMIC_TRANSACTION:
    persist immutable draft as PUBLISHED WorldRevision
    WorldHead.currentRevisionId = draft.worldRevisionId
    WorldHead.version += 1
    append GameEvent(
      type = WorldRevisionPublished,
      operationId,
      previousRevisionId = expectedHeadRevisionId,
      publishedRevisionId = draft.worldRevisionId
    )

  RETURN draft.worldRevisionId
```

`BASELINE`：活动对局永远读取入场时的世界切片，不随 `WorldHead` 移动。新对局和局外世界服务读取最新已发布世界版本。

`PROPOSED`：凌晨四点建立年度截止屏障后，世界写入采用“先年度、后排队写入”的单序列方案：

```text
FUNCTION ACCEPT_WORLD_MUTATION_DURING_ANNUAL_BARRIER(command):
  IF no annual barrier:
    RETURN execute command normally

  PERSIST QueuedWorldMutation(
    acceptedSequence = NEXT_WORLD_SEQUENCE(),
    originalCommand = command,
    sourceRevisionId = barrier.cutoffWorldRevisionId
  )
  RETURN PendingWorldDecision(queueId)

FUNCTION RELEASE_ANNUAL_BARRIER(newAnnualRevisionId):
  FOR queuedMutation IN acceptedSequence ascending:
    revalidate queuedMutation against current WorldHead
    IF still legal:
      execute with original operationId and new expected version
    ELSE:
      persist explicit RejectedAfterAnnualAdvance reason
      release reservations or run the declared compensation
```

这使年度推演只读取截止事实，又不会把截止后的交易或正史变化偷偷合并进上一年。该并发策略仍为 `PROPOSED`，主创未采用前，年度推进实现不得自行选择“长时间锁库”或“静默重算”。

### 5.2 节点入口与世界切片

```text
FUNCTION PREPARE_NODE_ENTRY(nodeId, sourceWorldRevisionId, operationId):
  world = WorldRevision.load(sourceWorldRevisionId)
  nodeVersion = world.resolveCurrentNodeVersion(nodeId)

  REQUIRE world.status == PUBLISHED
  REQUIRE nodeVersion.entryState == OPEN
  REQUIRE nodeVersion.sealedAtSequence == null
  REQUIRE nodeVersion.defaultHistoryId resolves
  REQUIRE nodeVersion.currentCanonId resolves
  REQUIRE nodeVersion.frozenTaskOpportunityPoolSize IN 6..12
  REQUIRE nodeVersion.taskOpportunityPool.count ==
          nodeVersion.frozenTaskOpportunityPoolSize
  REQUIRE every task opportunity is legal and distinct
  REQUIRE nodeVersion.defaultHeroCombatPower > 0
  REQUIRE nodeVersion.defaultHeroLevel >= 1
  REQUIRE nodeVersion.maxGrade is declared
  REQUIRE nodeVersion.ARepeatableRewardTemplateId resolves

  RETURN signed HistoricalNodeEntryContext(
    nodeId,
    nodeVersionId,
    sourceWorldRevisionId,
    defaultHistoryId,
    currentCanonId,
    defaultHeroCombatPower,
    defaultHeroLevel,
    nodeTier = nodeVersion.nodeTier,
    impact = nodeVersion.impact,
    impactTier = nodeVersion.impactTier,
    frozenTaskOpportunityPoolSize = nodeVersion.frozenTaskOpportunityPoolSize,
    maxEntryPower = FLOOR_DIV(defaultHeroCombatPower * 15000, 10000),
    taskOpportunityPoolVersion,
    scoringTableVersion,
    ordinaryResourceBudgetVersion,
    localRuleRefs,
    storyThreadEntryRefs,
    expiresWhen = nodeVersion changes or closes
  )
```

```text
FUNCTION CREATE_MATCH_SLICE(entryContext, signedCharacterEntry, selectedTaskId):
  VERIFY_FOREIGN_DECISION(signedCharacterEntry, character, MATCH_ENTRY)
  REQUIRE selectedTaskId belongs to persisted offer for this identity and node version

  IF signedCharacterEntry.entryCombatPower > entryContext.maxEntryPower:
    RETURN Rejection(
      code = ENTRY_POWER_EXCEEDED,
      currentPower = signedCharacterEntry.entryCombatPower,
      maxEntryPower = entryContext.maxEntryPower,
      entryLockId = signedCharacterEntry.entryLockId,
      retry = UNEQUIP_OUT_OF_MATCH_AND_RESUBMIT_SAME_OFFER
    )

  worldSlice = immutable copy of only match-relevant data:
    geography and connection refs
    NPC/faction/rule/key-item snapshots
    default and current-canon facts needed by this node
    mission/scoring/resource/story contracts

  worldSlice.sourceWorldRevisionId = entryContext.sourceWorldRevisionId
  worldSlice.sliceHash = CANONICAL_HASH(worldSlice)
  RETURN signed WorldMatchSlice(worldSlice)
```

`BASELINE`：入口任务池由世界事件和默认历史生成，但任务抽取不读取角色当前属性、装备或战斗力。世界切片只复制关键物品镜像；它不转移关键物品所有权。`ENTRY_POWER_EXCEEDED` 必须在创建 `WorldMatchSlice` 前返回；编排层释放 `entryLockId`，不扣资源、不自动卸装、不改变或重抽原三任务。玩家只能在局外主动降低装备后重新提交同一报价。

### 5.3 凌晨四点截止快照（技术基础）

```text
FUNCTION CAPTURE_DAILY_CUTOFF(realDate, schedulerObservedAt, operationId):
  REQUIRE schedulerObservedAt >= realDate 04:00:00 Asia/Shanghai

  ACQUIRE cutoff lock for realDate
  IF CutoffSnapshot(realDate) exists:
    RETURN existing snapshot

  cutoffSequence = EventStore.lastCommittedSequenceAtOrBefore(
    realDate 04:00:00 Asia/Shanghai
  )
  worldRevisionId = WorldHead.currentRevisionId at cutoffSequence
  acceptedCanonSequence = greatest committed canon event sequence <= cutoffSequence
  entitlementSequence = greatest committed entitlement event sequence <= cutoffSequence

  eligibility = all SealedEntitlement versions effective at cutoffSequence
    whose firstEligibleCutoffRealDate <= realDate
  exclusion = all EntitlementEligibilityEvent versions effective at cutoffSequence
  frozenEligibility = eligibility excluding matching exclusion by
    beneficiaryIdentityId + beneficiaryLifeVersion
  eligibilitySnapshots = materialize frozenEligibility in entitlementId order

  ATOMIC_TRANSACTION:
    persist immutable eligibilitySnapshots
    persist immutable CutoffSnapshot(
      cutoffId = STABLE_ID("cutoff", realDate, "04:00:00+08:00"),
      operationId,
      realDate,
      cutoffSequence,
      worldRevisionId,
      acceptedCanonSequence,
      entitlementSequence,
      rulesetVersion,
      eligibilitySnapshotIds = eligibilitySnapshots.ids
    )

  RETURN CutoffSnapshot
```

`TECHNICAL`：同一物理时刻的封存、死亡与截止不比较服务器墙钟的小数，而比较已经提交的全局事件序号。序号不大于 `cutoffSequence` 的事件进入当天快照；更晚提交的事件从下一天生效。长期资格还必须满足 `firstEligibleCutoffRealDate <= realDate`：该字段在封存提交时固定为“提交时刻之后严格遇到的第一个东八区 04:00 所属日期”。因此 03:55 封存可在五分钟后的 04:00 首次领取；恰好 04:00:00 才提交的封存从次日 04:00 首次领取。截止建立失败可无限技术重试，但相同 `operationId` 和截止时间只能生成一个快照。

虽然本节放在世界循环旁便于阅读，执行者是 `CutoffCoordinator`，不是 `WorldCore`。截止对象不拥有任何产品规则。

### 5.4 每日封存奖励决定

```text
FUNCTION CALCULATE_DAILY_ENTITLEMENTS(cutoffSnapshot, operationId):
  decisions = []

  FOR eligibility IN cutoffSnapshot.eligibility sorted by entitlementId:
    decisionId = STABLE_ID(
      cutoffSnapshot.cutoffId,
      eligibility.entitlementId,
      "daily-entitlement"
    )
    IF EntitlementDecision(decisionId) exists:
      APPEND existing decision TO decisions
      CONTINUE

    entitlement = SealedEntitlement.load(eligibility.entitlementId)
    template = ARepeatableRewardTemplate.load(entitlement.templateVersionId)

    REQUIRE entitlement.nodeSealedByCanonGrade == S
    REQUIRE template excludes key, unique and story-bound items

    slots = []
    FOR slotIndex FROM 0 TO 4:
      slotKey = HASH(
        cutoffSnapshot.realDate,
        entitlement.entitlementId,
        entitlement.beneficiaryIdentityId,
        entitlement.beneficiaryLifeVersion,
        slotIndex
      )
      seedRef = CREATE_SEED_REF(
        SEALED_REWARD_SLOT,
        cutoffSnapshot.rulesetVersion,
        [entitlement.nodeId, entitlement.beneficiaryIdentityId,
         entitlement.templateVersionId],
        [entitlement.version, template.version],
        operationId,
        logicalAttemptOrdinal = slotIndex
      )

      slot = MATERIALIZE_A_REWARD(template, seedRef)
      REQUIRE slot contains coin, xp, equipment result and ordinary item/material result
      REQUIRE slot contains no legend, key item, unique item or story-bound item
      APPEND slot

    decision = immutable EntitlementDecision(
      decisionId,
      cutoffId = cutoffSnapshot.cutoffId,
      entitlementId = entitlement.entitlementId,
      beneficiaryIdentityId = entitlement.beneficiaryIdentityId,
      beneficiaryLifeVersion = entitlement.beneficiaryLifeVersion,
      slots exactly 5
    )
    ATOMIC_TRANSACTION:
      persist five immutable EntitlementRewardSlot rows
      persist decision
    APPEND decision TO decisions

  RETURN decisions
```

`PROPOSED` 的 A 级冻结模板数值。`NodeTier` 是节点风险阶位 `1..10`；`Impact` 是世界在节点生成时冻结的影响值 `0..1000`，等于该单位的 `MajorImpact`，普通节点则使用同量纲的地区影响值；`ImpactTier = CLAMP(CEIL_DIV(Impact, 200), 1, 5)` 只供地图和任务结构使用。三者都保存在 `HistoricalNodeVersion`，奖励流程只读、不重算：

```text
ACoin = ROUND_HALF_UP(
  100 * NodeTier^3 * (7500 + 5 * Impact),
  10000
)

AXP = 25 + 15 * NodeTier^2 + FLOOR_DIV(Impact, 2)

EquipmentPoints = ROUND_HALF_UP(
  20 * NodeTier^2 * (7500 + 5 * Impact),
  10000
)

ItemPoints = ROUND_HALF_UP(
  30 * NodeTier^2 * (7500 + 5 * Impact),
  10000
)
```

奇数影响值验算：`NodeTier=7, Impact=721` 时，`FLOOR_DIV(721, 2)=360`，所以 `AXP = 25 + 15*49 + 360 = 1120`；不得按四舍五入算成 `1121`。

每个槽位都使用同一冻结数额，但装备和普通物品分别独立抽取。角色应用成功、世界外部流入登记失败时只恢复后者；仓库暂时无法接收时保留已经抽定的槽位，不重抽。

### 5.5 年度推进

```text
FUNCTION ADVANCE_YEAR(cutoffSnapshot, operationId, maxLogicalAttempts):
  REQUIRE maxLogicalAttempts == 3
  source = WorldRevision.load(cutoffSnapshot.worldRevisionId)
  REQUIRE source.status == PUBLISHED
  targetYear = source.worldYear + 1
  ACQUIRE annual barrier for targetYear

  FOR logicalAttemptOrdinal FROM 0 TO maxLogicalAttempts - 1:
    seedRef = CREATE_SEED_REF(
      WORLD_ANNUAL_ADVANCE,
      cutoffSnapshot.rulesetVersion,
      [source.worldRevisionId, targetYear],
      [source.version, cutoffSnapshot.acceptedCanonSequence],
      operationId,
      logicalAttemptOrdinal
    )

    TRY:
      draft = CLONE_AS_DRAFT(source, targetYear)
      APPLY_CANON_EFFECTS_THROUGH(draft, cutoffSnapshot.acceptedCanonSequence)
      SIMULATE_TWELVE_MONTH_SLICES(draft, seedRef)
      GENERATE_EXACTLY_FOUR_SEASONAL_SIEGES(draft, seedRef)
      GENERATE_CLEANUP_AND_REGIONAL_EVENTS(draft, seedRef)
      GENERATE_HISTORICAL_NODES(draft, seedRef)
      UPDATE_WORLD_STORY_THREADS(draft)
      REQUIRE VALIDATE_WORLD_DRAFT(draft) == valid
      newRevisionId = PUBLISH_WORLD_REVISION(
        draft, cutoffSnapshot.worldRevisionId, operationId
      )
      RELEASE_ANNUAL_BARRIER(newRevisionId)
      RETURN WorldAdvanceDecision(SUCCEEDED, newRevisionId)
    CATCH deterministic validation failure AS failure:
      persist attempt failure with inputHash and seed commitment

  RELEASE barrier without moving WorldHead
  replay queued mutations against unchanged head
  RETURN WorldAdvanceDecision(FAILED_AFTER_THREE_ATTEMPTS, source.worldRevisionId)
```

`BASELINE`：每天最多推进一个完整游戏年；三次逻辑尝试均失败时年份不变，没有半个新世界。奖励分支已经成功的结果不回滚。

`PROPOSED`：一年内部使用十二个三十日月片。年度率不能在每月重复使用十二次，统一换为带余数的月分摊：

```text
FUNCTION APPORTION_ANNUAL_RATE(
  annualRateBp, monthIndex, stableObjectId, targetYear, ratePurpose):
  REQUIRE monthIndex IN 0..11
  // 12 个月的分子和恰好等于 annualRateBp；不使用复合根号或浮点。
  base = FLOOR_DIV(annualRateBp, 12)
  extraCount = annualRateBp MOD 12
  offset = stable hash(stableObjectId, targetYear, ratePurpose) MOD 12
  rank = (monthIndex - offset + 12) MOD 12
  RETURN base + (rank < extraCount ? 1 : 0)
```

该方案保持全年名义率不被放大，但尚待主创整版采用。

```text
FUNCTION SIMULATE_TWELVE_MONTH_SLICES(draft, annualSeedRef):
  REQUIRE draft contains no applied month slice for targetYear

  FOR monthIndex FROM 0 TO 11:
    seasonIndex = FLOOR_DIV(monthIndex, 3)
    // 0..2 春、3..5 夏、6..8 秋、9..11 冬。
    monthSeedRef = DERIVE_CHILD_SEED_REF(
      annualSeedRef,
      purpose = WORLD_MONTH_SLICE,
      logicalAttemptOrdinal = monthIndex
    )
    SIMULATE_MONTH(draft, monthIndex, seasonIndex, monthSeedRef)
    append immutable month audit entry to draft

  REQUIRE draft has exactly 12 ordered month audit entries
  REQUIRE each seasonIndex IN 0..3 owns exactly 3 consecutive month slices
  RETURN draft
```

十二个月片只存在于尚未发布的年度草稿中；任一月失败都会丢弃整份草稿。四季攻城窗口读取上述固定映射，不能把十二个月重新随机分配到季节。

### 5.6 月片人口、经济、NPC 与势力

```text
FUNCTION SIMULATE_MONTH(draft, monthIndex, seasonIndex, seedRef):
  REQUIRE monthIndex IN 0..11
  REQUIRE seasonIndex == FLOOR_DIV(monthIndex, 3)
  APPLY_DUE_CONSTRUCTION_AND_RULE_EXPIRY(draft, monthIndex)

  FOR region IN draft.openRegions stable order:
    needs = CALCULATE_REGION_NEEDS(region)
    populationDelta = SIMULATE_POPULATION(region, needs, monthIndex, seedRef)
    resourceDelta = SIMULATE_RESOURCES(region, monthIndex, seedRef)
    productionDelta = SIMULATE_PRODUCTION(region, resourceDelta)
    transportDelta = SIMULATE_TRANSPORT(region, draft.connections, seedRef)
    marketDelta = SETTLE_MARKET(region, productionDelta, transportDelta)

    VALIDATE populationDelta, resourceDelta, productionDelta,
             transportDelta and marketDelta against source stock and capacity
    APPLY those validated deltas to draft

  // 全部地区本月经济状态先成立；跨地区势力和 NPC 随后进入一个全局队列，
  // 防止同一行动按地区重复执行，也防止先遍历的地区读取到不完整月状态。
  worldActorFacts = RESOLVE_WORLD_ACTOR_ACTIONS(
    draft, monthIndex, seedRef
  )

  RESOLVE_GEOGRAPHY_AND_WORLD_RULES(draft)
  SIMULATE_LAIR_ECOLOGY(draft, monthIndex, seedRef)
  APPEND month audit ledger
```

`PROPOSED`：世界侧 NPC 与势力共享以下证据结构，但不共享一个万能知识总分：

```text
WorldActorKnowledgeEvidence:
  evidenceId
  ownerActorRef = NpcIdentity | FactionIdentity
  propositionKey
  polarity = SUPPORT | OPPOSE
  acquisitionKind = DIRECT_OBSERVATION | REPORTED | INFERRED
  sourceRefs 1..*
  rootSourceFactRefs 1..*
  acquiredAtWorldMinute
  sourceActorRef 0..1
  channelRef 0..1
  inferenceRuleVersionId 0..1
  premiseBeliefVersionRefs 0..*  // INFERRED 恰好等于全部前提；其他类型为空
  confidence 0..1000
  validityMinutes 0..1       // 空值表示该事实不会只因时间经过而陈旧

WorldActorBeliefVersion:
  beliefVersionId, ownerActorRef, propositionKey
  supportConfidence 0..1000
  oppositionConfidence 0..1000
  usableConfidence 0..1000
  evidenceRefs 1..*
  calculatedAtWorldMinute
  previousBeliefVersionId 0..1

NpcPolicyVersion:
  policyVersionId, npcId, previousPolicyVersionId 0..1
  candidateActionTemplateRefs 1..*
  decisionTriggerRuleVersionRefs 1..*
  inferenceRuleVersionRefs 0..* with an acyclic dependency graph
  hardPreconditionRefs, forbiddenPredicateRefs
  goalRefs and goalWeights
  obligationRefs, relationshipRules, riskPreference
  ordinaryUtilityThreshold = 0
  minimumPremiseConfidence = 500
  emergencyMinimumPremiseConfidence = 300
  emergencyRiskSurcharge = 200
  actionBudgetRuleVersionId, tieBreakRuleVersionId

FactionPolicyVersion:
  policyVersionId, factionId, previousPolicyVersionId 0..1
  candidateActionTemplateRefs 1..*
  decisionTriggerRuleVersionRefs 1..*
  inferenceRuleVersionRefs 0..* with an acyclic dependency graph
  governanceProcedureRef, authorityThresholds, quorumRules
  hardBudgetAndRouteGates
  observationAndIntelligenceRuleVersionId
  strategicGoalRefs and weights
  ordinaryUtilityThreshold = 0
  minimumPremiseConfidence = 500
  emergencyMinimumPremiseConfidence = 300
  emergencyRiskSurcharge = 200
  tieBreakRuleVersionId

WorldActionTemplateVersion:
  actionTemplateId, actorKind = NPC | FACTION
  requiredBeliefPredicates, hardPreconditions, forbiddenPredicates
  utilityInputRuleVersionId
  durationRuleVersionId                 // 结果冻结为整数 durationMinutes >= 0
  startCostRuleVersionId, elapsedCostRuleVersionId
  instantOrStartOutcomeRuleVersionId
  completionActionTemplateId 0..1       // durationMinutes > 0 时必须存在
  interruptionPredicateRefs 0..*
  completionOutcomeRuleVersionId 0..1
  observableStartFactDefinitions

WorldActorDecisionTrigger:
  decisionTriggerId, actorRef, dueAtWorldMinute
  triggerKind
  sourceRefs 1..*
  createdByRuleVersionId

WorldActorDecisionReceipt:
  receiptId, decisionTriggerId
  selectedIntentId 0..1
  noActionReason 0..1
  processedAtWorldMinute
  // selectedIntentId 与 noActionReason 恰好一个存在。

WorldActionCommitment:
  commitmentId
  startIntentId + startResolutionId
  actorRef
  reservationId
  completionActionTemplateId
  startedAtWorldMinute
  dueAtWorldMinute
  sourcePolicyVersionId
  sourceSeedRef

WorldActionCommitmentClosure:
  closureId, commitmentId, completionIntentId
  closedAtWorldMinute
  outcome = COMPLETED | INTERRUPTED | ACTOR_TERMINATED | SOURCE_INVALIDATED
```

`NpcPolicyVersion` 与 `FactionPolicyVersion` 都归 WorldCore。策略只规定“能枚举哪些候选、哪些条件是硬门槛、怎样评分”；它不能直接写世界事实。策略版本缺少候选模板、知识门槛、成本定义或同分规则时，NPC 或势力内容包不得发布。

`WorldActorDecisionTrigger` 只能由真实来源事实加策略中登记的触发规则创建；同一行动者、来源集合、到期时刻与规则版本生成同一个稳定 `decisionTriggerId`。它不是周期性免费行动券。每个触发器最终恰好对应一条 `WorldActorDecisionReceipt`：要么指向选中行动的意图，要么保存无合法行动的原因；技术失败不写回执并让整个年度草稿尝试重放。

```text
FUNCTION EVIDENCE_FRESHNESS(evidence, decisionWorldMinute):
  REQUIRE decisionWorldMinute >= evidence.acquiredAtWorldMinute
  IF evidence.validityMinutes is null:
    RETURN 1000
  REQUIRE evidence.validityMinutes > 0
  age = decisionWorldMinute - evidence.acquiredAtWorldMinute
  IF age >= evidence.validityMinutes:
    RETURN 0
  RETURN FLOOR_DIV(
    (evidence.validityMinutes - age) * 1000,
    evidence.validityMinutes
  )

FUNCTION CALCULATE_WORLD_KNOWLEDGE_CONFIDENCE(kind, inputs):
  // 所有输入均为 0..1000；只在最后一步取整。
  IF kind == DIRECT_OBSERVATION:
    RETURN ROUND_HALF_UP(
      inputs.visibility * inputs.clarity * inputs.perception,
      1000 * 1000
    )

  IF kind == REPORTED:
    RETURN ROUND_HALF_UP(
      inputs.sourceConfidence * inputs.senderReliability *
      inputs.channelReliability * inputs.freshness,
      1000 * 1000 * 1000
    )

  IF kind == INFERRED:
    REQUIRE inputs.premiseConfidences is non-empty
    RETURN ROUND_HALF_UP(
      minimum(inputs.premiseConfidences) * inputs.inferenceRuleReliability,
      1000
    )

  RETURN Rejection(CONTENT_INCOMPLETE)

FUNCTION CALCULATE_FACTION_OBSERVATION_CAPABILITY(
  factionVersion, observationRuleVersionId):
  rule = load immutable FactionObservationRuleVersion(observationRuleVersionId)
  REQUIRE every normalized source input and disruption input IN 0..1000
  // 第一版默认权重；特殊势力可用版本化局部规则替换整张表，不能只改一项。
  IF rule.localWeightTable is absent:
    weights = {
      MemberObserverCoverage = 3000,
      IntelligenceFacilityCoverage = 2500,
      ControlledAreaAccess = 2000,
      RealChannelCoverage = 2500,
      IntelligenceDisruption = 2000
    }
  ELSE:
    REQUIRE localWeightTable declares all five integer weights as one version
    weights = rule.localWeightTable
  REQUIRE four positive weights sum to 10000
  REQUIRE weights.IntelligenceDisruption IN 0..10000
  numerator =
    weights.MemberObserverCoverage * factionVersion.MemberObserverCoverage +
    weights.IntelligenceFacilityCoverage * factionVersion.IntelligenceFacilityCoverage +
    weights.ControlledAreaAccess * factionVersion.ControlledAreaAccess +
    weights.RealChannelCoverage * factionVersion.RealChannelCoverage -
    weights.IntelligenceDisruption * factionVersion.IntelligenceDisruption
  RETURN CLAMP(ROUND_HALF_AWAY_ZERO(numerator, 10000), 0, 1000)

FUNCTION COMBINE_INDEPENDENT_CONFIDENCE(evidenceRows, decisionWorldMinute):
  // 同一根事实经多人转述仍只算一个来源，防止谣言循环刷高可信度。
  IF evidenceRows is empty:
    RETURN 0
  components = connected components of evidenceRows where two rows are linked
               when their rootSourceFactRefs overlap directly or transitively
  unique = []
  FOR component IN components:
    keep the row with highest ROUND_HALF_UP(
      row.confidence * EVIDENCE_FRESHNESS(row, decisionWorldMinute), 1000
    ), tie by lowest evidenceId
    APPEND that row TO unique
  combined = 0
  FOR row IN unique ORDER BY minimum(rootSourceFactRefs), evidenceId:
    effective = ROUND_HALF_UP(
      row.confidence * EVIDENCE_FRESHNESS(row, decisionWorldMinute),
      1000
    )
    combined = combined + ROUND_HALF_UP((1000 - combined) * effective, 1000)
  RETURN CLAMP(combined, 0, 1000)

FUNCTION REBUILD_WORLD_ACTOR_BELIEF(
  draft, actorRef, propositionKey, decisionWorldMinute,
  activeInferenceEvidenceIds = []):
  evidence = immutable draft evidence rows for actorRef + propositionKey
             WHERE acquisitionKind != INFERRED
                OR evidenceId IN activeInferenceEvidenceIds
  REQUIRE evidence.count >= 1
  support = COMBINE_INDEPENDENT_CONFIDENCE(
    evidence FILTER polarity == SUPPORT,
    decisionWorldMinute
  )
  opposition = COMBINE_INDEPENDENT_CONFIDENCE(
    evidence FILTER polarity == OPPOSE,
    decisionWorldMinute
  )
  usable = CLAMP(support - opposition, 0, 1000)
  projected = WorldActorBeliefVersion(
    actorRef, propositionKey, support, opposition, usable,
    evidenceRefs = evidence.ids,
    calculatedAtWorldMinute = decisionWorldMinute,
    previousBeliefVersionId = current belief version OPTIONAL
  )
  IF current belief version has the same support, opposition, usable
     and evidenceRefs:
    RETURN current belief version
  APPEND projected as immutable draft belief version
  RETURN projected

FUNCTION UPDATE_WORLD_ACTOR_KNOWLEDGE(draft, actorRef, decisionWorldMinute):
  // 只读取该时刻以前、该行动者通过真实感知或传播渠道能够取得的事实。
  actorVersion = current draft NpcVersion or FactionVersion for actorRef
                 at decisionWorldMinute
  // 每次决定都从直接观察与转述根证据重建；旧推断仅供审计，不能自行续命。
  workingBeliefs = empty map by propositionKey
  directFacts = FIND_OBSERVABLE_WORLD_FACTS(
    draft, actorRef, upToWorldMinute = decisionWorldMinute
  )
  deliveredReports = FIND_DELIVERED_REPORTS(
    draft, actorRef, deliveredByWorldMinute = decisionWorldMinute
  )
  policy = policy version referenced by actorVersion
  perceptionScore = actorRef is NPC
    ? actorVersion.perception
    : CALCULATE_FACTION_OBSERVATION_CAPABILITY(
        actorVersion, policy.observationAndIntelligenceRuleVersionId
      )
  REQUIRE perceptionScore IN 0..1000

  FOR observation IN PROJECT_LEGAL_OBSERVATIONS(directFacts, actorRef)
      stable chronological order:
    confidence = CALCULATE_WORLD_KNOWLEDGE_CONFIDENCE(
      DIRECT_OBSERVATION,
      {
        visibility = observation.visibility,
        clarity = observation.clarity,
        perception = perceptionScore
      }
    )
    APPEND immutable WorldActorKnowledgeEvidence exactly once by
      actorRef + observation.factId + observation.propositionKey with:
      propositionKey = observation.propositionKey,
      polarity = observation.polarity,
      acquisitionKind = DIRECT_OBSERVATION,
      sourceRefs = [observation.factId],
      rootSourceFactRefs = observation.rootSourceFactRefs or [observation.factId],
      premiseBeliefVersionRefs = [],
      acquiredAtWorldMinute = observation.observedAtWorldMinute,
      confidence,
      validityMinutes = observation.validityMinutes

  FOR report IN deliveredReports stable delivery order:
    REQUIRE report has sender, route or channel, sentAt and deliveredAt
    confidence = CALCULATE_WORLD_KNOWLEDGE_CONFIDENCE(
      REPORTED,
      {
        sourceConfidence = report.sourceConfidence,
        senderReliability = report.senderReliability,
        channelReliability = report.channelReliability,
        freshness = report.freshnessAtDelivery
      }
    )
    REQUIRE report.rootSourceFactRefs is non-empty
    APPEND immutable WorldActorKnowledgeEvidence exactly once by
      actorRef + report.id + report.propositionKey with:
      propositionKey = report.propositionKey,
      polarity = report.polarity,
      acquisitionKind = REPORTED,
      sourceRefs = [report.id] + report.sourceEvidenceRefs,
      rootSourceFactRefs = report.rootSourceFactRefs,
      premiseBeliefVersionRefs = [],
      acquiredAtWorldMinute = report.deliveredAt,
      sourceActorRef = report.senderActorRef,
      channelRef = report.channelRef,
      confidence,
      validityMinutes = report.validityMinutes

  // 先把直接观察、转述和随时间衰减的旧证据重建，再做推断。
  baseKeys = proposition keys referenced by current policy candidates
             UNION all proposition keys with DIRECT_OBSERVATION or REPORTED
                   evidence owned by actorRef
  rebuilt = []
  FOR propositionKey IN baseKeys stable order:
    IF actor has at least one DIRECT_OBSERVATION or REPORTED evidence row
       for propositionKey:
      rebuiltBelief = REBUILD_WORLD_ACTOR_BELIEF(
        draft, actorRef, propositionKey, decisionWorldMinute,
        activeInferenceEvidenceIds = []
      )
      workingBeliefs[propositionKey] = rebuiltBelief
      APPEND rebuiltBelief TO rebuilt

  REQUIRE policy inference-rule dependency graph is acyclic
  FOR inferenceRule IN policy legal inference rules topological stable order:
    IF every premise exists in workingBeliefs:
      confidence = CALCULATE_WORLD_KNOWLEDGE_CONFIDENCE(
        INFERRED,
        {
          premiseConfidences = workingBeliefs' premise usableConfidence values,
          inferenceRuleReliability = inferenceRule.reliability
        }
      )
      premiseVersions = workingBeliefs values for the rule's premises
      IF confidence == 0:
        CONTINUE
      inferredEvidence = GET_OR_APPEND immutable WorldActorKnowledgeEvidence by
        idempotency key actorRef + inferenceRule.id + premiseVersions.ids with:
        propositionKey = inferenceRule.conclusionPropositionKey,
        polarity = inferenceRule.conclusionPolarity,
        acquisitionKind = INFERRED,
        sourceRefs = premiseVersions.ids,
        premiseBeliefVersionRefs = premiseVersions.ids,
        rootSourceFactRefs = UNION premiseVersions' evidence rootSourceFactRefs,
        acquiredAtWorldMinute = decisionWorldMinute,
        inferenceRuleVersionId = inferenceRule.versionId,
        confidence,
        validityMinutes = inferenceRule.validityMinutes
      APPEND inferredEvidence.evidenceId TO
        activeInferenceEvidenceIdsByProposition[
          inferenceRule.conclusionPropositionKey
        ]
      rebuiltBelief = REBUILD_WORLD_ACTOR_BELIEF(
        draft,
        actorRef,
        inferenceRule.conclusionPropositionKey,
        decisionWorldMinute,
        activeInferenceEvidenceIdsByProposition[
          inferenceRule.conclusionPropositionKey
        ]
      )
      workingBeliefs[inferenceRule.conclusionPropositionKey] = rebuiltBelief
      APPEND rebuiltBelief TO rebuilt

  IF workingBeliefs IDs differ from actorVersion.currentBeliefVersionIds:
    publish the next draft NpcVersion or FactionVersion for actorRef
    replace currentBeliefVersionIds with exactly workingBeliefs.values.ids

  RETURN workingBeliefs
```

知识处理顺序固定为“直接观察 → 已送达消息或谣言 → 重建前提信念 → 按无环依赖顺序做合法推断 → 重建推断结论信念 → 决策”。这样本次刚观察到的事实可以成为本次推断前提，又不会让推断循环自我增信。一条本月稍后才发生或尚未送达的事实不能倒流进较早决定。证据永不覆盖；反证追加新证据并生成新信念版本。谣言可以影响行动，但必须保留真实传播链，不能瞬间广播给全世界。

```text
FUNCTION RESOLVE_WORLD_ACTOR_ACTIONS(draft, monthIndex, monthSeedRef):
  REQUIRE draft.targetYearStartWorldMinute is the absolute start of targetYear
  monthStart = draft.targetYearStartWorldMinute + monthIndex * 30 * 1440
  monthEnd = monthStart + 30 * 1440
  queue = for each unclosed WorldActionCommitment choose the earlier of its
          dueAtWorldMinute and any committed interruption/actor-termination/
          source-invalidation fact time, plus all unprocessed foreground
          WorldActorDecisionTrigger rows in draft with
          monthStart <= event time < monthEnd;
          keep exactly one queue item per commitmentId or decisionTriggerId
  // 背景人口只走人口群组与组织汇总，不为每个人伪造一次精确决策。

  WHILE queue is non-empty:
    due = pop minimum by dueAtWorldMinute,
          eventKindPriority(COMMITMENT_COMPLETION before NEW_DECISION),
          actorStableId, actorKind, stable queue item ID
    IF due.kind == COMMITMENT_COMPLETION:
      facts = RESOLVE_WORLD_ACTION_COMMITMENT(
        draft, due.commitmentId, due.dueAtWorldMinute, monthSeedRef
      )
      IF facts is retryable failure:
        THROW technical error and discard current annual draft attempt
      APPEND any resulting reports and legal next-decision triggers
             when dueAtWorldMinute < monthEnd
      REMOVE any later queued event for the now-closed commitmentId
      CONTINUE

    beliefs = UPDATE_WORLD_ACTOR_KNOWLEDGE(
      draft, due.actorRef, due.dueAtWorldMinute
    )
    IF due.actorKind == NPC:
      facts = RESOLVE_NPC_ACTIONS(
        draft, due.actorRef, beliefs, due.dueAtWorldMinute,
        due.decisionTriggerId, monthSeedRef
      )
    ELSE:
      facts = RESOLVE_FACTION_ACTIONS(
        draft, due.actorRef, beliefs, due.dueAtWorldMinute,
        due.decisionTriggerId, monthSeedRef
      )
    IF facts is retryable failure:
      THROW technical error and discard current annual draft attempt
    APPEND newly due decision triggers only when remaining monthly budget
           and dueAtWorldMinute < monthEnd allow them

  RETURN all committed WorldActionFact rows for this month

// 年度世界行动不读取局内 BaseCadenceMinutes。到期时刻只能来自既有承诺、
// 项目阶段、消息到达、法定会议、行动持续时间或策略登记的真实触发器；
// 每月 AgencyPoint 与组织预算限制总量，不能用固定 tick 凭空增加行动次数。
// dueAtWorldMinute >= monthEnd 的承诺留在草稿中，由后续月片处理；超过本年
// 末尾的承诺随新 WorldRevision 继续存在，不能提前结算或因跨年而消失。

FUNCTION RESOLVE_NPC_ACTIONS(
  draft, npcRef, beliefs, decisionWorldMinute,
  decisionTriggerId, monthSeedRef):
  REQUIRE WorldActorDecisionReceipt(decisionTriggerId) does not exist
  npc = current draft NpcVersion for npcRef at decisionWorldMinute
  policy = current NpcPolicyVersion for npc at decisionWorldMinute
  REQUIRE policy belongs to npc and is complete
  availableAgencyPoints = FLOOR_DIV(
    MAX(0, 720 - npc.bodyMaintenanceHours - npc.fixedDutyHours -
           npc.healthLossHours),
    8
  ) minus agency points already committed this month and time capacity occupied
    by open commitments overlapping this month

  candidates = ENUMERATE_FROM_POLICY(policy, npc.goals, beliefs)
  legal = []
  FOR candidate IN candidates stable actionTemplateId order:
    REQUIRE candidate consumes at least 1 AgencyPoint when executed
    IF hard state, reachability, authority, health or resource gate fails:
      CONTINUE
    IF candidate.agencyPointCost > availableAgencyPoints:
      CONTINUE
    IF any candidate.requiredBelief has no entry in beliefs:
      CONTINUE
    premiseConfidence = candidate.requiredBeliefs is empty
      ? 1000
      : minimum usableConfidence of all required beliefs
    IF premiseConfidence < policy.minimumPremiseConfidence:
      IF candidate.isEmergency AND
         premiseConfidence >= policy.emergencyMinimumPremiseConfidence:
        candidate.Risk = CLAMP(
          candidate.Risk + policy.emergencyRiskSurcharge, 0, 1000
        )
      ELSE:
        CONTINUE
    candidate.Utility = ROUND_HALF_AWAY_ZERO(
      3000*candidate.Survival + 2000*candidate.Obligation +
      2000*candidate.PrimaryGoal + 1000*candidate.Relationship +
      1000*candidate.Opportunity + 1000*candidate.Urgency -
      2500*candidate.Risk - 1500*candidate.CostStress,
      10000
    )
    REQUIRE every utility input IN 0..1000
    IF candidate.Utility > policy.ordinaryUtilityThreshold OR
       candidate.isMandatoryLegalDuty OR candidate.isEmergency:
      APPEND candidate TO legal

  IF legal is empty OR availableAgencyPoints == 0:
    ATOMIC_DRAFT_BATCH:
      append immutable WorldActorDecisionReceipt(
        receiptId = STABLE_ID("world-actor-decision-receipt", decisionTriggerId),
        decisionTriggerId, selectedIntentId = null,
        noActionReason = NO_LEGAL_ACTION_OR_BUDGET,
        processedAtWorldMinute = decisionWorldMinute
      )
    RETURN no action; preserve already committed breach, distress or
           request-for-help facts without creating an unowned new fact

  selected = SELECT_NPC_ACTION_BY_CANONICAL_ORDER(
    legal, npc.npcId, decisionWorldMinute, decisionTriggerId,
    policy.policyVersionId,
    monthSeedRef, context = WORLD
  )
  RETURN COMMIT_WORLD_ACTOR_ACTION(
    draft, npc, selected, decisionWorldMinute, decisionTriggerId
  )

FUNCTION RESOLVE_FACTION_ACTIONS(
  draft, factionRef, beliefs, decisionWorldMinute,
  decisionTriggerId, monthSeedRef):
  REQUIRE WorldActorDecisionReceipt(decisionTriggerId) does not exist
  faction = current draft FactionVersion for factionRef at decisionWorldMinute
  policy = current FactionPolicyVersion for faction at decisionWorldMinute
  REQUIRE policy belongs to faction and is complete
  candidates = ENUMERATE_FROM_POLICY(policy, faction.strategicGoals, beliefs)
  legal = []

  FOR candidate IN candidates stable actionTemplateId order:
    REQUIRE candidate reserves positive personnel time and a real decision slot
    IF governance procedure, quorum, authority, route or any hard budget gate fails:
      CONTINUE
    IF any candidate.requiredBelief has no entry in beliefs:
      CONTINUE
    premiseConfidence = candidate.requiredBeliefs is empty
      ? 1000
      : minimum usableConfidence of all required beliefs
    IF premiseConfidence < policy.minimumPremiseConfidence:
      IF candidate.isEmergency AND
         premiseConfidence >= policy.emergencyMinimumPremiseConfidence:
        candidate.CasualtyRisk = CLAMP(
          candidate.CasualtyRisk + policy.emergencyRiskSurcharge, 0, 1000
        )
      ELSE:
        CONTINUE
    candidate.Utility = ROUND_HALF_AWAY_ZERO(
      2500*candidate.StrategicGoal + 2000*candidate.Security +
      1500*candidate.MemberWelfare + 1500*candidate.Legitimacy +
      1500*candidate.ResourcePosition + 1000*candidate.DiplomaticAlignment -
      2500*candidate.CasualtyRisk - 1500*candidate.CostStress,
      10000
    )
    REQUIRE every utility input IN 0..1000
    IF candidate.Utility > policy.ordinaryUtilityThreshold OR
       candidate.isMandatoryLegalDuty OR candidate.isEmergency:
      APPEND candidate TO legal

  IF legal is empty:
    ATOMIC_DRAFT_BATCH:
      append immutable WorldActorDecisionReceipt(
        receiptId = STABLE_ID("world-actor-decision-receipt", decisionTriggerId),
        decisionTriggerId, selectedIntentId = null,
        noActionReason = NO_LEGAL_ACTION,
        processedAtWorldMinute = decisionWorldMinute
      )
    RETURN no action; preserve already committed breach, deadlock or
           request-for-support facts without creating an unowned new fact

  selected = SELECT_FACTION_ACTION_BY_CANONICAL_ORDER(
    legal, faction.factionId, decisionWorldMinute, decisionTriggerId,
    policy.policyVersionId, monthSeedRef
  )
  RETURN COMMIT_WORLD_ACTOR_ACTION(
    draft, faction, selected, decisionWorldMinute, decisionTriggerId
  )

FUNCTION SELECT_FACTION_ACTION_BY_CANONICAL_ORDER(
  candidates, factionStableId, decisionWorldMinute, decisionTriggerId,
  policyVersionId, parentSeedRef):
  ordered = SORT candidates by actionTemplateId
  decisionSeedRef = DERIVE_CHILD_SEED_REF(
    parentSeedRef,
    purpose = WORLD_FACTION_ACTION_TIE_BREAK,
    normalizedInputs = [factionStableId, decisionWorldMinute, decisionTriggerId,
                        policyVersionId,
                        HASH(ordered stable action IDs and scores)]
  )
  FOR candidateIndex FROM 0 TO ordered.count - 1:
    ordered[candidateIndex].tieTicket = DRAW_INT(
      decisionSeedRef,
      WORLD_FACTION_ACTION_TIE_BREAK,
      candidateIndex,
      0,
      2147483647
    )
  selected = first after sorting by:
    Utility descending,
    tieTicket ascending,
    actionTemplateId ascending
  selected.decisionSeedRef = decisionSeedRef
  selected.policyVersionId = policyVersionId
  RETURN selected

FUNCTION COMMIT_WORLD_ACTOR_ACTION(
  draft, actor, selected, decisionWorldMinute, decisionTriggerId):
  // 世界行动与对局行动是不同对象，但采用同一条“验证、锁成本、写事实”原则。
  actorStableId = actor.npcId when actor is NpcVersion
                  else actor.factionId
  actorVersionId = actor.npcVersionId when actor is NpcVersion
                   else actor.factionVersionId
  operationId = STABLE_ID(
    "world-action",
    draft.annualAdvanceOperationId,
    actorStableId,
    actorVersionId,
    decisionWorldMinute,
    decisionTriggerId,
    selected.actionTemplateId
  )
  BEGIN DRAFT_SAVEPOINT(operationId)
  TRY:
    REVALIDATE selected hard gates against current draft
    REQUIRE selected.durationMinutes is an integer >= 0
    IF selected.durationMinutes > 0:
      REQUIRE selected.completionActionTemplateId exists
    reservation = RESERVE_WORLD_ACTION_COSTS(
      draft, operationId, actor, selected.costLines,
      selected.durationMinutes, selected.route
    )
    // 工时按绝对世界分钟切入每个跨越的月度容量桶；库存、货币、设施、
    // 路线和权限只能锁当前真实存在且可预留的份额，不能预支未来产出。
    IF reservation failed:
      ROLLBACK DRAFT_SAVEPOINT
      ATOMIC_DRAFT_BATCH:
        append rejected draft audit with operationId
        append immutable WorldActorDecisionReceipt(
          receiptId = STABLE_ID("world-actor-decision-receipt", decisionTriggerId),
          decisionTriggerId, selectedIntentId = null,
          noActionReason = COST_RESERVATION_FAILED,
          processedAtWorldMinute = decisionWorldMinute
        )
      RETURN no gameplay fact and no cost

    inputHash = CANONICAL_HASH(
      actorVersionId,
      selected.policyVersionId,
      selected.requiredBeliefVersionIds,
      selected.actionTemplateId,
      reservation.id,
      selected.decisionSeedRef.seedRefId
    )
    intent = APPEND immutable WorldActionIntent(
      intentId = STABLE_ID("world-action-intent", operationId),
      operationId,
      actorRef = actorStableId,
      actorVersionRef = actorVersionId,
      policyVersionId = selected.policyVersionId,
      actionTemplateId = selected.actionTemplateId,
      requiredBeliefVersionIds = selected.requiredBeliefVersionIds,
      decisionWorldMinute,
      reservationId = reservation.id,
      inputHash,
      seedRef = selected.decisionSeedRef
    )
    resolution = RESOLVE_WORLD_ACTION_FROM_RULES(
      intent,
      draft,
      phase = selected.durationMinutes == 0 ? INSTANT : START_ONLY
    )
    REQUIRE resolution is a gameplay outcome, not a technical error
    IF selected.durationMinutes > 0:
      REQUIRE resolution.outcome == ACTION_STARTED
      commitment = immutable WorldActionCommitment(
        commitmentId = STABLE_ID("world-action-commitment", intent.intentId),
        startIntentId = intent.intentId,
        startResolutionId = resolution.resolutionId,
        actorRef = actorStableId,
        reservationId = reservation.id,
        completionActionTemplateId = selected.completionActionTemplateId,
        startedAtWorldMinute = decisionWorldMinute,
        dueAtWorldMinute = decisionWorldMinute + selected.durationMinutes,
        sourcePolicyVersionId = selected.policyVersionId,
        sourceSeedRef = selected.decisionSeedRef
      )

    ATOMIC_DRAFT_BATCH:
      append WorldActionResolution(intentId, outcome, resultHash)
      append only costs and observable start facts that occur now,
             ordered before ACTION_STARTED
      IF selected.durationMinutes == 0:
        append final outcome facts after their required costs
        consume committed reservation lines; release unused reserved lines
      ELSE:
        append commitment
        consume start-cost lines and keep future-cost lines reserved
      publish a new draft NpcVersion or FactionVersion when state changed
      schedule reports and observations from facts that have actually occurred
      move any affected open commitment to the earliest newly established
           interruption, actor-termination or source-invalidation time
      append immutable WorldActorDecisionReceipt(
        receiptId = STABLE_ID("world-actor-decision-receipt", decisionTriggerId),
        decisionTriggerId,
        selectedIntentId = intent.intentId,
        noActionReason = null,
        processedAtWorldMinute = decisionWorldMinute
      )
    COMMIT DRAFT_SAVEPOINT
    RETURN committed facts

  CATCH technical error:
    ROLLBACK DRAFT_SAVEPOINT including reservation and intent
    RETURN retryable failure with operationId and selected.decisionSeedRef

  // 合法但失败的行动会走 gameplay outcome 并保留成本；技术失败不留孤儿预留。

FUNCTION RESOLVE_WORLD_ACTION_COMMITMENT(
  draft, commitmentId, eventWorldMinute, parentSeedRef):
  commitment = load immutable WorldActionCommitment(commitmentId)
  IF WorldActionCommitmentClosure(commitmentId) exists:
    RETURN existing completion facts
  REQUIRE eventWorldMinute >= commitment.startedAtWorldMinute
  normalCompletion = eventWorldMinute == commitment.dueAtWorldMinute
  IF eventWorldMinute < commitment.dueAtWorldMinute:
    REQUIRE a committed interruption or actor-termination fact caused this event

  startIntent = load WorldActionIntent(commitment.startIntentId)
  reservation = load WorldActionCostReservation(commitment.reservationId)
  actor = current draft NpcVersion or FactionVersion for commitment.actorRef
  actorVersionId = actor.npcVersionId when actor is NpcVersion
                   else actor.factionVersionId
  operationId = STABLE_ID(
    "world-action-completion", commitment.commitmentId, eventWorldMinute
  )
  completionSeedRef = DERIVE_CHILD_SEED_REF(
    commitment.sourceSeedRef,
    purpose = WORLD_ACTION_COMPLETION,
    normalizedInputs = [commitment.commitmentId, eventWorldMinute,
                        actorVersionId]
  )

  BEGIN DRAFT_SAVEPOINT(operationId)
  TRY:
    completionIntent = APPEND immutable system WorldActionIntent(
      intentId = STABLE_ID("world-action-intent", operationId),
      operationId,
      causationId = commitment.commitmentId,
      actorRef = commitment.actorRef,
      actorVersionRef = actorVersionId,
      policyVersionId = commitment.sourcePolicyVersionId,
      actionTemplateId = commitment.completionActionTemplateId,
      requiredBeliefVersionIds = [],
      decisionWorldMinute = eventWorldMinute,
      reservationId = reservation.id,
      inputHash = CANONICAL_HASH(
        commitment, actorVersionId, reservation.currentVersion,
        all committed interruption facts through eventWorldMinute
      ),
      seedRef = completionSeedRef
    )
    resolution = RESOLVE_WORLD_ACTION_FROM_RULES(
      completionIntent,
      draft,
      phase = normalCompletion ? COMPLETE : INTERRUPT
    )
    REQUIRE resolution is a gameplay outcome, not a technical error

    ATOMIC_DRAFT_BATCH:
      append WorldActionResolution and elapsed cost facts
      append completion, interruption, actor-termination or source-invalidated
             outcome facts only after elapsed costs
      consume costs that actually occurred; release all unused reservation lines
      append immutable WorldActionCommitmentClosure exactly once by commitmentId
      publish a new draft NpcVersion or FactionVersion when state changed
      schedule resulting reports and next decision triggers at real times
      move any other affected open commitment to its earliest valid interruption time
    COMMIT DRAFT_SAVEPOINT
    RETURN committed completion facts

  CATCH technical error:
    ROLLBACK DRAFT_SAVEPOINT including completion intent and closure
    RETURN retryable failure with operationId and completionSeedRef
```

世界 NPC 的八项效用只用于年度战略行动；势力使用上面的组织效用，不把“情绪、亲密、个人求生”直接当作组织人格。对局 NPC 的即时六项效用由第 7.5 节单独定义。三者不得混用量纲或权重。

`PROPOSED` 的世界汇总指标均为 `0..1000`：

```text
Norm(q, demand) = ROUND_HALF_UP(1000 * CLAMP(q, 0, max(demand, 1)), max(demand, 1))

BasicNeeds = ROUND_HALF_UP(
  200*Water + 250*Food + 150*Shelter +
  150*Energy + 100*Sanitation + 150*Medical,
  1000
)

Defense = ROUND_HALF_UP(
  250*Combatants + 200*Equipment + 200*Fortification +
  150*Logistics + 100*Intelligence + 100*Command,
  1000
)

Governance = ROUND_HALF_UP(
  250*Budget + 200*Administration + 200*Legitimacy +
  150*PublicService + 100*Communication + 100*Succession,
  1000
)
```

每项人口率、资源率、配方、设施产能、运输损失、NPC 目标与势力预算都是 `CONTENT_REQUIRED`。没有真实库存、劳动力、路线、许可或卖方，操作产量为零或交易拒绝；禁止用节点阶位直接生成市场库存或固定售价。

```text
Runs = minimum over all required inputs:
  FLOOR_DIV(stock[i], inputPerRun[i])
  FLOOR_DIV(laborHours, laborPerRun)
  FLOOR_DIV(facilityHours, facilityPerRun)
  FLOOR_DIV(energy, energyPerRun)

Output = FLOOR_DIV(Runs * outputPerRun * yieldBp, 10000)
```

市场候选中的 `scarcityRatio^(3/5)` 不允许直接调用宿主语言 `pow`。`TECHNICAL` 方案是由规则包发布器生成输入范围有限、带版本哈希的定点查表；所有运行环境只查表。查表缺失时市场规则包发布失败。

### 5.7 巢穴、攻城、清剿、地区事件与历史节点

```text
FUNCTION GENERATE_EXACTLY_FOUR_SEASONAL_SIEGES(draft, seedRef):
  seasonWindows = [46..75, 136..165, 226..255, 316..345]  // PROPOSED

  FOR seasonIndex FROM 0 TO 3:
    candidates = BUILD_SIEGE_CANDIDATES_FROM_REAL_THREATS(draft, seasonIndex)
    REQUIRE candidates is non-empty OR published fallbackThreatContract exists

    affectedRegions = SELECT_SIEGE_REGIONS(candidates, seedRef, seasonIndex)
    REQUIRE affectedRegions.count >= 1

    container = SeasonalSiegeContainer(
      one shared time anchor inside seasonWindows[seasonIndex],
      affectedRegions,
      sourceThreatRefs,
      defaultHistoryFacts,
      resultingDamage
    )
    APPEND container

  REQUIRE number of SeasonalSiegeContainer for targetYear == 4
```

`BASELINE` 是“恰好四个共享攻城容器”，不是“至少四个”。一个容器可以影响多个地区。清剿独立生成，并读取攻城默认历史造成的真实损失：

```text
Ready = ROUND_HALF_UP(
  300*RemainingDefense + 250*AvailableLabor + 200*Supply +
  150*Route + 100*Governance,
  1000
)

IntervalDays = CLAMP(
  ROUND_HALF_UP(
    15*1000 + 45*(1000-Ready) + 15*Disruption - 10*Urgency,
    1000
  ),
  15,
  75
)
```

`PROPOSED`：每个“地区＋威胁来源＋年份”最多挑一次清剿事实成为可挑战覆盖性节点；其他清剿仍作为世界事实保留。每个开放地区每年生成 `1..3` 个地区专有节点，且来源必须指向真实地貌、遗迹、势力、物种、关键物品、巢穴或局部规则。

```text
FUNCTION GENERATE_HISTORICAL_NODES(draft, seedRef):
  FOR eventContainer IN eligible world events stable order:
    unitCount = CALCULATE_UNIT_COUNT(eventContainer)  // PROPOSED 1..6
    units = SPLIT_WITHOUT_LOSING_CAUSAL_REFERENCES(eventContainer, unitCount)

    FOR unit IN units:
      defaultHistory = BUILD_COMPLETE_DEFAULT_HISTORY(unit)
      defaultHero = SELECT_REAL_DEFAULT_HERO(defaultHistory)
      impact = CLAMP(
        unit.majorImpact exists ? unit.majorImpact : unit.regionalImpact,
        0,
        1000
      )
      impactTier = CLAMP(CEIL_DIV(impact, 200), 1, 5)
      frozenTaskOpportunityPoolSize = CLAMP(
        6 + FLOOR_DIV(unit.objectiveDiversity, 250)
          + FLOOR_DIV(unit.storyPressure, 500)
          + FLOOR_DIV(unit.involvedFactionCount, 3),
        6,
        12
      )
      taskPool = BUILD_TASK_OPPORTUNITIES(
        defaultHistory,
        unit.storyPressures,
        exactCount = frozenTaskOpportunityPoolSize
      )
      scoring = BUILD_NODE_SCORING_CONTRACT(unit)
      ordinaryResources = BUILD_REAL_INTERACTION_SOURCES(unit)

      REQUIRE taskPool.count == frozenTaskOpportunityPoolSize       // PROPOSED
      REQUIRE taskPool has 6..12 distinct legal opportunities
      REQUIRE scoring has success, alternative, failure and penalty predicates
      REQUIRE every reward source has location, owner/source and acquisition action
      IF scoring.maxGrade == S:
        REQUIRE static reachability proof finds at least one S-capable path

      persist HistoricalNodeIdentity and immutable HistoricalNodeVersion,
        freezing nodeTier, impact, impactTier and frozenTaskOpportunityPoolSize
      persist default CanonRecord
      persist ARepeatableRewardTemplate
      close prior entry sharing same coverageKey when this is an overwriting series
```

默认主角选择、事件拆分、任务内容、奖励池和 S 路径属于 `CONTENT_REQUIRED`。缺少它们时拒绝发布节点，不能由运行时语言模型补齐。

### 5.8 动态地理、规则与关键物品

```text
FUNCTION RESOLVE_RULES(targetRef, effectiveRules):
  grouped = group effects by explicit conflictKey
  result = []

  FOR group IN grouped:
    ordered = SORT(group by scopeSpecificity descending,
                          firstEffectiveSequence ascending,
                          stableRuleId ascending)
    winner = first rule whose conditions hold
    mark all lower conflicting rules as SUPPRESSED, not deleted
    APPEND RuleResolution(winner, suppressed, conflictKey)

  RETURN result
```

`BASELINE`：局部规则高于全局规则；同一范围先使用者优先。`PROPOSED` 的作用域顺序为“实体/地图节点 > 地点 > 地区 > 世界”。每条规则必须由内容显式声明 `conflictKey`、效果类型、合并方式与作用域；缺失时不允许发布。规则解除后重新解析被压制规则。

地区迁移、毁灭、分裂、合并或继承只生成新 `RegionVersion`，稳定 `regionId` 或前身链不删除。坐标只用于显示；可达性只由当前有效 `ConnectionVersion` 决定。

```text
FUNCTION APPLY_KEY_ITEM_CANON_OUTCOME(currentItem, candidateOutcome, canonDecision):
  REQUIRE canonDecision.replacedCanon == true
  REQUIRE candidateOutcome.sourceFactRef belongs to frozen FactLedger
  REQUIRE candidateOutcome.custodianRef type IN {NPC, Faction, Region, WorldLocation}
  REQUIRE current world has exactly one current version of currentItem.keyItemId

  newVersion = currentItem.nextVersion(
    form = candidateOutcome.form,
    location = candidateOutcome.location,
    custodian = candidateOutcome.custodianRef,
    conditions = candidateOutcome.conditions,
    predecessorVersionId = currentItem.versionId,
    sourceCanonId = canonDecision.newCanonId
  )
  RETURN newVersion
```

关键物品不得指向 `LifeIdentity` 作为永久保管人，不进入普通库存、奖励池、交易、修复或重铸，也不因历史覆盖消失。融合、分裂和“未知位置”等特殊形态必须由单独的关键物品内容合同规定；没有合同则拒绝该正史变化。

### 5.9 正史裁决

```text
GRADE_ORDER = {FAILURE:0, D:1, C:2, B:3, A:4, S:5}

FUNCTION ARBITRATE_CANON(candidateHistory, personalSettlementReceipt, operationId):
  VERIFY_FOREIGN_DECISION(candidateHistory, match, CANON_CANDIDATE)
  VERIFY_FOREIGN_DECISION(personalSettlementReceipt, character, PERSONAL_SETTLEMENT)
  worldSlice = LOAD_WORLD_MATCH_SLICE(candidateHistory.sourceWorldSliceId)
  FOR actorRef IN candidateHistory.worldActorSnapshotRefs:
    REQUIRE actorRef.sourceStableId and actorRef.sourceVersionId existed in worldSlice
    REQUIRE actorRef.matchRuntimeId belongs to candidateHistory.matchId
  // 当前 NPC 或势力后来死亡、迁移、解散，不否定历史快照中真实发生的事实。
  // 当前版本只在构造 directDelta 与历史惯性时读取，不能反向改写候选事实。

  ACQUIRE WorldHead and candidateHistory.historicalNodeId locks in stable order
  currentWorldRevisionId = WorldHead.currentRevisionId
  nodeVersion = latest HistoricalNodeVersion
  currentCanon = CanonRecord.load(nodeVersion.currentCanonId)

  IF nodeVersion.sealedAtSequence exists:
    RETURN CanonDecision(NOT_REPLACED_ALREADY_SEALED)

  IF GRADE_ORDER[candidateHistory.grade] <= GRADE_ORDER[currentCanon.grade]:
    RETURN CanonDecision(NOT_REPLACED_NOT_STRICTLY_HIGHER)

  directDelta = BUILD_DIRECT_CANON_WORLD_DELTA(
    candidateHistory,
    actorSourceMode = FROZEN_SOURCE_VERSION,
    currentWorldReconciliationMode = HISTORICAL_INERTIA
  )
  inertiaPlan = BUILD_HISTORICAL_INERTIA_PLAN(
    currentCanon, candidateHistory, directDelta, current world
  )
  REQUIRE VALIDATE_CANON_CLOSURE(directDelta, inertiaPlan) == valid

  newCanonId = STABLE_ID(operationId, "canon")
  newNodeVersionId = STABLE_ID(operationId, "node-version")
  newWorldRevisionId = STABLE_ID(operationId, "world-revision")
  sealPlan = candidateHistory.grade == S
    ? {
        entitlementId = STABLE_ID(operationId, "sealed-entitlement"),
        templateVersionId = nodeVersion.aRepeatableRewardTemplateId
      }
    : null
  worldDraft = BUILD_CANON_WORLD_DRAFT(
    parentRevisionId = currentWorldRevisionId,
    directDelta,
    inertiaPlan,
    newNodeVersionId,
    newCanonId,
    sealPlan
  )
  REQUIRE VALIDATE_WORLD_DRAFT(worldDraft) == valid

  ATOMIC_TRANSACTION:
    persist immutable CanonRecord(
      canonId = newCanonId,
      nodeId = candidateHistory.historicalNodeId,
      sourceCandidateId = candidateHistory.candidateId,
      replacesCanonId = currentCanon.id,
      publishedWorldRevisionId = newWorldRevisionId
    )
    persist immutable HistoricalNodeVersion(
      nodeVersionId = newNodeVersionId,
      previousVersionId = nodeVersion.nodeVersionId,
      currentCanonId = newCanonId,
      entryState = sealPlan exists ? SEALED : nodeVersion.entryState,
      sealedAtSequence = sealPlan exists ? ATOMIC_BATCH_COMMIT_SEQUENCE : null
    )
    persist immutable worldDraft as PUBLISHED WorldRevision
    WorldHead.currentRevisionId = newWorldRevisionId
    WorldHead.version += 1
    append GameEvent(type = CanonSuperseded, oldCanonId, newCanonId)
    emit CanonIdentityEffects for character core

    IF sealPlan exists:
      persist exactly one SealedEntitlement owned by WorldCore,
        entitlementId = sealPlan.entitlementId,
        nodeId = candidateHistory.historicalNodeId,
        sealedCanonId = newCanonId,
        templateVersionId = sealPlan.templateVersionId,
        beneficiaryIdentityId = candidateHistory.lifeIdentityId,
        beneficiaryLifeVersion = candidateHistory.lifeVersion,
        firstEligibleCutoffRealDate = NEXT_STRICT_04_DATE(
          ATOMIC_BATCH_COMMIT_REAL_TIME,
          Asia/Shanghai
        )

  RETURN CanonDecision(REPLACED, newCanonId, optional entitlementId)
```

同档绝不按分数、提交时间或传说度打破平局。并发候选按服务器持久化接收序号串行；先完成裁决并移动节点版本者成为下一位比较基准。

### 5.10 历史惯性

```text
FUNCTION BUILD_HISTORICAL_INERTIA_PLAN(oldCanon, newCanon, directDelta, world):
  downstream = HistoricalDependencyGraph.descendants(oldCanon.nodeId)
  plan = []

  FOR dependency IN topological order:
    IF dependency remains true under directDelta:
      APPEND KEEP_ORIGINAL_CAUSE
      CONTINUE

    replacement = first valid option in this order:
      original participant if still alive, present and legally capable
      another NPC satisfying the frozen historical-role contract
      organization, background population, facility or non-person actor
      existing alternate connection, route or spatial path
      functionally equivalent existing item, supplier, process or stock transfer
      rewritten cause/process that preserves the same established downstream fact

    IF replacement exists:
      APPEND replacement with all source pointers
    ELSE IF published inertia-scar contract can represent the gap:       // PROPOSED
      APPEND HistoricalInertiaScar with explicit unresolved dependency
    ELSE:
      RETURN RecoverableFailure(INERTIA_CANNOT_CLOSE, dependencyId)

  REQUIRE no dead NPC is revived
  REQUIRE no key item is duplicated
  REQUIRE no stock, population or route becomes negative/nonexistent
  REQUIRE fixed major-event time anchors are unchanged
  RETURN plan
```

传说归属按以下已经明确的边界处理：

```text
IF 被覆盖的是角色本人取得事迹的节点:
  该旧正史事迹失效，角色传说从剩余当前正史事迹重算

ELSE IF 后续节点仍是当前正史，角色在该后续节点的实际行为仍成立:
  其传说保留
  历史惯性替换的只是前置 NPC、组织、路线、物品路径或原因
  不把角色已经做成的事转给替代者
```

这同时满足“传说只看当前正史实际做了什么”和“既成后续历史保持成立”。历史惯性无合法闭合方案时，候选保留为 `CANON_PENDING_REPAIR`，不降档、不重新随机、不吞掉个人结算；数据修复后用原候选继续。

### 5.11 世界服务与外部流入

```text
FUNCTION OFFER_WORLD_SERVICE(serviceRequest):
  world = READ_CURRENT_WORLD()
  REQUIRE seller/provider, stock, route, facility, permit and service slot all exist
  REQUIRE no key item participates
  quote = deterministic quote from current stock, cost, route, risk, tax and rules
  RETURN immutable WorldServiceOffer(offerId, sourceWorldRevisionId, quote, expiresAt)

FUNCTION ACCEPT_WORLD_SERVICE(offer, characterReservation):
  VERIFY character reservation and ownership
  REQUIRE offer still valid and quoted world stock/capacity can now be reserved
  serviceSettlementId = DERIVE_ID(offer.offerId, characterReservation.id)
  ATOMIC_TRANSACTION:
    persist WorldServiceReservation locking world stock/capacity
    persist immutable WorldServiceDecision exactly once
  RETURN decision

FUNCTION COMPLETE_WORLD_SERVICE(decision, characterReceipt):
  VERIFY receipt matches serviceSettlementId and exact decision
  commit world stock, ownership, facility time, provider income and fees once
  release the world-owned reservation; character reservation was consumed by receipt
  RETURN WorldServiceCompletion
```

历史节点携出与封存奖励不扣当前矿脉或 NPC 库存，而登记为 `ExternalInflowRecord`。该记录只是经济来源账，不是第二份资产：

```text
dedupeKey = sourceType + sourceSettlementId + sourceEntryIndex
GoodsEnd = GoodsStart + WorldProduction + HistoricalGoodsIn + SealedGoodsIn
           - Consumed - Destroyed
Minted = 0
CoinEnd = CoinStart + Minted + HistoricalCoinIn + SealedCoinIn - CoinBurned
```

`PROPOSED` 的首版货币规则不开放世界铸币，故每个核账周期的 `Minted` 权威值固定为整数 `0`。NPC、势力、市场、故事文本和年度推演都不能创建铸币条目；历史节点携币与封存货币只能分别进入 `HistoricalCoinIn`、`SealedCoinIn`。未来非零铸币必须先由新规则包定义 WorldCore 独占的铸币政策、逐笔决定和账本；在那之前发现任一铸币事件都让候选世界发布失败。

### 5.12 世界不变量

```text
FUNCTION ASSERT_WORLD_INVARIANTS(draft):
  REQUIRE exactly one WorldHead.currentRevisionId
  REQUIRE every current object version belongs to that revision or declared sub-version
  REQUIRE every HistoricalNodeVersion has exactly one currentCanonId
  REQUIRE sealed node has grade S and exactly one SealedEntitlement
  REQUIRE each target year has exactly four SeasonalSiegeContainer
  REQUIRE all stock, population, currency totals and capacities are non-negative
  REQUIRE Minted == 0 and no world mint event exists in first ruleset
  REQUIRE every current keyItemId has exactly one current KeyItemVersion
  REQUIRE key item custodian is never LifeIdentity
  REQUIRE region and connection predecessor graphs are acyclic
  REQUIRE no active relation points to a deleted stable identity
  REQUIRE all external inflow records have unique source dedupe keys
  REQUIRE active matches are not rewritten by this publication
```

## 6. 游戏角色核心伪代码

游戏角色拥有账号名册、轮回线、当世身份、属性、等级与经验余值、技能状态、知识、装备与普通物品所有权、货币、关系和传说投影、个人结算、死亡事务与人生终局。轮回线只跨世保存知识和已经掌握过的技能知识；它不是资产仓库。

### 6.1 轮回线与新人生

```text
FUNCTION CREATE_CHARACTER_LINE(accountId, sourceWorldRevisionId, operationId):
  ACQUIRE account roster and line-currency locks
  existingLineCount = CharacterLine.countForAccount(accountId)

  IF existingLineCount == 0:
    cost = 0
  ELSE:
    extraLineOrdinal = existingLineCount
    cost = 20 + 10*(extraLineOrdinal - 1)  // PROPOSED game-earned marks

  REQUIRE account.gameEarnedLineCurrency >= cost
  reserve cost
  genesisRequest = WorldCore.reserveIdentityGenesisSource(
    sourceWorldRevisionId, operationId
  )

  IF genesisRequest == AwaitingPopulation:
    persist pending creation operation and cost reservation;
    do not create CharacterLine, spend record or fictitious adult identity
    RETURN AwaitingPopulation

  deduct reserved cost
  line = new CharacterLine(generationIndex = 0, currentIdentityId = null)
  identity = ISSUE_LIFE(line, genesisRequest, operationId)
  RETURN line + identity
```

`BASELINE`：默认一条轮回线，额外轮回线没有数量上限，取得完全依赖游戏行为。`PROPOSED` 的额外轮回线成本与凭证算法仍需整版确认；规则包必须给出唯一费用表，否则只允许建立默认轮回线。

```text
FUNCTION ISSUE_LIFE(characterLine, genesisRequest, operationId):
  REQUIRE characterLine has no active identity
  VERIFY genesisRequest points to a real unoccupied population/body source

  seedRef = CREATE_SEED_REF(
    LIFE_GENESIS,
    rulesetVersion,
    [characterLine.lineId, genesisRequest.sourceIdentityRef],
    [genesisRequest.worldRevisionId, characterLine.version],
    operationId,
    logicalAttemptOrdinal = characterLine.generationIndex + 1
  )

  preAwakeningFacts = BUILD_PRE_AWAKENING_LIFE_FACTS(genesisRequest, seedRef)
  REQUIRE every education, job, relation, body change and asset has a world source

  rawAttributes = CALCULATE_AWAKENING_ATTRIBUTES(preAwakeningFacts)
  identity = new LifeIdentity(
    lineId = characterLine.lineId,
    generationIndex = characterLine.generationIndex + 1,
    level = 1,
    xpRemainder = 0,
    unallocatedAttributePoints = 0,
    rawAttributes,
    currentLifeSkills = skills actually learned before awakening,
    inheritedSkillKnowledge = LOCKED,
    status = ACTIVE_AT_AWAKENING_TIME
  )

  ATOMIC_TRANSACTION:
    persist IdentityGenesisRecord and preAwakeningFacts
    persist identity and current-life assets/relations/debts
    characterLine.currentIdentityId = identity.identityId
    characterLine.generationIndex += 1

  RETURN identity
```

`BASELINE`：新一世是全新人生。等级、经验、属性、装备、物品、货币、职业、职位、许可、关系、传说与封存收益不继承；只有知识保留。旧身份的技能知识可见但锁定，必须支付经验才恢复使用。

### 6.2 任务画像、装备位与入场切片

```text
FUNCTION PREPARE_TASK_PROFILE(identityId, expectedLifeVersion):
  identity = load active identity at expectedLifeVersion
  REQUIRE identity.status == ACTIVE

  RETURN signed CharacterTaskProfile(
    identity and background tags,
    current canon-bound relationship directions,
    knowledge topics and usability bands,
    legend theme totals and moral/order axes,
    personal StoryThread refs
  )
```

画像明确排除当前属性、战斗力、装备和负重，避免换装刷新三个任务。

装备位规则：

```text
FUNCTION VALIDATE_WEAPON_SLOTS(loadout):
  IF mainHand is two-handed:
    REQUIRE offHand is empty and both hand slots are reserved by mainHand
  ELSE:
    REQUIRE mainHand is empty or one-handed
    REQUIRE offHand is empty, shield/tool, or one-handed
    // 两把单手武器构成双持；每件仍独立计算属性、耐久和使用条件。

  REQUIRE every non-hand equipment occupies its declared unique slot
  REQUIRE no equipment instance occupies two unrelated slots
```

```text
FUNCTION PREPARE_MATCH_ENTRY(identityId, selectedLoadout, ordinaryItems, nodeContext):
  identity = load active identity
  REQUIRE identity has no active match or terminating lock
  REQUIRE all selected assets are owned and not reserved
  VALIDATE_WEAPON_SLOTS(selectedLoadout)
  REQUIRE selectedLoadout contains only currently equipped equipment
  REQUIRE no unequipped equipment is included as backup
  REQUIRE ordinaryItems contain no equipment-category instance
  REQUIRE ordinaryItems satisfy mass, volume and container rules
  coinExtractionCount = COUNT committed IdentityNodeCoinExtractionRecord
    WHERE record.identityId == identity.identityId
      AND record.lifeVersion == identity.lifeVersion
      AND record.historicalNodeId == nodeContext.nodeId

  combatProfile = DERIVE_PHYSICAL_COMBAT_PROFILE(identity, selectedLoadout)
  entryCombatPower = DERIVE_ENTRY_COMBAT_POWER(
    combatProfile,
    unlocked usable skills,
    current resources,
    current statuses,
    nodeContext.localRuleRefs
  )
  REQUIRE entryCombatPower <= nodeContext.maxEntryPower

  lock all selected equipment and ordinary items
  slice = immutable CharacterMatchSlice(
    sourceLifeIdentityId = identity.identityId,
    sourceLifeVersion = identity.lifeVersion,
    attributes,
    combatProfile,
    entryCombatPower,
    equippedAssetVersions,
    ordinaryItemVersions,
    unlockedSkillVersions,
    power-resource balances,
    auto policies,
    current persistent statuses,
    load state,
    successfulPriorCoinExtractions = coinExtractionCount
  )
  RETURN signed slice
```

`PROPOSED` 的准入战斗力使用三个带版本的标准场景：近战压迫、远程压迫、控制/异常压迫。每个场景把十秒输出、有效生存、移动和可稳定执行技能效用换成同一基准点，再取加权调和平均；三个场景分再取调和平均：

```text
FUNCTION HARMONIC_MEAN(values, weights):
  REQUIRE all values > 0 and sum(weights) > 0
  commonDenominator = PRODUCT(values)
  reciprocalSumNumerator = SUM over i(
    weight[i] * PRODUCT(values[j] for every j != i)
  )
  RETURN ROUND_HALF_UP(
    sum(weights) * commonDenominator,
    reciprocalSumNumerator
  )

ScenarioScore = HARMONIC_MEAN(
  [Dps10BenchmarkPoints, SurvivalBenchmarkPoints,
   MobilityBenchmarkPoints, StableUtilityBenchmarkPoints],
  ruleset.scenarioDimensionWeights
)

EntryCombatPower = HARMONIC_MEAN(
  [MeleeScenarioScore, RangedScenarioScore, ControlScenarioScore],
  [1, 1, 1]
)
```

基准转换表、种族系数、武器系数和技能 `autoContribution` 是 `CONTENT_REQUIRED`；缺少任何一项时不能签发战斗力证明。不得退回“把属性和品质直接相加”的第二套公式。

### 6.3 属性与经验唯一算法

```text
FUNCTION XP_NEXT(level):
  REQUIRE level >= 1
  n = level - 1
  RETURN 100 + 40*n + 10*n*n

FUNCTION APPLY_EXPERIENCE(identityId, incomingXp, sourceRef, operationId):
  REQUIRE incomingXp >= 0
  REQUIRE sourceRef has not granted XP under another operation
  identity = load active identity with experience and unlock-queue lock
  pendingXp = identity.xpRemainder + incomingXp
  unlocked = []
  levelsGained = 0

  LOOP:
    WHILE queue head exists and is already unlocked:
      remove queue head

    head = queue head or null
    IF head exists
       AND head.prerequisites are satisfied
       AND XP_NEXT(identity.level) >= head.fixedXpCost
       AND pendingXp >= head.fixedXpCost:
      pendingXp -= head.fixedXpCost
      unlock head for current life
      APPEND head.skillId TO unlocked
      remove queue head
      CONTINUE

    IF pendingXp >= XP_NEXT(identity.level):
      pendingXp -= XP_NEXT(identity.level)
      identity.level += 1
      identity.unallocatedAttributePoints += 1
      levelsGained += 1
      CONTINUE

    BREAK

  identity.xpRemainder = pendingXp
  REQUIRE 0 <= xpRemainder < XP_NEXT(identity.level)
  decision = ExperienceDecision(
    identityId,
    incomingXp,
    sourceRef,
    levelsGained,
    unlocked,
    xpRemainder
  )
  ATOMIC_TRANSACTION:
    persist immutable ExperienceLedgerEntry(
      identityId,
      lifeVersion = identity.lifeVersion,
      sourceRef,
      incomingXp,
      disposition = APPLIED_TO_ACTIVE_LIFE,
      resultingLevel = identity.level,
      resultingXpRemainder = identity.xpRemainder,
      operationId
    )
    append GameEvent(type = ExperienceApplied, payload = decision) once by operationId
  RETURN decision
```

`BASELINE`：经验只保存当前等级到下一等级的余值，只能升级或被明确规则扣除；不得交易、借出、存入账号或跨世。扣除最多到当前余值零，不能降级。队首费用高于当前区间容量时不能支付，但角色仍可自动升级到容量足够的等级。

```text
FUNCTION ALLOCATE_ATTRIBUTE_POINT(identityId, attributeName, operationId):
  REQUIRE attributeName IN {strength, agility, physique, intellect, will, spirituality}
  REQUIRE unallocatedAttributePoints >= 1
  decrement point; increment selected raw attribute by 1
  persist once; no ordinary free respec
```

`PROPOSED` 的有效属性软增长：

```text
EffectiveAttribute100(rawA) = ROUND_SQRT_INT(100000 * rawA)
```

该等价整数式在原始属性 `10、40、90、160` 时分别得到 `1000、2000、3000、4000`。原始属性无硬上限；死亡后不继承。

### 6.4 对局经验与反刷边界

```text
XPUnit = max(1, CEIL_DIV(6 * XP_NEXT(DefaultHeroLevel), 100))
FactXP = FLOOR_DIV(
  XPUnit * WeightBp * DifficultyBp * ContributionBp,
  10000^3
)
MissionXP = FLOOR_DIV(XPUnit * DifficultyBp * RatingWeight, 10000)
MatchXPCap = FLOOR_DIV(16 * XPUnit * DifficultyBp, 10000)
```

`PROPOSED` 的 `RatingWeight` 为失败 `0`、D `1`、C `2`、B `3`、A `4`、S `6`。事实权重、难度档与贡献档在节点或事实合同中冻结。

`BASELINE`：同一场对局的同一不可重复事实键只结算一次；跨对局重新真实完成合法事实仍发全额经验。不存在“已刷过地图节点，经验只剩 30%”的路径。空放技能、原地移动、重复开关物品、循环对话和没有新结果的采集不形成新奖励事实。

### 6.5 知识、技能、道具、状态与负重

```text
FUNCTION ACQUIRE_KNOWLEDGE(characterLineId, proposition, sourceRefs, worldRevisionId):
  REQUIRE sourceRefs total count >= 1
  REQUIRE every source ref resolves or is explicitly marked damaged with audit reason
  knowledge = immutable KnowledgeRecord(
    propositionHash,
    proposition,
    sourceRefs,
    acquiredWorldRevisionId,
    baseConfidence,
    volatility,
    dependencyRefs
  )
  append to character line; never delete for capacity or age
```

旧知识不随世界变化改写。当前可用性可以因过时或反证降低到零，但原经历和来源继续保留。知识只提供检索、判断和行动入口；它不自动授予所有权、关系、路线、许可或技能使用权。

`PROPOSED` 的技能学习与熟练：

```text
RequiredTrainingHours = CEIL_DIV(8 * Tier^2 * AccessFactorBp, 10000)
RequiredPracticeFacts = 3 * Tier

DeltaProficiency = CEIL_DIV(
  5 * ChallengeBp * OutcomeBp * NoveltyBp,
  10000^3
)
newProficiency = min(1000, oldProficiency + DeltaProficiency)
```

`AccessFactorBp`、`ChallengeBp`、`OutcomeBp` 与 `NoveltyBp` 都是规则内容冻结的非负基点；内容必须同时声明上限。缺少基点字段时不得把小数系数传入运行时。

空放和无新效果的使用增长为零。跨世恢复同一技能时：

```text
REQUIRE XP_NEXT(currentLevel) >= fixedUnlockCost
REQUIRE xpRemainder >= fixedUnlockCost
deduct cost
currentLifeProficiency = max(currentLifeProficiency, preservedProficiency)
```

七套力量共用行动外壳但不共用资源：

```text
CHECK qualification and prerequisites
-> reserve that system's real resource, medium and equipment
-> read target and local rules
-> resolve system relationship and counter-channel
-> calculate success / partial / failure / loss-of-control
-> pay every already-incurred cost regardless of success
-> write typed facts with original power-system source
```

灵炁、以太、权柄信用、旧日连接、能源、热量与模块充能不得合并成通用法力。

普通道具：

```text
ItemPotency = ROUND_HALF_UP(
  BasePotency * ConditionFactorBp * QualityFactorBp * ChargeFactorBp,
  10000^3
)

FUNCTION RESOLVE_ITEM_USE(definition, item, actor, target, operationId):
  REQUIRE ownership, target, range, line-of-sight, skill, charge and local rules legal
  REQUIRE definition declares consumeTiming IN {ON_START, ON_EFFECT, ON_SUCCESS}
  reserve item quantity/charge
  IF consumeTiming == ON_START: consume before resolution
  resolve effect and statuses
  IF consumeTiming == ON_EFFECT and effect stage reached: consume
  IF consumeTiming == ON_SUCCESS and result is success: consume
  atomically persist consumption, effect and failure consequences
```

状态唯一候选公式：

```text
delta = Potency - Resistance
ApplyChanceBp = CLAMP(
  5000 + ROUND_HALF_AWAY_ZERO(5000*delta, abs(delta)+50),
  500,
  9500
)

ActualDuration = CLAMP(
  CEIL_DIV(BaseDuration*(100+Potency), 100+Resistance),
  1,
  3*BaseDuration
)
```

每个状态必须声明阶段、持续单位、叠加规则、最大层数、抵抗通道、驱散和失效条件。一个原子行动内固定顺序为：支付开始成本 → 命中/行动结果 → 直接生命与位置效果 → 驱散 → 新状态附加 → 按“触发优先级、来源稳定 ID”执行反应 → 耐久与尾端成本 → 终点检查。反应链最大深度由规则包固定，第一版 `PROPOSED` 为 `32`，超过则整次行动回滚为内容错误。

负重候选：

```text
MassCapacityGram = 10000
  + ROUND_HALF_UP(2500*EffectiveStrength100, 100)
  + ROUND_HALF_UP(1500*EffectivePhysique100, 100)
  + ContainerSupportGram

LoadRatioBp = FLOOR_DIV(carriedMassGram*10000, MassCapacityGram)
TravelTimeMultiplierBp = 10000
  + ROUND_HALF_UP(5000*LoadRatioBp^2, 10000^2)
MoveSpeedMultiplierBp = 10000
  - ROUND_HALF_UP(3000*LoadRatioBp^2, 10000^2)
StaminaCostMultiplierBp = 10000
  + ROUND_HALF_UP(5000*LoadRatioBp, 10000)
```

`LoadRatioBp > 10000` 时不能主动移动或入场。强制事件造成超载后，只能放下、交付或使用物品。角色只输出基础值和负重比，世界或对局只应用一次倍率。

### 6.6 个人结算

```text
FUNCTION APPLY_PERSONAL_SETTLEMENT(matchResult, operationId):
  VERIFY matchResult is immutable and fact-ledger hash matches
  identity = lock matchResult.lifeIdentityId + lifeVersion
  REQUIRE settlement for matchId does not exist

  penalties = MATERIALIZE_MISSION_PENALTIES(matchResult.failureFacts)
  knowledge = EXTRACT_KNOWLEDGE_FROM_FACTS(matchResult.factLedger)
  proficiency = EXTRACT_VALID_SKILL_GROWTH(matchResult.factLedger)

  IF matchResult.characterDied:
    carriedCoin = 0
    carriedOrdinaryAssets = []
    permanentXpForNextLife = 0
    preserve only knowledge and line skill knowledge across life boundary
    keep consumed items and durability loss as already occurred
    mark pre-entry assets at death location for estate processing
  ELSE:
    carriedOrdinaryAssets = all actually acquired, carryable, non-key assets
    REQUIRE every asset has acquisition FactRef and ownership transition
    baseCoin = sum actually acquired carryable coin
    n = matchResult.characterSlice.successfulPriorCoinExtractions
    k = CLAMP(n, 0, 10)
    multiplierBp = 10000 - 9*k*k*k
    carriedCoin = FLOOR_DIV(baseCoin * multiplierBp, 10000)
    incomingXp = full valid FactXP + MissionXP, capped once
    clear match-temporary injuries and statuses

  ATOMIC_TRANSACTION:
    apply penalties that are personal and already legally established
    persist asset/coin transitions exactly once
    apply equipment durability and item consumption exactly once
    apply knowledge and skill growth exactly once
    IF alive: APPLY_EXPERIENCE using derived child operationId
    IF alive and carriedCoin > 0:
      persist one immutable IdentityNodeCoinExtractionRecord(
        identityId = identity.id,
        lifeVersion = identity.lifeVersion,
        historicalNodeId = matchResult.historicalNodeId,
        personalSettlementId = matchResult.personalSettlementId,
        settledCoin = carriedCoin
      )
    persist PersonalSettlementReceipt

  RETURN receipt
```

材料、装备、道具和经验不受重复刷取衰减；只有携出货币使用上述曲线。关键物品从不进入个人奖励位。个人结算完成后，即使正史裁决失败或以后旧正史被覆盖，也不得追回已结算普通资产、货币、经验或知识。

### 6.7 耐久与核心损毁

```text
FUNCTION APPLY_DURABILITY_LOSS(
  equipment, baseLoss, intensityBp, sourceFactRef, seedRef):
  REQUIRE baseLoss >= 1
  REQUIRE 0 <= intensityBp <= 10000
  REQUIRE sourceFactRef has not already changed this equipment version
  oldDurability = equipment.durability

  IF equipment has durability affix:
    equipment.durabilityLossHalfUnits += baseLoss
    actualLoss = FLOOR_DIV(equipment.durabilityLossHalfUnits, 2)
    equipment.durabilityLossHalfUnits = equipment.durabilityLossHalfUnits MOD 2
  ELSE:
    actualLoss = baseLoss

  equipment.durability = max(0, oldDurability - actualLoss)

  IF oldDurability > 0 AND equipment.durability == 0:
    FOR core, coreIndex IN equipment.cores ordered by stable coreId:
      roll = DRAW_BASIS_POINTS(seedRef, CORE_DAMAGE_CHECK, coreIndex)
      IF roll < 5000:
        damageRandomScore = DRAW_INT(
          seedRef, CORE_DAMAGE_VALUE, coreIndex, 0, 100)
        coreDamageValue = CALCULATE_CORE_DAMAGE_VALUE(
          core,
          intensityBp,
          plannedLoss = baseLoss,
          durabilityBefore = oldDurability,
          damageRandomScore
        )
        mark core DAMAGED(coreDamageValue) exactly once

  IF any core is DAMAGED:
    equipment.state = AWAITING_REFORGE
  ELSE IF equipment.durability == 0:
    equipment.state = BROKEN_REPAIRABLE
  RETURN equipment.state

FUNCTION CALCULATE_CORE_DAMAGE_VALUE(
  core, intensityBp, plannedLoss, durabilityBefore, damageRandomScore):
  REQUIRE plannedLoss >= 1
  REQUIRE core.tier IN 1..10
  REQUIRE damageRandomScore IN 0..100
  weights = core.persistedDamageWeightProfile
  REQUIRE weights sum to 100 AND every weight > 0

  intensityScore = ROUND_HALF_UP(intensityBp, 100)
  overkillScore = CLAMP(
    ROUND_HALF_UP(
      100 * max(0, plannedLoss - durabilityBefore),
      plannedLoss
    ),
    0,
    100
  )
  tierScore = ROUND_HALF_UP(100 * (core.tier - 1), 9)

  RETURN CLAMP(
    ROUND_HALF_UP(
      weights.intensity * intensityScore
      + weights.overkill * overkillScore
      + weights.tier * tierScore
      + weights.random * damageRandomScore,
      100
    ),
    0,
    100
  )
```

`BASELINE`：所有武器、防具和饰品都有耐久；未破防每次至少损耗 `1`，破防按烈度损耗最大耐久的 `1%..10%`；耐久词条把损耗减半，不是免疫。每个核心只在装备首次从正耐久降到零时独立做一次 `50%` 判定，停在零不会重复抽。受损核心不掉落残片；装备只能重铸。

普通自动战斗中，本节点继续使用已经冻结的战斗汇总；六边形战斗在当前原子行动完成后立即让零耐久装备对之后行动失效。

### 6.8 普通修复与重铸

```text
FUNCTION QUOTE_REPAIR(equipment, repairRecipe, worldServiceContext):
  REQUIRE equipment.state IN {DAMAGED_NOT_ZERO, BROKEN_REPAIRABLE}
  REQUIRE every core is intact
  missing = equipment.maxDurability - equipment.durability
  REQUIRE missing > 0

  FOR material IN repairRecipe.fullRepairMaterials:
    required[material] = CEIL_DIV(material.fullQuantity * missing,
                                  equipment.maxDurability)
  serviceCoin = CEIL_DIV(repairRecipe.fullServiceCoin * missing,
                         equipment.maxDurability)
  RETURN exact full-repair quote; partial repair is not offered
```

`PROPOSED`：材料和服务费统一向上取整，避免非零修复变成零成本；完整配方中数量为零的材料不被凭空加一。局外可以直接消耗材料与货币修复；局内必须存在真实修理点、服务容量和足够局内时间。

```text
FUNCTION START_REFORGE(request):
  REQUIRE request.operationId is present
  reforgeOperationId = request.operationId
  finishAt = null
  REQUIRE oldEquipment.state == AWAITING_REFORGE
  REQUIRE actor not in combat
  REQUIRE all old equipment, materials, optional new cores,
          craft plan and service slot can be exclusively reserved
  REQUIRE requestedCoreCount <= min(typeAbsoluteLimit, 10)
  REQUIRE all 6..10 core gates declared by blueprint/material/craft are satisfied
  REQUIRE request.coreReplacementPlan assigns every optional new core to exactly one:
    damaged old core slot OR legal empty expansion slot
  REQUIRE every optional new core tier IN 1..10
  REQUIRE no two new cores target the same slot
  REQUIRE every blueprint-required slot that would become empty is replaced
  preview = CALCULATE_REFORGE_PREVIEW(request)
  REQUIRE preview.craftScore >= minimum start score
  REQUIRE preview.plannedQualityAttemptCount IN 0..2
  REQUIRE preview.plannedQualityAttemptCount was determined before random draws:
    0 when qualityScore < 60 or old quality is already maximum
    1 when qualityScore IN 60..74 or only one higher quality remains
    2 when qualityScore >= 75 and at least two higher qualities remain
  REQUIRE preview.coreSlotOrder is frozen as blueprint base slots first,
    then expansion slots, each group by stable slot index
  REQUIRE each preview.scrappedBlueprintRequiredCore has exactly one replacement line
  REQUIRE each preview.scrappedExpansionCore is either replaced once or explicitly abandoned
  IF preview.hasAnyScrappedCore:
    REQUIRE request.optionalNewCores.count >= 1

  IF request.context == IN_MATCH:
    REQUIRE remainingMatchMinutes >= preview.matchMinutes
    deduct all match minutes immediately
    cancellationAllowed = false
  ELSE:
    finishAt = acceptedAt + 10 real seconds
    cancellationAllowed = true

  seedRef = CREATE_SEED_REF(REFORGE, rulesetVersion,
    [identityId, oldEquipmentId, sorted input asset IDs, craftPlanId],
    [worldRevisionId, localRuleVersions, all input versions],
    reforgeOperationId, 0)

  ATOMIC_TRANSACTION:
    lock and remove all inputs from usable inventory
    persist ReforgeOperation(
      reforgeOperationId,
      status = SUBMITTED,
      context = request.context,
      baseEquipmentId = request.oldEquipmentId,
      inputItemIds = request.inputItemIds,
      coreReplacementPlan = request.coreReplacementPlan,
      coreSlotOrder = preview.coreSlotOrder,
      plannedQualityAttemptCount = preview.plannedQualityAttemptCount,
      preview,
      seedRef,
      finishAt,
      cancellationAllowed
    )
  IF request.context == IN_MATCH:
    RETURN COMPLETE_REFORGE(reforgeOperationId)
  RETURN ReforgeOperation
```

`PROPOSED` 的核心损毁与降阶。重铸只读取耐久归零时已经冻结的损毁值，绝不重新抽取：

```text
CoreDamageValue = core.persistedCoreDamageValue
REQUIRE CoreDamageValue IN 0..100
REQUIRE CoreDamageValue source points to the durability-zero fact and saved random proof

BaseTierLoss by CoreDamageValue:
  0->0; 1..20->1; 21..40->2; 41..60->3; 61..75->4;
  76..85->5; 86..92->6; 93..97->7; 98->8; 99->9;
  100->SCRAPPED

FinalTierLoss = max(0, BaseTierLoss - CraftProtectionTier)
IF oldCoreTier - FinalTierLoss < 1: core is SCRAPPED
```

`PROPOSED` 的旧词条价值档必须在继承抽取前由同一规则包计算，禁止按文案、市场价格、装备稀有度或实现者主观判断：

```text
REQUIRE every AffixEffectComponent.effectBudgetScore IN 0..1000
REQUIRE every component.effectDirection IN {POSITIVE, DRAWBACK}
BaseValueScore = CLAMP(
  sum(positive effectBudgetScore) - sum(drawback effectBudgetScore),
  0,
  1000
)

IF affix has no numeric roll:
  RollQualityScore = BaseValueScore
ELSE:
  REQUIRE rollMin < rollMax
  REQUIRE valueDirection IN {HIGHER_IS_BETTER, LOWER_IS_BETTER}
  IF valueDirection == HIGHER_IS_BETTER:
    RollQualityScore = CLAMP(
      ROUND_HALF_UP(1000*(currentValue-rollMin), rollMax-rollMin), 0, 1000)
  ELSE:
    RollQualityScore = CLAMP(
      ROUND_HALF_UP(1000*(rollMax-currentValue), rollMax-rollMin), 0, 1000)

AffixValueScore = CLAMP(
  ROUND_HALF_UP(7000*BaseValueScore + 3000*RollQualityScore, 10000),
  0,
  1000
)
AffixValueTier = CLAMP(1 + FLOOR_DIV(AffixValueScore, 200), 1, 5)
InheritanceWeight = (6 - AffixValueTier)^2
```

因此 `0..199` 为一档最低价值，`200..399` 为二档，`400..599` 为三档，`600..799` 为四档，`800..1000` 为五档最高价值；对应继承权重固定为 `25/16/9/4/1`。每个效果组件的 `effectBudgetScore`、数值上下界和好坏方向都是 `CONTENT_REQUIRED`，缺任一项时装备内容包发布失败；固定规则效果用净效果预算本身判档，不伪造随机数值区间。

核心类型权重、工艺保护、材料损耗、结构核心上限、六至十核门槛、品质提升、词条数与词条池采用核心设定 `7.1` 的整版候选表。它们必须作为一个版本整体发布，不允许只挑对玩家有利的半张表。

```text
FUNCTION COMPLETE_REFORGE(reforgeOperationId):
  operation = lock due ReforgeOperation
  IF operation.status == COMPLETED: RETURN existing result
  REQUIRE operation.status == SUBMITTED OR IN_PROGRESS
  REQUIRE locked inputs and service decision still match hashes

  coreSuccessors = resolve intact, downgraded, scrapped and new cores
    strictly by frozen coreReplacementPlan and coreSlotOrder
  materialLoss = draw each declared material-loss slot once
  quality = old quality floor + exactly preview.plannedQualityAttemptCount
    eligible upgrade draws, stopping after the first failed prerequisite draw
  affixValueTiers = calculate every old affix by the frozen formula above
  inheritedAffixType = weighted draw one old type using
    InheritanceWeight = (6 - AffixValueTier)^2;
    if no old affix, use durability affix
  finalAffixes = draw without replacement from material, core,
    craft and equipment pools; fill shortage from fallback pool
  recalculate every numeric affix from new tier, quality, materials and craft

  REQUIRE product is structurally valid
  ATOMIC_TRANSACTION:
    permanently destroy old equipment identity and consumed inputs
    preserve intact core identities where rules say they survive
    create new equipment ID and new name
    persist predecessorEquipmentId, history pointer, all draws and losses
    deliver new equipment to identity or in-match inventory
    mark operation COMPLETED and release service slot
  RETURN new equipment

FUNCTION CANCEL_REFORGE(reforgeOperationId, cancelOperationId):
  operation = lock ReforgeOperation
  IF operation.status == CANCELLED:
    RETURN existing cancellation result
  REQUIRE operation.context == OUT_OF_MATCH
  REQUIRE operation.cancellationAllowed == true
  REQUIRE operation.status IN {SUBMITTED, IN_PROGRESS}
  REQUIRE operation.finishAt has not already been committed by completion worker

  ATOMIC_TRANSACTION:
    permanently destroy old equipment identity
    consume all locked materials, optional new cores and fees
    persist resultEquipmentId = null
    mark operation CANCELLED
    release service slot
  RETURN CancelledWithoutRefund

FUNCTION RETIRE_OR_DISMANTLE_EQUIPMENT(
  equipmentId, mode, optionalServiceDecision, operationId):
  equipment = lock owned equipment
  REQUIRE equipment.state IN {AWAITING_REFORGE, BROKEN_REPAIRABLE}
  REQUIRE equipment is not in combat, match-entry lock, trade or another service
  REQUIRE mode IN {RETIRE, DISMANTLE}

  IF mode == RETIRE:
    outputs = []
  ELSE:
    REQUIRE optionalServiceDecision is valid for this equipment and ruleset
    REQUIRE a versioned dismantle recipe exists
    outputs = only recipe-declared recoverable non-core materials
    outputs += intact cores only when their blueprint slots are declared detachable
    REQUIRE no DAMAGED or SCRAPPED core creates a core fragment or core output

  ATOMIC_TRANSACTION:
    permanently destroy equipment identity
    consume every non-output component and all damaged/scrapped cores
    create each declared output once with this operation as source
    persist EquipmentRetirementRecord(mode, inputs, outputs, serviceDecisionRef)
  RETURN record
```

未取消的重铸必定生成产物，品质与词条看随机；玩家取消局外操作时旧装备、材料、新核心和费用全部不退，且不生成装备。到期完成和取消竞争同一把 `ReforgeOperation` 锁，先提交者生效：已经完成不能取消，已经取消的到期任务只能空操作。服务器技术失败不是取消：继续使用原操作和原种子；永久不可恢复时退回系统仍锁定的输入，不把技术故障写成玩家损失。蓝图允许零核心时，产品可以合法生成零核心装备；蓝图要求至少一个核心而现有核心全部报废、角色又不投入新核心时，重铸必须在提交前拒绝，玩家只能以后补齐核心或走退役/拆解路径。

### 6.9 正史绑定的关系与传说

```text
FUNCTION APPLY_CANON_EFFECTS(canonDecision, operationId):
  VERIFY decision and affected FactRefs

  FOR invalidatedDeedRef IN canonDecision.invalidatedCanonDeeds:
    append GameEvent(
      type = LegendDeedInvalidated,
      targetLegendDeedId = invalidatedDeedRef.id,
      sourceCanonDecisionId = canonDecision.id
    ); never delete original audit row

  FOR deedFact IN canonDecision.newCanonDeeds:
    REQUIRE deedFact describes an action that actually occurred
    REQUIRE deedFact is not speech-only, witness-only, rumor or attribution
    append LegendDeed(sourceCanonId, sourceFactRef, themes, moralAxes, magnitude)

  apply canon-bound relation, office, permission and shared wanted effects
  rebuild projections only from currently effective source events
  RETURN CanonEffectReceipt
```

传说只看当前正史中角色实际做了什么。说过什么、谁看见、是否传播、公众怎样归因，都不产生传说度。角色本人的事迹节点被覆盖后，对应传说失效重算；仅由历史惯性替换后续事件的前置 NPC 时，后续当前正史里的角色实际事迹继续保留。

`PROPOSED` 的明确主倾向：某主题至少占有效总量 `40%`，且至少为第二主题的 `1.5` 倍。主题映射表与善恶、秩序混乱轴是 `CONTENT_REQUIRED`。

### 6.10 封存奖励应用

```text
FUNCTION APPLY_ENTITLEMENT(decision, operationId):
  VERIFY_FOREIGN_DECISION(decision, world, DAILY_ENTITLEMENT)
  REQUIRE decision.slots.count == 5
  identity = load decision.beneficiaryIdentityId + lifeVersion

  FOR slot IN slotIndex ascending:
    IF EntitlementEffect(slot.slotKey) exists: CONTINUE

    IF identity was alive at decision.cutoffSequence:
      IF identity is still active:
        apply coin and assets to identity/out-of-match claim storage
        APPLY_EXPERIENCE(slot.xp, child operation by slotKey)
        disposition = ACTIVE_IDENTITY
      ELSE:
        // PROPOSED：资格在截止时已经成立，迟到结果属于旧人生遗产，不转给下一世。
        append coin and asset effects to terminated life's estate operation
        APPEND_ARCHIVED_EXPERIENCE(
          identity.id,
          decision.beneficiaryLifeVersion,
          slot.xp,
          sourceRef = slot.slotKey,
          operationId = STABLE_ID(slot.slotKey, "archived-experience")
        )
        disposition = TERMINATED_LIFE_AND_ESTATE

      persist EntitlementEffectRecord(
        slotKey,
        targetIdentityId = identity.id,
        targetLifeVersion = decision.beneficiaryLifeVersion,
        estateOperationRef when terminated,
        disposition
      ) exactly once

  RETURN EntitlementReceipt(all five slot states)
```

```text
FUNCTION APPEND_ARCHIVED_EXPERIENCE(
  identityId, lifeVersion, incomingXp, sourceRef, operationId):
  REQUIRE incomingXp >= 0
  identity = load exactly identityId + lifeVersion
  REQUIRE identity.status == TERMINATED
  REQUIRE sourceRef has not granted archived XP under another operation

  persist immutable ExperienceLedgerEntry(
    identityId,
    lifeVersion,
    sourceRef,
    incomingXp,
    disposition = ARCHIVED_HISTORY_ONLY,
    resultingLevel = identity.finalLevel,
    resultingXpRemainder = identity.finalXpRemainder,
    operationId
  ) once
  DO NOT change LevelAndXpState, skill queue, CharacterLine or next identity
  RETURN entry
```

封存收益权由世界拥有，`SealedEntitlement` 只引用受益身份与人生版本。角色不能创建、转让或停止收益权。五份经验按槽位 `0..4` 依次处理：受益身份仍活动时进入统一经验算法；截止后才终止而迟到应用时，只追加上述 `ExperienceLedgerEntry(disposition=ARCHIVED_HISTORY_ONLY)`，不再升级旧身份，也不转给下一世。每个槽位都有独立回执和恢复点。

### 6.11 死亡、遗产与下一世

```text
FUNCTION CLASSIFY_LIFE_TERMINAL(
  identityId, lifeVersion, sourceRef, rulesetVersion, operationId):
  identity = load exactly identityId + lifeVersion
  REQUIRE sourceRef resolves to one atomically committed MatchFact
          or one published WorldLifeChangeDecision
  REQUIRE sourceRef subject is exactly identityId + lifeVersion
  REQUIRE sourceRef ruleset/content version resolves

  IF sourceRef does not declare ENDS_LIFE_IDENTITY:
    RETURN NotTerminal(MISSING_TERMINAL_DECLARATION)
  IF sourceRef outcome IN {
    UNCONSCIOUS, ASLEEP, IMPRISONED, CONTROLLED, CURABLE_PETRIFICATION,
    WOUNDED, DISARMED, LOST_OFFICE, ACTIVE_MATCH, TEMPORARY_RESOURCE_LOCK
  }:
    RETURN NotTerminal(TEMPORARY_INCAPACITY)
  IF sourceRef is not PHYSICAL_DEATH AND
     sourceRef.sameIdentityRecoveryPredicate != IMPOSSIBLE:
    RETURN NotTerminal(RECOVERY_PATH_EXISTS)

  terminalKind = sourceRef is PHYSICAL_DEATH
    ? PHYSICAL_DEATH
    : IRREVERSIBLE_IDENTITY_END
  decisionId = STABLE_ID("life-terminal", identityId, lifeVersion, sourceRef.stableId)
  persist immutable LifeTerminalDecision once(
    decisionId,
    identityId,
    lifeVersion,
    sourceRef,
    terminalKind,
    rulesetVersion,
    decisionHash = CANONICAL_HASH(all above),
    operationId
  )
  RETURN LifeTerminalDecision

FUNCTION MERGE_DEATH_SOURCES(identityId, lifeVersion,
                             lifeTerminalDecisions,
                             optionalMatchDeathFact,
                             optionalLifeChangeReceipt):
  REQUIRE lifeTerminalDecisions.count >= 1
  REQUIRE every decision is accepted, immutable and matches identityId + lifeVersion
  REQUIRE optionalMatchDeathFact is the source of exactly one accepted decision, if present
  REQUIRE optionalLifeChangeReceipt applies a WorldLifeChangeDecision that is the source
          of exactly one accepted decision, if present
  ACQUIRE identityId + lifeVersion death lock
  IF DeathTransaction exists: merge only previously absent source ref

  persist exactly one DeathTransaction(
    identityId,
    lifeVersion,
    lifeTerminalDecisionIds,
    terminalKind = PHYSICAL_DEATH if any decision is PHYSICAL_DEATH
                   else IRREVERSIBLE_IDENTITY_END,
    matchDeathFactRef,
    lifeChangeReceiptId
  )
  RETURN transaction
```

`LifeTerminalDecision` 只负责证明某个来源是否足以永久结束这一世；`DeathTransaction` 仍是合并全部已接受来源后的唯一终局原因真相。`LifeTerminationRecord` 不再另存可冲突的 `causeRef`；展示分类从死亡事务的 `terminalKind` 派生。昏迷、监禁、控制、重伤和其他仍有恢复路径的状态不得创建终局决定、停止收益或触发转世。

```text
FUNCTION FREEZE_TERMINATING_IDENTITY(
  deathTransactionId, expectedLifeVersion, operationId):
  deathTransaction = load exactly deathTransactionId
  REQUIRE deathTransaction.lifeVersion == expectedLifeVersion
  identity = lock deathTransaction.identityId + expectedLifeVersion

  IF TerminatingIdentityReceipt(operationId) exists:
    RETURN existing receipt
  REQUIRE identity.status IN {ACTIVE, INCAPACITATED_ENDING_LIFE}

  ATOMIC_TRANSACTION:
    identity.status = TERMINATING
    revoke authority to start matches, actions, trades, services,
      repairs, reforges, skill unlocks and voluntary asset transfers
    preserve already committed costs and already accepted service operations
    freeze wallet, asset, property, debt, location and active-operation refs
      into EstateReferenceSnapshot
    persist TerminatingIdentityReceipt(
      operationId,
      deathTransactionId,
      identityId = identity.id,
      lifeVersion = expectedLifeVersion,
      estateReferenceSnapshotId,
      frozenAtSequence
    )

  RETURN receipt

FUNCTION TERMINATE_LIFE(
  deathTransaction, terminatingReceipt, estateDecision, operationId):
  identity = lock deathTransaction.identityId + deathTransaction.lifeVersion
  REQUIRE identity not already terminated by another transaction
  REQUIRE identity.status == TERMINATING
  REQUIRE terminatingReceipt.deathTransactionId == deathTransaction.id
  REQUIRE terminatingReceipt identity and lifeVersion match
  VERIFY_FOREIGN_DECISION(estateDecision, world, DEATH_ESTATE)
  REQUIRE estateDecision.deathTransactionId == deathTransaction.id
  REQUIRE estateDecision is accepted and old ownership is frozen

  ATOMIC_TRANSACTION:
    set identity.status = TERMINATED
    detach it from CharacterLine.currentIdentityId
    persist LifeTerminationRecord(
      terminatedIdentityId,
      deathTransactionId,
      estateOperationRef,
      terminatedAtSequence
    )
    persist all cross-life knowledge and locked skill knowledge
    set CharacterLine.status = AWAITING_NEXT_LIFE

  RETURN LifeTerminationRecord

FUNCTION ISSUE_NEXT_LIFE(terminationRecord, genesisRequest, operationId):
  REQUIRE terminationRecord belongs to this CharacterLine's latest generation
  REQUIRE no LifeSuccessionLink exists for terminationRecord

  IF genesisRequest == AwaitingPopulation:
    set CharacterLine.status = AWAITING_POPULATION
    RETURN AwaitingPopulation

  newIdentity = ISSUE_LIFE(characterLine, genesisRequest, operationId)
  persist immutable LifeSuccessionLink(
    terminationRecordId,
    previousIdentityId = terminationRecord.terminatedIdentityId,
    nextIdentityId = newIdentity.identityId
  )
  RETURN newIdentity
```

`PROPOSED`：用独立不可变 `LifeSuccessionLink` 解决延迟出生。`LifeTerminationRecord` 不因未来人口出现而修改；下一世真正创建时再追加链接。下一世只需等待遗产决定被正式受理并冻结旧所有权，不需要等每件房产和债务最终分配完毕。下一世不是旧身份的法定自动继承人。

### 6.12 角色不变量

```text
FUNCTION ASSERT_CHARACTER_INVARIANTS(state):
  REQUIRE each CharacterLine has at most one active currentIdentityId
  REQUIRE active identity belongs to exactly one CharacterLine
  REQUIRE xpRemainder >= 0 and xpRemainder < XP_NEXT(level)
  REQUIRE unallocatedAttributePoints >= 0
  REQUIRE no locked inherited skill is usable
  REQUIRE no asset is owned by both a LifeIdentity and world stock
  REQUIRE no key item is in character inventory or reward storage
  REQUIRE historical-match entry contains no unequipped backup equipment
  REQUIRE two-handed weapon excludes off-hand equipment
  REQUIRE durability is within 0..max and core zero-crossing check runs once
  REQUIRE awaiting-reforge equipment cannot be ordinarily repaired
  REQUIRE each match has at most one PersonalSettlementReceipt
  REQUIRE each entitlement slot affects the character/estate at most once
  REQUIRE every LifeTerminalDecision points to one committed source for same identity version
  REQUIRE no recoverable or temporary incapacity has a LifeTerminalDecision
  REQUIRE each life version has at most one DeathTransaction and termination record
  REQUIRE every LifeSuccessionLink points from one terminated life to one later identity
  REQUIRE CharacterLine and Account own no ordinary assets by proxy
```

## 7. 游戏对局核心伪代码

游戏对局只拥有一场历史节点实例：三个任务报价、任务选择、入场快照、地区细分地图、局内时间、玩家与 NPC 意图、事实账、战斗、任务状态、评价、个人结算输入和候选历史。对局不能直接修改当前世界或角色永久资产。

### 7.1 固定三个入口任务

```text
FUNCTION OFFER_TASKS(worldContext, characterTaskProfile, operationId):
  VERIFY both signed inputs and versions
  REQUIRE worldContext.taskOpportunityPool has at least 3 eligible tasks

  eligible = []
  FOR task IN task pool stable order:
    IF identity cannot contact any public/discoverable entrance: CONTINUE
    IF required location is absent and no discoverable route exists: CONTINUE
    IF task contradicts frozen default history: CONTINUE
    IF irreplaceable legal/species/identity qualification is absent: CONTINUE
    // Attribute, combat power and equipment are deliberately not checked here.

    fit = ROUND_HALF_UP(
      35*task.HistoricalRelevance
      + 20*IDENTITY_ACCESS(task, characterTaskProfile)
      + 15*RELATIONSHIP_FIT(task, characterTaskProfile)
      + 10*KNOWLEDGE_FIT(task, characterTaskProfile)
      + 20*LEGEND_FIT(task, characterTaskProfile),
      100
    )
    APPEND task with fit

  REQUIRE eligible has at least 3 tasks across at least 2 objective families
  seedRef = CREATE_SEED_REF(
    purpose = TASK_OFFER,
    rulesetVersion,
    stableEntityIds = [worldContext.nodeId, characterTaskProfile.identityId],
    inputVersions = [
      worldContext.nodeVersionId,
      worldContext.taskOpportunityPoolVersion,
      characterTaskProfile.lifeVersion
    ],
    operationId,
    logicalAttemptOrdinal = 0
  )

  selected = []
  IF character has a dominant legend theme matching eligible tasks:        // PROPOSED
    firstPool = matching tasks
  ELSE:
    firstPool = eligible

  FOR slotIndex FROM 0 TO 2:
    pool = slotIndex == 0 ? firstPool : eligible excluding selected
    FOR task IN pool:
      diversity = objectiveFamily not yet selected ? 100 : 25
      weight = max(1, task.fit)^2 * diversity
    chosen = WEIGHTED_PICK_ONE(seedRef, TASK_OFFER_SLOT, slotIndex, pool)
    APPEND chosen; remove without replacement

  IF selected contains only one objective family:
    replacementPool = unselected tasks of another family with their weights
    selected[2] = WEIGHTED_PICK_ONE(
      seedRef, TASK_OFFER_DIVERSITY_REPLACEMENT, 0, replacementPool)

  persist immutable MatchOfferSet by nodeVersion + poolVersion + lifeIdentityId
  REQUIRE selected.count == 3 and all IDs distinct
  RETURN offer set
```

世界在节点发布时先冻结 `frozenTaskOpportunityPoolSize`，并生成恰好 `6..12` 条机会；对局只读取这份池，绝不根据 `ImpactTier` 重算数量。入场完整性检查要求实际机会数与该冻结值完全相等；按当前身份过滤后必须仍有至少 `3` 条合法机会，最终报价固定选出恰好 `3` 条。前一项阻止残缺或多写的节点进入报价，后一项保证当前身份能够得到完整三选一。重新打开、升级、换装、卸装、断线和技术重试都返回同一组三项。只有任务池版本真实变化，或改用新人生身份，才生成新报价。每个任务机会的发布者、受益者、冲突对象、入口、成功/替代/失败谓词、惩罚、奖励来源、评分贡献与故事指针都是 `CONTENT_REQUIRED`。

### 7.2 选择任务、建局与地图

```text
FUNCTION START_MATCH(offerSet, selectedTaskId, worldSlice, characterSlice, operationId):
  REQUIRE selectedTaskId is exactly one of offerSet.taskOfferIds
  REQUIRE offer set, world slice and character slice refer to same node/life versions
  REQUIRE characterSlice.entryCombatPower <= worldSlice.maxEntryPower
  REQUIRE characterSlice contains no backup equipment

  matchId = STABLE_ID("match", operationId)
  mission = FREEZE_MISSION_CONTRACT(selectedTaskId)
  rootSeedRef = CREATE_SEED_REF(
    purpose = MATCH_ROOT,
    rulesetVersion,
    stableEntityIds = [matchId, nodeId, selectedTaskId],
    inputVersions = [
      offerSet.version,
      worldSlice.sourceWorldRevisionId,
      characterSlice.sourceLifeVersion,
      worldSlice.sliceHash,
      characterSlice.sliceHash
    ],
    operationId,
    logicalAttemptOrdinal = 0
  )

  map = GENERATE_REGION_MAP(worldSlice, mission, rootSeedRef)
  totalMinutes = mission.timeBudgetMinutes
  REQUIRE totalMinutes in 21600..43200                 // 360..720 小时

  snapshot = immutable MatchSnapshot(
    worldSliceId = worldSlice.id,
    characterSliceId = characterSlice.id,
    worldSliceHash = worldSlice.sliceHash,
    characterSliceHash = characterSlice.sliceHash,
    selected MissionContract only,
    map,
    rootSeedRef,
    totalMinutes,
    remainingMinutes = totalMinutes
  )
  commit character entry lock
  persist initial FactLedger and match state ACTIVE
  RETURN MatchView
```

`PROPOSED` 的地图数量：

```text
ImpactTier = worldSlice.impactTier  // 世界节点生成时冻结，禁止对局重算
MapNodeCount = CLAMP(
  7 + (ImpactTier - 1) + FLOOR_DIV(FactionCount - 1, 2),
  7,
  12
)

ConnectionCount = CLAMP(
  MapNodeCount + CEIL_DIV(MapNodeCount, 3),
  MapNodeCount - 1,
  16
)
```

地图必须全部可达，并至少承载入口/指挥、人物关系、信息证据、普通资源、普通战斗、补给/修理或安全休整、决定性精英/Boss 七类功能。除“唯一通道”本身就是冲突核心外，入口到决定性地点至少有两条合法路线。每个地点和连接都必须指向真实历史地点、临时营地、封锁线或灾害事实。

### 7.3 统一意图裁决

```text
FUNCTION SUBMIT_MATCH_INTENT(matchId, rawIntent, expectedMatchVersion, operationId):
  match = lock active match at expectedMatchVersion
  REQUIRE actor is player identity or an in-match NPC/system actor
  REQUIRE match has not frozen a terminal result

  intent = NORMALIZE_TO_TYPED_INTENT(rawIntent)
  legality = CHECK_LEGALITY(
    actor, target, location, knowledge, ownership, permission,
    range, line-of-sight, current rules and declared action definition
  )
  IF illegal:
    RETURN Rejection before time/resource consumption

  inputs = FREEZE_ACTION_INPUTS(intent, match)
  capability = CALCULATE_CAPABILITY(inputs)
  difficulty = CALCULATE_DIFFICULTY(inputs, match.remainingMinutes)
  variance = DRAW_INT(actionSeed, ACTION_VARIANCE, 0, -10, 10)
  outcome = CALCULATE_ACTION_OUTCOME(capability, difficulty, variance, inputs)
  consequence = CALCULATE_CONSEQUENCE(inputs, outcome)

  costs = MATERIALIZE_ALL_COSTS(intent, outcome, consequence)
  REQUIRE actor can pay every on-start cost and reserve conditional costs

  eventBatch = []
  APPEND MatchIntentAccepted
  APPEND all CostFact events in declared cost order
  APPEND OutcomeFact and resulting state facts
  APPEND time advancement fact
  APPEND all due NPC/environment intents and their facts
  APPEND mission/branch/story-thread predicate facts
  terminal = CHECK_MATCH_TERMINAL_AFTER_BATCH(projected state)

  ATOMIC_TRANSACTION:
    append eventBatch to FactLedger in that order
    update match aggregate and version
    persist terminal transition if any

  RETURN ActionResolution(outcome, facts, time, terminal)
```

对局模块为 NPC、自燃状态、环境变化和自动战斗同样签发系统 `MatchIntent`。因此每条事实都有来源意图，但来源意图不一定来自玩家。

`PROPOSED` 的非战斗行动公式：

```text
REQUIRE Required > 0
ComponentRatioBp = CLAMP(FLOOR_DIV(Actual * 10000, Required), 0, 20000)
ComponentScore = ROUND_HALF_UP(ComponentRatioBp, 200)
REQUIRE sum(ComponentWeightBp) == 10000
Capability = ROUND_HALF_UP(
  sum(ComponentWeightBp * ComponentScore),
  10000
)

REQUIRE totalMinutes > 0 AND 0 <= remainingMinutes <= totalMinutes
TimePressure = ROUND_HALF_UP(
  100 * (totalMinutes - remainingMinutes),
  totalMinutes
)
Difficulty = ROUND_HALF_UP(
  4000*BaseDifficulty + 2500*ActiveOpposition +
  2000*EnvironmentDifficulty + 1500*TimePressure,
  10000
)

Margin = Capability - Difficulty + CLAMP(StatusModifier, -20, 20) + Variance

Margin >= 15     -> SUCCESS, Quality = CLAMP(50+Margin, 65, 100)
-14 <= Margin<15 -> PARTIAL, Quality = CLAMP(50+Margin, 36, 64)
Margin <= -15    -> FAILURE, Quality = CLAMP(50+Margin, 0, 35)
```

```text
Risk = ROUND_HALF_UP(
  3000*Threat + 2500*Exposure + 2000*Irreversibility +
  1500*TimePressure + 1000*ResourceFragility,
  10000
)

OutcomeAdjustment = SUCCESS:-25, PARTIAL:0, FAILURE:+25, LOSS_OF_CONTROL:+40
Consequence = CLAMP(Risk + OutcomeAdjustment - SafetyMitigation, 0, 100)
```

后果只能从行动定义在发布时登记的档位表选择，不能由故事模型临时编造。

### 7.4 局内时间与行动时钟

```text
EfficiencyBp = CLAMP(7500 + 50*Capability, 7500, 12500)
ActionMinutes = max(
  15,
  15 * CEIL_DIV(
    BaseMinutes * ScaleBp * EnvironmentBp,
    15 * EfficiencyBp * 10000
  )
)
```

`ScaleBp` 与 `EnvironmentBp` 是非负基点，`10000` 为中性值。行动时间只在上述最后一个 `CEIL_DIV` 取整一次。

自由地图等待 Agent 思考不推进时间。短行动最低十五分钟；探索固定 `120` 分钟；完整休整固定 `360` 分钟；普通自动战斗每完整现实秒固定推进 `120` 分钟；六边形入场 `30` 分钟、每回合 `10` 分钟、胜负后善后最多 `30` 分钟。

```text
FUNCTION ADVANCE_MATCH_TIMELINE(match, elapsedMinutes):
  REQUIRE elapsedMinutes >= 0
  newTime = max(0, match.remainingMinutes - elapsedMinutes)

  FOR scheduled event whose dueAt is crossed, ordered by dueAt then stable ID:
    issue and resolve its system MatchIntent

  update conflict pressures and task predicates
  match.remainingMinutes = newTime
```

非中断行动在开始前必须能支付完整时间；模板声明为可中断的采集、救援、劳动或制造只执行完整十五分钟块并只发对应产出。移动默认不可中断。普通自动战斗可以在剩余不足 `120` 分钟时开始；第一个完整结算秒把时间扣至零，再按其节点终点顺序判断。

### 7.5 探索、事实、NPC 与对局叙事

```text
FUNCTION EXPLORE_MAP_NODE(match, mapNodeId, operationId):
  REQUIRE mapNode not explored by this match before
  REQUIRE remainingMinutes >= 120
  candidates = facts already present or discoverable at this location:
    enemies, NPCs, routes, terrain, local rules, items,
    resources, evidence, facilities and source credibility
  REQUIRE candidates has at least 5 distinct sourced facts
  selected = deterministic pick without replacement exactly 5
  spend 120 minutes, mark explored, append five DiscoveryFacts
  RETURN selected
```

精英/Boss 标签不直接展示；痕迹、指挥链、异常能量、封锁强度和证词可以让 Agent 自行判断风险。

每个前景 NPC 在 `WorldMatchSlice` 中冻结一个 `MatchNpcSnapshot`：

```text
MatchNpcSnapshot:
  matchNpcId
  sourceNpcId + sourceNpcVersionId
  frozenKnowledgeSnapshotId + frozenKnowledgeHash
  matchNpcPolicySnapshotId
  initialGoals, obligations, relationships, resources and location

MatchNpcPolicySnapshot:
  matchNpcPolicySnapshotId
  sourceNpcPolicyVersionId
  candidateActionTemplateRefs 1..*
  hardPreconditionRefs, forbiddenPredicateRefs
  goalWeights, riskPreference, emergencyActionRefs
  minimumPremiseConfidence = 500       // 知识量纲 0..1000
  emergencyMinimumPremiseConfidence = 300
  emergencyRiskSurcharge = 20          // 局内风险量纲 0..100
  ordinaryUtilityThreshold = 0
  BaseCadenceMinutes IN 15..1440       // 局内分钟；前景 NPC 为 15 分钟至 24 小时
  tieBreakRuleVersionId
```

基础知识快照永不修改；NPC 在本局新观察到的事实进入 `MatchNpcKnowledgeOverlay`。有效知识只是“基础快照 + 按事实序号追加的本局观察”产生的确定性投影，不是用新事实覆盖或改写旧世界知识。

```text
FUNCTION BUILD_EFFECTIVE_MATCH_NPC_KNOWLEDGE(npc, matchTime):
  base = LOAD_IMMUTABLE_KNOWLEDGE_SNAPSHOT(
    npc.frozenKnowledgeSnapshotId,
    npc.frozenKnowledgeHash
  )
  overlay = MatchNpcKnowledgeOverlay rows for npc
            WHERE observedAtMatchTime <= matchTime
            ORDER BY observedAtMatchTime, sourceFactSequence, evidenceId
  VERIFY every overlay row points to a fact this NPC could legally observe
  RETURN PROJECT_BELIEFS(base evidence + overlay evidence)

FUNCTION SELECT_NPC_ACTION_BY_CANONICAL_ORDER(
  candidates, npcStableId, decisionTime, decisionContextId, policyVersionId,
  parentSeedRef, context):
  REQUIRE context IN {WORLD, MATCH}
  ordered = SORT candidates by actionTemplateId
  decisionSeedRef = DERIVE_CHILD_SEED_REF(
    parentSeedRef,
    purpose = context == WORLD
      ? WORLD_NPC_ACTION_TIE_BREAK
      : MATCH_NPC_ACTION_TIE_BREAK,
    normalizedInputs = [npcStableId, decisionTime, decisionContextId,
                        policyVersionId,
                        HASH(ordered stable action IDs and scores)]
  )
  FOR candidateIndex FROM 0 TO ordered.count - 1:
    ordered[candidateIndex].tieTicket = DRAW_INT(
      decisionSeedRef,
      context == WORLD
        ? WORLD_NPC_ACTION_TIE_BREAK
        : MATCH_NPC_ACTION_TIE_BREAK,
      candidateIndex,
      0,
      2147483647
    )
  selected = first after sorting by:
    Utility descending,
    Urgency descending,
    tieTicket ascending,
    actionTemplateId ascending
  selected.decisionSeedRef = decisionSeedRef
  selected.policyVersionId = policyVersionId
  RETURN selected

FUNCTION RESOLVE_DUE_NPC_ACTION(npc, matchTime):
  policy = LOAD_MATCH_NPC_POLICY_SNAPSHOT(npc.matchNpcPolicySnapshotId)
  knowledge = BUILD_EFFECTIVE_MATCH_NPC_KNOWLEDGE(npc, matchTime)
  candidates = ENUMERATE_FROM_POLICY(policy, knowledge, npc.currentMatchState)
  legalActions = []

  // 下列十一个评分输入全部是 0..100 的局内即时量，不得传入世界侧 0..1000 指标。
  Urgency = ROUND_HALF_UP(
    3500*npc.GoalPressure + 2500*npc.DeadlinePressure +
    2000*npc.PersonalThreat + 1000*npc.ResourceReadiness +
    1000*npc.EmotionalCommitment,
    10000
  )
  REQUIRE Urgency IN 0..100

  FOR action IN candidates stable actionTemplateId order:
    IF location, target, hard predicate, time, permission or resource gate fails:
      CONTINUE
    IF any action.requiredBelief has no entry in knowledge:
      CONTINUE
    premiseConfidence = action.requiredBeliefs is empty
      ? 1000
      : minimum usableConfidence of action.requiredBeliefs
    IF premiseConfidence < policy.minimumPremiseConfidence:
      IF action is registered emergency AND
         premiseConfidence >= policy.emergencyMinimumPremiseConfidence:
        action.Risk = CLAMP(
          action.Risk + policy.emergencyRiskSurcharge, 0, 100
        )
      ELSE:
        CONTINUE

    action.Survival = CALCULATE_MATCH_NPC_SURVIVAL_SCORE(
      action, npc.currentMatchState, action.Risk
    )
    REQUIRE action.Risk IN 0..100 AND action.Survival IN 0..100

    action.Utility = ROUND_HALF_UP(
      3500*action.OwnGoalProgress + 2500*action.Survival +
      1500*action.Obligation + 1000*action.RelationshipAlignment +
      1000*action.ResourceConservation + 500*action.InformationGain,
      10000
    )
    REQUIRE every utility input IN 0..100
    action.Urgency = Urgency
    IF action.Utility > policy.ordinaryUtilityThreshold OR
       action is registered mandatory emergency:
      APPEND action TO legalActions

  IF legalActions is empty:
    nextCadenceMinutes = max(
      15,
      15 * CEIL_DIV(
        policy.BaseCadenceMinutes *
        CLAMP(12500 - 100*Urgency, 2500, 12500),
        15 * 10000
      )
    )
    schedule next NPC decision and RETURN NoAction

  decisionContextId = STABLE_ID(
    "match-npc-decision",
    MatchSnapshot.snapshotId,
    npc.matchNpcId,
    matchTime
  )
  selected = SELECT_NPC_ACTION_BY_CANONICAL_ORDER(
    legalActions,
    npc.sourceNpcId,
    matchTime,
    decisionContextId,
    policy.matchNpcPolicySnapshotId,
    MatchSnapshot.seedBundle.npcSeedRef,
    context = MATCH
  )
  intent = SIGN_SYSTEM_MATCH_INTENT(
    actorRef = npc.matchNpcId,
    sourceRef = policy.matchNpcPolicySnapshotId,
    requiredKnowledgeVersionRefs = selected.requiredBeliefVersionIds,
    selectedAction = selected,
    seedRef = selected.decisionSeedRef
  )
  resolution = RESOLVE_MATCH_INTENT(intent)  // 与玩家、Agent、自动战斗走同一函数

  nextCadenceMinutes = max(
    15,
    15 * CEIL_DIV(
      policy.BaseCadenceMinutes *
      CLAMP(12500 - 100*Urgency, 2500, 12500),
      15 * 10000
    )
  )
  schedule next decision at matchTime + nextCadenceMinutes
  RETURN resolution
```

第 7.5 节的 `SELECT_NPC_ACTION_BY_CANONICAL_ORDER` 是 NPC 同分裁决的唯一权威。世界候选、对局候选和数据模型只能引用该顺序，不得再写“stableId + seed”或另一组临时字段。普通行动要求 `Utility > 0`；只有策略中明确登记的强制紧急行动可以在不大于零时继续尝试，并仍须满足硬条件与真实成本。

局内 `Risk` 不是第七个效用权重项。它先进入版本化生存评分函数并降低 `Survival`，随后还作为行动裁决的危险输入；因此紧急知识例外增加 `20` 点风险会真实降低选择偏好并提高执行代价，不能只改一个无人读取的字段。

NPC 不读取玩家隐藏道具、未说出口的计划或服务端秘密。玩家一次行动推进六小时，NPC 在同一六小时轴上完成到期动作，不再把玩家时间额外顺延六小时。

活动对局不会锁住世界 NPC。年度推演可以为同一 `sourceNpcId` 发布迁移、受伤、死亡或归档的新 `NpcVersion`；本局仍只读取 `MatchNpcSnapshot`。结算和正史裁决验证的是“来源 NPC 稳定身份与冻结版本当时存在”，不能因其当前版本已经死亡或迁走而拒绝本局。候选成为正史后，WorldCore 再用历史惯性把该历史结果与当前较晚世界闭合；闭合失败只让正史进入待恢复，不撤销个人结算，也不修改活动对局事实。NPC 不建立 `PendingLifeChange`：该队列只用于玩家当世身份，避免玩家通过长期占用历史对局冻结共享 NPC。

`FactLedger` 只增不改，每条事实保存行动者、目标、地点、方法、意图、成本、前后状态、因果父事实、知识可见范围、任务/评价标签、随机证明。错误通过一条纠正事实抵消，不能静默改写。

剧情分支只在事实改变目标状态、NPC 生死/立场、资源/所有权、关系、证据、路线、规则、阵营、剩余时间或评价依据时成立。只改变对白语气不建立分支、不加分。故事阶段和 StoryThread 只读取事实，不反向生成 Boss、援军、死亡或关键物品。

### 7.6 普通自动战斗汇总

```text
FUNCTION DERIVE_AUTO_COMBAT_SUMMARY(match, encounter):
  profile = current valid physical combat profile at encounter entry
  enemySet = enemies that can actually reach, target and attack actor under
             current terrain, range, route and local rules

  A = maximum single attack among enemySet, or 0
  Eas = sum attackSpeed among enemySet
  Ems = maximum moveSpeed among enemySet, or 0
  D = profile.defense
  Cms = profile.moveSpeed

  attackSpeedAdvantageBp = SPEED_ADVANTAGE_BP(Eas, Cms)
  moveSpeedAdvantageBp = SPEED_ADVANTAGE_BP(Ems, Cms)
  attackFrequencyBp = 10000 + ROUND_HALF_AWAY_ZERO(
    2500 * attackSpeedAdvantageBp,
    10000
  )
  pursuitBp = 10000 + ROUND_HALF_AWAY_ZERO(
    1500 * moveSpeedAdvantageBp,
    10000
  )
  REQUIRE attackFrequencyBp IN 7500..12500
  REQUIRE pursuitBp IN 8500..11500

  IF A <= D:
    lifeLossPerSecond = 0
    intensityBp = 0
    baseDurabilityLoss[equipment] = 1 for every equipped item
  ELSE:
    penetrationBp = D > 0
      ? CLAMP(ROUND_HALF_UP((A-D) * 10000, D), 0, 10000)
      : 10000
    breach = max(0, A-D)
    grossDamageNumerator = breach * attackFrequencyBp * pursuitBp
    lifeLossPerSecond = CEIL_DIV(
      max(0, grossDamageNumerator - profile.lifeRegen * 10000^2),
      10000^2
    )
    intensityBp = CLAMP(
      ROUND_HALF_UP(
        penetrationBp * attackFrequencyBp * pursuitBp,
        10000^2
      ),
      0,
      10000
    )
    durabilityLossBp = 100 + ROUND_HALF_UP(900 * intensityBp, 10000)
    FOR every equipped item:
      baseDurabilityLoss = max(
        1,
        CEIL_DIV(item.maxDurability * durabilityLossBp, 10000)
      )

  REQUIRE encounter.baselineCombatPower > 0
  combatPowerRatioBp = FLOOR_DIV(
    profile.entryOrCurrentCombatPower * 10000,
    encounter.baselineCombatPower
  )
  clearPerSecondBp = FIXED_EXP10_CLEAR_RATE_BP(
    combatPowerRatioBp,
    rulesetVersion
  )
  expectedSeconds = CEIL_DIV(10000, clearPerSecondBp)

  freeze eligible skill/item auto policies by priority then stable ID
  reserve only resources/charges that the predicted timeline can consume
  estimate duration, apply status coverage, and recompute at most 3 times
  if estimates do not converge, freeze the longer-duration conservative summary

  RETURN immutable AutoCombatSummary(
    clearPerSecondBp, lifeLossPerSecond, intensityBp, baseDurabilityLoss,
    autoTriggerPlan, reservations, expectedSeconds
  )
```

```text
FUNCTION SPEED_ADVANTAGE_BP(x, y):
  REQUIRE x >= 0 AND y >= 0
  IF x == 0 AND y == 0:
    RETURN 0
  RETURN ROUND_HALF_AWAY_ZERO((x-y) * 10000, x+y)
```

`BASELINE` 的清理曲线：

```text
clearPerSecondBp = FIXED_EXP10_CLEAR_RATE_BP(combatPowerRatioBp, rulesetVersion)
expectedSeconds = CEIL_DIV(10000, clearPerSecondBp)

REQUIRE lookup[10000] == 1000
REQUIRE CEIL_DIV(10000, lookup[15000]) == 4
REQUIRE lookup[ratioBp >= 20000] == 10000
```

这张表表达“战力优势按十倍指数形状增长、两倍封顶”的设计曲线，但运行时不计算小数指数。规则发布器为允许的整数 `combatPowerRatioBp` 生成完整定点表并保存内容哈希；任何平台只按 `rulesetVersion + ratioBp` 查表。`10000` 基点为十秒，`15000` 基点为四秒，`20000` 基点及以上为一秒。

### 7.7 普通自动战斗逐秒结算

```text
FUNCTION SETTLE_AUTO_COMBAT_SECOND(match, encounter, secondIndex):
  summary = encounter.frozenSummary
  REQUIRE encounter is active and this second not already settled

  // 触发计划可以读取当前生命和“本秒承伤后的预测生命”，因此急救策略能在致死伤害前发动。
  dueAutoEffects = summary.autoTriggerPlan.forSecond(
    secondIndex, currentLife, projectedLifeAfterIncomingLoss
  )

  ATOMIC_TRANSACTION:
    pay due skill/item/resource costs and apply declared heals/cleanses/status effects
    apply due periodic status effects
    add summary.clearPerSecondBp to clearProgressBp, capped at 10000
    subtract summary.lifeLossPerSecond from life, floored at 0
    for every equipped weapon, armor and accessory:
      CharacterRules.APPLY_DURABILITY_LOSS using frozen base loss,
        intensityBp, sourceFactRef and this second's durability seedRef
    subtract 120 minutes from remaining time, floored at 0
    append all CostFact and OutcomeFact rows

    IF life > 0 AND clearProgressBp == 10000:
      append ENCOUNTER_COMPLETED and release unused reservations

    terminalCause = CHECK_MATCH_TERMINAL_AFTER_BATCH(projectedState)
    IF terminalCause != CONTINUE:
      end whole match by terminalCause
    ELSE IF clearProgressBp == 10000:
      return to ACTIVE_MAP
    ELSE:
      schedule next real second
```

因此同一秒“清理完成＋时间归零”时先提交遭遇完成事实，再由整场终点检查以 `TIME_EXHAUSTED` 进入评分；任务谓词只更新可结算状态。“死亡＋清理完成”时死亡优先，节点不发存活完成奖励，但同批已经提交的伤害与目标事实继续参与评价。同一普通战斗中装备归零不重算已冻结数值；下一地图节点重新读取装备状态。普通自动战斗不能普通撤退，也不能在战斗中发动主动撤离道具。

### 7.8 精英与 Boss 六边形战斗

`PROPOSED`：精英战半径 `4`，Boss 战半径 `5`；精英 `2..8` 敌人，Boss 为一个 Boss 加 `0..8` 随从。战场必须保存地形成本、视线、掩体、高低差、危险区、互动对象、出生点和出口，并至少保留两条可移动路线和一个可验证出口。

```text
FUNCTION START_HEX_ENCOUNTER(match, encounter):
  REQUIRE remainingMinutes >= 40
  spend 30 minutes entry time
  build units from the same physical combat profiles used by auto combat
  RETURN encounter

FUNCTION START_HEX_ROUND(encounter):
  REQUIRE remainingMinutes >= 10
  spend 10 minutes
  MaxMove = max(1, positive unit move speeds)
  MaxAttack = max(1, positive unit attack speeds)

  FOR unit:
    initiative = ROUND_HALF_UP(
      5500 * unit.moveSpeed * MaxAttack
        + 4500 * unit.attackSpeed * MaxMove,
      MaxMove * MaxAttack
    ) + CLAMP(StatusInitiative, -2000, 2000)

  order by initiative descending,
           raw moveSpeed descending,
           raw attackSpeed descending,
           deterministic round tie label
  grant each acting unit 2 action points
```

```text
MovePoints = CLAMP(
  FLOOR_DIV(3*moveSpeed, max(1, EncounterReferenceMoveSpeed)),
  1,
  8
)
```

移动、基础攻击、道具、互动、防御、脱离接战通常各 `1 AP`；技能 `1..2 AP`；待机 `0 AP` 并结束行动。每个动作同时支付体力、弹药、媒介、体系资源和冷却。离开敌人邻格且未先脱离接战时，每名敌人每回合最多触发一次借机基础攻击。

```text
BaseHitBp = (AS+TargetMoveSpeed)>0
  ? ROUND_HALF_UP(AS*10000, AS+TargetMoveSpeed)
  : 5000
FinalHitBp = CLAMP(
  BaseHitBp + HighGroundBp + FlankOrBackBp - CoverBp + HitStatusModifierBp,
  500,
  9500
)

CriticalChanceBp = CLAMP(
  500 + ROUND_HALF_UP(2000*AS, AS+ReferenceAttackSpeed),
  500,
  2500
)
```

命中和暴击使用两个独立随机标签。侧击/背击、轻/重掩体、高地与状态修正采用遭遇规则包冻结值。命中后：

```text
EffectiveDefense = FLOOR_DIV(
  defense * (10000-ArmorIgnoreBp) * TerrainDefenseFactorBp * GuardFactorBp,
  10000^3
)

IF attack <= EffectiveDefense:
  LifeDamage = 0
  impacted equipment loses at least 1 durability
ELSE:
  LifeDamage = CEIL_DIV(
    (attack-EffectiveDefense) * TechniqueMultiplierBp *
    PositionMultiplierBp * TypeMultiplierBp * CriticalMultiplierBp,
    10000^4
  )
  impacted equipment uses the same integer intensityBp 1%..10% durability curve
```

六边形战斗的每个动作都走同一条原子链：

```text
FUNCTION RESOLVE_HEX_ACTION(
  encounter, actorId, action, expectedEncounterVersion, operationId):
  encounter = lock active encounter at expectedEncounterVersion
  REQUIRE actorId is the current acting unit and life > 0
  REQUIRE actor has enough AP and every declared resource/cooldown cost
  REQUIRE action target, range, line-of-sight, path, occupancy,
          local rule, equipment and knowledge are legal

  reserve all on-start and conditional costs
  batch = [MatchIntentAccepted, on-start CostFacts]

  IF action leaves an enemy adjacency without DISENGAGE:
    reactions = eligible adjacent enemies ordered by initiative then stable ID
    FOR reaction IN reactions:
      REQUIRE reaction has not used its opportunity attack this round
      reactionDecision = CALCULATE_ATTACK_DECISION(
        reaction, actor, OPPORTUNITY_ATTACK, childOperationId)
      APPEND reactionDecision costs and facts TO batch
      project reactionDecision into working state
      mark reaction used
      IF actor.life == 0:
        APPEND movement interrupted and CHARACTER_DEATH facts TO batch
        ATOMIC_TRANSACTION:
          append batch
          decrement AP by action.apCost exactly once
          advance encounter version
        RETURN terminal ActionResolution

  SWITCH action.kind:
    CASE MOVE:
      REQUIRE path terrain cost <= actor.MovePoints
      move through each legal hex; stop if a reaction or hazard legally interrupts

    CASE ATTACK_OR_SKILL:
      hitRoll = DRAW_BASIS_POINTS(action.seedRef, HEX_HIT, 0)
      IF hitRoll >= FinalHitBp:
        append MISS fact and all costs already incurred
        apply declared weapon technique wear
      ELSE:
        critRoll = DRAW_BASIS_POINTS(action.seedRef, HEX_CRITICAL, 0)
        critical = critRoll < CriticalChanceBp
        hitZone = RESOLVE_HIT_ZONE(action, target, action.seedRef)
        impactedEquipment = all currently effective equipment covering hitZone
        calculate EffectiveDefense and LifeDamage once from current action inputs
        apply life, forced movement, direct effects and declared weapon wear
        FOR equipment IN impactedEquipment ordered by equipmentId:
          APPLY_DURABILITY_LOSS with this action's intensityBp and child seedRef
        resolve dispels, then status applications, then registered reactions

    CASE ITEM_OR_INTERACTION:
      call the same item/status or world-object interaction rules used outside hex

    CASE GUARD_OR_DISENGAGE_OR_WAIT:
      apply its declared state and costs; WAIT ends this unit's turn

  apply tail costs and cooldown changes
  terminal = CHECK_MATCH_TERMINAL_AFTER_BATCH(projected state)
  phaseChanges = EVALUATE_BOSS_PHASE_PREDICATES(projected facts)

  ATOMIC_TRANSACTION:
    append batch, outcome facts, durability/core facts, terminal and phase changes
    decrement AP by action.apCost exactly once
    advance encounter version

  RETURN ActionResolution
```

命中区、护甲覆盖、地形、射程、侧背击、Boss 阶段和反应动作都必须由版本化遭遇内容提供；缺失即拒绝发布遭遇。Boss 阶段只在当前动作事实与终点检查后切换，每个阶段转换谓词最多成立一次；角色已死亡时不再用阶段切换追加攻击。任何反应链仍受 6.5 的深度 `32` 限制。

零耐久武器、防具或饰品在本原子行动结尾后失效；核心逐个做一次 `50%` 判定。状态附加统一调用 6.5 的唯一公式，不保留另一套 `Potency/(Potency+Resistance)` 公式。

敌方 AI 只枚举自身已知的合法动作。这里的公式只管六边形战斗单位的逐回合战术选择，不是第 7.5 节的 NPC 叙事行动效用，也不用于年度推演；同一个前景 NPC 进入战斗时暂由战斗控制器选招，战斗事实随后仍进入其本局知识覆盖层：

```text
AIUtility = ROUND_HALF_UP(
  3500*OwnObjectiveProgress + 2500*ExpectedDamageOrPrevention +
  2000*SelfPreservation + 1000*ControlValue + 1000*RoleAndMoraleFit,
  10000
)
```

五项输入均为 `0..100`。先按 `AIUtility` 降序；同分时按 `HEX_COMBAT_AI_TIE_BREAK` 抽取的票号升序，再按稳定 `actionTemplateId` 升序。Boss 阶段必须预先声明进入谓词、行动、地形/规则变化、预兆、反制窗口和失败后果，不能只因故事需要切换。

### 7.9 Boss 前选择、战术撤出与主动撤离道具

Boss 战前固定提供死战不退、保全自身逃跑、反戈一击：

- 死战不退关闭战术出口并开放最高战斗事迹上限。
- 保全自身逃跑开放遭遇出口；离开只结束遭遇，不结束整场对局。
- 反戈一击的敌对阵营接纳概率固定 `40%`；拒绝与接纳后的真实目标、收益、证据和通缉风险必须进入事实账。

精英/Boss 战术撤出必须到达有效出口并支付 `1 AP`，已发生时间、伤害、消耗和任务事实保留。它不是商城主动撤离。

```text
FUNCTION ACTIVATE_FULL_MATCH_WITHDRAWAL_ITEM(
  match, withdrawalIntent, itemId, operationId):
  REQUIRE match is active and character life > 0
  REQUIRE no combat encounter is active
  REQUIRE actor owns one valid withdrawal item
  REQUIRE item definition purchase price == 1_000_000 coin
  begin uninterrupted real-time channel for 1 second

  IF combat begins, actor moves, becomes controlled, dies,
     or another action starts before channel completes:
    cancel channel; do not consume item                         // PROPOSED
    RETURN Interrupted

  consume item on successful completion                        // PROPOSED
  append MatchFact(
    type = ACTIVE_WITHDRAWAL,
    sourceIntentId = withdrawalIntent.id,
    consumedItemInstanceId = itemId
  )
  RETURN CHECK_MATCH_TERMINAL_AFTER_BATCH(projectedState)
  // 终点为 ACTIVE_WITHDRAWAL；当时仍为 IN_PROGRESS 的任务按放弃结算，失败惩罚仍可执行
```

断线不会自动成功，也不会把一秒计时重置成新随机；恢复后读取服务器保存的通道状态。主动撤离道具不能在战斗中使用。

### 7.10 对局终点唯一顺序

```text
ENUM MissionReadiness:
  IN_PROGRESS
  SUCCESS_READY
  ALTERNATIVE_READY
  FAILED_LOCKED

FUNCTION DERIVE_MISSION_READINESS(mission, projectedState):
  IF mission.coreSuccessPredicate(projectedState.factLedger) == true:
    RETURN SUCCESS_READY

  IF any mission.legalAlternativePredicate(projectedState.factLedger) == true:
    RETURN ALTERNATIVE_READY

  IF mission.explicitFailurePredicate(projectedState.factLedger) == true:
    REQUIRE mission.explicitFailureIsIrreversible == true
    RETURN FAILED_LOCKED

  RETURN IN_PROGRESS

FUNCTION SUBMIT_MATCH_CONCLUSION(match, conclusionIntent):
  REQUIRE conclusionIntent.type == CONCLUDE_MATCH
  REQUIRE match.runtimeState == ACTIVE_MAP
  REQUIRE no combat encounter is active
  REQUIRE no immediate hostile effect is pending

  readiness = DERIVE_MISSION_READINESS(
    match.missionContract,
    match.currentCommittedState
  )
  IF readiness == IN_PROGRESS:
    RETURN Rejection(MISSION_NOT_CONCLUDABLE, committed = false)

  append MatchFact(
    type = MATCH_CONCLUSION_ACCEPTED,
    sourceIntentId = conclusionIntent.id,
    missionReadiness = readiness,
    timeCostMinutes = 0,
    currencyCost = 0,
    itemCost = none
  )
  RETURN Accepted(readiness)

FUNCTION CHECK_MATCH_TERMINAL_AFTER_BATCH(projectedState):
  IF projectedState.characterLife == 0
     OR accepted PHYSICAL_DEATH LifeTerminalDecision exists for active identity version:
    RETURN CHARACTER_DEATH

  IF accepted IRREVERSIBLE_IDENTITY_END LifeTerminalDecision exists for active identity version:
    RETURN IRREVERSIBLE_IDENTITY_END

  IF completed full-match withdrawal channel exists:
    RETURN ACTIVE_WITHDRAWAL

  IF match.content.decisiveNodeResolutionPredicate is declared
     AND match.content.decisiveNodeResolutionPredicate(projectedState.factLedger) == true:
    REQUIRE resolution is irreversible
    REQUIRE content publication proved this is not a renamed ordinary mission threshold
    RETURN NODE_DECISIVE_RESOLUTION

  IF MATCH_CONCLUSION_ACCEPTED exists in this committed batch:
    RETURN MISSION_CONCLUDED

  IF projectedState.remainingMinutes == 0:
    RETURN TIME_EXHAUSTED

  RETURN CONTINUE
```

每批事实提交后都重新调用 `DERIVE_MISSION_READINESS`。任务谓词成立只改变可结算状态，不产生结果快照；玩家可以继续行动，状态也可以因后来人物死亡、设施失守或纠正事实而变化。`FAILED_LOCKED` 只用于内容已经证明不可逆的核心失败，允许玩家继续影响其他人物、世界和资源，但核心目标分为零且最终评价最高 C。

“节点完成”只表示地区地图中的一个地点或遭遇完成，不是整场对局终点。`NODE_DECISIVE_RESOLUTION` 仅用于内容预先声明且已经不可逆解决中心事件的高潮。角色生命归零直接进入整场结算；没有“先完成节点再等角色死亡”的中间状态。服务器技术故障不属于任何游戏终点。同一原子行动让任务进入 `SUCCESS_READY` 且剩余时间归零时，因为没有已接受的 `CONCLUDE_MATCH`，终点为 `TIME_EXHAUSTED`，但冻结任务结果仍按成功事实计算。

### 7.11 任务失败惩罚与评分

```text
FailureImpact = ROUND_HALF_UP(
  4500*Stake + 3000*Culpability + 2500*UnresolvedDamage,
  10000
)
```

每个任务在开局前为 `0..19、20..39、40..59、60..79、80..100` 五档登记具体保证金、债务、关系、许可、通缉、物品归属、追击或损害。至少一项惩罚能在角色存活但候选历史未成为正史时成立；共享世界关系、通缉与地区变化仍必须等待正史，不能借惩罚绕过裁决。

`PROPOSED` 的默认一百分评分表：

```text
亮眼事迹 40
所选核心目标 20
NPC、地区与世界结果 20
时间、资源与代价控制 10
调查、隐藏事实与特殊分支 10
```

亮眼事迹始终是最大单项，允许节点在已发布范围内调整，但总和必须为 `100`。

```text
DeedQuality = ROUND_HALF_UP(
  2500*Difficulty + 2500*RiskTaken + 2500*Decisiveness +
  1500*Rarity + 1000*ExecutionQuality,
  10000
)

BrightRaw = ROUND_HALF_UP(
  6000*b1 + 2500*b2 + 1000*b3 + 400*b4 + 100*b5,
  10000
)
BrightPoints = ROUND_HALF_UP(BrightWeight * BrightRaw, 100)
```

`b1..b5` 为最高五条实际事迹质量，缺失补零。只由伤害、击杀和战斗控制产生的贡献总计最高 `45` 分；救人、资源、阵营、证据和规则变化必须有独立非战斗状态事实才能另计。

```text
0..39   -> FAILURE
40..54  -> D
55..69  -> C
70..84  -> B
85..94  -> A
95..100 -> S

FinalGrade = min(RawGrade, MissionContract.MaxGrade)
```

核心目标未完成且没有合法替代结局时，核心目标得零且最终最高为 `C`。死亡本身没有固定评分上限，只看同一原子行动结束前已经成立的行为与结果。

S 还要求：节点开放 S、总分至少 `95`、核心目标或合法替代成立、至少一个战斗之外的决定性结果、没有触发预先冻结的 `SDisqualifier`。禁止结算时新增 S 资格或禁用条件。

### 7.12 冻结结果、候选历史与故事

```text
FUNCTION FREEZE_MATCH_RESULT(matchId, terminalReason, operationId):
  match = lock terminal match
  IF ImmutableMatchResult exists: RETURN existing result

  factLedgerHash = CANONICAL_HASH(all ordered facts)
  evaluation = SCORE_ONLY_FROM_FACT_LEDGER(match.mission, facts)
  carryOut = BUILD_PERSONAL_SETTLEMENT_INPUT(facts, terminalReason)
  candidateHistory = BUILD_CANDIDATE_HISTORY(
    world slice, mission, facts, evaluation, key-item outcomes,
    dependency and StoryThread outcomes
  )

  result = ImmutableMatchResult(
    matchId, terminalReason, factLedgerHash,
    evaluation, carryOut, candidateHistory,
    sourceWorldRevisionId, sourceLifeIdentityId, sourceLifeVersion,
    rulesetVersion, all seed commitments
  )
  persist once and reject all future MatchIntent
  RETURN result
```

个人结算先提交，随后才将同一事实账生成的候选历史交给世界裁决。正史失败、同档拒绝或节点已封存都不回滚个人结算。

故事在个人结算和正史结果之后生成：

```text
StorySignificance = ROUND_HALF_UP(
  3000*CausalCentrality + 2500*Stakes + 2000*Irreversibility +
  1500*CharacterChoice + 1000*Novelty,
  10000
)
```

按因果顺序选择最多十二个真实重点；事实不足四条时就少写，不补造。玩家固定先看历史对局故事，再看评价与结局、正史/封存、角色得失、世界变化，最后才是折叠明细。

### 7.13 对局不变量

```text
FUNCTION ASSERT_MATCH_INVARIANTS(match):
  REQUIRE exactly one selected task from exactly three persisted offers
  REQUIRE MatchSnapshot world/character slices are immutable and hash-valid
  REQUIRE no current world query changes an active match result
  REQUIRE every fact has one source intent and ordered causation
  REQUIRE every gameplay cost and outcome is committed atomically
  REQUIRE no asset, item charge or reward is consumed/granted twice
  REQUIRE key items appear only as world-slice mirrors and candidate outcomes
  REQUIRE auto combat uses one frozen summary per encounter
  REQUIRE hex and auto combat use the same physical combat profile definitions
  REQUIRE character death has highest whole-match terminal priority
  REQUIRE ended match accepts no new intents
  REQUIRE exactly one immutable result and one personal-settlement input per match
  REQUIRE story statements resolve to fact, settlement, canon or projection refs
```

## 8. 跨核心应用编排

应用编排只安排调用顺序和恢复步骤，不拥有产品状态，也不重算三个核心的内部规则。

### 8.1 历史节点报价与建局

```text
FUNCTION OFFER_NODE_TASKS(accountId, identityId, nodeId, operationId):
  correlationId = NEW_CORRELATION_ID("node-entry", identityId, nodeId)

  worldContext = WorldCore.prepareNodeEntry({
    accountId, identityId, nodeId,
    sourceWorldRevisionId = WorldHead.currentRevisionId,
    operationId = DERIVE_ID(operationId, "world-context")
  })
  IF worldContext is Rejection:
    RETURN worldContext

  taskProfile = CharacterCore.prepareTaskProfile({
    accountId, identityId,
    expectedLifeVersion,
    operationId = DERIVE_ID(operationId, "task-profile")
  })
  IF taskProfile is Rejection:
    RETURN taskProfile

  VERIFY worldContext contains no character attributes, equipment or current power
  VERIFY taskProfile contains no current attributes, equipment or current power

  offerSet = MatchCore.offerTasks({
    worldContext,
    taskProfile,
    operationId = DERIVE_ID(operationId, "offer-three"),
    correlationId
  })
  REQUIRE offerSet.taskOfferIds.count == 3
  RETURN offerSet
```

```text
FUNCTION START_HISTORICAL_MATCH(
  accountId,
  identityId,
  offerSetId,
  selectedTaskId,
  selectedLoadout,
  operationId
):
  offerSet = LOAD_IMMUTABLE_OFFER_SET(offerSetId)
  REQUIRE selectedTaskId IN offerSet.taskOfferIds

  characterSlice = CharacterCore.prepareMatchEntry({
    accountId,
    identityId,
    expectedLifeVersion,
    selectedLoadout,
    entryLockId = DERIVE_ID(operationId, "entry-lock"),
    operationId = DERIVE_ID(operationId, "character-slice")
  })
  IF characterSlice is Rejection:
    RETURN characterSlice

  TRY:
    worldSlice = WorldCore.createMatchSlice({
      offerContext = offerSet.worldContextRef,
      selectedTaskId,
      signedEntryPower = characterSlice.entryCombatPower,
      sourceWorldRevisionId = offerSet.taskSourceWorldRevisionId,
      operationId = DERIVE_ID(operationId, "world-slice")
    })
    IF worldSlice is Rejection:
      ENQUEUE RELEASE_ENTRY_LOCK(characterSlice.entryLockId)
      RETURN worldSlice

    matchView = MatchCore.start({
      offerSetId,
      selectedTaskId,
      characterSlice,
      worldSlice,
      rulesetVersion = offerSet.rulesetVersion,
      operationId = DERIVE_ID(operationId, "match-start"),
      correlationId = offerSet.correlationId
    })
    IF matchView is Rejection:
      ENQUEUE RELEASE_ENTRY_LOCK(characterSlice.entryLockId)
      RETURN matchView

    CharacterCore.commitEntryLock({
      entryLockId = characterSlice.entryLockId,
      matchId = matchView.matchId,
      operationId = DERIVE_ID(operationId, "commit-entry-lock")
    })
    RETURN matchView
  CATCH technicalFailure:
    ENQUEUE RESUME_MATCH_START_WITH_SAME_INPUTS(operationId)
    RETURN Pending(operationId)
```

建局成功后，`WorldMatchSlice` 和 `CharacterMatchSlice` 的来源版本只保存在各自切片；`MatchSnapshot` 只引用切片并保存汇总哈希。局外变化不能更新该快照。

### 8.2 对局终局与两条后续分支

```text
FUNCTION SETTLE_ENDED_MATCH(matchId, operationId):
  result = MatchCore.freezeResult({
    matchId,
    expectedMatchVersion,
    operationId = DERIVE_ID(operationId, "freeze-result")
  })
  REQUIRE result.personalSettlement.factLedgerHash
          == result.candidateHistory.factLedgerHash

  personalReceipt = CharacterCore.applyPersonalSettlement({
    settlement = result.personalSettlement,
    operationId = result.personalSettlement.settlementId
  })
  REQUIRE personalReceipt.settlementHash
          == CANONICAL_HASH(result.personalSettlement)

  ATOMICALLY ENQUEUE two independent steps:
    RECORD_HISTORICAL_EXTERNAL_INFLOW(
      result.personalSettlement,
      personalReceipt,
      stepId = DERIVE_ID(operationId, "economic-inflow")
    )
    ARBITRATE_CANDIDATE_HISTORY(
      result.candidateHistory,
      personalReceipt,
      stepId = result.candidateHistory.candidateId
    )

  MARK settlementFlow.personalStatus = COMMITTED
  RETURN SettlementView(
    personal = personalReceipt,
    economy = PENDING,
    canon = PENDING,
    story = NOT_READY
  )
```

经济登记分支：

```text
FUNCTION RECORD_HISTORICAL_EXTERNAL_INFLOW(settlement, receipt, stepId):
  carriedLines = receipt.effects FILTER effect.sourceType == historical_node_extracted
  FOR EACH line IN carriedLines ORDER BY lineIndex:
    WorldCore.recordExternalInflow({
      sourceType = "historical_node_extracted",
      sourceSettlementId = settlement.settlementId,
      sourceLineIndex = line.lineIndex,
      currencyDelta = line.currencyDelta,
      goodsDelta = line.goodsDelta,
      operationId = UNIQUE_ID(sourceType, settlement.settlementId, line.lineIndex)
    })
  MARK settlementFlow.economyStatus = RECORDED
```

正史分支：

```text
FUNCTION ARBITRATE_CANDIDATE_HISTORY(candidate, personalReceipt, stepId):
  decision = WorldCore.arbitrateCanon({
    candidate,
    personalSettlementReceipt = personalReceipt,
    operationId = candidate.candidateId
  })

  IF decision is RecoverableFailure:
    KEEP step as CANON_PENDING with same candidateId
    RETURN Pending(candidate.candidateId)

  MARK settlementFlow.canonStatus = decision.status

  IF decision.status == REPLACED:
    effectReceipt = CharacterCore.applyCanonEffects({
      canonDecision = decision,
      operationId = decision.canonDecisionId
    })
    MARK settlementFlow.canonEffectsStatus = COMMITTED
  ELSE IF decision.status IN {
    NOT_REPLACED_ALREADY_SEALED,
    NOT_REPLACED_NOT_STRICTLY_HIGHER
  }:
    MARK settlementFlow.canonEffectsStatus = NOT_APPLICABLE

  IF economyStatus == RECORDED
     AND canonEffectsStatus IN {COMMITTED, NOT_APPLICABLE}:
    MARK settlementFlow = COMPLETE
    ENQUEUE BUILD_VALIDATED_STORY(resultId)

  RETURN decision
```

个人结算一旦成功，经济登记、正史裁决、正史绑定效果或故事失败都不得重新执行个人结算。

### 8.3 每日凌晨四点双分支

```text
FUNCTION RUN_DAILY_CUTOFF(realDate, schedulerOperationId):
  cutoff = CutoffCoordinator.capture({
    realDate,
    timezone = Asia/Shanghai,
    observedAt = scheduler current time,
    operationId = STABLE_ID("cutoff", realDate, "04:00:00+08:00")
  })

  ENQUEUE independently:
    RUN_ENTITLEMENT_BRANCH(
      cutoff,
      operationId = STABLE_ID(cutoffId, "entitlements")
    )
    RUN_ANNUAL_ADVANCE_BRANCH(
      cutoff,
      operationId = STABLE_ID(cutoffId, "annual-advance")
    )

  RETURN cutoff.cutoffId
```

资格计算必须读取截止序号内所有已生效 `EntitlementEligibilityEvent`，并按“封存资格 + 受益身份 + lifeVersion”排除。截止后才写入的事件不得修改旧快照，只影响下一次截止。

```text
FUNCTION RUN_ENTITLEMENT_BRANCH(cutoff, operationId):
  decisions = WorldCore.calculateDailyEntitlements({cutoff, operationId})

  FOR EACH decision IN decisions ORDER BY nodeId, beneficiaryIdentityId:
    REQUIRE decision.rewardSlots.count == 5
    receipt = CharacterCore.applyEntitlement({
      decision,
      operationId = STABLE_ID(
        cutoff.realDate,
        decision.entitlementId,
        decision.beneficiaryIdentityId,
        decision.beneficiaryLifeVersion,
        "character-entitlement"
      )
    })

    FOR EACH slot IN decision.rewardSlots ORDER BY slotIndex:
      WorldCore.recordExternalInflow({
        sourceType = "sealed_node_daily_reward",
        sourceDecisionId = decision.decisionId,
        sourceRewardSlotRef = slot.slotId,
        appliedEffectRef = receipt.effectFor(slot.slotId),
        operationId = STABLE_ID(decision.decisionId, slot.slotIndex, "world-inflow")
      })

  MARK entitlementBranch = COMPLETE
```

```text
FUNCTION RUN_ANNUAL_ADVANCE_BRANCH(cutoff, operationId):
  decision = WorldCore.advanceYear({
    cutoff,
    operationId,
    maxLogicalAttempts = 3
  })

  IF decision.status == FAILED_AFTER_THREE_ATTEMPTS:
    REQUIRE decision.publishedAnnualRevisionId == null
    PUBLISH system failure notice
    RETURN FAILED_WITHOUT_WORLD_ADVANCE

  FOR EACH lifeChange IN decision.lifeChanges ORDER BY identityId:
    terminalDecision = CharacterCore.classifyLifeTerminal({
      identityId = lifeChange.identityId,
      lifeVersion = lifeChange.expectedLifeVersion,
      sourceRef = lifeChange,
      rulesetVersion = lifeChange.rulesetVersion,
      operationId = STABLE_ID("classify-life-terminal", lifeChange.id)
    })
    IF terminalDecision is LifeTerminalDecision:
      WorldCore.recordEntitlementEligibilityEvent({
        entitlementRefs = entitlements of lifeChange.identityId
                          + lifeChange.expectedLifeVersion,
        lifeTerminalDecisionId = terminalDecision.id,
        operationId = STABLE_ID(terminalDecision.id, "stop-future-entitlements")
      })

    IF CharacterActivityIndex.hasActiveMatch(lifeChange.identityId):
      pending = WorldCore.recordPendingLifeChange({
        lifeChangeDecisionId = lifeChange.id,
        blockedByMatchId = activeMatchId
      })
    ELSE:
      IF this identity was eligible in cutoff
         AND EntitlementReceipt for its cutoff decision does not yet exist:
        KEEP this life-change application RecoveryStep pending behind that receipt
        CONTINUE

      receipt = CharacterCore.applyLifeChange({
        lifeChange,
        operationId = STABLE_ID(lifeChange.id, "apply")
      })
      IF terminalDecision is LifeTerminalDecision:
        ENQUEUE PROCESS_LIFE_TERMINAL_SOURCES(
          lifeChange.identityId,
          lifeChange.expectedLifeVersion
        )

  MARK annualBranch = COMPLETE
```

两个分支不共享提交事务。任何一边成功都不能因另一边失败而回滚或重放。

### 8.4 活动对局期间的年度人生变化与死亡合并

```text
FUNCTION APPLY_PENDING_LIFE_CHANGE_AFTER_MATCH(identityId, lifeVersion, matchId):
  pending = LOAD_PENDING_CHANGE(identityId, lifeVersion, blockedByMatchId = matchId)
  IF pending does not exist:
    RETURN NoOp

  REQUIRE MatchAggregate(matchId).status == ENDED
  REQUIRE PersonalSettlementReceipt(matchId) exists

  receipt = CharacterCore.applyLifeChange({
    lifeChange = pending.originalDecision,
    pendingRecordId = pending.id,
    operationId = STABLE_ID(pending.originalDecision.id, "apply")
  })

  IF accepted LifeTerminalDecision exists for pending.originalDecision OR
     MatchResult(matchId).containsCommittedLifeTerminalFact:
    RETURN PROCESS_LIFE_TERMINAL_SOURCES(identityId, lifeVersion)

  RETURN receipt
```

```text
FUNCTION PROCESS_LIFE_TERMINAL_SOURCES(identityId, lifeVersion):
  sourceRefs = FIND_COMMITTED_LIFE_TERMINAL_SOURCES(identityId, lifeVersion)
  REQUIRE every sourceRef is an atomically committed MatchFact
          or a published WorldLifeChangeDecision
  REQUIRE sourceRefs.count >= 1
  lifeTerminalDecisions = []
  FOR sourceRef IN sourceRefs stable order:
    classification = CharacterCore.classifyLifeTerminal({
      identityId,
      lifeVersion,
      sourceRef,
      rulesetVersion = sourceRef.rulesetVersion,
      operationId = STABLE_ID("classify-life-terminal", sourceRef.stableId)
    })
    IF classification is LifeTerminalDecision:
      append classification to lifeTerminalDecisions

  IF lifeTerminalDecisions.count == 0:
    RETURN NotTerminal(identityId, lifeVersion)

  matchDeathFactRef = first accepted decision source that is MatchDeathFact OPTIONAL
  lifeChangeReceiptId = receipt applying the first accepted decision source
                        that is WorldLifeChangeDecision OPTIONAL

  death = CharacterCore.mergeDeathSources({
    identityId,
    lifeVersion,
    lifeTerminalDecisions,
    matchDeathFactRef,
    lifeChangeReceiptId,
    operationId = STABLE_ID("death", identityId, lifeVersion)
  })

  terminatingReceipt = CharacterCore.freezeTerminatingIdentity({
    deathTransactionId = death.id,
    expectedLifeVersion = lifeVersion,
    operationId = STABLE_ID(death.id, "freeze-terminating")
  })

  WorldCore.stopFutureEntitlements({
    identityId,
    lifeVersion,
    sourceDeathTransactionId = death.id,
    operationId = STABLE_ID(death.id, "stop-entitlements")
  })

  estate = WorldCore.settleDeathEstate({
    deathTransaction = death,
    identityWorldRefs = terminatingReceipt.estateReferenceSnapshot,
    operationId = STABLE_ID(death.id, "estate")
  })

  IF estate is RecoverableFailure:
    KEEP identity in TERMINATING and retry same estate operation
    RETURN Pending(death.id)

  termination = CharacterCore.terminateLife({
    deathTransaction = death,
    terminatingReceipt,
    estateDecision = estate,
    operationId = STABLE_ID(death.id, "terminate")
  })

  genesisRequest = WorldCore.reserveIdentityGenesisSource({
    characterLineId = termination.characterLineId,
    previousGenerationIndex = termination.generationIndex,
    sourceWorldRevisionId = WorldHead.currentRevisionId,
    operationId = STABLE_ID(death.id, "reserve-next-life-source")
  })

  next = CharacterCore.issueNextLife({
    terminationRecord = termination,
    genesisRequest,
    operationId = STABLE_ID(death.id, "next-life")
  })

  RETURN {death, termination, estate, next}
```

`DeathTransaction` 的两个来源字段是死因唯一真相。`LifeTerminationRecord` 只保存 `deathTransactionId`，不得再生成独立死因字段。下一世只取得 `CharacterLine` 上的知识；世界资产继续按遗产决定存在。

### 8.5 局外世界服务与资产交易

```text
FUNCTION EXECUTE_WORLD_SERVICE(request, operationId):
  offer = WorldCore.offerWorldService({
    request,
    operationId = DERIVE_ID(operationId, "offer")
  })
  IF offer is Rejection:
    RETURN offer

  characterReservation = CharacterCore.reserveWorldService({
    offer,
    expectedLifeVersion = request.expectedLifeVersion,
    operationId = DERIVE_ID(operationId, "character-reserve")
  })
  IF characterReservation is Rejection:
    RETURN characterReservation

  worldDecision = WorldCore.acceptWorldService({
    offer,
    characterReservation,
    operationId = DERIVE_ID(operationId, "world-accept")
  })

  IF worldDecision is Rejection before acceptance:
    CharacterCore.releaseReservation({
      reservationId = characterReservation.id,
      operationId = DERIVE_ID(operationId, "release-character-reserve")
    })
    RETURN worldDecision

  // 从决定创建开始，只能向前恢复，不能释放后重新成交。
  receipt = CharacterCore.applyWorldService({
    worldDecision,
    operationId = worldDecision.serviceSettlementId
  })
  IF receipt is temporarily unavailable:
    ENQUEUE same CharacterCore.applyWorldService call
    RETURN Pending(worldDecision.serviceSettlementId)

  completion = WorldCore.completeWorldService({
    worldDecision,
    characterReceipt = receipt,
    operationId = STABLE_ID(worldDecision.serviceSettlementId, "world-complete")
  })
  IF completion is temporarily unavailable:
    ENQUEUE same WorldCore.completeWorldService call
    RETURN Pending(worldDecision.serviceSettlementId)

  REQUIRE each transfer line has exactly one committed source and one committed target
  RETURN ServiceResult(receipt, completion)
```

报价过期、库存不足或资格不符发生在接受前，不消耗角色资产。决定创建后发生的技术失败不重新报价、不重复扣款，也不允许同一资产恢复为两个可用所有者。

### 8.6 读取投影与故事

```text
FUNCTION PROJECT_READ_MODEL(projectorId, event):
  checkpoint = ProjectionCheckpoint.load(projectorId)
  IF event.sequence <= checkpoint.sequence:
    RETURN ExistingProjectionResult
  REQUIRE event.sequence == checkpoint.sequence + 1
  APPLY event deterministically to disposable projection
  SAVE projection and checkpoint atomically
```

```text
FUNCTION BUILD_VALIDATED_STORY(resultId):
  result = LOAD_IMMUTABLE_MATCH_RESULT(resultId)
  IF result.personalSettlementStatus != COMMITTED:
    RETURN StructuredPendingView("个人结算中")
  IF result.canonStatus == PENDING:
    RETURN StructuredPendingView("正史裁决中")

  package = ResultNarrativePackage(
    factLedger = result.frozenFactLedger,
    personalSettlement = result.personalSettlement,
    canonDecision = result.canonDecision,
    allowedPerspective = CALCULATE_ALLOWED_PERSPECTIVE(result),
    allowedEntityRefs = EXTRACT_ENTITY_REFS(result),
    allowedNumbers = EXTRACT_NUMERIC_FACTS(result)
  )

  draft = StoryModel.generate(package)
  validation = VALIDATE_STORY_REFERENCES(draft, package)

  IF validation.valid:
    story = draft
  ELSE:
    story = DETERMINISTIC_FACT_TEMPLATE(package)

  PERSIST story as disposable projection with packageHash
  RETURN ResultPage(
    order = [story, evaluation, canonOrSeal, personalChanges, worldChanges, foldedFacts]
  )
```

任何故事中的人物、死亡、物品、奖励、数字、因果和世界变化都必须解析到事实或不可变决定。故事失败不触发任何产品状态写入。

### 8.7 恢复未完成步骤与重建投影

```text
FUNCTION RECOVER_NEXT_STEP(flowId):
  flow = reconstruct recovery flow from RecoveryStep rows by correlationId = flowId
  step = flow.firstIncompleteStepInDeclaredOrder()
  IF no step:
    RETURN COMPLETE

  REQUIRE every prerequisiteStep.status == COMMITTED
  REQUIRE step.operationId is unchanged
  REQUIRE step.inputHash is unchanged
  REQUIRE step.seedRef is unchanged when present

  result = EXECUTE_SAME_STEP(step)
  IF result is committed or already committed:
    MARK step COMMITTED with original resultHash
    ENQUEUE flow if another step remains
  ELSE IF result is retryable technical failure:
    KEEP step PENDING with same inputs
    SCHEDULE later retry
  ELSE:
    MARK flow NEEDS_AUDIT
    PUBLISH technical failure notice
```

```text
FUNCTION REBUILD_PROJECTION(projectorId):
  CREATE empty replacement projection
  FOR EACH authoritative event ORDER BY globalSequence:
    APPLY event to replacement projection
  VERIFY replacement checksum against immutable aggregate snapshots
  ATOMICALLY swap active projection pointer
  RETURN rebuilt checkpoint
```

恢复工作器禁止退回较早步骤重算奖励、随机数或对局事实。投影重建禁止读取旧页面内容作为事实。

## 9. 统一错误与失败语义

| 错误 | 类型 | 是否产生游戏事实 | 处理 |
| --- | --- | --- | --- |
| `AUTHENTICATION_FAILED` | 请求拒绝 | 否 | 返回认证失败 |
| `INVALID_REQUEST` | 请求拒绝 | 否 | 返回缺失或非法字段 |
| `IDEMPOTENCY_KEY_REUSED` | 请求拒绝 | 否 | 同一操作号对应不同输入时拒绝 |
| `VERSION_CONFLICT` | 并发冲突 | 否 | 返回当前版本，由调用者基于新状态发起新操作 |
| `CONTENT_INCOMPLETE` | 内容发布错误 | 否 | 补齐内容后发布新版本 |
| `RULE_NOT_CONFIRMED` | 规则包发布错误 | 否 | 依赖 `UNRESOLVED` 选择时阻止发布，不在运行时猜默认值 |
| `NODE_NOT_OPEN` | 产品拒绝 | 否 | 不建立报价或对局 |
| `IDENTITY_NOT_OPERABLE` | 产品拒绝 | 否 | 死亡、终止中或等待人口身份不能行动 |
| `ACTIVE_MATCH_CONFLICT` | 产品拒绝 | 否 | 同一身份不能进入第二场活动对局 |
| `ENTRY_POWER_EXCEEDED` | 产品拒绝 | 否 | 不建世界切片或对局；释放入场锁并返回当前值与上限，玩家在局外主动卸装后用原报价重新提交 |
| `INSUFFICIENT_TIME` | 产品拒绝 | 否 | 不扣资源，不开始不可中断行动 |
| `INSUFFICIENT_RESOURCE` | 产品拒绝 | 否 | 不用额外货币替代缺失实体资源 |
| `ILLEGAL_INTENT` | 对局拒绝 | 否 | 不扣尚未发生的成本 |
| `MISSION_NOT_CONCLUDABLE` | 对局拒绝 | 否 | 任务仍为 `IN_PROGRESS`，或不在安全 `ACTIVE_MAP`；不写结算事实、不扣成本、不改变版本 |
| `LEGAL_ACTION_FAILED` | 游戏结果 | 是 | 已发生的时间、材料、暴露和其他成本保留 |
| `WORLD_INVARIANT_FAILED` | 可恢复失败 | 否，不发布候选世界 | 保留旧世界版本并审计 |
| `HISTORICAL_INERTIA_UNREPAIRABLE` | 可恢复失败 | 否，不发布半套正史 | 保留个人结算，正史流程待恢复 |
| `REACTION_CHAIN_OVERFLOW` | 内容执行错误 | 否，回滚本次原子行动 | 修复状态触发环后发布新内容版本 |
| `TEMPORARY_TECHNICAL_FAILURE` | 技术失败 | 不新增游戏结果 | 使用同一步、同输入和同种子重试 |
| `PERMANENT_TECHNICAL_FAILURE` | 技术审计 | 不让玩家承担游戏损失 | 停止流程并按该流程明确的恢复规则处理 |

“拒绝”发生在消耗前；“合法行动失败”是游戏事实；“技术失败”不能伪装成角色失败、物品损毁或任务惩罚。

## 10. 全局不变量检查入口

```text
FUNCTION ASSERT_GLOBAL_INVARIANTS(proposedBatch):
  ASSERT every gameplay object has exactly one ownerCore
  ASSERT every current pointer targets a complete validated object
  ASSERT no immutable version, source pointer or predecessor pointer is modified
  ASSERT no stable ID is reused
  ASSERT no predecessor chain contains a cycle
  ASSERT no active asset has two owners or two nonexclusive reservations
  ASSERT no current key item has more than one instance or character custodian
  ASSERT no authoritative fact originates from story, projection or client assertion
  ASSERT every WorldActorKnowledgeEvidence has sourceRefs and rootSourceFactRefs
  ASSERT every WorldActorBeliefVersion is rebuildable from immutable evidence
  ASSERT every WorldActionFact references one WorldActionIntent and WorldActionResolution
  ASSERT every committed WorldActionIntent has one matching cost reservation
  ASSERT every NpcPolicyVersion and FactionPolicyVersion has complete gates and tie-break rule
  ASSERT every MatchFact references a MatchIntent and previous fact order is valid
  ASSERT every MatchNpcSnapshot has sourceNpcId, sourceNpcVersionId,
         frozenKnowledgeHash and MatchNpcPolicySnapshot
  ASSERT PersonalSettlement.factLedgerHash == CandidateHistory.factLedgerHash
  ASSERT current canon only changes to a strictly higher grade
  ASSERT each node version has valid nodeTier, impact and derived impactTier
  ASSERT each node task pool count equals frozenTaskOpportunityPoolSize IN 6..12
  ASSERT first ruleset Minted == 0 and contains no mint event
  ASSERT sealed node has exactly one immutable beneficiary
  ASSERT SealedEntitlement is world-owned and beneficiary is identityId + lifeVersion
  ASSERT no entitlement is included before firstEligibleCutoffRealDate
  ASSERT each successfully published world year has exactly four siege containers
  ASSERT every entitlement decision has exactly five distinct reward slots
  ASSERT every external inflow source line is globally unique
  ASSERT each ExperienceLedgerEntry has one identity version and one real source
  ASSERT ARCHIVED_HISTORY_ONLY experience changes no level, skill or later life
  ASSERT each positive settled coin extraction creates at most one immutable counter record
  ASSERT each accepted reforge has one frozen core replacement plan and slot order
  ASSERT retired or dismantled equipment can never become active again
  ASSERT every terminal identity-version has at most one DeathTransaction
  ASSERT every DeathTransaction has at least one accepted LifeTerminalDecision
  ASSERT every LifeTerminalDecision source matches its DeathTransaction identity version
  ASSERT each terminated identity first has one matching TerminatingIdentityReceipt
  ASSERT LifeTerminationRecord identity matches DeathTransaction identity
  ASSERT LifeTerminationRecord has no causeRef or nextIdentityId
  ASSERT each termination record has at most one LifeSuccessionLink
  ASSERT every cross-core decision hash and source version is valid
  ASSERT all current-pointer moves include expectedVersion
```

实现还必须逐条满足 [数据模型指向图第 12 节](game-core-data-model-pointer-diagrams.md#12-数据完整性约束) 的全部完整性约束；本文函数不能以没有写出的方式豁免其中任何一条。

## 11. 必须固化为自动测试的验收夹具

### 11.1 操作去重与随机重放

```text
GIVEN 同一 operationId、同一规范化输入和同一 expectedVersion
WHEN 请求发送两次，且第二次发生在第一次提交之后
THEN 两次返回相同 resultHash
AND 事件库只新增一份事件批次
AND 货币、物品、经验、耐久和随机结果只变化一次

GIVEN 同一 operationId 但规范化输入不同
WHEN 第二次请求到达
THEN 返回 IDEMPOTENCY_KEY_REUSED
AND 不产生游戏事实
```

### 11.2 快照隔离

```text
GIVEN 一场已经建立的 MatchSnapshot
WHEN 世界推进一年、身份获得封存经验并在局外换装
THEN 活动对局的两个切片哈希不变
AND 本局属性、装备、背包、地图、规则和正史来源不变
AND 新成长只在下一场建局时进入切片

GIVEN 玩家已经从固定三任务中选择一项，但当前签发战力高于 maxEntryPower
WHEN 提交建局
THEN 返回 ENTRY_POWER_EXCEEDED(currentPower,maxEntryPower)
AND 不生成 WorldMatchSlice、MatchSnapshot 或 MatchRuntime
AND 角色 entryLockId 被释放，原三任务报价保持不变
AND 只有玩家在局外主动卸装并重新提交后才重新校验
```

### 11.3 经验队列

```text
GIVEN level=1, xpRemainder=0, 队首二阶技能费用=120, XPNext(1)=100
WHEN 入账 100 XP
THEN 技能不能由一级区间支付
AND 角色升到 level=2
AND xpRemainder=0

WHEN 随后入账 120 XP 且前置条件成立
THEN 先支付并解锁该技能
AND level 仍为 2
AND xpRemainder=0
```

### 11.4 普通自动战斗基准点

```text
GIVEN 没有更早终点、双方冻结档案不变
WHEN combatPowerRatioBp = 10000
THEN 每完整现实秒增加 10 个清理百分点
AND 第 10 秒完成
AND 共推进 20 局内小时

WHEN combatPowerRatioBp = 15000
THEN 第 4 个完整现实秒完成

WHEN combatPowerRatioBp >= 20000
THEN 第 1 个完整现实秒完成
```

### 11.5 重复携币

```text
BASELINE integer formula:
  p = CLAMP(successfulPriorCoinExtractions, 0, 10)
  multiplierBp = 10000 - 9 * p^3
  settledCoin = MUL_DIV_FLOOR(acquiredCoin, multiplierBp, 10000)

ASSERT p=0  -> multiplierBp=10000
ASSERT p=8  -> multiplierBp=5392
ASSERT p=10 -> multiplierBp=1000

只有 `settledCoin > 0` 的个人结算成功后，才为当前 `identityId + lifeVersion + nodeId + settlementReceiptId` 追加一条不可变 `IdentityNodeCoinExtractionRecord`；下一场的 counter 由该身份版本与节点下的记录数重建。
材料、装备、普通物品与经验不读取该计数器。
```

### 11.6 终点竞争

```text
GIVEN 同一个原子攻击同时写入 BossObjectiveCompleted 和 IdentityLifeZero
WHEN 检查终点
THEN terminalCause = DEATH
AND BossObjectiveCompleted 仍保留在冻结事实账并参与评价
AND 不发放要求存活的携出物
AND 候选历史仍可达到 S

GIVEN 灰港疏散事实从 179 人增加到 180 人且角色仍在安全地图
WHEN 重新派生任务状态
THEN missionReadiness = SUCCESS_READY
AND terminalCause = CONTINUE
AND 不冻结奖励、评价或候选历史

WHEN 角色随后提交合法 CONCLUDE_MATCH
THEN 写入唯一 MATCH_CONCLUSION_ACCEPTED
AND terminalCause = MISSION_CONCLUDED

GIVEN 同一原子行动让任务进入 SUCCESS_READY 且 remainingMinutes = 0
WHEN 该批次没有已接受的 CONCLUDE_MATCH
THEN terminalCause = TIME_EXHAUSTED
AND 最终任务结果仍读取已经成立的成功事实
```

### 11.7 个人结算成功、正史暂时失败

```text
GIVEN PersonalSettlementReceipt 已提交
WHEN 正史裁决连续出现技术失败后恢复
THEN 只重试原 candidateId
AND 不重复应用经验、货币、物品、耐久、死亡或知识
AND 正史最终结果使用恢复时节点的最新 currentCanonId
```

### 11.8 凌晨四点分支隔离

```text
GIVEN 同一个 CutoffSnapshot
AND 截止后没有排队的世界写入
WHEN 五份封存奖励成功，而年度世界候选连续三次校验失败
THEN 封存奖励及其世界外部流入各存在一份
AND 世界年份和 currentRevisionId 不变
AND 重试年度分支不生成第二份奖励

GIVEN 一个节点在东八区 03:55 提交 S 正史并创建封存资格
WHEN 当日 04:00 截止快照建立
THEN 该资格第一次进入快照并发放日奖

GIVEN 一个节点恰好在东八区 04:00:00 或之后提交封存
WHEN 当日 04:00 截止快照已经开始建立
THEN 该资格不进入当日快照，从次日 04:00 首次发放
```

### 11.9 同档正史竞争

```text
GIVEN 当前正史为 B，两个 A 候选并发提交
WHEN 第一个 A 先取得节点写锁并成功提交
THEN 第二个 A 读取到最新 A 正史
AND 因同档不能覆盖而被拒绝
AND 两名角色各自的个人结算都保留
```

### 11.10 双来源死亡

```text
GIVEN identityId + lifeVersion 同时存在年度死亡回执和对局死亡事实
WHEN 对局个人结算完成
THEN 两个来源各自先形成一条已接受的 LifeTerminalDecision
AND 只创建一个 DeathTransaction
AND 该事务同时引用两种来源
AND 先创建一条匹配的 TerminatingIdentityReceipt 与一份 EstateReferenceSnapshot
AND 旧身份在 TERMINATING 后不能新开对局、交易、服务、修复、重铸或转移资产
AND 只创建一条 LifeTerminationRecord
AND 最多签发一名下一世身份
AND 旧身份的封存收益从下一截止停止

GIVEN 同一身份只是昏迷、监禁、可治疗重伤或可解除控制
WHEN 调用 CharacterCore.classifyLifeTerminal
THEN 返回 NotTerminal
AND 不创建 DeathTransaction、LifeTerminationRecord 或下一世身份
AND 不停止该身份原有封存资格
```

### 11.11 世界服务中断

```text
GIVEN WorldServiceDecision 已创建且角色回执尚未提交
WHEN 进程中断并恢复
THEN 使用原 serviceSettlementId 继续角色应用
AND 不重新报价、不重复扣款、不释放后再次出售同一资产

GIVEN 角色回执已提交但世界完成记录尚未提交
WHEN 进程中断并恢复
THEN 只继续世界完成步骤
AND 转移条目始终只有一个可用所有者
```

### 11.12 故事幻觉

```text
GIVEN 故事草稿声称某 NPC 死亡并获得一件不存在的装备
AND 冻结事实与结算均不支持这两项内容
WHEN 执行故事引用校验
THEN 拒绝草稿并使用确定性事实模板
AND 不修改事实、结算、正史、NPC 或角色背包
```

### 11.13 恰好四个攻城容器

```text
GIVEN 一个合法年度世界输入
WHEN 年度推进成功发布
THEN 目标年份恰好存在春夏秋冬四个 SeasonalSiegeContainer
AND 每个容器至少有一个真实威胁来源和一个受影响地区
AND 同一年生成第五个容器会使世界候选校验失败
AND 首版 Minted 必须为 0，出现任一铸币事件同样使发布失败
```

### 11.14 年度屏障与排队写入

```text
GIVEN 凌晨四点已经冻结 revision=R10
AND 年度推演尚未发布
WHEN 一次世界交易和一次正史候选在截止后到达
THEN 两者按全局受理序号进入 QueuedWorldMutation
AND 年度推演仍只读取 R10 与截止序号
WHEN 年度版本 R11 发布
THEN 两项写入按原受理顺序在 R11 上重新校验和执行
AND 不被合并进上一年度输入
```

### 11.15 重复对局经验全额

```text
GIVEN 同一身份第二次进入同一历史节点
AND 本局再次真实形成一个合法、未在本场重复的奖励事实
WHEN 个人结算
THEN 该事实按冻结 XPUnit、Weight、Difficulty、Contribution 全额结算
AND 不存在 30% 地图经验倍率
AND 只有同一场内重复的同一事实键被去重
```

### 11.16 耐久归零与核心一次判定

```text
GIVEN 一件 100 最大耐久、当前 1 耐久、带耐久词条且有 3 个核心的装备
WHEN 两次基础损耗 1 依次结算
THEN 第一次只累计半点且不扣耐久
AND 第二次扣 1 后耐久归零
AND 三个核心各自恰好执行一次 5000 基点损毁判定
WHEN 该装备继续停留在零耐久并再次受击
THEN 不再执行任何核心损毁判定
```

### 11.17 截止后死亡、迟到奖励与延迟转世

```text
GIVEN 身份在凌晨四点截止序号内仍有封存资格
AND 截止后死亡，奖励分支稍后才恢复
WHEN 五个奖励槽应用
THEN 结果写入旧身份的 EntitlementEffectRecord
AND 货币、装备与物品进入旧人生遗产操作
AND 经验只追加一条 `ExperienceLedgerEntry(disposition=ARCHIVED_HISTORY_ONLY)`
AND 不改变旧身份最终等级、技能队列或下一世经验
AND 不进入下一世资产或经验

GIVEN 旧人生终局已经写入但当前世界没有合法新身份来源
THEN LifeTerminationRecord 保持不可变且不含 nextIdentityId
WHEN 以后合法下一世真正生成
THEN 只追加一条 LifeSuccessionLink
```

### 11.18 主动撤离竞争

```text
GIVEN 角色在非战斗状态发动主动撤离道具
WHEN 一秒完成前进入战斗、移动、受控或死亡
THEN 发动中断且道具不消耗

GIVEN 一秒完整结束且同一提交批次没有死亡
THEN 道具消耗一次，终点为 ACTIVE_WITHDRAWAL
AND 任务失败惩罚照常计算

GIVEN 一秒完成批次同时令生命归零
THEN 终点仍为 CHARACTER_DEATH
```

### 11.19 重铸取消与技术失败

```text
GIVEN 局外重铸操作已经接受并锁定旧装备与材料
WHEN 玩家主动取消
THEN 旧装备、材料、新核心和费用全部消耗且不生成装备

GIVEN 同一操作因服务器故障重试
THEN 使用原 reforgeOperationId、输入哈希和种子继续
AND 不重复扣除或重抽
AND 技术故障不被记录为玩家取消

GIVEN 一个蓝图基础核心将在预览中报废
WHEN 请求没有为该稳定核心位映射一份真实新核心
THEN 在任何消耗前拒绝重铸

GIVEN 待重铸装备选择真实拆解服务
WHEN 服务按冻结配方结算
THEN 只返还声明的非核心材料与可完整拆出的完好核心
AND 受损或报废核心不产生残片
AND 旧装备永久终止且不能恢复

GIVEN 旧词条 BaseValueScore=800 且可变数值达到该定义的最高值
WHEN 计算继承权重
THEN RollQualityScore=1000、AffixValueScore=860、AffixValueTier=5
AND 继承权重为 1；不得按装备品质或市场价格改档
```

### 11.20 入场来源指针唯一归属

```text
GIVEN 已建立 WorldMatchSlice、CharacterMatchSlice 与 MatchSnapshot
THEN sourceWorldRevisionId 只存在于 WorldMatchSlice
AND sourceLifeIdentityId + sourceLifeVersion 只存在于 CharacterMatchSlice
AND MatchSnapshot 只保存两个 sliceId 与 sliceHash
WHEN 任一方试图在 MatchSnapshot 顶层再写一份来源字段
THEN 数据完整性检查拒绝该批次
```

### 11.21 世界服务接受前后失败

```text
GIVEN WorldServiceOffer 已签发但尚未创建 WorldServiceDecision
WHEN 角色预留失败
THEN 世界没有创建 WorldServiceReservation
AND 不存在需要补偿的世界所有权变化

GIVEN 角色预留成功但世界库存已无法按报价预留
WHEN 世界拒绝接受
THEN 角色预留由原释放操作解锁
AND 不创建 serviceSettlementId

GIVEN WorldServiceDecision 已经创建
WHEN 后续任一步暂时失败
THEN 双方只沿原 serviceSettlementId 向前恢复，不得释放后重做交易
```

### 11.22 种子密钥轮换

```text
GIVEN 一条旧权威记录引用 seedKeyVersion=K1
AND 当前新操作已经使用 K2
WHEN 重放旧操作
THEN 系统用只读 K1 与保存的规范化输入得到相同 commitment 和随机结果
AND 不得用 K2 替换后重抽
```

### 11.23 正史覆盖与 S 封存原子性

```text
GIVEN 当前节点正史为 A 且未封存
WHEN 一个 S 候选成功提交
THEN 新 CanonRecord、新 HistoricalNodeVersion、新 WorldRevision、
     WorldHead 移动和唯一 SealedEntitlement 在同一批次成立
AND 旧 CanonRecord 保持不可变，只通过 replacesCanonId 与事件标记被替代
AND 任一对象校验失败时上述对象一个也不发布
```

### 11.24 六边形原子动作

```text
GIVEN 角色移动会触发两名敌人的借机攻击
WHEN 第一名敌人的合法反应使角色生命归零
THEN 已支付行动成本与第一份反应事实保留
AND 移动不成立，第二名敌人不再追加攻击
AND 终点为 CHARACTER_DEATH
AND 同一 operationId 重试不会再次扣 AP、耐久、生命或资源
```

### 11.25 世界知识传播与反证

```text
GIVEN NPC 甲直接观察事实 F，原始可信度为 900
AND NPC 乙只通过可靠度 800 的甲、可靠度 750 的路线收到该消息
WHEN 消息在有效期内送达且 freshness=1000
THEN 乙取得的转述证据可信度为 ROUND_HALF_UP(900*800*750*1000,1000^3)=540
AND 可以把它作为普通行动前提

GIVEN 同一根事实 F 又被三人转述给乙
WHEN 重建信念
THEN F 仍只按一个 rootSourceFactRef 计入，不因谣言循环重复增信
AND 后续反证追加为 OPPOSE 证据，不删除原证据

GIVEN 某势力的四项观察来源都为 1000，IntelligenceDisruption=500
WHEN 使用第一版默认观察权重
THEN FactionObservation = (10000000-1000000)/10000 = 900
AND 不读取任何无来源的“组织感知”隐藏值
```

### 11.26 世界行动统一成本与事实链

```text
GIVEN 一个 NPC 候选行动效用最高但缺少真实路线
WHEN RESOLVE_NPC_ACTIONS 验证候选
THEN 该候选在签发 WorldActionIntent 前被排除
AND 不扣时间、物品或货币，也不产生结果事实

GIVEN 另一个 durationMinutes=0 的合法即时行动已经锁定物资和路线后判定失败
WHEN COMMIT_WORLD_ACTOR_ACTION 提交
THEN WorldActionIntent、成本预留、WorldActionResolution、成本事实和失败事实可完整串联
AND 已发生成本保留
AND 技术重试复用原 inputHash 与 seedRef，不再次扣除
```

### 11.27 NPC 门槛、节奏与同分重放

```text
GIVEN 一个局内 NPC 的普通行动唯一必要命题 usableConfidence=499
WHEN 到达 NPC 决策时点
THEN 该行动不进入合法候选

GIVEN 两个合法候选的 Utility 与 Urgency 完全相同
WHEN 首次结算、断线重试和事实账重放分别选择行动
THEN 三次都按 SELECT_NPC_ACTION_BY_CANONICAL_ORDER 取得同一 actionTemplateId
AND BaseCadenceMinutes 只能是 15..1440 的局内分钟
AND NextCadence 只向上取到十五分钟块
```

### 11.28 活动对局 NPC 与共享世界版本隔离

```text
GIVEN 对局冻结 NPC 丙的 sourceNpcVersionId=V7
WHEN 随后年度推演发布 V8 并使丙死亡
THEN 活动对局仍按 V7 的身体、知识和策略完成
AND V8 不进入 MatchNpcSnapshot 或 MatchNpcKnowledgeOverlay

WHEN 本局候选历史进入正史裁决
THEN 系统验证 V7 在来源世界切片中真实存在，而不是要求 V8 仍存活
AND 接受后的当前世界差异通过 HistoricalInertiaPlan 闭合
AND 无合法闭合时只把正史置为待恢复，个人结算与本局事实不撤销
```

### 11.29 世界行动跨月完成与中断

```text
GIVEN 一个世界行动在本月最后一天开始且 durationMinutes=4320
WHEN COMMIT_WORLD_ACTOR_ACTION 接受该行动
THEN 本月只写实际开始成本、ACTION_STARTED 和一个未关闭承诺
AND 不写三天后的完成结果

WHEN 后续月片到达 commitment.dueAtWorldMinute
THEN RESOLVE_WORLD_ACTION_COMMITMENT 只执行一次
AND 先写三天内实际成本，再写完成或失败事实，再关闭承诺

GIVEN 行动者在完成前死亡或行动来源失效
WHEN 对应中断事实先到达
THEN 系统按真实中断时刻结算已发生成本、释放未使用预留并写关闭记录
AND 技术重试不能重复消耗，跨年未到期承诺也不能提前完成或丢失
```

## 12. 整版确认登记

本表不是新的逐项提问。它把整版采用时会一起生效的规则分成五组，主创可以整体采用，或只指出需要修改的组和章节。

| 组 | 已经固定、不再重复讨论 | 本文给出的待采用完整候选 |
| --- | --- | --- |
| 总体执行 | 三大核心、事实先于故事、个人结算先于正史、不可变快照、死亡只跨世保留知识 | 小接口深实现、统一操作去重、恢复状态机、一次性删除旧合同 |
| 游戏世界 | 共享世界、年度同一时间点、四季攻城、清剿与地区事件、严格高档覆盖、S 封存、历史惯性 | 十二月片公式、NPC/势力预算、资源经济、节点生成参数、历史惯性搜索与伤痕 |
| 游戏角色 | 无限轮回线、宿慧觉醒、一级零经验新人生、经验余值、装备位、耐久、核心损毁、只有知识跨世 | 账号凭证成本、知识可用性、属性软增长、技能熟练、七力量、人生模拟、修复与重铸全部参数 |
| 游戏对局 | 固定三任务、装备可降战力入场、无备用装备、自动战斗、六边形精英/Boss、死亡与时间终点、故事优先 | 任务权重、地图与时间、自由行动、NPC 时间线、战斗公式、五维评价、三类完整算例 |
| 跨核心 | 历史节点可刷资源、仅货币重复衰减、关键物品不能携出、封存每天五份 A 奖励 | 外部流入账、截止双分支、世界服务双预留、死亡合并、故事校验和全部失败恢复 |

### 12.1 目前到底还有什么没有确认

结论不是“每个细节都确认到位”。当前已经完成的是可执行架构、主调用顺序、失败恢复和一整套候选算法；未确认内容分成两类，不能混在一起。

第一类是主创可以整版采用或集中修改的产品选择：

| 编号 | 待整版确认的选择 | 本文给出的默认候选 |
| --- | --- | --- |
| `P1` | 年度推演期间的新世界写入 | 截止后进入单序列队列；年度版本先发布，再按原受理顺序重放 |
| `P2` | 十二月片怎样使用年度率 | 年率基点按十二月带余数分摊，全年名义率不放大 |
| `P3` | 世界规则冲突与历史惯性无法闭合 | 显式 `conflictKey`；合法替代失败后允许带来源的历史惯性伤痕 |
| `P4` | 额外轮回线成本 | 第一个额外轮回线 `20` 凭证，此后每条增加 `10`；无合法人口时只保留待办与费用预留 |
| `P5` | 有效属性和准入战斗力 | 整数平方根软增长；三个标准场景和调和平均，所有基准表版本化 |
| `P6` | 技能、状态、道具与七力量 | 有效事实成长、唯一状态公式、内容声明消耗时点；七体系共用行动壳但不共用资源 |
| `P7` | 普通修复与完整重铸参数 | 修复材料和费用向上取整；重铸采用核心设定 `7.1` 整版表 |
| `P8` | 任务、地图、自由行动和 NPC | 固定权重抽三个任务、`7..12` 地图点、统一能力/风险公式、NPC 证据与策略结构、可信度门槛、唯一同分顺序和自主时间线 |
| `P9` | 六边形战斗与评分 | 半径、2 AP、命中/暴击/伤害、敌方 AI、五维评分和 S 额外门槛采用第 7 节 |
| `P10` | 延迟转世、迟到封存奖励和撤离消耗 | `LifeSuccessionLink`；迟到奖励用 `EntitlementEffectRecord` 与 `ExperienceLedgerEntry(ARCHIVED_HISTORY_ONLY)` 记入旧身份及遗产；撤离成功才消耗、受打断不消耗 |
| `P11` | 世界与对局整包数值表 | 一次采用并版本化反应链深度 `32`、评价权重、世界指标权重、清剿间隔、节点与地图公式、`21600..43200` 分钟预算、战斗查表和全部夹具输入；禁止分散采用半张表 |

第二类不是靠全局问答能确定的系统选择，而是必须逐条生产的版本化游戏内容：

- 种族、年龄、武器、装备和力量体系的系数与基准测试表。
- 七套力量每项技法的资格、资源、恢复、媒介、代价、失控和反制。
- 每种物品、状态、词条、材料、核心、装备结构、配方和保底池。
- 各地区资源容量、生产设施、路线风险、市场、法律、遗产与许可规则。
- 每个历史节点的默认主角、真实任务池、惩罚、评分表、S 路径和普通资源来源。
- 每个 NPC、敌人、精英和 Boss 的知识、目标、行动、阶段、预兆与反制窗口。
- 传说主题与道德轴映射，以及关系行为到各维度的内容表。

这些内容缺失时返回 `CONTENT_INCOMPLETE`；架构不能用一个全局默认值假装所有地区、种族、技能和剧情已经设计完成。

### 12.2 本轮已经消除的直接冲突

以下事项不再留两套答案：

1. 合法重复对局经验全额结算，不使用旧文档的 `30%` 路径。
2. 每年恰好四个攻城容器，不是“至少四个”。
3. `SealedEntitlement` 由世界拥有，只引用受益身份；角色不拥有或转让长期资格。
4. `DeathTransaction` 是唯一死因真相；终局记录不再保存第二套死因。
5. 延迟下一世使用 `LifeSuccessionLink`，不回写不可变终局记录。
6. 状态附加只保留 6.5 的差值公式，不再保留第二套比例公式。
7. 任务谓词只派生可结算状态；对局终点固定为角色终局、付费主动撤离、预声明节点不可逆决胜、已接受主动结算、时间耗尽。普通节点/遭遇完成不是角色死亡后的额外阶段。
8. 随机只让逻辑抽取序号进入种子，技术重试编号永不改变结果。

在五至七节中出现的 `PROPOSED` 规则仍是待整版确认内容。主创采用后，必须完成以下原子更新：

```text
1. 把本文状态改为正式，并分配 rulesetVersion。
2. 把采用的候选参数移入核心系统设定正式正文。
3. 用同一版本更新 OpenSpec 规格和验收夹具。
4. 实现只能读取这一份规则包，不保留旧参数兼容分支。
```
