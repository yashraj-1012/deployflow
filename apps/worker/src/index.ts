import dotenv from "dotenv";
import { resolve } from "node:path";
import { Redis } from "ioredis";
import { Worker, type Job } from "bullmq";
import { PrismaClient } from "@prisma/client";
import { buildDeploymentImage, runDeploymentContainer } from "./runner.js";
import { decryptValue } from "./encryption.js";

dotenv.config({ path: resolve(process.cwd(), ".env") });
dotenv.config({
  path: resolve(process.cwd(), "../../.env"),
  override: false,
});

interface DeploymentJobData {
  deploymentId: string;
  projectId: string;
  commitSha: string;
  repository: string;
  branch: string;
}

const connection = new Redis(
  process.env.REDIS_URL ?? "redis://localhost:6379",
  { maxRetriesPerRequest: null },
);

const prisma = new PrismaClient();

const worker = new Worker<DeploymentJobData>(
  "deployment-queue",
  async (job: Job<DeploymentJobData>) => {
    const { deploymentId, projectId, commitSha, repository } = job.data;

    const claimed = await prisma.deployment.updateMany({
      where: {
        id: deploymentId,
        projectId,
        status: "QUEUED",
      },
      data: {
        status: "BUILDING",
        startedAt: new Date(),
      },
    });

    if (claimed.count === 0) {
      console.log(
        `Skipping deployment ${deploymentId}; it is no longer QUEUED.`,
      );
      return;
    }

    console.log(
      `Building deployment ${deploymentId} from ${repository}@${commitSha}`,
    );

    try {
      const result = await buildDeploymentImage({
        deploymentId,
        repository,
        commitSha,
      });

      await prisma.deployment.update({
        where: { id: deploymentId },
        data: {
          status: "BUILT",
          imageDigest: result.imageId,
          buildLogs: result.logs,
        },
      });

      console.log(
        `Image built for deployment ${deploymentId}: ${result.imageId}`,
      );

      await prisma.deployment.update({
        where: { id: deploymentId },
        data: { status: "DEPLOYING" },
      });

      // Fetch encrypted project variables directly from PostgreSQL.
      // Never include decrypted values in BullMQ job data.
      const variables = await prisma.projectEnvironmentVariable.findMany({
        where: { projectId },
        select: {
          key: true,
          encryptedValue: true,
        },
      });

      const environment: Record<string, string> = {};

      for (const variable of variables) {
        environment[variable.key] = decryptValue(variable.encryptedValue);
      }

      const runtime = await runDeploymentContainer(
        deploymentId,
        result.imageId,
        environment,
      );

      await prisma.deployment.update({
        where: { id: deploymentId },
        data: {
          status: "SUCCESS",
          containerId: runtime.containerId,
          containerPort: runtime.containerPort,
          hostPort: runtime.hostPort,
          deploymentUrl: runtime.url,
          finishedAt: new Date(),
        },
      });

      console.log(`Deployment ${deploymentId} is healthy at ${runtime.url}`);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown deployment error";

      await prisma.deployment.update({
        where: { id: deploymentId },
        data: {
          status: "FAILED",
          buildLogs: message.slice(-64 * 1024),
          finishedAt: new Date(),
        },
      });

      throw error;
    }
  },
  {
    connection,
    concurrency: 1,
  },
);

worker.on("completed", (job) => {
  console.log(`Deployment build job ${job.id} completed.`);
});

worker.on("failed", (job, error) => {
  console.error(
    `Deployment job ${job?.id ?? "unknown"} failed:`,
    error.message,
  );
});

await worker.waitUntilReady();

console.log("DeployFlow deployment worker connected and listening.");

async function shutdown() {
  await worker.close();
  await prisma.$disconnect();
  await connection.quit();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
