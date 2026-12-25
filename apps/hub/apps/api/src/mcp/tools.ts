import type { NotifyMode, TaskPriority } from "@hub/shared";
import type { Config } from "../config.js";
import type { Notifier } from "../notifier.js";
import type { NotionTasksService } from "../notion.js";

type ToolArguments = Record<string, unknown>;

export interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  run(args: ToolArguments): Promise<string>;
}

const PRIORITIES: readonly TaskPriority[] = ["High", "Medium", "Low"];

function requiredText(args: ToolArguments, name: string): string {
  const value = String(args[name] ?? "").trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function optionalText(args: ToolArguments, name: string): string | undefined {
  const value = args[name];
  return typeof value === "string" ? value : undefined;
}

function createSpeechTool(
  name: NotifyMode,
  description: string,
  config: Config,
  notifier: Notifier,
): McpTool {
  return {
    name,
    description,
    inputSchema: {
      type: "object",
      properties: {
        message: { type: "string", description: "What to say, as plain text." },
        urgent: {
          type: "boolean",
          description: `Speak even during quiet hours (${config.quietHours}). Use only when it can't wait.`,
          default: false,
        },
      },
      required: ["message"],
    },
    async run(args) {
      const outcome = await notifier.send({
        mode: name,
        message: requiredText(args, "message"),
        urgent: Boolean(args.urgent),
        source: "mcp",
      });
      return outcome.status === "sent" ? "Sent." : `Not sent: ${outcome.reason}.`;
    },
  };
}

function createTaskTools(notionTasks: NotionTasksService): McpTool[] {
  return [
    {
      name: "list_tasks",
      description: "List open tasks from the user's Notion Tasks database.",
      inputSchema: {
        type: "object",
        properties: { includeDone: { type: "boolean", default: false } },
      },
      async run(args) {
        const result = await notionTasks.listTasks({
          view: "all",
          includeDone: Boolean(args.includeDone),
        });
        if (!result.online) throw new Error(result.error || "Notion unavailable");
        return JSON.stringify(result.tasks);
      },
    },
    {
      name: "add_task",
      description:
        "Add a new task to the user's Notion Tasks database. Use priority 'High' for urgent items.",
      inputSchema: {
        type: "object",
        properties: {
          title: { type: "string", description: "Short task title." },
          priority: { type: "string", enum: PRIORITIES },
          dueDate: { type: "string", description: "Optional due date (YYYY-MM-DD)." },
          description: { type: "string", description: "Optional extra details." },
        },
        required: ["title"],
      },
      async run(args) {
        const task = await notionTasks.createTask({
          title: requiredText(args, "title"),
          priority: PRIORITIES.find((p) => p === args.priority),
          dueDate: optionalText(args, "dueDate"),
          description: optionalText(args, "description"),
        });
        return JSON.stringify(task);
      },
    },
    {
      name: "complete_task",
      description: "Mark a Notion task as Done by its page ID.",
      inputSchema: {
        type: "object",
        properties: { id: { type: "string", description: "Notion page ID from list_tasks." } },
        required: ["id"],
      },
      async run(args) {
        const task = await notionTasks.updateTask(requiredText(args, "id"), { status: "Done" });
        return JSON.stringify(task);
      },
    },
  ];
}

export function createMcpTools(
  config: Config,
  notifier: Notifier,
  notionTasks: NotionTasksService,
): McpTool[] {
  return [
    createSpeechTool(
      "speak",
      "Say a message out loud on the user's Echo speaker. Use for status updates, finished tasks, or when you need the user's attention.",
      config,
      notifier,
    ),
    createSpeechTool(
      "announce",
      "Like speak, but plays Alexa's announcement chime first. Use for things the user should notice right away.",
      config,
      notifier,
    ),
    ...(notionTasks.isConfigured() ? createTaskTools(notionTasks) : []),
  ];
}
