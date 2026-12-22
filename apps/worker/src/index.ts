import dotenv from "dotenv";
import { resolve } from "node:path";
import { Redis } from "ioredis";
import { Worker, type Job } from "bullmq";
import { PrismaClient } from "@prisma/client";

// Load the worker-local environment first, then fall back to the repository root.

interface DeploymentJobData {
  deploymentId: string;
  projectId: string;
  commitSha: string;
  repository: string;
  branch: string;
}
dotenv.config({ path: resolve(process.cwd(), ".env") });
dotenv.config({ path: resolve(process.cwd(), "../../.env"), override: false });

const connection = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
  maxRetriesPerRequest: null,
});
const prisma = new PrismaClient();

const worker = new Worker<DeploymentJobData>(
  "deployment-queue",
  async (job: Job<DeploymentJobData>) => {
    const { deploymentId, projectId, commitSha } = job.data;

    console.log(
      `Claimed deployment ${deploymentId} for project ${projectId} at commit ${commitSha}`,
    );

    await prisma.deployment.updateMany({
      where: { id: deploymentId, status: "QUEUED" },
      data: { status: "BUILDING", startedAt: new Date() },
    });

    // The isolated Docker runner is intentionally not invoked in this queue-foundation stage.
    // The next implementation stage will connect this job to the restricted runner.
    console.log(
      `Deployment ${deploymentId} is claimed. Build execution is not enabled yet.`,
    );
  },
  { connection, concurrency: 2 },
);

worker.on("completed", (job) => {
  console.log(`Deployment job ${job.id} claimed by worker.`);
});

worker.on("failed", (job, error) => {
  console.error(`Deployment job ${job?.id ?? "unknown"} failed:`, error);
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
