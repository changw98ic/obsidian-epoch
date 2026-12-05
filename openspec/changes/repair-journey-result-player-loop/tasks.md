## 1. 建立可失败的验收基线

- [x] 1.1 在 Beads 中为 V3 结果解释、续局会话、SQLite 迁移、页面呈现和真实验收建立有依赖关系的子问题，并把本变更的三份规范链接到对应验收条件。
- [x] 1.2 从 `journey_00000028` 审计事实整理一个去敏的最大内容测试 fixture，固定四个因果节点、八行结算、长中文标题、内部事件枚举和下一行动，不把抓取页面或临时截图写入生产目录。
- [x] 1.3 在 `playerJourneyView.test.ts` 先加入失败测试，覆盖 V3 必需字段、三至四个结构化因果节点、正文复用/片段拒绝、公开词汇缺失和旧 V2 字段拒绝。
- [x] 1.4 为单一等级裁决加入失败测试，覆盖纯低风险最高“优秀”、中高风险“惊世”、重大世界影响例外、缺失证据、失败行动和持久化等级冲突。
- [x] 1.5 为 Journey 归因台账加入失败测试，覆盖资源成本与奖励、道具/成长/世界变化、`before + delta = after`、重复对象、无变化摘要和无关并发事件排除。
- [x] 1.6 在服务端契约测试中加入续局公开读取与领取的完整矩阵：成功、重启、鉴权缺失、身份错配、不存在、过期、撤销、重复领取、幂等冲突、签名篡改和日志脱敏。
- [x] 1.7 在结果页浏览器测试中加入 DOM 与几何断言，覆盖信息顺序、唯一 CTA、桌面标题、390px 三屏内主流程、无横向溢出、标题级别、`nav`、图片 alt、44px 目标和键盘焦点。

## 2. 实现唯一 V3 结果解释

- [x] 2.1 将 `playerJourneyView.ts` 改为只导出版本 3 类型与校验器，加入 `outcome`、`narrativeBeats`、结构化 `grade`、完整 `settlement` 和不含 `agentId`/token 的 continuation 描述。
- [x] 2.2 抽出单一 `deriveJourneyGrade`，让等级、分数、公开标准和证据一次生成，并把“惊世”资格及纯低风险上限落实到 settlement 与 world commit 的唯一调用链。
- [x] 2.3 用已签名选择、episode resolution 和 world commit 构建背景、决定、后果、结论节点，拒绝正文复用、片段句、空泛结果和无证据节点。
- [x] 2.4 基于 Journey 开始投影、结算投影和 `sourceEventIds` 构建资源、道具、成长与世界变化台账，合并同对象净变化并验证算术闭合与事件归因。
- [x] 2.5 收紧 `publicVocabulary.ts` 的公开白名单与诊断，使所有 V3 标签有中文映射，未映射枚举/对象阻止发布而不是原样回退。
- [x] 2.6 将 `resultPagePayloadRules.ts` 的规范结果创建切换到 V3 构建器，并保证结果页创建事务在叙事、评级、台账或 continuation 任一失败时不提交公开页。
- [x] 2.7 将公开结果 JSON、结果页 view model、MCP Journey 状态摘要和所有运行时类型一次性切换到 V3，删除消费者侧的评级、奖励、世界变化和摘要二次推导。
- [x] 2.8 更新边界检查，禁止生产路径重新出现 V2 `recap`、`resolution.grade: string`、`continuationToken`、内部奖励键或默认可见 snake_case 字段。

## 3. 建立持久化续局会话与 API

- [x] 3.1 新建 continuation store 领域接口及内存测试实现，定义 `ready/claimed/expired/revoked` 状态、公开上下文、owner 绑定、claim 结果和状态转换不变量。
- [x] 3.2 在 SQLite schema migration 6 中创建 `journey_continuations`、索引和迁移审计结构，并为创建、读取、原子 claim、撤销、过期和并发竞争编写数据库测试。
- [x] 3.3 实现稳定 continuation signing key provider 和签名恢复上下文；更新 `.env.example` 与启动诊断，使持久化部署缺密钥时失败、测试只能显式注入固定密钥。
- [x] 3.4 实现 continuation 领域服务，在单一事务校验 player auth、explorer/Agent 归属、状态、请求主体哈希和幂等键，并持久化可跨重启重放的原 claim 响应。
- [x] 3.5 新增 `/epoch/continue/:id` 与 `GET /api/epoch/continuations/:id`，只返回展示安全上下文，加入 no-store/no-referrer 头和 not-found/expired/revoked 的稳定响应。
- [x] 3.6 在 MCP 注册表实现 player-token-only 的 `obsidian_epoch.resume_journey`，让 HTTP 与 stdio 发布包共用同一领域服务和稳定错误，不允许 bootstrap、anonymous 或 operator 代领。
- [x] 3.7 让成功 claim 的 Agent 无需创建或重新选择身份即可读取同一身份简报并执行下一行动；后续调用同时验证 player token、签名和 SQLite claim 状态。
- [x] 3.8 更新 MCP/Skill 发布包说明与生成注册表，使 Agent 能从玩家粘贴的 `/epoch/continue/:id` 自动调用续局操作，而玩家文案不出现工具名。
- [x] 3.9 从日志、错误和指标中移除 continuation ID 全值、player token 与签名上下文，仅记录 claim ID 和截断哈希，并为脱敏增加回归测试。

## 4. 一次性迁移并删除旧续局契约

- [x] 4.1 为 migration 6 增加完整 V2 页面、证据不全页面、迁移中断、备份失败和重复启动测试，确认迁移结果可重复且不会留下混合版本。
- [x] 4.2 复用现有迁移前 SQLite 备份流程，在一个 `BEGIN IMMEDIATE` 事务中重建来源完整的 V3 页面、创建唯一 `ready` 会话、提升 share revision 并写入迁移审计。
- [x] 4.3 对无法重建 V3 因果、等级或台账的历史页面执行撤销/隔离，保留内部审计和具体原因，不生成部分页面或续局记录。
- [x] 4.4 为旧 `/epoch/web-play?continuation=...` 返回 410 中文升级说明并指向原结果页；确认该路径不解析 token、不恢复身份且不创建新身份。
- [x] 4.5 删除 `JourneyContinuationTokenService`、随机密钥回退、`GET /api/epoch/continuation?token=...`、V2 token 字段和 React continuation 查询参数状态及其旧 fixture。
- [x] 4.6 在真实数据库副本演练 migration 6，核对迁移页面数、隔离数、等级变化数、续局记录数、结果页可读性以及恢复备份的实际命令，并把摘要写入 Beads。

## 5. 重做结果页玩家主流程

- [x] 5.1 重写 Journey HTML 渲染，只按结果与评级理由、因果节点、完整结算、复制续局、相关链接、验证详情的顺序消费 V3，不再拼装 episode 短句或奖励。
- [x] 5.2 实现唯一“复制续局信息”按钮和剪贴板降级，复制身份名、上一局结论、下一行动与绝对短地址；成功提示明确复制不等于已续局。
- [x] 5.3 删除结果页到 MCP 观察页/安装页的续局导航与重复 CTA；保留观察页时移除 continuation 状态并确保其独立功能标题和文案不冒充游戏行动。
- [x] 5.4 调整桌面布局与标题排版，使 1280/1440px 下 `h1` 顶部不超过 160px、结果与评级理由进入首屏，并用自动几何测试防止单字孤行。
- [x] 5.5 调整 390px 移动端密度，使最大 fixture 无横向溢出、结算在第二屏内开始、主动作在第三屏结束前出现，验证详情保持默认折叠。
- [x] 5.6 修复语义结构：单一 `main`、连续 `h1/h2/h3`、命名 `nav`、原生 `details/summary`、准确 alt、44px 目标、可见焦点、简短 `aria-live` 和 reduced-motion。
- [x] 5.7 将验证区拆为中文可信说明、验证摘要和二级技术记录；映射默认可见事件名称，并把重复“公开记录”改为说明具体目标的链接文字。
- [x] 5.8 更新 `resultPageHtml.test.ts` 与 UI 测试，断言字段只出现一次、内部枚举默认不可见、结算早于链接、复制内容无 ID/工具名/token，且技术证据只在明确折叠区出现。

## 6. 运行自动验证和真实玩家闭环

- [x] 6.1 从 `tools/graph-react-app` 运行 V3 结果、等级、台账、续局、迁移、HTML 和 UI 目标测试，并用 `--test-concurrency=1` 重跑任何顺序敏感用例直到稳定。
- [x] 6.2 运行 `npm run typecheck`、`npm run world-map-data:check`、`npm run agent:world-content:check` 和 `npm run check:repository-import`，修复所有生产边界、生成物和仓库卫生失败。
- [x] 6.3 运行完整 `npm test`，确认没有 V2 兼容断言、旧 token fixture 或依赖随机 continuation 密钥的测试残留。
- [x] 6.4 使用持久化 SQLite、显式稳定签名密钥和真实 player token 启动服务器，检查进程树与日志，确认整个验收不会启动 Ollama、llama-server、embedding 或其他模型服务。
- [x] 6.5 使用发布包 stdio/HTTP MCP 完成一局新 Journey，核对 V3 因果节点、评级依据、完整台账、世界提交和唯一续局动作来自同一规范结果。
- [x] 6.6 在领取前重启服务器，把真实结果页按钮复制出的原文原样交给 Agent，确认同一 player token 领取同一 Agent、读取简报并成功执行至少一个后续行动。
- [x] 6.7 对该真实会话验证同幂等键跨重启重试、不同键重放、过期、撤销、篡改 ID 和另一 player token 身份错配，核对稳定错误与数据库最终状态。
- [x] 6.8 使用 Playwright MCP 在 1440×900、1280×800、390×844 捕获真实结果页和续局公开页，复核首屏、三屏位置、标题断行、横向溢出、语义树、键盘顺序、焦点、44px 目标和折叠内容。
- [x] 6.9 对真实页面执行十秒理解检查，记录任务、选择、后果、评级原因、完整得失和下一行动六个答案；任一答案依赖内部日志时返回对应实现任务继续修复。
- [x] 6.10 将所有命令、Journey ID、可访问结果页地址、截断续局 ID、SQLite 迁移摘要、桌面/移动端截图、真实领取及后续行动证据写入对应 Beads 问题；全部验收通过后再关闭子问题和本变更实施问题。
