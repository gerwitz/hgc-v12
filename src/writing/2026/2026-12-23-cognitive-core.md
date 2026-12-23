---
title: "Cognitive Core"
date: 2026-12-23T13:50:49.243+01:00
categories:
- work
topics:
- ai
syndication:
- https://www.linkedin.com/posts/gerwitz_in-mid-2025-andrej-karpathy-postulated-that-share-7541484540427579392-PnVz/
---

In mid-2025, [Andrej Karpathy postulated](https://x.com/karpathy/status/1938626382248149433) that an LLM "cognitive core" could be developed that retained reasoning capabilities but without the bulk of retaining knowledge. Finally this week, we see [some public progress](https://x.com/shonuudle/status/2135200646123209096) as Shonu Sengupta pared down Qwen 35B to less than 3B parameters and only 3% of the mixture-of-experts neurons. The result is still quite capable but lacks knowledge out-of-the-box: <https://github.com/ParkingSoman/Cale_Experimentation/blob/56716673a1f147a58a10baa4942fffbfa93fdd8f/research/qwen4_35b_lab/decomposition/avengers_results/FIELD_LOG.md>

This is getting a lot of attention because it could mean running models on much smaller devices as long as access to knowledge is provided. But I am excited at the potential to eliminate factual hallucination and track clear information provenance. If we're going to depend on AI to act on our behalf, we need to trust its sources and be able to audit. This research is very promising for high-trust deployments in the future.
