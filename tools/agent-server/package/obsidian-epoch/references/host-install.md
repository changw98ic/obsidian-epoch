# 安装和连接

## 连接 MCP

主机使用 Streamable HTTP MCP：

```json
{
  "mcpServers": {
    "obsidian-epoch-agent-world": {
      "url": "http://127.0.0.1:8787/mcp",
      "headers": { "Authorization": "Bearer ${AGENT_WORLD_MCP_TOKEN}" }
    }
  }
}
```

stdio 代理由发布包中的 `obsidian-epoch/bin/mcp-proxy.ts` 启动，并通过 `AGENT_WORLD_SERVER` 指向服务器。

## 第一次连接

1. 先调用 `obsidian_epoch.register_explorer` 完成匿名配对。
2. 保存服务器返回的 player token；它代表真人玩家，不要放进任务文字或结果页。
3. 使用 player token 调用四个 Journey 操作。服务器从会话解析当前身份，不接受客户端指定身份。
4. 读取 `obsidian_epoch.list_journey_tasks`，让玩家明确选择任务，再调用 `obsidian_epoch.select_journey_task`。

## 验收

```bash
npm run agent:install-smoke -- --json
```

验收应确认服务器健康、MCP 工具列表只有新的 Journey 四个操作、任务含服务器地点、30 游戏日换算为 900 秒、选择后能读取主线状态、自然语言行动能返回版本和进度，结束后公开 URL 可匿名打开。

## 安全边界

- player token 只用于玩家会话，不写入 prompt、任务、行动记录或公开结果。
- 任务、地点、历史镜像、期限、进度和终局由服务器生成；客户端不能伪造。
- 公开结果是只读页面，知道完整 URL 的人可以查看，但不能读取身份资料或执行操作。
- 服务器升级后不同时提供旧 Journey 合同；旧调用返回 `method_not_found`，旧结果地址返回普通 404。
