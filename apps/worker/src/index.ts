import "dotenv/config";
import IORedis from "ioredis";
import { Queue } from "bullmq";

const connection = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", {
  maxRetriesPerRequest: null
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
