---
name: morning-brief
description: Write the daily morning brief across the enabled topics listed in <topics>. Use in scheduled brief runs or when the user asks for "my brief" or "what do I need to know today".
---

# Morning brief

## Goal

One short brief that tells the user what needs attention today, per topic. Quiet topics get one line.

## Tools

Whatever each topic allows — typically `get_quote`, `get_company_news`, `get_earnings` (Markets) and
`search_emails`, `get_email`, `add_deadline` (University). Use the topic's own skill for the detail
(`stock-research`, `inbox-triage`, `deadline-extraction`).

## Steps

1. Go through `<topics>` in order. For each, follow its instructions and skill.
2. Keep only items that need attention (see the criteria in the system prompt). Do not list everything you looked at.
3. Use `<watchlist>` and `<deadlines>` from the task instead of re-fetching them.
4. Return the structured output: `markdown` (the brief) and `flagged` (every item that needs attention).

## Output format

```
# Morning brief
## <Topic>
- **<item that needs action>** — <one-line reason>
- <notable but no action needed>
```

A quiet topic is a single line: `## Markets` then `- Nothing notable.`

## Example

```
# Morning brief
## Markets
- **AVGO -3.4%** — past your 3% alert; soft networking guidance.
- NVDA reports earnings Thursday.
## University
- **Prof. Lindqvist** asks which consistency model your group chose — reply needed.
- Deadline added: Distributed Systems — final report, Fri 23:59.
```

flagged: `[{topic:"Markets", item:"AVGO", reason:"-3.4%, past 3% alert"}, {topic:"University", item:"m1", reason:"question from professor"}]`
