import { describe, expect, it } from "vitest";
import { initialState, reducer, type Bot, type Group } from "./store";

const bot = (id: string, extra: Partial<Bot> = {}): Bot => ({
  id, threadId: `${id}-main`, name: id, title: "", description: "", color: "green", unread: false, notifications: true,
  modelSelection: { instanceId: "claude", model: "sonnet" }, messages: [], ...extra,
});
const group = (id: string, extra: Partial<Group> = {}): Group => ({
  id, threadId: `${id}-thread`, name: id, memberIds: [], defaultResponder: { kind: "mentions" }, bulletin: "",
  unread: false, createdAt: 1, messages: [], ...extra,
});

describe("projects and conversations state", () => {
  it("hydrates originals with project instances and project records", () => {
    const original = bot("original");
    const instance = bot("instance", { projectId: "site", sourceBotId: "original", folders: [{ id: "folders-1", name: "Landing" }] });
    const state = reducer(initialState, {
      type: "hydrate",
      bots: [original],
      instances: [instance],
      projects: [{ id: "site", name: "Site", cwd: "/tmp/site", chiefInstanceId: "instance", createdAt: 1 }],
      groups: [],
      sections: [],
      computerControl: {},
    });
    expect(state.bots.map((entry) => entry.id)).toEqual(["original", "instance"]);
    expect(state.projects).toMatchObject([{ id: "site", name: "Site", chiefInstanceId: "instance" }]);
  });

  it("patches and deletes projects, removing their instances and rooms from view", () => {
    const state = {
      ...initialState,
      bots: [bot("original"), bot("instance", { projectId: "site" }), bot("other", { projectId: "app" })],
      groups: [group("site-room", { projectId: "site" }), group("free-room")],
      projects: [{ id: "site", name: "Site", createdAt: 1 }, { id: "app", name: "App", createdAt: 1 }],
    };
    const patched = reducer(state, { type: "projectPatched", project: { id: "site", name: "Site v2", archivedAt: 5, createdAt: 1 } });
    expect(patched.projects.find((project) => project.id === "site")).toMatchObject({ name: "Site v2", archivedAt: 5 });
    const deleted = reducer(patched, { type: "projectDeleted", projectId: "site" });
    expect(deleted.projects.map((project) => project.id)).toEqual(["app"]);
    expect(deleted.bots.map((entry) => entry.id)).toEqual(["original", "other"]);
    expect(deleted.groups.map((entry) => entry.id)).toEqual(["free-room"]);
  });

  it("switches between Projects, Conversations and Bots while keeping project chat selection", () => {
    const projects = reducer(initialState, { type: "showProjects" });
    expect(projects.activeView).toBe("projects");
    const conversations = reducer(projects, { type: "showConversations" });
    expect(conversations.activeView).toBe("conversations");
    const state = {
      ...conversations,
      bots: [bot("original"), bot("instance", { projectId: "site", tasks: [{ threadId: "instance-main", title: "A", createdAt: 1 }, { threadId: "instance-new", title: "B", createdAt: 2, updatedAt: 2 }] })],
    };
    const selected = reducer(state, { type: "selectProjectItem", id: "instance" });
    expect(selected.selectedId).toBe("instance");
    expect(selected.activeView).toBe("conversations");
    const switched = reducer(selected, { type: "switchTask", botId: "instance", threadId: "instance-new", preserveView: true });
    expect(switched.activeView).toBe("conversations");
    expect(switched.selectedId).toBe("instance");
    expect(switched.bots.find((entry) => entry.id === "instance")?.switchingTo).toBe("instance-new");
    const normal = reducer(selected, { type: "switchTask", botId: "instance", threadId: "instance-new" });
    expect(normal.activeView).toBe("chat");
  });
});
