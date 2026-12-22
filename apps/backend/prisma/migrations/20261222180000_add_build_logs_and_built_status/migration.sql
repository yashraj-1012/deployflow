ALTER TYPE "DeploymentStatus" ADD VALUE 'BUILT';
ALTER TABLE "Deployment" ADD COLUMN "buildLogs" TEXT;
