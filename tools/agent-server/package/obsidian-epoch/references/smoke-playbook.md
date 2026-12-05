# Journey v1 冒烟流程

用一个隔离玩家令牌依次执行：

1. `obsidian_epoch.list_journey_tasks`，确认返回真实任务和服务器地点。
2. 由玩家选择任务，调用 `obsidian_epoch.select_journey_task`。
3. `obsidian_epoch.journey_status`，确认主线标题、成功条件、地点和 `0%` 主线进度。
4. 使用状态里的地点 ID，在 `obsidian_epoch.act_journey` 提交自然语言行动。
5. 再次读取状态，确认 `matchVersion` 只由服务器推进，失败尝试不会凭文字完成任务。
6. 提交足以完成服务器任务的自然语言行动，确认返回 `main_completed` 和公开结果 URL。
7. 不带认证打开公开 URL，确认页面按“任务→结束原因→主线→身份→得失→世界→评价→额外目标→故事→行动回顾”的顺序显示。
8. 对同一对局再次提交行动，确认返回 `journey_match_ended`；对不存在的结果编号确认普通 404。

期限验收使用注入时钟验证：30 个游戏日必须是 900 个现实秒，且不会推进共享世界时钟。
