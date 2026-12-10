# Proposal

## Why

192.168.31.2 上的部署从 2026-11-25 14:21 起自动更新全部停止。一次 `/api/cron/update-subscriptions` 请求永远没有返回：订阅源返回 gzip 响应后在中途停住，`pinned-http` 用 `pipe()` 接解压流，请求超时 abort 后解压流收不到结束或错误事件，读取就一直挂着。卡住的请求不断续期 `local-subscription-auto-update` 租约，之后每次触发都返回 `already_running`。cron 容器的 `curl` 没设超时，整个循环也随之停住，而且日志不会报任何错误。

## What Changes

- 解压中的上游响应在超时、中断或截断时，请求以失败结束，不再无限等待。
- cron 调用 `update-rule-index` 和 `update-subscriptions` 时设置 600 秒的单次超时。超时按端点失败处理，触发现有的"延迟 30 秒后退出重启"逻辑。

## Capabilities

### New Capabilities
- `local-subscription-auto-update`：本地版订阅自动更新的调度可靠性，即单个上游源停住不能阻塞后续轮次。

### Modified Capabilities
（无）

## Impact

- `local/src/lib/pinned-http.ts`：改用 `stream.pipeline` 连接响应和解压流。
- `local/src/lib/pinned-http.test.ts`：增加"gzip 响应停住时请求被 abort"的回归测试。
- `local/docker-compose.yml`、`local/docker-compose.image.yml`：cron 的 `curl` 增加 `-m 600`。已部署实例需要同步修改自己的 compose 文件（192.168.31.2 的 `/mnt/mmc1-4/subboost/docker-compose.yml`），并重新构建 app 镜像。
- 上游 `SubBoost/subboost` main（截至 2026-12-06）仍然使用 `pipe()`，问题未修复。
