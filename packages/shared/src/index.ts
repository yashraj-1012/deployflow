export type DeploymentStatus =
  | "queued"
  | "building"
  | "deploying"
  | "success"
  | "failed"
  | "cancelled";

export interface HealthResponse {
  status: "ok";
  service: "deployflow-api";
  timestamp: string;
}
