import dotenv from "dotenv";
import { resolve } from "node:path";
import { Redis } from "ioredis";
import { Queue } from "bullmq";

// The worker runs from apps/worker, so load its local .env first and then
// fall back to the repository-root .env used by Docker Compose and the backend.
dotenv.config({ path: resolve(process.cwd(), ".env") });
dotenv.config({ path: resolve(process.cwd(), "../../.env"), override: false });

const connection = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
  maxRetriesPerRequest: null,
});

const deploymentQueue = new Queue("deployment-queue", { connection });

await deploymentQueue.waitUntilReady();
console.log("DeployFlow worker infrastructure connected; queue is ready.");

async function shutdown() {
  await deploymentQueue.close();
  await connection.quit();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
