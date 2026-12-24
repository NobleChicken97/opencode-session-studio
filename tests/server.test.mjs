import test from "node:test"
import assert from "node:assert/strict"
import plugin from "../src/index.ts"
import { SessionStudioRpc } from "../src/rpc.ts"
import { PICK_ICONS } from "../src/suggest.ts"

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
