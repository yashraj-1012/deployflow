import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { asyncRoute } from "../lib/async-route.js";
import { getRouteParam } from "../lib/route-param.js";

const router = Router();

const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2, "Workspace name must contain at least 2 characters.").max(80),
});

const updateWorkspaceSchema = createWorkspaceSchema;

router.get(
  "/",
  asyncRoute(async (_req, res) => {
    const workspaces = await prisma.workspace.findMany({
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { projects: true } } },
    });
    res.json({ data: workspaces });
  }),
);

router.post(
  "/",
  asyncRoute(async (req, res) => {
    const parsed = createWorkspaceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      return;
    }

    const workspace = await prisma.workspace.create({ data: parsed.data });
    res.status(201).json({ data: workspace });
  }),
);

router.get(
  "/:workspaceId",
  asyncRoute(async (req, res) => {
    const workspaceId = getRouteParam(req, "workspaceId");
    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      include: {
        projects: { orderBy: { createdAt: "desc" } },
        _count: { select: { projects: true } },
      },
    });

    if (!workspace) {
      res.status(404).json({ error: "WORKSPACE_NOT_FOUND" });
      return;
    }

    res.json({ data: workspace });
  }),
);

router.patch(
  "/:workspaceId",
  asyncRoute(async (req, res) => {
    const workspaceId = getRouteParam(req, "workspaceId");
    const parsed = updateWorkspaceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      return;
    }

    const existing = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { id: true },
    });
    if (!existing) {
      res.status(404).json({ error: "WORKSPACE_NOT_FOUND" });
      return;
    }

    const workspace = await prisma.workspace.update({
      where: { id: workspaceId },
      data: parsed.data,
    });
    res.json({ data: workspace });
  }),
);

router.delete(
  "/:workspaceId",
  asyncRoute(async (req, res) => {
    const workspaceId = getRouteParam(req, "workspaceId");
    const existing = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { id: true },
    });
    if (!existing) {
      res.status(404).json({ error: "WORKSPACE_NOT_FOUND" });
      return;
    }

    await prisma.workspace.delete({ where: { id: workspaceId } });
    res.status(204).send();
  }),
);

export default router;
