from __future__ import annotations
import os, random, secrets, subprocess, tempfile, time
from pathlib import Path
from typing import Literal
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(title="PageRank GraphX Cloud API", version="1.0.0")
ROOT = Path(__file__).resolve().parents[1]
JAR = Path(os.getenv("PAGERANK_JAR", str(ROOT / "spark/target/scala-2.12/pagerank-graphx-lab_2.12-1.0.jar")))
SPARK_SUBMIT = os.getenv("SPARK_SUBMIT", "spark-submit")
API_KEY = os.getenv("PAGERANK_API_KEY", "")

class RunRequest(BaseModel):
    scenario: Literal["Google-style Web", "Social Network", "Scientific Citations", "Transportation"]
    nodes: int = Field(ge=10, le=25000)
    avg_out_degree: int = Field(ge=1, le=10)
    seed: int = Field(default=42, ge=1, le=999999)
    partitions: int = Field(default=4, ge=1, le=32)

@app.get("/health")
def health():
    return {"status": "ok", "graphx_jar_exists": JAR.exists(), "execution_mode": "single-cloud-vm-local-spark"}

def create_edge_file(path: Path, nodes: int, degree: int, seed: int) -> int:
    rng = random.Random(seed)
    edges = {(i, i + 1) for i in range(1, nodes)}
    target = min(nodes * degree, nodes * (nodes - 1))
    while len(edges) < target:
        u, v = rng.randint(1, nodes), rng.randint(1, nodes)
        if u != v:
            edges.add((u, v))
    with path.open("w", encoding="utf-8") as stream:
        for u, v in sorted(edges):
            stream.write(f"{u} {v}\n")
    return len(edges)

def read_rank_parts(folder: Path):
    rows = []
    for part in folder.glob("part-*"):
        with part.open(encoding="utf-8") as stream:
            for line in stream:
                bits = line.strip().split(",")
                if len(bits) == 2:
                    rows.append({"id": int(bits[0]), "score": float(bits[1])})
    rows.sort(key=lambda row: row["score"], reverse=True)
    return rows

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
            SPARK_SUBMIT, "--master", os.getenv("SPARK_MASTER", "local[*]"),
            "--class", "lab.PageRankJob", str(JAR), str(edge_file),
            str(output), str(request.partitions)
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
        return {
            "scenario": request.scenario, "vertices": request.nodes, "edges": edge_count,
            "ranking": ranking, "elapsed_seconds": elapsed, "partitions": request.partitions,
            "execution_mode": "single-cloud-vm-local-spark",
            "engine": "Apache Spark GraphX (Scala)"
        }
