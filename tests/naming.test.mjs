import test from "node:test"
import assert from "node:assert/strict"
import {
  sanitizeSessionTitle,
  validateSessionTitle,
  needsPolish,
  suggestTitleFromPrompt,
  extractFirstUserText,
  suggestTitleFromMessages,
} from "../src/naming.ts"

test("sanitizeSessionTitle cleans whitespace, quotes and punctuation", () => {
  assert.equal(sanitizeSessionTitle('  "Fix the login race!"  '), "Fix the login race")
  assert.equal(sanitizeSessionTitle("`Build session hub`"), "Build session hub")
  assert.equal(sanitizeSessionTitle("multiple\nlines\there"), "multiple lines here")
})

test("validateSessionTitle enforces descriptive multi-word titles", () => {
  assert.equal(validateSessionTitle("handoff").ok, false)
  assert.equal(validateSessionTitle("Session").ok, false)
  assert.equal(validateSessionTitle("   ").ok, false)
  const good = validateSessionTitle("Build session hub icons")
  assert.equal(good.ok, true)
  assert.equal(good.title, "Build session hub icons")
  const tooLong = validateSessionTitle("one two three four five six seven eight")
  assert.equal(tooLong.ok, false)
})

test("needsPolish only flags empty and clearly generic titles", () => {
  assert.equal(needsPolish(""), true)
  assert.equal(needsPolish("handoff"), true)
  assert.equal(needsPolish("New session"), true)
  assert.equal(needsPolish("Token-bucket rate limiter"), false)
  assert.equal(needsPolish("startups"), false)
})

test("suggestTitleFromPrompt drops fillers and produces a concise title", () => {
  assert.equal(suggestTitleFromPrompt("hey can you please fix the login race condition for me?"), "Fix the login race condition for me")
  assert.equal(suggestTitleFromPrompt("please add a dark mode toggle"), "Add a dark mode toggle")
  assert.equal(suggestTitleFromPrompt("hi"), null)
  assert.equal(suggestTitleFromPrompt("fix it"), null)
  assert.equal(suggestTitleFromPrompt("```js\nconst x = 1\n```\nBuild a parser for invoices please"), "Build a parser for invoices please")
})

test("suggestTitleFromPrompt strips markdown and code fences", () => {
  const prompt = "> - can you build an icon picker?\n\nmore details"
  assert.equal(suggestTitleFromPrompt(prompt), "Build an icon picker")
})

test("extractFirstUserText handles common message shapes", () => {
  const messages = [
    { role: "assistant", parts: [{ type: "text", text: "Hello" }] },
    { role: "user", parts: [{ type: "text", text: "can you tidy my sessions?" }] },
  ]
  assert.equal(extractFirstUserText(messages), "can you tidy my sessions?")
  const nested = [{ info: { role: "user" }, parts: [{ type: "text", text: "first" }] }]
  assert.equal(extractFirstUserText(nested), "first")
  const content = [{ message: { role: "user", content: [{ type: "text", text: "second" }] } }]
  assert.equal(extractFirstUserText(content), "second")
  assert.equal(extractFirstUserText(null), "")
})

test("suggestTitleFromMessages polishes a generic title source", () => {
  const messages = [{ role: "user", content: "please redesign the settings page with grouped sections" }]
  assert.equal(suggestTitleFromMessages(messages), "Redesign the settings page with grouped sections")
})
test("suggestTitleFromPrompt keeps leading digits that are not list markers", () => {
  assert.equal(suggestTitleFromPrompt("3D printer calibration"), "3D printer calibration")
  assert.equal(suggestTitleFromPrompt("2026 roadmap planning"), "2026 Roadmap planning")
  assert.equal(suggestTitleFromPrompt("1. Fix the tests"), "Fix the tests")
  assert.equal(suggestTitleFromPrompt("2) Review the pull request"), "Review the pull request")
  assert.equal(suggestTitleFromPrompt("- bullet item here"), "Bullet item here")
})
test("extractFirstUserText reads real { type: 'user', text } messages and wrappers", () => {
  const real = [
    { type: "assistant", text: "Sure, what should I change?" },
    { type: "user", text: "please clean up the billing tests" },
  ]
  assert.equal(extractFirstUserText(real), "please clean up the billing tests")
  assert.equal(suggestTitleFromMessages(real), "Clean up the billing tests")
  assert.equal(extractFirstUserText({ messages: real }), "please clean up the billing tests")
  assert.equal(extractFirstUserText({ data: real }), "please clean up the billing tests")
  assert.equal(extractFirstUserText({ data: { messages: real } }), "please clean up the billing tests")
  assert.equal(
    suggestTitleFromMessages({ messages: [{ type: "user", text: "please fix the login race" }] }),
    "Fix the login race",
  )
  assert.equal(extractFirstUserText([{ type: "system", text: "rules" }, { role: "user", text: "legacy prompt" }]), "legacy prompt")
  assert.equal(extractFirstUserText({ type: "user", text: "not a list" }), "")
})
