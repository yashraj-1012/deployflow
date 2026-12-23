import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import request from "supertest";

const { enqueueRollbackMock } = vi.hoisted(() => ({ enqueueRollbackMock: vi.fn() }));

vi.mock("../src/lib/deployment-queue.js", () => ({
  enqueueRollback: enqueueRollbackMock,
}));
import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";

describe("DeployFlow API integration", () => {
  let workspaceId: string;

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    const workspace = await prisma.workspace.create({
      data: { name: "Integration Test Workspace" },
    });
    workspaceId = workspace.id;
  });

  afterEach(async () => {
    await prisma.workspace.deleteMany({ where: { id: workspaceId } });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("returns API health", async () => {
    const response = await request(app).get("/api/health");
    expect(response.status).toBe(200);
    expect(response.body.status).toBe("ok");
    expect(response.body.service).toBe("deployflow-api");
  });

  it("creates and retrieves a workspace", async () => {
    const created = await request(app)
      .post("/api/workspaces")
      .send({ name: "QA Workspace" });
    expect(created.status).toBe(201);
    expect(created.body.data.name).toBe("QA Workspace");

    const retrieved = await request(app).get(
      "/api/workspaces/" + created.body.data.id,
    );
    expect(retrieved.status).toBe(200);
    expect(retrieved.body.data.id).toBe(created.body.data.id);
    await prisma.workspace.delete({ where: { id: created.body.data.id } });
  });

  it("rejects an invalid workspace name", async () => {
    const response = await request(app)
      .post("/api/workspaces")
      .send({ name: " " });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe("VALIDATION_ERROR");
  });

  it("creates, lists, retrieves, and updates a project", async () => {
    const created = await request(app)
      .post("/api/projects/workspace/" + workspaceId)
      .send({
        name: "DeployFlow Test Project",
        repository: "yashraj-1012/deployflow",
        branch: "main",
      });
    expect(created.status).toBe(201);
    const projectId = created.body.data.id as string;

    const listed = await request(app).get(
      "/api/projects/workspace/" + workspaceId,
    );
    expect(listed.status).toBe(200);
    expect(listed.body.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: projectId })]),
    );

    const retrieved = await request(app).get("/api/projects/" + projectId);
    expect(retrieved.status).toBe(200);
    expect(retrieved.body.data.repository).toBe("yashraj-1012/deployflow");

    const updated = await request(app)
      .patch("/api/projects/" + projectId)
      .send({ name: "Updated DeployFlow Test Project" });
    expect(updated.status).toBe(200);
    expect(updated.body.data.name).toBe("Updated DeployFlow Test Project");
  });

  it("rejects an invalid repository format", async () => {
    const response = await request(app)
      .post("/api/projects/workspace/" + workspaceId)
      .send({ name: "Invalid Repo", repository: "not-a-repository" });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe("VALIDATION_ERROR");
  });

  it("returns 404 when a project does not exist", async () => {
    const response = await request(app).get(
      "/api/projects/nonexistent-project",
    );
    expect(response.status).toBe(404);
    expect(response.body.error).toBe("PROJECT_NOT_FOUND");
  });

  it("rejects an empty project update", async () => {
    const created = await request(app)
      .post("/api/projects/workspace/" + workspaceId)
      .send({
        name: "Project For Empty Update",
        repository: "yashraj-1012/deployflow",
      });
    const response = await request(app)
      .patch("/api/projects/" + created.body.data.id)
      .send({});
    expect(response.status).toBe(400);
    expect(response.body.error).toBe("VALIDATION_ERROR");
  });

  it("lists deployment history with project and status filters", async () => {
    const project = await prisma.project.create({
      data: {
        name: "Deployment History Project",
        repository: "yashraj-1012/deployflow",
        branch: "main",
        workspaceId,
      },
    });

    await prisma.deployment.createMany({
      data: [
        { projectId: project.id, status: "SUCCESS", commitSha: "a".repeat(40), buildLogs: "Build completed" },
        { projectId: project.id, status: "FAILED", commitSha: "b".repeat(40), buildLogs: "Build failed" },
      ],
    });

    const all = await request(app)
      .get("/api/deployments")
      .query({ workspaceId, limit: 10 });
    expect(all.status).toBe(200);
    expect(all.body.data).toHaveLength(2);
    expect(all.body.data[0].project.name).toBe("Deployment History Project");
    expect(all.body.pagination.total).toBe(2);

    const failed = await request(app)
      .get("/api/deployments")
      .query({ workspaceId, status: "FAILED" });
    expect(failed.status).toBe(200);
    expect(failed.body.data).toHaveLength(1);
    expect(failed.body.data[0].status).toBe("FAILED");
  });

  it("returns deployment details including captured build logs", async () => {
    const project = await prisma.project.create({
      data: {
        name: "Deployment Detail Project",
        repository: "yashraj-1012/deployflow",
        branch: "main",
        workspaceId,
      },
    });
    const deployment = await prisma.deployment.create({
      data: {
        projectId: project.id,
        status: "FAILED",
        commitSha: "c".repeat(40),
        buildLogs: "Docker build failed",
      },
    });

    const response = await request(app).get("/api/deployments/" + deployment.id);
    expect(response.status).toBe(200);
    expect(response.body.data.id).toBe(deployment.id);
    expect(response.body.data.project.id).toBe(project.id);
    expect(response.body.data.buildLogs).toContain("Docker build failed");
  });

  it("validates deployment history filters and missing deployment details", async () => {
    const invalid = await request(app)
      .get("/api/deployments")
      .query({ workspaceId, status: "UNKNOWN" });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error).toBe("VALIDATION_ERROR");

    const missing = await request(app).get("/api/deployments/not-a-deployment");
    expect(missing.status).toBe(404);
    expect(missing.body.error).toBe("DEPLOYMENT_NOT_FOUND");
  });

  it("creates, lists, updates, and deletes encrypted project environment variables", async () => {
    const created = await request(app)
      .post("/api/projects/workspace/" + workspaceId)
      .send({
        name: "Environment Variable Test Project",
        repository: "yashraj-1012/deployflow",
        branch: "main",
      });

    expect(created.status).toBe(201);

    const projectId = created.body.data.id as string;
    const secret = "integration-test-secret-123";

    const added = await request(app)
      .post(`/api/projects/${projectId}/env`)
      .send({ key: "API_SECRET", value: secret });

    expect(added.status).toBe(200);
    expect(added.body.data.key).toBe("API_SECRET");
    expect(added.body.data.maskedValue).toBe("••••••••");
    expect(JSON.stringify(added.body)).not.toContain(secret);
    expect(JSON.stringify(added.body)).not.toContain("encryptedValue");

    const stored = await prisma.projectEnvironmentVariable.findUnique({
      where: {
        projectId_key: {
          projectId,
          key: "API_SECRET",
        },
      },
    });

    expect(stored).not.toBeNull();
    expect(stored?.encryptedValue).not.toBe(secret);

    const listed = await request(app).get(`/api/projects/${projectId}/env`);

    expect(listed.status).toBe(200);
    expect(listed.body.data).toHaveLength(1);
    expect(listed.body.data[0].key).toBe("API_SECRET");
    expect(JSON.stringify(listed.body)).not.toContain(secret);

    const updatedSecret = "updated-integration-secret";

    const updated = await request(app)
      .post(`/api/projects/${projectId}/env`)
      .send({ key: "API_SECRET", value: updatedSecret });

    expect(updated.status).toBe(200);

    const updatedStored = await prisma.projectEnvironmentVariable.findUnique({
      where: {
        projectId_key: {
          projectId,
          key: "API_SECRET",
        },
      },
    });

    expect(updatedStored?.encryptedValue).not.toBe(stored?.encryptedValue);

    const deleted = await request(app).delete(
      `/api/projects/${projectId}/env/API_SECRET`,
    );

    expect(deleted.status).toBe(204);

    const remaining = await prisma.projectEnvironmentVariable.findMany({
      where: { projectId },
    });

    expect(remaining).toHaveLength(0);
  });

  it("queues a rollback to an earlier successful deployment", async () => {
    const project = await prisma.project.create({
      data: {
        name: "Rollback API Test Project",
        repository: "yashraj-1012/deployflow",
        branch: "main",
        workspaceId,
      },
    });

    const source = await prisma.deployment.create({
      data: {
        projectId: project.id,
        status: "SUCCESS",
        commitSha: "a".repeat(40),
        imageDigest: "sha256:" + "1".repeat(64),
      },
    });

    await prisma.deployment.create({
      data: {
        projectId: project.id,
        status: "SUCCESS",
        commitSha: "b".repeat(40),
        imageDigest: "sha256:" + "2".repeat(64),
        containerId: "a".repeat(64),
      },
    });

    const response = await request(app).post(
      `/api/deployments/${source.id}/rollback`,
    );

    expect(response.status).toBe(202);
    expect(response.body.data.rollbackFromDeploymentId).toBe(source.id);
    expect(enqueueRollbackMock).toHaveBeenCalledWith(
      expect.objectContaining({
        imageId: source.imageDigest,
        rollbackFromDeploymentId: source.id,
        previousContainerId: expect.any(String),
      }),
    );
    const created = await prisma.deployment.findUnique({
      where: { id: response.body.data.deploymentId },
    });
    expect(created?.status).toBe("QUEUED");
    expect(created?.imageDigest).toBe(source.imageDigest);
  });

  it("rejects rollback when the selected deployment is not successful", async () => {
    const project = await prisma.project.create({
      data: {
        name: "Rejected Rollback Project",
        repository: "yashraj-1012/deployflow",
        branch: "main",
        workspaceId,
      },
    });
    const failed = await prisma.deployment.create({
      data: {
        projectId: project.id,
        status: "FAILED",
        commitSha: "c".repeat(40),
        imageDigest: "sha256:" + "3".repeat(64),
      },
    });

    const response = await request(app).post(
      `/api/deployments/${failed.id}/rollback`,
    );

    expect(response.status).toBe(409);
    expect(response.body.error).toBe("ROLLBACK_REQUIRES_SUCCESSFUL_IMAGE");
  });

  it("returns 404 when the rollback source deployment does not exist", async () => {
    const response = await request(app).post(
      "/api/deployments/nonexistent-deployment/rollback",
    );

    expect(response.status).toBe(404);
    expect(response.body.error).toBe("DEPLOYMENT_NOT_FOUND");
  });

});
