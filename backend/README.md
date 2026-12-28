# GraphX API backend

Runs on the cloud compute VM. The React 3D frontend calls this API through a same-origin reverse proxy.

## Endpoints

- `GET /health`: API and GraphX JAR readiness.
- `POST /api/session`: validates the lab access password and issues an HttpOnly session cookie.
- `GET /api/session`: checks whether the browser has an active session.
- `POST /api/run`: authenticated browser endpoint; validates the session, then runs the protected GraphX job server-side.
- `POST /api/logout`: clears the browser session.
- `POST /run`: service-to-service endpoint protected by `X-API-Key`.

## Required environment variables

- `PAGERANK_API_KEY`: private backend key. Never put this value in frontend code or Vite environment variables.
- `PAGERANK_APP_PASSWORD`: password students/instructors use to sign in to the lab.
- `PAGERANK_SESSION_SECRET`: long random secret used to sign session cookies.
- `COOKIE_SECURE=true` in HTTPS production. Set `COOKIE_SECURE=false` only for local HTTP development.
- `SPARK_SUBMIT`, `PAGERANK_JAR`, and `SPARK_MASTER` configure the Spark runtime.

Generate a session secret with `python -c "import secrets; print(secrets.token_urlsafe(48))"`.

## Local development

1. Start the API on port 8000.
2. Configure the three secrets above in the backend process environment.
3. Start the frontend with `npm run dev`; Vite proxies `/api` requests to `http://127.0.0.1:8000` by default.
4. Sign in with `PAGERANK_APP_PASSWORD`, then choose a graph size and run GraphX.

## Deployment and safety

Put an HTTPS reverse proxy such as Caddy in front of the API and serve the built frontend from the same origin. The production proxy must forward `/api/*` to FastAPI and serve the frontend static build for other paths. Do not expose port 8000 or Spark ports directly to the public internet.

The browser receives only a short-lived HttpOnly session cookie; the private GraphX API key remains on the server. Use a strong access password, keep the session secret private, and consider rate limiting at the reverse proxy because each GraphX request consumes compute resources.

The default `SPARK_MASTER=local[*]` means Spark runs on one cloud VM. The partition count does not mean multiple worker machines; this is not a multi-node Spark cluster.
