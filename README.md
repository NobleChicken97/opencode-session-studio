# Session Studio for OpenCode Desktop

[![npm version](https://img.shields.io/npm/v/opencode-session-studio)](https://www.npmjs.com/package/opencode-session-studio)
[![CI](https://github.com/NobleChicken97/opencode-session-studio/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/NobleChicken97/opencode-session-studio/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A project, session and subagent hub for OpenCode Desktop, with custom icons and colors, renaming, pinning, archiving, hiding, confirmed deletion, and a session-naming tool. Open source on [GitHub](https://github.com/NobleChicken97/opencode-session-studio) and [npm](https://www.npmjs.com/package/opencode-session-studio).

Session Studio is an OpenCode plugin with two halves:

- **Server plugin** (`src/index.ts`): registers the `name_session` tool and the bundled `session-naming` skill, and polishes generic server-generated session titles.
- **Desktop GUI plugin** (`gui/plugin.toml` and `gui/`): adds the Session Studio hub dialog, a titlebar button, commands, native session-row menu items, and a 64-icon pack.

## Features

- **One tree for your work:** projects -> root sessions -> subagents, with live working state, session/agent labels, dates and times, subagent counts and collapsible branches.
- **Search and filters:** search by session title, agent, working directory, project name, path or project ID; filter by All, Pinned, Archived or Hidden; select a project to scope the tree.
- **Icons and colors:** 64-icon Lucide bundle (the maximum OpenCode Desktop registers per plugin), with 52 identity icons and 20 accent colors in the picker. Session icons render in the hub; project icons are saved natively as a 64x64 SVG badge (`icon.override`) plus `color` and the hub derives its project icons from that native data when local prefs are missing.
- **Rename:** rename sessions and projects from the hub or the native session-row menu. Renaming a project changes its display name only; the folder on disk is not touched.
- **Pin, archive, hide:** pin a session for a pin icon in the hub and a native star badge (`★`) in the session list; archive and restore sessions; hide a session from the native sidebar list and restore it from the Hidden filter. Projects can be hidden from the hub's project list and restored from the Hidden filter.
- **Delete with confirmation:** deleting a session always asks first. If the session has subagents in the full session tree (even when filters hide them), the dialog warns that they will be deleted with it. Deletion cannot be undone. Projects cannot be deleted; OpenCode exposes no project deletion API.
- **Native entry points:** titlebar **Studio** button, `Session Studio: Open hub` command (`Mod+Shift+M`, slash `/studio`), commands to rename the current session and pin/unpin it, and right-click actions on native session rows.
- **Session naming:** `name_session` tool plus a bundled `session-naming` skill registered by the server plugin, for concise 2-7 word root-session titles. Generic titles produced by the server are automatically polished from the first user prompt.
- **Local state:** icon/color choices and pinned/hidden flags live in the GUI plugin's local Store (`state`), keyed by session or project ID.
- **Zero runtime dependencies:** the server plugin exports plain definitions and uses Node built-ins only; TypeScript and `@types/node` are dev dependencies, so the published package has no transitive dependency tree.

## Install

### Install from npm

Install the published package with the OpenCode CLI:

```sh
opencode plugin add opencode-session-studio
```

Or add `"opencode-session-studio"` to the `plugins` array in `opencode.jsonc`. Then approve or enable Session Studio when OpenCode Desktop asks. The package includes `skill/SKILL.md` and the server plugin registers the `session-naming` skill automatically, so published installs need no separate skill copy.

### Install from GitHub Packages (mirror)

The package is also mirrored to GitHub Packages as `@noblechicken97/opencode-session-studio`. GitHub's npm registry requires authentication even for public packages. After logging in to GitHub's npm registry and pointing the scope at it:

```sh
npm login --registry=https://npm.pkg.github.com
npm config set @noblechicken97:registry https://npm.pkg.github.com
opencode plugin add @noblechicken97/opencode-session-studio
```

### Install from GitHub (alternative)

Clone the repository and run the install script:

```sh
git clone https://github.com/NobleChicken97/opencode-session-studio.git
cd opencode-session-studio
node scripts/install.mjs
```

The script copies the plugin package files (`package.json`, `src/`, `gui/` including icons, `skill/`, `README.md`, `LICENSE`, `THIRD_PARTY_NOTICES.md` and `CHANGELOG.md`) to `~/.config/opencode/plugins/session-studio`, and also copies `skill/SKILL.md` to `~/.config/opencode/skills/session-naming/SKILL.md`.

Then:

1. Open OpenCode Desktop. GUI plugins load from local folders such as `~/.config/opencode/plugins`.
2. On first run, approve or enable Session Studio when the app asks. The app lists where the plugin came from and the capability it requests (`server-write`). Approval is tied to the SHA-256 hash of the plugin files, so editing a file makes the app ask again.
3. Settings > Extensions > Plugins (with the app's own server selected) lists the plugin, lets you switch its desktop UI off, or reload it.
4. Changes under watched config directories reload automatically. Restart OpenCode Desktop if the new plugin folder is not picked up.

## Usage

### Open the hub

- Click **Studio** in the titlebar (the grid icon, always shown in the titlebar).
- Run `Session Studio: Open hub` from the command palette.
- Press `Mod+Shift+M`.
- Type `/studio` in the prompt.

### Hub layout

- **Left column:** heading **PROJECTS · N** shows the total number of project records; the compact **Active (N)** / **All (N)** toggle next to it shows the **current** scope and its project count (`Active (N)` when only active projects with root sessions are shown, default; `All (N)` when every project is shown, including archived, empty and temp-path ones — flagged with `archived`, `empty`, `hidden` and `temp` badges). Click the toggle to switch scopes. Below the heading is one flat list of projects (no sub-grouping by renamed/custom-icon status). Click a project to filter to it; click it again or click **Show all projects** (shown only while a project is selected) to clear. Real project rows have actions for suggest name+icon, rename, icon/color, and hide/show; the synthetic **Ungrouped** row has no project actions.
- **Sorting:** a compact sort icon (up/down arrows) on the **PROJECTS** heading cycles the single project list between **Last used** (default), **Created** (newest project-creation date first), and **A–Z** (alphabetical by display name); its tooltip names the current sort and the next click. The order applies to the left project list, the project cards on the right, and the root sessions inside each project. Renaming a project or changing its icon does not affect **Last used** (it uses session update timestamps only). Pinned sessions still come first.
- **What the numbers mean:** the header `N root sessions · M projects` counts only root sessions (subagent child sessions are excluded) and all project records. **PROJECTS · N** shows total project records; the compact scope toggle shows the current scope and its count (**Active (N)** or **All (N)**), not the target scope. Project rows have no number; a project card's `N sessions · M subagents` counts all root sessions in the project plus all subagent child sessions.
- **Filters:** **All** hides archived/hidden sessions; **Pinned**, **Archived** and **Hidden** filters auto-expand branches so matching subagents are immediately visible. To restore something after hiding it, open the **Hidden** filter, find the hidden session or project (a hidden project appears even with no hidden sessions), and click its eye button ("Show in sidebar" for sessions, "Show project" for projects).
- **Top bar:** search box ("Search sessions, projects, agents..."), compact **All**, **Pinned**, **Archived**, **Hidden** filter buttons (the active one is highlighted but the same compact height and padding as the others), a **Collapse all / Expand all** toggle, and a refresh button.
- **Tree:** projects contain root sessions; root sessions with subagents show a chevron to expand or collapse them and start collapsed the first time they are seen (expansions survive later reloads). Filter and search views auto-expand branches, and a chevron click still toggles them in those views. Click a session row to open that session in a tab. A pin icon marks pinned rows; an eye-off icon marks hidden rows; working/failed/interrupted subagents show status icons. Hover a status icon (or the row's metadata line) for its explanation: failed rows show the newest error `message` and HTTP status from the session's recent messages (`Failed: ... (HTTP 429)`), interrupted rows explain that the turn stopped early, and working rows note that a turn is in progress. Pin, hidden, archived-project and hidden-project markers also have tooltips.
- **Subagent runs:** an expanded branch shows up to 20 matching subagents at a time, followed by a `Show 50 more subagents` button, so a 183-child orchestration root no longer dumps 183 rows into the view. Root rows show subagent counts, the top agents (e.g. `orch-worker ×124, general ×58`) and failed/interrupted/working rollups from the session outcomes.
- **Session row actions:** suggest name+icon (sparkles), rename, change icon, pin/unpin, archive/restore, hide/show, delete. These appear when hovering a session row.
- **Native session row menu:** right-click a session row in the regular sidebar for `Session Studio: Open hub`, `Rename session...`, `Pin or unpin session`, `Hide or show in sidebar`, `Archive or restore session`, and `Delete session...`.

### Suggest name and icon

Hover a project or session row and click the **sparkles** button. The hub calls the server plugin RPC (`session-studio` / `suggest`), which asks a free `opencode` model (MiMo-V2.6-Flash Free first, with other free models as fallbacks) for a 2-5 word project name or 2-7 word session title plus one identity icon. The result is validated and applied: project name and native icon badge via `PATCH /api/project/:id`, or session title via `PATCH /api/session/:id` plus a hub icon.

The model receives the current name, project name where relevant, up to 12 session titles, and up to 400 characters of a session's first user prompt. Free models may retain or use data during their free period, so avoid this button on sensitive prompts. If the free model is unavailable or rate-limited, the plugin falls back to a deterministic local suggestion (name from the first prompt/title plus a keyword-matched icon) and the toast says `local fallback; free model unavailable`. It never falls back to a paid model automatically.

### Subagents and orchestration

OpenCode subagents are child sessions linked by `parentID` inside the same project; they are not separate projects. OpenCode Desktop's native lists query root sessions (`parentID=null`), so children do not normally appear as sidebar projects. The hub keeps them nested under their root session, caps each expanded branch at 20 rows, and summarizes agent/outcome counts. Many "extra projects" in the hub come from archived, empty or temp-path projects created by old runs; the default active-project scope removes them from the main list while keeping them available under **All**. Deeper nesting or worktree-based subagent teams are not present in current OpenCode; a future Runs view can promote each root + child team into its own top-level card if needed.

### Icon picker

Click a colour to apply it immediately; the picker stays open so you can try another colour or choose an icon. For a project, the plugin sends `PATCH /api/project/:id` with the generated 64x64 SVG badge data URL in the chosen colour. For a session, the colour is saved to local plugin state and tints its hub icon immediately (even before you choose a custom icon); **Remove icon** clears the session icon. When opened from the hub, the picker returns to the hub after applying an icon or closing.

### Commands

| Command | What it does | Shortcut |
| --- | --- | --- |
| `Session Studio: Open hub` | Opens the hub dialog | `Mod+Shift+M`, slash `/studio` |
| `Session Studio: Rename current session` | Prompts for a new title for the current session | - |
| `Session Studio: Pin or unpin current session` | Toggles the pin on the current session | - |

### Session naming

The server plugin registers the `name_session` tool:

```json
{ "title": "Fix Stripe webhook retries" }
```

The tool validates the title and renames the current root session through the plugin API:

- 2 to 7 words, at most 60 characters.
- Wrapping quotes, control characters, line breaks and trailing punctuation are stripped.
- Generic labels are rejected: `new session`, `new chat`, `untitled`, `untitled session`, `session`, `chat`, `task`, `agent`, `handoff`, `conversation`, `new task`, `test`.
- Subagent sessions are skipped; only root sessions are renamed.

The bundled `session-naming` skill (`skill/SKILL.md`) is registered automatically by the server plugin, so it is available in published installs and local plugin folders that include `skill/`. Local installs also copy it to `~/.config/opencode/skills/session-naming/SKILL.md`; it tells the assistant when and how to call `name_session`.

Separately, the server plugin subscribes to `session.renamed` events. When a new title is empty or in the generic list above, it reads the session's messages, derives a title from the first user text, validates it, and updates the session if the result is valid and different. It handles the message shape returned by the session context API (role in `type`, text in `text`/`parts`/`content`). This polish is best-effort and swallows its own errors.

## Permissions and data

- The GUI manifest requests `capabilities = ["server-write"]`. This is required for the hub to PATCH and DELETE sessions and to PATCH projects through the local OpenCode server API.
- The hub reads `GET /api/session?limit=200&order=desc` (paginated with the returned cursor) and `GET /api/project?archived=true`, and listens for `session.*` and `project.*` server events when the host supports them.
- Edits go to local endpoints only: `PATCH /api/session/:id` (title, archived), `DELETE /api/session/:id`, `PATCH /api/project/:id` (name, `icon.override`, `color`).
- Pinning, hiding and session icons are local Store state applied as native session ownership specs (`badge` `★`, `hideFromList`, icon) through the host's `Sessions` service.
- Delete requests are only sent after the confirmation dialog is accepted. Saved preferences and collapsed state for the deleted session and all of its descendants are cleared.
- The plugin makes no telemetry calls and uploads no session data on its own. The optional **Suggest name and icon** action calls the server-side RPC which sends the limited context described above to a free OpenCode model; if that fails or is rate-limited, a deterministic local fallback is used instead.
- The plugin does not modify files inside your project folders.

## Known limits (v0.1.2)

- The GUI plugin API is experimental and may change between OpenCode Desktop releases. `gui/plugin.toml` targets contract `1.22`; the plugin was exercised against OpenCode Desktop **1.1.1** (stable, bundled server CLI `2.6.7`), including live hub rendering and interactions recorded under [Manual hub check](#manual-hub-check). The Desktop GUI half still needs first-run approval in Settings > Extensions > Plugins.
- Before the GUI plugin first runs, OpenCode Desktop asks you to enable Session Studio and approve its `server-write` capability. Approval is tied to the hash of the plugin files, so editing or reinstalling local files may make Desktop ask again.
- OpenCode Desktop does not let a plugin replace the native sidebar session letter avatar or set the native tab/sidebar row background colour. Custom session icons and row colours appear in the hub; project icons render natively. A session colour also appends an approximate coloured-dot marker to the native row's badge text (`Sessions.SetOwner` badge), which is the only per-session visual styling the API exposes.
- Native pin badges and hide-from-list ownership are best-effort enhancements; if the host API refuses them, the hub continues to work.
- No project deletion API exists, so Session Studio cannot delete projects.
- Project pinning is not exposed in v0.1.2, and there are no project tags or groups yet.
- Archive and hidden filters apply to sessions; hidden projects appear only under the Hidden filter.
- The default project scope is active projects with root sessions; click the compact **Active (N)** sidebar toggle to switch to **All (N)** and see archived, empty or temp-path projects. Temp detection is a path heuristic (`Temp`/`tmp` in the project canonical path), not a semantic check.
- The hub renders visible rows directly in one scroll column and is not virtualized yet, so very large histories (thousands of sessions) may feel slower; expanded subagent branches are capped at 20 rows with a `Show 50 more subagents` button.
- Free model suggestions depend on OpenCode's free usage quota; when it is exhausted or unavailable the deterministic local fallback is used instead.

## Development

```sh
npm test                 # node --test tests/*.test.mjs
npm run typecheck        # strict tsc --noEmit over src/*.ts
npm run build:icons      # regenerate gui/icon-data.js from gui/icons/*.svg
npm run install:local    # copy the plugin and skill into ~/.config/opencode
npm run pack:check       # npm pack --dry-run
```

- Tests use Node's built-in test runner and pass without installing dependencies (verified on Node 26.13.0).
- `scripts/fetch-icons.mjs` downloads the pinned icons from `lucide-static@1.96.0` and refreshes `gui/icons/LICENSE-lucide.txt`; run it with `node scripts/fetch-icons.mjs` only when intentionally updating the icon pack.
- `gui/icon-data.js` is generated by `scripts/build-icons.mjs`; do not edit it by hand.
- `scripts/install.mjs` copies the package entries listed in its `ENTRIES` array and the skill file to the global OpenCode config directory.

### Manual hub check

Checked on 2026-12-25 against **OpenCode Desktop 1.1.1** (stable) with its bundled server CLI `2.6.7`, using throwaway sessions in a temporary project:

- **Pin:** clicking **Pin session** changed the action to **Unpin session**, showed a `Pinned` toast, and the session appeared under the **Pinned** filter.
- **Hide and restore:** **Hide from sidebar** removed the session from **All** and showed the hidden-session toast; the row then appeared under **Hidden** with **Show in sidebar**. Restoring returned it to **All** and showed `Shown in sidebar`.
- **Delete with subagents:** expanding the root showed its subagent child. **Delete session** opened a confirmation warning that `"Hub Test Delete Root" will be permanently deleted together with its subagent sessions. This cannot be undone.` Confirming removed both root and subagent and showed `Session deleted`.

The throwaway sessions, temporary project record, and empty temporary directory were removed afterward.

### Publishing (maintainers)

Releases are published automatically by GitHub Actions when a `v*` tag is pushed. `.github/workflows/publish.yml` uses npm Trusted Publishing (GitHub OIDC) with `npm publish --provenance --access public`, so no npm token or OTP is stored in the repository. Configure `NobleChicken97/opencode-session-studio` + workflow `publish.yml` as a trusted publisher on npm before the first automated release. `.github/workflows/publish-github-packages.yml` mirrors the same release to GitHub Packages as `@noblechicken97/opencode-session-studio` using the workflow's built-in `GITHUB_TOKEN` (`packages: write`), and can also be run manually from the Actions tab.

Before tagging:

```sh
npm test
npm pack --dry-run
```

Releases follow Semantic Versioning and Conventional Commits; update the version in `package.json`, `gui/plugin.toml` and `CHANGELOG.md`, push an annotated `vX.Y.Z` tag, and create a GitHub release. The publish workflow verifies the tag matches `package.json`, runs the tests, and publishes with provenance. For a manual fallback:

```sh
npm publish --access public
```

## License

This plugin is open source under the MIT License. See [LICENSE](LICENSE).

Third-party components are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Author

- **Author:** [Arpan Goyal](https://www.linkedin.com/in/arpangoyal97/)
- **LinkedIn:** [linkedin.com/in/arpangoyal97](https://www.linkedin.com/in/arpangoyal97/)
- **GitHub:** [github.com/NobleChicken97](https://github.com/NobleChicken97)
- **Email:** [arpangoyal2005@Gmail.com](mailto:arpangoyal2005@Gmail.com)
