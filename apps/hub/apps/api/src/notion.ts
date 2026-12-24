import type {
  CreateTaskRequest,
  NotionTask,
  TaskPriority,
  TaskStatus,
  TasksResponse,
  UpdateTaskRequest,
} from "@hub/shared";
import type { Config } from "./config.js";

const NOTION_VERSION = "2022-06-28";
const CACHE_TTL_MS = 30_000;

interface NotionRichText {
  plain_text?: string;
}

interface NotionPage {
  id: string;
  url?: string;
  properties?: Record<
    string,
    {
      title?: NotionRichText[];
      rich_text?: NotionRichText[];
      status?: { name?: string } | null;
      select?: { name?: string } | null;
      date?: { start?: string } | null;
      checkbox?: boolean;
    }
  >;
}

const PRIORITY_RANK: Record<string, number> = {
  High: 0,
  Medium: 1,
  Low: 2,
};

function plainText(items?: NotionRichText[]): string {
  return (items ?? []).map((i) => i.plain_text ?? "").join("").trim();
}

function todayLocalYmd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseTask(page: NotionPage): NotionTask {
  const p = page.properties ?? {};
  const rawStatus = p["Status"]?.status?.name;
  const status: TaskStatus =
    rawStatus === "Done" || rawStatus === "In progress" ? rawStatus : "Not started";
  const rawPriority = p["Priority"]?.select?.name;
  const priority: TaskPriority | null =
    rawPriority === "High" || rawPriority === "Medium" || rawPriority === "Low"
      ? rawPriority
      : null;

  const blockerReason = plainText(p["Blocker Reason"]?.rich_text) || null;
  const description = plainText(p["Description"]?.rich_text) || null;

  return {
    id: page.id,
    title: plainText(p["Task name"]?.title) || "(Untitled task)",
    status,
    priority,
    dueDate: p["Due date"]?.date?.start ?? null,
    plannedDay: p["Planned day"]?.date?.start ?? null,
    blocked: Boolean(p["Blocked"]?.checkbox),
    blockerReason,
    description,
    url: page.url ?? `https://notion.so/${page.id.replace(/-/g, "")}`,
  };
}

function sortTasks(tasks: NotionTask[]): NotionTask[] {
  return [...tasks].sort((a, b) => {
    // Open tasks before Done
    const aDone = a.status === "Done" ? 1 : 0;
    const bDone = b.status === "Done" ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;

    // Higher priority first
    const aPrio = a.priority ? (PRIORITY_RANK[a.priority] ?? 3) : 3;
    const bPrio = b.priority ? (PRIORITY_RANK[b.priority] ?? 3) : 3;
    if (aPrio !== bPrio) return aPrio - bPrio;

    // Earlier due/planned date first
    const aDate = a.dueDate ?? a.plannedDay ?? "9999-12-31";
    const bDate = b.dueDate ?? b.plannedDay ?? "9999-12-31";
    if (aDate !== bDate) return aDate.localeCompare(bDate);

    // In progress before Not started
    const aProg = a.status === "In progress" ? 0 : 1;
    const bProg = b.status === "In progress" ? 0 : 1;
    if (aProg !== bProg) return aProg - bProg;

    return a.title.localeCompare(b.title);
  });
}

export class NotionTasksService {
  private cache = new Map<string, { fetchedAt: number; data: TasksResponse }>();

  constructor(private readonly config: Config) {}

  isConfigured(): boolean {
    return Boolean(this.config.notionApiToken && this.config.notionTasksDatabaseId);
  }

  getDatabaseUrl(): string | undefined {
    if (!this.config.notionTasksDatabaseId) return undefined;
    return `https://notion.so/${this.config.notionTasksDatabaseId.replace(/-/g, "")}`;
  }

  invalidateCache(): void {
    this.cache.clear();
  }

  async listTasks(includeDone = false): Promise<TasksResponse> {
    if (!this.isConfigured()) {
      return { configured: false, online: false, tasks: [] };
    }

    const cacheKey = includeDone ? "all" : "open";
    const hit = this.cache.get(cacheKey);
    if (hit && Date.now() - hit.fetchedAt < CACHE_TTL_MS) {
      return hit.data;
    }

    const body: Record<string, unknown> = { page_size: 50 };
    if (!includeDone) {
      body.filter = {
        property: "Status",
        status: { does_not_equal: "Done" },
      };
    }

    try {
      const res = await this.notionFetch<{ results?: NotionPage[] }>(
        `/v1/databases/${this.config.notionTasksDatabaseId}/query`,
        "POST",
        body,
      );
      const tasks = sortTasks((res.results ?? []).map(parseTask));
      const data: TasksResponse = {
        configured: true,
        online: true,
        databaseUrl: this.getDatabaseUrl(),
        tasks,
      };
      this.cache.set(cacheKey, { fetchedAt: Date.now(), data });
      return data;
    } catch (err) {
      return {
        configured: true,
        online: false,
        databaseUrl: this.getDatabaseUrl(),
        tasks: [],
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async createTask(req: CreateTaskRequest): Promise<NotionTask> {
    if (!this.isConfigured()) {
      throw new Error("Notion Tasks is not configured");
    }

    const properties: Record<string, unknown> = {
      "Task name": {
        title: [{ text: { content: req.title.trim() } }],
      },
      Status: {
        status: { name: "Not started" },
      },
    };

    if (req.priority) {
      properties["Priority"] = { select: { name: req.priority } };
    }
    if (req.dueDate) {
      properties["Due date"] = { date: { start: req.dueDate } };
    }
    if (req.plannedDay) {
      properties["Planned day"] = { date: { start: req.plannedDay } };
    }
    if (req.description?.trim()) {
      properties["Description"] = {
        rich_text: [{ text: { content: req.description.trim() } }],
      };
    }

    const page = await this.notionFetch<NotionPage>("/v1/pages", "POST", {
      parent: { database_id: this.config.notionTasksDatabaseId },
      properties,
    });
    this.invalidateCache();
    return parseTask(page);
  }

  async updateTask(pageId: string, req: UpdateTaskRequest): Promise<NotionTask> {
    if (!this.isConfigured()) {
      throw new Error("Notion Tasks is not configured");
    }

    const properties: Record<string, unknown> = {};
    if (req.status) {
      properties["Status"] = { status: { name: req.status } };
      properties["Completed date"] =
        req.status === "Done" ? { date: { start: todayLocalYmd() } } : { date: null };
    }
    if (req.priority !== undefined) {
      properties["Priority"] = req.priority ? { select: { name: req.priority } } : { select: null };
    }

    const page = await this.notionFetch<NotionPage>(`/v1/pages/${pageId}`, "PATCH", {
      properties,
    });
    this.invalidateCache();
    return parseTask(page);
  }

  private async notionFetch<T>(path: string, method: string, body?: unknown): Promise<T> {
    const res = await fetch(`https://api.notion.com${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.config.notionApiToken}`,
        "Notion-Version": NOTION_VERSION,
        "Content-Type": "application/json",
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10_000),
    });

    const json = (await res.json().catch(() => ({}))) as { message?: string } & T;
    if (!res.ok) {
      throw new Error(json.message || `Notion returned HTTP ${res.status}`);
    }
    return json;
  }
}
