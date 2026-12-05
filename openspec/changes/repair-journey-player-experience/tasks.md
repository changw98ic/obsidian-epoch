## 1. 重做玩家任务与选择（Obsidian-6sq）

- [x] 1.1 在 `journeyGeneratedTaskRules.test.ts` 增加版本 2 任务质量失败用例，覆盖缺少人物、事件、紧迫性、失败代价，标题超过 24 个字符，验收词泄漏和只有措辞差异的选项。
- [x] 1.2 将 `JOURNEY_TASK_PLAN_VERSION` 升级为 2，给任务简报和行动增加独立的玩家字段，并在 `validateJourneyTaskProposal` 中实现标题、具体利害、禁用实现用语和选项实际差异校验。
- [x] 1.3 用地点、NPC 和阵营数据重写 `buildFallbackJourneyTaskPlan` 与地图兜底路线，确保兜底任务也包含具体麻烦、失败代价和至少两个有真实差异的选择；两种构建都失败时返回服务器诊断。
- [x] 1.4 在 `journeySceneContractRules.ts` 中只从已签名 `riskTerms` 生成玩家可见的风险、成本、预期收益和可能损失，并增加公开说明与签名条款逐字段一致的测试。
- [x] 1.5 更新 Journey 场景和任务读取模型，使公开任务不再包含 `completionCriteria` 或 `generatedTaskObjective`，并验证所选路线改变至少一个后续场景且进入最终后果摘要。

## 2. 建立唯一公开结算（Obsidian-bn4）

- [x] 2.1 新建 `playerJourneyView.ts` 及其边界测试，定义版本 2 `PlayerJourneyView` 和唯一的 `buildPlayerJourneyView` 入口，覆盖身份、任务、三至四段摘要、关键选择、结算和下一行动。
- [x] 2.2 在构建器中只从规范 settlement 读取状态、评级、资源和道具，并通过物品目录生成公开名称、稀有度和数量；只从成功的 world commit 读取 NPC、阵营和地区变化。
- [x] 2.3 为玩家视图增加完整性校验和失败测试：重复奖励、同一资源冲突、无法映射的道具、缺失世界提交或互相冲突的评级均不得发布结果页。
- [x] 2.4 将 `resultPagePayloadRules.ts`、公开运行时类型和 MCP 结果摘要一次性切换到 `PlayerJourneyView`，删除 `taskPlan`、`generatedTaskObjective`、`completionCriteria`、原始 episode 奖励和重复结算字段的公开路径。
- [x] 2.5 删除旧公开结果格式、双读和双写代码，并增加契约测试，确认公开 JSON/HTML/MCP 摘要不含 `journey_reward_*` 或已移除的内部字段。

## 3. 迁移 SQLite 持久化结果（Obsidian-bn4）

- [x] 3.1 为版本 2 玩家结果增加事务化 SQLite schema/data migration，并在迁移工具或启动迁移流程中实现迁移前数据库备份和失败回滚测试。
- [x] 3.2 对来源完整的已结算版本 1 Journey 使用 settlement、episode 和 world commit 重建 `PlayerJourneyView`，验证迁移后只读取版本 2 结果。
- [x] 3.3 对来源不完整的旧公开页停止发布并保留内部审计记录；对未结算版本 1 Journey 明确终止并要求创建版本 2 Journey，不保留运行时解释分支。
- [x] 3.4 在数据库副本上执行迁移演练，验证已结算页、世界记忆、库存和关系数据未丢失，并记录恢复备份所需的实际命令。

## 4. 把结果页改为选择与后果摘要（Obsidian-tel）

- [x] 4.1 将 `publicResultViewModel.ts` 收束为 `PlayerJourneyView` 的公开边界，删除故事报告、奖励、评级和世界影响的第二套推导逻辑。
- [x] 4.2 重写 `resultPageHtml.ts` 的 Journey 渲染，只按任务、关键选择、转折与实际后果、规范奖励与世界变化、下一行动的顺序读取玩家视图。
- [x] 4.3 删除 `journeyRewardLabel`、Journey 专用兜底总结和逐场章节转储；限制摘要为三至四项且完整目标只出现一次。
- [x] 4.4 按真实事件类型显示轨迹标题，仅战斗或敌对事件使用“冲突”；NPC、阵营和地区变化按有内容的分组展示，没有内容的分组不占布局。
- [x] 4.5 更新结果页测试，覆盖首屏关键信息、唯一评级和奖励、内部键缺失、目标不复读、非战斗标签和无空白分组，并保存桌面浏览器截图作为验收证据。

## 5. 修复结算后的 MCP 续局（Obsidian-rd3）

- [x] 5.1 在服务端实现绑定 agent、Journey 和结果版本的续局令牌签发与校验，确保令牌只读取公开上下文、不包含 player token 且不能授权 MCP 操作。
- [x] 5.2 让版本 2 结果页继续入口携带续局令牌，并增加有效、篡改和过期令牌的服务端测试；单独的 `agent` 查询参数不得恢复身份。
- [x] 5.3 更新 `WebBridgePlaySurface.tsx`，分别呈现无身份、有效续局和无效链接三种指令；有效续局使用玩家视图中的身份、上一局摘要和下一行动，本地存储不得覆盖服务器上下文。
- [x] 5.4 更新应用入口的观察模式标题，为 Agent 指令文本框增加可访问名称，为服务器状态增加 `aria-live="polite"`，并保持刷新时的键盘焦点。
- [x] 5.5 增加浏览器测试，覆盖直接打开首局入口、从结果页续局、本地身份冲突、无效令牌、页面标题、文本框名称和状态播报。

## 6. 完整验收与清理

- [x] 6.1 使用代码搜索确认旧公开 Journey 字段、奖励拼接函数、版本 1 运行时分支和通用验收句兜底已从生产调用路径删除。
- [x] 6.2 从 `tools/graph-react-app` 运行相关服务器、Journey、结果页和 UI 目标测试，并修复所有与版本 2 行为不一致的旧断言。
- [x] 6.3 运行 `npm run typecheck`、`npm run world-map-data:check`、`npm run agent:world-content:check`、`npm run check:repository-import` 和完整 `npm test`。
- [x] 6.4 启动服务器，使用真实 player token 和发布包 stdio MCP 创建新身份并完成一局，验证结算、公开页面、世界记忆、库存、关系变化和续局均来自同一个版本 2 玩家结果。
- [x] 6.5 用浏览器检查真实结果页和续局页，确认玩家十秒内能回答任务、选择、代价、后果与下一步，且页面不存在内部字段、重复目标、矛盾奖励、错误冲突标签或重新创建身份提示。
- [x] 6.6 将实际测试命令、SQLite 迁移结果、真实 Journey ID、结果页地址和截图记录回对应 Beads 问题，确认四个问题全部满足验收条件后再关闭。
