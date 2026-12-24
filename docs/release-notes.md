# SubBoost v1.0.0

## 中文

- 首个 fork 稳定版本，基于上游 SubBoost v2.12.0 合并并集成全部自定义能力：
  - 多账户体系与 GitHub OAuth 登录、L1–L4 账户等级配额与管理员账户管理。
  - 修复订阅自动更新在压缩上游响应下卡死的问题，并为定时更新调用增加有界超时控制。
  - 切换容器镜像仓库与自部署更新源至 `ghcr.io/laplacesc/subboost` 与 `laplacesc/subboost`。

升级说明：建议先备份现有实例，再通过 `subboost update` 更新。

## English

- First stable fork release based on upstream SubBoost v2.12.0 with custom additions:
  - Multi-account system with GitHub OAuth login, L1–L4 account quota levels, and admin account management.
  - Fixed stalled subscription auto-updates on compressed upstream responses and bounded cron update calls.
  - Switched container image registry and self-hosted release feeds to `ghcr.io/laplacesc/subboost` and `laplacesc/subboost`.

Upgrade: Back up the existing instance, then update with `subboost update`.
