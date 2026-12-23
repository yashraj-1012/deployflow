const API_BASE = import.meta.env.VITE_API_URL ?? "/api";

interface ApiEnvelope<T> {
  data: T;
}

export interface Workspace {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  _count?: { projects: number };
}

export interface Deployment {
  id: string;
  projectId?: string;
  project?: { id: string; name: string; repository: string; branch: string; workspaceId: string };
  buildLogs?: string | null;
  imageDigest?: string | null;
  containerId?: string | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  status: "QUEUED" | "BUILDING" | "BUILT" | "DEPLOYING" | "SUCCESS" | "FAILED" | "CANCELLED";
  commitSha?: string | null;
  deploymentUrl?: string | null;
  containerPort?: number | null;
  hostPort?: number | null;
  createdAt: string;
}

export interface Project {
  id: string;
  name: string;
  repository: string;
  branch: string;
  workspaceId: string;
  createdAt: string;
  updatedAt: string;
  deployments: Deployment[];
  _count?: { deployments: number };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });

  if (!response.ok) {
    let message = `Request failed (${response.status}).`;
    try {
      const body = await response.json() as { error?: string; details?: unknown };
      message = body.error === "VALIDATION_ERROR"
        ? "Please check the submitted fields and try again."
        : body.error ?? message;
    } catch {
      // Keep the HTTP status message when the response is not JSON.
    }
    throw new Error(message);
  }

  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export async function getWorkspaces() {
  const result = await request<ApiEnvelope<Workspace[]>>("/workspaces");
  return result.data;
}

export async function getProjects(workspaceId: string) {
  const result = await request<ApiEnvelope<Project[]>>(`/projects/workspace/${encodeURIComponent(workspaceId)}`);
  return result.data;
}

export async function createWorkspace(name: string) {
  const result = await request<ApiEnvelope<Workspace>>("/workspaces", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
  return result.data;
}

export async function createProject(
  workspaceId: string,
  input: { name: string; repository: string; branch: string },
) {
  const result = await request<ApiEnvelope<Project>>(
    `/projects/workspace/${encodeURIComponent(workspaceId)}`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return result.data;
}

export interface GitHubRepository {
  name: string;
  fullName: string;
  private: boolean;
  description: string | null;
  htmlUrl: string;
  defaultBranch: string;
}

export interface GitHubBranch {
  name: string;
  commitSha: string;
  protected: boolean;
}

export async function getGitHubRepository(repository: string) {
  const [owner, name] = repository.split("/");
  const result = await request<ApiEnvelope<GitHubRepository>>(
    `/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`,
  );
  return result.data;
}

export async function getGitHubBranches(repository: string) {
  const [owner, name] = repository.split("/");
  const result = await request<ApiEnvelope<GitHubBranch[]>>(
    `/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/branches`,
  );
  return result.data;
}


export interface DeploymentListResult {
  deployments: Deployment[];
  pagination: { total: number; limit: number; offset: number; hasMore: boolean };
}

export async function getDeployments(
  workspaceId: string,
  filters: { projectId?: string; status?: Deployment["status"]; limit?: number; offset?: number } = {},
) {
  const params = new URLSearchParams({ workspaceId });
  if (filters.projectId) params.set("projectId", filters.projectId);
  if (filters.status) params.set("status", filters.status);
  params.set("limit", String(filters.limit ?? 50));
  params.set("offset", String(filters.offset ?? 0));
  const result = await request<ApiEnvelope<Deployment[]> & { pagination: DeploymentListResult["pagination"] }>(
    `/deployments?${params.toString()}`,
  );
  return { deployments: result.data, pagination: result.pagination };
}

export async function getDeployment(deploymentId: string) {
  const result = await request<ApiEnvelope<Deployment>>(
    `/deployments/${encodeURIComponent(deploymentId)}`,
  );
  return result.data;
}

export async function rollbackDeployment(deploymentId: string) {
  const result = await request<ApiEnvelope<{
    deploymentId: string;
    rollbackFromDeploymentId: string;
    status: Deployment["status"];
  }>>(`/deployments/${encodeURIComponent(deploymentId)}/rollback`, {
    method: "POST",
  });
  return result.data;
}
