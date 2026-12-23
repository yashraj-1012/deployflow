import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile, chmod } from "node:fs/promises";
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

function runCommand(
  command: string,
  args: string[],
  cwd: string,
): Promise<{ output: string }> {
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
      if (Buffer.byteLength(output, "utf8") > MAX_LOG_BYTES) {
        output = output.slice(-MAX_LOG_BYTES);
      }
    };

    child.stdout.on("data", append);
    child.stderr.on("data", append);

    const timeout = setTimeout(() => {
      child.kill();
      reject(
        new Error(
          `${command} timed out after ${COMMAND_TIMEOUT_MS / 1000} seconds.\n${output}`,
        ),
      );
    }, COMMAND_TIMEOUT_MS);

    child.once("error", (error) => {
      clearTimeout(timeout);
      reject(
        new Error(`Could not start ${command}: ${error.message}\n${output}`),
      );
    });

    child.once("close", (code) => {
      clearTimeout(timeout);
      if (code === 0) resolve({ output });
      else
        reject(
          new Error(
            `${command} exited with code ${code ?? "unknown"}.\n${output}`,
          ),
        );
    });
  });
}

function assertTrustedRepository(repository: string): void {
  const allowed = (process.env.DEPLOYFLOW_TRUSTED_REPOSITORIES ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  if (!/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(repository)) {
    throw new Error("Repository must use owner/name format.");
  }

  if (!allowed.includes(repository.toLowerCase())) {
    throw new Error(
      `Repository ${repository} is not in DEPLOYFLOW_TRUSTED_REPOSITORIES.`,
    );
  }
}

export async function buildDeploymentImage(
  input: BuildInput,
): Promise<BuildResult> {
  assertTrustedRepository(input.repository);

  if (!/^[a-f0-9]{40}$/i.test(input.commitSha)) {
    throw new Error("A full 40-character commit SHA is required.");
  }

  const workdir = await mkdtemp(join(tmpdir(), "deployflow-build-"));
  const imageTag = `deployflow/${input.deploymentId.toLowerCase()}:build`;
  const outputs: string[] = [];

  try {
    for (const [command, args] of [
      ["git", ["init"]],
      [
        "git",
        [
          "remote",
          "add",
          "origin",
          `https://github.com/${input.repository}.git`,
        ],
      ],
      ["git", ["fetch", "--depth", "1", "origin", input.commitSha]],
      ["git", ["checkout", "--detach", "FETCH_HEAD"]],
      [
        "docker",
        ["build", "--pull", "--file", "Dockerfile", "--tag", imageTag, "."],
      ],
      ["docker", ["image", "inspect", "--format", "{{.Id}}", imageTag]],
    ] as const) {
      const result = await runCommand(command, [...args], workdir);
      outputs.push(result.output);

      if (command === "docker" && args[1] === "inspect") {
        return {
          imageId: result.output.trim(),
          logs: outputs.join("\n").slice(-MAX_LOG_BYTES),
        };
      }
    }

    throw new Error("Docker image inspection did not return an image ID.");
  } finally {
    await rm(workdir, { recursive: true, force: true });
  }
}

export interface RuntimeResult {
  containerId: string;
  containerPort: number;
  hostPort: number;
  url: string;
}

function parseExposedPort(raw: string): number {
  let ports: Record<string, unknown>;

  try {
    ports = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    throw new Error("Could not read exposed ports from the built image.");
  }

  const candidates = Object.keys(ports).filter((key) => /^\d+\/tcp$/.test(key));

  if (candidates.length !== 1) {
    throw new Error(
      candidates.length === 0
        ? "The image does not declare an exposed TCP port. Add EXPOSE <port> to its Dockerfile."
        : "The image exposes multiple TCP ports. DeployFlow currently requires exactly one exposed TCP port.",
    );
  }

  const port = Number(candidates[0].split("/")[0]);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("The image declares an invalid exposed port.");
  }

  return port;
}

async function waitForTcp(hostPort: number, timeoutMs = 30_000): Promise<void> {
  const net = await import("node:net");
  const started = Date.now();

  while (Date.now() - started < timeoutMs) {
    const connected = await new Promise<boolean>((resolve) => {
      const socket = net.createConnection({
        host: "127.0.0.1",
        port: hostPort,
      });

      socket.setTimeout(1_000);
      socket.once("connect", () => {
        socket.destroy();
        resolve(true);
      });
      socket.once("error", () => {
        socket.destroy();
        resolve(false);
      });
      socket.once("timeout", () => {
        socket.destroy();
        resolve(false);
      });
    });

    if (connected) return;

    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }

  throw new Error(
    `Container did not open its mapped port ${hostPort} within ${timeoutMs / 1000} seconds.`,
  );
}

export function createEnvFileContent(environment: Record<string, string>): string {
  const entries = Object.entries(environment);

  for (const [key, value] of entries) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      throw new Error(`Invalid environment variable name: ${key}`);
    }

    if (/[\r\n\0]/.test(value)) {
      throw new Error(
        `Environment variable ${key} contains unsupported line breaks or null characters.`,
      );
    }
  }

  return entries.map(([key, value]) => `${key}=${value}`).join("\n");
}

export async function runDeploymentContainer(
  deploymentId: string,
  imageId: string,
  environment: Record<string, string> = {},
  previousContainerId?: string,
): Promise<RuntimeResult> {
  const safeId = deploymentId.toLowerCase();
  const containerName = `deployflow-${safeId}`;

  const inspect = await runCommand(
    "docker",
    ["image", "inspect", "--format", "{{json .Config.ExposedPorts}}", imageId],
    tmpdir(),
  );

  const containerPort = parseExposedPort(inspect.output.trim());

  const tempDir = await mkdtemp(join(tmpdir(), "deployflow-env-"));
  const envFilePath = join(tempDir, "deployment.env");

  let containerId: string | undefined;

  try {
    const envContent = createEnvFileContent(environment);

    await writeFile(envFilePath, envContent, {
      encoding: "utf8",
      mode: 0o600,
      flag: "wx",
    });

    await chmod(envFilePath, 0o600);

    await runCommand(
      "docker",
      ["rm", "--force", containerName],
      tmpdir(),
    ).catch(() => ({ output: "" }));

    const started = await runCommand(
      "docker",
      [
        "run",
        "--detach",
        "--name",
        containerName,
        "--label",
        "com.deployflow.managed=true",
        "--label",
        `com.deployflow.deployment=${safeId}`,
        "--restart",
        "unless-stopped",
        "--publish",
        `127.0.0.1::${containerPort}/tcp`,
        "--env-file",
        envFilePath,
        imageId,
      ],
      tmpdir(),
    );

    containerId = started.output.trim().split(/\s+/)[0];

    if (!/^[a-f0-9]{12,64}$/i.test(containerId)) {
      throw new Error("Docker did not return a valid container ID.");
    }
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }

  try {
    const mapped = await runCommand(
      "docker",
      ["port", containerId, `${containerPort}/tcp`],
      tmpdir(),
    );

    const match = mapped.output.trim().match(/:(\d+)$/);

    if (!match) {
      throw new Error("Docker did not return a mapped host port.");
    }

    const hostPort = Number(match[1]);

    await waitForTcp(hostPort);

    // Replace the previous container only after the new container is reachable.
    if (previousContainerId && /^[a-f0-9]{12,64}$/i.test(previousContainerId)) {
      await runCommand("docker", ["rm", "--force", previousContainerId], tmpdir()).catch(
        () => ({ output: "" }),
      );
    }

    return {
      containerId,
      containerPort,
      hostPort,
      url: `http://localhost:${hostPort}`,
    };
  } catch (error) {
    await runCommand("docker", ["rm", "--force", containerId], tmpdir()).catch(
      () => ({ output: "" }),
    );

    throw error;
  }
}
