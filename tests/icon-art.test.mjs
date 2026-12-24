import test from "node:test"
import assert from "node:assert/strict"
import { readdirSync } from "node:fs"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const art = require("../gui/icon-art.js")

test("toBase64 matches Buffer for representative strings", () => {
  for (const sample of ["", "a", "ab", "abc", "OpenCode Session Studio", "<svg/>"]) {
    assert.equal(art.toBase64(sample), Buffer.from(sample, "utf8").toString("base64"))
  }
})

test("icon pack exposes identity icons and draws valid project badges", () => {
  const names = art.iconNames()
  assert.ok(names.includes("rocket"))
  assert.ok(names.includes("layout-grid"))
  assert.ok(names.length >= 60)
  const svg = art.badgeSvg("rocket", "#6366f1")
  assert.ok(svg.includes('viewBox="0 0 64 64"'))
  assert.ok(svg.includes('fill="#6366f1"'))
  assert.ok(svg.includes('stroke="#ffffff"'))
  assert.equal(art.badgeSvg("rocket", "not-a-color").includes('fill="#6366f1"'), true)
  const url = art.badgeDataUrl("rocket", "#0ea5e9")
  assert.ok(url.startsWith("data:image/svg+xml;base64,"))
  const decoded = Buffer.from(url.slice("data:image/svg+xml;base64,".length), "base64").toString("utf8")
  assert.ok(decoded.startsWith("<svg"))
})

test("plugin icon files stay within OpenCode Desktop's 64-icon limit and cover every action", () => {
  const dir = new URL("../gui/icons/", import.meta.url)
  const files = readdirSync(dir).filter((name) => name.endsWith(".svg"))
  assert.equal(files.length, 64, "OpenCode registers at most 64 custom SVG icons per plugin")
  const names = art.iconNames()
  assert.equal(names.length, 64)
  for (const name of [
    "pin",
    "pencil",
    "palette",
    "sparkles",
    "trash-2",
    "loader-circle",
    "triangle-alert",
    "chevron-down",
    "chevron-right",
    "arrow-up-down",
    "refresh-cw",
    "eye",
    "eye-off",
    "folder",
    "shield",
    "network",
    "microscope",
    "cloud-sun",
    "book-open",
    "inbox",
    "trophy",
    "test-tube",
    "graduation-cap",
    "layout-grid",
    "search",
  ]) {
    assert.ok(names.includes(name), `missing bundled icon ${name}`)
  }
})
