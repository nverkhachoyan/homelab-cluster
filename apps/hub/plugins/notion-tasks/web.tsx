import { Calendar, Check, CheckSquare, ExternalLink, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  Badge,
  Card,
  pluginApi,
  todayYmd,
  useAction,
  usePolling,
  type BadgeTone,
  type PluginUi,
} from "../../web/sdk";
import type {
  CreateTaskRequest,
  NotionTask,
  TaskPriority,
  TasksResponse,
  UpdateTaskRequest,
} from "./types.js";
import "./tasks.css";

const api = pluginApi("notion-tasks");
const getTasks = () => api.get<TasksResponse>("tasks");
const createTask = (task: CreateTaskRequest) => api.post<NotionTask>("tasks", task);
const completeTask = (id: string) =>
  api.patch<NotionTask>(`tasks/${encodeURIComponent(id)}`, {
    status: "Done",
  } satisfies UpdateTaskRequest);

const PRIORITY_TONES: Record<TaskPriority, BadgeTone> = { High: "err", Medium: "warn", Low: "ok" };

function dueTone(dueDate: string, today: string): BadgeTone {
  if (dueDate < today) return "err";
  return dueDate === today ? "accent" : "muted";
}

function TaskRow({ task, onChanged }: { task: NotionTask; onChanged(): Promise<unknown> }) {
  const { busy, run } = useAction();

  const complete = () =>
    run(async () => {
      await completeTask(task.id);
      await onChanged();
      return `Completed "${task.title}"`;
    }, "Failed updating task");

  return (
    <div className="task-row">
      <button
        type="button"
        className={`check-btn ${busy ? "checked" : ""}`}
        disabled={busy}
        onClick={() => void complete()}
        aria-label={`Mark "${task.title}" done`}
      >
        {busy && <Check size={12} />}
      </button>
      <div className="task-body">
        <div className="task-top">
          <div className="task-title">{task.title}</div>
          <a
            href={task.url}
            target="_blank"
            rel="noreferrer"
            className="icon-link"
            aria-label="Open in Notion"
          >
            <ExternalLink size={13} />
          </a>
        </div>
        {task.description && <div className="task-desc">{task.description}</div>}
        <div className="task-props">
          {task.priority && <Badge tone={PRIORITY_TONES[task.priority]}>{task.priority}</Badge>}
          {task.status === "In progress" && <Badge tone="accent">In progress</Badge>}
          {task.dueDate && (
            <Badge tone={dueTone(task.dueDate, todayYmd())}>
              <Calendar size={11} /> Due {task.dueDate}
            </Badge>
          )}
          {task.plannedDay && task.plannedDay !== task.dueDate && (
            <Badge tone="muted">
              <Calendar size={11} /> Planned {task.plannedDay}
            </Badge>
          )}
          {task.effort && <Badge tone="muted">{task.effort}</Badge>}
        </div>
      </div>
    </div>
  );
}

function AddTaskForm({ onAdded }: { onAdded(): Promise<unknown> }) {
  const { busy, run } = useAction();
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<TaskPriority | "">("Medium");

  const add = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = title.trim();
    void run(async () => {
      await createTask({
        title: trimmed,
        priority: priority || undefined,
        plannedDay: todayYmd(),
      });
      setTitle("");
      await onAdded();
      return `Added "${trimmed}" to Daily Focus`;
    }, "Failed adding task");
  };

  return (
    <form className="task-add-row" onSubmit={add}>
      <input
        type="text"
        aria-label="New task"
        placeholder="Add to today's Daily Focus…"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        disabled={busy}
      />
      <select
        className="priority-select"
        aria-label="Priority"
        value={priority}
        onChange={(e) => setPriority(e.target.value as TaskPriority | "")}
        disabled={busy}
      >
        <option value="High">High</option>
        <option value="Medium">Medium</option>
        <option value="Low">Low</option>
        <option value="">No priority</option>
      </select>
      <button type="submit" className="btn-primary" disabled={busy || !title.trim()}>
        <Plus size={14} /> Add
      </button>
    </form>
  );
}

function DailyFocusCard() {
  const { data, error, refresh } = usePolling(getTasks, 60_000);

  return (
    <Card
      wide
      icon={CheckSquare}
      title="Daily Focus"
      titleBadge={data?.online && <Badge tone="muted">{data.tasks.length} today</Badge>}
      error={error ?? data?.error}
      action={
        data?.databaseUrl && (
          <a
            href={data.databaseUrl}
            target="_blank"
            rel="noreferrer"
            className="btn-secondary link-btn"
          >
            Notion <ExternalLink size={12} />
          </a>
        )
      }
    >
      {!data && !error && <p className="empty">Loading tasks…</p>}
      {data?.online && (
        <>
          <AddTaskForm onAdded={refresh} />
          {data.tasks.length > 0 ? (
            <div className="task-list">
              {data.tasks.map((task) => (
                <TaskRow key={task.id} task={task} onChanged={refresh} />
              ))}
            </div>
          ) : (
            <p className="empty">Nothing in Daily Focus right now.</p>
          )}
        </>
      )}
    </Card>
  );
}

export default { icon: CheckSquare, cards: [DailyFocusCard] } satisfies PluginUi;
