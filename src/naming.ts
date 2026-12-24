// Session Studio naming helpers.
// Pure functions shared by the server plugin and the test suite.

export const MAX_TITLE_CHARS = 60
export const MAX_TITLE_WORDS = 7
export const MIN_TITLE_WORDS = 2

const GENERIC_TITLES = new Set([
  "new session",
  "new chat",
  "untitled",
  "untitled session",
  "session",
  "chat",
  "task",
  "agent",
  "handoff",
  "conversation",
  "new task",
  "test",
])

const LEADING_FILLERS = [
  /^(?:hey|hi|hello|yo|ok|okay)\b[\s,!:.-]*/i,
  /^(?:please|pls|kindly)\b[\s,]+/i,
  /^(?:can|could|would|will)\s+you(?:\s+please)?\b[\s,]*/i,
  /^(?:can|could)\s+we\b[\s,]*/i,
  /^(?:help\s+me(?:\s+to)?|i\s+need\s+(?:help\s+)?to|i\s+need|i\s+want\s+to|i\s+want|i\s+wanna|i'?d\s+like\s+to|i\s+would\s+like\s+to|we\s+want\s+to|we\s+need\s+to|let'?s|lets)\b[\s,]+/i,
]

const TRAILING_STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "as",
  "at",
  "by",
  "for",
  "from",
  "in",
  "of",
  "on",
  "or",
  "the",
  "to",
  "with",
])

const QUOTES = new Set(['"', "'", "`", "\u201c", "\u201d", "\u2018", "\u2019"])

const PRONOUN_WORDS = new Set(["it", "this", "that", "them", "those", "these", "me", "us", "stuff", "things", "thing", "everything"])

function stripWrappingQuotes(value: string): string {
  let text = value.trim()
  while (text.length >= 2) {
    const first = text[0]
    const last = text[text.length - 1]
    if (QUOTES.has(first) && QUOTES.has(last)) {
      text = text.slice(1, -1).trim()
      continue
    }
    break
  }
  return text
}

function cutAtWordBoundary(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text
  const cut = text.slice(0, maxChars)
  const space = cut.lastIndexOf(" ")
  return (space > 0 ? cut.slice(0, space) : cut).trim()
}

/** Clean a title the assistant supplied: one line, no wrapping quotes, no trailing punctuation. */
export type TitleValidation =
  | { ok: true; title: string }
  | { ok: false; title: string; error: string }

/** Clean a title the assistant supplied: one line, no wrapping quotes, no trailing punctuation. */
export function sanitizeSessionTitle(raw: unknown): string {
  if (typeof raw !== "string") return ""
  let text = raw
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
  text = stripWrappingQuotes(text)
  text = text.replace(/[.!?;:,]+$/g, "").trim()
  text = stripWrappingQuotes(text)
  text = cutAtWordBoundary(text, MAX_TITLE_CHARS)
  text = stripWrappingQuotes(text)
  text = text.replace(/[.!?;:,]+$/g, "").trim()
  return text
}

/** Validate a title supplied through the name_session tool. */
export function validateSessionTitle(raw: unknown): TitleValidation {
  const title = sanitizeSessionTitle(raw)
  if (!title) {
    return { ok: false, title, error: "The title is empty. Use 2 to 7 descriptive words." }
  }
  const words = title.split(/\s+/).filter(Boolean)
  if (words.length < MIN_TITLE_WORDS) {
    return { ok: false, title, error: "Use at least 2 words that describe the task, not a single generic label." }
  }
  if (words.length > MAX_TITLE_WORDS) {
    return { ok: false, title, error: `Use at most ${MAX_TITLE_WORDS} words; currently ${words.length}.` }
  }
  if (title.length > MAX_TITLE_CHARS) {
    return { ok: false, title, error: `Keep the title at or under ${MAX_TITLE_CHARS} characters.` }
  }
  if (GENERIC_TITLES.has(title.toLowerCase())) {
    return { ok: false, title, error: "That title is too generic. Name the concrete task or topic." }
  }
  return { ok: true, title }
}

/** True when an auto-generated title is worth replacing. */
export function needsPolish(title: unknown): boolean {
  const clean = sanitizeSessionTitle(title)
  if (!clean) return true
  return GENERIC_TITLES.has(clean.toLowerCase())
}

function stripLeadingFillers(text: string): string {
  let current = text.trim()
  for (let pass = 0; pass < 6; pass += 1) {
    let changed = false
    for (const pattern of LEADING_FILLERS) {
      const next = current.replace(pattern, "").trim()
      if (next !== current) {
        current = next
        changed = true
      }
    }
    if (!changed) break
  }
  return current
}

function preparePromptText(text: unknown): string {
  if (typeof text !== "string") return ""
  let current = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[\u0000-\u001f\u007f]+/g, "\n")
    .trim()
  // First non-empty line, without blockquote, heading, bullet or list-number markers.
  // Only real markers are stripped, so prompts like "3D printing" or "2026 roadmap" keep their digits.
  const lines = current.split(/\n+/).map((line) => line.trim()).filter(Boolean)
  if (lines.length === 0) return ""
  current = lines[0].replace(/^(?:>\s*|#+\s+|[*+-]\s+|\d+[.)]\s+)+/, "").trim()
  return current
}

function capitalizeFirst(text: string): string {
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (/[a-zA-Z]/.test(char)) {
      return text.slice(0, index) + char.toUpperCase() + text.slice(index + 1)
    }
  }
  return text
}

/**
 * Derive a concise deterministic title from a user's first prompt.
 * Returns null when the prompt is too thin to improve on a generic title.
 */
export function suggestTitleFromPrompt(text: unknown): string | null {
  const prepared = preparePromptText(text)
  if (!prepared) return null
  let current = stripLeadingFillers(prepared)
  if (!current) return null
  // Keep only the first sentence or clause.
  const sentence = current.split(/(?<=[.!?])\s+|\s+[—–-]\s+|\n/)[0]
  current = stripLeadingFillers(sentence)
  current = current.replace(/\s+/g, " ").replace(/[.!?;:,]+$/g, "").trim()
  current = stripWrappingQuotes(current)
  const words = current.split(/\s+/).filter(Boolean)
  if (words.length === 0) return null
  let kept = words.slice(0, MAX_TITLE_WORDS)
  while (kept.length > MIN_TITLE_WORDS && TRAILING_STOP_WORDS.has(kept[kept.length - 1].toLowerCase())) {
    kept.pop()
  }
  let candidate = kept.join(" ")
  candidate = cutAtWordBoundary(candidate, MAX_TITLE_CHARS)
  const finalWords = candidate.split(/\s+/).filter(Boolean)
  if (finalWords.length < MIN_TITLE_WORDS) return null
  if (finalWords.length === 2 && PRONOUN_WORDS.has(finalWords[1].toLowerCase())) return null
  if (candidate.length < 6) return null
  candidate = capitalizeFirst(candidate)
  if (GENERIC_TITLES.has(candidate.toLowerCase())) return null
  return candidate
}

function collectText(value: any, depth: number, out: string[]): void {
  if (value == null || depth > 5) return
  if (typeof value === "string") {
    const trimmed = value.trim()
    if (trimmed) out.push(trimmed)
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) collectText(item, depth + 1, out)
    return
  }
  if (typeof value !== "object") return
  const type = typeof value.type === "string" ? value.type : ""
  if ((type === "text" || type === "input_text") && typeof value.text === "string") {
    collectText(value.text, depth + 1, out)
    return
  }
  if (typeof value.text === "string" && !value.parts && !value.content) {
    collectText(value.text, depth + 1, out)
    return
  }
  if (value.parts) collectText(value.parts, depth + 1, out)
  if (value.content) collectText(value.content, depth + 1, out)
  if (!value.parts && !value.content && value.message) collectText(value.message, depth + 1, out)
}

function roleFromType(value: any): string {
  if (!value || typeof value !== "object" || typeof value.type !== "string") return ""
  const type = value.type.toLowerCase()
  return type === "user" || type === "assistant" || type === "system" ? type : ""
}

function messageRole(message: any): string {
  if (!message || typeof message !== "object") return ""
  // Real Session.Message.User / client messages carry the role in `type` ("user", "assistant",
  // "system"), not in `role`.
  const typed = roleFromType(message)
  if (typed) return typed
  if (message.message && typeof message.message === "object") {
    const nestedTyped = roleFromType(message.message)
    if (nestedTyped) return nestedTyped
  }
  if (message.info && typeof message.info === "object") {
    const infoTyped = roleFromType(message.info)
    if (infoTyped) return infoTyped
  }
  if (typeof message.role === "string") return message.role
  if (message.info && typeof message.info.role === "string") return message.info.role
  if (message.message && typeof message.message.role === "string") return message.message.role
  return ""
}

function messageText(message: any): string {
  const out: string[] = []
  if (!message || typeof message !== "object") return ""
  if (message.parts) collectText(message.parts, 0, out)
  if (message.content) collectText(message.content, 0, out)
  if (typeof message.text === "string") collectText(message.text, 0, out)
  if (message.message) {
    if (message.message.parts) collectText(message.message.parts, 0, out)
    if (message.message.content) collectText(message.message.content, 0, out)
  }
  if (message.info) {
    if (message.info.parts) collectText(message.info.parts, 0, out)
    if (message.info.content) collectText(message.info.content, 0, out)
  }
  return out.join(" ").replace(/\s+/g, " ").trim()
}

/** Messages from a context array or the wrappers a server may return: {messages}, {data}, {data:{messages}}. */
function messageArray(messages: unknown): any[] {
  if (Array.isArray(messages)) return messages
  if (!messages || typeof messages !== "object") return []
  const box = messages as Record<string, any>
  if (Array.isArray(box.messages)) return box.messages
  if (Array.isArray(box.data)) return box.data
  if (box.data && typeof box.data === "object") {
    if (Array.isArray(box.data.messages)) return box.data.messages
    if (Array.isArray(box.data.data)) return box.data.data
  }
  return []
}

/** Return the first user message's text from a session context array or wrapper. */
export function extractFirstUserText(messages: unknown): string {
  for (const message of messageArray(messages)) {
    if (messageRole(message) !== "user") continue
    const text = messageText(message)
    if (text) return text
  }
  return ""
}

/** Derive a polished title from stored session messages. */
export function suggestTitleFromMessages(messages: unknown): string | null {
  return suggestTitleFromPrompt(extractFirstUserText(messages))
}
