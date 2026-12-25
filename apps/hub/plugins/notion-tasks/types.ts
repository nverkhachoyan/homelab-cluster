export type TaskPriority = "High" | "Medium" | "Low";
export type TaskStatus = "Not started" | "In progress" | "Done";
export type TaskEffort = "Small" | "Medium" | "Large";

export interface NotionTask {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority | null;
  effort: TaskEffort | null;
  dueDate: string | null;
  plannedDay: string | null;
  blocked: boolean;
  blockerReason: string | null;
  description: string | null;
  url: string;
}

export interface TasksResponse {
  online: boolean;
  databaseUrl: string;
  tasks: NotionTask[];
  error?: string;
}

export interface CreateTaskRequest {
  title: string;
  priority?: TaskPriority;
  dueDate?: string;
  plannedDay?: string;
  description?: string;
}

export interface UpdateTaskRequest {
  status?: TaskStatus;
  priority?: TaskPriority | null;
}
