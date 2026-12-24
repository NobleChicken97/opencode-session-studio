import test from "node:test"
import assert from "node:assert/strict"
import plugin from "../src/index.ts"
import { SessionStudioRpc } from "../src/rpc.ts"
import { PICK_ICONS } from "../src/suggest.ts"
import { suggestTitleFromPrompt } from "../src/naming.ts"

const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms))

async function waitFor(predicate, timeout = 500) {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    if (predicate()) return true
    await tick()
  }
  return predicate()
}

function makeCtx({ events = [], messages = {}, generateText, hasRpc = true } = {}) {
  const state = {
    skills: [],
    tools: [],
    rpc: null,
    updates: [],
    generated: [],
    disposed: false,
    subscribedTypes: null,
  }
  const sessions = {
    ses_root: { id: "ses_root", title: "handoff" },
    ses_child: { id: "ses_child", parentID: "ses_root", title: "handoff" },
  }
  const ctx = {
    skill: {
      transform: async (build) => {
        build({ add: (item) => state.skills.push(item) })
      },
    },
    tool: {
      transform: async (build) => {
        build({ add: (item) => state.tools.push(item) })
      },
    },
    session: {
      get: async ({ sessionID }) => {
        const session = sessions[sessionID]
        return session ? { ...session } : null
      },
      update: async ({ sessionID, title }) => {
        state.updates.push({ sessionID, title })
        if (sessions[sessionID]) sessions[sessionID].title = title
      },
      context: async ({ sessionID }) => messages[sessionID] || [],
    },
    experimental: {
      generate: {
        text: async ({ model, prompt }) => {
          state.generated.push({ model, prompt })
          return generateText({ model, prompt })
        },
      },
    },
    event: {
      subscribe: async function* (options) {
        state.subscribedTypes = options.types
        for (const event of events) yield event
      },
    },
  }
  if (hasRpc) {
    ctx.rpc = {
      register: async (contract, handlers) => {
        state.rpc = { contract, handlers }
        return {
          dispose: () => {
            state.disposed = true
          },
        }
      },
    }
  }
  return { ctx, state }
}

test("server plugin and RPC contract expose expected ids and schemas", () => {
  assert.equal(plugin.id, "session-studio")
  assert.equal(typeof plugin.setup, "function")
  assert.equal(SessionStudioRpc.id, "session-studio")

  const suggest = SessionStudioRpc.methods.suggest
  assert.deepEqual(suggest.input.properties.kind.enum, ["project", "session"])
  assert.deepEqual(suggest.input.required, ["kind", "id", "currentName"])
  assert.deepEqual(suggest.output.properties.icon.enum, [...PICK_ICONS])
  assert.deepEqual(suggest.output.properties.source.enum, ["model", "local"])
  assert.deepEqual(suggest.output.required, ["name", "icon", "source"])
  assert.deepEqual(suggest.errors.generation_failed.required, ["message"])
})

test("setup registers the skill, tool and RPC handler and disposes the RPC", async () => {
  const { ctx, state } = makeCtx()
  const cleanup = await plugin.setup(ctx)
  try {
    assert.equal(state.skills.length, 1)
    assert.equal(state.skills[0].id, "session-naming")
    assert.ok(state.skills[0].description.length > 10)
    assert.ok(state.skills[0].content.length > 50)

    assert.equal(state.tools.length, 1)
    assert.equal(state.tools[0].name, "name_session")

    assert.equal(state.rpc.contract, SessionStudioRpc)
    assert.equal(typeof state.rpc.handlers.suggest, "function")
    assert.deepEqual(state.subscribedTypes, ["session.renamed"])
  } finally {
    cleanup()
  }
  assert.equal(state.disposed, true)
})

test("name_session renames root sessions, rejects invalid titles and skips subagents", async () => {
  const { ctx, state } = makeCtx()
  const cleanup = await plugin.setup(ctx)
  try {
    const tool = state.tools[0]

    const valid = await tool.execute({ title: "Fix login race condition" }, { sessionID: "ses_root" })
    assert.match(valid.content, /Session renamed/)
    assert.deepEqual(state.updates, [{ sessionID: "ses_root", title: "Fix login race condition" }])

    state.updates.length = 0
    const invalid = await tool.execute({ title: "handoff" }, { sessionID: "ses_root" })
    assert.match(invalid.content, /Title not changed/)
    assert.equal(state.updates.length, 0)

    const child = await tool.execute({ title: "Name a subagent" }, { sessionID: "ses_child" })
    assert.match(child.content, /root sessions only/)
    assert.equal(state.updates.length, 0)

    const missing = await tool.execute({ title: "Fix login race condition" }, {})
    assert.match(missing.content, /could not find the current session/)
  } finally {
    cleanup()
  }
})

test("session.renamed event polishes a generic title from the stored first user prompt", async () => {
  const { ctx, state } = makeCtx({
    events: [{ data: { sessionID: "ses_root", title: "handoff" } }],
    messages: {
      ses_root: [{ type: "user", text: "please fix the login race condition" }],
    },
  })
  const cleanup = await plugin.setup(ctx)
  try {
    assert.ok(await waitFor(() => state.updates.length > 0), "polish handler should update the session")
    const expected = suggestTitleFromPrompt("please fix the login race condition")
    assert.ok(expected)
    assert.deepEqual(state.updates[0], { sessionID: "ses_root", title: expected })
    assert.notEqual(state.updates[0].title, "handoff")
  } finally {
    cleanup()
  }
})

test("RPC suggest returns a validated model suggestion", async () => {
  const { ctx, state } = makeCtx({
    generateText: async () => ({ text: '{"name":"Refactor login flow","icon":"shield"}' }),
  })
  const cleanup = await plugin.setup(ctx)
  try {
    const result = await state.rpc.handlers.suggest(
      { kind: "session", id: "ses_root", currentName: "handoff" },
      { signal: undefined },
    )
    assert.deepEqual(result, { name: "Refactor login flow", icon: "shield", source: "model" })
    assert.equal(state.generated.length, 1)
  } finally {
    cleanup()
  }
})

test("RPC suggest falls back locally with the fixed icon rules when the model fails", async () => {
  const { ctx, state } = makeCtx({
    generateText: async () => {
      throw new Error("rate limit quota reached")
    },
    messages: {
      ses_root: [{ type: "user", text: "Improve the UI layout and CSS theme" }],
    },
  })
  const cleanup = await plugin.setup(ctx)
  try {
    const result = await state.rpc.handlers.suggest(
      { kind: "session", id: "ses_root", currentName: "handoff" },
      { signal: undefined },
    )
    assert.equal(result.source, "local")
    assert.equal(result.icon, "palette")
    assert.match(result.name, /UI layout|CSS theme/i)
    assert.ok(PICK_ICONS.includes(result.icon))
    assert.equal(state.generated.length, 1)
  } finally {
    cleanup()
  }
})
