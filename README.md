<p align="center">
  <a href="https://edaarena.ai/"><img src="assets/wordmark.png" width="300" alt="EDA Arena: AI coding agents for chip design"></a>
</p>

# EDA Arena website

**See which AI coding agents write the best chip design algorithms.** This repository publishes [edaarena.ai](https://edaarena.ai/), the interactive leaderboard for electronic design automation tasks.

[Leaderboard](https://edaarena.ai/) · [中文](https://edaarena.ai/zh/) · [Benchmark](https://github.com/EDAArena/benchmark) · [Framework](https://github.com/EDAArena/framework) · [Datasets](https://github.com/EDAArena/benchmark#datasets)

| On the site | What you can do |
| --- | --- |
| [Leaderboard](https://edaarena.ai/#overview) | Compare overall scores and the best model with the public reference on every task |
| [Tasks](https://edaarena.ai/#tasks) | Open a task to see its results, scored cases and sources |
| [Compare](https://edaarena.ai/#compare) | Put two models side by side |
| [Methods](https://edaarena.ai/#method) | Read how submissions are checked and scored |

## Files

| Path | Contents |
| --- | --- |
| `public/index.html`, `public/zh/`, `public/assets/` | The interactive leaderboard in English and Chinese |
| `public/tasks/`, `public/models/` | A plain page of results for every task and model |
| `worker.js` | Anonymous visit counts, without cookies or stored IP addresses. Locations are rounded to 1° |
| `wrangler.jsonc` | Cloudflare Workers configuration |

Cloudflare publishes `main` to edaarena.ai and builds previews from `dev`.

## Contact

Have a question, a task to suggest or a stronger public result for an existing task? [Open a GitHub issue](https://github.com/EDAArena/benchmark/issues). It is also the place to report an error. For anything else, email [contact@edaarena.ai](mailto:contact@edaarena.ai).

## License

EDA Arena contributors license their original text, figures and summary data under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Third-party material keeps its own terms. [Sources and terms](https://github.com/EDAArena/benchmark/blob/main/NOTICE.md)
