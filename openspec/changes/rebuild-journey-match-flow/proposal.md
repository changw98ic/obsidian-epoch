## Why

Journey 目前同时存在客户端自定义任务、服务器选项回合、自由文本 GM、旧结果页和 continuation 等互相冲突的路径，玩家无法知道自己接了什么任务、做到哪一步、为什么结束、具体改变了什么。现有引擎已经把 Journey 建模为冻结的历史镜像对局，但部分合同又把现实倒计时误写成共享世界实时推进，必须一次纠正。

本变更建立所有 Journey 共用的唯一完整流程：服务器发任务，玩家只选任务；对局在冻结的历史世界切片中进行；Agent 可以用自然语言和任何获准 MCP 能力尝试完成任务；服务器只用可验证事实计算主线；主线完成、身份被杀、主线被强制阻塞或超时后立即结算；任何拿到结果 URL 的人都能看到固定结果页。旧 Journey 及其全部派生后果不迁移、不保留。

## What Changes

- 玩家是持有 player token、通过自然语言操控 Agent 的真实用户。服务器从会话解析唯一当前身份，Journey 请求不允许客户端填写或切换身份。
- 服务器返回一至六个可选任务；玩家只能提交服务器 taskOfferId。任务正文、主线图、分支、可直接用于 MCP 的起始地点与目标地点、历史时间窗、世界切片、奖励和时限全部由服务器生成并冻结。
- 对局发生在服务器冻结的历史镜像中。任务的游戏内时限与玩家现实操作期限是两套明确字段；默认一游戏日对应现实 30 秒，因此 30 个游戏日对应 900 秒。这个换算不推进、也不改写共享世界时钟。
- **BREAKING**：删除服务器行动选项、签名回合和“两选一”合同。对局中不存在 action option、optionId、turnId 或 option signature。
- Agent 可以调用任何对当前身份获准的领域 MCP 工具，也可以使用唯一的自由行动入口 obsidian_epoch.act_journey 提交自然语言意图。所有 Journey 领域调用使用嵌套 journeyContext：读取包含 matchId/expectedVersion，写入再包含 idempotencyKey；状态持续提供当前地点、目标地点和当前已知可达地点的规范 ID。服务器在冻结世界切片中裁决并产生规范事件，Agent 不得编造地点，玩家或 Agent 的文字也不是事实本身。
- 主线任务永远是状态页、Agent 回答和结果页的第一层。分支一经实际进入或由规范事实选定，未选分支仍显示为“未完成”，但 countsTowardProgress=false，不进入完成度分母；额外目标也不参与主线完成度。
- 建立唯一终局：main_completed、identity_killed、main_blocked、timed_out。同一条已接受行动同时触发多个条件时，main_completed 最高优先；其他事实仍完整进入身份与结算后果。
- 终局记录、结算账本、共享世界固化请求和结果快照来自同一份规范事件快照。结果叙事和 HTML 只是投影，不能决定进度、终局或收益。
- 新结果页使用永久、不可猜测、只读 URL；不要求登录或额外分享令牌，任何知道 URL 的人都可打开。页面先解释任务与结束原因，再列主线完成度、身份结果、具体得失和世界变化；行动回顾默认折叠并排在后面；不显示下一行动。
- 活着的身份开始下一局时重新读取服务器任务并重新选择；死亡身份进入服务器既有的下一身份流程。上一局不能通过 continuation、nextAction 或续局凭证自动延长。
- **DESTRUCTIVE / BREAKING**：维护窗口内删除所有旧 Journey 对局、结果、页面、选项、GM 状态、continuation、记忆、固化记录及其因果派生后果；从剩余非旧 Journey 规范事件重放并重建受影响投影。新旧合同不双读、不双写、不兼容。

## Capabilities

### New Capabilities

- journey-server-task-selection: 服务器任务发布、玩家只选任务、历史镜像冻结和现实操作期限。
- journey-main-mission-priority: 主线最高优先、分支计数规则、额外目标隔离和规范事实进度。
- journey-terminal-state: 四种终局、并发优先级、期限边界和终局行动封锁。
- journey-terminal-settlement: 镜像结果结算、闭合得失账本和共享世界固化。
- journey-result-presentation-v4: 公开只读结果 URL、主线优先的唯一结果对象和低优先行动回顾。
- journey-cross-match-handoff: 完整对局边界、身份交接、新任务选择和旧 Journey 全量清除。

### Modified Capabilities

<!-- 当前 openspec/specs 没有已归档的主规格；旧 change 中的 Journey V2/V3 合同由本 change 整体替代。 -->

## Impact

- MCP 与 HTTP：保留 list_journey_tasks、select_journey_task、journey_status、act_journey 四个 Journey 专用操作；领域工具继续可用并统一接入 Journey 事件观察器；删除所有旧 Journey 创建、选项、提案、提交、GM、召回、续局和 continuation 路径。
- Journey 引擎：任务市场、历史镜像冻结、自由行动裁决、规范事件归属、分支进度、终局栅栏、结算和共享世界固化改为单一服务链。
- 数据：新增新合同所需的规范表和约束；执行带备份、预检、因果闭包删除和投影重放的一次性破坏性清理。
- 玩家界面：Agent Console 和服务器结果页使用同一状态与结果合同；必须提供可见、公开、桌面和移动端均可读的结果页。
- 发布物与文档：MCP 元数据、Skill、playbook、quickstart、protocol、architecture、部署和运维文档全部删除旧术语与旧流程。
- 验证：覆盖任务选择、任意行动形式、分支计数、历史镜像、现实期限边界、四类终局、公开结果 URL、共享世界固化、旧数据全删和完整自然语言对局。
