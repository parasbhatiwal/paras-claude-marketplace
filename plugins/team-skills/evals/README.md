# Evals

Trigger evals for `claude plugin eval` (Claude Code 2.1.269+). Each case is a
realistic prompt plus a grader that checks the right skill fires - or, for
`question-stays-direct`, that none of the workflow skills does.

```sh
claude plugin eval plugins/team-skills --trust-plugin --no-publish --runs 3 --threshold 0.6
```

Every run is a real model call and counts against usage. CI runs this on
demand and weekly (`.github/workflows/plugin-eval.yml`, advisory), never on
every push. Add a case whenever a skill fails to fire, or fires when it should
not, and keep the prompts realistic - abstract prompts overfit the description.
