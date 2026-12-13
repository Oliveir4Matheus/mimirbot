import { rmSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";

import { createAutomationDestinations } from "./automation-destinations.ts";
import { DATA_DIR } from "./config.ts";
import { resolveRoutineResultsThread } from "./routine-run-definition.ts";
import type { Routine, RoutineSchedule } from "./routines.ts";
import { Store } from "./store.ts";

const selection = () => ({ instanceId: "claude", model: "claude-sonnet-5" });

function fixture() {
  const store = new Store(selection);
  const bot = store.createBot({ name: "Pepper" });
  const destinations = createAutomationDestinations({
    store, mainThread: () => bot.threadId, runs: () => [], cloud: null,
  });
  const routine = (extra: Partial<Routine> = {}): Routine => ({
    id: "routine-1", name: "Inbox watch", prompt: "Check the inbox.", target: "bot", botId: bot.id,
    runOn: "maus", enabled: false, durationMinutes: 30, createdAt: 0, updatedAt: 0, nextRunAt: null,
    schedule: { type: "interval", everyMinutes: 60, anchorAt: 0 } as RoutineSchedule,
    ...extra,
  });
  return { store, bot, destinations, routine };
}

beforeEach(() => {
  rmSync(DATA_DIR, { recursive: true, force: true });
});

describe("automation results destinations", () => {
  it("gives each local run a new visible chat instead of the bot's main thread", () => {
    const f = fixture();
    const first = f.destinations.routine(f.routine(), false);
    const second = f.destinations.routine(f.routine(), false);
    expect(first).toMatchObject({ fresh: true });
    expect(second).toMatchObject({ fresh: true });
    expect(first!.threadId).not.toBe(f.bot.threadId);
    expect(second!.threadId).not.toBe(f.bot.threadId);
    expect(first!.threadId).not.toBe(second!.threadId);
    const task = f.store.taskByThread(f.bot.id, first!.threadId);
    expect(task).toMatchObject({ title: "Inbox watch · Results" });
    expect(task?.routineRunId).toBeUndefined();
  });

  it("does not save the fresh chat on the routine, so the next run gets another one", () => {
    const f = fixture();
    const routine = f.routine();
    const allocations: Array<{ botId: string; threadId: string }> = [];
    const threadId = resolveRoutineResultsThread(routine, f.destinations.routine, allocations, 0);
    expect(threadId).toBeTruthy();
    expect(allocations.map((entry) => entry.threadId)).toEqual([threadId]);
    expect(routine.resultsThreadId).toBeUndefined();
  });

  it("keeps an explicitly chosen chat for every run", () => {
    const f = fixture();
    const chosen = f.store.createTask(f.bot.id, "Chosen reports", false)!.threadId;
    const routine = f.routine({ resultsThreadId: chosen });
    expect(f.destinations.routine(routine, false)).toEqual({ threadId: chosen });
    expect(f.destinations.routine(routine, false)).toEqual({ threadId: chosen });
  });

  it("keeps the brief and a limit-reset continuation in their own chat", () => {
    const f = fixture();
    expect(f.destinations.routine(f.routine({ deliver: "brief" }), false)).toEqual({ threadId: f.bot.threadId, main: true });
    expect(f.destinations.routine(f.routine({
      schedule: { type: "limit_reset", engine: "claude" } as RoutineSchedule,
    }), false)).toEqual({ threadId: f.bot.threadId, main: true });
  });
});
