import "dotenv/config";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import type { HealthResponse } from "@deployflow/shared";

const app = express();
const port = Number(process.env.PORT ?? 4000);

app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN ?? "http://localhost:5173" }));
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => {
  const payload: HealthResponse = {
    status: "ok",
    service: "deployflow-api",
    timestamp: new Date().toISOString()
  };
  res.status(200).json(payload);
});

app.listen(port, () => {
  console.log(`DeployFlow API listening on http://localhost:${port}`);
});
