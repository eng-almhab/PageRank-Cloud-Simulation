# GraphX API backend

Runs on the separate cloud compute VM, not inside Streamlit Community Cloud.

- `GET /health`: API and JAR readiness.
- `POST /run`: generate fictional edges and execute the Scala GraphX job.
- Authentication: `X-API-Key` must match `PAGERANK_API_KEY`.
- Default Spark profile `local[*]` means one cloud VM, not a multi-node cluster.

Install with `pip install -r backend/requirements.txt`. Configure `PAGERANK_API_KEY`, `SPARK_SUBMIT`, `PAGERANK_JAR`, and `SPARK_MASTER`. Put an HTTPS reverse proxy such as Caddy in front of the API; do not expose port 8000 or Spark ports directly to the public internet.
