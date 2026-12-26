import { describe, expect, it } from "vitest";
import { planChatMerge, type ChatsSide, type ThreadRows } from "./cloud-chat-merge.ts";

const rows = (entries: Array<[string, number]>, role: "user" | "bot" = "user"): ThreadRows => ({
  rows: entries.map(([id, at], index) => ({
    id, at, role: index % 2 === 0 ? role : "bot", kind: "text", text: id,
    parentId: index === 0 ? null : entries[index - 1]![0],
  })),
  leaf: entries.at(-1)?.[0] ?? null,
});

describe("project instance sync", () => {
  it("defers a project conversation when its instance dependency is missing, never turning it into a free chat", () => {
    const source: ChatsSide = {
      bots: [{
        id: "instance-site", threadId: "t-site", projectId: "project-site", sourceBotId: "original",
        folders: [{ id: "folder-1", name: "Landing" }],
        tasks: [{ threadId: "t-site", title: "Site work", createdAt: 10, folderId: "folder-1", projectId: "folder-1", resumeCursors: {} }],
      }],
      groups: [],
      thread: (threadId) => threadId === "t-site" ? rows([["m1", 10], ["m2", 20]]) : { rows: [], leaf: null },
    };
    const empty: ChatsSide = { bots: [], groups: [], thread: () => ({ rows: [], leaf: null }) };
    const deferred = planChatMerge(source, empty);
    expect(deferred).toMatchObject({ conversations: 0, skippedBots: 1, threads: [] });

    // Once the instance exists on the target, the conversation arrives under that owner with its folder and project.
    const target: ChatsSide = {
      bots: [{ id: "instance-site", threadId: "t-main", projectId: "project-site", sourceBotId: "original", folders: [{ id: "folder-1", name: "Landing" }], tasks: [] }],
      groups: [],
      thread: () => ({ rows: [], leaf: null }),
    };
    const merged = planChatMerge(source, target);
    expect(merged).toMatchObject({ conversations: 1, messages: 2, skippedBots: 0 });
    expect(merged.threads[0]!.owner).toEqual({ kind: "bot", id: "instance-site" });
    expect(merged.threads[0]!.task).toMatchObject({ threadId: "t-site", folderId: "folder-1", projectId: "folder-1" });
  });
});
