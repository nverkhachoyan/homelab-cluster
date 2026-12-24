import {
  Activity,
  AlertTriangle,
  Bell,
  Calendar,
  Camera,
  Check,
  CheckSquare,
  Cloud,
  ExternalLink,
  Film,
  Lightbulb,
  Megaphone,
  Moon,
  Play,
  Plug,
  Plus,
  Power,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  Tv,
  Volume2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type {
  AlexaDevice,
  FrigateEventSummary,
  HubStatus,
  MediaStatus,
  NotificationLogEntry,
  NotionTask,
  NotifyMode,
  SmarthomeEntity,
  TaskPriority,
  TasksResponse,
} from "@hub/shared";
import { api } from "./api";

const QUICK_LINKS = [
  { label: "Jellyfin", href: "https://tv.nverk.me" },
  { label: "Requests", href: "https://requests.nverk.me" },
  { label: "Radarr", href: "https://radarr.nverk.me" },
  { label: "Sonarr", href: "https://sonarr.nverk.me" },
  { label: "Prowlarr", href: "https://prowlarr.nverk.me" },
];

function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function formatTimeAgo(iso: string): string {
  const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(iso).toLocaleDateString();
}

export function App() {
  const [status, setStatus] = useState<HubStatus | null>(null);
  const [media, setMedia] = useState<MediaStatus | null>(null);
  const [events, setEvents] = useState<FrigateEventSummary[]>([]);
  const [notifications, setNotifications] = useState<NotificationLogEntry[]>([]);
  const [devices, setDevices] = useState<AlexaDevice[]>([]);
  const [smarthome, setSmarthome] = useState<SmarthomeEntity[]>([]);
  const [tasksData, setTasksData] = useState<TasksResponse | null>(null);
  const [includeDone, setIncludeDone] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskPriority, setNewTaskPriority] = useState<TaskPriority | "">("Medium");
  const [addingTask, setAddingTask] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  // Voice console form
  const [message, setMessage] = useState("");
  const [mode, setMode] = useState<NotifyMode>("speak");
  const [selectedDevice, setSelectedDevice] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [sending, setSending] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [busyEntity, setBusyEntity] = useState<string | null>(null);

  const showToast = useCallback((kind: "ok" | "err", text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4000);
  }, []);

  const loadAll = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const [st, med, ev, notif, alexa, tasks] = await Promise.all([
        api.getStatus(),
        api.getMedia(),
        api.getEvents(),
        api.getNotifications(),
        api.getAlexaDevices(),
        api.getTasks(includeDone),
      ]);
      setStatus(st);
      setMedia(med);
      setEvents(ev.events);
      setNotifications(notif.notifications);
      setDevices(alexa.devices);
      setSmarthome(alexa.smarthome);
      setTasksData(tasks);
      setSelectedDevice((prev) => prev || st.alexa.defaultDevice);
    } catch (err) {
      showToast("err", err instanceof Error ? err.message : "Failed to load status");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showToast, includeDone]);

  useEffect(() => {
    void loadAll();
    const id = window.setInterval(() => {
      void loadAll();
    }, 15_000);
    return () => window.clearInterval(id);
  }, [loadAll]);

  async function handleSendVoice(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed) return;
    setSending(true);
    try {
      const res = await api.sendNotify(mode, trimmed, urgent, selectedDevice || undefined);
      if (res.status === "sent") {
        showToast("ok", `${mode === "announce" ? "Announced" : "Spoken"} on ${selectedDevice || "Echo"}`);
        setMessage("");
      } else {
        showToast("err", res.reason || "Skipped (quiet hours)");
      }
      const notif = await api.getNotifications();
      setNotifications(notif.notifications);
    } catch (err) {
      showToast("err", err instanceof Error ? err.message : "Failed to send");
    } finally {
      setSending(false);
    }
  }

  async function handleScanLibrary() {
    setScanning(true);
    try {
      await api.triggerScan();
      showToast("ok", "Jellyfin library scan triggered");
    } catch (err) {
      showToast("err", err instanceof Error ? err.message : "Scan failed");
    } finally {
      setScanning(false);
    }
  }

  async function handlePower(entity: SmarthomeEntity, action: "turnOn" | "turnOff") {
    setBusyEntity(entity.id);
    try {
      await api.setSmarthomePower(entity.id, action);
      showToast("ok", `${entity.name} turned ${action === "turnOn" ? "on" : "off"}`);
    } catch (err) {
      showToast("err", err instanceof Error ? err.message : `Failed controlling ${entity.name}`);
    } finally {
      setBusyEntity(null);
    }
  }

  async function handleAddTask(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newTaskTitle.trim();
    if (!trimmed) return;
    setAddingTask(true);
    try {
      await api.createTask({
        title: trimmed,
        priority: newTaskPriority || undefined,
      });
      setNewTaskTitle("");
      showToast("ok", `Added "${trimmed}" to Notion`);
      setTasksData(await api.getTasks(includeDone));
    } catch (err) {
      showToast("err", err instanceof Error ? err.message : "Failed adding task");
    } finally {
      setAddingTask(false);
    }
  }

  async function handleToggleTask(task: NotionTask) {
    setBusyTaskId(task.id);
    const nextStatus = task.status === "Done" ? "Not started" : "Done";
    try {
      await api.updateTask(task.id, { status: nextStatus });
      showToast("ok", nextStatus === "Done" ? `Completed "${task.title}"` : `Reopened "${task.title}"`);
      setTasksData(await api.getTasks(includeDone));
    } catch (err) {
      showToast("err", err instanceof Error ? err.message : "Failed updating task");
    } finally {
      setBusyTaskId(null);
    }
  }

  const todayYmd = new Date().toLocaleDateString("en-CA");

  const controllable = smarthome.filter((e) => e.controllable);
  const otherSmarthome = smarthome.filter(
    (e) => !e.controllable && e.provider !== "OTHER" && e.provider !== "ALEXA_VOICE_ENABLED",
  );
  const onlineEchoes = devices.filter((d) => d.online);

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <div className="logo">
            <Activity size={18} />
          </div>
          <div>
            <h1>Homelab Hub</h1>
            <p className="subtitle">
              {status ? `Up ${formatUptime(status.uptimeSeconds)}` : "Connecting…"}
              {status?.userEmail ? ` · ${status.userEmail}` : ""}
            </p>
          </div>
        </div>

        <div className="status-strip">
          <span className={`pill ${status?.alexa.state === "ready" ? "ok" : "warn"}`}>
            <Radio size={13} />
            Alexa: {status?.alexa.state ?? "…"}
          </span>
          <span className={`pill ${status?.mqtt.connected ? "ok" : "err"}`}>
            <Cloud size={13} />
            MQTT: {status?.mqtt.connected ? "connected" : "offline"}
          </span>
          {status?.quietHours && (
            <span className={`pill ${status.inQuietHours ? "muted-active" : "muted"}`}>
              <Moon size={13} />
              Quiet {status.quietHours}
            </span>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={() => void loadAll(true)}
            disabled={refreshing}
            title="Refresh"
          >
            <RefreshCw size={15} className={refreshing ? "spin" : ""} />
          </button>
        </div>
      </header>

      <nav className="quick-links">
        {QUICK_LINKS.map((link) => (
          <a key={link.href} href={link.href} target="_blank" rel="noreferrer" className="link-chip">
            {link.label}
            <ExternalLink size={12} />
          </a>
        ))}
      </nav>

      {toast && <div className={`toast ${toast.kind}`}>{toast.text}</div>}

      {loading ? (
        <div className="loading-card">Loading cluster state…</div>
      ) : (
        <main className="grid">
          {/* Notion Tasks */}
          <section className="card span-full">
            <div className="card-header">
              <div className="card-title">
                <CheckSquare size={17} />
                <h2>Tasks</h2>
                {tasksData?.online && (
                  <span className="badge muted">
                    {tasksData.tasks.filter((t) => t.status !== "Done").length} open
                  </span>
                )}
              </div>
              <div className="header-actions">
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={includeDone}
                    onChange={(e) => setIncludeDone(e.target.checked)}
                  />
                  Show done
                </label>
                {tasksData?.databaseUrl && (
                  <a
                    href={tasksData.databaseUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-secondary link-btn"
                  >
                    Notion <ExternalLink size={12} />
                  </a>
                )}
              </div>
            </div>

            {tasksData?.online ? (
              <>
                <form className="task-add-row" onSubmit={handleAddTask}>
                  <input
                    type="text"
                    placeholder="Add a task to Notion…"
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    disabled={addingTask}
                  />
                  <select
                    className="priority-select"
                    value={newTaskPriority}
                    onChange={(e) => setNewTaskPriority(e.target.value as TaskPriority | "")}
                    disabled={addingTask}
                  >
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                    <option value="">No priority</option>
                  </select>
                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={addingTask || !newTaskTitle.trim()}
                  >
                    <Plus size={14} /> Add
                  </button>
                </form>

                {tasksData.tasks.length > 0 ? (
                  <div className="task-list">
                    {tasksData.tasks.map((task) => {
                      const dateStr = task.dueDate ?? task.plannedDay;
                      const isOverdue = Boolean(
                        task.dueDate && task.status !== "Done" && task.dueDate < todayYmd,
                      );
                      const isToday = Boolean(dateStr && dateStr === todayYmd);
                      return (
                        <div
                          key={task.id}
                          className={`task-row ${task.status === "Done" ? "done" : ""}`}
                        >
                          <button
                            type="button"
                            className={`check-btn ${task.status === "Done" ? "checked" : ""}`}
                            disabled={busyTaskId === task.id}
                            onClick={() => void handleToggleTask(task)}
                            title={task.status === "Done" ? "Reopen task" : "Mark done"}
                          >
                            {task.status === "Done" && <Check size={12} />}
                          </button>

                          <div className="task-body">
                            <div className="task-title">{task.title}</div>
                            {(task.blocked || task.description) && (
                              <div className="task-meta">
                                {task.blocked && (
                                  <span className="inline-warn">
                                    <AlertTriangle size={12} /> Blocked
                                    {task.blockerReason ? `: ${task.blockerReason}` : ""}
                                  </span>
                                )}
                                {!task.blocked && task.description && (
                                  <span>{task.description}</span>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="task-badges">
                            {task.status === "In progress" && (
                              <span className="badge accent">In progress</span>
                            )}
                            {task.priority && (
                              <span
                                className={`badge ${
                                  task.priority === "High"
                                    ? "err"
                                    : task.priority === "Medium"
                                      ? "warn"
                                      : "ok"
                                }`}
                              >
                                {task.priority}
                              </span>
                            )}
                            {dateStr && (
                              <span
                                className={`badge date-badge ${
                                  isOverdue ? "err" : isToday ? "accent" : "muted"
                                }`}
                                title={task.dueDate ? "Due date" : "Planned day"}
                              >
                                <Calendar size={11} /> {dateStr}
                              </span>
                            )}
                            <a
                              href={task.url}
                              target="_blank"
                              rel="noreferrer"
                              className="icon-link"
                              title="Open in Notion"
                            >
                              <ExternalLink size={13} />
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="empty">All caught up — no open tasks in Notion.</p>
                )}
              </>
            ) : (
              <p className="empty">
                {tasksData?.error
                  ? `Notion error: ${tasksData.error}`
                  : "Notion Tasks integration not configured."}
              </p>
            )}
          </section>

          {/* Media & Real-Debrid */}
          <section className="card">
            <div className="card-header">
              <div className="card-title">
                <Tv size={17} />
                <h2>Media &amp; Real-Debrid</h2>
              </div>
              {media?.jellyfin.online && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => void handleScanLibrary()}
                  disabled={scanning}
                >
                  <RefreshCw size={13} className={scanning ? "spin" : ""} />
                  Scan Library
                </button>
              )}
            </div>

            <div className="stats-row">
              <div className="stat-box">
                <span className="stat-label">Real-Debrid</span>
                {media?.realDebrid.online ? (
                  <>
                    <strong className="stat-value accent">
                      {media.realDebrid.premiumDaysLeft ?? "?"}d left
                    </strong>
                    <span className="stat-sub">
                      {media.realDebrid.username} · {media.realDebrid.accountType}
                    </span>
                  </>
                ) : (
                  <strong className="stat-value dim">
                    {media?.realDebrid.configured ? "Offline" : "Not configured"}
                  </strong>
                )}
              </div>

              <div className="stat-box">
                <span className="stat-label">Movies</span>
                <strong className="stat-value">{media?.jellyfin.movieCount ?? "—"}</strong>
                <span className="stat-sub">Jellyfin</span>
              </div>

              <div className="stat-box">
                <span className="stat-label">Shows</span>
                <strong className="stat-value">{media?.jellyfin.seriesCount ?? "—"}</strong>
                <span className="stat-sub">{media?.jellyfin.episodeCount ?? 0} eps</span>
              </div>
            </div>

            <div className="subsection">
              <div className="sub-label">
                <Film size={13} />
                Now Playing ({media?.jellyfin.activeSessions.length ?? 0})
              </div>
              {media && media.jellyfin.activeSessions.length > 0 ? (
                <div className="session-list">
                  {media.jellyfin.activeSessions.map((s) => (
                    <div key={s.id} className="session-item">
                      <div className="session-top">
                        <div>
                          <div className="session-title">
                            <Play size={12} /> {s.title}
                          </div>
                          {s.subtitle && <div className="session-sub">{s.subtitle}</div>}
                        </div>
                        <span
                          className={`badge ${s.playMethod === "Transcode" ? "warn" : "ok"}`}
                        >
                          {s.isPaused ? "Paused" : s.playMethod}
                        </span>
                      </div>
                      <div className="session-meta">
                        <span>
                          {s.user} · {s.device}
                        </span>
                        <span>{s.progressPercent}%</span>
                      </div>
                      <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${s.progressPercent}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="empty">No active Jellyfin streams right now.</p>
              )}
            </div>
          </section>

          {/* Echo Voice Console */}
          <section className="card">
            <div className="card-header">
              <div className="card-title">
                <Volume2 size={17} />
                <h2>Echo Console</h2>
              </div>
              <span className="badge muted">{onlineEchoes.length} online</span>
            </div>

            <form className="voice-form" onSubmit={handleSendVoice}>
              <div className="mode-row">
                <button
                  type="button"
                  className={`seg-btn ${mode === "speak" ? "active" : ""}`}
                  onClick={() => setMode("speak")}
                >
                  <Volume2 size={14} /> Speak
                </button>
                <button
                  type="button"
                  className={`seg-btn ${mode === "announce" ? "active" : ""}`}
                  onClick={() => setMode("announce")}
                >
                  <Megaphone size={14} /> Announce
                </button>

                <select
                  className="device-select"
                  value={selectedDevice}
                  onChange={(e) => setSelectedDevice(e.target.value)}
                >
                  {devices.length === 0 && (
                    <option value={status?.alexa.defaultDevice ?? "Nver's Echo"}>
                      {status?.alexa.defaultDevice ?? "Nver's Echo"}
                    </option>
                  )}
                  {devices.map((d) => (
                    <option key={d.serialNumber} value={d.name}>
                      {d.name} {d.online ? "" : "(offline)"}
                    </option>
                  ))}
                </select>
              </div>

              <div className="input-row">
                <input
                  type="text"
                  placeholder="Say something on your Echo…"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  disabled={sending}
                />
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={sending || !message.trim()}
                >
                  <Send size={14} />
                  Send
                </button>
              </div>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={urgent}
                  onChange={(e) => setUrgent(e.target.checked)}
                />
                Override quiet hours ({status?.quietHours || "off"})
              </label>
            </form>

            <div className="subsection">
              <div className="sub-label">
                <Bell size={13} />
                Recent Speech ({notifications.length})
              </div>
              {notifications.length > 0 ? (
                <div className="feed-list">
                  {notifications.slice(0, 6).map((n) => (
                    <div key={n.id} className="feed-item">
                      <div className="feed-main">
                        <span className="feed-text">{n.message}</span>
                        <span className="feed-meta">
                          {n.source} · {n.mode} · {formatTimeAgo(n.timestamp)}
                        </span>
                      </div>
                      <span
                        className={`badge ${
                          n.status === "sent" ? "ok" : n.status === "skipped" ? "warn" : "err"
                        }`}
                      >
                        {n.status}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="empty">No announcements sent since last restart.</p>
              )}
            </div>
          </section>

          {/* Smart Home Controls */}
          <section className="card">
            <div className="card-header">
              <div className="card-title">
                <Lightbulb size={17} />
                <h2>Smart Home</h2>
              </div>
              <span className="badge muted">{smarthome.length} linked</span>
            </div>

            {controllable.length > 0 ? (
              <div className="controls-list">
                {controllable.map((entity) => (
                  <div key={entity.id} className="control-row">
                    <div className="control-info">
                      {entity.provider === "LIGHT" ? (
                        <Lightbulb size={16} className="icon-accent" />
                      ) : (
                        <Plug size={16} className="icon-accent" />
                      )}
                      <div>
                        <div className="control-name">{entity.name}</div>
                        <div className="control-sub">{entity.description}</div>
                      </div>
                    </div>
                    <div className="power-btns">
                      <button
                        type="button"
                        className="btn-power on"
                        disabled={busyEntity === entity.id}
                        onClick={() => void handlePower(entity, "turnOn")}
                      >
                        <Power size={13} /> On
                      </button>
                      <button
                        type="button"
                        className="btn-power off"
                        disabled={busyEntity === entity.id}
                        onClick={() => void handlePower(entity, "turnOff")}
                      >
                        Off
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="empty">No controllable lights or plugs discovered.</p>
            )}

            {otherSmarthome.length > 0 && (
              <div className="subsection">
                <div className="sub-label">
                  <ShieldCheck size={13} />
                  Other Linked Devices ({otherSmarthome.length})
                </div>
                <div className="chip-grid">
                  {otherSmarthome.map((e) => (
                    <span key={e.id} className="device-chip" title={e.description}>
                      {e.name}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Frigate Events */}
          <section className="card">
            <div className="card-header">
              <div className="card-title">
                <Camera size={17} />
                <h2>Frigate Events</h2>
              </div>
              <span className="badge muted">{events.length} recent</span>
            </div>

            {events.length > 0 ? (
              <div className="feed-list">
                {events.slice(0, 10).map((ev) => (
                  <div key={`${ev.id}-${ev.receivedAt}`} className="feed-item">
                    <div className="feed-main">
                      <span className="feed-text">
                        <strong>{ev.camera}</strong> · {ev.label}
                        {ev.subLabel ? ` (${ev.subLabel})` : ""}
                      </span>
                      <span className="feed-meta">{formatTimeAgo(ev.receivedAt)}</span>
                    </div>
                    {ev.announced && <span className="badge ok">Announced</span>}
                  </div>
                ))}
              </div>
            ) : (
              <p className="empty">
                Listening on <code>frigate/events</code> — new doorbell rings and detections will
                appear here automatically.
              </p>
            )}
          </section>
        </main>
      )}
    </div>
  );
}
