import { Queue } from "bullmq";
import { Redis } from "ioredis";

export interface DeploymentJobData {
  deploymentId: string;
  projectId: string;
  commitSha: string;
  repository: string;
  branch: string;
}

const connection = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
  maxRetriesPerRequest: null,
});

export const deploymentQueue = new Queue<DeploymentJobData>("deployment-queue", {
  connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 2_000 },
    removeOnComplete: 100,
    removeOnFail: 100,
  },
});

export async function enqueueDeployment(data: DeploymentJobData) {
  return deploymentQueue.add("deploy", data, { jobId: data.deploymentId });
}
