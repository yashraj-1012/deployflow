import "dotenv/config";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { resolve } from "node:path";
import { Prisma } from "@prisma/client";
import type { HealthResponse } from "@deployflow/shared";
import workspacesRouter from "./routes/workspaces.js";
import projectsRouter from "./routes/projects.js";
import githubRouter from "./routes/github.js";
import webhooksRouter from "./routes/webhooks.js";
import environmentVariablesRouter from "./routes/environment-variables.js";
import deploymentsRouter from "./routes/deployments.js";

export const app = express();

app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN ?? "http://localhost:5173" }));
app.use(
  "/api/webhooks",
  express.raw({ type: "application/json", limit: "1mb" }),
);
app.use(express.json({ limit: "1mb" }));
app.use("/api/projects", environmentVariablesRouter);

app.get("/api/health", (_req, res) => {
  const payload: HealthResponse = {
    status: "ok",
    service: "deployflow-api",
    timestamp: new Date().toISOString(),
  };
  res.status(200).json(payload);
});

app.use("/api/workspaces", workspacesRouter);
app.use("/api/projects", projectsRouter);
app.use("/api/deployments", deploymentsRouter);
app.use("/api/github", githubRouter);
app.use("/api/webhooks", webhooksRouter);

const frontendDist = resolve(process.cwd(), "apps/frontend/dist");
app.use(express.static(frontendDist));
app.get(/^(?!\/api\/).*/, (_req, res) => {
  res.sendFile(resolve(frontendDist, "index.html"), (error) => {
    if (error) res.status(404).json({ error: "FRONTEND_NOT_FOUND" });
  });
});

app.use((req, res) => {
  res.status(404).json({ error: "ROUTE_NOT_FOUND", path: req.path });
});

app.use(
  (
    error: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    if (error instanceof Error && "statusCode" in error) {
      const statusCode = Number(
        (error as Error & { statusCode: number }).statusCode,
      );
      if ([404, 429, 502].includes(statusCode)) {
        res.status(statusCode).json({ error: error.message });
        return;
      }
    }

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2025") {
        res.status(404).json({ error: "RESOURCE_NOT_FOUND" });
        return;
      }
      if (error.code === "P2003") {
        res.status(409).json({ error: "RELATED_RESOURCE_CONFLICT" });
        return;
      }
    }

    console.error("API request failed:", error);
    res.status(500).json({ error: "INTERNAL_SERVER_ERROR" });
  },
);
