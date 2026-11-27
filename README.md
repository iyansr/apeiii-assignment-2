# assignment-2 — Observed multi-tool CLI agent

Order-support agent built with [Anvia](https://anvia.dev) combining Day 5 (tools + approvals) and Day 6 (controls, caching, Lens).

| Requirement | Where |
| --- | --- |
| `listModels()` + allow-list | `src/model.ts` (`ALLOWED_MODELS`, `getSafeModel`) |
| low vs high `reasoningEffort` | `src/index.ts` → `cmdReasoning` |
| 2 lookup tools + 1 `requiresApproval` tool | `src/tools.ts` (`get_order`, `get_shipment`, `refund_order`) |
| `toolConcurrency` 1 vs 3 benchmark | `src/index.ts` → `cmdBench` |
| `LensClient` (safe capture + trace context), `lens.score()`, `flush()` | `src/agent.ts`, `src/index.ts` → `cmdChat` |
| Bonus: Anthropic `promptCache` | `src/model.ts` (`promptCache: true`), `src/index.ts` → `cmdCache` |

## Setup

```bash
bun install
cp .env.example .env   # fill ANTHROPIC_API_KEY and ANVIA_LENS_* keys
```

Lens is optional: with all `ANVIA_LENS_*` unset, tracing is disabled and scoring is skipped.

## Commands

```bash
bun run typecheck
bun run start models      # listModels() vs allow-list
bun run start reasoning   # low vs high reasoningEffort usage diff
bun run start bench       # toolConcurrency 1 vs 3 timing
bun run start cache       # promptCache hit on 2nd run
bun run start chat "Where is order A-100? Also, please refund A-102, I changed my mind."
bun run start             # all of the above
```

`chat` pauses on `refund_order` for human approval, then asks for feedback and records it with `lens.score()` on the run's `traceId`.

## Sample results (claude-sonnet-5)

Concurrency (each lookup sleeps 800 ms):

| toolConcurrency | toolCalls | toolPhaseMs | totalMs |
| --- | --- | --- | --- |
| 1 | 3 | 2411 | 6349 |
| 3 | 3 | 802 | 4796 |

Reasoning effort (same prompt, no tools):

| effort | ms | input | output | total |
| --- | --- | --- | --- | --- |
| low | 5784 | 2394 | 402 | 2796 |
| high | 10055 | 2394 | 804 | 3198 |

Prompt cache (identical static prefix):

| run | input | cacheWrite | cacheRead |
| --- | --- | --- | --- |
| 1st | 2345 | 91 | 2252 |
| 2nd | 2345 | 0 | 2343 |

## Lens

Trace `dc05b471984e2d7c7532cfb617314096` (`order-support-chat`): `refund_order` approval resumed, trace context (user, session/thread, tags, version), and `user-feedback: 1 (pass)` from `lens.score()`. Captured with `ANVIA_LENS_CAPTURE_MODE=full` (redacted) to show input/output; default `safe` mode exports no prompt/response bodies.

![Lens trace with approval and score](docs/screenshots/lens-trace-approval.png)

Project overview: tokens, cost, traces, sessions, and model usage.

![Lens overview](docs/screenshots/lens-overview.png)
