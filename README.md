# PageRank Interactive Big Data Simulation Lab — Cloud-first edition

A teaching application for demonstrating PageRank with fictional, generated data. The primary scenario is a Google-style web graph: pages are vertices and hyperlinks are directed edges. Additional scenarios are social follows, scientific citations, and directed road connections.

## Zero-budget deployment target

| Layer | Service | Purpose |
|---|---|---|
| Dashboard | Streamlit Community Cloud | Public interactive interface |
| GraphX backend | OCI Always Free VM, subject to eligibility and capacity | Runs Scala Spark GraphX |
| Source | GitHub | Code and deployment integration |

**Important:** The free-tier plan runs Spark on one cloud VM with `local[*]`. It is cloud execution using Spark/GraphX, but it is **not a multi-machine Spark cluster**. Free VM availability, region capacity, account verification, and payment-card checks are not guaranteed. Do not select paid resources for this zero-budget plan.

## Architecture

```text
Browser -> Streamlit Community Cloud -> HTTPS + API key -> OCI VM / FastAPI
       -> synthetic directed edge list -> spark-submit --master local[*]
       -> Scala PageRankJob -> Apache Spark GraphX -> JSON ranking -> dashboard
```

## Modes

- **Cloud GraphX mode:** Configure `PAGERANK_API_URL` and `PAGERANK_API_KEY` in Streamlit Secrets. The remote API generates fictional edges and runs the Scala GraphX JAR.
- **Preview mode:** Without the API, the dashboard runs NetworkX PageRank in Python and labels it explicitly as a preview, never as GraphX.

## Deploy dashboard

1. Sign in to [Streamlit Community Cloud](https://share.streamlit.io/) using GitHub.
2. Create an app from this repository, branch `main`, main file `app.py`.
3. Deploy. Until the backend is configured, the app uses the clearly labelled NetworkX preview.

Guide: https://docs.streamlit.io/deploy/streamlit-community-cloud/deploy-your-app

## Backend deployment overview

1. Create an OCI Always Free Ubuntu ARM64 Ampere A1 VM only if the account and region offer eligible capacity. Stay within Always Free allowances; never upgrade to a paid shape for this plan.
2. Copy this repository to `/opt/pagerank` on the VM.
3. Review and run `bash deploy/oci_install.sh`.
4. Build the Scala job: `cd /opt/pagerank/spark && sbt package`.
5. Install backend requirements: `python3 -m venv .venv && . .venv/bin/activate && pip install -r backend/requirements.txt`.
6. Create a long random API key and configure it in `/etc/pagerank-api.env` alongside `SPARK_HOME`, `SPARK_SUBMIT`, and `PAGERANK_JAR` (see `.env.example`).
7. Put Caddy or another HTTPS reverse proxy in front of the API. Never expose the API key over plain HTTP or expose Spark ports publicly.
8. Run `uvicorn backend.api:app --host 127.0.0.1 --port 8000` for a test; verify `/health`, then configure the systemd example in `deploy/`.
9. In Streamlit app Settings → Secrets, set `PAGERANK_API_URL` and `PAGERANK_API_KEY` as TOML values.

## GraphX semantics and teaching notes

- Pages are vertices; hyperlinks are directed edges.
- The Scala job partitions the graph using `RandomVertexCut` and calls `graph.pageRank(0.0001)`.
- `local[*]` uses CPU cores on one VM; partitions are not physical worker machines.
- Reported elapsed time includes Spark startup and output collection, not only the PageRank kernel.
- GraphX defines its own score normalization and dangling-vertex behavior.
- PageRank is historically associated with Google's link-analysis approach. Modern Google Search uses many additional signals; this lab does not reproduce Google's production ranking system or use Google's data.

## Demo sequence

Start with 100–500 synthetic web pages, then increase to 1,000 and 5,000 only if the VM completes reliably. Change the random seed to generate a different fictional graph. Compare top-ranked pages and runtime; download the full ranking CSV.

## Security and cost

- Keep API keys only in Streamlit Secrets and the VM environment file. Never commit them.
- Restrict SSH access; expose only HTTPS API access.
- Do not expose Spark ports 7077/4040 publicly.
- Check OCI usage regularly and remain within Always Free resources. Shut down/delete any accidentally created paid resource.

## References

- Streamlit Community Cloud: https://docs.streamlit.io/deploy/streamlit-community-cloud
- OCI Always Free resources: https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm
- Apache Spark GraphX: https://spark.apache.org/docs/3.5.1/graphx-programming-guide.html
