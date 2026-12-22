import { Router } from "express";
import { z } from "zod";
import { asyncRoute } from "../lib/async-route.js";

const router = Router();
const ownerSchema = z.string().min(1).max(39).regex(/^[A-Za-z0-9-]+$/);
const repoSchema = z.string().min(1).max(100).regex(/^[A-Za-z0-9_.-]+$/);

async function githubRequest<T>(path: string): Promise<T> {
  const response = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "DeployFlow",
    },
    signal: AbortSignal.timeout(8_000),
  });

  if (response.status === 404) {
    const error = new Error("GITHUB_RESOURCE_NOT_FOUND");
    Object.assign(error, { statusCode: 404 });
    throw error;
  }
  if (response.status === 403 || response.status === 429) {
    const error = new Error("GITHUB_RATE_LIMITED");
    Object.assign(error, { statusCode: 429 });
    throw error;
  }
  if (!response.ok) {
    const error = new Error("GITHUB_UPSTREAM_ERROR");
    Object.assign(error, { statusCode: 502 });
    throw error;
  }
  return response.json() as Promise<T>;
}

router.get(
  "/repos/:owner/:repo",
  asyncRoute(async (req, res) => {
    const owner = ownerSchema.safeParse(req.params.owner);
    const repository = repoSchema.safeParse(req.params.repo);
    if (!owner.success || !repository.success) {
      res.status(400).json({ error: "INVALID_REPOSITORY" });
      return;
    }

    const result = await githubRequest<{
      name: string;
      full_name: string;
      private: boolean;
      description: string | null;
      html_url: string;
      default_branch: string;
    }>(`/repos/${encodeURIComponent(owner.data)}/${encodeURIComponent(repository.data)}`);

    res.json({
      data: {
        name: result.name,
        fullName: result.full_name,
        private: result.private,
        description: result.description,
        htmlUrl: result.html_url,
        defaultBranch: result.default_branch,
      },
    });
  }),
);

router.get(
  "/repos/:owner/:repo/branches",
  asyncRoute(async (req, res) => {
    const owner = ownerSchema.safeParse(req.params.owner);
    const repository = repoSchema.safeParse(req.params.repo);
    if (!owner.success || !repository.success) {
      res.status(400).json({ error: "INVALID_REPOSITORY" });
      return;
    }

    const result = await githubRequest<Array<{
      name: string;
      commit: { sha: string };
      protected: boolean;
    }>>(
      `/repos/${encodeURIComponent(owner.data)}/${encodeURIComponent(repository.data)}/branches?per_page=100`,
    );

    res.json({
      data: result.map((branch) => ({
        name: branch.name,
        commitSha: branch.commit.sha,
        protected: branch.protected,
      })),
    });
  }),
);

export default router;
