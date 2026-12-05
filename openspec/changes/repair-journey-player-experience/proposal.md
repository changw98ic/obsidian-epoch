## Why

真实 player-token MCP 首局虽然能够完成结算并写入世界状态，但玩家面对的是验收句式任务、缺少代价的选择、互相矛盾的奖励与评级，以及无法承接当前身份的续局入口。底层流程可运行不等于游戏可玩；现在需要把服务器内部验证数据与玩家实际看到、选择和继续的内容彻底分开。

## What Changes

- 为 Journey 任务建立玩家可读的简报和选择规则：任务必须包含具体人物、事件、紧迫性与失败代价，关键选择必须公开可理解的成本、风险、收益或关系后果。
- 复用服务器已签名的风险与奖励条款生成选择预告，确保玩家执行前看到的取舍与服务器最终结算一致。
- 建立唯一的 `PlayerJourneyView` 公开结果对象，统一任务摘要、关键选择、结果等级、奖励、世界变化和下一行动。
- **BREAKING**：从公开 Journey 结果载荷中移除 `taskPlan`、`generatedTaskObjective`、`completionCriteria`、内部奖励键和重复结算分支；不保留旧公开格式或双读路径。
- 将结果页改为选择与后果摘要，只呈现任务、关键选择、实际后果、规范奖励、世界变化和下一步，不再转储逐场验收记录。
- 由服务器签发续局上下文，使结果页进入 MCP 观察页后能够承接当前身份和下一行动；只有没有身份时才引导创建首个身份。
- 增加真实 MCP 首局、公开载荷、结果页和两种续局状态的自动验收，防止内部字段泄漏、奖励分叉和上下文丢失再次出现。

## Capabilities

### New Capabilities

- `journey-mission-playability`: 规定玩家任务简报、关键选择的可见取舍、路线差异和任务文本质量门槛。
- `journey-public-resolution`: 规定唯一公开 Journey 结果对象、规范奖励与评级、选择后果摘要、世界变化和结果页展示。
- `journey-continuation`: 规定结算后身份承接、下一行动提示、续局上下文安全和观察页基础可访问性。

### Modified Capabilities

无。当前 `openspec/specs/` 中没有已有能力规范，本次将建立新的规范基线。

## Impact

- 服务端 Journey 任务生成、场景行动说明、任务读取模型、结算载荷、公开结果视图和结果页 HTML 将改为一条公开数据链。
- React Agent 观察页和应用入口将读取服务器验证过的续局上下文，并更新页面标题与辅助技术提示。
- MCP 的 Journey 状态与结果页面链接保持现有传输边界，但链接指向的公开内容和相关 JSON 将采用新格式。
- 现有依赖旧公开 Journey 字段的测试与调用点必须迁移到 `PlayerJourneyView`，旧字段直接删除。
- 对应 Beads 问题：`Obsidian-6sq`、`Obsidian-bn4`、`Obsidian-tel`、`Obsidian-rd3`。
