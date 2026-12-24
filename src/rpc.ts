import { PICK_ICONS } from "./suggest.ts"

/** Same reserved-error check as `Rpc.define`; avoids a runtime dependency on the CLI package. */
function defineRpc<T extends { methods: Record<string, { errors?: Record<string, unknown> }> }>(definition: T): T {
  const reserved = Object.values(definition.methods)
    .flatMap((method) => Object.keys(method.errors ?? {}))
    .find((name) => name.startsWith("rpc."))
  if (reserved) throw new Error(`RPC error names starting with "rpc." are reserved: ${reserved}`)
  return definition
}

export const SessionStudioRpc = defineRpc({
  id: "session-studio",
  methods: {
    suggest: {
      input: {
        type: "object",
        properties: {
          kind: { type: "string", enum: ["project", "session"] },
          id: { type: "string", minLength: 1 },
          currentName: { type: "string" },
          projectName: { type: "string" },
          sessionTitles: {
            type: "array",
            items: { type: "string" },
            maxItems: 12,
          },
        },
        required: ["kind", "id", "currentName"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          name: { type: "string", minLength: 1, maxLength: 60 },
          icon: { type: "string", enum: [...PICK_ICONS] },
          source: { type: "string", enum: ["model", "local"] },
        },
        required: ["name", "icon", "source"],
        additionalProperties: false,
      },
      errors: {
        generation_failed: {
          type: "object",
          properties: { message: { type: "string" } },
          required: ["message"],
          additionalProperties: false,
        },
      },
    },
  },
  events: {},
})
