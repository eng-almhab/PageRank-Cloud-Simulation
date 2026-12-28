# PageRank Interactive Big Data Simulation Lab

A 3D interactive teaching lab for PageRank using fictional, generated web pages and hyperlinks. The primary scenario is a Google-style web graph. Students can rotate and inspect the graph, step through PageRank iterations, and compare the local teaching example with results computed by Apache Spark GraphX.

## Current architecture

```text
Browser
  └── HTTPS / Caddy (same origin)
       ├── React + Three.js frontend (frontend/dist)
       └── FastAPI backend (127.0.0.1:8000)
            └── authenticated GraphX job
                 ├── generate synthetic directed web graph
                 ├── spark-submit
                 └── Scala Apache Spark GraphX
```

The frontend has two modes:
- **Learning Mode:** a small client-side teaching example for explaining the algorithm.
- **GraphX Live:** signs in to the backend, submits a synthetic graph request, and displays actual iteration scores returned by GraphX. The 3D view is a representative subgraph; the backend calculates PageRank over the complete generated graph.

## Teaching visualization

For a step-by-step classroom walkthrough and a worked first-iteration calculation, see the [Instructor Demonstration Guide](docs/PAGERANK_3D_DEMO_GUIDE.md).

- **Animated flow particles** travel in the direction of each hyperlink. Their per-edge intensity is based on the source page's current rank divided by its displayed outgoing-link count.
- **PageRank contribution panel** lists incoming source pages, their previous-iteration ranks, outgoing-link counts, and the calculated damped share sent along each displayed link.
- In Learning Mode, the contribution breakdown is calculated against the complete teaching graph. In GraphX Live, the 3D graph is sampled, so the displayed per-link breakdown is explicitly an estimate based on visible links; GraphX itself computes using the full generated graph.
- The iteration controls let students pause, step, reset, and inspect how page scores and incoming contributions change.
- The displayed recurrence includes dangling-page redistribution: `PR_(t+1)(A) = (1-d)/N + d * (sum_incoming(PR_t(T)/C(T)) + D_t/N)`, where `D_t` is the total rank held by pages with no outgoing links.

## Important execution boundary

The deployment template uses `SPARK_MASTER=local[*]`. This runs Spark on one cloud VM using its available CPU cores. The number of graph partitions is not the number of worker machines, so this configuration is **not a multi-machine Spark cluster**.

The lab is an educational PageRank model. It does not reproduce Google's production search system. Modern Google Search uses many additional ranking signals.

## Repository structure

- `frontend/`: React, TypeScript, Three.js and Vite 3D interface.
- `backend/api.py`: FastAPI endpoints, login session, synthetic graph generation and GraphX orchestration.
- `spark/`: Scala Spark GraphX implementation.
- `deploy/`: example Caddy and systemd configuration.

## Local development

### 1. Build GraphX

Requirements: Java 17, sbt, and Apache Spark 3.5.1.

```bash
cd spark
sbt package
cd ..
```

### 2. Configure and start the API

Install backend packages:

```bash
python -m venv .venv
# Windows: .venv\\Scripts\\activate
# Linux/macOS: source .venv/bin/activate
pip install -r backend/requirements.txt
```

Set these environment variables in the backend process:

```env
PAGERANK_API_KEY=your_private_backend_key
PAGERANK_APP_PASSWORD=your_lab_login_password
PAGERANK_SESSION_SECRET=your_long_random_secret
COOKIE_SECURE=false
SPARK_SUBMIT=spark-submit
SPARK_MASTER=local[*]
```

Set `PAGERANK_JAR` to the built JAR if your build output path differs. Generate a session secret using:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Start FastAPI from the repository root:

```bash
uvicorn backend.api:app --host 127.0.0.1 --port 8000
```

### 3. Start the frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Vite proxies `/api` to `http://127.0.0.1:8000` by default. Open the Vite URL, sign in using `PAGERANK_APP_PASSWORD`, and run a small GraphX graph. For local HTTP only, set `COOKIE_SECURE=false`; do not use that setting in public HTTPS deployment.

## Cloud deployment outline

The supplied deployment examples target an Ubuntu VM. A free VM is not guaranteed: provider eligibility, region capacity, and account verification vary. Do not create paid resources if the project must remain free.

1. Provision an eligible VM only if it is available within the free allowance.
2. Install Java 17, Spark 3.5.1, sbt, Python and Node.js.
3. Clone this repository and check out `feature/3d-learning-lab`.
4. Build the GraphX JAR with `cd spark && sbt package`.
5. Install Python packages and build the frontend with `cd frontend && npm install && npm run build`.
6. Configure `PAGERANK_API_KEY`, `PAGERANK_APP_PASSWORD`, `PAGERANK_SESSION_SECRET`, `COOKIE_SECURE=true`, `SPARK_SUBMIT`, `SPARK_MASTER`, and `PAGERANK_JAR` in a protected server-side environment file. Never put the API key in frontend source or Vite variables.
7. Run FastAPI bound to `127.0.0.1:8000` using the systemd example.
8. Configure Caddy using `deploy/Caddyfile.example`. It serves `frontend/dist` and reverse-proxies `/api/*`, `/health`, and `/run` to FastAPI on the same HTTPS origin.
9. Verify login, `/health`, and a small GraphX run before testing larger graph sizes.

The reverse proxy should also apply sensible rate limits because every GraphX request consumes CPU and memory. Do not expose Spark ports or the FastAPI port directly to the public internet.

## API endpoints

- `GET /health`: backend and JAR readiness.
- `POST /api/session`: validates the lab password and sets an HttpOnly session cookie.
- `GET /api/session`: checks session status.
- `POST /api/run`: requires a valid browser session, then runs GraphX server-side.
- `POST /api/logout`: clears the session cookie.
- `POST /run`: service endpoint protected by `X-API-Key`.

## Automated validation

GitHub Actions compiles the Scala GraphX job and runs Scala tests for equal link-share calculation, the worked classroom example, and PageRank mass conservation. It also checks backend Python syntax, runs backend unit tests for deterministic synthetic graph generation and GraphX snapshot parsing, and builds the React/Three.js frontend.

## Recommended test sequence

1. Confirm the backend health endpoint reports that the GraphX JAR exists.
2. Sign in to the frontend.
3. Run 1,000 pages and check the GraphX engine label, iteration count, convergence, scores, and timing.
4. Compare a selected page's score across successive iterations.
5. Only after a successful small run, increase to 5,000 and then 10,000 pages. Use 25,000 only if VM memory and execution time permit.

## Security and cost

- Keep API keys, login password and session secret out of GitHub and frontend bundles.
- Use HTTPS and `COOKIE_SECURE=true` in production.
- Restrict SSH access and do not expose Spark ports.
- Monitor VM resource usage; shut down or remove any resource that would incur charges.

## References

- Apache Spark GraphX: https://spark.apache.org/docs/3.5.1/graphx-programming-guide.html
- Vite: https://vite.dev/guide/
- FastAPI: https://fastapi.tiangolo.com/
