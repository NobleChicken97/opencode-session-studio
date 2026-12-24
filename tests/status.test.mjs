import test from "node:test"
import assert from "node:assert/strict"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const status = require("../gui/status.js")

test("extractErrorReason picks the newest error message with status", () => {
  const payload = {
    data: [
      { role: "assistant", parts: [] },
      {
        role: "assistant",
        error: { type: "provider.go-active", message: "OpenCode Go is active. Switch to an OpenCode Go model to keep going.", status: 429 },
      },
      { role: "assistant", error: { type: "older.error", message: "Older failure", status: 500 } },
    ],
    cursor: null,
  }
  assert.equal(
    status.extractErrorReason(payload),
    "OpenCode Go is active. Switch to an OpenCode Go model to keep going. (HTTP 429)",
  )
})

test("extractErrorReason falls back to error.type and collapses whitespace", () => {
  const payload = {
    data: [{ error: { type: "  provider.auth\n\tfailed  ", message: "   " } }],
  }
  assert.equal(status.extractErrorReason(payload), "provider.auth failed")
})

test("extractErrorReason accepts a bare array and clips long reasons", () => {
  const long = "x".repeat(500)
  const result = status.extractErrorReason([{ error: { message: long } }])
  assert.ok(result.length <= 300)
  assert.ok(result.endsWith("\u2026"))
  assert.equal(status.extractErrorReason({ data: [{ error: { message: "No status here", status: 0 } }] }), "No status here")
})

test("extractErrorReason returns empty string for empty or malformed payloads", () => {
  assert.equal(status.extractErrorReason(null), "")
  assert.equal(status.extractErrorReason({}), "")
  assert.equal(status.extractErrorReason({ data: [null, { error: null }, { error: {} }] }), "")
  assert.equal(status.extractErrorReason({ data: [] }), "")
})

test("statusTooltip explains failed sessions with and without a reason", () => {
  assert.equal(status.statusTooltip("failed", { loading: true, reason: "" }), "Failed \u2014 loading error details\u2026")
  assert.equal(status.statusTooltip("failed", { loading: false, reason: "" }), "Failed \u2014 open this session for details.")
  assert.equal(status.statusTooltip("failed", undefined), "Failed \u2014 open this session for details.")
  assert.equal(status.statusTooltip("failed", { loading: false, reason: "Bad key (HTTP 401)" }), "Failed: Bad key (HTTP 401)")
})

test("statusTooltip explains interrupted and working sessions", () => {
  assert.equal(status.statusTooltip("interrupted", { loading: true, reason: "" }), "Interrupted \u2014 the turn stopped before finishing. Open the session for details.")
  assert.equal(status.statusTooltip("interrupted", { loading: false, reason: "Aborted" }), "Interrupted: Aborted")
  assert.equal(status.statusTooltip("working", undefined), "Working \u2014 a turn is currently in progress.")
  assert.equal(status.statusTooltip("succeeded", undefined), "")
})
