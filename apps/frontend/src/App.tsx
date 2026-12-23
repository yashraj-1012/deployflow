import {
  Activity,
  ArrowUpRight,
  Box,
  CircleCheck,
  Clock3,
  GitBranch,
  Plus,
  Rocket,
  Server,
  Settings2,
  X,
} from "lucide-react";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  createProject,
  createWorkspace,
  getProjects,
  getWorkspaces,
  getDeployments,
  getDeployment,
  rollbackDeployment,
  getGitHubBranches,
  getGitHubRepository,
  type GitHubBranch,
  type GitHubRepository,
  type Deployment,
  type Project,
  type Workspace,
} from "./lib/api";

type ModalMode = "project" | "workspace" | null;
type View = "overview" | "deployments" | "projects" | "monitoring";

function formatTime(value: string | null | undefined) {
  if (!value) return "No deployments yet";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return date.toLocaleString();
}

function deploymentLabel(status?: string) {
  if (!status) return "Not deployed";
  if (status === "BUILT") return "Built";
  return status.charAt(0) + status.slice(1).toLowerCase();
}

export default function App() {
  const [view, setView] = useState<View>("overview");
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [deploymentPagination, setDeploymentPagination] = useState({ total: 0, limit: 10, offset: 0, hasMore: false });
  const [deploymentPage, setDeploymentPage] = useState(0);
  const [selectedDeployment, setSelectedDeployment] = useState<Deployment | null>(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [projectFilter, setProjectFilter] = useState("");
  const [loadingDeployment, setLoadingDeployment] = useState(false);
  const [rollingBack, setRollingBack] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [modal, setModal] = useState<ModalMode>(null);
  const [workspaceName, setWorkspaceName] = useState("Personal Workspace");
  const [projectName, setProjectName] = useState("");
  const [repository, setRepository] = useState("");
  const [branch, setBranch] = useState("main");
  const [githubRepository, setGithubRepository] = useState<GitHubRepository | null>(null);
  const [githubBranches, setGithubBranches] = useState<GitHubBranch[]>([]);
  const [checkingRepository, setCheckingRepository] = useState(false);
  const [repositoryMessage, setRepositoryMessage] = useState("");

  const selectedWorkspace = workspaces.find((item) => item.id === selectedWorkspaceId);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const items = await getWorkspaces();
      setWorkspaces(items);
      const nextId = items.some((item) => item.id === selectedWorkspaceId)
        ? selectedWorkspaceId
        : items[0]?.id ?? "";
      setSelectedWorkspaceId(nextId);
      setProjects(nextId ? await getProjects(nextId) : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load dashboard data.");
    } finally {
      setLoading(false);
    }
  }, [selectedWorkspaceId]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);


  useEffect(() => {
    if (view !== "deployments" || !selectedWorkspaceId) return;
    let cancelled = false;
    setLoading(true);
    getDeployments(selectedWorkspaceId, {
      status: statusFilter ? statusFilter as Deployment["status"] : undefined,
      projectId: projectFilter || undefined,
      limit: deploymentPagination.limit,
      offset: deploymentPage * deploymentPagination.limit,
    }).then((result) => {
      if (!cancelled) {
        setDeployments(result.deployments);
        setDeploymentPagination(result.pagination);
      }
    }).catch((err) => {
      if (!cancelled) setError(err instanceof Error ? err.message : "Unable to load deployment history.");
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [view, selectedWorkspaceId, statusFilter, projectFilter, deploymentPage]);

  async function openDeployment(deploymentId: string) {
    setSuccessMessage("");
    setLoadingDeployment(true);
    setError("");
    try {
      setSelectedDeployment(await getDeployment(deploymentId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load deployment details.");
    } finally {
      setLoadingDeployment(false);
    }
  }

  const activeCount = projects.filter((project) =>
    ["QUEUED", "BUILDING", "DEPLOYING"].includes(project.deployments[0]?.status ?? ""),
  ).length;
  const successfulCount = projects.filter(
    (project) => project.deployments[0]?.status === "SUCCESS",
  ).length;
  const projectCount = selectedWorkspace?._count?.projects ?? projects.length;

  const stats = useMemo(
    () => [
      { label: "Total projects", value: String(projectCount).padStart(2, "0"), detail: "In this workspace", icon: Box },
      { label: "Active deployments", value: String(activeCount).padStart(2, "0"), detail: "Queued or running", icon: Activity },
      { label: "Latest successful", value: String(successfulCount).padStart(2, "0"), detail: "Projects with a successful latest deploy", icon: CircleCheck },
      { label: "Workspaces", value: String(workspaces.length).padStart(2, "0"), detail: "Available workspaces", icon: Server },
    ],
    [activeCount, projectCount, successfulCount, workspaces.length],
  );

  async function handleWorkspaceChange(id: string) {
    setSelectedWorkspaceId(id);
    setDeploymentPage(0);
    setSelectedDeployment(null);
    setLoading(true);
    setError("");
    try {
      setProjects(id ? await getProjects(id) : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load projects.");
    } finally {
      setLoading(false);
    }
  }

  async function handleRollback() {
    if (!selectedDeployment || selectedDeployment.status !== "SUCCESS") return;
    const confirmed = window.confirm(
      "Roll back this project to the selected successful deployment? A new deployment will be created. The current container will be replaced only after the rollback passes its health check.",
    );
    if (!confirmed) return;

    setRollingBack(true);
    setError("");
    setSuccessMessage("");
    try {
      const result = await rollbackDeployment(selectedDeployment.id);
      setSuccessMessage(`Rollback queued successfully. New deployment: ${result.deploymentId}`);
      setSelectedDeployment(await getDeployment(result.deploymentId));
      setDeploymentPage(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to queue rollback.");
    } finally {
      setRollingBack(false);
    }
  }

  async function verifyRepository() {
    setCheckingRepository(true);
    setRepositoryMessage("");
    setGithubRepository(null);
    setGithubBranches([]);
    try {
      const [details, availableBranches] = await Promise.all([
        getGitHubRepository(repository.trim()),
        getGitHubBranches(repository.trim()),
      ]);
      setGithubRepository(details);
      setGithubBranches(availableBranches);
      setBranch(details.defaultBranch);
      setRepositoryMessage(`Verified public repository · ${availableBranches.length} branches found`);
    } catch (err) {
      setRepositoryMessage(err instanceof Error ? err.message : "Unable to verify repository.");
    } finally {
      setCheckingRepository(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      if (modal === "workspace") {
        const created = await createWorkspace(workspaceName);
        setWorkspaces((current) => [created, ...current]);
        setSelectedWorkspaceId(created.id);
        setProjects([]);
      } else if (modal === "project" && selectedWorkspaceId) {
        await createProject(selectedWorkspaceId, {
          name: projectName,
          repository,
          branch,
        });
        setProjects(await getProjects(selectedWorkspaceId));
        const refreshed = await getWorkspaces();
        setWorkspaces(refreshed);
      }
      setModal(null);
      setWorkspaceName("Personal Workspace");
      setProjectName("");
      setRepository("");
      setBranch("main");
      setGithubRepository(null);
      setGithubBranches([]);
      setRepositoryMessage("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save changes.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark"><Rocket size={18} /></span>
          DeployFlow
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <select
          className="workspace-select"
          value={selectedWorkspaceId}
          onChange={(event) => void handleWorkspaceChange(event.target.value)}
          aria-label="Select workspace"
        >
          {workspaces.length === 0 && <option value="">No workspace</option>}
          {workspaces.map((workspace) => (
            <option key={workspace.id} value={workspace.id}>{workspace.name}</option>
          ))}
        </select>
        <nav aria-label="Main navigation">
          <button className={view === "overview" ? "nav-link active" : "nav-link"} onClick={() => setView("overview")}><Box size={17} />Overview</button>
          <button className={view === "deployments" ? "nav-link active" : "nav-link"} onClick={() => setView("deployments")}><Rocket size={17} />Deployments</button>
          <button className={view === "projects" ? "nav-link active" : "nav-link"} onClick={() => setView("projects")}><GitBranch size={17} />Projects</button>
          <button className={view === "monitoring" ? "nav-link active" : "nav-link"} onClick={() => setView("monitoring")}><Activity size={17} />Monitoring</button>
        </nav>
        <div className="sidebar-bottom">
          <a><Settings2 size={17} />Settings</a>
          <div className="profile">
            <span className="avatar">Y</span>
            <span><b>Yashraj</b><small>Development workspace</small></span>
          </div>
        </div>
      </aside>

      <section className="content">
        <header>
          <div>
            <p className="eyebrow">WORKSPACE / {view.toUpperCase()}</p>
            <h1>{view === "overview" ? "Good evening, Yashraj" : view === "deployments" ? "Deployments" : view === "projects" ? "Projects" : "Monitoring"} <span>✦</span></h1>
            <p className="muted">{view === "overview" ? "Live project information from your DeployFlow API." : view === "deployments" ? "Latest deployment status across your workspace projects." : view === "projects" ? "Repositories connected to this workspace." : "Runtime visibility for your deployed applications."}</p>
          </div>
          <div className="header-actions">
            <button className="secondary" onClick={() => setModal("workspace")}><Plus size={15} />New workspace</button>
            <button className="primary" onClick={() => setModal("project")} disabled={!selectedWorkspaceId}><Plus size={16} />New Project</button>
          </div>
        </header>

        {error && <div className="alert" role="alert">{error}</div>}
        {successMessage && <div className="success-message" role="status">{successMessage}</div>}

        {view === "overview" && <>
        <section className="stats">
          {stats.map(({ label, value, detail, icon: Icon }) => (
            <article key={label}>
              <span>{label}</span>
              <strong>{loading ? "—" : value}</strong>
              <small><Icon size={13} />{detail}</small>
            </article>
          ))}
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Projects</h2>
              <p className="muted">Repositories and their latest deployment information.</p>
            </div>
            <button className="secondary" onClick={() => void loadDashboard()} disabled={loading}>
              Refresh <ArrowUpRight size={14} />
            </button>
          </div>
          {loading ? (
            <div className="empty"><Activity size={22} /><b>Loading projects…</b><span>Fetching workspace data from the API.</span></div>
          ) : projects.length === 0 ? (
            <div className="empty">
              <Box size={22} />
              <b>{selectedWorkspace ? "No projects in this workspace yet" : "Create your first workspace"}</b>
              <span>{selectedWorkspace ? "Connect a repository by creating your first project." : "Create a workspace to start organizing projects."}</span>
              <button className="primary" onClick={() => setModal(selectedWorkspace ? "project" : "workspace")}>
                <Plus size={14} />{selectedWorkspace ? "Create project" : "Create workspace"}
              </button>
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>PROJECT</th><th>BRANCH</th><th>LAST DEPLOYMENT</th><th>DEPLOYMENTS</th></tr></thead>
                <tbody>
                  {projects.map((project) => {
                    const latest = project.deployments[0];
                    const status = deploymentLabel(latest?.status);
                    const statusClass = latest?.status?.toLowerCase() ?? "not-deployed";
                    return (
                      <tr key={project.id}>
                        <td><b>{project.name}</b><small>{project.repository}</small></td>
                        <td><span className="branch"><GitBranch size={12} />{project.branch}</span></td>
                        <td><span className={`status ${statusClass}`}>{status}</span><small>{formatTime(latest?.createdAt)}</small>{latest?.deploymentUrl && <small><a href={latest.deploymentUrl} target="_blank" rel="noreferrer">Open deployment ↗</a></small>}</td>
                        <td>{project._count?.deployments ?? project.deployments.length}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="bottom-grid">
          <article className="panel">
            <h2>Deployment activity</h2>
            <div className="empty"><Server size={22} /><b>Deployment engine not connected yet</b><span>Deployment events will appear here after the worker integration.</span></div>
          </article>
          <article className="panel">
            <h2>Next steps</h2>
            {["Connect GitHub", "Configure build settings", "Run your first deployment"].map((step, index) => (
              <div className="step" key={step}><span>{index + 1}</span><div><b>{step}</b><small>{["Authorize repository access and select a branch.", "Define build command, start command and port.", "Build, launch and monitor the application."][index]}</small></div></div>
            ))}
          </article>
        </section>
        </>}
        {view === "deployments" && <section className="panel page-panel">
          <div className="panel-heading">
            <div><h2>{selectedDeployment ? "Deployment details" : "Deployment history"}</h2><p className="muted">{selectedDeployment ? "Inspect commit, runtime information and build output." : "Every deployment attempt across your workspace."}</p></div>
            <div className="header-actions">
              {selectedDeployment && <button className="secondary" onClick={() => setSelectedDeployment(null)}>← Back to history</button>}
              <button className="secondary" onClick={() => { setSelectedDeployment(null); void loadDashboard(); }} disabled={loading}>Refresh <ArrowUpRight size={14} /></button>
            </div>
          </div>
          {selectedDeployment ? (
            <div className="deployment-detail">
              <div className="detail-grid">
                <article><span>PROJECT</span><b>{selectedDeployment.project?.name ?? "Project"}</b><small>{selectedDeployment.project?.repository}</small></article>
                <article><span>STATUS</span><b><span className={"status " + selectedDeployment.status.toLowerCase()}>{deploymentLabel(selectedDeployment.status)}</span></b><small>{selectedDeployment.project?.branch}</small></article>
                <article><span>COMMIT</span><b className="mono">{selectedDeployment.commitSha ?? "—"}</b><small>{selectedDeployment.commitSha?.slice(0, 7) ?? "Commit unavailable"}</small></article>
                <article><span>CREATED</span><b>{formatTime(selectedDeployment.createdAt)}</b><small>Started: {formatTime(selectedDeployment.startedAt)}</small></article>
                <article><span>FINISHED</span><b>{formatTime(selectedDeployment.finishedAt)}</b><small>{selectedDeployment.finishedAt && selectedDeployment.startedAt ? "Completed" : "Not completed"}</small></article>
                <article><span>CONTAINER</span><b className="mono">{selectedDeployment.containerId?.slice(0, 12) ?? "—"}</b><small>Port: {selectedDeployment.hostPort ?? "—"}</small></article>
              </div>
              {selectedDeployment.deploymentUrl && <p className="deployment-link"><a href={selectedDeployment.deploymentUrl} target="_blank" rel="noreferrer">Open running deployment ↗</a></p>}
              {selectedDeployment.status === "SUCCESS" && selectedDeployment.imageDigest && (
                <div className="rollback-actions">
                  <button className="secondary" onClick={() => void handleRollback()} disabled={rollingBack}>
                    {rollingBack ? "Queueing rollback…" : "↶ Roll back to this deployment"}
                  </button>
                  <small>Uses the saved Docker image. The active container is replaced only after the new one passes its health check.</small>
                </div>
              )}
              <div className="logs-panel"><div className="panel-heading"><div><h2>Build logs</h2><p className="muted">Output captured by the deployment worker.</p></div></div><pre>{selectedDeployment.buildLogs?.trim() || "No build logs were recorded for this deployment."}</pre></div>
            </div>
          ) : (
            <>
              <div className="filters">
                <label>Project<select value={projectFilter} onChange={(event) => { setProjectFilter(event.target.value); setDeploymentPage(0); }}><option value="">All projects</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
                <label>Status<select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setDeploymentPage(0); }}><option value="">All statuses</option>{["QUEUED","BUILDING","BUILT","DEPLOYING","SUCCESS","FAILED","CANCELLED"].map((status) => <option key={status} value={status}>{deploymentLabel(status)}</option>)}</select></label>
                <span className="muted">{deploymentPagination.total} deployment{deploymentPagination.total === 1 ? "" : "s"} total</span>
              </div>
              {loading ? <div className="empty">Loading deployment history…</div> : deployments.length === 0 ? <div className="empty"><Rocket size={22}/><b>No matching deployments</b><span>Try changing the filters or trigger a new deployment.</span></div> : <div className="table-wrap"><table><thead><tr><th>PROJECT</th><th>STATUS</th><th>COMMIT</th><th>CREATED</th><th>FINISHED</th><th></th></tr></thead><tbody>{deployments.map((deployment) => <tr key={deployment.id}><td><b>{deployment.project?.name ?? "Project"}</b><small>{deployment.project?.repository}</small></td><td><span className={"status " + deployment.status.toLowerCase()}>{deploymentLabel(deployment.status)}</span></td><td className="mono">{deployment.commitSha?.slice(0, 7) ?? "—"}</td><td>{formatTime(deployment.createdAt)}</td><td>{formatTime(deployment.finishedAt)}</td><td><button className="text-button" onClick={() => void openDeployment(deployment.id)}>Details →</button></td></tr>)}</tbody></table></div>}
              {!loading && deploymentPagination.total > 0 && <div className="pagination">
                <span className="muted">Showing {deploymentPagination.offset + 1}–{deploymentPagination.offset + deployments.length} of {deploymentPagination.total}</span>
                <div className="header-actions">
                  <button className="secondary" onClick={() => setDeploymentPage((page) => Math.max(0, page - 1))} disabled={deploymentPage === 0}>Previous</button>
                  <span className="page-indicator">Page {deploymentPage + 1} of {Math.max(1, Math.ceil(deploymentPagination.total / deploymentPagination.limit))}</span>
                  <button className="secondary" onClick={() => setDeploymentPage((page) => page + 1)} disabled={!deploymentPagination.hasMore}>Next</button>
                </div>
              </div>}
            </>
          )}
        </section>}
        {view === "projects" && <section className="panel page-panel">
          <div className="panel-heading"><div><h2>Workspace projects</h2><p className="muted">All repositories registered in the selected workspace.</p></div><button className="primary" onClick={() => setModal("project")} disabled={!selectedWorkspaceId}><Plus size={15}/>New project</button></div>
          {loading ? <div className="empty">Loading projects…</div> : projects.length === 0 ? <div className="empty"><Box size={22}/><b>No projects yet</b><span>Add a GitHub repository to get started.</span></div> : <div className="table-wrap"><table><thead><tr><th>PROJECT</th><th>REPOSITORY</th><th>BRANCH</th><th>DEPLOYMENTS</th><th>LATEST STATUS</th></tr></thead><tbody>{projects.map((project) => <tr key={project.id}><td><b>{project.name}</b></td><td>{project.repository}</td><td>{project.branch}</td><td>{project._count?.deployments ?? 0}</td><td><span className={"status " + (project.deployments[0]?.status.toLowerCase() ?? "not-deployed")}>{deploymentLabel(project.deployments[0]?.status)}</span></td></tr>)}</tbody></table></div>}
        </section>}
        {view === "monitoring" && <section className="panel page-panel">
          <div className="panel-heading"><div><h2>Runtime monitoring</h2><p className="muted">Current deployment records from the DeployFlow API.</p></div><button className="secondary" onClick={() => void loadDashboard()} disabled={loading}>Refresh <ArrowUpRight size={14}/></button></div>
          <div className="stats monitoring-stats"><article><span>Projects</span><strong>{projects.length}</strong><small>In selected workspace</small></article><article><span>Running / queued</span><strong>{activeCount}</strong><small>Latest deployment status</small></article><article><span>Successful</span><strong>{successfulCount}</strong><small>Latest deployment succeeded</small></article><article><span>Failed</span><strong>{projects.filter((project) => project.deployments[0]?.status === "FAILED").length}</strong><small>Latest deployment failed</small></article></div>
          <div className="empty"><Activity size={22}/><b>Container metrics are not implemented yet</b><span>CPU, memory, uptime and live logs will appear here when monitoring is connected.</span></div>
        </section>}
        <footer>DeployFlow · Live API integration</footer>
      </section>

      {modal && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setModal(null);
        }}>
          <form className="modal" onSubmit={(event) => void handleSubmit(event)}>
            <div className="modal-heading">
              <div><h2>{modal === "workspace" ? "Create workspace" : "Create project"}</h2><p className="muted">{modal === "workspace" ? "Add a space to organize your projects." : "Register a GitHub repository in this workspace."}</p></div>
              <button type="button" className="icon-button" onClick={() => setModal(null)} aria-label="Close"><X size={18} /></button>
            </div>
            {modal === "workspace" ? (
              <label>Workspace name<input value={workspaceName} onChange={(event) => setWorkspaceName(event.target.value)} minLength={2} maxLength={80} required autoFocus /></label>
            ) : (
              <>
                <label>Project name<input value={projectName} onChange={(event) => setProjectName(event.target.value)} minLength={2} maxLength={100} placeholder="my-web-app" required autoFocus /></label>
                <label>GitHub repository<input value={repository} onChange={(event) => { setRepository(event.target.value); setGithubRepository(null); setGithubBranches([]); setRepositoryMessage(""); }} placeholder="owner/repository" pattern="[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+" required /></label>
                <button type="button" className="secondary" onClick={() => void verifyRepository()} disabled={checkingRepository || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository.trim())}>{checkingRepository ? "Checking GitHub…" : "Verify repository"}</button>
                {repositoryMessage && <p className="muted" role="status">{repositoryMessage}</p>}
                {githubRepository && <p className="muted"> <a href={githubRepository.htmlUrl} target="_blank" rel="noreferrer">{githubRepository.fullName}</a>{githubRepository.description ? ` · ${githubRepository.description}` : ""}</p>}
                {githubBranches.length > 0 ? (
                  <label>Branch<select value={branch} onChange={(event) => setBranch(event.target.value)}>{githubBranches.map((item) => <option key={item.name} value={item.name}>{item.name}{item.protected ? " · protected" : ""}</option>)}</select></label>
                ) : (
                  <label>Branch<input value={branch} onChange={(event) => setBranch(event.target.value)} maxLength={250} required /></label>
                )}
              </>
            )}
            <div className="modal-actions"><button type="button" className="secondary" onClick={() => setModal(null)}>Cancel</button><button className="primary" type="submit" disabled={saving}>{saving ? "Saving…" : modal === "workspace" ? "Create workspace" : "Create project"}</button></div>
          </form>
        </div>
      )}
    </main>
  );
}
