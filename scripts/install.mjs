// Copy the built plugin and skill into the global OpenCode config directory.
// Usage: node scripts/install.mjs
import { cp, mkdir, readdir, rm, stat } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.join(HERE, "..")
const CONFIG = path.join(os.homedir(), ".config", "opencode")
const PLUGIN_TARGET = path.join(CONFIG, "plugins", "session-studio")
const SKILL_TARGET = path.join(CONFIG, "skills", "session-naming")

const ENTRIES = ["package.json", "src", "gui", "skill", "README.md", "LICENSE", "THIRD_PARTY_NOTICES.md", "CHANGELOG.md"]

async function exists(target) {
  try {
    await stat(target)
    return true
  } catch {
    return false
  }
}

async function main() {
  await mkdir(PLUGIN_TARGET, { recursive: true })
  for (const entry of ENTRIES) {
    const source = path.join(ROOT, entry)
    if (!(await exists(source))) continue
    await cp(source, path.join(PLUGIN_TARGET, entry), { recursive: true, force: true })
  }
  // Mirror baked icon files so removed pack entries do not linger in the installed copy.
  const sourceIcons = await readdir(path.join(ROOT, "gui", "icons"))
  const wantedIcons = new Set(sourceIcons.filter((file) => file.endsWith(".svg")))
  const targetIcons = path.join(PLUGIN_TARGET, "gui", "icons")
  for (const file of await readdir(targetIcons)) {
    if (file.endsWith(".svg") && !wantedIcons.has(file)) await rm(path.join(targetIcons, file), { force: true })
  }
  await mkdir(SKILL_TARGET, { recursive: true })
  await cp(path.join(ROOT, "skill", "SKILL.md"), path.join(SKILL_TARGET, "SKILL.md"), { force: true })
  console.log(`plugin -> ${PLUGIN_TARGET}`)
  console.log(`skill  -> ${path.join(SKILL_TARGET, "SKILL.md")}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
