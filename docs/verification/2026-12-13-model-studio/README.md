# Model Studio reasoning checks

On 13 December 2026, all nine synthetic samples passed on the first attempt with reasoning enabled. The test handler from [`13e02ed`](https://github.com/henryperkins/my-wordpress-site/commit/13e02ed0d8165aad8b1874b1143995c01f73dde2) generated each request and validated the live Workers AI response. The model IDs were `@cf/thinkingmachines/inkling-2-small` and `@cf/deepseek-ai/deepseek-v4.1-flash-1017`.

Both models selected **High** under **Automatic**. For DeepSeek, selecting **Maximum** changed only `reasoning_effort` to `max`. Each response included reasoning and finished with `stop`. The counts below include reasoning and the answer together. Cloudflare did not report a separate reasoning token count.

| Model | Effort | Task | Completion tokens | Request time |
| --- | --- | --- | ---: | ---: |
| Inkling 2 Small | High | Assistant | 164 | 1.764 s |
| Inkling 2 Small | High | Post suggestions | 844 | 3.648 s |
| Inkling 2 Small | High | Theme suggestions | 915 | 3.718 s |
| DeepSeek V4.1 Flash | High | Assistant | 30 | 0.566 s |
| DeepSeek V4.1 Flash | High | Post suggestions | 393 | 3.410 s |
| DeepSeek V4.1 Flash | High | Theme suggestions | 722 | 5.026 s |
| DeepSeek V4.1 Flash | Maximum | Assistant | 26 | 0.537 s |
| DeepSeek V4.1 Flash | Maximum | Post suggestions | 221 | 3.396 s |
| DeepSeek V4.1 Flash | Maximum | Theme suggestions | 956 | 6.499 s |

The Inkling Assistant response exceeded the previous 48-token limit. All nine responses fit within the limits described in [Task examples and limits](../../model-studio-workers-ai.md#task-examples-and-limits). Each row represents one request.

## Validation and scope

- Assistant selected the required fields view. Post suggestions returned a title, excerpt and body for the fictional library opening. Both text colors in each theme met the 4.5:1 contrast minimum.
- The packaged plugin replayed the responses offline in the Workers runtime with native schema lookup and the public schema fallback. In each case, the isolated settings check required three passing tasks before accepting the assignment.
- The plugin rejected 18 unsupported DeepSeek task and parameter combinations before inference, including the aliases `minimal`, `medium` and `xhigh`.
- The checks used isolated storage. They sent no site content and left production settings and dashboard history unchanged. The signed-in dashboard was outside the scope of these checks.

Run `node --test plugins/emdash-studio/tests/model-sample.test.mjs` from the repository root to check request construction and response handling offline. The tests use simulated replies and consume no inference quota.
