import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import {
  extractFirstUserText,
  needsPolish,
  suggestTitleFromPrompt,
  validateSessionTitle,
} from "./naming.ts"
import { SessionStudioRpc } from "./rpc.ts"
import {
  SUGGEST_MODELS,
  buildSuggestionPrompt,
  describeModelError,
  isModelUnavailable,
  localSuggestion,
  parseSuggestion,
  type SuggestKind,
} from "./suggest.ts"

const PLUGIN_ID = "session-studio"
const SKILL_ID = "session-naming"
const SKILL_PATH = fileURLToPath(new URL("../skill/SKILL.md", import.meta.url))
const SKILL_DESCRIPTION =
  "Give the current OpenCode session a short, descriptive title with the name_session tool. " +
  "Use at the start of a task once its real goal is clear, or again if the work changes direction; " +
  "avoid generic names such as handoff, startups, new session, or a raw copy of the first prompt."

/** Split SKILL.md into its frontmatter description and its body (frontmatter removed). */
function parseSkillFile(raw: string): { description: string; content: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(raw)
  if (!match) return { description: SKILL_DESCRIPTION, content: raw.trim() }
  const lines = match[1].split(/\r?\n/)
  let description = ""
  for (let index = 0; index < lines.length; index += 1) {
    const hit = /^description:\s*(.*)$/.exec(lines[index])
    if (!hit) continue
    const first = hit[1].trim()
    if (first && first !== ">" && first !== ">-" && first !== "|" && first !== "|-") {
      description = first.replace(/^["']|["']$/g, "")
      break
    }
    const parts: string[] = []
    for (let next = index + 1; next < lines.length; next += 1) {
      const line = lines[next]
      if (!line.trim() || !/^\s+/.test(line)) break
      parts.push(line.trim())
    }
    description = parts.join(" ")
    break
  }
  return { description: description || SKILL_DESCRIPTION, content: raw.slice(match[0].length).trim() }
}

/** Register the bundled session-naming skill from the server plugin. Best-effort only. */
async function registerSkill(ctx: any): Promise<void> {
  try {
    if (!ctx || !ctx.skill || typeof ctx.skill.transform !== "function") return
    const raw = await readFile(SKILL_PATH, "utf8")
    const parsed = parseSkillFile(raw)
    await ctx.skill.transform((editor: any) => {
      editor.add({
        id: SKILL_ID,
        name: SKILL_ID,
        description: parsed.description,
        path: SKILL_PATH,
        content: parsed.content,
      })
    })
  } catch {
    // Skill registration is an enhancement; the install script also copies the skill file.
  }
}

function combineSignal(parent: any, seconds: number): any {
  const signals: any[] = []
  if (parent) signals.push(parent)
  try {
    const timeout = (AbortSignal as any).timeout
    if (typeof timeout === "function") signals.push(timeout(seconds * 1000))
  } catch {
    // AbortSignal.timeout is optional.
  }
  if (signals.length === 0) return undefined
  if (signals.length === 1) return signals[0]
  try {
    const anySignal = (AbortSignal as any).any
    if (typeof anySignal === "function") return anySignal(signals)
  } catch {
    // Fall back to the first signal.
  }
  return signals[0]
}

async function generateText(ctx: any, prompt: string, model: any, signal: any): Promise<{ text?: string }> {
  const experimental = ctx.experimental && ctx.experimental.generate && typeof ctx.experimental.generate.text === "function"
    ? ctx.experimental.generate
    : null
  const legacy = ctx.generate && typeof ctx.generate.text === "function" ? ctx.generate : null
  const service = experimental || legacy
  if (!service) throw new Error("Text generation is not available on this server.")
  return service.text({ model, prompt }, { signal })
}

function eventPayload(event: any): { sessionID?: string; title?: string } {
  if (!event || typeof event !== "object") return {}
  const data = event.data && typeof event.data === "object" ? event.data : event.properties
  if (!data || typeof data !== "object") return {}
  return { sessionID: data.sessionID, title: data.title }
}

// The host treats a plugin definition as a plain object (`Plugin.define` is identity);
// keeping the runtime import out of the published package avoids shipping its CLI dependency tree.
export default {
  id: PLUGIN_ID,
  async setup(ctx: any) {
    // Skill: lets the model discover session-naming even when the package is installed with
    // `opencode plugin add` and no global skill file was copied.
    await registerSkill(ctx)

    // RPC: lets the Desktop hub ask a free OpenCode model for a name + icon suggestion.
    let rpcRegistration: any = null
    try {
      if (ctx.rpc && typeof ctx.rpc.register === "function") {
        rpcRegistration = await ctx.rpc.register(SessionStudioRpc, {
          suggest: async (input: any, context: any) => {
            const kind: SuggestKind = input && input.kind === "project" ? "project" : "session"
            const currentName = input && typeof input.currentName === "string" ? input.currentName : ""
            const projectName = input && typeof input.projectName === "string" ? input.projectName : ""
            const sessionTitles = input && Array.isArray(input.sessionTitles)
              ? input.sessionTitles.filter((title: any) => typeof title === "string").slice(0, 12)
              : []
            let firstPrompt = ""
            if (kind === "session" && input && typeof input.id === "string") {
              try {
                const messages = await ctx.session.context({ sessionID: input.id })
                firstPrompt = extractFirstUserText(messages)
              } catch {
                // Fall back to the current title.
              }
            }
            const suggestionInput = { kind, currentName, projectName, sessionTitles, firstPrompt }
            const prompt = buildSuggestionPrompt(suggestionInput)
            let lastError: any = null
            for (let index = 0; index < SUGGEST_MODELS.length; index += 1) {
              const model = SUGGEST_MODELS[index]
              try {
                const result = await generateText(ctx, prompt, model, combineSignal(context && context.signal, 35))
                const parsed = parseSuggestion(result && typeof result.text === "string" ? result.text : "", kind)
                if (parsed.ok) return { name: parsed.name, icon: parsed.icon, source: "model" }
                lastError = new Error(parsed.error)
                break
              } catch (error: any) {
                lastError = error
                if (!isModelUnavailable(error) || index === SUGGEST_MODELS.length - 1) break
              }
            }
            const local = localSuggestion(suggestionInput)
            if (local) return { name: local.name, icon: local.icon, source: "local" }
            const message = describeModelError(lastError)
            if (context && typeof context.error === "function") {
              return context.error("generation_failed", message, { message })
            }
            throw new Error(message)
          },
        })
      }
    } catch {
      // RPC is optional; the tool and skill still load if the host predates it.
      rpcRegistration = null
    }

    // Tool: lets the assistant set a concise, descriptive title for the current session.
    await ctx.tool.transform((editor: any) => {
      editor.add({
        name: "name_session",
        description:
          "Rename the current OpenCode session to a concise, descriptive title. " +
          "Use 2-7 words describing the concrete task or topic (not a generic label like handoff or session). " +
          "Call it once intent is clear, or again when the task substantially changes focus.",
        input: {
          type: "object",
          properties: {
            title: {
              type: "string",
              description: "New session title: 2-7 words, at most 60 characters, describing the concrete task.",
            },
          },
          required: ["title"],
          additionalProperties: false,
        },
        execute: async (input: any, context: any) => {
          const sessionID = context && typeof context.sessionID === "string" ? context.sessionID : ""
          if (!sessionID) return { content: "Session Studio could not find the current session." }
          const checked = validateSessionTitle(input && input.title)
          if (!checked.ok) return { content: `Title not changed: ${checked.error}` }
          try {
            const session = await ctx.session.get({ sessionID })
            if (session && (session.parentID || session.parentId)) {
              return { content: "Session Studio names root sessions only; skipped this subagent session." }
            }
            await ctx.session.update({ sessionID, title: checked.title })
            return { content: `Session renamed to "${checked.title}".` }
          } catch (error: any) {
            const message = error && error.message ? error.message : String(error)
            return { content: `Session Studio could not rename the session: ${message}` }
          }
        },
      })
    })

    // Polish very generic titles after the server generates them, using the stored first prompt.
    const controller = new AbortController()
    let stopped = false
    const pending = new Set<string>()

    const polish = async (sessionID: string, title: string) => {
      if (stopped || pending.has(sessionID) || !needsPolish(title)) return
      pending.add(sessionID)
      try {
        const messages = await ctx.session.context({ sessionID })
        const first = extractFirstUserText(messages)
        const suggestion = suggestTitleFromPrompt(first)
        if (!suggestion || suggestion === title) return
        const checked = validateSessionTitle(suggestion)
        if (!checked.ok) return
        await ctx.session.update({ sessionID, title: checked.title })
      } catch {
        // Polishing is best-effort and must never disturb the session.
      } finally {
        pending.delete(sessionID)
      }
    }

    void (async () => {
      try {
        for await (const event of ctx.event.subscribe({
          types: ["session.renamed"],
          signal: controller.signal,
        })) {
          if (stopped) break
          const payload = eventPayload(event)
          if (!payload.sessionID || typeof payload.title !== "string") continue
          void polish(payload.sessionID, payload.title)
        }
      } catch {
        // An aborted subscription during shutdown is expected.
      }
    })()

    return () => {
      stopped = true
      controller.abort()
      try {
        if (rpcRegistration && typeof rpcRegistration.dispose === "function") {
          const pendingDispose = rpcRegistration.dispose()
          if (pendingDispose && typeof pendingDispose.catch === "function") pendingDispose.catch(() => {})
        }
      } catch {
        // Cleanup is best-effort.
      }
    }
  },
}
