"use strict"

const MAX_REASON_LENGTH = 300

function collapseWhitespace(value) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : ""
}

function clipReason(value) {
  const text = collapseWhitespace(value)
  if (text.length <= MAX_REASON_LENGTH) return text
  return `${text.slice(0, MAX_REASON_LENGTH - 1).trimEnd()}\u2026`
}

/**
 * Newest error reason from a `/api/session/:id/message?limit=200` payload
 * (`{ data: [messages newest-first], cursor }`): `error.message`, falling back to `error.type`,
 * with ` (HTTP <status>)` appended when the status is a positive number. Returns "" if none.
 */
function extractErrorReason(payload) {
  const messages = payload && Array.isArray(payload.data) ? payload.data : Array.isArray(payload) ? payload : []
  for (const message of messages) {
    if (!message || typeof message !== "object") continue
    const error = message.error
    if (!error || typeof error !== "object") continue
    const messageText = collapseWhitespace(error.message)
    const typeText = collapseWhitespace(error.type)
    const base = messageText || typeText
    if (!base) continue
    const status = Number(error.status)
    const withStatus = Number.isFinite(status) && status > 0 ? `${base} (HTTP ${status})` : base
    return clipReason(withStatus)
  }
  return ""
}

/**
 * Tooltip explaining a session status icon.
 * detail is the error-detail cache entry: { loading: boolean, reason: string } (may be missing).
 */
function statusTooltip(status, detail) {
  const reason = detail && typeof detail.reason === "string" ? detail.reason : ""
  if (status === "failed") {
    if (reason) return `Failed: ${reason}`
    if (detail && detail.loading) return "Failed \u2014 loading error details\u2026"
    return "Failed \u2014 open this session for details."
  }
  if (status === "interrupted") {
    if (reason) return `Interrupted: ${reason}`
    return "Interrupted \u2014 the turn stopped before finishing. Open the session for details."
  }
  if (status === "working") return "Working \u2014 a turn is currently in progress."
  return ""
}

module.exports = { extractErrorReason, statusTooltip }
