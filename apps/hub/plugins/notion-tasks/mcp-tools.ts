import type { McpTool } from "../../server/sdk.js";
import type { NotionTasks } from "./tasks.js";
import type { TaskPriority } from "./types.js";

type ToolArguments = Record<string, unknown>;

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

export function createTaskTools(notionTasks: NotionTasks): McpTool[] {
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
