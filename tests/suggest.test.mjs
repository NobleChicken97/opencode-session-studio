import test from "node:test"
import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import {
  PICK_ICONS,
  SUGGEST_MODELS,
  buildSuggestionPrompt,
  parseSuggestion,
  localSuggestion,
  describeModelError,
  isModelUnavailable,
} from "../src/suggest.ts"

const require = createRequire(import.meta.url)
const art = require("../gui/icon-art.js")

function guiPickIcons() {
  const source = readFileSync(new URL("../gui/init.js", import.meta.url), "utf8")
  const match = source.match(/const PICK_ICONS = Object\.freeze\(\[([\s\S]*?)\]\)/)
  assert.ok(match, "PICK_ICONS array present in gui/init.js")
  return [...match[1].matchAll(/"([^"]+)"/g)].map((item) => item[1])
}

test("server icon suggestions stay in sync with the GUI picker", () => {
  assert.deepEqual([...PICK_ICONS], guiPickIcons())
  assert.equal(PICK_ICONS.length, 52)
  const bundled = new Set(art.iconNames())
  for (const name of PICK_ICONS) assert.ok(bundled.has(name), `picker icon ${name} must have a bundled SVG file`)
})

test("free model list uses only opencode zero-cost models", () => {
  assert.ok(SUGGEST_MODELS.length >= 3)
  for (const model of SUGGEST_MODELS) {
    assert.equal(model.providerID, "opencode")
    assert.match(model.id, /free|pickle/)
  }
})

test("buildSuggestionPrompt includes rules, icon list and truncated context", () => {
  const prompt = buildSuggestionPrompt({
    kind: "session",
    currentName: "handoff",
    projectName: "fixing",
    sessionTitles: ["Build session studio plugin"],
    firstPrompt: "x".repeat(900),
  })
  assert.match(prompt, /Return ONLY one JSON object/)
  assert.ok(prompt.includes("rocket"))
  assert.ok(prompt.includes("terminal"))
  assert.ok(prompt.includes("kind: session"))
  assert.ok(prompt.includes("current name: handoff"))
  assert.ok(prompt.includes("project name: fixing"))
  assert.ok(prompt.includes("session titles: Build session studio plugin"))
  const longLine = prompt.split("\n").find((line) => line.startsWith("first user prompt:"))
  assert.ok(longLine)
  assert.ok(longLine.length <= "first user prompt: ".length + 400)
  assert.ok(!prompt.includes("mimo-v2.6-flash-free"))
})

test("parseSuggestion accepts clean or fenced JSON and validates names and icons", () => {
  assert.deepEqual(parseSuggestion('{"name":"Build session studio hub","icon":"rocket"}', "session"), {
    ok: true,
    name: "Build session studio hub",
    icon: "rocket",
  })
  const fenced = '```json\n{"name": "Fix login race", "icon": "BUG"}\n```'
  assert.deepEqual(parseSuggestion(fenced, "session"), { ok: true, name: "Fix login race", icon: "bug" })
  assert.equal(parseSuggestion('{"name":"one","icon":"rocket"}', "session").ok, false)
  assert.equal(parseSuggestion('{"name":"handoff","icon":"rocket"}', "session").ok, false)
  assert.equal(parseSuggestion('{"name":"one two three four five six","icon":"rocket"}', "project").ok, false)
  assert.equal(parseSuggestion('{"name":"one two three four five six","icon":"rocket"}', "session").ok, true)
  assert.equal(parseSuggestion('{"name":"Valid name","icon":"not-an-icon"}', "session").ok, false)
  assert.equal(parseSuggestion("no json here", "session").ok, false)
  assert.equal(parseSuggestion('{"name":"   ","icon":"rocket"}', "session").ok, false)
})

test("localSuggestion derives a useful fallback name and icon", () => {
  const session = localSuggestion({
    kind: "session",
    currentName: "handoff",
    projectName: "fixing",
    firstPrompt: "please fix the login race condition",
  })
  assert.deepEqual(session, { name: "Fix the login race condition", icon: "bug" })

  const project = localSuggestion({
    kind: "project",
    currentName: "widgets",
    sessionTitles: ["Build session studio plugin"],
  })
  assert.deepEqual(project, { name: "Build session studio plugin", icon: "package" })

  const fallback = localSuggestion({ kind: "project", currentName: "widgets" })
  assert.deepEqual(fallback, { name: "Widgets project", icon: "sparkles" })

  const sessionFallback = localSuggestion({ kind: "session", currentName: "handoff", projectName: "fixing" })
  assert.deepEqual(sessionFallback, { name: "Handoff in fixing", icon: "sparkles" })

  for (const prompt of ["ui design polish", "review security auth", "deploy server api", "fix failing tests"]) {
    const result = localSuggestion({ kind: "session", currentName: "handoff", firstPrompt: prompt })
    assert.ok(result)
    assert.ok(PICK_ICONS.includes(result.icon), `icon ${result.icon} must be in PICK_ICONS`)
  }

  const design = localSuggestion({
    kind: "session",
    currentName: "handoff",
    firstPrompt: "Improve the UI layout and CSS theme",
  })
  assert.equal(design?.icon, "palette")

  const game = localSuggestion({
    kind: "session",
    currentName: "handoff",
    firstPrompt: "Build a fun game prototype",
  })
  assert.equal(game?.icon, "puzzle")
})

test("model error helpers classify quota, missing models and timeouts", () => {
  const quota = new Error("Free usage limit reached (429)")
  assert.match(describeModelError(quota), /Free model quota/)
  assert.equal(isModelUnavailable(quota), false)
  const missing = new Error("ModelNotFoundError: Model not found")
  assert.match(describeModelError(missing), /not available/)
  assert.equal(isModelUnavailable(missing), true)
  assert.match(describeModelError(new Error("request timed out")), /too long/)
  assert.equal(describeModelError(null), "The free model could not answer.")
})
