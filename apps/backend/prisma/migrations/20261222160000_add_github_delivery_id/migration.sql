-- Add idempotency key for GitHub webhook deliveries.
ALTER TABLE "Deployment" ADD COLUMN "githubDeliveryId" TEXT;
CREATE UNIQUE INDEX "Deployment_githubDeliveryId_key" ON "Deployment"("githubDeliveryId");
