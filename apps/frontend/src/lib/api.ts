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
  status: "QUEUED" | "BUILDING" | "DEPLOYING" | "SUCCESS" | "FAILED" | "CANCELLED";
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
