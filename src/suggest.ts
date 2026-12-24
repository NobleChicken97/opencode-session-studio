import { sanitizeSessionTitle, suggestTitleFromPrompt, validateSessionTitle } from "./naming.ts"

export const PICK_ICONS = [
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
] as const

export type PickIcon = (typeof PICK_ICONS)[number]
export type SuggestKind = "project" | "session"

export const SUGGEST_MODELS = [
  { providerID: "opencode", id: "mimo-v2.6-flash-free" },
  { providerID: "opencode", id: "flint-v1.1-free" },
  { providerID: "opencode", id: "hy4-flash-free" },
  { providerID: "opencode", id: "nemotron-3.5-lightning-free" },
  { providerID: "opencode", id: "big-pickle" },
] as const

export interface SuggestContext {
  kind: SuggestKind
  currentName?: string
  projectName?: string
  sessionTitles?: string[]
  firstPrompt?: string
}

function clip(value: unknown, max: number): string {
  if (typeof value !== "string") return ""
  return value.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max)
}

export function buildSuggestionPrompt(input: SuggestContext): string {
  const kind: SuggestKind = input.kind === "project" ? "project" : "session"
  const maxWords = kind === "project" ? 5 : 7
  const lines = [
    "You suggest a short, descriptive name and one icon for a project or session in OpenCode (a coding agent).",
    "Return ONLY one JSON object with no markdown, no code fence, no explanation:",
    '{"name":"...","icon":"..."}',
    "",
    "Rules:",
    `- kind "project": 2 to 5 words, at most 60 characters, title case, concrete, never generic.`,
    `- kind "session": 2 to 7 words, at most 60 characters, title case, describes the concrete task.`,
    "- No trailing punctuation, quotes, or emoji.",
    `- icon must be exactly one of: ${PICK_ICONS.join(", ")}`,
    "",
    "Context:",
    `kind: ${kind}`,
    `current name: ${clip(input.currentName, 120) || "(none)"}`,
  ]
  const projectName = clip(input.projectName, 120)
  if (projectName) lines.push(`project name: ${projectName}`)
  const titles = Array.isArray(input.sessionTitles)
    ? input.sessionTitles.slice(0, 12).map((title) => clip(title, 100)).filter(Boolean)
    : []
  if (titles.length > 0) lines.push(`session titles: ${titles.join(" | ")}`)
  const firstPrompt = clip(input.firstPrompt, 400)
  if (firstPrompt) lines.push(`first user prompt: ${firstPrompt}`)
  lines.push(`Keep the name at most ${maxWords} words.`)
  return lines.join("\n")
}

function extractJsonObject(text: string): string {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "")
  const start = trimmed.indexOf("{")
  const end = trimmed.lastIndexOf("}")
  if (start < 0 || end <= start) return ""
  return trimmed.slice(start, end + 1)
}

export function parseSuggestion(
  text: string,
  kind: SuggestKind,
): { ok: true; name: string; icon: PickIcon } | { ok: false; error: string } {
  const source = extractJsonObject(String(text == null ? "" : text))
  if (!source) return { ok: false, error: "The model did not return a JSON object." }
  let parsed: any
  try {
    parsed = JSON.parse(source)
  } catch {
    return { ok: false, error: "The model returned invalid JSON." }
  }
  if (!parsed || typeof parsed !== "object") {
    return { ok: false, error: "The model returned an invalid suggestion." }
  }
  const maxWords = kind === "project" ? 5 : 7
  const rawName = sanitizeSessionTitle(parsed.name)
  if (!rawName) return { ok: false, error: "The model returned an empty name." }
  const words = rawName.split(/\s+/).filter(Boolean)
  if (words.length < 2) return { ok: false, error: "The suggested name needs at least 2 words." }
  if (words.length > maxWords) {
    return { ok: false, error: `The suggested name needs at most ${maxWords} words.` }
  }
  const checked = validateSessionTitle(rawName)
  if (!checked.ok) return { ok: false, error: checked.error }
  const finalWords = checked.title.split(/\s+/).filter(Boolean)
  if (finalWords.length > maxWords) {
    return { ok: false, error: `The suggested name needs at most ${maxWords} words.` }
  }
  const icon = typeof parsed.icon === "string" ? parsed.icon.trim().toLowerCase() : ""
  if (!PICK_ICONS.includes(icon as PickIcon)) {
    return { ok: false, error: `Unknown icon "${icon}".` }
  }
  return { ok: true, name: checked.title, icon: icon as PickIcon }
}

function upperFirst(text: string): string {
  if (!text) return text
  return text[0].toUpperCase() + text.slice(1)
}

function finalizeName(raw: string, maxWords: number): string {
  if (!raw) return ""
  let name = upperFirst(sanitizeSessionTitle(raw))
  if (!name) return ""
  const words = name.split(/\s+/).filter(Boolean)
  if (words.length > maxWords) name = upperFirst(sanitizeSessionTitle(words.slice(0, maxWords).join(" ")))
  const checked = validateSessionTitle(name)
  if (!checked.ok) return ""
  const finalWords = checked.title.split(/\s+/).filter(Boolean)
  if (finalWords.length > maxWords) return ""
  return checked.title
}

const ICON_RULES: Array<[PickIcon, RegExp]> = [
  ["bug", /\b(bug|fix|error|crash|issue|broken|debug|defect|regression)\b/i],
  ["flask-conical", /\b(test|tests|testing|spec|coverage|qa)\b/i],
  ["shield", /\b(auth|login|security|token|permission|encrypt|secret|oauth)\b/i],
  ["database", /\b(database|sql|schema|migration|query|postgres|sqlite|db)\b/i],
  ["server", /\b(server|api|backend|endpoint|deploy|deployment|docker|host)\b/i],
  ["pen-tool", /\b(ui|design|style|css|theme|icon|icons|layout|palette|frontend)\b/i],
  ["book-open", /\b(docs|documentation|readme|guide|notes|write|writing|paper)\b/i],
  ["chart-column", /\b(chart|metric|metrics|stats|analytics|usage|dashboard|report)\b/i],
  ["globe", /\b(web|website|browser|site|http|network)\b/i],
  ["git-branch", /\b(git|branch|pr|merge|commit|repo|repository|version)\b/i],
  ["package", /\b(plugin|package|extension|install|npm|release|publish)\b/i],
  ["bot", /\b(agent|agents|orchestrat|subagent|model|ai|llm)\b/i],
  ["terminal", /\b(cli|terminal|shell|command|script|bash|powershell)\b/i],
  ["cloud", /\b(cloud|aws|gcp|azure|infra|kubernetes|k8s)\b/i],
  ["camera", /\b(image|images|screenshot|video|photo|media|camera)\b/i],
  ["music", /\b(audio|music|sound|voice)\b/i],
  ["gamepad-2", /\b(game|gamepad|fun|play)\b/i],
  ["graduation-cap", /\b(learn|study|course|school|assignment|solution|quiz)\b/i],
  ["briefcase", /\b(client|business|invoice|billing|payment|customer)\b/i],
  ["message-square", /\b(chat|message|notification|notify|inbox|email|mail)\b/i],
  ["file-text", /\b(file|files|document|config|json|yaml|log)\b/i],
  ["compass", /\b(plan|planning|roadmap|research|explore|discovery|architecture)\b/i],
  ["target", /\b(goal|target|focus|milestone|objective)\b/i],
  ["wrench", /\b(tool|tools|repair|maintain|maintenance|wrench)\b/i],
  ["sparkles", /\b(idea|ideas|feature|create|build|generate|suggest|enhance|polish)\b/i],
]

/** Deterministic local suggestion used when the free model is unavailable or quota-limited. */
export function localSuggestion(input: SuggestContext): { name: string; icon: PickIcon } | null {
  const kind: SuggestKind = input.kind === "project" ? "project" : "session"
  const maxWords = kind === "project" ? 5 : 7
  const current = sanitizeSessionTitle(clip(input.currentName, 80))
  const project = sanitizeSessionTitle(clip(input.projectName, 60))
  const titles = Array.isArray(input.sessionTitles)
    ? input.sessionTitles.slice(0, 12).map((title) => sanitizeSessionTitle(clip(title, 100))).filter(Boolean)
    : []
  let rawName = ""
  if (kind === "session") {
    rawName = suggestTitleFromPrompt(clip(input.firstPrompt, 600)) || ""
    if (!rawName) {
      const words = current.split(/\s+/).filter(Boolean)
      if (words.length >= 2) rawName = current
      else if (current) rawName = `${current}${project ? ` in ${project}` : " session"}`
      else rawName = project ? `${project} session` : "Session notes"
    }
  } else {
    const currentWords = current.split(/\s+/).filter(Boolean)
    const sessionTitle = titles.find((title) => {
      const words = title.split(/\s+/).filter(Boolean)
      return words.length >= 2 && words.length <= maxWords && validateSessionTitle(title).ok
    })
    if (currentWords.length >= 2) rawName = current
    else if (sessionTitle) rawName = sessionTitle
    else if (current) rawName = `${current} project`
    else rawName = "Project workspace"
  }
  const name = finalizeName(rawName, maxWords)
  if (!name) return null
  const haystack = [current, project, input.firstPrompt || "", ...titles].join(" ").toLowerCase()
  let icon: PickIcon = "sparkles"
  for (const [candidate, pattern] of ICON_RULES) {
    if (pattern.test(haystack) && (PICK_ICONS as readonly string[]).includes(candidate)) {
      icon = candidate
      break
    }
  }
  return { name, icon }
}

export function describeModelError(error: any): string {
  const raw = error && error.message ? String(error.message) : String(error == null ? "" : error)
  if (/rate.?limit|usage limit|quota|429/i.test(raw)) {
    return "Free model quota is exhausted or rate-limited right now."
  }
  if (/ModelNotFound|model not found/i.test(raw)) return "That free model is not available right now."
  if (/timed? ?out|abort/i.test(raw)) return "The free model took too long to answer."
  return clip(raw, 240) || "The free model could not answer."
}

export function isModelUnavailable(error: any): boolean {
  const raw = error && error.message ? String(error.message) : String(error == null ? "" : error)
  return /ModelNotFound|model not found/i.test(raw)
}
