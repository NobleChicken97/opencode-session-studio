import { Rpc } from "@opencode/plugin/rpc"
import { PICK_ICONS } from "./suggest.ts"

export const SessionStudioRpc = Rpc.define({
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
