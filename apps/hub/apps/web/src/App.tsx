import {
  Activity,
  Bell,
  Calendar,
  Camera,
  Check,
  CheckSquare,
  Cloud,
  Droplets,
  ExternalLink,
  Film,
  Flame,
  Lightbulb,
  Megaphone,
  Minus,
  Moon,
  Play,
  Plug,
  Plus,
  Power,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  Snowflake,
  Thermometer,
  Tv,
  Volume2,
  Wind,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type {
  AlexaDevice,
  ClimateStatus,
  DiffuserAction,
  FrigateEventSummary,
  HubStatus,
  HvacMode,
  MediaStatus,
  NotificationLogEntry,
  NotionTask,
  NotifyMode,
  ScentAutomationConfig,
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
  const [climate, setClimate] = useState<ClimateStatus | null>(null);
  const [busyClimate, setBusyClimate] = useState(false);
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
      const [st, med, ev, notif, alexa, tasks, clim] = await Promise.all([
        api.getStatus(),
        api.getMedia(),
        api.getEvents(),
        api.getNotifications(),
        api.getAlexaDevices(),
        api.getTasks(),
        api.getClimate().catch(() => null),
      ]);
      setStatus(st);
      setMedia(med);
      setEvents(ev.events);
      setNotifications(notif.notifications);
      setDevices(alexa.devices);
      setSmarthome(alexa.smarthome);
      setTasksData(tasks);
      if (clim) setClimate(clim);
      setSelectedDevice((prev) => prev || st.alexa.defaultDevice);
    } catch (err) {
      showToast("err", err instanceof Error ? err.message : "Failed to load status");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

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

  const todayYmd = new Date().toLocaleDateString("en-CA");

  async function handleAddTask(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newTaskTitle.trim();
    if (!trimmed) return;
    setAddingTask(true);
    try {
      await api.createTask({
        title: trimmed,
        priority: newTaskPriority || undefined,
        plannedDay: todayYmd,
      });
      setNewTaskTitle("");
      showToast("ok", `Added "${trimmed}" to Daily Focus`);
      setTasksData(await api.getTasks());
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
      showToast("ok", `Completed "${task.title}"`);
      setTasksData(await api.getTasks());
    } catch (err) {
      showToast("err", err instanceof Error ? err.message : "Failed updating task");
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleThermostat(patch: { mode?: HvacMode; targetTempF?: number }) {
    setBusyClimate(true);
    try {
      const res = await api.controlThermostat(patch);
      setClimate((prev) => (prev ? { ...prev, thermostat: res.thermostat } : prev));
      showToast(
        "ok",
        patch.targetTempF !== undefined
          ? `Thermostat target set to ${patch.targetTempF}°F`
          : `Thermostat mode set to ${patch.mode}`,
      );
    } catch (err) {
      showToast("err", err instanceof Error ? err.message : "Thermostat control failed");
    } finally {
      setBusyClimate(false);
    }
  }

  async function handleDiffuser(action: DiffuserAction, durationSeconds?: number) {
    setBusyClimate(true);
    try {
      await api.controlDiffuser(action, durationSeconds);
      showToast(
        "ok",
        action === "burst"
          ? `Triggered ${Math.round((durationSeconds ?? climate?.automation.burstSeconds ?? 180) / 60)}m scent burst`
          : action === "refresh"
            ? "Refreshing diffuser status…"
            : `Diffuser turned ${action}`,
      );
      window.setTimeout(() => {
        void api.getClimate().then(setClimate).catch(() => {});
      }, 3000);
    } catch (err) {
      showToast("err", err instanceof Error ? err.message : "Diffuser command failed");
    } finally {
      setBusyClimate(false);
    }
  }

  async function handleAutomationPatch(patch: Partial<ScentAutomationConfig>) {
    try {
      const res = await api.updateScentAutomation(patch);
      setClimate((prev) => (prev ? { ...prev, automation: res.automation } : prev));
      showToast("ok", "Updated HVAC scent automation");
    } catch (err) {
      showToast("err", err instanceof Error ? err.message : "Failed updating automation");
    }
  }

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
          {/* Notion Daily Focus */}
          <section className="card span-full">
            <div className="card-header">
              <div className="card-title">
                <CheckSquare size={17} />
                <h2>Daily Focus</h2>
                {tasksData?.online && (
                  <span className="badge muted">{tasksData.tasks.length} today</span>
                )}
              </div>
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

            {tasksData?.online ? (
              <>
                <form className="task-add-row" onSubmit={handleAddTask}>
                  <input
                    type="text"
                    placeholder="Add to today's Daily Focus…"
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
                      const isOverdue = Boolean(task.dueDate && task.dueDate < todayYmd);
                      const isDueToday = Boolean(task.dueDate && task.dueDate === todayYmd);
                      return (
                        <div key={task.id} className="task-row">
                          <button
                            type="button"
                            className="check-btn"
                            disabled={busyTaskId === task.id}
                            onClick={() => void handleToggleTask(task)}
                            title="Mark done"
                          >
                            {busyTaskId === task.id && <Check size={12} />}
                          </button>

                          <div className="task-body">
                            <div className="task-top">
                              <div className="task-title">{task.title}</div>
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

                            {task.description && (
                              <div className="task-desc">{task.description}</div>
                            )}

                            <div className="task-props">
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
                              {task.status === "In progress" && (
                                <span className="badge accent">In progress</span>
                              )}
                              {task.dueDate && (
                                <span
                                  className={`badge date-badge ${
                                    isOverdue ? "err" : isDueToday ? "accent" : "muted"
                                  }`}
                                >
                                  <Calendar size={11} /> Due {task.dueDate}
                                </span>
                              )}
                              {task.plannedDay && task.plannedDay !== task.dueDate && (
                                <span className="badge date-badge muted">
                                  <Calendar size={11} /> Planned {task.plannedDay}
                                </span>
                              )}
                              {task.effort && (
                                <span className="badge muted">{task.effort}</span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="empty">Nothing in Daily Focus right now.</p>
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

          {/* Climate & Scent */}
          <section className="card">
            <div className="card-header">
              <div className="card-title">
                <Thermometer size={17} />
                <h2>Climate &amp; Scent</h2>
              </div>
              {climate?.thermostat.online ? (
                <span
                  className={`badge ${
                    climate.thermostat.action === "heating"
                      ? "warn"
                      : climate.thermostat.action === "cooling"
                        ? "ok"
                        : "muted"
                  }`}
                >
                  {climate.thermostat.action === "heating" && <Flame size={11} />}
                  {climate.thermostat.action === "cooling" && <Snowflake size={11} />}
                  {climate.thermostat.action}
                </span>
              ) : (
                <span className="badge muted">
                  {climate?.thermostat.configured ? "Offline" : "Unpaired"}
                </span>
              )}
            </div>

            <div className="climate-block">
              <div className="climate-row">
                <div>
                  <div className="temp-readout">
                    {climate?.thermostat.currentTempF != null
                      ? `${climate.thermostat.currentTempF}°F`
                      : "—"}
                  </div>
                  <div className="control-sub">
                    {climate?.thermostat.name ?? "Honeywell T5/T6"}
                    {climate?.thermostat.targetTempF != null
                      ? ` · Target ${climate.thermostat.targetTempF}°F`
                      : ""}
                  </div>
                </div>
                {climate?.thermostat.online && climate.thermostat.targetTempF != null && (
                  <div className="temp-stepper">
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={busyClimate}
                      onClick={() =>
                        void handleThermostat({
                          targetTempF: (climate.thermostat.targetTempF ?? 72) - 1,
                        })
                      }
                      title="Decrease target temperature"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="temp-target">{climate.thermostat.targetTempF}°</span>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={busyClimate}
                      onClick={() =>
                        void handleThermostat({
                          targetTempF: (climate.thermostat.targetTempF ?? 72) + 1,
                        })
                      }
                      title="Increase target temperature"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                )}
              </div>

              {climate?.thermostat.online && (
                <div className="mode-row">
                  {(["off", "heat", "cool"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`seg-btn ${climate.thermostat.mode === m ? "active" : ""}`}
                      disabled={busyClimate}
                      onClick={() => void handleThermostat({ mode: m })}
                    >
                      {m === "heat" ? "Heat" : m === "cool" ? "Cool" : "Off"}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="subsection">
              <div className="climate-row">
                <div className="control-info">
                  <Wind size={16} className="icon-accent" />
                  <div>
                    <div className="control-name">
                      {climate?.diffuser.name ?? "Vangogh 2.0"}
                      {climate?.diffuser.burstActive && (
                        <span className="badge ok" style={{ marginLeft: 8 }}>
                          Burst active
                        </span>
                      )}
                    </div>
                    <div className="control-sub">
                      {climate?.diffuser.online
                        ? `${climate.diffuser.power ? "On" : "Off"}${
                            climate.diffuser.oilPercent != null
                              ? ` · Oil ${climate.diffuser.oilPercent}%`
                              : ""
                          }${climate.diffuser.bridgeHost ? ` · via ${climate.diffuser.bridgeHost}` : ""}`
                        : climate?.diffuser.error || "BLE bridge offline"}
                    </div>
                  </div>
                </div>
                <div className="power-btns">
                  <button
                    type="button"
                    className="btn-power on"
                    disabled={busyClimate}
                    onClick={() =>
                      void handleDiffuser("burst", climate?.automation.burstSeconds ?? 180)
                    }
                    title="Run timed burst"
                  >
                    <Droplets size={13} /> Burst
                  </button>
                  <button
                    type="button"
                    className="btn-power"
                    disabled={busyClimate}
                    onClick={() => void handleDiffuser("on")}
                  >
                    On
                  </button>
                  <button
                    type="button"
                    className="btn-power off"
                    disabled={busyClimate}
                    onClick={() => void handleDiffuser("off")}
                  >
                    Off
                  </button>
                </div>
              </div>

              {climate?.diffuser.oilPercent != null && (
                <div className="progress-track" title={`Oil remaining: ${climate.diffuser.oilPercent}%`}>
                  <div
                    className="progress-fill"
                    style={{ width: `${Math.max(0, Math.min(100, climate.diffuser.oilPercent))}%` }}
                  />
                </div>
              )}

              {climate?.automation && (
                <div className="auto-scent-box">
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={climate.automation.enabled}
                      onChange={(e) =>
                        void handleAutomationPatch({ enabled: e.target.checked })
                      }
                    />
                    Auto-burst on HVAC heat/cool ({Math.round(climate.automation.burstSeconds / 60)}m
                    burst, {climate.automation.cooldownMinutes}m cooldown)
                  </label>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={climate.automation.respectQuietHours}
                      onChange={(e) =>
                        void handleAutomationPatch({ respectQuietHours: e.target.checked })
                      }
                    />
                    Skip during quiet hours ({status?.quietHours || "off"})
                  </label>
                  {climate.automation.lastTriggeredAt && (
                    <div className="control-sub">
                      Last auto-burst: {climate.automation.lastTriggerReason} ·{" "}
                      {formatTimeAgo(climate.automation.lastTriggeredAt)}
                    </div>
                  )}
                </div>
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
