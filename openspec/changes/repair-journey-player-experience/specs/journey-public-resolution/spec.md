## ADDED Requirements

### Requirement: 每局只能有一个公开玩家结果对象
系统 SHALL 在 Journey 完成服务器验证、结算和世界提交后构建一个版本为 2 的 `PlayerJourneyView`。所有公开 Journey 结果 JSON、HTML、MCP 摘要和续局入口 MUST 只读取该对象，不得重新推导评级、奖励或世界变化。

#### Scenario: 成功发布已结算 Journey
- **WHEN** Journey 的签名验证、结算和世界提交全部成功
- **THEN** 服务器构建一个包含身份、任务、摘要、关键选择、结算结果和下一行动的 `PlayerJourneyView`
- **THEN** 公开 JSON、HTML 和 MCP 结果摘要中的相同信息逐字段一致

#### Scenario: 玩家结果完整性检查失败
- **WHEN** 评级、奖励、物品展示信息或世界提交记录无法构成完整且一致的玩家结果
- **THEN** 服务器不得发布公开结果页
- **THEN** 服务器保留可定位具体缺失或冲突字段的内部诊断

### Requirement: 公开结果不得包含内部任务或结算表示
版本 2 公开 Journey 结果 MUST 移除旧格式中的内部任务计划、生成目标、完成条件、原始 episode 奖励和重复结算分支。系统 MUST 不支持版本 1 的公开结果读取或双写。

#### Scenario: 读取公开结果 JSON
- **WHEN** 玩家或测试读取版本 2 Journey 结果
- **THEN** 响应不包含 `taskPlan`、`generatedTaskObjective`、`completionCriteria`、重复的 `stateDelta` 奖励或原始 `rewardBundle`
- **THEN** 响应中不存在以 `journey_reward_` 开头的值或其他内部数据库键

#### Scenario: 调用方仍请求版本 1 公开格式
- **WHEN** 调用方请求或断言已移除的版本 1 公开字段
- **THEN** 系统明确拒绝该旧格式
- **THEN** 系统不得通过别名、兼容转换器、双读或隐藏回退继续提供旧格式

### Requirement: 评级和奖励必须使用规范结算值
系统 SHALL 只从已确认的规范结算读取结果状态、等级、资源净变化和道具奖励。公开道具 MUST 通过物品目录显示玩家名称、稀有度和数量，且内部 item ID 不得公开。

#### Scenario: 展示资源和道具奖励
- **WHEN** 已结算 Journey 奖励以太 3、金币 2 和一件稀有道具
- **THEN** 页头、正文、结果 JSON 和 MCP 摘要都显示完全相同的资源数值、道具展示名、稀有度和数量
- **THEN** 每项奖励只出现一次且不显示内部道具键

#### Scenario: 多个内部记录描述同一资源
- **WHEN** episode、状态变化或其他内部记录也包含与规范结算相关的奖励信息
- **THEN** 玩家结果忽略这些非规范奖励副本
- **THEN** 渲染器不得对多个内部来源做并集或累加

### Requirement: 玩家结果必须突出选择与实际后果
系统 MUST 用三至四个摘要条目呈现任务背景、关键选择、转折和结果，并从成功提交的世界变化中单独列出 NPC、阵营和地区影响。完整任务目标在页面中 MUST 只出现一次。

#### Scenario: 渲染成功结果页
- **WHEN** 玩家打开已发布的 Journey 结果页
- **THEN** 首屏说明任务、关键选择、主要后果、规范奖励和下一行动
- **THEN** 完整页面使用不超过四个摘要条目，且不逐场转储内部章节或完成条件

#### Scenario: 展示世界变化
- **WHEN** world commit 包含 NPC 关系、阵营声望或地区影响变化
- **THEN** 页面按 NPC、阵营和地区分别显示可扫描的变化条目
- **THEN** 没有变化的分组折叠且不产生空白栏位

#### Scenario: 标注非战斗事件
- **WHEN** Journey 轨迹是调查、交涉、协助、移动或其他非战斗事件
- **THEN** 页面使用与真实事件类型对应的标题
- **THEN** 只有战斗或敌对事件可以标记为“冲突”

### Requirement: 旧的持久化公开结果必须一次性迁移
系统 MUST 通过事务化 SQLite 迁移替换已持久化的版本 1 公开结果，并在迁移前创建可恢复的数据库备份。运行时代码不得保留版本 1 兼容路径。

#### Scenario: 旧结算记录拥有完整来源
- **WHEN** 一个版本 1 已结算 Journey 保留了结算、episode 和 world commit 等必要来源
- **THEN** 迁移使用这些来源重建版本 2 `PlayerJourneyView`
- **THEN** 迁移完成后公开页面只读取版本 2 结果

#### Scenario: 旧结算记录缺少必要来源
- **WHEN** 一个版本 1 公开结果无法可靠重建等级、奖励或世界变化
- **THEN** 迁移停止发布该旧公开页并保留服务器内部审计记录
- **THEN** 系统不得继续展示旧 HTML 或猜测缺失结果

#### Scenario: 存在未结算的版本 1 Journey
- **WHEN** SQLite 中存在使用版本 1 任务计划且尚未结算的 Journey
- **THEN** 迁移明确终止该 Journey 并要求创建新的版本 2 Journey
- **THEN** 服务器不得在运行时继续解释版本 1 任务计划
