# agent home

The SDK `cwd` for every agent run (`AGENT_HOME`). With `settingSources: ['project']` the SDK loads
skills from `.claude/skills/<name>/SKILL.md` here. Keep this directory free of `settings.json` and
`CLAUDE.md` unless you mean for every run to load them.
