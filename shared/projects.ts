/** The built-in project that houses original bots, free conversations, folders and free rooms. */
export const GENERAL_PROJECT_ID = "general";

/** A project's shared-memory key in the team memory store; never a person or section name. */
export function projectMemoryKey(projectId: string): string {
  return `project:${projectId}`;
}

export function isProjectMemoryKey(value: string): boolean {
  return /^project:[\w-]{1,128}$/.test(value);
}

/** The key a project's shared team computer is assigned under in TeamComputers. */
export function projectComputerSection(projectId: string): string {
  return `project:${projectId}`;
}

export function isProjectComputerSection(value: string): boolean {
  return /^project:[\w-]{1,128}$/.test(value);
}

/** A visual folder inside one original bot or project instance. Distinct from a Project. */
export interface BotFolder {
  id: string;
  name: string;
  emoji?: string;
}

/** A project: the workspace's one container for working context, shared memory and coordination. */
export interface Project {
  id: string;
  name: string;
  emoji?: string;
  description?: string;
  /** Shared working folder. Absent on the built-in General project and before one is chosen. */
  cwd?: string;
  /** The active instance that coordinates the project. Absent only before the first bot is added. */
  chiefInstanceId?: string;
  archivedAt?: number;
  /** Only the built-in General project is built in; it can never be archived or deleted. */
  builtin?: true;
  createdAt: number;
  updatedAt?: number;
  /** Saved legacy General instructions during migration; General has no AGENTS.md. */
  generalContext?: string;
  /** Legacy department instructions waiting for a working folder so they can be written to AGENTS.md. */
  migratedInstructions?: string;
}

/** A source bot's relationship to one project. The instance id is its operational identity. */
export interface ProjectMembership {
  projectId: string;
  sourceBotId: string;
  instanceId: string;
  archivedAt?: number;
}

export type ProjectCwdStatus =
  | { ok: true; cwd: string }
  | { ok: false; reason: "missing" | "not-directory" | "unreadable" | "unset"; message: string };

export function isInstanceBot(bot: { projectId?: string; sourceBotId?: string }): boolean {
  return typeof bot.projectId === "string" && bot.projectId.length > 0 && bot.projectId !== GENERAL_PROJECT_ID;
}
