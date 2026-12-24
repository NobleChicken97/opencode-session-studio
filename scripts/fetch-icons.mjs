// Fetch the pinned Lucide icon subset into gui/icons and normalise it for OpenCode plugins.
// Usage: node scripts/fetch-icons.mjs
import { mkdir, readdir, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

export const LUCIDE_VERSION = "1.96.0"

export const ICON_NAMES = [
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
  "archive",
  "archive-restore",
  "arrow-up-down",
  "check",
  "chevron-down",
  "chevron-right",
  "eye",
  "eye-off",
  "loader-circle",
  "refresh-cw",
  "trash-2",
  "triangle-alert",
]

function normalizeSvg(name, raw) {
  const match = raw.match(/<svg[^>]*>([\s\S]*?)<\/svg>/i)
  if (!match) throw new Error(`${name}: not an SVG`)
  const inner = match[1]
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\sclass="[^"]*"/g, "")
    .replace(/\sdata-lucide="[^"]*"/g, "")
    .replace(/\sstyle="[^"]*"/g, "")
    .trim()
  if (!inner) throw new Error(`${name}: empty SVG body`)
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" ' +
    'stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
    inner +
    "</svg>\n"
  )
}

async function main() {
  const here = path.dirname(fileURLToPath(import.meta.url))
  const outDir = path.join(here, "..", "gui", "icons")
  await mkdir(outDir, { recursive: true })
  // OpenCode Desktop registers at most 64 custom SVG icons per plugin
  // (MAX_ICONS_PER_PLUGIN); extra files are ignored and their names fall back to
  // the folder glyph. Keep the pack at or below that hard limit.
  if (ICON_NAMES.length > 64) throw new Error(`icon pack has ${ICON_NAMES.length} icons; OpenCode Desktop allows 64 per plugin`)
  const base = `https://unpkg.com/lucide-static@${LUCIDE_VERSION}`
  const failed = []
  for (const name of ICON_NAMES) {
    try {
      const res = await fetch(`${base}/icons/${name}.svg`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const raw = await res.text()
      await writeFile(path.join(outDir, `${name}.svg`), normalizeSvg(name, raw), "utf8")
    } catch (error) {
      failed.push(`${name}: ${error.message}`)
    }
  }
  const licenseRes = await fetch(`${base}/LICENSE`)
  if (!licenseRes.ok) throw new Error(`LICENSE: HTTP ${licenseRes.status}`)
  const license = await licenseRes.text()
  await writeFile(path.join(outDir, "LICENSE-lucide.txt"), license, "utf8")
  const wanted = new Set(ICON_NAMES.map((name) => `${name}.svg`))
  for (const file of await readdir(outDir)) {
    if (file.endsWith(".svg") && !wanted.has(file)) await rm(path.join(outDir, file), { force: true })
  }
  console.log(`fetched ${ICON_NAMES.length - failed.length}/${ICON_NAMES.length} icons from lucide-static@${LUCIDE_VERSION}`)
  if (failed.length) {
    console.error("failed:", failed.join("; "))
    process.exitCode = 1
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}
