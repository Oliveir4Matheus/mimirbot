import { isOverviewPeriod, isOverviewSection, OVERVIEW_PERIODS, OVERVIEW_SECTIONS } from "../../shared/project-overview.ts";
import type { RoutineRun } from "../routines.ts";
import { createProjectOverviewService, type ProjectOverviewService } from "../project-overview.ts";
import type { Store } from "../store.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface ProjectOverviewRouteDeps {
  store: Pick<Store, "bots" | "groups" | "projectInstances" | "projectRecord">;
  dataDir: string;
  routines: () => { listRuns(): RoutineRun[] } | null;
  now?: () => number;
  service?: ProjectOverviewService;
}

export function createProjectOverviewRoutes(deps: ProjectOverviewRouteDeps): RouteHandler {
  const service = deps.service ?? createProjectOverviewService({
    store: deps.store,
    dataDir: deps.dataDir,
    routines: deps.routines,
    ...(deps.now ? { now: deps.now } : {}),
  });
  const now = deps.now ?? Date.now;

  return async ({ res, url, path, method, json }) => {
    const match = path.match(/^\/api\/projects\/([\w-]+)\/overview$/);
    if (!match) return PASS;
    if (method !== "GET") return json(res, 405, { error: "method not allowed" });
    const project = deps.store.projectRecord(match[1]!);
    if (!project) return json(res, 404, { error: "no such project" });

    const periodRaw = url.searchParams.get("period") ?? "last7Days";
    if (!isOverviewPeriod(periodRaw)) {
      return json(res, 400, { error: `period must be one of ${OVERVIEW_PERIODS.join(", ")}` });
    }
    const tzRaw = url.searchParams.get("tz");
    const tzOffsetMinutes = tzRaw === null ? new Date(now()).getTimezoneOffset() : Number(tzRaw);
    if (tzRaw !== null && (!/^-?\d{1,4}$/.test(tzRaw) || !Number.isInteger(tzOffsetMinutes) || Math.abs(tzOffsetMinutes) > 840)) {
      return json(res, 400, { error: "tz must be the viewer's offset in minutes, as Date.getTimezoneOffset() returns it" });
    }
    const sectionRaw = url.searchParams.get("section");
    if (sectionRaw !== null && !isOverviewSection(sectionRaw)) {
      return json(res, 400, { error: `section must be one of ${OVERVIEW_SECTIONS.join(", ")}` });
    }
    res.setHeader("cache-control", "no-store");
    try {
      const result = await service.overview(project, {
        period: periodRaw,
        tzOffsetMinutes,
        ...(sectionRaw !== null ? { section: sectionRaw } : {}),
        refreshStorage: url.searchParams.get("refreshStorage") === "1",
      });
      return json(res, 200, result);
    } catch {
      return json(res, 500, { error: "Could not build the project overview" });
    }
  };
}
