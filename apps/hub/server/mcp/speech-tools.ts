import type { Notifier } from "../notifier.js";
import type { NotifyMode } from "../types.js";
import type { McpTool } from "./rpc.js";

const DESCRIPTIONS: Record<NotifyMode, string> = {
  speak:
    "Say a message out loud on the user's speaker. Use for status updates, finished tasks, or when you need the user's attention.",
  announce:
    "Like speak, but plays an announcement chime first. Use for things the user should notice right away.",
};

function createSpeechTool(mode: NotifyMode, quietHours: string, notifier: Notifier): McpTool {
  return {
    name: mode,
    description: DESCRIPTIONS[mode],
    inputSchema: {
      type: "object",
      properties: {
        message: { type: "string", description: "What to say, as plain text." },
        urgent: {
          type: "boolean",
          description: `Speak even during quiet hours (${quietHours || "off"}). Use only when it can't wait.`,
          default: false,
        },
      },
      required: ["message"],
    },
    async run(args) {
      const message = String(args.message ?? "").trim();
      if (!message) throw new Error("message is required");
      const urgent = Boolean(args.urgent);
      const outcome = await notifier.send({ mode, message, urgent, source: "mcp" });
      return outcome.status === "sent" ? "Sent." : `Not sent: ${outcome.reason}.`;
    },
  };
}

export function createSpeechTools(quietHours: string, notifier: Notifier): McpTool[] {
  return [
    createSpeechTool("speak", quietHours, notifier),
    createSpeechTool("announce", quietHours, notifier),
  ];
}
