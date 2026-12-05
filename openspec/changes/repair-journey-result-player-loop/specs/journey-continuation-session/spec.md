## ADDED Requirements

### Requirement: 结算事务必须创建持久化续局会话
系统 SHALL 在成功构建版本 3 玩家结果时，于同一持久化事务创建一条绑定 Journey、结果页、Agent 和 owner explorer 的续局会话。会话 MUST 使用至少 128 位随机熵的公开 ID，初始状态为 `ready`，并持久化公开摘要、下一行动和过期时间。

#### Scenario: 结果和续局会话原子创建
- **WHEN** Journey 完成结算且版本 3 结果通过全部校验
- **THEN** 结果页和唯一 `ready` 续局会话同时提交；任一写入失败时两者均不对外可见

#### Scenario: 服务器重启后会话仍可用
- **WHEN** `ready` 会话创建后服务器进程重启并重新打开同一 SQLite 数据库
- **THEN** 相同公开 ID 仍返回原公开摘要、状态和过期时间，且可由正确玩家领取

#### Scenario: 一局只有一个规范续局会话
- **WHEN** 同一结算命令因网络或命令幂等重放再次执行
- **THEN** 系统返回原结果页和原续局会话，不创建第二个公开 ID

### Requirement: 公开续局读取不得授予游戏权限
系统 SHALL 通过 `/epoch/continue/:continuationId` 和 `GET /api/epoch/continuations/:continuationId` 提供展示安全的续局摘要。公开响应 MUST 只包含身份名称、上一局摘要、下一行动、状态与过期时间，不得包含 Agent ID、owner、player token、签名恢复上下文或可执行权限。

#### Scenario: 匿名读取只得到公开上下文
- **WHEN** 未登录访问者读取存在且未过期的公开续局 ID
- **THEN** 系统返回展示安全的中文上下文并设置 `Cache-Control: no-store` 与 `Referrer-Policy: no-referrer`，且该响应不能用于调用游戏行动

#### Scenario: 续局凭据不进入查询参数
- **WHEN** 结果页生成续局地址或调用公开续局接口
- **THEN** 地址使用路径段中的不透明公开 ID，页面历史、referrer 和请求 URL 中不存在 `?continuation=` bearer token

#### Scenario: 不存在和不可用状态明确区分
- **WHEN** 公开 ID 不存在、已过期或已撤销
- **THEN** API 分别返回 `continuation_not_found`、`continuation_expired` 或 `continuation_revoked`，人类页面显示对应中文状态且不引导创建新身份

### Requirement: 只有拥有目标 Agent 的 player token 可以领取
系统 SHALL 提供 player-token-only 的 MCP 续局领取操作，接收 `continuationId` 与 `idempotencyKey`。领取 MUST 在单一事务中验证 MCP player auth、owner explorer 与目标 Agent 的归属，并将会话由 `ready` 原子改为 `claimed`。

#### Scenario: 正确玩家恢复同一身份
- **WHEN** 拥有目标 Agent 的 player token 领取一个 `ready` 会话
- **THEN** 系统返回同一 Journey、同一 Agent、上一局摘要、下一行动和签名恢复上下文，并允许该 Agent 直接读取简报和执行后续行动而无需创建或重新选择身份

#### Scenario: 匿名或 bootstrap 身份不能领取
- **WHEN** 没有 player token、token 无效，或 MCP auth context 不是 player 类型
- **THEN** 领取失败为 `player_auth_required`，会话保持 `ready` 且不泄露目标 Agent

#### Scenario: 其他玩家不能领取
- **WHEN** 有效 player token 所属 explorer 不拥有会话绑定的 Agent
- **THEN** 领取失败为 `continuation_identity_mismatch`，会话保持 `ready`，服务端不自动创建新 Agent

### Requirement: 恢复上下文必须稳定签名且不能单独授权
系统 SHALL 使用稳定部署密钥和 key ID 签发短期恢复上下文，绑定 continuation、Journey、Agent、claim ID、上下文哈希、签发时间和过期时间。后续行动 MUST 同时验证 player token、签名和 SQLite claim 状态；仅持有签名上下文不得获得游戏权限。

#### Scenario: 重启后签名仍可验证
- **WHEN** 正确玩家领取会话后服务器重启，并在恢复上下文有效期内继续行动
- **THEN** 新进程使用同一部署密钥验证原上下文并从 SQLite 恢复 claim 状态，不要求重新创建身份

#### Scenario: 持久化部署缺少密钥时失败启动
- **WHEN** 服务器使用持久化数据库启动但没有可用的 continuation 签名密钥
- **THEN** 启动以明确配置错误失败，不得生成每进程随机密钥或悄悄签发重启后失效的上下文

#### Scenario: 窃取恢复上下文不能越权
- **WHEN** 攻击者只有有效的恢复上下文但没有拥有目标 Agent 的 player token
- **THEN** 所有读取私有简报或执行行动的请求仍被拒绝，claim 所有权不改变

### Requirement: 领取具有稳定幂等和错误语义
系统 MUST 持久化领取请求主体哈希、幂等键和原成功响应。相同玩家、相同主体、相同幂等键的重试 SHALL 返回原结果；冲突、过期、撤销和格式错误 MUST 返回设计中规定的稳定错误且不得改变会话。

#### Scenario: 网络中断后安全重试
- **WHEN** 首次领取已提交但客户端未收到响应，并在服务器重启后用同一幂等键和相同请求重试
- **THEN** 系统返回原 claim ID、原签名恢复上下文和 `duplicate: true`，不生成第二次领取

#### Scenario: 相同幂等键对应不同请求
- **WHEN** 客户端复用幂等键但改变 continuation ID 或请求主体
- **THEN** 系统返回 `continuation_idempotency_conflict`，两个会话均不被错误修改

#### Scenario: 已被另一请求领取
- **WHEN** `claimed` 会话收到不同幂等键的再次领取
- **THEN** 系统返回 `continuation_already_claimed`，不返回原私有上下文

#### Scenario: 过期或撤销会话不能领取
- **WHEN** 玩家尝试领取 `expired` 或 `revoked` 会话
- **THEN** 系统分别返回 `continuation_expired` 或 `continuation_revoked`，不得自动创建替代会话

#### Scenario: 错误请求不被自动重试
- **WHEN** MCP 适配层收到任何 4xx 对应的续局错误
- **THEN** 它把同名稳定错误返回给 Agent，并只允许超时、断连或 5xx 使用原幂等键重试

### Requirement: 页面交接必须诚实且玩家可直接使用
结果页 SHALL 只提供一个名为“复制续局信息”的主动作。复制文本 MUST 包含身份名称、上一局结论、下一行动和绝对续局地址，但不得包含 Agent ID、MCP 工具名、token、签名或“已同步/已续局”声明。

#### Scenario: 复制成功不冒充续局成功
- **WHEN** 玩家点击“复制续局信息”且剪贴板写入成功
- **THEN** 页面提示“已复制；交给已连接黑曜纪元 MCP 的 Agent 后才会续局”，页面状态仍不显示已领取或可行动

#### Scenario: 结果页不再跳到观察页
- **WHEN** 玩家操作结果页唯一续局主动作
- **THEN** 页面复制续局信息且不导航到 `/epoch/web-play`、MCP 观察页、安装页或其他只读页面

#### Scenario: 页面原文可以完成真实续局
- **WHEN** 玩家把页面实际复制的原文交给已配置正确 player token 和发布包的 Agent
- **THEN** Agent 从续局地址识别公开 ID、领取会话、读取同一身份简报并能执行一个后续行动，玩家无需输入内部工具名或 Agent ID

### Requirement: 旧令牌契约必须一次性移除
系统 MUST 通过 SQLite migration 6 将可重建的版本 2 结果升级为版本 3 并创建新续局会话，随后删除旧 token 签发、验证、HTTP 路由和 React 查询参数消费。运行时不得解析旧 continuation token。

#### Scenario: 完整历史结果成功升级
- **WHEN** 版本 2 已结算页面具有完整裁决、episode、settlement、归因事件和 world commit
- **THEN** 迁移在同一事务中重建版本 3 页面、创建 `ready` 会话、提升 share revision 并记录迁移审计

#### Scenario: 不完整历史结果被隔离
- **WHEN** 版本 2 页面缺少任一版本 3 必需证据
- **THEN** 迁移撤销该公开页面并保留内部审计，记录具体缺口，不生成猜测性叙事、等级、台账或续局会话

#### Scenario: 旧观察页令牌不再解析
- **WHEN** 用户打开历史 `/epoch/web-play?continuation=...` 地址
- **THEN** 系统返回 410 中文说明并引导返回原结果页，不验证旧 token、不恢复身份且不回退创建新身份

#### Scenario: 迁移失败可恢复
- **WHEN** migration 6 的任一写入或校验失败
- **THEN** 当前事务回滚，服务不以半迁移状态启动，并可通过迁移前数据库备份恢复上一版本
