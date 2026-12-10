# local-subscription-auto-update Specification

## Purpose

保证本地版订阅自动更新能持续按周期执行：单个上游订阅源无响应或中途停住，不能让后续自动更新轮次永久停止。

## Requirements

### Requirement: Upstream fetch terminates on timeout
The system SHALL settle every upstream subscription fetch, compressed or not, within its configured timeout by returning a failure when the upstream stalls mid-response.

#### Scenario: Compressed response stalls
- **WHEN** an upstream source sends response headers with `Content-Encoding: gzip` and part of the body, then stops sending without closing the connection
- **THEN** the fetch fails once its timeout elapses and the auto-update run proceeds to record the failure and continue

#### Scenario: Uncompressed response stalls
- **WHEN** an upstream source sends a partial uncompressed body and stops
- **THEN** the fetch fails once its timeout elapses

### Requirement: Scheduler recovers from a hung run
The local cron scheduler SHALL bound each call to the cron endpoints so that a hung call is treated as a failure and the scheduler restarts its loop.

#### Scenario: Endpoint call exceeds the bound
- **WHEN** a call to `/api/cron/update-subscriptions` or `/api/cron/update-rule-index` does not complete within 600 seconds
- **THEN** the scheduler aborts the call, logs that an endpoint failed, and restarts after its failure delay
