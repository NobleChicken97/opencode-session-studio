"use strict"

const { sessionPrefs, projectPrefs } = require("./state.js")

const UNGROUPED_ID = "__ungrouped"
const FILTERS = ["all", "pinned", "archived", "hidden"]

function basename(path) {
  if (typeof path !== "string") return ""
  const parts = path.replace(/\\/g, "/").split("/").filter(Boolean)
  return parts.length > 0 ? parts[parts.length - 1] : ""
}

function projectName(project) {
  if (!project) return "Untitled project"
  const name = typeof project.name === "string" ? project.name.trim() : ""
  if (name) return name
  return basename(project.canonical) || "Untitled project"
}

function sessionUpdated(session) {
  const time = session && session.time ? session.time : {}
  return Number(time.updated || time.created || 0)
}

function sessionCreated(session) {
  const time = session && session.time ? session.time : {}
  return Number(time.created || time.updated || 0)
}

function sessionArchived(session) {
  return Boolean(session && session.time && Number(session.time.archived) > 0)
}

/** working | failed | interrupted | succeeded | unknown */
function sessionStatus(session) {
  if (!session) return "unknown"
  const time = session.time || {}
  const busyAt = Number(time.busy || 0)
  const idleAt = Number(time.idle || 0)
  // time.busy is a timestamp (not a boolean); a later idle timestamp means the turn ended.
  if (busyAt > 0 && (idleAt === 0 || busyAt > idleAt)) return "working"
  const outcome = session.outcome
  if (typeof outcome === "string" && ["failed", "interrupted", "succeeded"].includes(outcome)) return outcome
  if (outcome && typeof outcome === "object" && typeof outcome.type === "string") {
    if (["failed", "interrupted", "succeeded"].includes(outcome.type)) return outcome.type
  }
  return "unknown"
}

/** Path heuristic for temp/test workspaces created under a temp directory. */
function isTempProject(project) {
  const raw = project && typeof project.canonical === "string" ? project.canonical : ""
  if (!raw) return false
  const normalized = raw.replace(/\\/g, "/").toLowerCase()
  return /(?:^|\/)(?:temp|tmp)(?:\/|$)/.test(normalized)
}

function safeQuery(query) {
  return typeof query === "string" ? query.trim().toLowerCase() : ""
}

function toSet(value) {
  if (value instanceof Set) return value
  if (Array.isArray(value)) return new Set(value)
  return new Set()
}

function projectSearchText(project) {
  return `${projectName(project)} ${project.canonical || ""} ${project.id || ""}`.toLowerCase()
}

function sessionSearchText(session) {
  return `${session.title || ""} ${session.agent || ""} ${(session.location && session.location.directory) || ""}`.toLowerCase()
}

function modeMatcher(filter, state) {
  if (filter === "pinned") return (session) => sessionPrefs(state, session.id).pinned
  if (filter === "archived") return (session) => sessionArchived(session)
  if (filter === "hidden") return (session) => sessionPrefs(state, session.id).hidden
  return (session) => !sessionArchived(session) && !sessionPrefs(state, session.id).hidden
}

function indexSessions(sessions) {
  const byId = new Map()
  const childrenByParent = new Map()
  const roots = []
  for (const session of sessions || []) {
    if (!session || !session.id) continue
    byId.set(session.id, session)
  }
  for (const session of byId.values()) {
    const parentID = session.parentID
    if (parentID && byId.has(parentID)) {
      if (!childrenByParent.has(parentID)) childrenByParent.set(parentID, [])
      childrenByParent.get(parentID).push(session)
    } else {
      roots.push(session)
    }
  }
  for (const list of childrenByParent.values()) {
    list.sort((a, b) => sessionCreated(a) - sessionCreated(b) || String(a.id).localeCompare(String(b.id)))
  }
  return { byId, childrenByParent, roots }
}

function buildProjectNodes(projects, sessions) {
  const nodes = []
  const seen = new Set()
  for (const project of projects || []) {
    if (!project || !project.id || seen.has(project.id)) continue
    seen.add(project.id)
    nodes.push(project)
  }
  const hasUngrouped = (sessions || []).some((session) => session && (!session.projectID || !seen.has(session.projectID)))
  if (hasUngrouped) {
    nodes.push({ id: UNGROUPED_ID, canonical: "", name: "Ungrouped", time: {} })
  }
  return nodes
}

/** Projects for the left navigation column, with counts and recent activity order. */
function projectSummaries(projects, sessions, state, filter, options) {
  const scope = options && options.scope === "active" ? "active" : "all"
  const sort = options && options.sort === "alpha" ? "alpha" : options && options.sort === "created" ? "created" : "used"
  const { byId, childrenByParent, roots } = indexSessions(sessions)
  const rootByProject = new Map()
  const totalByProject = new Map()
  const recentByProject = new Map()
  const knownProjects = new Set((projects || []).map((project) => project && project.id).filter(Boolean))

  for (const session of roots) {
    const projectID = session.projectID && knownProjects.has(session.projectID) ? session.projectID : UNGROUPED_ID
    if (!rootByProject.has(projectID)) rootByProject.set(projectID, 0)
    rootByProject.set(projectID, rootByProject.get(projectID) + 1)
  }
  for (const session of byId.values()) {
    const projectID = session.projectID && knownProjects.has(session.projectID) ? session.projectID : UNGROUPED_ID
    if (!totalByProject.has(projectID)) totalByProject.set(projectID, 0)
    totalByProject.set(projectID, totalByProject.get(projectID) + 1)
    const stamp = sessionUpdated(session)
    if (!recentByProject.has(projectID) || stamp > recentByProject.get(projectID)) recentByProject.set(projectID, stamp)
  }

  const items = []
  const hiddenSessionsByProject = new Set()
  for (const session of byId.values()) {
    const projectID = session.projectID && knownProjects.has(session.projectID) ? session.projectID : UNGROUPED_ID
    if (sessionPrefs(state, session.id).hidden) hiddenSessionsByProject.add(projectID)
  }
  for (const project of buildProjectNodes(projects, sessions)) {
    const prefs = projectPrefs(state, project.id)
    const include = filter === "hidden" ? prefs.hidden || hiddenSessionsByProject.has(project.id) : !prefs.hidden
    if (!include) continue
    const active = Number(project.time && project.time.active) || 0
    const created = Number(project.time && project.time.created) || 0
    const archived = Boolean(project.time && Number(project.time.archived) > 0)
    const rootCount = rootByProject.get(project.id) || 0
    if (scope === "active" && (archived || rootCount === 0)) continue
    items.push({
      id: project.id,
      project,
      name: projectName(project),
      icon: prefs.icon || "",
      color: prefs.color || "",
      hidden: prefs.hidden,
      archived,
      empty: rootCount === 0,
      temp: isTempProject(project),
      rootCount,
      totalCount: totalByProject.get(project.id) || 0,
      created,
      // Session activity only: renaming or applying an icon must not move a project in "Last used".
      mostRecent: recentByProject.get(project.id) || active || created || 0,
      folder: basename(project.canonical || ""),
    })
  }
  items.sort((a, b) => {
    if (sort === "alpha") {
      const byName = a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
      return byName || a.folder.localeCompare(b.folder, undefined, { sensitivity: "base" }) || a.id.localeCompare(b.id)
    }
    if (sort === "created") {
      return (
        b.created - a.created ||
        b.mostRecent - a.mostRecent ||
        a.folder.localeCompare(b.folder, undefined, { sensitivity: "base" }) ||
        a.id.localeCompare(b.id)
      )
    }
    return (
      b.mostRecent - a.mostRecent ||
      a.folder.localeCompare(b.folder, undefined, { sensitivity: "base" }) ||
      a.id.localeCompare(b.id)
    )
  })
  return items
}

/**
 * Flatten projects -> root sessions -> subagent sessions into rows for rendering.
 * view: { filter, query, selectedProjectId, collapsedProjects, collapsedSessions }
 */
function flattenHub(projects, sessions, state, view) {
  const options = view || {}
  const filter = FILTERS.includes(options.filter) ? options.filter : "all"
  const query = safeQuery(options.query)
  // Search and non-All filters expand branches by default; callers can pass explicit
  // auto-collapse overrides so the chevron still collapses/expands rows in those views.
  const autoExpand = query !== "" || filter !== "all"
  const autoCollapsedProjects = toSet(options.autoCollapsedProjects)
  const autoCollapsedSessions = toSet(options.autoCollapsedSessions)
  const collapsedProjects = toSet(options.collapsedProjects)
  const collapsedSessions = toSet(options.collapsedSessions)
  const projectScope = options.projectScope === "active" ? "active" : "all"
  const projectSort = options.projectSort === "alpha" ? "alpha" : options.projectSort === "created" ? "created" : "used"
  const childLimitRaw = Number(options.defaultChildLimit)
  const defaultChildLimit = Number.isFinite(childLimitRaw) && childLimitRaw > 0 ? Math.floor(childLimitRaw) : 0
  const childLimits = options.childLimits && typeof options.childLimits === "object" ? options.childLimits : {}
  const { byId, childrenByParent, roots } = indexSessions(sessions)
  const modeOk = modeMatcher(filter, state)
  const projectsById = new Map()
  for (const project of buildProjectNodes(projects, sessions)) projectsById.set(project.id, project)
  const knownProjects = new Set((projects || []).map((project) => project && project.id).filter(Boolean))

  const summaries = projectSummaries(projects, sessions, state, filter, {
    scope: projectScope,
    sort: options.projectSort,
  })
  // A selected project that is not listed under the active filter (hidden project in "all",
  // for example) is ignored so the normal filtered list shows instead of an empty view.
  const summaryIds = new Set(summaries.map((item) => item.id))
  const requestedProjectId = options.selectedProjectId || null
  const selectedProjectId = requestedProjectId && summaryIds.has(requestedProjectId) ? requestedProjectId : null
  // Raw totals per project (all sessions, regardless of filter or archive/hidden state).
  const rootTotals = new Map()
  const subagentTotals = new Map()
  for (const session of byId.values()) {
    const projectID = session.projectID && knownProjects.has(session.projectID) ? session.projectID : UNGROUPED_ID
    const totals = session.parentID ? subagentTotals : rootTotals
    totals.set(projectID, (totals.get(projectID) || 0) + 1)
  }
  let order
  if (selectedProjectId) {
    const project = projectsById.get(selectedProjectId)
    order = project ? [project] : []
  } else {
    order = summaries.map((item) => projectsById.get(item.id)).filter(Boolean)
  }

  function buildNode(session, projectHit) {
    const childNodes = []
    for (const child of childrenByParent.get(session.id) || []) {
      const node = buildNode(child, projectHit)
      if (node) childNodes.push(node)
    }
    const selfVisible = modeOk(session) && (!query || projectHit || sessionSearchText(session).includes(query))
    if (!selfVisible && childNodes.length === 0) return null
    return {
      session,
      selfVisible,
      childNodes,
      childCount: childNodes.length,
      subtreeTotal: childNodes.reduce((sum, child) => sum + 1 + child.subtreeTotal, 0),
    }
  }

  function emitNode(node, depth, expandedParent) {
    if (!expandedParent) return
    const session = node.session
    const prefs = sessionPrefs(state, session.id)
    const hasChildren = node.childNodes.length > 0
    const collapsed = autoExpand ? autoCollapsedSessions.has(session.id) : collapsedSessions.has(session.id)
    const expanded = hasChildren && !collapsed
    const childAgents = []
    const childOutcomes = { working: 0, failed: 0, interrupted: 0, succeeded: 0, unknown: 0 }
    if (hasChildren) {
      const counts = new Map()
      for (const child of node.childNodes) {
        const childSession = child.session
        const agent = typeof childSession.agent === "string" && childSession.agent.trim() ? childSession.agent.trim() : "subagent"
        counts.set(agent, (counts.get(agent) || 0) + 1)
        const status = sessionStatus(childSession)
        childOutcomes[status] = (childOutcomes[status] || 0) + 1
      }
      for (const [agent, count] of counts) childAgents.push({ agent, count })
      childAgents.sort((a, b) => b.count - a.count || a.agent.localeCompare(b.agent))
    }
    const configuredLimit = Number(childLimits[session.id])
    const limit =
      Number.isFinite(configuredLimit) && configuredLimit > 0
        ? Math.floor(configuredLimit)
        : defaultChildLimit
    const shownNodes = expanded ? (limit > 0 ? node.childNodes.slice(0, limit) : node.childNodes) : []
    const hiddenChildCount = expanded ? node.childNodes.length - shownNodes.length : 0
    rows.push({
      kind: "session",
      id: session.id,
      session,
      depth,
      title: typeof session.title === "string" && session.title.trim() ? session.title.trim() : "Untitled session",
      icon: prefs.icon || "",
      color: prefs.color || "",
      pinned: prefs.pinned,
      hidden: prefs.hidden,
      archived: sessionArchived(session),
      outcome: typeof session.outcome === "string" ? session.outcome : "",
      status: sessionStatus(session),
      context: !node.selfVisible,
      busy: sessionStatus(session) === "working",
      created: sessionCreated(session),
      updated: sessionUpdated(session),
      // Visible children drive the chevron; hasAnyChildren is the raw tree for delete warnings.
      hasChildren,
      hasAnyChildren: childrenByParent.has(session.id),
      expanded,
      childCount: node.childCount,
      childAgents,
      childOutcomes,
      hiddenChildCount,
    })
    if (expanded) {
      for (const child of shownNodes) emitNode(child, depth + 1, true)
      if (hiddenChildCount > 0) {
        rows.push({
          kind: "more-children",
          id: `more:${session.id}`,
          parentId: session.id,
          depth: depth + 1,
          hiddenCount: hiddenChildCount,
          shownCount: shownNodes.length,
          totalCount: node.childNodes.length,
        })
      }
    }
  }

  const rows = []
  for (const project of order) {
    const projectId = project.id
    const prefs = projectPrefs(state, projectId)
    if (prefs.hidden && filter !== "hidden" && !selectedProjectId) continue
    const projectHit = query !== "" && projectSearchText(project).includes(query)
    const projectRoots = roots
      .filter((session) => {
        if (!session.projectID || !knownProjects.has(session.projectID)) return projectId === UNGROUPED_ID
        return session.projectID === projectId
      })
      .sort((a, b) => {
        const pinDiff = Number(Boolean(sessionPrefs(state, b.id).pinned)) - Number(Boolean(sessionPrefs(state, a.id).pinned))
        if (pinDiff !== 0) return pinDiff
        if (projectSort === "alpha") {
          const byTitle = String(a.title || "").localeCompare(String(b.title || ""), undefined, { sensitivity: "base" })
          return byTitle || String(a.id).localeCompare(String(b.id))
        }
        if (projectSort === "created") {
          return sessionCreated(b) - sessionCreated(a) || sessionUpdated(b) - sessionUpdated(a) || String(a.id).localeCompare(String(b.id))
        }
        return sessionUpdated(b) - sessionUpdated(a) || String(a.id).localeCompare(String(b.id))
      })

    const topNodes = []
    for (const root of projectRoots) {
      const node = buildNode(root, projectHit)
      if (node) topNodes.push(node)
    }
    const hiddenProjectRow = filter === "hidden" && prefs.hidden && (!query || projectHit)
    if (topNodes.length === 0 && !hiddenProjectRow && !(query !== "" && projectHit && selectedProjectId)) continue

    const allRootCount = rootTotals.get(projectId) || 0
    const subagentCount = subagentTotals.get(projectId) || 0
    const projectCollapsed = autoExpand ? autoCollapsedProjects.has(projectId) : collapsedProjects.has(projectId)
    const expanded = !projectCollapsed
    rows.push({
      kind: "project",
      id: projectId,
      project,
      depth: 0,
      name: projectName(project),
      icon: prefs.icon || "",
      color: prefs.color || "",
      hidden: prefs.hidden,
      archived: Boolean(project.time && Number(project.time.archived) > 0),
      temp: isTempProject(project),
      empty: allRootCount === 0,
      expanded,
      // Visible top-level nodes (kept for existing callers/tests); totals below are raw counts.
      rootCount: topNodes.length,
      sessionCount: allRootCount + subagentCount,
      allRootCount,
      subagentCount,
      canonical: project.canonical || "",
    })
    if (expanded) {
      for (const node of topNodes) emitNode(node, 1, true)
    }
  }
  return rows
}

/** Session ids that have at least one child session present in the list. */
function branchParentIds(sessions) {
  const ids = new Set()
  for (const session of sessions || []) {
    if (session && session.id) ids.add(session.id)
  }
  const parents = new Set()
  for (const session of sessions || []) {
    if (session && session.parentID && ids.has(session.parentID)) parents.add(session.parentID)
  }
  return parents
}

/**
 * Collapse every session branch the first time it is seen: parent ids not yet in `seen` are
 * added to `collapsed` and to `seen`. Later calls leave user expansions alone, so subagent
 * branches start collapsed once while reloads keep whatever the user opened.
 */
function collapseBranchesOnce(sessions, collapsed, seen) {
  const collapsedSet = collapsed instanceof Set ? collapsed : new Set()
  const seenSet = seen instanceof Set ? seen : new Set()
  for (const id of branchParentIds(sessions)) {
    if (seenSet.has(id)) continue
    seenSet.add(id)
    collapsedSet.add(id)
  }
  return collapsedSet
}

/** Ids of every descendant session under sessionId, from the raw (unfiltered) session list. */
function descendantIds(sessions, sessionId) {
  if (!sessionId) return []
  const childrenByParent = new Map()
  for (const session of sessions || []) {
    if (!session || !session.id || !session.parentID) continue
    if (!childrenByParent.has(session.parentID)) childrenByParent.set(session.parentID, [])
    childrenByParent.get(session.parentID).push(session.id)
  }
  const out = []
  const seen = new Set([sessionId])
  const stack = [sessionId]
  while (stack.length > 0) {
    const current = stack.pop()
    for (const child of childrenByParent.get(current) || []) {
      if (seen.has(child)) continue
      seen.add(child)
      out.push(child)
      stack.push(child)
    }
  }
  return out
}

module.exports = {
  UNGROUPED_ID,
  FILTERS,
  basename,
  projectName,
  sessionArchived,
  sessionStatus,
  isTempProject,
  sessionCreated,
  sessionUpdated,
  projectSummaries,
  flattenHub,
  branchParentIds,
  collapseBranchesOnce,
  descendantIds,
}
