from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from backend.api import (
    create_edge_file,
    read_iteration_snapshots,
    read_rank_parts,
)


class SyntheticGraphTests(unittest.TestCase):
    def test_edge_generation_is_deterministic_and_complete(self):
        with tempfile.TemporaryDirectory() as temp:
            first = Path(temp) / "first.txt"
            second = Path(temp) / "second.txt"
            count_a = create_edge_file(first, nodes=40, degree=3, seed=42)
            count_b = create_edge_file(second, nodes=40, degree=3, seed=42)

            self.assertEqual(count_a, count_b)
            self.assertEqual(first.read_text(), second.read_text())

            edges = [tuple(map(int, line.split())) for line in first.read_text().splitlines()]
            self.assertEqual(len(edges), len(set(edges)))
            self.assertTrue(all(source != target for source, target in edges))
            self.assertTrue(all(1 <= vertex <= 40 for edge in edges for vertex in edge))
            self.assertEqual({source for source, _ in edges}, set(range(1, 40)))
            self.assertNotIn(40, {source for source, _ in edges})

    def test_high_degree_generation_stops_at_available_capacity(self):
        with tempfile.TemporaryDirectory() as temp:
            edge_file = Path(temp) / "dense.txt"
            count = create_edge_file(edge_file, nodes=10, degree=10, seed=7)
            edges = [tuple(map(int, line.split())) for line in edge_file.read_text().splitlines()]

            self.assertEqual(count, 81)
            self.assertEqual(len(edges), len(set(edges)))
            self.assertTrue(all(source != target for source, target in edges))
            self.assertNotIn(10, {source for source, _ in edges})

    def test_rank_parts_are_sorted_and_limited(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp) / "ranks"
            folder.mkdir()
            (folder / "part-00000").write_text("1,0.1\n2,0.7\n")
            (folder / "part-00001").write_text("3,0.2\n")

            rows = read_rank_parts(folder)
            self.assertEqual([row["id"] for row in rows], [2, 3, 1])
            self.assertEqual([row["id"] for row in read_rank_parts(folder, limit=2)], [2, 3])

    def test_iteration_snapshots_include_metrics_and_scores(self):
        with tempfile.TemporaryDirectory() as temp:
            output = Path(temp)
            metrics = output / "iteration-metrics"
            snapshot = output / "iterations" / "iteration-001"
            metrics.mkdir()
            snapshot.mkdir(parents=True)
            (metrics / "part-00000").write_text(
                "iteration=1,delta=0.125000000000,dangling_mass=0.100000000000\n"
            )
            (snapshot / "part-00000").write_text("1,0.4\n2,0.6\n")

            result = read_iteration_snapshots(output, top_k=1, visualization_ids={1})
            self.assertEqual(len(result), 1)
            self.assertEqual(result[0]["iteration"], 1)
            self.assertAlmostEqual(result[0]["delta"], 0.125)
            self.assertAlmostEqual(result[0]["dangling_mass"], 0.1)
            self.assertEqual({row["id"] for row in result[0]["scores"]}, {1, 2})


if __name__ == "__main__":
    unittest.main()
