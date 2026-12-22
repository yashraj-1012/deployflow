
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { asyncRoute } from "../lib/async-route.js";
import { getRouteParam } from "../lib/route-param.js";
import { encryptValue } from "../lib/encryption.js";

const router = Router();

const keySchema = z.string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "Invalid environment variable name.");

const upsertSchema = z.object({
  key: keySchema,
  value: z.string().max(16384),
}).strict();

router.get(
  "/:projectId/env",
  asyncRoute(async (req, res) => {
    const projectId = getRouteParam(req, "projectId");

    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true },
    });

    if (!project) {
      res.status(404).json({ error: "PROJECT_NOT_FOUND" });
      return;
    }

    const variables = await prisma.projectEnvironmentVariable.findMany({
      where: { projectId },
      orderBy: { key: "asc" },
      select: {
        id: true,
        key: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    res.json({
      data: variables.map((variable) => ({
        ...variable,
        maskedValue: "••••••••",
        isSecret: true,
      })),
    });
  }),
);

router.post(
  "/:projectId/env",
  asyncRoute(async (req, res) => {
    const projectId = getRouteParam(req, "projectId");
    const parsed = upsertSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        details: parsed.error.flatten(),
      });
      return;
    }

    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true },
    });

    if (!project) {
      res.status(404).json({ error: "PROJECT_NOT_FOUND" });
      return;
    }

    const encryptedValue = encryptValue(parsed.data.value);

    const variable = await prisma.projectEnvironmentVariable.upsert({
      where: {
        projectId_key: {
          projectId,
          key: parsed.data.key,
        },
      },
      create: {
        projectId,
        key: parsed.data.key,
        encryptedValue,
      },
      update: {
        encryptedValue,
      },
      select: {
        id: true,
        key: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    res.status(200).json({
      data: {
        ...variable,
        maskedValue: "••••••••",
        isSecret: true,
      },
    });
  }),
);

router.delete(
  "/:projectId/env/:key",
  asyncRoute(async (req, res) => {
    const projectId = getRouteParam(req, "projectId");
    const key = getRouteParam(req, "key");

    const parsedKey = keySchema.safeParse(key);

    if (!parsedKey.success) {
      res.status(400).json({ error: "INVALID_ENVIRONMENT_VARIABLE_NAME" });
      return;
    }

    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true },
    });

    if (!project) {
      res.status(404).json({ error: "PROJECT_NOT_FOUND" });
      return;
    }

    const existing = await prisma.projectEnvironmentVariable.findUnique({
      where: {
        projectId_key: {
          projectId,
          key: parsedKey.data,
        },
      },
      select: { id: true },
    });

    if (!existing) {
      res.status(404).json({
        error: "ENVIRONMENT_VARIABLE_NOT_FOUND",
      });
      return;
    }

    await prisma.projectEnvironmentVariable.delete({
      where: { id: existing.id },
    });

    res.status(204).send();
  }),
);

export default router;
