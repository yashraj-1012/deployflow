import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { asyncRoute } from "../lib/async-route.js";
import { getRouteParam } from "../lib/route-param.js";
import { enqueueRollback } from "../lib/deployment-queue.js";

const router = Router();

const statusValues = [
  "QUEUED",
  "BUILDING",
  "BUILT",
  "DEPLOYING",
  "SUCCESS",
  "FAILED",
  "CANCELLED",
] as const;

const listSchema = z.object({
  workspaceId: z.string().min(1),
  projectId: z.string().min(1).optional(),
  status: z.enum(statusValues).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

router.get(
  "/",
  asyncRoute(async (req, res) => {
    const parsed = listSchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        details: parsed.error.flatten(),
      });
      return;
    }

    const { workspaceId, projectId, status, limit, offset } = parsed.data;
    const where = {
      ...(status ? { status } : {}),
      project: {
        workspaceId,
        ...(projectId ? { id: projectId } : {}),
      },
    };

    const [deployments, total] = await Promise.all([
      prisma.deployment.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: limit,
        skip: offset,
        select: {
          id: true,
          projectId: true,
          status: true,
          commitSha: true,
          imageDigest: true,
          containerId: true,
          containerPort: true,
          hostPort: true,
          deploymentUrl: true,
          startedAt: true,
          finishedAt: true,
          createdAt: true,
          project: {
            select: {
              id: true,
              name: true,
              repository: true,
              branch: true,
              workspaceId: true,
            },
          },
        },
      }),
      prisma.deployment.count({ where }),
    ]);

    res.json({
      data: deployments,
      pagination: {
        total,
        limit,
        offset,
        hasMore: offset + deployments.length < total,
      },
    });
  }),
);

router.get(
  "/:deploymentId",
  asyncRoute(async (req, res) => {
    const deploymentId = getRouteParam(req, "deploymentId");
    const deployment = await prisma.deployment.findUnique({
      where: { id: deploymentId },
      include: {
        project: {
          select: {
            id: true,
            name: true,
            repository: true,
            branch: true,
            workspaceId: true,
          },
        },
      },
    });

    if (!deployment) {
      res.status(404).json({ error: "DEPLOYMENT_NOT_FOUND" });
      return;
    }

    res.json({ data: deployment });
  }),
);


router.post(
  "/:deploymentId/rollback",
  asyncRoute(async (req, res) => {
    const deploymentId = getRouteParam(req, "deploymentId");
    const source = await prisma.deployment.findUnique({
      where: { id: deploymentId },
      include: {
        project: {
          select: {
            id: true,
            repository: true,
            branch: true,
            workspaceId: true,
          },
        },
      },
    });

    if (!source) {
      res.status(404).json({ error: "DEPLOYMENT_NOT_FOUND" });
      return;
    }
    if (source.status !== "SUCCESS" || !source.imageDigest) {
      res.status(409).json({ error: "ROLLBACK_REQUIRES_SUCCESSFUL_IMAGE" });
      return;
    }

    const previous = await prisma.deployment.findFirst({
      where: {
        projectId: source.projectId,
        status: "SUCCESS",
        containerId: { not: null },
      },
      orderBy: { createdAt: "desc" },
      select: { id: true, containerId: true },
    });

    if (!previous?.containerId) {
      res.status(409).json({ error: "NO_ACTIVE_DEPLOYMENT_TO_REPLACE" });
      return;
    }
    if (previous.id === source.id) {
      res.status(409).json({ error: "DEPLOYMENT_ALREADY_CURRENT" });
      return;
    }

    const rollback = await prisma.deployment.create({
      data: {
        projectId: source.projectId,
        status: "QUEUED",
        commitSha: source.commitSha,
        imageDigest: source.imageDigest,
        buildLogs: `Rollback requested to deployment ${source.id}. Waiting for worker.`,
      },
    });

    try {
      await enqueueRollback({
        deploymentId: rollback.id,
        projectId: source.projectId,
        commitSha: source.commitSha ?? "0000000000000000000000000000000000000000",
        repository: source.project.repository,
        branch: source.project.branch,
        imageId: source.imageDigest,
        rollbackFromDeploymentId: source.id,
        previousContainerId: previous.containerId,
      });
    } catch (error) {
      await prisma.deployment.update({
        where: { id: rollback.id },
        data: {
          status: "FAILED",
          buildLogs: "Rollback could not be queued. Please retry.",
          finishedAt: new Date(),
        },
      });
      throw error;
    }

    res.status(202).json({
      data: {
        deploymentId: rollback.id,
        rollbackFromDeploymentId: source.id,
        status: rollback.status,
      },
    });
  }),
);

export default router;
