// Session Studio for OpenCode Desktop - window half (GUI plugin, contract 1.22).
// A hub for projects, root sessions and their subagents, plus icons and naming.

const plugin = require("@opencode/plugin")
const ui = require("@opencode/ui")

const stateLib = require("./state.js")
const treeLib = require("./tree.js")
const formatLib = require("./format.js")
const statusLib = require("./status.js")
const art = require("./icon-art.js")

const DIALOG_ID = "hub"
const PICKER_ID = "icon-picker"
const DEFAULT_COLOR = "#6366f1"
const RELOAD_DEBOUNCE_MS = 800
const STALE_MS = 15000
// Server events (OpenAPI Event.Type) that can change the hub's rows. Streaming, execution,
// usage and message events fire often while an agent works and must not trigger reloads.
const RELOAD_SESSION_EVENTS = Object.freeze([
  "session.created",
  "session.renamed",
  "session.archived",
  "session.unarchived",
  "session.deleted",
  "session.moved",
  "session.metadata.updated",
  "session.forked",
])

const COLORS = Object.freeze([
  { name: "Red", hex: "#ef4444" },
  { name: "Orange", hex: "#f97316" },
  { name: "Amber", hex: "#f59e0b" },
  { name: "Yellow", hex: "#eab308" },
  { name: "Lime", hex: "#84cc16" },
  { name: "Green", hex: "#22c55e" },
  { name: "Emerald", hex: "#10b981" },
  { name: "Teal", hex: "#14b8a6" },
  { name: "Cyan", hex: "#06b6d4" },
  { name: "Sky", hex: "#0ea5e9" },
  { name: "Blue", hex: "#3b82f6" },
  { name: "Indigo", hex: "#6366f1" },
  { name: "Violet", hex: "#8b5cf6" },
  { name: "Purple", hex: "#a855f7" },
  { name: "Fuchsia", hex: "#d946ef" },
  { name: "Pink", hex: "#ec4899" },
  { name: "Rose", hex: "#f43f5e" },
  { name: "Brown", hex: "#92400e" },
  { name: "Slate", hex: "#64748b" },
  { name: "Graphite", hex: "#374151" },
])

const PICK_ICONS = Object.freeze([
  "terminal",
  "code",
  "bug",
  "rocket",
  "flask-conical",
  "book-open",
  "bot",
  "sparkles",
  "database",
  "server",
  "globe",
  "shield",
  "chart-column",
  "wrench",
  "lightbulb",
  "compass",
  "target",
  "layers",
  "boxes",
  "package",
  "tag",
  "clock",
  "link",
  "mail",
  "message-square",
  "user",
  "file-text",
  "git-branch",
  "briefcase",
  "graduation-cap",
  "brain",
  "camera",
  "music",
  "cloud",
  "cpu",
  "inbox",
  "home",
  "banknote",
  "trophy",
  "cloud-sun",
  "library",
  "network",
  "test-tube",
  "microscope",
  "puzzle",
  "folder",
  "folder-open",
  "search",
  "layout-grid",
  "palette",
  "pin",
  "pencil",
])

const STYLE = Object.freeze({
  title: Object.freeze({ size: 13, weight: "medium", lineHeight: 17, color: "text-strong", truncate: true, shrink: true, minW: 0 }),
  titleWeak: Object.freeze({ size: 13, weight: "regular", lineHeight: 17, color: "text-weak", truncate: true, shrink: true, minW: 0 }),
  meta: Object.freeze({ size: 11, weight: "regular", lineHeight: 14, color: "text-faint", truncate: true, shrink: true, minW: 0 }),
  section: Object.freeze({ size: 11, weight: "medium", lineHeight: 14, color: "text-faint" }),
  body: Object.freeze({ size: 12, weight: "regular", lineHeight: 16, color: "text-base", wrap: true, w: "full" }),
  error: Object.freeze({ size: 12, weight: "medium", lineHeight: 16, color: "status-danger", wrap: true, w: "full" }),
  hint: Object.freeze({ size: 11, weight: "regular", lineHeight: 15, color: "text-faint" }),
  projectName: Object.freeze({ size: 13, weight: "semibold", lineHeight: 17, color: "text-strong", truncate: true, shrink: true, minW: 0 }),
})

function iconNode(name, size, color, help) {
  const props = size ? { size } : {}
  if (color) props.color = color
  const icon = ui.icon(`session-studio:${name}`, props)
  if (!help) return icon
  // The host ignores `help` on ui.icon, so wrap the icon in a sized layout box for the tooltip.
  const boxSize = size || 16
  return ui.box({ w: boxSize, h: boxSize, align: "center", justify: "center", shrink: false, help }, [icon])
}

function toast(Toast, title, description, variant) {
  if (!Toast) return
  try {
    Toast.Show({ title, description, variant: variant || "default", duration: 4 })
  } catch {
    // Toasts are optional.
  }
}

function setup(ctx) {
  const Store = ctx.GetService("Store")
  const Server = ctx.GetService("Server")
  const Sessions = ctx.GetService("Sessions")
  const Dialog = ctx.GetService("Dialog")
  const Tabs = ctx.GetService("Tabs")
  const Theme = ctx.GetService("Theme")

  let Toast = null
  try {
    Toast = ctx.GetService("Toast")
  } catch {
    Toast = null
  }

  const stateStore = Store.Value("state", stateLib.defaultState())
  const initial = stateLib.normalizeState(stateStore.Get())
  if (JSON.stringify(initial) !== JSON.stringify(stateStore.Get())) stateStore.Set(initial)
  const searchEditor = ctx.CreateEditor("")

  const data = { projects: [], sessions: [], loadedAt: 0, loading: false, error: "" }
  const uiState = {
    filter: "all",
    selectedProject: null,
    collapsedProjects: new Set(),
    collapsedSessions: new Set(),
    // Collapse toggles made while a search or non-All filter view is active (those views
    // auto-expand by default). Cleared whenever the search text or filter changes.
    autoCollapsedProjects: new Set(),
    autoCollapsedSessions: new Set(),
    suggesting: new Set(),
    projectScope: "active",
    projectSort: "used",
    childLimits: {},
    tick: 0,
    open: false,
  }
  let owned = {}
  let hubHandle = null
  let pickerHandle = null
  let picker = null
  // True while the picker took over the modal from an open hub; closing the picker reopens it.
  let pickerReturnToHub = false
  let reloadTimer = null
  // Session ids that have subagent children and were already auto-collapsed once. Kept out of
  // uiState so a user's expansion survives reloads; only the first sight of a branch collapses it.
  const seenBranchIds = new Set()

  // ---------------------------------------------------------------------------
  // State and native ownership
  // ---------------------------------------------------------------------------

  function state() {
    return stateLib.normalizeState(stateStore.Get())
  }

  // Native project icon.override badges are matched back to icon-pack names so the hub stays
  // in sync with PATCH /api/project even when local Store prefs are missing or stale.
  const projectIconHints = new Map()
  const badgeMatchCache = new Map()
  function matchBadgeIcon(url, color) {
    if (!url || !color) return ""
    const key = `${color}|${url}`
    if (badgeMatchCache.has(key)) return badgeMatchCache.get(key)
    let found = ""
    for (const name of art.iconNames()) {
      if (art.badgeDataUrl(name, color) === url) {
        found = name
        break
      }
    }
    badgeMatchCache.set(key, found)
    return found
  }
  function refreshProjectIconHints() {
    projectIconHints.clear()
    for (const project of data.projects) {
      if (!project || !project.id) continue
      const icon = project.icon || {}
      const url = icon.override || icon.url || ""
      const color = typeof icon.color === "string" ? icon.color.toLowerCase() : ""
      if (!url || !color) continue
      const name = matchBadgeIcon(url, color)
      if (name) projectIconHints.set(project.id, { icon: name, color })
    }
  }
  /** State for rendering: overlay server project icon names/colors onto local project prefs. */
  function renderState() {
    const base = state()
    if (projectIconHints.size === 0) return base
    const projects = { ...base.projects }
    for (const [id, hint] of projectIconHints) {
      const current = projects[id] || { icon: "", color: "", pinned: false, hidden: false }
      if (current.icon === hint.icon && current.color === hint.color) continue
      projects[id] = { ...current, icon: hint.icon, color: hint.color }
    }
    return { ...base, projects }
  }

  function updateState(builder) {
    const next = builder(state())
    stateStore.Set(next)
  }

  let applyingOwnership = false

  /** Session ids the app already holds, without fetching the session API. */
  function knownSessionIds() {
    const known = new Set()
    for (const session of data.sessions) {
      if (session && session.id) known.add(session.id)
    }
    try {
      for (const session of Sessions.List({ server: "*" }) || []) {
        if (session && session.id) known.add(session.id)
      }
    } catch {
      // Sessions.List is optional or cannot list every server; Sessions.Get stays the fallback.
    }
    try {
      for (const session of Sessions.Open() || []) {
        if (session && session.id) known.add(session.id)
      }
    } catch {
      // Open tabs are optional.
    }
    return known
  }

  /** Apply saved pin/hidden/icon ownership to native rows. Best-effort, never throws. */
  function applyOwnership() {
    if (applyingOwnership) return
    applyingOwnership = true
    try {
      const desired = stateLib.desiredOwnership(state())
      const known = knownSessionIds()
      for (const id of Object.keys(desired)) {
        if (known.has(id)) continue
        let live = null
        try {
          live = Sessions.Get(id)
        } catch {
          live = null
        }
        if (!live) delete desired[id]
      }
      const diff = stateLib.diffOwnership(desired, owned)
      for (const id of diff.clear) {
        try {
          Sessions.SetOwner(id, null)
        } catch {
          // The session may be gone.
        }
      }
      for (const item of diff.set) {
        try {
          Sessions.SetOwner(item.id, item.spec)
        } catch {
          // Ownership is an enhancement; never block the hub.
        }
      }
      owned = diff.next
    } catch {
      // Ownership is an enhancement; never break startup or the hub.
    } finally {
      applyingOwnership = false
    }
  }

  // ---------------------------------------------------------------------------
  // Data loading
  // ---------------------------------------------------------------------------

  let loadSeq = 0

  async function fetchAllSessions() {
    const collected = []
    let cursor = null
    let next = null
    for (let page = 0; page < 40; page += 1) {
      const query = cursor
        ? `/api/session?limit=200&order=desc&cursor=${encodeURIComponent(cursor)}`
        : "/api/session?limit=200&order=desc"
      const res = await Server.RequestAsync("GET", query)
      if (!res || !res.ok) throw new Error((res && res.error) || `HTTP ${(res && res.status) || 0}`)
      const body = res.json
      const items = body && Array.isArray(body.data) ? body.data : Array.isArray(body) ? body : []
      for (const item of items) collected.push(item)
      next = body && body.cursor && typeof body.cursor.next === "string" ? body.cursor.next : null
      if (!next) break
      cursor = next
    }
    return { items: collected, complete: !next }
  }

  /** Drop saved preferences for sessions that no longer exist (e.g. subagents deleted natively). */
  function pruneOrphanSessionPrefs(sessions) {
    const current = state()
    // Include sessions on every connected server, not only the active server this fetch covers.
    const known = knownSessionIds()
    for (const session of sessions) {
      if (session && session.id) known.add(session.id)
    }
    const isLive = (id) => {
      try {
        return Boolean(Sessions.Get(id))
      } catch {
        return false
      }
    }
    const orphans = Object.keys(current.sessions).filter((id) => !known.has(id) && !isLive(id))
    if (orphans.length === 0) return
    updateState((base) => {
      let next = base
      for (const id of orphans) {
        next = stateLib.withSessionPrefs(next, id, { icon: "", color: "", pinned: false, hidden: false })
      }
      return next
    })
    applyOwnership()
  }

  async function fetchAllProjects() {
    const res = await Server.RequestAsync("GET", "/api/project?archived=true")
    if (!res || !res.ok) throw new Error((res && res.error) || `HTTP ${(res && res.status) || 0}`)
    const body = res.json
    if (Array.isArray(body)) return body
    if (body && Array.isArray(body.data)) return body.data
    return []
  }

  function refreshNow() {
    uiState.tick += 1
    try {
      if (hubHandle) hubHandle.Refresh()
    } catch {
      // The dialog is closed.
    }
    try {
      if (pickerHandle) pickerHandle.Refresh()
    } catch {
      // The picker is closed.
    }
  }

  // Error reasons for failed/interrupted tooltips, keyed by session id. `key` is
  // `${status}:${updated}` so unchanged sessions are not refetched on every reload.
  const errorDetails = new Map()

  async function fetchErrorReason(sessionId) {
    const res = await Server.RequestAsync("GET", `/api/session/${encodeURIComponent(sessionId)}/message?limit=200`)
    if (!res || !res.ok) throw new Error((res && res.error) || `HTTP ${(res && res.status) || 0}`)
    return statusLib.extractErrorReason(res.json)
  }

  /** Prefetch failure reasons for failed/interrupted sessions in parallel. Never throws. */
  function syncErrorDetails(sessions, seq) {
    const desired = new Map()
    for (const session of sessions) {
      if (!session || !session.id) continue
      const status = treeLib.sessionStatus(session)
      if (status !== "failed" && status !== "interrupted") continue
      desired.set(session.id, { status, key: `${status}:${treeLib.sessionUpdated(session)}` })
    }
    for (const id of Array.from(errorDetails.keys())) {
      const want = desired.get(id)
      const entry = errorDetails.get(id)
      if (!want || !entry || entry.key !== want.key) {
        errorDetails.delete(id)
        continue
      }
      // The same still-active session was seen by a newer load; let its in-flight fetch refresh.
      entry.seq = seq
    }
    for (const [id, want] of desired) {
      if (errorDetails.has(id)) continue
      const entry = { key: want.key, status: want.status, loading: true, reason: "", seq }
      errorDetails.set(id, entry)
      let request
      try {
        request = fetchErrorReason(id)
      } catch {
        entry.loading = false
        continue
      }
      void request.then(
        (reason) => {
          // Ignore responses for entries pruned or replaced by a newer load/status.
          if (errorDetails.get(id) !== entry) return
          entry.reason = reason
          entry.loading = false
          if (entry.seq === loadSeq) refreshNow()
        },
        () => {
          if (errorDetails.get(id) !== entry) return
          // Leave the reason empty so the tooltip falls back to the generic explanation. The
          // entry stays cached so a failing endpoint is not retried on every reload.
          entry.loading = false
          if (entry.seq === loadSeq) refreshNow()
        },
      )
    }
  }

  async function loadData() {
    const seq = ++loadSeq
    data.loading = true
    data.error = ""
    refreshNow()
    try {
      const [projects, sessionResult] = await Promise.all([fetchAllProjects(), fetchAllSessions()])
      if (seq !== loadSeq) return
      const sessions = sessionResult.items
      data.projects = projects
      data.sessions = sessions
      refreshProjectIconHints()
      treeLib.collapseBranchesOnce(data.sessions, uiState.collapsedSessions, seenBranchIds)
      if (sessionResult.complete) pruneOrphanSessionPrefs(data.sessions)
      data.loadedAt = Date.now()
      applyOwnership()
      syncErrorDetails(data.sessions, seq)
    } catch (error) {
      if (seq !== loadSeq) return
      data.error = error && error.message ? error.message : String(error)
    } finally {
      if (seq === loadSeq) {
        data.loading = false
        refreshNow()
      }
    }
  }

  function clearReloadTimer() {
    if (!reloadTimer) return
    try {
      task.cancel(reloadTimer)
    } catch {
      // Already done.
    }
    reloadTimer = null
  }

  function hubVisible() {
    if (!uiState.open) return false
    try {
      return Dialog.IsOpen(DIALOG_ID)
    } catch {
      return true
    }
  }

  function isDialogOpen(id) {
    try {
      return Boolean(Dialog.IsOpen(id))
    } catch {
      return false
    }
  }

  function scheduleReload(ms) {
    // Debounce: every new event restarts the timer. Never load while the hub is closed (the
    // picker taking over the modal counts as closed; the hub dialog is gone then).
    clearReloadTimer()
    if (!hubVisible()) return
    const delayMs = Math.max(0, ms == null ? RELOAD_DEBOUNCE_MS : ms)
    // task.delay takes seconds, not milliseconds.
    reloadTimer = task.delay(delayMs / 1000, () => {
      reloadTimer = null
      if (hubVisible()) void loadData()
    })
  }

  /** A lifecycle event arrived: debounce a reload when the hub shows, else mark data stale. */
  function handleDataEvent() {
    if (hubVisible()) {
      scheduleReload()
      return
    }
    clearReloadTimer()
    // Force openHub to reload even if the previous load is less than STALE_MS old.
    data.loadedAt = 0
  }

  async function mutate(method, path, body) {
    const res = await Server.RequestAsync(method, path, body || undefined)
    if (!res || !res.ok) {
      const message = (res && (res.error || (res.json && (res.json.message || res.json.error)))) || `HTTP ${(res && res.status) || 0}`
      throw new Error(message)
    }
    return res
  }

  async function showError(prefix, error) {
    const detail = error && error.message ? error.message : String(error)
    const message = `${prefix}: ${detail}`
    try {
      await Dialog.AlertAsync({ title: "Session Studio", body: message })
    } catch {
      toast(Toast, "Session Studio", message, "error")
    }
  }

  // ---------------------------------------------------------------------------
  // Actions
  // ---------------------------------------------------------------------------

  function openHub() {
    pickerReturnToHub = false
    picker = null
    uiState.open = true
    applyOwnership()
    Dialog.Open(DIALOG_ID)
    refreshNow()
    if (!data.loadedAt || Date.now() - data.loadedAt > STALE_MS || data.sessions.length === 0) void loadData()
  }

  function openSession(sessionId) {
    try {
      Tabs.Open({ sessionId, focus: true })
    } catch (error) {
      void showError("Could not open session", error)
    }
  }

  async function renameSession(sessionId, currentTitle) {
    const next = await Dialog.PromptAsync({
      title: "Rename session",
      body: "Give this session a short, descriptive title (2 to 7 words).",
      initial: currentTitle || "",
      placeholder: "e.g. Fix Stripe webhook retries",
      confirmLabel: "Rename",
      cancelLabel: "Cancel",
    })
    if (next == null) return
    const title = String(next).replace(/\s+/g, " ").trim()
    if (!title || title === currentTitle) return
    try {
      await mutate("PATCH", `/api/session/${encodeURIComponent(sessionId)}`, { title })
      toast(Toast, "Renamed", title, "success")
      await loadData()
    } catch (error) {
      await showError("Could not rename session", error)
    }
  }

  async function renameProject(projectId, currentName) {
    const next = await Dialog.PromptAsync({
      title: "Rename project",
      body: "This changes the project's display name. The folder on disk is not touched.",
      initial: currentName || "",
      placeholder: "Project name",
      confirmLabel: "Rename",
      cancelLabel: "Cancel",
    })
    if (next == null) return
    const name = String(next).trim()
    if (!name || name === currentName) return
    try {
      await mutate("PATCH", `/api/project/${encodeURIComponent(projectId)}`, { name })
      toast(Toast, "Project renamed", name, "success")
      await loadData()
    } catch (error) {
      await showError("Could not rename project", error)
    }
  }

  async function toggleArchive(sessionId, archived) {
    try {
      await mutate("PATCH", `/api/session/${encodeURIComponent(sessionId)}`, { archived: !archived })
      toast(Toast, archived ? "Session restored" : "Session archived", "", "success")
      await loadData()
    } catch (error) {
      await showError(archived ? "Could not restore session" : "Could not archive session", error)
    }
  }

  async function deleteSession(sessionId, title, childrenHint) {
    const ok = await Dialog.ConfirmAsync({
      title: "Delete session?",
      body:
        `"${title || sessionId}" will be permanently deleted` +
        (childrenHint ? " together with its subagent sessions" : "") +
        ". This cannot be undone.",
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
      destructive: true,
    })
    if (!ok) return
    try {
      await mutate("DELETE", `/api/session/${encodeURIComponent(sessionId)}`)
      // The server removes the session with its subagent tree; drop saved preferences for the
      // session and every descendant from the raw list too.
      const removed = [sessionId, ...treeLib.descendantIds(data.sessions, sessionId)]
      for (const id of removed) uiState.collapsedSessions.delete(id)
      updateState((current) => {
        let next = current
        for (const id of removed) {
          next = stateLib.withSessionPrefs(next, id, { icon: "", color: "", pinned: false, hidden: false })
        }
        return next
      })
      applyOwnership()
      toast(Toast, "Session deleted", title || sessionId, "success")
      await loadData()
    } catch (error) {
      await showError("Could not delete session", error)
    }
  }

  function togglePin(sessionId) {
    const current = stateLib.sessionPrefs(state(), sessionId)
    updateState((s) => stateLib.withSessionPrefs(s, sessionId, { pinned: !current.pinned }))
    applyOwnership()
    refreshNow()
    toast(Toast, current.pinned ? "Unpinned" : "Pinned", "", "default")
  }

  function toggleHidden(sessionId) {
    const current = stateLib.sessionPrefs(state(), sessionId)
    updateState((s) => stateLib.withSessionPrefs(s, sessionId, { hidden: !current.hidden }))
    applyOwnership()
    refreshNow()
    if (current.hidden) toast(Toast, "Shown in sidebar", "", "default")
    else toast(Toast, "Hidden from sidebar", "Restore it from the Hidden filter in Session Studio.", "default")
  }

  function toggleHideProject(projectId) {
    const current = stateLib.projectPrefs(state(), projectId)
    updateState((s) => stateLib.withProjectPrefs(s, projectId, { hidden: !current.hidden }))
    if (!current.hidden && uiState.selectedProject === projectId) uiState.selectedProject = null
    refreshNow()
    if (current.hidden) toast(Toast, "Project shown", "", "default")
    else toast(Toast, "Project hidden", "Restore it from the Hidden filter in Session Studio.", "default")
  }

  function openPicker(kind, id, name, currentPrefs) {
    // Dialog.Open closes the plugin's other dialog: remember whether the hub was showing so
    // closing the picker can bring the hub back instead of leaving no dialog open.
    pickerReturnToHub = uiState.open || hubVisible()
    picker = {
      kind,
      id,
      name: name || id,
      icon: currentPrefs.icon || "",
      color: currentPrefs.color || DEFAULT_COLOR,
      saving: false,
    }
    Dialog.Open(PICKER_ID)
    refreshNow()
  }

  /** Reopen the hub after the picker closes if the picker was opened from the hub. */
  function returnToHubAfterPicker() {
    if (!pickerReturnToHub) return
    pickerReturnToHub = false
    openHub()
  }

  /** Close the picker on purpose (Close button, after applying or clearing an icon). */
  function closePicker() {
    picker = null
    try {
      Dialog.Close()
    } catch {
      // The host may close it automatically.
    }
    refreshNow()
    returnToHubAfterPicker()
  }

  async function applyPicker(iconName) {
    if (!picker || picker.saving) return
    const chosenIcon = iconName || picker.icon
    if (!chosenIcon) return
    const chosenColor = picker.color || DEFAULT_COLOR
    const activePicker = picker
    const target = { ...picker }
    if (target.kind === "session") {
      updateState((s) => stateLib.withSessionPrefs(s, target.id, { icon: chosenIcon, color: chosenColor }))
      applyOwnership()
      closePicker()
      toast(Toast, "Session icon updated", chosenIcon, "success")
      return
    }
    if (target.kind === "project") {
      picker.saving = true
      refreshNow()
      try {
        const dataUrl = art.badgeDataUrl(chosenIcon, chosenColor)
        await mutate("PATCH", `/api/project/${encodeURIComponent(target.id)}`, {
          icon: { override: dataUrl, color: chosenColor },
        })
        updateState((s) => stateLib.withProjectPrefs(s, target.id, { icon: chosenIcon, color: chosenColor }))
        // The user may have dismissed the picker (Esc / outside / Close) while PATCH was in
        // flight. Only close the dialog when it is still the same picker that is open; otherwise
        // closing would close the hub that reopened after the picker was dismissed.
        const stillOpen = picker === activePicker && isDialogOpen(PICKER_ID)
        if (stillOpen) closePicker()
        else if (picker === activePicker) {
          picker = null
          refreshNow()
          returnToHubAfterPicker()
        }
        await loadData()
        toast(Toast, "Project icon updated", chosenIcon, "success")
      } catch (error) {
        if (picker === activePicker) {
          // Keep the picker open (the hub is still closed behind it) so the user can retry.
          picker.saving = false
          refreshNow()
          await showError("Could not update project icon", error)
        } else {
          const detail = error && error.message ? error.message : String(error)
          toast(Toast, "Could not update project icon", detail, "error")
        }
      }
    }
  }

  /** Apply a colour immediately; keep the picker open so the user can keep adjusting. */
  async function applyColor(hex) {
    if (!picker || picker.saving) return
    const active = picker
    active.color = hex
    if (!active.icon && active.kind === "project") active.icon = "folder"
    refreshNow()
    if (active.kind === "session") {
      // Session rows tint their default icon with row.color even before an icon is chosen.
      updateState((s) => stateLib.withSessionPrefs(s, active.id, { color: hex }))
      applyOwnership()
      toast(Toast, "Colour updated", hex, "success")
      return
    }
    if (active.kind === "project") {
      active.saving = true
      refreshNow()
      try {
        const iconName = active.icon || "folder"
        const dataUrl = art.badgeDataUrl(iconName, hex)
        await mutate("PATCH", `/api/project/${encodeURIComponent(active.id)}`, {
          icon: { override: dataUrl, color: hex },
        })
        updateState((s) => stateLib.withProjectPrefs(s, active.id, { icon: iconName, color: hex }))
        if (picker === active && isDialogOpen(PICKER_ID)) {
          active.saving = false
          refreshNow()
        } else if (picker === active) {
          picker = null
          refreshNow()
          returnToHubAfterPicker()
        }
        await loadData()
        toast(Toast, "Project colour updated", hex, "success")
      } catch (error) {
        if (picker === active) {
          active.saving = false
          refreshNow()
        }
        await showError("Could not update project colour", error)
      }
    }
  }

  function clearSessionIcon(sessionId) {
    updateState((s) => stateLib.withSessionPrefs(s, sessionId, { icon: "", color: "" }))
    applyOwnership()
    closePicker()
    toast(Toast, "Session icon removed", "", "default")
  }

  function currentTitle(sessionId) {
    const fromData = data.sessions.find((session) => session.id === sessionId)
    if (fromData && typeof fromData.title === "string") return fromData.title
    try {
      const live = Sessions.Get(sessionId)
      if (live && typeof live.title === "string") return live.title
    } catch {
      // Ignore.
    }
    return ""
  }

  // ---------------------------------------------------------------------------
  // Hub render
  // ---------------------------------------------------------------------------

  function glyphTile(iconName, color, size) {
    const tileSize = size || 24
    const glyphSize = Math.round(tileSize * 0.58)
    const fill = color || "#64748b"
    return ui.box(
      { w: tileSize, h: tileSize, radius: Math.round(tileSize * 0.28), fill: ui.hex(fill), align: "center", justify: "center", shrink: false },
      [iconNode(iconName || "folder", glyphSize, ui.hex("#ffffff"))],
    )
  }

  function softIconTile(iconName, color) {
    if (color) {
      return ui.box(
        { w: 24, h: 24, radius: 7, fill: ui.hex(color), align: "center", justify: "center", shrink: false },
        [iconNode(iconName, 14, ui.hex("#ffffff"))],
      )
    }
    return ui.box(
      { w: 24, h: 24, radius: 7, fill: "surface-2", align: "center", justify: "center", shrink: false },
      [iconNode(iconName, 14)],
    )
  }

  function iconLabel(name) {
    return String(name || "")
      .split("-")
      .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
      .join(" ")
  }

  function iconButton(iconName, label, onPress, extra) {
    return ui.iconButton({ icon: `session-studio:${iconName}`, label, help: label, size: "small", variant: "ghost", onPress, ...(extra || {}) })
  }

  function rpcErrorMessage(res) {
    if (!res) return "The server did not answer."
    const body = res.json
    if (body && typeof body === "object") {
      if (typeof body.message === "string" && body.message) return body.message
      if (typeof body.error === "string" && body.error) return body.error
      if (body.error && typeof body.error.message === "string") return body.error.message
      if (body.data && typeof body.data.message === "string") return body.data.message
      if (typeof body.type === "string" && body.type) return body.type
    }
    if (typeof res.error === "string" && res.error) return res.error
    if (typeof res.text === "string" && res.text) return res.text.slice(0, 240)
    return `HTTP ${res.status || 0}`
  }

  function sessionTitlesForProject(projectId) {
    return data.sessions
      .filter((session) => session && session.projectID === projectId && !session.parentID)
      .map((session) => (typeof session.title === "string" ? session.title.trim() : ""))
      .filter(Boolean)
      .slice(0, 12)
  }

  function projectNameForSession(session) {
    if (!session || !session.projectID) return ""
    const project = data.projects.find((item) => item && item.id === session.projectID)
    return project ? treeLib.projectName(project) : ""
  }

  async function suggestNameAndIcon(kind, id, currentName, projectName, sessionTitles) {
    const key = `${kind}:${id}`
    if (uiState.suggesting.has(key)) return
    uiState.suggesting.add(key)
    refreshNow()
    try {
      if (typeof Server.RpcAsync !== "function") {
        throw new Error("This Desktop build does not support plugin RPC.")
      }
      const input =
        kind === "project"
          ? { kind, id, currentName, sessionTitles: sessionTitles || [] }
          : { kind, id, currentName, projectName: projectName || "" }
      const res = await Server.RpcAsync("session-studio", "suggest", input, { timeout: 45 })
      if (!res || !res.ok) throw new Error(rpcErrorMessage(res))
      const payload = res.json && typeof res.json === "object" && "output" in res.json ? res.json.output : res.json
      const name = payload && typeof payload.name === "string" ? payload.name.replace(/\s+/g, " ").trim() : ""
      const icon = payload && typeof payload.icon === "string" ? payload.icon.trim().toLowerCase() : ""
      const source = payload && payload.source === "model" ? "model" : "local"
      const words = name.split(/\s+/).filter(Boolean)
      const maxWords = kind === "project" ? 5 : 7
      if (name.length < 3 || name.length > 80 || words.length < 2 || words.length > maxWords) {
        throw new Error("The suggestion did not return a usable name.")
      }
      if (!PICK_ICONS.includes(icon)) throw new Error("The suggestion returned an icon that is not in the icon pack.")
      const suffix = source === "local" ? " (local fallback; free model unavailable)" : ""
      if (kind === "project") {
        const prefs = stateLib.projectPrefs(state(), id)
        const color = prefs.color || DEFAULT_COLOR
        const dataUrl = art.badgeDataUrl(icon, color)
        await mutate("PATCH", `/api/project/${encodeURIComponent(id)}`, { name, icon: { override: dataUrl, color } })
        updateState((s) => stateLib.withProjectPrefs(s, id, { icon, color }))
        await loadData()
        toast(Toast, "Project updated", `${name} \u00b7 ${icon}${suffix}`, "success")
      } else {
        await mutate("PATCH", `/api/session/${encodeURIComponent(id)}`, { title: name })
        updateState((s) => {
          const color = stateLib.sessionPrefs(s, id).color || DEFAULT_COLOR
          return stateLib.withSessionPrefs(s, id, { icon, color })
        })
        applyOwnership()
        await loadData()
        toast(Toast, "Session updated", `${name} \u00b7 ${icon}${suffix}`, "success")
      }
    } catch (error) {
      await showError("Could not suggest name and icon", error)
    } finally {
      uiState.suggesting.delete(key)
      refreshNow()
    }
  }

  function projectRow(row, autoExpand) {
    const toggleProject = () => {
      const set = autoExpand ? uiState.autoCollapsedProjects : uiState.collapsedProjects
      if (set.has(row.id)) set.delete(row.id)
      else set.add(row.id)
      refreshNow()
    }
    const prefs = stateLib.projectPrefs(state(), row.id)
    // Raw totals from the session list: archived or hidden roots/subagents still count.
    const allRootCount = typeof row.allRootCount === "number" ? row.allRootCount : row.rootCount
    const subagentCount = typeof row.subagentCount === "number" ? row.subagentCount : Math.max(0, row.sessionCount - row.rootCount)
    const countText = `${formatLib.plural(allRootCount, "session", "sessions")} \u00b7 ${formatLib.plural(subagentCount, "subagent", "subagents")}`
    const isRealProject = row.id !== treeLib.UNGROUPED_ID
    const badges = []
    if (row.archived) badges.push(ui.badge({ key: `arch-${row.id}`, text: "archived" }))
    if (prefs.hidden) badges.push(ui.badge({ key: `hid-${row.id}`, text: "hidden" }))
    if (row.temp) badges.push(ui.badge({ key: `tmp-${row.id}`, text: "temp" }))
    if (row.empty) badges.push(ui.badge({ key: `emp-${row.id}`, text: "empty" }))
    return ui.frame(
      {
        key: `project-${row.id}`,
        w: "full",
        direction: "row",
        align: "center",
        gap: 8,
        px: 8,
        py: 7,
        radius: 7,
        fill: "surface-2",
        border: "border-weak",
        borderWidth: 1,
      },
      [
        iconButton(row.expanded ? "chevron-down" : "chevron-right", row.expanded ? "Collapse project" : "Expand project", toggleProject),
        glyphTile(row.icon || "folder", row.color || "#64748b", 24),
        ui.col(
          {
            key: `open-project-${row.id}`,
            grow: 1,
            minW: 0,
            gap: 1,
            cursor: "pointer",
            onPress: () => {
              uiState.selectedProject = uiState.selectedProject === row.id ? null : row.id
              refreshNow()
            },
          },
          [
            ui.row({ w: "full", align: "center", gap: 6, minW: 0 }, [
              ui.text(row.name, STYLE.projectName),
              ...badges,
            ]),
            ui.text(countText, STYLE.meta),
          ],
        ),
        // The ungrouped pseudo project has no server record, so it gets no project actions.
        isRealProject
          ? (() => {
              const pending = uiState.suggesting.has(`project:${row.id}`)
              return iconButton(
                pending ? "loader-circle" : "sparkles",
                pending ? "Suggesting name and icon\u2026" : "Suggest name and icon",
                () => {
                  if (!pending) void suggestNameAndIcon("project", row.id, row.name, "", sessionTitlesForProject(row.id))
                },
                pending ? { disabled: true } : undefined,
              )
            })()
          : null,
        isRealProject ? iconButton("pencil", "Rename project", () => void renameProject(row.id, row.name)) : null,
        isRealProject
          ? iconButton("palette", "Change project icon", () =>
              openPicker("project", row.id, row.name, { icon: row.icon || "", color: row.color || "" }),
            )
          : null,
        isRealProject
          ? iconButton(prefs.hidden ? "eye" : "eye-off", prefs.hidden ? "Show project" : "Hide project", () => toggleHideProject(row.id))
          : null,
      ].filter(Boolean),
    )
  }

  function sessionRow(row, now, autoExpand) {
    const session = row.session
    const titleStyle = row.context || row.archived ? STYLE.titleWeak : STYLE.title
    const isChild = Boolean(session.parentID)
    const defaultIcon = isChild ? "bot" : "message-square"
    const when = formatLib.formatWhen(row.updated || row.created, now)
    const agentLabel = row.context ? "context" : isChild ? "subagent" : session.agent || "session"
    const status = row.status || (row.busy ? "working" : "unknown")
    const statusText =
      status === "working" ? "working" : status === "failed" ? "failed" : status === "interrupted" ? "interrupted" : ""
    const metaParts = [statusText, agentLabel, when]
    if (row.hasChildren) {
      const agents = (row.childAgents || []).slice(0, 2).map((item) => `${item.agent} \u00d7${item.count}`)
      const oc = row.childOutcomes || {}
      const outcomeBits = []
      if (oc.working) outcomeBits.push(`${oc.working} working`)
      if (oc.failed) outcomeBits.push(`${oc.failed} failed`)
      if (oc.interrupted) outcomeBits.push(`${oc.interrupted} interrupted`)
      const parts = [formatLib.plural(row.childCount, "subagent", "subagents")]
      if (agents.length) parts.push(agents.join(", "))
      if (outcomeBits.length) parts.push(outcomeBits.join(", "))
      metaParts.push(parts.join(" \u00b7 "))
    }
    const metaText = metaParts.filter(Boolean).join(" \u00b7 ")
    const statusHelp = statusLib.statusTooltip(status, errorDetails.get(row.id))
    const metaHelp = statusHelp ? `${metaText} \u2014 ${statusHelp}` : metaText
    const statusIcon =
      status === "failed"
        ? iconNode("triangle-alert", 11, ui.hex("#f43f5e"), statusHelp)
        : status === "interrupted"
          ? iconNode("clock", 11, ui.hex("#f59e0b"), statusHelp)
          : status === "working"
            ? iconNode("loader-circle", 11, undefined, statusHelp)
            : null
    const toggleChildren = () => {
      const set = autoExpand ? uiState.autoCollapsedSessions : uiState.collapsedSessions
      if (set.has(row.id)) set.delete(row.id)
      else set.add(row.id)
      refreshNow()
    }
    const indent = 4 + Math.max(0, row.depth - 1) * 18
    const children = []
    if (row.hasChildren) {
      children.push(
        iconButton(row.expanded ? "chevron-down" : "chevron-right", row.expanded ? "Collapse subagents" : "Expand subagents", toggleChildren),
      )
    } else {
      children.push(ui.box({ key: `sp-${row.id}`, w: 18, h: 18, shrink: false }))
    }
    children.push(softIconTile(row.icon || defaultIcon, row.color || null))
    const body = ui.col(
      {
        key: `open-${row.id}`,
        grow: 1,
        minW: 0,
        gap: 1,
        cursor: "pointer",
        onPress: () => openSession(row.id),
      },
      [
        ui.row({ w: "full", align: "center", gap: 5, minW: 0 }, [
          ui.text(row.title, titleStyle, { grow: 1 }),
          row.pinned ? iconNode("pin", 11, ui.hex("#f59e0b"), "Pinned session") : null,
          row.hidden ? iconNode("eye-off", 11, undefined, "Hidden from the native sidebar") : null,
          statusIcon,
        ].filter(Boolean)),
        ui.text(metaText, STYLE.meta, { help: metaHelp }),
      ],
    )
    children.push(body)
    const suggestKey = `session:${row.id}`
    const suggestPending = uiState.suggesting.has(suggestKey)
    children.push(
      ui.row({ align: "center", gap: 0, revealOnHover: true }, [
        iconButton(
          suggestPending ? "loader-circle" : "sparkles",
          suggestPending ? "Suggesting name and icon\u2026" : "Suggest name and icon",
          () => {
            if (!suggestPending) {
              void suggestNameAndIcon("session", row.id, row.title, projectNameForSession(session), [])
            }
          },
          suggestPending ? { disabled: true } : undefined,
        ),
        iconButton("pencil", "Rename session", () => void renameSession(row.id, row.title)),
        iconButton("palette", "Change session icon", () => openPicker("session", row.id, row.title, stateLib.sessionPrefs(state(), row.id))),
        iconButton(row.pinned ? "pin" : "pin", row.pinned ? "Unpin session" : "Pin session", () => togglePin(row.id)),
        iconButton(row.archived ? "archive-restore" : "archive", row.archived ? "Restore session" : "Archive session", () =>
          void toggleArchive(row.id, row.archived),
        ),
        iconButton(row.hidden ? "eye" : "eye-off", row.hidden ? "Show in sidebar" : "Hide from sidebar", () => toggleHidden(row.id)),
        // Warn about subagents from the raw tree, even when filters hide every child row.
        iconButton("trash-2", "Delete session", () => void deleteSession(row.id, row.title, row.hasAnyChildren)),
      ]),
    )
    return ui.row(
      {
        key: `session-${row.id}`,
        w: "full",
        align: "center",
        gap: 5,
        pl: indent,
        pr: 4,
        py: 3,
        radius: 6,
        hover: "surface-2",
        hoverGroup: true,
      },
      children,
    )
  }

  function filterButton(value, label) {
    return ui.button({
      key: `filter-${value}`,
      text: label,
      variant: uiState.filter === value ? "primary" : "ghost",
      size: "small",
      h: 22,
      px: 6,
      minW: 0,
      onPress: () => {
        uiState.filter = value
        uiState.selectedProject = null
        uiState.autoCollapsedProjects.clear()
        uiState.autoCollapsedSessions.clear()
        refreshNow()
      },
    })
  }

  const PROJECT_SORTS = ["used", "created", "alpha"]
  const PROJECT_SORT_LABELS = { used: "Last used", created: "Created", alpha: "A\u2013Z" }

  function projectSortControl() {
    const current = PROJECT_SORT_LABELS[uiState.projectSort] || PROJECT_SORT_LABELS.used
    const nextValue = PROJECT_SORTS[(PROJECT_SORTS.indexOf(uiState.projectSort) + 1) % PROJECT_SORTS.length]
    return ui.iconButton({
      key: "project-sort-cycle",
      icon: "session-studio:arrow-up-down",
      label: "Sort projects",
      help: `Sort: ${current} \u00b7 click for ${PROJECT_SORT_LABELS[nextValue]}`,
      variant: "ghost",
      size: "small",
      onPress: () => {
        uiState.projectSort = nextValue
        refreshNow()
      },
    })
  }

  function collapseTargets() {
    const known = new Set(data.projects.map((project) => project.id))
    const projectIds = Array.from(known)
    const hasUngrouped = data.sessions.some((session) => session && (!session.projectID || !known.has(session.projectID)))
    if (hasUngrouped) projectIds.push(treeLib.UNGROUPED_ID)
    const branchIds = Array.from(treeLib.branchParentIds(data.sessions))
    return { projectIds, branchIds }
  }

  function collapseSets(autoExpand) {
    return autoExpand
      ? { projects: uiState.autoCollapsedProjects, sessions: uiState.autoCollapsedSessions }
      : { projects: uiState.collapsedProjects, sessions: uiState.collapsedSessions }
  }

  function isAllCollapsed(autoExpand) {
    const { projectIds, branchIds } = collapseTargets()
    if (projectIds.length === 0 && branchIds.length === 0) return false
    const sets = collapseSets(autoExpand)
    return projectIds.every((id) => sets.projects.has(id)) && branchIds.every((id) => sets.sessions.has(id))
  }

  function toggleCollapseAll(autoExpand) {
    const { projectIds, branchIds } = collapseTargets()
    const sets = collapseSets(autoExpand)
    if (isAllCollapsed(autoExpand)) {
      sets.projects.clear()
      sets.sessions.clear()
    } else {
      for (const id of projectIds) sets.projects.add(id)
      for (const id of branchIds) sets.sessions.add(id)
    }
    refreshNow()
  }

  function moreChildrenRow(row) {
    const indent = 4 + Math.max(0, row.depth - 1) * 18
    const step = 50
    return ui.row(
      { key: `more-${row.parentId}`, w: "full", align: "center", gap: 6, pl: indent + 18, pr: 4, py: 2 },
      [
        ui.button({
          key: `more-btn-${row.parentId}`,
          text: `Show ${Math.min(step, row.hiddenCount)} more subagents`,
          icon: "session-studio:chevron-down",
          variant: "ghost",
          size: "small",
          help: `${row.hiddenCount} of ${row.totalCount} subagents hidden`,
          onPress: () => {
            const current = Number(uiState.childLimits[row.parentId]) || 20
            uiState.childLimits[row.parentId] = current + step
            refreshNow()
          },
        }),
      ],
    )
  }

  function buildHub(view) {
    const query = searchEditor.Text()
    const trimmedQuery = query.trim()
    const autoExpand = trimmedQuery !== "" || uiState.filter !== "all"
    const effectiveScope =
      uiState.projectScope === "all" || uiState.filter !== "all" || trimmedQuery !== "" ? "all" : "active"
    const store = renderState()
    const now = Date.now()
    const summaries = treeLib.projectSummaries(data.projects, data.sessions, store, uiState.filter, {
      scope: effectiveScope,
      sort: uiState.projectSort,
    })
    const scopeRelevant = uiState.filter === "all" && trimmedQuery === ""
    const activeProjectCount = scopeRelevant
      ? treeLib.projectSummaries(data.projects, data.sessions, store, "all", { scope: "active" }).length
      : 0
    const allProjectCount = scopeRelevant
      ? treeLib.projectSummaries(data.projects, data.sessions, store, "all", { scope: "all" }).length
      : 0
    const rows = treeLib.flattenHub(data.projects, data.sessions, store, {
      filter: uiState.filter,
      query,
      selectedProjectId: uiState.selectedProject,
      collapsedProjects: uiState.collapsedProjects,
      collapsedSessions: uiState.collapsedSessions,
      autoCollapsedProjects: uiState.autoCollapsedProjects,
      autoCollapsedSessions: uiState.autoCollapsedSessions,
      projectScope: effectiveScope,
      projectSort: uiState.projectSort,
      childLimits: uiState.childLimits,
      defaultChildLimit: 20,
    })

    const rootCount = data.sessions.filter((session) => !session.parentID).length
    const projectCount = data.projects.length
    const visibleSessions = rows.filter((row) => row.kind === "session").length

    const leftItems = []
    if (scopeRelevant) {
      const showingAll = uiState.projectScope === "all"
      const scopeText = formatLib.scopeLabel(uiState.projectScope, activeProjectCount, allProjectCount)
      leftItems.push(
        ui.row({ key: "project-scope-row", w: "full", align: "center", gap: 4, px: 8, py: 2 }, [
          ui.text(`PROJECTS \u00b7 ${data.projects.length}`, STYLE.section, {
            grow: 1,
            help: `${data.projects.length} total project records; ${summaries.length} shown under the current scope/filter`,
          }),
          projectSortControl(),
          ui.box(
            {
              key: "project-scope-toggle",
              px: 4,
              py: 2,
              radius: 5,
              hover: "surface-2",
              cursor: "pointer",
              label: scopeText,
              help: showingAll
                ? "Showing all projects \u00b7 click to show only active projects with sessions"
                : "Showing active projects with sessions \u00b7 click to show all projects",
              onPress: () => {
                uiState.projectScope = showingAll ? "active" : "all"
                uiState.selectedProject = null
                refreshNow()
              },
            },
            [ui.text(scopeText, { size: 10, weight: "medium", color: "text-base", lineHeight: 13 })],
          ),
        ]),
      )
    } else {
      leftItems.push(
        ui.row({ key: "project-heading-row", w: "full", align: "center", gap: 4, px: 8, py: 2 }, [
          ui.text(`PROJECTS \u00b7 ${data.projects.length}`, STYLE.section, {
            grow: 1,
            help: `${data.projects.length} total project records; ${summaries.length} shown under the current filter`,
          }),
          projectSortControl(),
        ]),
      )
    }
    if (uiState.selectedProject != null) {
      leftItems.push(
        ui.button({
          key: "show-all-projects",
          text: "Show all projects",
          icon: "session-studio:layout-grid",
          variant: "ghost",
          size: "small",
          onPress: () => {
            uiState.selectedProject = null
            refreshNow()
          },
        }),
      )
    }
    if (summaries.length === 0) {
      leftItems.push(ui.text("No projects yet.", STYLE.hint, { px: 8, py: 4 }))
    }
    for (const item of summaries) {
      leftItems.push(
        ui.row(
          {
            key: `project-link-${item.id}`,
            w: "full",
            align: "center",
            gap: 7,
            px: 8,
            py: 5,
            radius: 6,
            selected: uiState.selectedProject === item.id,
            hover: "surface-2",
            cursor: "pointer",
            help: `${item.rootCount} root ${item.rootCount === 1 ? "session" : "sessions"} in this project`,
            onPress: () => {
              uiState.selectedProject = item.id
              refreshNow()
            },
          },
          [
            item.icon
              ? iconNode(item.icon, 14, item.color ? ui.hex(item.color) : undefined)
              : iconNode("folder", 14, item.color ? ui.hex(item.color) : undefined),
            ui.text(item.name, { size: 12, weight: uiState.selectedProject === item.id ? "medium" : "regular", color: "text-strong", grow: 1, truncate: true, minW: 0 }),
            item.archived ? iconNode("archive", 11, undefined, "Archived project") : null,
            item.hidden ? iconNode("eye-off", 11, undefined, "Hidden from project list") : null,
          ].filter(Boolean),
        ),
      )
    }

    const rightItems = []
    if (data.error) {
      rightItems.push(
        ui.col({ w: "full", gap: 6, pad: 10 }, [
          ui.text("Could not load sessions", STYLE.title),
          ui.text(data.error, STYLE.error),
          ui.button({ text: "Try again", variant: "neutral", size: "small", onPress: () => void loadData() }),
        ]),
      )
    } else if (data.sessions.length === 0 && data.loading) {
      rightItems.push(
        ui.row({ w: "full", align: "center", gap: 8, pad: 12 }, [
          iconNode("loader-circle", 14),
          ui.text("Loading projects and sessions\u2026", STYLE.hint),
        ]),
      )
    } else if (rows.length === 0) {
      rightItems.push(
        ui.col({ w: "full", gap: 4, pad: 12 }, [
          ui.text(query ? "Nothing matches this search." : "No sessions in this view.", STYLE.body, { color: "text-weak" }),
          ui.text("Try All projects, another filter, or a shorter search.", STYLE.hint),
        ]),
      )
    } else {
      for (const row of rows) {
        if (row.kind === "project") rightItems.push(projectRow(row, autoExpand))
        else if (row.kind === "more-children") rightItems.push(moreChildrenRow(row))
        else rightItems.push(sessionRow(row, now, autoExpand))
      }
    }

    const header = ui.row({ w: "full", align: "center", gap: 8 }, [
      iconNode("layout-grid", 16),
      ui.text("Session Studio", { size: 14, weight: "semibold", color: "text-strong" }),
      ui.text(
        `${formatLib.plural(rootCount, "root session", "root sessions")} \u00b7 ${formatLib.plural(projectCount, "project", "projects")}`,
        STYLE.hint,
        { help: "Root sessions exclude subagent child sessions; projects is every project record" },
      ),
      ui.spacer({ grow: 1 }),
      data.loading ? iconNode("loader-circle", 13) : null,
      ui.button({
        key: "studio-collapse-all",
        text: isAllCollapsed(autoExpand) ? "Expand all" : "Collapse all",
        icon: isAllCollapsed(autoExpand) ? "session-studio:chevron-down" : "session-studio:chevron-right",
        variant: "ghost",
        size: "small",
        onPress: () => toggleCollapseAll(autoExpand),
      }),
      ui.button({
        key: "studio-refresh",
        text: "Refresh",
        icon: "session-studio:refresh-cw",
        variant: "ghost",
        size: "small",
        onPress: () => void loadData(),
      }),
    ].filter(Boolean))

    const searchRow = ui.row({ w: "full", align: "center", gap: 8 }, [
      ui.field({
        key: "studio-search",
        editor: searchEditor,
        placeholder: "Search sessions, projects, agents\u2026",
        size: "small",
        grow: 1,
      }),
      filterButton("all", "All"),
      filterButton("pinned", "Pinned"),
      filterButton("archived", "Archived"),
      filterButton("hidden", "Hidden"),
    ])

    const left = ui.col(
      {
        w: 216,
        shrink: false,
        h: "full",
        minH: 0,
        gap: 2,
        pad: 6,
        fill: "surface-1",
        border: "border-weak",
        borderWidth: 1,
        radius: 8,
        scrollY: true,
        clip: true,
      },
      leftItems,
    )

    const right = ui.col(
      {
        grow: 1,
        minW: 0,
        h: "full",
        minH: 0,
        gap: 4,
        pad: 6,
        fill: "surface-1",
        border: "border-weak",
        borderWidth: 1,
        radius: 8,
        scrollY: true,
        clip: true,
      },
      rightItems,
    )

    return ui.col({ w: "full", h: 540, gap: 10 }, [
      header,
      searchRow,
      ui.row({ w: "full", grow: 1, minH: 0, gap: 10 }, [left, right]),
      ui.row({ w: "full", align: "center", gap: 8 }, [
        ui.text(`${formatLib.plural(visibleSessions, "session", "sessions")} shown`, STYLE.hint),
        ui.text("\u2605 = pinned \u00b7 right-click a native session row for quick actions", STYLE.hint, { grow: 1 }),
      ]),
    ])
  }

  // ---------------------------------------------------------------------------
  // Icon picker render
  // ---------------------------------------------------------------------------

  function buildPicker() {
    if (!picker) return ui.text("Nothing to pick.", STYLE.hint)
    const current = picker
    const colorButtons = COLORS.map((item) => {
      const selected = current.color === item.hex
      return ui.box(
        {
          key: `pick-color-${item.hex}`,
          w: 28,
          h: 28,
          radius: 7,
          fill: ui.hex(item.hex),
          border: selected ? "border-strong" : "border-weak",
          borderWidth: selected ? 2 : 1,
          align: "center",
          justify: "center",
          hover: "surface-2",
          cursor: "pointer",
          opacity: current.saving ? 0.5 : undefined,
          label: item.name,
          help: item.name,
          onPress: () => {
            if (!picker || picker.saving) return
            void applyColor(item.hex)
          },
        },
        selected ? [ui.icon("session-studio:check", { size: 13, color: ui.hex("#ffffff") })] : [],
      )
    })
    const iconButtons = PICK_ICONS.map((name) =>
      ui.button({
        key: `pick-icon-${name}`,
        text: iconLabel(name),
        icon: `session-studio:${name}`,
        variant: current.icon === name ? "primary" : "ghost",
        size: "small",
        help: name,
        onPress: () => void applyPicker(name),
      }),
    )
    const previewName = current.icon || "sparkles"
    const previewColor = current.color || DEFAULT_COLOR
    const children = [
      ui.row({ w: "full", align: "center", gap: 10 }, [
        ui.box(
          { w: 36, h: 36, radius: 10, fill: ui.hex(previewColor), align: "center", justify: "center", shrink: false },
          [iconNode(previewName, 20, ui.hex("#ffffff"))],
        ),
        ui.col({ w: "full", grow: 1, minW: 0, gap: 1 }, [
          ui.text(`Icon for ${current.name}`, STYLE.title),
          ui.text(current.icon ? iconLabel(current.icon) : "No icon selected yet", STYLE.hint),
          ui.text("Click a colour to apply it; choose an icon too if you like.", STYLE.hint),
        ]),
      ]),
      ui.row({ w: "full", align: "center", gap: 4, wrap: true }, colorButtons),
      ui.col({ w: "full", maxH: 330, minH: 0, gap: 8, scrollY: true, clip: true, pad: 2 }, [
        ui.row({ w: "full", gap: 4, wrap: true }, iconButtons),
      ]),
      ui.row({ w: "full", align: "center", gap: 8 }, [
        ui.text(current.saving ? "Saving\u2026" : "", STYLE.hint, { grow: 1 }),
        current.kind === "session" && current.icon
          ? ui.button({
              key: "pick-clear",
              text: "Remove icon",
              variant: "ghost",
              size: "small",
              onPress: () => clearSessionIcon(current.id),
            })
          : null,
        ui.button({
          key: "pick-close",
          text: "Close",
          variant: "neutral",
          size: "small",
          onPress: () => closePicker(),
        }),
      ].filter(Boolean)),
    ]
    return ui.col({ w: "full", gap: 10 }, children)
  }

  // ---------------------------------------------------------------------------
  // Contributions
  // ---------------------------------------------------------------------------

  hubHandle = ctx.AddDialog({
    id: DIALOG_ID,
    title: "Session Studio",
    size: "x-large",
    radius: 12,
    render: (view) => {
      const version = [
        data.loadedAt,
        data.loading ? 1 : 0,
        data.error,
        data.projects.length,
        data.sessions.length,
        uiState.tick,
        uiState.filter,
        uiState.selectedProject || "",
        stateStore.Version(),
        searchEditor.Version(),
        Theme.Current().id,
        Math.floor(Date.now() / 60000),
      ].join(":")
      return view.Memo("session-studio-hub", version, () => buildHub(view))
    },
    onDismiss: () => {
      uiState.open = false
      // Opening the picker replaces the hub dialog; keep the flag until the picker closes.
      if (!picker) pickerReturnToHub = false
      clearReloadTimer()
    },
  })

  pickerHandle = ctx.AddDialog({
    id: PICKER_ID,
    title: "Choose icon",
    size: "large",
    radius: 12,
    render: (view) => {
      const version = [
        picker ? `${picker.kind}:${picker.id}:${picker.icon}:${picker.color}:${picker.saving ? 1 : 0}` : "none",
        uiState.tick,
        stateStore.Version(),
        Theme.Current().id,
      ].join(":")
      return view.Memo("session-studio-picker", version, () => buildPicker())
    },
    onDismiss: () => {
      // Esc or a click outside closed the picker: bring the hub back if it was open before.
      picker = null
      returnToHubAfterPicker()
    },
  })

  ctx.AddTitlebarItem({
    id: "open-hub",
    alwaysInTitlebar: true,
    show: () => ({ icon: "session-studio:layout-grid", label: "Studio" }),
    run: () => openHub(),
  })

  ctx.AddCommand({
    id: "open",
    title: "Session Studio: Open hub",
    description: "See projects, sessions and subagents as one tree",
    keywords: "session studio project manager hub organizer icons tree",
    group: "Session Studio",
    bind: "mod+shift+m",
    slash: { name: "studio" },
    run: () => openHub(),
  })

  ctx.AddCommand({
    id: "rename-current",
    title: "Session Studio: Rename current session",
    description: "Give the current session a clearer title",
    keywords: "rename session title name current",
    group: "Session Studio",
    run: () => {
      const routed = Sessions.Routed()
      if (!routed) return
      void renameSession(routed.id, routed.title || currentTitle(routed.id))
    },
  })

  ctx.AddCommand({
    id: "pin-current",
    title: "Session Studio: Pin or unpin current session",
    description: "Toggle the star badge on the current session",
    keywords: "pin session favorite star",
    group: "Session Studio",
    run: () => {
      const routed = Sessions.Routed()
      if (routed) togglePin(routed.id)
    },
  })

  function menuItem(id, title, run) {
    ctx.AddMenuItem({ menu: "session.row", id, title, run })
  }

  menuItem("open-in-studio", "Session Studio: Open hub", () => openHub())
  menuItem("rename", "Session Studio: Rename session\u2026", (sessionID) => {
    if (!sessionID) return
    void renameSession(sessionID, currentTitle(sessionID))
  })
  menuItem("pin", "Session Studio: Pin or unpin session", (sessionID) => {
    if (sessionID) togglePin(sessionID)
  })
  menuItem("hide", "Session Studio: Hide or show in sidebar", (sessionID) => {
    if (sessionID) toggleHidden(sessionID)
  })
  menuItem("archive", "Session Studio: Archive or restore session", (sessionID) => {
    if (!sessionID) return
    void (async () => {
      const session = data.sessions.find((item) => item.id === sessionID)
      const archived = Boolean(session && session.time && Number(session.time.archived) > 0)
      await toggleArchive(sessionID, archived)
    })()
  })
  menuItem("delete", "Session Studio: Delete session\u2026", (sessionID) => {
    if (!sessionID) return
    const session = data.sessions.find((item) => item.id === sessionID)
    const hasChildren = data.sessions.some((item) => item.parentID === sessionID)
    void deleteSession(sessionID, currentTitle(sessionID), hasChildren || !session)
  })

  // ---------------------------------------------------------------------------
  // Subscriptions
  // ---------------------------------------------------------------------------

  searchEditor.Changed.Connect(() => {
    // A new query starts with fresh auto-expanded branches.
    uiState.autoCollapsedProjects.clear()
    uiState.autoCollapsedSessions.clear()
    if (uiState.open) refreshNow()
  })

  stateStore.Changed.Connect(() => {
    applyOwnership()
    if (uiState.open || Dialog.IsOpen(PICKER_ID)) refreshNow()
  })

  try {
    // Sessions appear or change as the app loads them; re-check saved ownership each time.
    // applyOwnership diffs against `owned`, so repeated fires make no SetOwner calls.
    Sessions.Changed.Connect(() => applyOwnership())
  } catch {
    // Older hosts without Sessions.Changed still apply ownership on open and store changes.
  }

  try {
    Server.OnEvent("session.").Connect((event) => {
      if (!event || typeof event.type !== "string" || !RELOAD_SESSION_EVENTS.includes(event.type)) return
      handleDataEvent()
    })
  } catch {
    // Older hosts without OnEvent still refresh after actions and on open.
  }

  try {
    Server.OnEvent("project.").Connect((event) => {
      if (!event || event.type !== "project.updated") return
      handleDataEvent()
    })
  } catch {
    // Optional event family.
  }

  ctx.Disposing.Connect(() => {
    uiState.open = false
    clearReloadTimer()
  })

  // Re-apply persisted pin/hidden/icon ownership at startup, without opening the hub first.
  applyOwnership()
}

module.exports = plugin.defineWindow(setup)
