import { createHmac, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { asyncRoute } from "../lib/async-route.js";
import { enqueueDeployment } from "../lib/deployment-queue.js";

const router = Router();

router.post(
  "/github",
  asyncRoute(async (req, res) => {
    const secret = process.env.GITHUB_WEBHOOK_SECRET;
    if (!secret) {
      res.status(503).json({ error: "WEBHOOK_NOT_CONFIGURED" });
      return;
    }

    if (!Buffer.isBuffer(req.body)) {
      res.status(415).json({ error: "EXPECTED_RAW_JSON_BODY" });
      return;
    }

    const signature = req.header("x-hub-signature-256") ?? "";
    const expected = `sha256=${createHmac("sha256", secret).update(req.body).digest("hex")}`;
    const receivedBuffer = Buffer.from(signature);
    const expectedBuffer = Buffer.from(expected);
    if (
      receivedBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(receivedBuffer, expectedBuffer)
    ) {
      res.status(401).json({ error: "INVALID_WEBHOOK_SIGNATURE" });
      return;
    }

    const event = req.header("x-github-event");
    const deliveryId = req.header("x-github-delivery");
    if (!deliveryId) {
      res.status(400).json({ error: "MISSING_DELIVERY_ID" });
      return;
    }
    if (event !== "push") {
      res.status(202).json({ data: { ignored: true, reason: "UNSUPPORTED_EVENT" } });
      return;
    }

    let payload: {
      ref?: string;
      after?: string;
      repository?: { full_name?: string };
    };
    try {
      payload = JSON.parse(req.body.toString("utf8")) as typeof payload;
    } catch {
      res.status(400).json({ error: "INVALID_JSON_PAYLOAD" });
      return;
    }

    const repository = payload.repository?.full_name;
    const branch = payload.ref?.startsWith("refs/heads/")
      ? payload.ref.slice("refs/heads/".length)
      : "";
    const commitSha = payload.after;

    if (!repository || !branch || !commitSha || !/^[a-f0-9]{40}$/i.test(commitSha)) {
      res.status(400).json({ error: "INVALID_PUSH_PAYLOAD" });
      return;
    }

    const existing = await prisma.deployment.findUnique({
      where: { githubDeliveryId: deliveryId },
      select: {
        id: true,
        status: true,
        projectId: true,
        commitSha: true,
        project: { select: { repository: true, branch: true } },
      },
    });

    if (existing) {
      // Re-enqueue QUEUED deliveries safely if GitHub retries after a transient Redis failure.
      if (existing.status === "QUEUED" && existing.commitSha) {
        try {
          await enqueueDeployment({
            deploymentId: existing.id,
            projectId: existing.projectId,
            commitSha: existing.commitSha,
            repository: existing.project.repository,
            branch: existing.project.branch,
          });
        } catch (error) {
          console.error("Failed to re-enqueue GitHub delivery:", error);
          res.status(503).json({ error: "DEPLOYMENT_QUEUE_UNAVAILABLE" });
          return;
        }
      }
      res.status(200).json({ data: { duplicate: true, deployment: { id: existing.id, status: existing.status } } });
      return;
    }

    const project = await prisma.project.findFirst({
      where: { repository, branch },
      select: { id: true },
    });
    if (!project) {
      res.status(202).json({ data: { ignored: true, reason: "PROJECT_NOT_REGISTERED" } });
      return;
    }

    const deployment = await prisma.deployment.create({
      data: {
        projectId: project.id,
        status: "QUEUED",
        commitSha,
        githubDeliveryId: deliveryId,
      },
      select: { id: true, status: true, commitSha: true, createdAt: true },
    });

    try {
      await enqueueDeployment({
        deploymentId: deployment.id,
        projectId: project.id,
        commitSha,
        repository,
        branch,
      });
    } catch (error) {
      // Keep the database record QUEUED. A GitHub retry can safely enqueue it again by job ID.
      console.error("Failed to enqueue deployment:", error);
      res.status(503).json({ error: "DEPLOYMENT_QUEUE_UNAVAILABLE" });
      return;
    }

    res.status(202).json({ data: { queued: true, deployment } });
  }),
);

export default router;
