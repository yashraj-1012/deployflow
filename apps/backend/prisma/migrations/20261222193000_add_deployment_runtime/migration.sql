-- Persist runtime container details for successful deployments.
ALTER TABLE "Deployment"
  ADD COLUMN "containerId" TEXT,
  ADD COLUMN "containerPort" INTEGER,
  ADD COLUMN "hostPort" INTEGER,
  ADD COLUMN "deploymentUrl" TEXT;

CREATE UNIQUE INDEX "Deployment_containerId_key" ON "Deployment"("containerId");
