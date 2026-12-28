# GraphX Iteration Snapshots

The `POST /run` endpoint executes the Scala GraphX PageRank job and returns the final ranking plus a compact history of real iteration results.

## Request additions

Optional fields:

- `tolerance`: convergence threshold for the L1 difference between consecutive rank vectors (default: `0.000001`).
- `max_iterations`: maximum number of iterations (default: `30`).

## Response additions

- `iterations`: one entry for each iteration actually computed.
- `iteration_count`: number of completed iterations.
- `converged`: whether the configured tolerance was reached before the iteration limit.
- `final_delta`: final L1 rank-vector difference.
- `compute_seconds`: compute duration reported by the Scala job.
- `snapshot_note`: explains that each iteration returns the top 100 scores, while `ranking` contains all vertices.

Each item in `iterations` contains:

- `iteration`: 1-based iteration number.
- `delta`: L1 difference between the previous and current rank vectors.
- `dangling_mass`: rank mass held by pages with no outgoing links in the previous iteration.
- `scores`: top 100 page IDs and their computed PageRank scores for this iteration.
- `scores_scope`: indicates that the list is a top-k sample, not the complete rank vector.

## Computation details

The Scala job uses GraphX graph partitioning and synchronous iterative updates. It distributes each source page's rank across its outgoing links, redistributes dangling-node mass uniformly, applies damping factor 0.85, and stops when the L1 difference is at or below the requested tolerance or the iteration limit is reached.

All pages and hyperlinks are synthetic. The API's current Spark profile defaults to `local[*]`, which means Spark runs on one machine; graph partitions do not imply multiple physical worker machines.

## Important frontend integration note

Do not put `PAGERANK_API_KEY` in browser JavaScript or Vite environment variables that are bundled into public assets. A deployed browser frontend needs a trusted server-side proxy/session mechanism before it can call the protected API. The API currently keeps its API-key check.
