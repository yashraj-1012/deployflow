import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { asyncRoute } from "../lib/async-route.js";
import { getRouteParam } from "../lib/route-param.js";

const router = Router();

const repositoryPattern = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

const createProjectSchema = z.object({
  name: z.string().trim().min(2).max(100),
  repository: z.string().trim().regex(repositoryPattern, "Repository must use owner/repository format."),
  branch: z.string().trim().min(1).max(250).default("main"),
});

const updateProjectSchema = createProjectSchema.partial();

router.get(
  "/workspace/:workspaceId",
  asyncRoute(async (req, res) => {
    const workspaceId = getRouteParam(req, "workspaceId");
    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { id: true },
    });
    if (!workspace) {
      res.status(404).json({ error: "WORKSPACE_NOT_FOUND" });
      return;
    }

    const projects = await prisma.project.findMany({
      where: { workspaceId },
      orderBy: { updatedAt: "desc" },
      include: {
        _count: { select: { deployments: true } },
        deployments: { orderBy: { createdAt: "desc" }, take: 1 },
      },
    });
    res.json({ data: projects });
  }),
);

router.post(
  "/workspace/:workspaceId",
  asyncRoute(async (req, res) => {
    const workspaceId = getRouteParam(req, "workspaceId");
    const parsed = createProjectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      return;
    }

    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { id: true },
    });
    if (!workspace) {
      res.status(404).json({ error: "WORKSPACE_NOT_FOUND" });
      return;
    }

    const project = await prisma.project.create({
      data: { ...parsed.data, workspaceId },
    });
    res.status(201).json({ data: project });
  }),
);

router.get(
  "/:projectId",
  asyncRoute(async (req, res) => {
    const projectId = getRouteParam(req, "projectId");
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: {
        deployments: { orderBy: { createdAt: "desc" } },
        _count: { select: { deployments: true } },
      },
    });
    if (!project) {
      res.status(404).json({ error: "PROJECT_NOT_FOUND" });
      return;
    }
    res.json({ data: project });
  }),
);

router.patch(
  "/:projectId",
  asyncRoute(async (req, res) => {
    const projectId = getRouteParam(req, "projectId");
    const parsed = updateProjectSchema.safeParse(req.body);
    if (!parsed.success || Object.keys(req.body ?? {}).length === 0) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        details: parsed.success ? "At least one field must be provided." : parsed.error.flatten(),
      });
      return;
    }

    const existing = await prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true },
    });
    if (!existing) {
      res.status(404).json({ error: "PROJECT_NOT_FOUND" });
      return;
    }

    const project = await prisma.project.update({
      where: { id: projectId },
      data: parsed.data,
    });
    res.json({ data: project });
  }),
);

router.delete(
  "/:projectId",
  asyncRoute(async (req, res) => {
    const projectId = getRouteParam(req, "projectId");
    const existing = await prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true },
    });
    if (!existing) {
      res.status(404).json({ error: "PROJECT_NOT_FOUND" });
      return;
    }

    await prisma.project.delete({ where: { id: projectId } });
    res.status(204).send();
  }),
);

export default router;
