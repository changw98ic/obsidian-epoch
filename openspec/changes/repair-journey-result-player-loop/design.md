## Context

真实 MCP 对局 `journey_00000028` 已完成结算并固化世界提交，但公开结果仍暴露了四类结构性问题：

- `PlayerJourneyView` V2 的四段 `recap` 直接复用任务和 episode 短句，没有“玩家做了什么 → 发生了什么 → 为什么重要”的固定结构；真实页面中的四段正文只有 64、49、34、17 个字符。
- 公开等级只有 `grade: string`。虽然内部裁决已有 `scoreBps`、风险完成数、失败数和证据完整度，结果页没有解释这些依据，因而低风险路线也能无说明地显示“惊世”。
- 奖励只有正向资源和道具，世界变化只有名称与 `delta`；玩家看不到本局成本、前值、后值、变化原因和证据。
- 续局令牌通过 `?continuation=` 暴露在 URL 中，未配置密钥时每次进程启动都会生成随机密钥；“继续当前身份”实际进入只读的“MCP 行动观察”页，要求玩家复制 Agent ID 和内部工具名，且页面可能同时显示“身份已同步”和“行动权限受限”。

桌面与 390px 移动端审计还确认：页面上方空白过大、标题出现单字孤行、结算晚于相关链接、主动作重复、默认折叠状态仍出现内部英文事件；移动端虽无横向溢出且键盘焦点可见，但核心流程约 3230px 长。语义结构存在标题级别跳跃、缺少 `nav` 地标和图片替代文本过于笼统的问题。

当前结果页、MCP、SQLite、React Agent Console 和发布包共享这条数据链。本设计遵守以下约束：

- 服务器裁决、规范事件和成功提交的世界变化仍是唯一事实来源。
- 浏览器公开标识只允许读取公开摘要，不能成为游戏权限。
- 所有消费者一次性迁移到新契约；不保留 V2 结果、旧 continuation token、双读或双写。
- 结果解释由已有结构化事实确定性生成，不引入 embedding、向量库、Ollama 或其他本地模型。

## Goals / Non-Goals

**Goals:**

- 让玩家在十秒内回答：任务是什么、我选了什么、为什么产生这个结果、完整得失是什么、下一步怎么继续。
- 让每段叙事、每项评级依据、每项结算变化都能追溯到本局规范证据。
- 让“续局”由同一玩家的已鉴权 MCP 领取，并在服务器重启后仍可恢复同一 Agent 和下一行动。
- 让结果页只提供一个诚实主动作，并在桌面、移动端和键盘操作下满足可复现的布局与语义门槛。
- 用一次性 SQLite 迁移替换现有公开结果和续局方式，缺少证据时停止发布而不是补写内容。

**Non-Goals:**

- 不重做 Journey 的战斗、经济、NPC 关系或世界提交系统；只补齐公开解释并收紧最高评级资格。
- 不让网页持有 player token、代替 Agent 调用 MCP，或把“复制成功”当成“续局成功”。
- 不重做整个 Agent Console 或 3D 地图视觉系统；只删除结果页导向观察页的错误续局路径。
- 不用语言模型润色结算，也不为内容质量启动任何模型服务。
- 不兼容旧结果对象、旧查询参数令牌或旧观察页续局状态。

## Decisions

### 1. 用 V3 玩家结果对象表达因果、结算和续局入口

`PlayerJourneyView` V3 是所有公开 Journey 结果的唯一输入。它不再公开 `agentId`、内部奖励键或 bearer token，核心结构如下：

```ts
interface PlayerJourneyView {
  version: 3;
  journeyId: string;
  identity: { displayName: string };
  mission: {
    title: string;
    hook: string;
    objective: string;
    stakes: string;
    urgency: string;
  };
  outcome: { status: "completed" | "failed"; summary: string };
  narrativeBeats: Array<{
    kind: "setup" | "decision" | "consequence" | "resolution";
    title: string;
    playerAction?: string;
    observedConsequence: string;
    whyItMatters: string;
    evidenceRefs: string[];
  }>;
  grade: {
    tier: "未及格" | "及格" | "良好" | "优秀" | "惊世";
    scoreBps: number;
    summary: string;
    criteria: Array<{
      key: string;
      label: string;
      achieved: string;
      requirement: string;
      evidenceRefs: string[];
    }>;
  };
  settlement: {
    resourceChanges: PublicLedgerLine[];
    itemChanges: PublicLedgerLine[];
    progressionChanges: PublicLedgerLine[];
    worldChanges: PublicWorldLedgerLine[];
    noChangeSummary?: string;
  };
  nextAction: { label: string; instruction: string };
  continuation: {
    publicId: string;
    resumePath: string;
    expiresAt: string;
    actionLabel: "复制续局信息";
  };
}

interface PublicLedgerLine {
  label: string;
  before: number;
  delta: number;
  after: number;
  reason: string;
  evidenceRefs: string[];
}
```

V3 构建器只接收规范 settlement decision、任务裁决、已签名 episode resolution、Journey 归因事件、世界提交和公开目录。`evidenceRefs` 是公开审计引用；页面主流程只显示其对应中文解释，原始 ID 仅在“技术记录”折叠区展示。

结果创建事务先构建并校验 V3，再创建续局记录和结果页。任一叙事节点无证据、等级与裁决冲突、台账无法闭合、公开词汇缺失或续局记录创建失败时，整个公开结果创建失败；内部结算仍保留供诊断。

选择 V3 而不是继续给 V2 增加可选字段，是因为可选字段会允许现有短摘要和不完整结算继续通过。运行时代码只接受 V3。

### 2. 用结构化因果节点代替短句拼接

每局生成三至四个节点：背景、关键决定、实际后果、最终结论。背景节点必须包含相关人物或明确身份、具体事件和利害；决定及其后的节点必须分别填写玩家行动、已发生后果、该后果对任务或世界的意义，并绑定至少一条规范证据。

构建器从 episode 的已签名选择和 resolution 中选择关键节点，不得把同一 `outcomeSummary` 同时复用为选择、转折和结局。字段必须是完整中文句子；只有标题或名词片段、重复正文、空泛的“任务已完成”以及无法说明因果的节点均使公开构建失败。

`publicVocabulary` 成为公开文本白名单边界。内部枚举如 `information_acquisition`、camelCase/snake_case 字段名、工具名和服务端验收词不得出现在默认可见 HTML、复制内容或公开摘要。未映射词汇必须阻止发布并记录诊断，不能原样回退。

备选方案是继续保留四个 `{title, body}` 并增加最小字符数。长度不能保证因果完整，也会鼓励填充废话，因此拒绝。

### 3. 评级由同一个裁决函数同时产出等级和解释

新增单一 `deriveJourneyGrade` 结果，settlement、world commit 和 V3 只消费它；不再从多个已有字符串交叉推断。输出包含等级、分数、公开标准和证据。

现有完成度与执行质量分数继续使用，但“惊世”增加资格门槛：主线、解锁主线和适用支线全部完成，无失败行动、无缺失 resolution 证据，至少一次卓越成功，`scoreBps >= 9400`，并且至少满足下列一项：

- 完成过至少一个中风险或高风险行动；
- 产生一项由规范世界提交证明、达到等级策略中“重大影响”门槛的结果。

只完成低风险路线且没有重大世界影响时，最高为“优秀”。页面必须展示最终百分比分数、每项资格是否达成，以及引用的行动或世界变化；不能只显示等级名称。任何持久化等级与 `deriveJourneyGrade` 不一致时不发布结果页。

该门槛不鼓励玩家盲目冒险：真正产生重大世界影响的低风险高质量方案仍可获得“惊世”，但必须有可见证据。

### 4. 用 Journey 归因台账展示完整得失

结算不再只展示奖励。服务端从 Journey 开始快照、结算后的规范投影和本局 `sourceEventIds` 构建归因台账，覆盖：

- 资源成本与获得；
- 道具数量变化；
- 可公开的成长、状态或属性变化；
- NPC 关系、阵营声望和地区影响。

每一行必须满足 `before + delta = after`，具有中文名称、原因和证据引用。同一对象在同一分类中只出现一行净变化；无关并发事件不得被计入。本局确实没有某类变化时不伪造零值行，而是在结算摘要中明确说明“本局没有额外资源/道具/世界变化”。

公开目录无法映射的资源、道具、NPC、阵营或地区会使结果发布失败。技术折叠区可展示证据 ID，但默认玩家流程不展示内部键。

备选方案是将现有 settlement reward 与 episode `stateDelta` 做并集。该方式无法证明归因且会再次产生重复奖励，因此拒绝。

### 5. 续局改为 SQLite 会话和已鉴权 MCP 原子领取

结算事务创建一条高熵、不可预测的续局记录。建议 schema migration 6 新增：

```sql
CREATE TABLE journey_continuations (
  continuation_id TEXT PRIMARY KEY,
  journey_id TEXT NOT NULL UNIQUE,
  result_page_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  owner_explorer_id TEXT NOT NULL,
  public_context_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('ready', 'claimed', 'expired', 'revoked')),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  claimed_at TEXT,
  claim_id TEXT,
  claim_idempotency_key TEXT,
  claim_subject_hash TEXT,
  signed_resume_context TEXT,
  revoked_at TEXT,
  revoke_reason TEXT
);
```

`continuation_id` 至少包含 128 位随机熵。公开路径为 `/epoch/continue/:continuationId`，不再把 token 放入查询参数。公开路径和 `GET /api/epoch/continuations/:continuationId` 只返回展示安全的身份名称、上一局摘要、下一行动、过期时间和状态，不返回 `agentId`、owner、签名恢复上下文或权限凭据，并设置 `Cache-Control: no-store` 与 `Referrer-Policy: no-referrer`。

发布包新增 player-token-only 的 MCP 操作 `obsidian_epoch.resume_journey`：

```ts
// request
{ continuationId: string; idempotencyKey: string }

// success
{
  ok: true;
  duplicate: boolean;
  continuation: {
    status: "claimed";
    continuationId: string;
    journeyId: string;
    identity: { agentId: string; displayName: string };
    previousSummary: string;
    nextAction: { label: string; instruction: string };
    resumeContext: string;
    expiresAt: string;
  };
}
```

同一个领域服务也供未来受信 Agent host 调用，但浏览器不能直接 claim。领取事务必须确认 MCP auth context 是 player token、token 所属 explorer 拥有记录中的 Agent，并将 `ready -> claimed` 与 claim 结果一次写入。相同玩家、相同请求内容和相同 `idempotencyKey` 的网络重试返回原结果；不同 key、不同请求或不同玩家不能重放领取。

`resumeContext` 是短期、服务器签名的恢复上下文，至少绑定 continuation、Journey、Agent、claim ID、上下文哈希、签发时间和过期时间。后续 MCP 行动同时验证 player token、签名和 SQLite claim 状态；签名本身不授予权限。签名服务必须使用稳定部署密钥和 key ID；持久化部署未配置密钥时启动失败，测试可注入固定密钥，不允许回退为每进程随机密钥。

稳定错误契约如下；MCP 响应保留同名 `error`，HTTP 适配层使用对应状态：

| 状态 | error | 含义 |
| --- | --- | --- |
| 400 | `continuation_request_invalid` | ID、请求体或幂等键格式错误 |
| 401 | `player_auth_required` | 缺少或无效的 player token |
| 403 | `continuation_identity_mismatch` | 当前玩家不拥有目标 Agent |
| 404 | `continuation_not_found` | 公开 ID 不存在 |
| 409 | `continuation_already_claimed` | 已被另一领取请求使用 |
| 409 | `continuation_idempotency_conflict` | 相同幂等键对应不同请求 |
| 410 | `continuation_expired` | 会话已过期 |
| 410 | `continuation_revoked` | 会话已撤销 |

客户端只可在超时、断连或 5xx 后用同一幂等键重试；4xx 不自动重试。服务日志只能记录 claim ID 和截断哈希，不记录公开 ID 全值、player token 或签名上下文。

### 6. 结果页只提供一个诚实的复制续局动作

结果页唯一主按钮固定为“复制续局信息”，复制内容采用玩家语言：身份名称、上一局结论、下一行动和绝对续局地址。内容不得包含 `agentId`、MCP 工具名、player token、签名或“身份已同步”等状态声明。

复制成功提示必须写明“已复制；交给已连接黑曜纪元 MCP 的 Agent 后才会续局”。Agent 发布包说明负责识别 `/epoch/continue/:id`，调用领取操作并继续同一身份；玩家无需知道工具名。真实验收以“复制页面产生的原文 → 交给配置好 player token 的 Agent → 领取 → 读取同一身份简报 → 执行一个后续行动”为成功标准。

旧 `/epoch/web-play?continuation=...`、`GET /api/epoch/continuation?token=...`、`JourneyContinuationTokenService` 和 React continuation 查询参数状态全部删除。MCP 观察页若继续作为独立状态查看功能存在，结果页不再链接它，也不得把观察状态表述成续局成功。

选择复制交接而不是伪造一键直连，是因为普通浏览器没有受信 Agent 通道。未来如增加受信 host，需要另立能力规范；本次先让动作名和实际能力完全一致。

### 7. 结果页采用固定信息顺序和可测布局

Journey 结果页默认顺序固定为：

1. 结果摘要、任务目标和带理由的评级；
2. 三至四个选择与因果节点；
3. 完整结算台账；
4. 唯一“复制续局信息”主动作；
5. 相关链接 `nav`；
6. 默认折叠的验证详情和技术记录。

页面不再在主流程前放大面积装饰 hero。代表性最大内容 fixture（四个节点、八行台账）必须满足：

- 在 1440×900 和 390×844 视口中，`h1` 顶部距视口顶部不超过 160px；
- 1280px 与 1440px 桌面宽度下，主标题不得出现只有一个汉字的孤立行；
- 390px 宽度无横向滚动，结果摘要和评级理由位于首屏，完整结算在第二屏内开始，主动作在第三屏结束前出现；
- 结算始终早于相关链接，页面只有一个主样式续局动作，验证详情默认折叠；
- 所有交互目标至少 44×44 CSS px，键盘焦点清晰可见，并遵守 `prefers-reduced-motion`。

语义结构使用一个 `main`、顺序不跳级的 `h1/h2/h3`、带可访问名称的 `nav` 和原生 `details/summary`。装饰图片使用空 `alt`，有信息含义的图片使用具体替代文本。状态提示使用适当的 `aria-live`，但不得在页面加载时重复朗读整页。

验证区先显示中文的人类可读说明；内部事件类型和 ID 只允许出现在明确标为“技术记录”的二级折叠区。链接文字必须说明目标，不重复使用含义不明的“公开记录”。

### 8. 验收以真实闭环而不是字段存在为准

测试分四层：

- 纯函数测试：V3 因果节点、等级资格、台账闭合、公开词汇和失败关闭。
- 契约测试：公开 JSON/HTML、续局公开读取、MCP 领取、错误码、鉴权、幂等、签名和日志脱敏。
- SQLite/浏览器测试：migration 6 的备份、成功重建、隔离、回滚；桌面与 390px 截图、DOM 顺序、标题层级、焦点、目标尺寸和横向溢出。
- 真实验收：用发布包和真实 player token 完成一局，结算后重启服务器，再使用页面实际复制内容恢复同一 Agent 并执行后续行动；同时验证过期、篡改、重放和错身份。

真实验收记录必须保存命令、Journey ID、结果页地址、续局 ID 的截断值、迁移摘要、桌面/移动端截图和每项断言结果。仅断言“页面 200”“recap 数量大于等于 3”或“存在 continuation token”不再构成通过。

## Risks / Trade-offs

- [V3 严格证据要求会让部分历史页面无法重建] → 迁移前备份；只重建来源完整的页面，其余撤销公开访问并保留迁移审计，绝不补写证据。
- [“惊世”门槛收紧会改变现有等级分布] → 在迁移摘要中统计降级数量，并用固定 fixture 验证每个等级边界；不保留旧等级兼容。
- [一次性 claim 可能受网络中断影响] → 在同一事务持久化 claim 结果，并允许同一幂等键跨重启返回原响应。
- [公开 continuation ID 被转发] → ID 只读取公开摘要；真正领取仍需拥有目标 Agent 的 player token，且可过期、撤销、单次领取。
- [结果页压缩会隐藏审计细节] → 玩家主流程保持简洁，完整技术证据留在默认折叠的技术记录中。
- [稳定签名密钥增加部署要求] → 更新 `.env.example` 和启动诊断，持久化环境缺失密钥时明确失败，不再产生重启后静默失效的链接。

## Migration Plan

1. 先实现并测试 V3 构建器、等级策略、归因台账、续局 store 和 migration 6；生产读取路径仍不接受半成品对象。
2. 停止服务并使用现有 SQLite 备份流程生成带时间戳的数据库副本；备份失败则不迁移。
3. 在一个 `BEGIN IMMEDIATE` 事务中创建 `journey_continuations` 和迁移审计结构，扫描所有 V2 Journey 结果：来源完整时重建 V3、创建一条 `ready` 会话并提升结果页 share revision；来源不完整时撤销页面并记录具体原因。
4. 删除 V2 payload 中的 `continuationToken`。旧结果页 URL继续指向同一个 page ID，但渲染新 revision；旧 `/epoch/web-play?continuation=...` 只返回 410 中文说明并引导回原结果页，不解析旧 token。
5. 同一次发布切换结果 JSON、HTML、MCP 摘要、React 入口和发布包说明，随后删除 V2 类型、旧令牌服务、旧 GET 路由、查询参数消费和相关测试 fixture。
6. 在数据库副本执行迁移演练和重启领取测试，再运行目标测试、类型检查、完整测试、仓库检查与真实对局验收。

回滚必须停止服务、恢复迁移前数据库备份并部署上一版本；新代码不含 V2 运行时回退或功能开关。迁移成功后若仅某个新页面构建失败，应修复其规范来源并重新结算，不得恢复旧格式。

## Open Questions

无。公开结果字段、最高等级资格、续局权限边界、错误语义、迁移策略和首版复制交接方式均已确定。
