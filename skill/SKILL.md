---
name: session-naming
description: >-
  Give the current OpenCode session a short, descriptive title with the
  name_session tool. Use at the start of a task once its real goal is clear,
  or again if the work changes direction; avoid generic names such as handoff,
  startups, new session, or a raw copy of the first prompt.
---

# Session naming

Give the current session a title a person would recognise a week later in a long sidebar.

## When to use

- Call `name_session` once you understand what the task actually is — usually right after the first meaningful look at the request or code.
- Call it again only when the task genuinely changes direction or scope.
- Skip it for greetings, tiny one-off questions, or when the current title is already clear and specific.
- Never rename a subagent session; `name_session` only affects root sessions.

## How to write the title

- 2 to 7 words, 60 characters at most.
- Lead with the concrete object or action: what is being built, fixed, reviewed, or decided.
- Sentence case is fine; Title Case is fine too. No trailing punctuation, quotes, or emoji.
- No filler or generic labels: `handoff`, `startups`, `new session`, `chat`, `task`, `fix stuff`.
- Prefer the specific domain words from the conversation.

Good: `Build Session Studio hub`, `Fix Stripe webhook retries`, `Review auth token refresh`, `Choose icon pack style`.
Weak: `Handoff`, `Startups`, `OpenCode work`, `Session management stuff`.

## How to call it

1. Choose the title using the rules above.
2. Call the tool: `name_session` with `{ "title": "..." }`.
3. If the tool asks for a better title, adjust once and retry.
4. If the tool is unavailable, do nothing — do not edit files or call raw APIs to rename the session.

Keep the tool call quiet: a single short sentence about the new name is enough, never a long explanation.
