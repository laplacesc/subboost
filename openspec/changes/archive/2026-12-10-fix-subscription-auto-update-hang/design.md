# Design

## Context

动机参见 proposal.md - Why。现场证据：

- 卡住的 `curl` PID 908 从 11-25 起一直存活。
- `JobLeaseLock` 每分钟续期一次。
- app 容器没有任何对外上游连接。
- 3 个开启自动更新的订阅 `lastAttemptedAt` 都是空的。

本地复现：gzip 响应发到一半停住，abort 后 `for await (decoded)` 过了 3 秒仍未结束。

`fetchTextDirect`（`local/src/lib/source-import.ts`）已经用 `AbortController` 加 `timeoutMs` 控制超时。abort 能销毁 `IncomingMessage`，但 `pipe()` 不会把 `error` 或 `close` 传给下游的 `Gunzip`/`Inflate`/`BrotliDecompress`。

## Goals / Non-Goals

**Goals:**
- abort 或上游断开时，解压流必须以错误结束。
- cron 循环有兜底超时，即使出现未知原因的挂起，也能自愈。

**Non-Goals:**
- 不改动租约（`JobLeaseLock`）语义和心跳逻辑。只要请求能结束，租约会照常释放。
- 不给 cron 路由加整体超时：单个订阅超时由 fetch 层负责。

## Decisions

- **用 `stream.pipeline(response, decoder, cb)` 代替 `response.pipe(decoder)`**：`pipeline` 会把任一环节的错误或提前关闭传到整条链路，并销毁所有流。`for await` 读的是 `pipeline` 返回的最后一个流，能收到错误。
  - 考虑过的方案一：在 abort signal 上手动 `decoder.destroy(err)`。能修好 abort 场景，但覆盖不了上游自行断开（`aborted`/`close`）的情况，还要另写监听代码。
  - 考虑过的方案二：`stream/promises` 的 `pipeline` 接一个收集 chunk 的 Writable。可行，但改动比现在大。
  - 回调写成空函数：错误已经通过 `for await` 抛给调用方，回调只是为了满足 API，避免出现未处理的错误。
- **cron 的 `curl` 加 `-m 600`**：订阅数少，正常一轮只需几十秒；`fetchTextDirect` 单源超时是 15s 级别。600s 足够宽松，不会误杀慢但正常的轮次。超时后 `curl` 返回 28，走现有的 `failed=1` 分支，即 `sleep 30; exit 1`，再由 compose 的 `restart` 策略重启。

## Risks / Trade-offs

- [风险] `curl` 超时退出后，app 内的请求可能仍在跑，租约在它结束前一直被占用，下一轮会返回 `already_running`。→ 根因修复后请求会在超时内结束；即使请求仍挂起，后续轮次只是跳过，不会让 cron 进程本身卡死。
- [风险] 已部署实例的 compose 文件不在本仓库管理之下，需要手动同步。→ 在 tasks 中列出部署步骤。

## Migration Plan

1. 重新构建 app 镜像（`subboost-fork` 的新 tag），更新部署主机的 `docker-compose.fork.yml` 镜像 tag。
2. 在部署主机的 `docker-compose.yml` 中，给 cron 命令加 `-m 600`，然后执行 `docker compose up -d`。
3. 回滚：恢复旧镜像 tag 和 compose 文件。两处改动互不依赖，可以单独回滚。
