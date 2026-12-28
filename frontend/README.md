# PageRank 3D Learning Lab

This is the first frontend slice of the repository's 3D learning experience.

## Run locally

```bash
cd frontend
npm install
npm run dev
```

Open the Vite URL shown in the terminal (normally http://localhost:5173).

## What this first slice demonstrates

- A fictional Google-style web graph rendered in 3D with orbit, zoom, and pan controls.
- Clickable web-page nodes and incoming/outgoing link inspection.
- A real PageRank calculation over the generated directed graph, with per-iteration snapshots.
- Play, pause, next-step, reset, speed, and iteration-scrubbing controls.
- Node size/color changes driven by the current PageRank scores.
- A live top-five ranking and an L1 iteration-change indicator.

## Important scope boundary

The current browser calculation is an **educational client-side simulation** over a small synthetic graph. It is not presented as Spark GraphX output. The existing Streamlit + FastAPI + Scala GraphX pipeline remains intact. The next integration phase will expose genuine GraphX iteration snapshots and execution metadata through the backend API, then let this UI switch between Learning Mode and actual GraphX runs.

For larger graphs, the renderer will need level-of-detail and edge filtering/instancing. This starter deliberately uses a small graph to keep the teaching view responsive.
