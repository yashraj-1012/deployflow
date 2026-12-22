import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import request from "supertest";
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
});
