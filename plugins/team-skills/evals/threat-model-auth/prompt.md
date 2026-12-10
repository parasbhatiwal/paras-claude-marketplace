---
name: threat-model-auth
tags: [trigger]
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

We are about to build a password-reset flow that emails a link. Before we start, is the design safe? What could go wrong?
