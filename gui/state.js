"use strict"

const STATE_VERSION = 1
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

function emptyPrefs() {
  return { icon: "", color: "", pinned: false, hidden: false }
}

function cleanPrefs(raw) {
  const next = emptyPrefs()
  if (!raw || typeof raw !== "object") return next
  if (typeof raw.icon === "string") next.icon = raw.icon.trim()
  if (typeof raw.color === "string" && HEX_COLOR.test(raw.color)) next.color = raw.color.toLowerCase()
  next.pinned = raw.pinned === true
  next.hidden = raw.hidden === true
  return next
}

function isEmptyPrefs(prefs) {
  return prefs.icon === "" && prefs.color === "" && !prefs.pinned && !prefs.hidden
}

function defaultState() {
  return { version: STATE_VERSION, sessions: {}, projects: {} }
}

/** Coerce persisted state into the current shape. */
function normalizeState(raw) {
  const next = defaultState()
  if (!raw || typeof raw !== "object") return next
  if (raw.sessions && typeof raw.sessions === "object") {
    for (const [id, prefs] of Object.entries(raw.sessions)) {
      if (!id) continue
      const cleaned = cleanPrefs(prefs)
      if (!isEmptyPrefs(cleaned)) next.sessions[id] = cleaned
    }
  }
  if (raw.projects && typeof raw.projects === "object") {
    for (const [id, prefs] of Object.entries(raw.projects)) {
      if (!id) continue
      const cleaned = cleanPrefs(prefs)
      // Project pinning is not exposed in v1; keep the stored shape stable.
      cleaned.pinned = false
      if (!isEmptyPrefs(cleaned)) next.projects[id] = cleaned
    }
  }
  return next
}

function prefsFor(map, id) {
  return { ...emptyPrefs(), ...(map && map[id] ? map[id] : {}) }
}

function sessionPrefs(state, sessionId) {
  return prefsFor(state && state.sessions, sessionId)
}

function projectPrefs(state, projectId) {
  return prefsFor(state && state.projects, projectId)
}

function applyPatch(map, id, patch) {
  const current = { ...emptyPrefs(), ...(map[id] || {}) }
  const merged = { ...current, ...(patch || {}) }
  const cleaned = cleanPrefs(merged)
  return cleaned
}

function withSessionPrefs(state, sessionId, patch) {
  const base = normalizeState(state)
  const next = { ...base, sessions: { ...base.sessions } }
  const merged = applyPatch(base.sessions, sessionId, patch)
  if (isEmptyPrefs(merged)) delete next.sessions[sessionId]
  else next.sessions[sessionId] = merged
  return next
}

function withProjectPrefs(state, projectId, patch) {
  const base = normalizeState(state)
  const next = { ...base, projects: { ...base.projects } }
  const merged = applyPatch(base.projects, projectId, patch)
  merged.pinned = false
  if (isEmptyPrefs(merged)) delete next.projects[projectId]
  else next.projects[projectId] = merged
  return next
}

const COLOR_MARKERS = Object.freeze({
  "#6366f1": "\u{1F7E3}",
  "#0ea5e9": "\u{1F535}",
  "#14b8a6": "\u{1F7E2}",
  "#10b981": "\u{1F7E2}",
  "#f59e0b": "\u{1F7E0}",
  "#f43f5e": "\u{1F534}",
  "#a855f7": "\u{1F7E3}",
  "#64748b": "\u26AA",
})

function colorMarker(color) {
  return COLOR_MARKERS[String(color || "").toLowerCase()] || ""
}

/**
 * Ownership specs for native Desktop rows. Pinned sessions get a star badge,
 * coloured sessions get an approximate coloured dot emoji in the native badge,
 * and hidden sessions are hidden from the native list until restored in the hub.
 */
function desiredOwnership(state) {
  const base = normalizeState(state)
  const desired = {}
  for (const [id, prefs] of Object.entries(base.sessions)) {
    const marker = colorMarker(prefs.color)
    if (!prefs.pinned && !prefs.hidden && !prefs.icon && !marker) continue
    const spec = {}
    const badge = [prefs.pinned ? "\u2605" : "", marker].filter(Boolean).join(" ")
    if (badge) spec.badge = badge
    if (prefs.hidden) spec.hideFromList = true
    if (prefs.icon) spec.icon = `session-studio:${prefs.icon}`
    desired[id] = spec
  }
  return desired
}

/** Diff desired ownership specs against what this window last applied. */
function diffOwnership(desired, applied) {
  const set = []
  const clear = []
  const next = {}
  for (const [id, spec] of Object.entries(desired || {})) {
    const key = JSON.stringify(spec)
    next[id] = key
    if (!applied || applied[id] !== key) set.push({ id, spec })
  }
  for (const id of Object.keys(applied || {})) {
    if (!next[id]) clear.push(id)
  }
  return { set, clear, next }
}

module.exports = {
  STATE_VERSION,
  HEX_COLOR,
  defaultState,
  normalizeState,
  sessionPrefs,
  projectPrefs,
  withSessionPrefs,
  withProjectPrefs,
  desiredOwnership,
  diffOwnership,
}
