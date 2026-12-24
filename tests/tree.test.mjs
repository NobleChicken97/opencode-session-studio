import test from "node:test"
import assert from "node:assert/strict"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const state = require("../gui/state.js")
const format = require("../gui/format.js")
const tree = require("../gui/tree.js")

const PROJECTS = [
  { id: "p1", canonical: "C:/work/alpha", name: "", time: { active: 5000 } },
  { id: "p2", canonical: "C:/work/beta", name: "Beta Studio", time: {} },
  { id: "p3", canonical: "C:/work/gamma", name: "", time: { archived: 1000, active: 2000 } },
]
const SESSIONS = [
  { id: "r1", projectID: "p1", title: "Build hub", time: { created: 100, updated: 400, busy: false }, agent: "build" },
  { id: "c1", parentID: "r1", projectID: "p1", title: "Explore icons", time: { created: 150, updated: 160 }, agent: "explore" },
  { id: "c2", parentID: "r1", projectID: "p1", title: "Review hub", time: { created: 170, updated: 180 }, agent: "review" },
  { id: "r2", projectID: "p1", title: "Old archived task", time: { created: 90, updated: 95, archived: 99 }, agent: "build" },
  { id: "r3", projectID: "p2", title: "Pinned session", time: { created: 200, updated: 300 }, agent: "build" },
  { id: "r4", projectID: "p2", title: "Hidden session", time: { created: 210, updated: 220 }, agent: "build" },
  { id: "r5", projectID: "missing", title: "Mystery session", time: { created: 220, updated: 230 }, agent: "build" },
]

function prefs() {
  let s = state.defaultState()
  s = state.withSessionPrefs(s, "r3", { pinned: true, icon: "rocket", color: "#6366f1" })
  s = state.withSessionPrefs(s, "r4", { hidden: true })
  return s
}

test("state prefs round-trip and clean invalid values", () => {
  let s = state.defaultState()
  s = state.withSessionPrefs(s, "x", { icon: "bug", color: "nope", pinned: true })
  assert.deepEqual(state.sessionPrefs(s, "x"), { icon: "bug", color: "", pinned: true, hidden: false })
  s = state.withSessionPrefs(s, "x", { pinned: false, icon: "" })
  assert.equal(s.sessions.x, undefined)
  const normalized = state.normalizeState({ sessions: { a: { hidden: true } }, projects: { p: { icon: "folder", pinned: true } } })
  assert.equal(normalized.sessions.a.hidden, true)
  assert.equal(normalized.projects.p.pinned, false)
})

test("desiredOwnership derives badges, hiding and future icons", () => {
  const raw = state.defaultState()
  let s = state.withSessionPrefs(raw, "a", { pinned: true })
  s = state.withSessionPrefs(s, "b", { hidden: true, icon: "bug" })
  const desired = state.desiredOwnership(s)
  assert.deepEqual(desired.a, { badge: "\u2605" })
  assert.deepEqual(desired.b, { hideFromList: true, icon: "session-studio:bug" })
  assert.deepEqual(Object.keys(desired), ["a", "b"])
})

test("desiredOwnership adds a coloured native badge marker when a colour is set", () => {
  let s = state.defaultState()
  s = state.withSessionPrefs(s, "amber", { color: "#f59e0b", pinned: true })
  s = state.withSessionPrefs(s, "emerald", { color: "#10b981" })
  const desired = state.desiredOwnership(s)
  assert.deepEqual(desired.amber, { badge: "\u2605 \u{1F7E0}" })
  assert.deepEqual(desired.emerald, { badge: "\u{1F7E2}" })
})

test("diffOwnership sets changes and clears removed ownership", () => {
  const desired = { a: { badge: "\u2605" }, b: { hideFromList: true } }
  const applied = { a: JSON.stringify({ badge: "\u2605" }), c: "{}" }
  const diff = state.diffOwnership(desired, applied)
  assert.deepEqual(diff.set.map((x) => x.id), ["b"])
  assert.deepEqual(diff.clear, ["c"])
  assert.equal(diff.next.a, applied.a)
})

test("formatWhen handles today, yesterday and older dates", () => {
  const now = new Date(2026, 11, 24, 16, 0, 0).getTime()
  assert.equal(format.formatWhen(new Date(2026, 11, 24, 14, 5, 0).getTime(), now), "Today 14:05")
  assert.equal(format.formatWhen(new Date(2026, 11, 23, 9, 2, 0).getTime(), now), "Yesterday 09:02")
  assert.equal(format.formatWhen(new Date(2026, 10, 2, 8, 7, 0).getTime(), now), "Nov 2, 08:07")
  assert.equal(format.formatWhen(new Date(2025, 0, 5, 8, 7, 0).getTime(), now), "Jan 5, 2025 08:07")
  assert.equal(format.formatWhen(0, now), "")
})

test("scope label shows the current project scope with its count", () => {
  assert.equal(format.scopeLabel("active", 16, 23), "Active (16)")
  assert.equal(format.scopeLabel("all", 16, 23), "All (23)")
  assert.equal(format.scopeLabel(undefined, 4, 9), "Active (4)")
  assert.equal(format.scopeLabel("all", 0, NaN), "All (0)")
})

test("project summaries hide hidden projects except in hidden filter and count roots", () => {
  let s = prefs()
  s = state.withProjectPrefs(s, "p2", { hidden: true })
  const all = tree.projectSummaries(PROJECTS, SESSIONS, s, "all")
  assert.deepEqual(all.map((x) => x.id).sort(), ["__ungrouped", "p1", "p3"])
  const hidden = tree.projectSummaries(PROJECTS, SESSIONS, s, "hidden")
  assert.deepEqual(hidden.map((x) => x.id), ["p2"])
  const p1 = tree.projectSummaries(PROJECTS, SESSIONS, s, "all").find((x) => x.id === "p1")
  assert.equal(p1.name, "alpha")
  assert.equal(p1.rootCount, 2)
  assert.equal(p1.totalCount, 4)
  assert.equal(tree.projectSummaries(PROJECTS, SESSIONS, s, "all").find((x) => x.id === "p2"), undefined)
})

test("flattenHub hides archived and hidden sessions in all mode, nests subagents", () => {
  const rows = tree.flattenHub(PROJECTS, SESSIONS, prefs(), { filter: "all" })
  const ids = rows.map((r) => `${r.kind === "project" ? "P" : "S"}:${r.id}`)
  assert.ok(ids.includes("P:p1"))
  assert.ok(ids.includes("S:r1"))
  assert.ok(ids.includes("S:c1"))
  assert.ok(ids.includes("S:c2"))
  assert.equal(ids.includes("S:r2"), false)
  assert.equal(ids.includes("S:r4"), false)
  const p2 = rows.find((r) => r.kind === "project" && r.id === "p2")
  assert.equal(p2.rootCount, 1)
  const root = rows.find((r) => r.id === "r1")
  assert.equal(root.depth, 1)
  assert.equal(root.hasChildren, true)
  assert.equal(root.childCount, 2)
  assert.equal(rows.find((r) => r.id === "c1").depth, 2)
})

test("flattenHub pinned filter keeps pinned sessions and their ancestors", () => {
  let s = prefs()
  s = state.withSessionPrefs(s, "c2", { pinned: true })
  const rows = tree.flattenHub(PROJECTS, SESSIONS, s, { filter: "pinned" })
  const ids = rows.filter((r) => r.kind === "session").map((r) => r.id).sort()
  assert.deepEqual(ids, ["c2", "r1", "r3"])
  const context = rows.find((r) => r.id === "r1")
  assert.equal(context.context, true)
  assert.equal(context.expanded, true)
  assert.equal(rows.find((r) => r.id === "r3").pinned, true)
})

test("flattenHub hidden and archived filters expose their sessions", () => {
  const hidden = tree.flattenHub(PROJECTS, SESSIONS, prefs(), { filter: "hidden" }).filter((r) => r.kind === "session").map((r) => r.id)
  assert.deepEqual(hidden, ["r4"])
  const archived = tree.flattenHub(PROJECTS, SESSIONS, prefs(), { filter: "archived" }).filter((r) => r.kind === "session").map((r) => r.id)
  assert.deepEqual(archived, ["r2"])
})

test("flattenHub collapses subagents and projects unless searching", () => {
  const collapsed = tree.flattenHub(PROJECTS, SESSIONS, prefs(), { filter: "all", collapsedSessions: ["r1"] })
  assert.equal(collapsed.some((r) => r.id === "c1"), false)
  const root = collapsed.find((r) => r.id === "r1")
  assert.equal(root.hasChildren, true)
  assert.equal(root.expanded, false)

  const collapsedProject = tree.flattenHub(PROJECTS, SESSIONS, prefs(), { filter: "all", collapsedProjects: ["p1"] })
  assert.equal(collapsedProject.some((r) => r.kind === "session" && ["r1", "c1", "c2", "r2"].includes(r.id)), false)
  const p1 = collapsedProject.find((r) => r.kind === "project" && r.id === "p1")
  assert.equal(p1.expanded, false)
  assert.equal(p1.rootCount, 1)

  const searched = tree.flattenHub(PROJECTS, SESSIONS, prefs(), { filter: "all", query: "review", collapsedSessions: ["r1"] })
  const sessionIds = searched.filter((r) => r.kind === "session").map((r) => r.id)
  assert.deepEqual(sessionIds, ["r1", "c2"])
  assert.equal(searched.find((r) => r.id === "c2").expanded, false)
})

test("flattenHub search matches project names and selected project restricts results", () => {
  const byProject = tree.flattenHub(PROJECTS, SESSIONS, prefs(), { filter: "all", query: "alpha" })
  assert.deepEqual(byProject.filter((r) => r.kind === "session").map((r) => r.id).sort(), ["c1", "c2", "r1"])
  const selected = tree.flattenHub(PROJECTS, SESSIONS, prefs(), { filter: "all", selectedProjectId: "p2" })
  assert.deepEqual(selected.filter((r) => r.kind === "project").map((r) => r.id), ["p2"])
  assert.deepEqual(selected.filter((r) => r.kind === "session").map((r) => r.id), ["r3"])
})

test("flattenHub puts ungrouped sessions under a pseudo project", () => {
  const rows = tree.flattenHub(PROJECTS, SESSIONS, prefs(), { filter: "all", selectedProjectId: "__ungrouped" })
  assert.equal(rows[0].kind, "project")
  assert.equal(rows[0].id, "__ungrouped")
  assert.deepEqual(rows.filter((r) => r.kind === "session").map((r) => r.id), ["r5"])
})

test("collapseBranchesOnce collapses new branches once and keeps user expansions", () => {
  const collapsed = new Set()
  const seen = new Set()
  assert.deepEqual([...tree.branchParentIds(SESSIONS)], ["r1"])
  assert.equal(tree.collapseBranchesOnce(SESSIONS, collapsed, seen), collapsed)
  assert.deepEqual([...collapsed], ["r1"])
  // Projects themselves are not session ids, so project rows stay expanded.
  assert.equal(collapsed.has("p1"), false)
  // The user expands r1; a later load with the same sessions must not collapse it again.
  collapsed.delete("r1")
  tree.collapseBranchesOnce(SESSIONS, collapsed, seen)
  assert.equal(collapsed.has("r1"), false)
  // A new subagent branch appearing later starts collapsed without touching known ones.
  const nested = [...SESSIONS, { id: "g1", parentID: "c1", projectID: "p1", title: "Grandchild", time: { created: 190, updated: 195 } }]
  tree.collapseBranchesOnce(nested, collapsed, seen)
  assert.deepEqual([...collapsed], ["c1"])
  // Rows for the initial tree: projects + roots stay visible while subagents start hidden.
  const rows = tree.flattenHub(PROJECTS, nested, prefs(), { filter: "all", collapsedSessions: new Set(["r1"]) })
  const ids = rows.map((r) => `${r.kind === "project" ? "P" : "S"}:${r.id}`)
  assert.ok(ids.includes("P:p1"))
  assert.ok(ids.includes("P:p2"))
  assert.ok(ids.includes("S:r1"))
  assert.equal(ids.includes("S:c1"), false)
  assert.equal(ids.includes("S:g1"), false)
  // Searching still reveals matching children under a collapsed branch.
  const searched = tree.flattenHub(PROJECTS, nested, prefs(), { filter: "all", query: "review", collapsedSessions: new Set(["r1"]) })
  assert.deepEqual(searched.filter((r) => r.kind === "session").map((r) => r.id), ["r1", "c2"])
  // Clicking a root toggles its branch by removing it from the collapsed set.
  const expanded = tree.flattenHub(PROJECTS, nested, prefs(), { filter: "all", collapsedSessions: new Set() })
  assert.ok(expanded.some((r) => r.id === "c1"))
  assert.ok(expanded.some((r) => r.id === "g1"))
})

test("flattenHub exposes raw hasAnyChildren even when filters hide every child", () => {
  let s = state.defaultState()
  s = state.withSessionPrefs(s, "r1", { pinned: true })
  const pinned = tree.flattenHub(PROJECTS, SESSIONS, s, { filter: "pinned" })
  const root = pinned.find((r) => r.kind === "session" && r.id === "r1")
  assert.ok(root)
  assert.equal(root.hasChildren, false) // c1/c2 are not pinned, so no child rows render
  assert.equal(root.childCount, 0)
  assert.equal(root.hasAnyChildren, true) // the raw session tree still has children
  const all = tree.flattenHub(PROJECTS, SESSIONS, state.defaultState(), { filter: "all" })
  assert.equal(all.find((r) => r.id === "r1").hasAnyChildren, true)
  assert.equal(all.find((r) => r.id === "c1").hasAnyChildren, false)
  assert.equal(all.find((r) => r.id === "r3").hasAnyChildren, false)
})

test("descendantIds collects every raw descendant across depths", () => {
  const nested = [
    ...SESSIONS,
    { id: "g1", parentID: "c1", title: "Grandchild", time: {} },
    { id: "g2", parentID: "g1", title: "Great grandchild", time: {} },
  ]
  assert.deepEqual(tree.descendantIds(nested, "r1").sort(), ["c1", "c2", "g1", "g2"])
  assert.deepEqual(tree.descendantIds(nested, "c1").sort(), ["g1", "g2"])
  assert.deepEqual(tree.descendantIds(nested, "r3"), [])
  assert.deepEqual(tree.descendantIds(null, "r1"), [])
  assert.deepEqual(tree.descendantIds([{ id: "a" }, { id: "b", parentID: "a" }, { id: "c", parentID: "a" }], "a").sort(), ["b", "c"])
})

test("flattenHub project rows keep raw root and subagent totals apart from visible counts", () => {
  const projects = [{ id: "p9", canonical: "C:/work/delta", name: "", time: {} }]
  const sessions = [
    { id: "pr", projectID: "p9", title: "Archived root", time: { created: 10, updated: 20, archived: 30 }, agent: "build" },
    { id: "pc", parentID: "pr", projectID: "p9", title: "Hidden subagent", time: { created: 11, updated: 12 }, agent: "explore" },
    { id: "vr", projectID: "p9", title: "Visible root", time: { created: 40, updated: 50 }, agent: "build" },
    { id: "vc", parentID: "vr", projectID: "p9", title: "Visible subagent", time: { created: 41, updated: 42 }, agent: "explore" },
  ]
  let s = state.defaultState()
  s = state.withSessionPrefs(s, "pc", { hidden: true })
  const rows = tree.flattenHub(projects, sessions, s, { filter: "all" })
  const row = rows.find((r) => r.kind === "project" && r.id === "p9")
  assert.ok(row)
  assert.equal(row.rootCount, 1) // only the visible root vr renders a row
  assert.equal(row.allRootCount, 2) // archived pr + visible vr
  assert.equal(row.subagentCount, 2) // hidden pc + visible vc
  assert.equal(row.sessionCount, 4)
  // The old sessionCount - rootCount formula would report 3 subagents here.
  assert.notEqual(row.sessionCount - row.rootCount, row.subagentCount)
})

test("flattenHub ignores a selected project the active filter hides", () => {
  let s = prefs()
  s = state.withProjectPrefs(s, "p2", { hidden: true })
  const all = tree.flattenHub(PROJECTS, SESSIONS, s, { filter: "all", selectedProjectId: "p2" })
  assert.equal(all.some((r) => r.kind === "project" && r.id === "p2"), false)
  assert.ok(all.some((r) => r.kind === "project" && r.id === "p1"))
  const ungrouped = tree.flattenHub(PROJECTS, SESSIONS, s, { filter: "all", selectedProjectId: "__ungrouped" })
  assert.deepEqual(ungrouped.filter((r) => r.kind === "project").map((r) => r.id), ["__ungrouped"])
  const hidden = tree.flattenHub(PROJECTS, SESSIONS, s, { filter: "hidden", selectedProjectId: "p2" })
  assert.deepEqual(hidden.filter((r) => r.kind === "project").map((r) => r.id), ["p2"])
})

test("hidden filter shows hidden projects with no hidden sessions so they can be restored", () => {
  let s = prefs()
  s = state.withProjectPrefs(s, "p3", { hidden: true })
  const rows = tree.flattenHub(PROJECTS, SESSIONS, s, { filter: "hidden" })
  const p3 = rows.find((r) => r.kind === "project" && r.id === "p3")
  assert.ok(p3)
  assert.equal(p3.hidden, true)
  assert.equal(rows.some((r) => r.kind === "session" && r.session.projectID === "p3"), false)
  assert.ok(rows.some((r) => r.kind === "project" && r.id === "p2"))
  const selected = tree.flattenHub(PROJECTS, SESSIONS, s, { filter: "hidden", selectedProjectId: "p3" })
  assert.deepEqual(selected.filter((r) => r.kind === "project").map((r) => r.id), ["p3"])
})

test("active project scope hides archived and empty projects, temp is flagged", () => {
  const projects = [
    ...PROJECTS,
    { id: "p-arch", canonical: "C:/work/old", name: "Old", time: { archived: 123, active: 10 } },
    { id: "p-temp", canonical: "C:\\Users\\arpan\\AppData\\Local\\Temp\\run-1", name: "Run 1", time: { active: 50 } },
  ]
  const sessions = [...SESSIONS, { id: "r-temp", projectID: "p-temp", title: "Temp work", time: { created: 1, updated: 2 } }]
  const all = tree.projectSummaries(projects, sessions, prefs(), "all", { scope: "all" })
  const active = tree.projectSummaries(projects, sessions, prefs(), "all", { scope: "active" })
  assert.ok(all.some((item) => item.id === "p-arch"))
  assert.ok(all.some((item) => item.id === "p3" && item.empty))
  assert.equal(active.some((item) => item.id === "p-arch"), false)
  assert.equal(active.some((item) => item.id === "p3"), false)
  assert.ok(active.some((item) => item.id === "p-temp" && item.temp))
  assert.ok(active.some((item) => item.id === "p1" && !item.temp && !item.empty))
  const activeRows = tree.flattenHub(projects, sessions, prefs(), { filter: "all", projectScope: "active" })
  assert.deepEqual(activeRows.filter((r) => r.kind === "project").map((r) => r.id).sort(), ["p-temp", "p2", "__ungrouped", "p1"].sort())
})

test("subagent children are capped with a more row and carry agent/status rollups", () => {
  const children = Array.from({ length: 5 }, (_, index) => ({
    id: `c${index + 1}`,
    parentID: "r1",
    projectID: "p1",
    title: `Child ${index + 1}`,
    agent: index < 3 ? "explore" : "worker",
    outcome: index === 0 ? "failed" : index === 1 ? "interrupted" : "succeeded",
    time: { created: 100 + index, updated: 110 + index, busy: index === 4 },
  }))
  const sessions = [
    { id: "r1", projectID: "p1", title: "Root run", time: { created: 1, updated: 200 } },
    ...children,
  ]
  const rows = tree.flattenHub(PROJECTS, sessions, prefs(), {
    filter: "all",
    defaultChildLimit: 2,
  })
  const root = rows.find((r) => r.id === "r1")
  assert.equal(root.childCount, 5)
  assert.equal(root.childAgents[0].agent, "explore")
  assert.equal(root.childAgents[0].count, 3)
  assert.equal(root.childAgents[1].agent, "worker")
  assert.equal(root.childOutcomes.failed, 1)
  assert.equal(root.childOutcomes.interrupted, 1)
  assert.equal(root.childOutcomes.working, 1)
  assert.equal(root.childOutcomes.succeeded, 2)
  assert.deepEqual(rows.filter((r) => r.kind === "session" && r.id.startsWith("c")).map((r) => r.id), ["c1", "c2"])
  const more = rows.find((r) => r.kind === "more-children")
  assert.ok(more)
  assert.equal(more.hiddenCount, 3)
  assert.equal(more.totalCount, 5)
  const expanded = tree.flattenHub(PROJECTS, sessions, prefs(), {
    filter: "all",
    defaultChildLimit: 2,
    childLimits: { r1: 4 },
  })
  assert.deepEqual(expanded.filter((r) => r.kind === "session" && r.id.startsWith("c")).map((r) => r.id), ["c1", "c2", "c3", "c4"])
  assert.equal(expanded.find((r) => r.kind === "more-children").hiddenCount, 1)
})

test("sessionStatus and isTempProject classify values", () => {  assert.equal(tree.sessionStatus({ outcome: "failed" }), "failed")
  assert.equal(tree.sessionStatus({ outcome: "succeeded" }), "succeeded")
  assert.equal(tree.sessionStatus({ time: { busy: 10, idle: 0 }, outcome: "succeeded" }), "working")
  assert.equal(tree.sessionStatus({ time: { busy: 5, idle: 10 }, outcome: "succeeded" }), "succeeded")
  assert.equal(tree.sessionStatus({ time: { busy: 5, idle: 10 } }), "unknown")
  assert.equal(tree.sessionStatus({}), "unknown")
  assert.equal(tree.isTempProject({ canonical: "C:\\Users\\a\\AppData\\Local\\Temp\\foo" }), true)
  assert.equal(tree.isTempProject({ canonical: "/tmp/foo" }), true)
  assert.equal(tree.isTempProject({ canonical: "C:\\work\\project" }), false)
})

test("hidden filter auto-expands collapsed branches to reveal hidden subagents", () => {
  let s = prefs()
  s = state.withSessionPrefs(s, "c1", { hidden: true })
  const rows = tree.flattenHub(PROJECTS, SESSIONS, s, {
    filter: "hidden",
    collapsedSessions: ["r1"],
    collapsedProjects: ["p1"],
  })
  assert.ok(rows.some((r) => r.kind === "project" && r.id === "p1"))
  assert.ok(rows.some((r) => r.kind === "session" && r.id === "c1"))
  assert.ok(rows.some((r) => r.kind === "session" && r.id === "r4"))
  const all = tree.flattenHub(PROJECTS, SESSIONS, s, { filter: "all", collapsedSessions: ["r1"] })
  assert.equal(all.some((r) => r.kind === "session" && r.id === "c1"), false)
})

test("search and filter views accept explicit collapse overrides while auto-expanding by default", () => {
  const searched = tree.flattenHub(PROJECTS, SESSIONS, prefs(), { filter: "all", query: "review" })
  assert.ok(searched.some((r) => r.id === "c2"))
  const collapsed = tree.flattenHub(PROJECTS, SESSIONS, prefs(), {
    filter: "all",
    query: "review",
    autoCollapsedSessions: ["r1"],
  })
  const root = collapsed.find((r) => r.id === "r1")
  assert.ok(root)
  assert.equal(root.hasChildren, true)
  assert.equal(root.expanded, false)
  assert.equal(collapsed.some((r) => r.id === "c2"), false)

  let s = state.withSessionPrefs(prefs(), "c1", { hidden: true })
  const hiddenAuto = tree.flattenHub(PROJECTS, SESSIONS, s, { filter: "hidden" })
  assert.ok(hiddenAuto.some((r) => r.id === "c1"))
  const hiddenCollapsed = tree.flattenHub(PROJECTS, SESSIONS, s, {
    filter: "hidden",
    autoCollapsedSessions: ["r1"],
  })
  assert.ok(hiddenCollapsed.some((r) => r.id === "r1"))
  assert.equal(hiddenCollapsed.some((r) => r.id === "c1"), false)
  assert.equal(hiddenCollapsed.some((r) => r.id === "r4"), true)

  const projectCollapsed = tree.flattenHub(PROJECTS, SESSIONS, prefs(), {
    filter: "hidden",
    autoCollapsedProjects: ["p2"],
  })
  const p2 = projectCollapsed.find((r) => r.kind === "project" && r.id === "p2")
  assert.ok(p2)
  assert.equal(p2.expanded, false)
  assert.equal(projectCollapsed.some((r) => r.id === "r4"), false)

  // Normal All view ignores the auto-collapse override sets and uses its own collapsed sets.
  const normal = tree.flattenHub(PROJECTS, SESSIONS, prefs(), {
    filter: "all",
    collapsedSessions: ["r1"],
    autoCollapsedSessions: [],
    autoCollapsedProjects: ["p1"],
  })
  assert.ok(normal.some((r) => r.id === "r1"))
  assert.equal(normal.some((r) => r.id === "c1"), false)
  assert.equal(normal.find((r) => r.kind === "project" && r.id === "p1").expanded, true)
})

test("project summaries support created, last used and alphabetical sorting", () => {
  const projects = [
    { id: "a", canonical: "C:/work/zeta", name: "Zeta", time: { created: 100, active: 100 } },
    { id: "b", canonical: "C:/work/alpha", name: "", time: { created: 300, active: 500 } },
    { id: "c", canonical: "C:/work/beta", name: "Beta", time: { created: 200, active: 900 } },
  ]
  const sessions = [
    { id: "sa", projectID: "a", title: "A", time: { created: 1, updated: 10 } },
    { id: "sb", projectID: "b", title: "B", time: { created: 2, updated: 20 } },
    { id: "sc", projectID: "c", title: "C", time: { created: 3, updated: 30 } },
  ]
  const st = state.defaultState()
  const ids = (sort) => tree.projectSummaries(projects, sessions, st, "all", { sort }).map((item) => item.id)
  assert.deepEqual(ids("used"), ["c", "b", "a"])
  assert.deepEqual(ids("created"), ["b", "c", "a"])
  assert.deepEqual(ids("alpha"), ["b", "c", "a"])
  const rows = tree.flattenHub(projects, sessions, st, { filter: "all", projectSort: "alpha" })
  assert.deepEqual(rows.filter((row) => row.kind === "project").map((row) => row.id), ["b", "c", "a"])
})

test("project sort also orders root sessions inside a project", () => {
  const projects = [{ id: "p", canonical: "C:/work/p", name: "P", time: { created: 1, active: 1 } }]
  const sessions = [
    { id: "a", projectID: "p", title: "Beta task", time: { created: 300, updated: 200 } },
    { id: "b", projectID: "p", title: "Alpha task", time: { created: 100, updated: 500 } },
    { id: "c", projectID: "p", title: "Gamma task", time: { created: 200, updated: 600 } },
  ]
  const st = state.defaultState()
  const order = (projectSort) =>
    tree
      .flattenHub(projects, sessions, st, { filter: "all", projectSort })
      .filter((row) => row.kind === "session")
      .map((row) => row.id)
  assert.deepEqual(order("alpha"), ["b", "a", "c"])
  assert.deepEqual(order("created"), ["a", "c", "b"])
  assert.deepEqual(order("used"), ["c", "b", "a"])
})
