from __future__ import annotations
import os, random, time
from typing import Any
import networkx as nx
import pandas as pd
import requests
import streamlit as st

SCENARIOS = {
    "Google-style Web": "Virtual web pages are vertices; hyperlinks are directed edges. This is the primary PageRank scenario.",
    "Social Network": "Virtual accounts are vertices; follow relationships are directed edges.",
    "Scientific Citations": "Virtual papers are vertices; citations are directed edges.",
    "Transportation": "Virtual intersections are vertices; directed road connections are edges. PageRank measures structural prominence, not congestion.",
}

st.set_page_config(page_title="PageRank Cloud Simulation Lab", page_icon="🌐", layout="wide")
st.title("🌐 PageRank Interactive Big Data Simulation Lab")
st.caption("Cloud-hosted teaching dashboard • synthetic data • Apache Spark GraphX backend")

try:
    api_url = st.secrets.get("PAGERANK_API_URL", os.getenv("PAGERANK_API_URL", "")).rstrip("/")
    api_key = st.secrets.get("PAGERANK_API_KEY", os.getenv("PAGERANK_API_KEY", ""))
except Exception:
    api_url = os.getenv("PAGERANK_API_URL", "").rstrip("/")
    api_key = os.getenv("PAGERANK_API_KEY", "")

with st.sidebar:
    st.header("Simulation settings")
    scenario = st.selectbox("Scenario", list(SCENARIOS))
    node_count = st.select_slider("Synthetic vertices", options=[100, 250, 500, 1000, 2500, 5000, 10000, 25000], value=1000)
    avg_degree = st.slider("Target average outgoing links", 1, 10, 4)
    partitions = st.slider("GraphX partitions", 2, 16, 4)
    seed = st.number_input("Random seed", min_value=1, max_value=999999, value=42)
    if api_url and api_key:
        st.success("Cloud GraphX API configured")
    else:
        st.warning("GraphX API not connected. Preview mode uses NetworkX in Python.")

st.subheader("Primary use case: Google-style web search")
st.write(SCENARIOS[scenario])
st.info("All pages, users, papers and connections are fictional. This lab does not access Google's data or reproduce Google's production search engine.")
st.markdown("**Processing pipeline**")
st.code("Synthetic data → Directed graph → Graph partitions → PageRank iterations → Ranked results", language="text")

if not (api_url and api_key):
    st.warning("Preview mode only: results are calculated with NetworkX, not Spark GraphX. Connect the cloud API to demonstrate Scala/GraphX.")

if st.button("🚀 Generate data and run PageRank", type="primary", use_container_width=True):
    started = time.time()
    try:
        if api_url and api_key:
            payload = {"scenario": scenario, "nodes": int(node_count), "avg_out_degree": int(avg_degree), "seed": int(seed), "partitions": int(partitions)}
            response = requests.post(f"{api_url}/run", json=payload, headers={"X-API-Key": api_key}, timeout=1800)
            response.raise_for_status()
            data: dict[str, Any] = response.json()
            rows = data["ranking"]
            result = {"ranking": rows, "elapsed": float(data["elapsed_seconds"]), "vertices": int(data["vertices"]),
                      "edges": int(data["edges"]), "engine": data.get("engine", "Apache Spark GraphX (Scala)"),
                      "execution": data.get("execution_mode", "single-cloud-vm-local-spark"),
                      "partitions": int(data.get("partitions", partitions)), "scenario": scenario}
        else:
            rng = random.Random(int(seed))
            graph = nx.DiGraph()
            graph.add_nodes_from(range(1, int(node_count)+1))
            for i in range(1, int(node_count)):
                graph.add_edge(i, i+1)
            target = int(node_count) * int(avg_degree)
            while graph.number_of_edges() < target:
                u, v = rng.randint(1, int(node_count)), rng.randint(1, int(node_count))
                if u != v:
                    graph.add_edge(u, v)
            scores = nx.pagerank(graph, alpha=0.85, tol=1e-6)
            rows = [{"id": int(k), "score": float(v)} for k, v in sorted(scores.items(), key=lambda x: x[1], reverse=True)]
            result = {"ranking": rows, "elapsed": time.time()-started, "vertices": graph.number_of_nodes(),
                      "edges": graph.number_of_edges(), "engine": "NetworkX (Python preview)",
                      "execution": "dashboard-runtime", "partitions": 1, "scenario": scenario}
        st.session_state["last_result"] = result
        st.success("PageRank calculation completed.")
    except requests.RequestException as exc:
        st.error(f"Cloud GraphX service could not complete the request: {exc}")
    except Exception as exc:
        st.error(f"Simulation failed: {exc}")

result = st.session_state.get("last_result")
if result:
    st.divider()
    st.subheader("Calculated ranking")
    a,b,c,d = st.columns(4)
    a.metric("Vertices", f"{result['vertices']:,}")
    b.metric("Directed edges", f"{result['edges']:,}")
    c.metric("Execution time", f"{result['elapsed']:.2f} s")
    d.metric("Partitions", result["partitions"])
    st.caption(f"Engine: {result['engine']} • Profile: {result['execution']} • Scenario: {result['scenario']}")
    df = pd.DataFrame(result["ranking"]).rename(columns={"id":"Page / Node ID", "score":"PageRank score"})
    st.dataframe(df.head(100), use_container_width=True, hide_index=True)
    st.bar_chart(df.head(20).set_index("Page / Node ID"))
    st.download_button("Download full ranking (CSV)", df.to_csv(index=False).encode("utf-8"), "pagerank_results.csv", "text/csv")

with st.expander("How to explain the result to the instructor"):
    st.markdown("""
1. The system generates fictional web pages and hyperlinks; no real Google data is used.
2. Each page is a vertex, and each hyperlink is a directed edge.
3. PageRank repeatedly propagates importance through incoming links until its convergence condition is met.
4. In cloud mode, the Scala job runs through Spark GraphX. In preview mode, NetworkX/Python is used instead.
5. Graph partitions are processing units, not a count of physical worker machines.

PageRank is historically associated with Google's link-analysis approach. Modern Google Search uses many additional signals; this lab isolates PageRank for teaching.
""")
st.caption("Cloud dashboard hosting and GraphX compute are separate services. A separate VM/API is required for GraphX execution.")
