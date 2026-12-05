# Obsidian Epoch v1 对局协议

这份协议描述唯一的 Journey 对局流程。玩家是持有 player token、通过自然语言操控 Agent 的用户；任务正文、身份、地点、历史时间窗、期限、进度和结局都由服务器决定。

## 一局的流程

1. 使用 `obsidian_epoch.list_journey_tasks` 读取服务器当前任务。
2. 玩家选择一个任务；Agent 使用 `obsidian_epoch.select_journey_task` 只提交 `taskOfferId`、`marketSnapshotVersion` 和 `idempotencyKey`。
3. 服务器检查当前 player token 和 current identity，原子领取任务，冻结历史镜像、地点、世界切片和现实期限。
4. Agent 使用 `obsidian_epoch.journey_status` 读取主线优先的状态，也可以使用支持 Journey 上下文的领域工具读取镜像事实或执行写入。
5. 没有更具体的领域工具时，使用 `obsidian_epoch.act_journey` 提交自然语言意图。意图只描述想尝试的行动，不能声称已经成功、伪造地点、奖励、身份或世界事实。
6. 服务器在冻结镜像内裁决，返回具体解释、观察到的后果、规范变化、主线进度前后值和新的 `matchVersion`。
7. 主线全部完成、当前身份被杀、主线被强制阻塞或现实期限到达时，本局立即结束并生成唯一公开结果 URL。

一局结束后不能继续提交操作，也不会自动开始下一局。活着的身份要从任务列表重新选择；死亡身份由独立的身份生命周期服务处理。

## 四个公开 MCP 操作

### `obsidian_epoch.list_journey_tasks`

参数必须是 `{}`。返回一至六个服务器任务。任务包含：

- `taskOfferId`、`title`、`whatToDo`、`successCondition`、`whyItMatters`
- `startLocation`、`objectiveLocations`（服务器提供的 `locationId` 和 `regionId`）
- `historicalSetting`、`difficulty`
- `timeLimitGameDays`、`realTimeLimitSeconds`、`rewardPreview`
- `expiresAt`、`marketSnapshotVersion`

玩家不能填写任务正文、地点、期限、奖励、分支或成功条件。

### `obsidian_epoch.select_journey_task`

```json
{
  "taskOfferId": "服务器返回的任务编号",
  "marketSnapshotVersion": 1,
  "idempotencyKey": "本次选择的重试键"
}
```

选择成功后返回 `in_progress` 状态。服务器会给出 `matchId`、`matchVersion`、当前地点、目标地点、已知可达地点、历史镜像时间窗、`dueAtRealTime` 和主线进度。

### `obsidian_epoch.journey_status`

参数必须是 `{}`。服务器从认证会话读取当前身份和唯一进行中的对局，不接受 `identityId`、`playerId` 或客户端指定的 `matchId`。状态首先显示主线标题、成功条件、重要性、完成数/总数/百分比、当前要求和缺少的证据，然后显示地点和现实剩余时间；额外目标与最近后果排在后面。

### `obsidian_epoch.act_journey`

```json
{
  "intentText": "用自然语言说明想尝试的行动",
  "journeyContext": {
    "matchId": "服务器返回的当前对局编号",
    "expectedVersion": 0,
    "idempotencyKey": "本次行动的重试键"
  }
}
```

服务器会校验地点、资源、规则、版本和期限。不得在文本或 JSON 中传入菜单编号、客户端结果、身份覆盖、奖励、地点新建、历史时间窗或规范变化。相同输入重试返回原响应；相同 key 搭配不同输入返回 `journey_idempotency_conflict`。

## 领域工具和地点

移动、调查、库存、交易、社交和战斗等已获准领域工具仍然可用，但它们不是服务器行动选项。进行中的对局读取必须携带：

```json
{ "journeyContext": { "matchId": "...", "expectedVersion": 3 } }
```

写入工具还必须携带 `idempotencyKey`。服务器只读取和修改冻结的历史镜像；没有镜像支持的工具返回 `journey_action_not_supported`，不会混写实时共享世界。

任务和状态返回的 `locationId`、`regionId` 是可直接用于工具的服务器地点引用。使用不在当前镜像或发现权限内的地点会得到 `journey_location_unknown`，不会改变对局。

## 时间、分支和结束

一个游戏日默认对应 30 个现实秒；30 个游戏日就是 900 秒（15 分钟）。这个换算只用于本局期限，不读取或推进共享世界时钟。选择时记录 `acceptedAtRealTime`，并计算不可修改的 `dueAtRealTime`。

主线要求按固定顺序计算。每个线性要求和每个分支组各计一个进度单位。分支开始时所有子任务为 `pending`、未完成且不计入进度；服务器根据规范事实选择一条路线，兄弟路线永久标为 `unselected`，仍显示未完成但 `countsTowardProgress=false`。额外目标永远不直接改变主线分子、分母或结束原因。

结束原因只有：

- `main_completed`：所有主线要求组完成。
- `identity_killed`：当前身份收到服务器确认的致死事实。
- `main_blocked`：第一项未完成主线要求的所有合法路线永久关闭。
- `timed_out`：服务器期限到达且没有更高优先级的已接受事实。

同一批事实的优先级为 `main_completed` > `identity_killed` > `main_blocked` > `timed_out`。终局记录后，对局不可再行动。

## 公开结果

结束时生成一个至少 192 位随机性的 `publicResultId`，URL 为 `/epoch/journey/result/{publicResultId}`。知道完整 URL 的任何人都可以匿名读取；URL 不提供身份信息、任务市场或行动权限。浏览器打开 URL 显示只读 HTML，API 请求可发送 `Accept: application/json` 读取同一份结构化结果。

页面顺序固定为：任务与地点 → 结束原因 → 主线完成度和分支 → 身份结果 → 收益/损失 → 共享世界变化（没有变化也明确说明）→ 评价 → 额外目标 → 故事 → 默认折叠的行动回顾。结果不包含推荐下一步、续局凭证、选项、prompt、token、私密身份字段或隐藏推理。

## 错误和重试

错误响应同时提供机器码和普通语言说明。`journey_version_conflict` 应先重新读取状态；`journey_task_snapshot_stale` 应重新读取任务；`journey_idempotency_conflict` 不能换输入复用旧 key；`journey_match_ended` 只允许读取已生成结果；`public_result_not_found` 对外统一为不可区分的 404。

旧版创建、菜单、提案、提交、GM、恢复和旧结果调用不属于 v1，会返回 `method_not_found` 或普通 404，不提供兼容层。
