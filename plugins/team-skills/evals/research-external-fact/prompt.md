---
name: research-external-fact
tags: [trigger]
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

Before we design the poller, find out what rate limits the GitHub REST API applies to unauthenticated requests, from the official docs.
