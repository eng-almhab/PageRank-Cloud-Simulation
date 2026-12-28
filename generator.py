"""Synthetic directed graph generator for PageRank scenarios."""
from __future__ import annotations
import random
from pathlib import Path
import networkx as nx

SCENARIOS = {
    "Google-style Web": ("Web pages", "Hyperlinks"),
    "Social Network": ("Users", "Follow relationships"),
    "Scientific Citations": ("Research papers", "Citations"),
    "Transportation": ("Intersections", "Directed road links"),
}

def generate_graph(scenario: str, nodes: int, avg_out_degree: int, seed: int = 42):
    if nodes < 2: raise ValueError("nodes must be at least 2")
    rng = random.Random(seed)
    graph = nx.DiGraph()
    graph.add_nodes_from(range(1, nodes + 1))
    for source in range(1, nodes): graph.add_edge(source, source + 1)
    target = min(nodes * max(1, avg_out_degree), nodes * (nodes - 1))
    while graph.number_of_edges() < target:
        u, v = rng.randint(1, nodes), rng.randint(1, nodes)
        if u != v: graph.add_edge(u, v)
    return graph, list(graph.edges())

def write_edge_list(edges, path: str | Path) -> None:
    path = Path(path); path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as stream:
        for src, dst in edges: stream.write(f"{src} {dst}\n")
