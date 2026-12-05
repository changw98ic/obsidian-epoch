## Context

Journey 的现状不是一个产品流程，而是多代实现叠加：客户端可以准备任务，服务器可以发 offer，旧 MCP 有 proposal/commit/intent，另有签名行动选项设想和自由文本 GM 模式；结果又分为多套对象、HTML、album 和 continuation。玩家看到的是术语、摘要和下一行动，而不是“任务是什么、完成了多少、为什么结束、到底得到或失去了什么”。

现有代码已经给出必须保留的时间架构：tools/agent-server/lib/epoch/journeyRuntime.ts 会通过 reserveMirrorWindow 冻结 historicalMirrorTimeWindow 和 worldSlice，Journey 的 worldMode 是 mirror；docs/architecture/obsidian-epoch-full-architecture.md 也把它定义为服务器冻结的历史镜像。tools/agent-server/lib/epoch/gameCoreJourney.ts 的 solidifyJourneyWorld 则负责在结算后固化可证明结果。因此，现实倒计时只能是本局操作期限，不能被实现成共享世界实时推进。

当前行动架构必须被替换：现有 commit_journey_intent 只是把自然语言映射到服务器已有 option，journey_gm_act 又形成另一套自由文本 GM 状态。目标不是修补其中一条，而是删除选项回合和 GM 分叉，建立一个对所有任务、所有行动形式和所有终局都成立的唯一对局。

旧 Journey 数据已经包含旧合同产生的结果、记忆、continuation 和共享世界后果。产品决定不是迁移这些历史，而是把旧 Journey 和全部因果派生后果删除，再从剩余非旧 Journey 规范事件重建世界投影。

## Goals

- 让真实玩家只做两个产品层面的决定：从服务器任务中选一项；用自然语言指挥 Agent 如何尝试完成它。
- 让 Agent 能使用任何获准 MCP 能力，而不是被迫从服务器给出的行动菜单中二选一。
- 让服务器给出可直接用于 MCP 的规范起始地点、目标地点、当前地点和已知可达地点，Agent 不需要也不允许猜地点 ID。
- 让服务器任务、历史世界切片、裁决规则和规范事件成为唯一事实来源。
- 让主线任务在所有状态、提示和结果中优先级最高，并给出稳定、可解释的完成度。
- 让未选分支任务仍可见且标记未完成，但明确不参与进度。
- 让游戏内任务时限映射为现实操作期限，同时保持共享世界时钟完全独立。
- 让四种终局在并发、重启和边界时间下都只结算一次。
- 让任何知道不可猜测 URL 的人都能看到完整、只读、可理解的结果页。
- 让旧 Journey 及其派生影响从权威数据和运行路径中彻底消失。

## Non-Goals

- 不为旧客户端、旧结果、旧工具或旧数据保留兼容层。
- 不把 Journey 改成实时推进共享世界时钟的模式。
- 不让玩家填写任务、身份、地点、奖励、期限、分支或成功条件。
- 不提供行动菜单、签名选项、推荐下一行动或 GM 特权模式。
- 不让模型文字、玩家声明或结果故事直接改变进度和世界。
- 不在一局结束后继续同一局，也不自动开始下一局。
- 不把公开结果 URL 扩大为公开身份状态、任务市场或行动权限。

## Decisions

### 1. 玩家、身份与任务入口

玩家是持有 player token、通过自然语言操控 Agent 的用户。服务器会话保存 currentIdentityId；Journey 的 list、select、status 和 act 都从认证上下文解析它。Journey 请求不接受 playerId、identityId 或所有权字段，也不能用 Journey 调用切换身份。

服务器任务市场返回一至六项当前有效任务。常态目标是三至六项，但补充失败时宁可返回一至两项真实任务，也不生成填充任务。没有有效任务时返回可重试错误，不要求玩家写任务。

公开 Journey 专用操作只有四个：

1. obsidian_epoch.list_journey_tasks：读取当前服务器任务。
2. obsidian_epoch.select_journey_task：玩家提交 taskOfferId 选择任务并原子开局。
3. obsidian_epoch.journey_status：读取唯一当前对局；无进行中对局时可返回最近结束结果的引用和“当前无对局”。
4. obsidian_epoch.act_journey：在没有更具体领域工具时提交自由自然语言行动。

移动、调查、交易、库存、社交、战斗等已获准领域 MCP 工具继续存在。它们不是 Journey 行动选项；Agent 根据玩家自然语言和服务器给出的地点引用自行选择工具。当前身份有进行中 Journey 时，相关读取必须查询本局镜像中的地点、库存、关系和已知事实；所有会改变状态的调用还必须经过当前 match action gate。没有统一 journeyContext 的调用一律拒绝，绝不混读或写入 live world。

删除 prepare/start/compact、proposal/commit/intent、get turn/choose option、recall、resume、transition to GM、GM act/settle 和 continuation 全部路径。

### 2. 服务器任务合同

JourneyTaskChoice 的公开字段固定为：

- taskOfferId
- title
- whatToDo
- successCondition
- whyItMatters
- startLocation
- objectiveLocations
- historicalSetting
- difficulty
- timeLimitGameDays
- realTimeLimitSeconds
- rewardPreview
- expiresAt
- marketSnapshotVersion

JourneyLocationRef 固定包含 locationId、name、regionId、kind 和 historicalDescription。locationId 与 regionId 是服务器提供给 Agent 的可执行公共引用，不属于需要隐藏的内部字段。任务选择和每次 status 还返回 locationContext：

- currentLocation：身份在本局历史镜像中的当前位置。
- objectiveLocations：完成任务所需的已知目标地点。
- knownReachableLocations：当前身份已知且从 currentLocation 可执行到达的地点，按服务器稳定顺序返回。

如果真实目标是隐藏地点，服务器仍必须提供一个可执行的已知搜索区域或起点。规范调查事件发现地点后，服务器把新的 JourneyLocationRef 加入 locationContext。任务若没有有效起点，也不存在任何规则支持的到达或发现路径，就不能发布。Agent 提交不在冻结 worldSlice 或当前发现权限中的地点 ID 时返回 journey_location_unknown，不做状态变化。

服务器内部保留 catalog、生成 prompt、适配分、主线图、分支、隐藏后果、奖励公式、镜像选择参数、world-slice hash 和 offer claim 信息。公开序列化使用字段白名单，任何内部字段出现即失败。

select_journey_task 只接受 taskOfferId、marketSnapshotVersion 和 idempotencyKey。事务内重新检查认证、当前身份、快照、offer 状态和同身份唯一进行中对局，然后生成并验证任务计划，冻结历史镜像、起始地点、目标地点和初始可达地点，写入现实期限，claim offer，创建 match 并保存幂等响应。任一步失败全部回滚。

### 3. 历史镜像和现实期限是两条独立轴

选中任务时，服务器确定 historicalMirrorTimeWindow。其历史跨度与任务的 timeLimitGameDays 相符，并冻结该时间窗所需的 worldSlice。之后所有行动读取这份冻结事实；共享世界后来发生的时钟推进和事件都不能改写本局的历史背景。

同时记录：

- acceptedAtRealTime：任务选择事务的服务器接受时间。
- realTimeLimitSeconds：本局允许玩家交互的现实秒数。
- dueAtRealTime：acceptedAtRealTime 加 realTimeLimitSeconds。
- timeLimitGameDays：任务叙事和历史时间窗使用的游戏日数。

默认换算是每游戏日 30 个现实秒。因此 30 个游戏日对应 900 秒，也就是 15 分钟。这个换算是 Journey 配置，不读取全局世界时钟的倍率，不使共享世界跳过 30 天，也不改变其他系统的时间。

历史窗口是已经冻结的对局舞台；现实倒计时只是玩家可以提交操作的期限。行动产生的历史时间点由本局规则在冻结窗口内分配，不能靠修改客户端时间或共享世界时间获得额外期限。

### 4. 统一 Journey 上下文与自由行动的权威边界

所有 Journey 相关领域调用使用一个统一输入信封：

- JourneyReadContext：matchId、expectedVersion。
- JourneyCommandContext：matchId、expectedVersion、idempotencyKey。

只读领域工具在业务参数之外必须携带 journeyContext=JourneyReadContext。会改变状态的领域工具必须携带 journeyContext=JourneyCommandContext。服务器始终从 player token 再解析 current identity 和 active match，并校验信封，不能信任客户端借此选择另一身份或对局。缺失信封返回 journey_context_required；matchId 不等于当前 active match 返回 journey_context_mismatch；expectedVersion 过期返回 journey_version_conflict。写入幂等作用域固定为 player、identity、match、tool operation、idempotencyKey；同一规范输入重放原响应，不同输入复用 key 返回 journey_idempotency_conflict。

act_journey 输入固定为 intentText 加 journeyContext=JourneyCommandContext，因此它与所有领域写工具使用同一并发和重放语义。

intentText 只表达玩家想尝试什么。它不能携带“我已经成功”“我拥有某物”“目标已经死亡”等权威事实。服务器按以下顺序处理：

1. 从 player token 解析玩家和 currentIdentityId。
2. 读取唯一 active match，并校验 journeyContext 的 matchId、expectedVersion 和 operation-scoped idempotencyKey。
3. 在同一原子门内记录 acceptedAtRealTime；到期时不接受行动。
4. 校验意图长度、内容和当前身份是否有执行能力。
5. 用服务器提供的 currentLocation、objectiveLocations 和 knownReachableLocations，在冻结的 historical worldSlice 中解析目标、规则、资源、距离、风险和行动成本；拒绝 Agent 编造的地点。
6. 运行确定性规则；需要模型理解语言时，模型只能生成候选结构，服务器 schema 和规则再次验证。
7. 写入规范 action、consequence、ledger、identity、world-in-mirror 和 evidence 事件。
8. Journey observer 用这些规范事件更新主线和额外目标，再运行终局服务。

响应 JourneyActionResolution 至少包含：

- actionId 与 acceptedAtRealTime
- attemptedAction：服务器理解的具体尝试
- legal 与 success
- explanation：普通语言说明为何成功、失败或部分成功
- observedConsequences：玩家实际能知道的后果
- canonicalChanges：公开且可验证的状态变化
- mainProgressBefore 与 mainProgressAfter
- extraProgressChanges
- matchVersion
- state=in_progress，或 ending 与 resultUrl

领域 MCP 工具绕过自然语言解析，但不能绕过认证和 journeyContext：读取工具必须用 JourneyReadContext 返回当前镜像事实与 match version；写工具必须用 JourneyCommandContext 经过期限门、版本/幂等、事件归属、进度观察和终局服务。无历史镜像实现的工具返回 journey_action_not_supported，不能读取混合状态或写 live world。

### 5. 主线图、分支和完成度

MainMissionDefinition 冻结以下玩家可见内容：title、objective、successCondition、whyItMatters、historicalSetting、startLocation、objectiveLocations，以及有序 requirement groups。内部图必须非空、无环且初始可达，并满足固定复杂度上限：一局有 1 至 10 个 requirement groups；每个 branch group 有 2 至 4 条路线；每条路线有 1 至 6 个 child tasks；全图所有路线的 child tasks 合计不超过 24。超限任务不能发布。

线性步骤各自是一个 requirement group。每个分支集合也是一个 requirement group，无论各路线包含几个 child task，都只占一个主线进度单位。这让路线长短不会改变总分母。

每个 branch child task 都返回：

- title 与 successCondition
- status=completed 或 unfinished
- routeState=pending、selected 或 unselected
- countsTowardProgress
- evidenceSummary，仅在有公开规范证据时存在

分支尚未确定时，分支 group 自身是一个未完成的计数要求，所有 child task 为 pending 且不单独计数。路线选择器对候选事实按 acceptedActionSequence、canonicalEventSequence、冻结 routeOrder 排序，取唯一最小项：先出现的规范事件优先；同一规范事件同时满足多条路线时，routeOrder 较小者优先。选择在一个事务内把胜出路线标成 selected，把兄弟路线标成 unselected，之后不可切换。observer 即使乱序接收也必须先按规范序号重排，因此重放结果一致。selected 路线的 child task 参与判断该 group 是否完成；unselected 路线的 child task 永远显示 unfinished、countsTowardProgress=false。

MainMissionProgress 固定返回：

- completedRequirementCount
- totalRequirementCount
- percent，向下取整
- completedRequirements
- currentRequirement
- unfinishedRequirements
- branchGroups，包含全部 selected、unselected 和 pending child task

只有所有 requirement group 完成时才是 100% 和 main_completed。额外目标的完成状态、分数和奖励使用另一套集合，不能直接改变主线分子、分母、当前要求或 endReason；但执行额外目标的行动所产生的规范 killed、永久阻塞或期限事实仍必须进入同一个终局服务并可结束本局。

status 和 Agent 回答先说主线标题、成功条件、为什么重要、X/Y、当前要求和还差什么证据，同时给出 currentLocation、相关 objectiveLocations 和 knownReachableLocations 的规范 ID，再说现实剩余时间，然后才说额外目标和最近后果。它可以描述目标和障碍，但不能给出“只能点 A 或 B”的选项，也不能生成 nextAction。

journey_status 是发现当前对局的生命周期读取，不要求客户端先知道 matchId，也不接受 identityId 或任意 matchId。服务器从认证上下文返回当前 active match；没有 active match 时，只返回当前身份的最近 ended result 引用和 noActiveMatch=true。active JourneyMatchState 固定包含 schemaVersion、matchId、matchVersion、status、mainMission、mainProgress、locationContext、historicalMirrorTimeWindow、timeLimitGameDays、realTimeLimitSeconds、dueAtRealTime、remainingRealSeconds、extraObjectives 和 boundedRecentConsequences；ended 状态只返回 matchId、status、endReason 和 resultUrl，不复制另一套结果。

### 6. 四种终局和并发顺序

唯一终局枚举为：

1. main_completed：全部主线 requirement group 有规范完成证据。
2. identity_killed：当前身份有 cause=killed 的规范致死事件，且主线未完成。
3. main_blocked：有规范事实证明第一项未完成主线要求的所有合法路线永久关闭。
4. timed_out：服务器 acceptedAtRealTime 大于或等于 dueAtRealTime，且没有更高优先级已提交事实。

一批已接受事件同时满足多个条件时，优先级固定为 main_completed > identity_killed > main_blocked > timed_out。失去优先权的事实不会丢失：例如最后一击完成主线同时死亡，结束原因是 main_completed，身份结果仍是 killed，死亡损失仍结算。

每个状态读取、act_journey、会改变状态的领域工具、行动后 observer、致死身份事件、路线失效、期限维护和启动恢复都会进入同一个 JourneyTerminalService。服务使用 match-level serialization fence、唯一 terminal row 和 event watermark。

期限边界规则：

- acceptedAtRealTime < dueAtRealTime：行动被接受，即使执行跨过 deadline，也完整执行并先做行动后终局判断。
- acceptedAtRealTime = dueAtRealTime：不接受行动，进入 timeout 判断。
- acceptedAtRealTime > dueAtRealTime：不接受行动，进入 timeout 判断。

终局 fence 一旦提交，匹配永不再开放。即使 HTML 或外部投影需要重试，新的行动也返回 journey_match_ended。只有结束这局的原始幂等请求可以重放原响应。

main_blocked 必须记录 blockingSourceEventId、blockingFact、firstUnreachableRequirement 和为什么所有路线都关闭。困难、暂时失败、不知道做什么、玩家离线、主动停止、完成额外目标都不是强制阻塞。

### 7. 结算、账本与共享世界固化

终局使用一份不可变事件快照同时构造 terminal、settlement、solidification batch、result snapshot 和 outbox。权威提交点不依赖故事、HTML 或模型评价。

SettlementLedger 覆盖：货币、资源、物品、进展、身份状态、NPC 关系、阵营、地区和任务奖励。数字项必须满足 before + delta = after；状态项必须记录 before、cause、after。所有项都带 sourceEventIds，重复事件只算一次。

对局中的变化先存在历史镜像中，不直接写共享世界。终局 solidifier 只提升满足显式因果规则的规范后果，每项包含 affectedEntity、before、change、after、sourceEventIds 和 settlementId。没有对应规则的历史事实仍可写进本局结果，但 worldChanges 明确写“未改变共享世界”。

共享权威事件与 outbox 在本地事务中按 settlementId 唯一写入；投影消费者可以重试但不能重复应用。它不推进共享世界时钟。

不同 ending 的奖励规则：

- main_completed：主线奖励一次，已完成额外奖励按规则发放，所有成本和后果保留。
- identity_killed：不发主线奖励；保留已提交收获、成本、额外奖励、死亡损失和可固化后果。
- main_blocked：不发主线奖励；只有任务冻结时就声明的服务器撤回补偿可以发放，并明确叫补偿。
- timed_out：不发主线奖励；保留 deadline 前已提交的所有结果。

故事失败或矛盾时使用结构化事实模板，不影响结算。

### 8. 唯一公开结果对象和可见页面

每局结束产生一个 schemaVersion=1 的 JourneyMatchResult 和一个至少 192 位随机性的 publicResultId。URL 采用不可预测 path，不使用可枚举数字，也不要求 query token。知道 URL 的任何人都可以匿名打开；页面只读、不公开目录、不授予私有 API 或行动权限。

公开结果在持久化前通过 allowlist 清洗。不能包含 player token、账户 ID、身份所有权 ID、私密资料、内部 prompt、隐藏图、hash、幂等 key、原始私密事件或运维信息。所有自由文本做 HTML 和 script-safe 转义，并使用内容安全策略。

固定显示顺序：

1. 主线任务、目标、成功条件、起始与目标地点、为什么重要、历史背景。
2. 结束原因和该原因的具体解释。
3. 主线完成度、已完成要求、未完成要求、全部分支任务及计数状态。
4. 身份结果。
5. 逐项收益、损失、before/after 和原因。
6. 共享世界变化；没有变化也明确写出。
7. 评价。
8. 额外目标。
9. 最多 12 个事实故事节点。
10. 默认折叠的行动回顾，最多 20 条。

行动回顾只显示“尝试了什么、服务器确认了什么、主线进度是否变化”，不显示隐藏推理和行动选项。超过 20 条时固定保留首条、终局行动，以及完成每个 requirement group 的那一条规范行动；由于 requirement groups 最多 10 个，这个必保集合最多 12 条。剩余位置先保留分支承诺行动，再按时间从近到远填充，并显示省略数。未逐条保留的细节仍存在于结构化主线、分支和结算事实中。

故事节点固定保留开场、每个已完成 requirement group 的一个事实节点和终局节点；主线最多 10 组，因此完整主线的必保集合最多 12 个。还有空位时才按时间加入没有改变计数但影响结果的重要事实。

结果不含 nextAction、continue、resume、推荐下一局、预选任务、续局凭证或任何可变按钮。页面在桌面和移动端保持相同语义顺序，并留存四种 ending 和致死完成的可复现截图。

### 9. 完整对局边界与下一局

一局的完整顺序是：服务器任务列表 → 玩家选任务 → 历史镜像冻结并开局 → Agent 任意合法行动 → 规范事实更新主线 → 四种终局之一 → 唯一结算和公开结果。到结果为止本局已经完整结束。

活着的 current identity 跨 Agent 主机由 player token 恢复。它若没有 active match，下一局仍从服务器当前任务列表开始，必须再次由玩家选任务。上一局故事和未完成额外目标只能作为历史，不能自动生成或选择任务。

identityOutcome=killed 时，死亡身份归档。下一身份由非 Journey 的服务器身份生命周期发放；Journey 输入不能复活、替换或自定义身份。

私有身份和 active match 仍按玩家隔离；公开结果 URL 是唯一跨玩家可读例外。

### 10. 旧 Journey 全量删除

本次不是数据迁移，而是破坏性 purge。删除范围包括旧 offers/claims、draft/prepared/active/ended matches、主线投影、proposal、option、turn、episode、GM 状态、行动记录、settlement、results、HTML、album、continuation、resume credential、local-secret binding、Journey memory、solidification、outbox、receipts、idempotency、prompt cache 和 Journey-specific canonical events。

删除还必须覆盖因果闭包。清理器以 journeyId、matchId、sourceEventId、correlationId、settlementId、publicResultId、continuationId、outbox lineage 和 projection lineage 建图，递归加入所有“若没有旧 Journey 源就不会存在”的下游事件和记录。共享 projection 若混合了旧 Journey 与独立来源，整份投影丢弃，然后只从剩余独立规范事件重放；不能用手写反向 delta 猜测恢复值。

执行顺序：

1. 进入维护窗口，停止 Journey 和依赖写入。
2. 运行只读 preflight，输出每类直接记录、下游因果记录和受影响 projection 数量。
3. 对无法分类的 lineage 直接中止，不静默保留也不猜测删除。
4. 创建一个加密、离线、运行时不可访问的完整回滚快照。
5. 在数据库副本或完整事务上删除因果闭包、删除旧 schema 数据并重放剩余事件。
6. 验证零旧 Journey 引用、所有唯一约束、引用完整性、身份、余额、库存、NPC、阵营、地区和世界投影等于剩余事件全量重放。
7. 由最终 cutover 任务在同一个维护切换点同时启用 replacement database、新 Journey 运行时、MCP/HTTP 路由、前端和发布物；新旧格式绝不同时提供服务。
8. 数据与运行时切换后继续关闭 Journey 和所有依赖真实写入口；只在可丢弃隔离租户或回滚事务里完成产品验收。失败时在任何新真实写入发生前同时回滚数据指针和运行时。
9. 验收通过后安全销毁临时回滚快照，确认没有旧档案，再开放真实写入；开放后禁止回滚旧格式，只能停写并从新规范状态前向修复。

旧 URL 统一返回不可区分的 not found；旧客户端方法返回 method not found；运行时代码不保留读取、转换或重建旧数据的路径。

### 11. 持久化模型与唯一约束

新合同最少需要以下权威记录：

- journey_task_snapshots 与 journey_task_offers
- journey_matches，包含冻结任务、镜像窗口、world slice 引用、现实期限、版本和 current identity 归属
- journey_requirement_events 与 journey_extra_events
- journey_action_receipts，包含幂等 fingerprint、acceptedAt 和规范 source event 引用
- journey_terminal_records
- journey_settlements 与 settlement_ledger_entries
- journey_results 与 public_result_routes
- journey_solidification_outbox

数据库约束：每身份最多一局 in_progress；每 match 一个 terminal、settlement、result 和 publicResultId；每 offer 最多 claim 一次；开局前的 task selection receipt 按 player、select operation、idempotencyKey 唯一；active-match command receipt 按 player、identity、match、tool operation、idempotencyKey 唯一；每 source event 在同一进度/账本投影最多消费一次；每 settlement/world effect 最多固化一次。

启动恢复从这些结构化记录恢复状态，不能从故事、HTML 或旧 JSON 反推。

### 12. 错误、重试和限流

公开稳定错误至少包括：

- player_auth_required
- active_identity_required
- journey_task_market_unavailable
- journey_task_snapshot_stale
- journey_task_unavailable
- journey_active_match_exists
- journey_match_not_found
- journey_version_conflict
- journey_idempotency_conflict
- journey_context_required
- journey_context_mismatch
- journey_action_not_supported
- journey_action_invalid
- journey_location_unknown
- journey_match_ended
- journey_rate_limited

错误使用普通语言说明玩家下一步需要刷新、等待还是重新读取状态，但不能替玩家选任务或生成 action option。限流失败不消费幂等 key、不 claim offer、不接受行动。严格 schema 对未知字段返回标准 invalid params；删除的方法返回标准 method not found。

### 13. 实施与切换顺序

实现必须按依赖落地：

1. 先写合同与失败测试，冻结四个 Journey 操作、领域工具接线和禁止旧字段。
2. 建新存储、历史镜像和主线投影，不注册公开新路径。
3. 实现任务 list/select、自由行动、领域事件 observer 和终局服务。
4. 实现结算、固化、结果对象和公开页面。
5. 更新 Agent Console、MCP package、prompt、文档和运维工具。
6. 实现 purge 工具，在数据库副本上完成因果闭包删除、投影重放和失败回滚测试，但不激活生产 replacement database。
7. 在隔离环境用新运行时和候选数据库完成四种 ending、并发、重启、浏览器和真实自然语言 E2E，作为切换前门禁。
8. 进入维护窗口，再次执行生产 preflight 和 purge；在一个原子 cutover 中同时切换数据库、工具、路由、前端与发布物并删除旧运行路径。
9. 在真实写入口仍关闭时，通过可丢弃隔离租户或回滚事务对切换后的运行面执行四种终局、匿名结果、数据不变量和无旧合同验收；通过后销毁临时快照并开放写入，开放后不再允许旧格式回滚。

最终 cutover 任务必须依赖前端、发布物、文档、purge 和 E2E 完成，不能先切服务再等待消费者追上。

## Complete Player Flow

### A. 没有进行中的对局

1. 玩家用自然语言询问可做的 Journey。
2. Agent 调用 list_journey_tasks。
3. Agent 按服务器返回顺序展示一至六个任务，不改写目标、不隐藏起始/目标地点和期限、不替玩家选择。
4. 玩家明确选中一个任务。
5. Agent 调用 select_journey_task，只提交 taskOfferId、snapshot 和幂等 key。
6. 服务器原子冻结历史窗口、world slice、起始/目标/初始可达地点、主线、分支、奖励和现实 deadline，返回 in_progress 状态。

### B. 对局进行中

1. Agent 读取 status，取得 matchId 和 expectedVersion，并先告诉玩家主线、X/Y、当前要求、当前位置、相关目标/可达地点 ID、还差的证据和现实剩余时间。
2. 玩家用自然语言说想做什么，不从服务器菜单选动作。
3. Agent 选择最具体的获准领域工具；读取携带 JourneyReadContext，写入携带含新 idempotencyKey 的 JourneyCommandContext；没有合适工具时以同一写信封使用 act_journey。
4. 服务器在 acceptedAt 门、match version 和冻结历史世界中裁决。
5. 服务器返回具体成功/失败、实际后果和进度变化。
6. 若未终局，玩家继续自由指挥；若触发终局，直接进入结算。

### C. 对局结束

1. 终局服务按 main_completed、identity_killed、main_blocked、timed_out 的优先级写唯一 terminal。
2. 同一事件快照闭合账本、固化支持的世界后果并写唯一 result。
3. 状态和终局行动响应返回永久公开 resultUrl。
4. 结果页先解释任务和结束，再显示进度、身份、得失、世界变化；行动回顾最后且折叠。
5. 任何后续行动被拒绝，本局没有下一行动。

### D. 下一局

1. 活着身份保留服务器确认的当前状态；死亡身份先经过下一身份生命周期。
2. 玩家再次询问任务时，Agent 重新调用 list_journey_tasks。
3. 玩家重新选择；新 match 使用新的历史镜像和期限，与旧 match 完全分开。

## Risks and Mitigations

- 自由行动可能产生模糊或越权结果。缓解：模型只做语言结构化，服务器规则、schema、资源和历史 world slice 决定事实；无支持的工具失败关闭。
- 领域工具可能误写 live world。缓解：current identity 有 active match 时，统一 action gate 要求 match correlation；未接入历史模式的写操作一律拒绝。
- 分支显示可能让玩家误以为未选任务拉低完成度。缓解：每项明确显示“未选择，不计入进度”，进度按固定 requirement group 计算并在 UI 解释分母。
- 长执行跨过 deadline 可能引发竞态。缓解：原子 acceptedAt 规则、expectedVersion 和 match fence；deadline 前接受的行动完整执行一次。
- 公开 URL 可能被转发。缓解：这是明确产品行为；URL 高熵、无索引，内容在落库前彻底清洗，且页面不授予私有访问。
- 旧数据因果删除可能误删或漏删。缓解：只读 preflight、显式 lineage 图、未知来源中止、离线快照、在副本重放、全投影等价验证和原子切换。
- 一次性删除没有长期回退。缓解：只在完整 E2E 和 replacement 验证通过后切换；临时快照保留到验收结束，随后按“旧对局全删”决定销毁。

## Confirmed Decisions

- 玩家就是连接 MCP、用自然语言操控 Agent 的用户；身份由服务器当前会话解析。
- 任务由服务器发放，玩家只选择任务。
- 对局内没有行动选项；Agent 可以用任何获准形式完成任务。
- Journey 使用冻结历史镜像，不实时推进共享世界。
- 默认 30 个游戏日对应 15 分钟现实操作期限。
- 未选分支任务显示未完成，但不参与进度。
- 主线任务优先级最高；额外目标独立。
- 公开结果 URL 任何人都能打开。
- 旧 Journey 和全部派生后果全删，不迁移。

## Open Questions

无。实施中若发现无法从现有规范事件安全判定旧 Journey 因果闭包，purge 必须停在 preflight，不能自行改变上述产品决定。
