# 望野 · 服务端接口草案

[第五轮地图服务、交通方式与数据边界](transport.md)

注册、资料、社区、近况、组队、行程、提醒和手帐的实际路径及请求格式以 [已实现的接口](backend.md) 为准。下文保留原始设计，供后续拆分查询、分页及细粒度写入时参考。业务表与状态类型见 `frontend/src/model.ts`。接口前缀拟为 `/api/v1`。登录后由 Spring Security 从令牌解析当前用户，拒绝客户端指定其他人的身份。资源 ID 使用不透明字符串。时间戳由 UTC 毫秒表示，出发和抵达分别附 IANA 时区，纯日期使用当地 YYYY-MM-DD。金额为最小货币单位整数，币种独立存储，不混算汇率。

列表接受 `cursor` 与 `limit`，默认 20，最大 50。返回 `{"items":[],"nextCursor":null,"serverNow":1797126000000}`。游标编码排序键和 ID，同一次翻页固定上界。单对象返回 `{"data":{},"requestId":"…"}`。写入使用 Idempotency-Key 并返回新版本号。

| 方法与路径 | 主要输入 | 成功响应与约束 |
| --- | --- | --- |
| GET /places/{id}/observations | hours 取 1、3、6 或 24，spotId 可选，cursor，limit | items 含点位、游客、来源、observedAt、createdAt、fields、text、images。按观察时间、发布时间、ID 降序。summary 返回整个时间窗按点位和维度去重的游客数、分歧和原文 ID |
| POST /places/{id}/observations | spotId、observedAt、fields、text、imageIds | 201 返回新 Observation。服务端验证点位归属、过去 24 小时闭区间、最多三图、160 字、字段或说明至少一项。游客来源由服务端固定 |
| DELETE /observations/{id} | If-Match | 204 作者撤回，保留审核痕迹 |
| PUT /observations/{id}/feedback | kind、active | 返回计数，唯一键为观察、用户和动作。举报仅本人可见 |
| POST /recruitments/{id}/applications | 可选的申请说明 | 201 返回待审核 Application。创建时检查本人、时间、名额、重复申请 |
| PATCH /applications/{id} | action 取 withdraw、approve、reject，version | 返回 state、groupId、memberCount。仅本人撤回，发起人审核。事务加锁后复核截止时间和容量，写入成员与消息 |
| GET /groups/{id} | 仅组员 | 返回成员、投票结果、可见行程摘要。聊天记录独立分页 |
| PUT /groups/{id}/vote | placeId | 以组和用户为唯一键更新一票，返回最新计数 |
| PATCH /trips/{id} | If-Match 为当前版本，operations 含日期和事项 ID | 返回新 Trip 与 version。校验编辑成员、时间排序、冲突和锁定项。跨晚住宿只有一个费用记录 |
| PUT /trips/{id}/reservations/{itemId} | kind、start、end、zone、toZone、price、currency、status、shareTime、sharePlace 及类型字段 | 返回 Reservation、冲突和受影响的提醒。取消、改签撤销旧版本的任务 |
| PUT /trips/{id}/items/{itemId}/my-reminders | rules 含 event、minutes、custom、road、buffer、manual、again | 返回个人规则与计划触发时间。服务端按用户、事件、规则、触发时刻、有效版本建唯一索引。重算时跳过已过期的新规则 |
| GET /notifications | unreadOnly、cursor、limit | 返回本人消息、跳转目标、已读状态及未读总数 |
| PATCH /notifications/{id} | read | 更新本人消息状态，跳转时再次校验权限 |
| POST /plans/preview | prompt、sourceId、tripId、day、version，可选偏好 | 返回 PlanDraft、diff、费用差、冲突、版本和过期时间。只预览，不写行程 |
| POST /plans/{id}/confirm | If-Match | 检查版本、授权、地点和时区，事务只修改目标日已确认的可编辑项 |

例如容量已满返回 HTTP 409 和 `{"code":"GROUP_FULL","message":"名额已满","requestId":"r17"}`。旧行程版本返回 409 VERSION_CONFLICT，提示刷新重做预览。无权访问返回 403 FORBIDDEN，字段无效返回 422 及 `{"code":"INVALID_RANGE","fields":{"end":"退房必须晚于入住"}}`。列表无数据正常返回空数组。

公开副本及小组的事件明细仅按授权包含时间或地点，隐藏座位、凭证、精确住址、备注和提醒。模型上下文独立构造，仅允许计划调整所需的事件标识、日期、类型、时间区间、锁定状态和已授权的地点 ID。模型输出先校验 schema，流式文本不能作为持久化对象。密钥只放服务端。首期通知服务拟由 Spring Boot 按 MySQL 任务状态生成幂等站内信，WebSocket 用于在线事件。离线推送另行授权。

## 私人手帐（后续 Spring Boot 接口草案）

登录模式现使用带版本的私人文档和受保护的图片接口，本机演示独立保留。后续拆分手帐服务时仍需从会话确定 ownerId，逐条检查手帐、记录、草稿、相片和封面的所有权。写入旅程关联时另查可访问的 tripId 和 tripItemId。同行权限不能代替记录作者权限。图库禁用公共枚举，使用短期授权 URL。其他账号查询指定 ID 返回无结果。不得把正文、照片、地点快照、编辑草稿传给组员、助手、社区或公开副本。

| 接口 | 数据与约束 |
|---|---|
| GET /me/journals | 本人的封面和最近记录。tripId 为空代表零散随记 |
| PATCH /me/journals/{bookId} | 独立标题与封面照片 ID，不写入行程名 |
| GET /me/journal-entries | 可按旅程、日期、地点或节点限制范围 |
| POST /me/journal-entries 和 PATCH /me/journal-entries/{id} | 当地日期、时间、IANA 时区、地点快照、可空关联、稳定有序内容块、日期章开关。服务端校验至少一项内容和九张上限，保存创建时间和更新时间，更新时检查版本 |
| PUT /me/journal-drafts/{key} | 新建或指定记录的私有草稿。提交记录时事务清理相应草稿 |
| POST /me/journal-images | 二进制照片。校验图片格式和尺寸，返回私有对象 ID |
| DELETE /me/journal-entries/{id} 和 POST /me/journal-entries/{id}/restore | 限时撤销。引用清空且超过恢复窗口后才能物理清理媒体 |

行程删除或成员退出时保留作者记录和地点快照，失去关联的记录回到零散随记。公开转写需另做内容选择、预览、照片元数据清除与显式发布，目前由分享面板生成独立副本，使用社区作品接口。