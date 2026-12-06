---
name: morning-brief
description: Build the daily morning brief across all enabled topics and save it with save_brief. Use for scheduled brief runs or when the user asks for "my brief".
---

# Morning brief

TODO: refine with evals (see evals/README.md).

1. For each topic listed in the task, follow its instructions and use its skill(s).
2. Collect only items that need attention; skip quiet topics with one line ("Markets: nothing notable").
3. Write Markdown: `# Morning brief`, then `## <Topic>` per topic, short bullets, **bold** for actions.
4. Call `save_brief` once with the full Markdown.
