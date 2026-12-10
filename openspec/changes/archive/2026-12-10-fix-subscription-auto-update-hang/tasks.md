# Tasks

## 1. 紧急恢复

- [x] 1.1 重启 192.168.31.2 上的 `subboost-app-1`，释放卡住的请求和租约；验证 cron 日志重新出现 `POST /api/cron/...` 输出，卡住的 `curl` 进程消失

## 2. 上游 fetch 超时可终止

- [x] 2.1 `local/src/lib/pinned-http.ts` 改用 `stream.pipeline` 连接响应和解压流；验证 `npx vitest run src/lib/pinned-http.test.ts` 通过
- [x] 2.2 在 `local/src/lib/pinned-http.test.ts` 增加"gzip 响应停住时被 abort 能 reject"的回归测试；修复前该测试超时失败，修复后通过

## 3. cron 兜底超时

- [x] 3.1 `local/docker-compose.yml` 与 `local/docker-compose.image.yml` 的 cron `curl` 增加 `-m 600`；验证两个文件中每个 `curl -fsS` 都带 `-m 600`，并通过 `docker compose -f local/docker-compose.yml config` 校验

## 4. 部署

- [x] 4.1 构建包含修复的 app 镜像，并在 192.168.31.2 上更新 `docker-compose.fork.yml` 的镜像 tag；验证 `docker ps` 中 app 使用新 tag
- [x] 4.2 在 192.168.31.2 的 `/mnt/mmc1-4/subboost/docker-compose.yml` 中，给 cron `curl` 加 `-m 600`，然后执行 `docker compose up -d cron`；验证 `docker inspect subboost-cron-1` 的命令包含 `-m 600`
- [ ] 4.3 等待订阅到期（间隔 43200s）后检查 cron 日志出现 `updated` 大于等于 1，DB 中 `lastAttemptedAt` 非空

## Workflow follow-up

- 部署验证完成后归档本变更（`openspec-cn archive fix-subscription-auto-update-hang`）
- 可考虑向上游 SubBoost/subboost 提交同样的修复
