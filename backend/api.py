from __future__ import annotations

import os
import random
import secrets
import hashlib
import hmac
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, Header, HTTPException, Request, Response
from pydantic import BaseModel, Field

app = FastAPI(title="PageRank GraphX Cloud API", version="1.1.0")
ROOT = Path(__file__).resolve().parents[1]
JAR = Path(os.getenv("PAGERANK_JAR", str(ROOT / "spark/target/scala-2.12/pagerank-graphx-lab_2.12-1.0.jar")))
SPARK_SUBMIT = os.getenv("SPARK_SUBMIT", "spark-submit")
API_KEY = os.getenv("PAGERANK_API_KEY", "")
APP_PASSWORD = os.getenv("PAGERANK_APP_PASSWORD", "")
SESSION_SECRET = os.getenv("PAGERANK_SESSION_SECRET", "")
SESSION_COOKIE = "pagerank_session"
SESSION_TTL_SECONDS = 8 * 60 * 60


class RunRequest(BaseModel):
    scenario: Literal["Google-style Web", "Social Network", "Scientific Citations", "Transportation"] = "Google-style Web"
    nodes: int = Field(ge=10, le=25000)
    avg_out_degree: int = Field(ge=1, le=10)
    seed: int = Field(default=42, ge=1, le=999999)
    partitions: int = Field(default=4, ge=1, le=32)
    tolerance: float = Field(default=0.000001, gt=0, le=0.01)
    max_iterations: int = Field(default=30, ge=1, le=100)


class LoginRequest(BaseModel):
    password: str = Field(min_length=1, max_length=256)


def create_session_token() -> str:
    issued_at = str(int(time.time()))
    signature = hmac.new(SESSION_SECRET.encode(), issued_at.encode(), hashlib.sha256).hexdigest()
    return f"{issued_at}.{signature}"


def valid_session(token: str | None) -> bool:
    if not token or not SESSION_SECRET:
        return False
    try:
        issued_at, signature = token.split(".", 1)
        timestamp = int(issued_at)
    except (ValueError, TypeError):
        return False
    age = int(time.time()) - timestamp
    expected = hmac.new(SESSION_SECRET.encode(), issued_at.encode(), hashlib.sha256).hexdigest()
    return 0 <= age <= SESSION_TTL_SECONDS and hmac.compare_digest(expected, signature)


@app.post("/api/session")
def create_app_session(payload: LoginRequest, response: Response):
    if not APP_PASSWORD or not SESSION_SECRET:
        raise HTTPException(status_code=503, detail="App login is not configured on the server")
    if not hmac.compare_digest(APP_PASSWORD, payload.password):
        raise HTTPException(status_code=401, detail="Incorrect access password")
    response.set_cookie(
        key=SESSION_COOKIE, value=create_session_token(), httponly=True,
        secure=os.getenv("COOKIE_SECURE", "true").lower() == "true",
        samesite="strict", max_age=SESSION_TTL_SECONDS, path="/",
    )
    return {"authenticated": True, "expires_in": SESSION_TTL_SECONDS}


@app.post("/api/logout")
def logout(response: Response):
    response.delete_cookie(SESSION_COOKIE, path="/", httponly=True, samesite="strict")
    return {"authenticated": False}


@app.get("/api/session")
def session_status(request: Request):
    return {"authenticated": valid_session(request.cookies.get(SESSION_COOKIE))}


@app.post("/api/run")
def run_authenticated_pagerank(request: RunRequest, http_request: Request):
    if not valid_session(http_request.cookies.get(SESSION_COOKIE)):
        raise HTTPException(status_code=401, detail="Please sign in to run a GraphX simulation")
    if not API_KEY:
        raise HTTPException(status_code=503, detail="GraphX API key is not configured on the server")
    return run_pagerank(request, API_KEY)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "graphx_jar_exists": JAR.exists(),
        "execution_mode": "single-cloud-vm-local-spark",
    }


def create_edge_file(path: Path, nodes: int, degree: int, seed: int) -> int:
    rng = random.Random(seed)
    edges = {(i, i + 1) for i in range(1, nodes)}
    # The final vertex has no outgoing links, so only (nodes - 1)^2 edges are possible.\n    target = min(nodes * degree, (nodes - 1) * (nodes - 1))
    while len(edges) < target:
        # Keep the final vertex dangling so every generated graph includes a testable dangling page.
        u, v = rng.randint(1, nodes - 1), rng.randint(1, nodes)
        if u != v:
            edges.add((u, v))
    with path.open("w", encoding="utf-8") as stream:
        for u, v in sorted(edges):
            stream.write(f"{u} {v}\n")
    return len(edges)


def read_rank_parts(folder: Path, limit: int | None = None):
    rows = []
    if not folder.exists():
        return rows
    for part in folder.glob("part-*"):
        with part.open(encoding="utf-8") as stream:
            for line in stream:
                bits = line.strip().split(",")
                if len(bits) == 2:
                    rows.append({"id": int(bits[0]), "score": float(bits[1])})
    rows.sort(key=lambda row: row["score"], reverse=True)
    return rows if limit is None else rows[:limit]


def read_text_parts(folder: Path) -> list[str]:
    lines = []
    if not folder.exists():
        return lines
    for part in sorted(folder.glob("part-*")):
        with part.open(encoding="utf-8") as stream:
            lines.extend(line.strip() for line in stream if line.strip())
    return lines


def read_key_value_metrics(folder: Path) -> dict[str, str]:
    values = {}
    for line in read_text_parts(folder):
        if "=" in line:
            key, value = line.split("=", 1)
            values[key] = value
    return values


def read_iteration_snapshots(output: Path, top_k: int = 100, visualization_ids: set[int] | None = None):
    metrics = {}
    for line in read_text_parts(output / "iteration-metrics"):
        fields = {}
        for item in line.split(","):
            if "=" in item:
                key, value = item.split("=", 1)
                fields[key] = value
        if "iteration" in fields:
            metrics[int(fields["iteration"])] = fields

    snapshots = []
    iterations_dir = output / "iterations"
    if iterations_dir.exists():
        for folder in sorted(iterations_dir.glob("iteration-*")):
            try:
                number = int(folder.name.rsplit("-", 1)[1])
            except (IndexError, ValueError):
                continue
            snapshots.append({
                "iteration": number,
                "delta": float(metrics.get(number, {}).get("delta", "0")),
                "dangling_mass": float(metrics.get(number, {}).get("dangling_mass", "0")),
                "scores": read_snapshot_scores(folder, top_k, visualization_ids),
                "scores_scope": f"top_{top_k}_plus_visualization_nodes",
            })
    return snapshots


def read_snapshot_scores(folder: Path, top_k: int, visualization_ids: set[int] | None):
    all_rows = read_rank_parts(folder)
    top_rows = all_rows[:top_k]
    if not visualization_ids:
        return top_rows
    selected = {row["id"]: row for row in all_rows if row["id"] in visualization_ids}
    merged = {row["id"]: row for row in top_rows}
    merged.update(selected)
    return sorted(merged.values(), key=lambda row: row["score"], reverse=True)


def read_visualization_edges(edge_file: Path, node_ids: set[int], limit: int = 350):
    edges = []
    with edge_file.open(encoding="utf-8") as stream:
        for line in stream:
            source, target = (int(value) for value in line.split())
            if source in node_ids and target in node_ids:
                edges.append({"source": source, "target": target})
                if len(edges) >= limit:
                    break
    return edges


@app.post("/run")
def run_pagerank(request: RunRequest, x_api_key: str | None = Header(default=None)):
    if not API_KEY or not x_api_key or not secrets.compare_digest(API_KEY, x_api_key):
        raise HTTPException(status_code=401, detail="Invalid or missing API key")
    if not JAR.exists():
        raise HTTPException(status_code=503, detail="GraphX JAR is missing. Build the Scala project first.")

    with tempfile.TemporaryDirectory(prefix="pagerank-") as temp:
        work = Path(temp)
        edge_file = work / "edges.txt"
        output = work / "output"
        edge_count = create_edge_file(edge_file, request.nodes, request.avg_out_degree, request.seed)
        cmd = [
            SPARK_SUBMIT,
            "--master", os.getenv("SPARK_MASTER", "local[*]"),
            "--class", "lab.PageRankJob",
            str(JAR), str(edge_file), str(output), str(request.partitions),
            str(request.tolerance), str(request.max_iterations),
        ]
        started = time.time()
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=1200, check=False)
        except subprocess.TimeoutExpired:
            raise HTTPException(status_code=504, detail="Spark job timed out")

        elapsed = time.time() - started
        if proc.returncode != 0:
            detail = (proc.stderr or proc.stdout or "Unknown Spark error")[-6000:]
            raise HTTPException(status_code=500, detail=detail)

        ranking = read_rank_parts(output / "ranks")
        if not ranking:
            raise HTTPException(status_code=500, detail="Spark completed but no ranking rows were found")

        metrics = read_key_value_metrics(output / "metrics")
        # Keep the 3D payload compact while ensuring highly ranked pages are visible.
        visualization_ids = set(range(1, min(request.nodes, 81) + 1))
        visualization_ids.update(row["id"] for row in ranking[:40])
        snapshots = read_iteration_snapshots(output, top_k=100, visualization_ids=visualization_ids)
        visualization_edges = read_visualization_edges(edge_file, visualization_ids)
        return {
            "scenario": request.scenario,
            "vertices": int(metrics.get("vertices", request.nodes)),
            "edges": int(metrics.get("edges", edge_count)),
            "ranking": ranking,
            "iterations": snapshots,
            "visualization": {
                "node_ids": sorted(visualization_ids),
                "edges": visualization_edges,
                "node_count": len(visualization_ids),
                "edge_count": len(visualization_edges),
                "edge_limit": 350,
                "note": "Representative sampled subgraph from the full synthetic graph; GraphX computes PageRank over every vertex and edge.",
            },
            "iteration_count": int(metrics.get("iterations", len(snapshots))),
            "converged": metrics.get("converged", "false").lower() == "true",
            "final_delta": float(metrics.get("final_delta", "0")),
            "tolerance": float(metrics.get("tolerance", request.tolerance)),
            "elapsed_seconds": elapsed,
            "compute_seconds": float(metrics.get("pagerank_compute_seconds", "0")),
            "partitions": int(metrics.get("partitions", request.partitions)),
            "execution_mode": "single-cloud-vm-local-spark",
            "engine": "Apache Spark GraphX (Scala)",
            "snapshot_note": "Each iteration contains the top 100 scores plus scores for every node in the 3D visualization sample; the final ranking contains all vertices.",
        }
