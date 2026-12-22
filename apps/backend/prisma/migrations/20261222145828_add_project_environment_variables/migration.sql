-- DropIndex
DROP INDEX "Deployment_containerId_key";

-- CreateTable
CREATE TABLE "ProjectEnvironmentVariable" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "encryptedValue" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectEnvironmentVariable_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProjectEnvironmentVariable_projectId_idx" ON "ProjectEnvironmentVariable"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectEnvironmentVariable_projectId_key_key" ON "ProjectEnvironmentVariable"("projectId", "key");

-- AddForeignKey
ALTER TABLE "ProjectEnvironmentVariable" ADD CONSTRAINT "ProjectEnvironmentVariable_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
