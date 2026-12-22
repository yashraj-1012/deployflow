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
} from "lucide-react";
const projects = [
  {
    name: "storefront-web",
    repo: "yashraj-1012/storefront-web",
    branch: "main",
    status: "Ready",
    time: "12 min ago",
  },
  {
    name: "api-service",
    repo: "yashraj-1012/api-service",
    branch: "develop",
    status: "Building",
    time: "Running now",
  },
  {
    name: "docs-site",
    repo: "yashraj-1012/docs-site",
    branch: "main",
    status: "Failed",
    time: "Yesterday",
  },
];
export default function App() {
  return (
    <main className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">
            <Rocket size={18} />
          </span>
          DeployFlow
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <div className="workspace">
          <span className="avatar">Y</span>Personal workspace
        </div>
        <nav>
          <a className="active">
            <Box size={17} />
            Overview
          </a>
          <a>
            <Rocket size={17} />
            Deployments
          </a>
          <a>
            <GitBranch size={17} />
            Projects
          </a>
          <a>
            <Activity size={17} />
            Monitoring
          </a>
        </nav>
        <div className="sidebar-bottom">
          <a>
            <Settings2 size={17} />
            Settings
          </a>
          <div className="profile">
            <span className="avatar">Y</span>
            <span>
              <b>Yashraj</b>
              <small>Free workspace</small>
            </span>
          </div>
        </div>
      </aside>
      <section className="content">
        <header>
          <div>
            <p className="eyebrow">WORKSPACE / OVERVIEW</p>
            <h1>
              Good evening, Yashraj <span>✦</span>
            </h1>
            <p className="muted">
              Here's what's happening with your deployments.
            </p>
          </div>
          <button className="primary">
            <Plus size={16} />
            New Project
          </button>
        </header>
        <section className="stats">
          <article>
            <span>Total projects</span>
            <strong>03</strong>
            <small>
              <Box size={13} />
              Connected projects
            </small>
          </article>
          <article>
            <span>Active deployments</span>
            <strong>01</strong>
            <small>
              <Activity size={13} />
              Currently running
            </small>
          </article>
          <article>
            <span>Successful builds</span>
            <strong>24</strong>
            <small>
              <CircleCheck size={13} />
              All time
            </small>
          </article>
          <article>
            <span>Avg. build time</span>
            <strong>1m 42s</strong>
            <small>
              <Clock3 size={13} />
              Across projects
            </small>
          </article>
        </section>
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Projects</h2>
              <p className="muted">
                Your connected repositories and latest deployment status.
              </p>
            </div>
            <button className="secondary">
              View all <ArrowUpRight size={14} />
            </button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>PROJECT</th>
                  <th>BRANCH</th>
                  <th>STATUS</th>
                  <th>LAST DEPLOYMENT</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((p) => (
                  <tr key={p.name}>
                    <td>
                      <b>{p.name}</b>
                      <small>{p.repo}</small>
                    </td>
                    <td>
                      <span className="branch">
                        <GitBranch size={12} />
                        {p.branch}
                      </span>
                    </td>
                    <td>
                      <span className={`status ${p.status.toLowerCase()}`}>
                        {p.status}
                      </span>
                    </td>
                    <td>{p.time}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="bottom-grid">
          <article className="panel">
            <h2>Deployment activity</h2>
            <div className="empty">
              <Server size={22} />
              <b>Activity feed coming soon</b>
              <span>Deployment events will appear here once connected.</span>
            </div>
          </article>
          <article className="panel">
            <h2>Quick start</h2>
            {["Connect GitHub", "Configure build", "Deploy your app"].map(
              (s, i) => (
                <div className="step" key={s}>
                  <span>{i + 1}</span>
                  <div>
                    <b>{s}</b>
                    <small>
                      {
                        [
                          "Choose a repository to deploy.",
                          "Set your build and start commands.",
                          "Build, launch, and monitor.",
                        ][i]
                      }
                    </small>
                  </div>
                </div>
              ),
            )}
          </article>
        </section>
        <footer>DeployFlow · Day 1 foundation</footer>
      </section>
    </main>
  );
}
