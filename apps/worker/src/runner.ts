import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const COMMAND_TIMEOUT_MS = 10 * 60 * 1000;
const MAX_LOG_BYTES = 64 * 1024;

export interface BuildInput {
  deploymentId: string;
  repository: string;
  commitSha: string;
}

export interface BuildResult {
  imageId: string;
  logs: string;
}

function runCommand(command: string, args: string[], cwd: string): Promise<{ output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      shell: false,
    });
    let output = "";
    const append = (chunk: Buffer) => {
      output += chunk.toString("utf8");
      if (Buffer.byteLength(output, "utf8") > MAX_LOG_BYTES) output = output.slice(-MAX_LOG_BYTES);
    };
    child.stdout.on("data", append);
    child.stderr.on("data", append);
    const timeout = setTimeout(() => {
      child.kill();
      reject(new Error(`${command} timed out after ${COMMAND_TIMEOUT_MS / 1000} seconds.\n${output}`));
    }, COMMAND_TIMEOUT_MS);
    child.once("error", (error) => {
      clearTimeout(timeout);
      reject(new Error(`Could not start ${command}: ${error.message}\n${output}`));
    });
    child.once("close", (code) => {
      clearTimeout(timeout);
      if (code === 0) resolve({ output });
      else reject(new Error(`${command} exited with code ${code ?? "unknown"}.\n${output}`));
    });
  });
}

function assertTrustedRepository(repository: string): void {
  const allowed = (process.env.DEPLOYFLOW_TRUSTED_REPOSITORIES ?? "")
    .split(",").map((item) => item.trim().toLowerCase()).filter(Boolean);
  if (!/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(repository)) {
    throw new Error("Repository must use owner/name format.");
  }
  if (!allowed.includes(repository.toLowerCase())) {
    throw new Error(`Repository ${repository} is not in DEPLOYFLOW_TRUSTED_REPOSITORIES.`);
  }
}

export async function buildDeploymentImage(input: BuildInput): Promise<BuildResult> {
  assertTrustedRepository(input.repository);
  if (!/^[a-f0-9]{40}$/i.test(input.commitSha)) throw new Error("A full 40-character commit SHA is required.");

  const workdir = await mkdtemp(join(tmpdir(), "deployflow-build-"));
  const imageTag = `deployflow/${input.deploymentId.toLowerCase()}:build`;
  const outputs: string[] = [];

  try {
    for (const [command, args] of [
      ["git", ["init"]],
      ["git", ["remote", "add", "origin", `https://github.com/${input.repository}.git`]],
      ["git", ["fetch", "--depth", "1", "origin", input.commitSha]],
      ["git", ["checkout", "--detach", "FETCH_HEAD"]],
      ["docker", ["build", "--pull", "--file", "Dockerfile", "--tag", imageTag, "."]],
      ["docker", ["image", "inspect", "--format", "{{.Id}}", imageTag]],
    ] as const) {
      const result = await runCommand(command, [...args], workdir);
      outputs.push(result.output);
      if (command === "docker" && args[1] === "inspect") {
        return { imageId: result.output.trim(), logs: outputs.join("\n").slice(-MAX_LOG_BYTES) };
      }
    }
    throw new Error("Docker image inspection did not return an image ID.");
  } finally {
    await rm(workdir, { recursive: true, force: true });
  }
}
