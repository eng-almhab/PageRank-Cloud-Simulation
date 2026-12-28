# PageRank 3D Lab — Instructor Demonstration Guide

## Purpose

This lab isolates the PageRank algorithm. It uses a fictional Google-style web graph to show how importance is distributed through directed hyperlinks and repeatedly recalculated. It is an educational simulation, not Google's production ranking system.

## Suggested live demonstration

1. Open **Learning Mode**. The teaching graph contains 10 synthetic pages and 19 directed hyperlinks.
2. Point out that every sphere is a web page and every arrow is a hyperlink from the source page to the destination page.
3. Select **Page 1** and show its three outgoing links.
4. Press **Next Iteration** once. The moving particles illustrate rank contributions flowing along directed links.
5. Select **Page 3** or another page and inspect **Incoming Contributions**. The panel shows each visible source page, its previous rank, its out-degree, and the damped contribution.
6. Select **Page 10**. It has no outgoing links, so it is a dangling page. Explain that its rank mass is redistributed equally among all pages in the next iteration.
7. Use **Play/Pause** and the iteration slider to observe rank changes and convergence. The top-ranked list updates with the selected iteration.

## PageRank recurrence used in the teaching model

\[
PR_{t+1}(A)=\frac{1-d}{N}
+d\left(\sum_{T\rightarrow A}\frac{PR_t(T)}{C(T)}+\frac{D_t}{N}\right)
\]

- \(N\): number of pages in the graph.
- \(d\): damping factor (0.85 in this lab).
- \(C(T)\): number of outgoing links from source page \(T\).
- \(D_t\): total PageRank mass held by pages with no outgoing links at iteration \(t\).

Each source page with outgoing links divides its rank equally across those links. A dangling page contributes its rank mass to the uniform redistribution term.

## Worked example: first iteration

At initialization, each of the 10 pages receives:

\[
PR_0=1/10=0.1
\]

Page 1 has three outgoing links. Its damped contribution along each link is:

\[
0.85\times\frac{0.1}{3}=0.0283333
\]

Page 10 is dangling at initialization, so \(D_0=0.1\). Each page receives a dangling redistribution amount of:

\[
0.85\times\frac{0.1}{10}=0.0085
\]

The teleport base is:

\[
\frac{1-0.85}{10}=0.015
\]

For example, Page 3 receives links from Pages 1, 2, and 5. Their outgoing degrees are 3, 2, and 2 respectively. Therefore:

\[
PR_1(3)=0.015+0.0085+0.0283333+0.0425+0.0425
\]

\[
PR_1(3)\approx0.1368333
\]

This example lets students connect the visible particles with the exact numerical calculation.

## What the particles mean

Particles travel in the direction of a hyperlink. Their visual intensity is based on the source page's rank share. They are an explanatory animation of the contribution flow, not literal network packets or a one-particle-per-number encoding.

## Big-data and GraphX explanation

- Learning Mode computes the complete 10-page teaching graph locally so that each contribution can be inspected exactly.
- GraphX Live submits a larger synthetic graph to the Spark GraphX backend and displays real iteration scores returned by that computation.
- The GraphX 3D scene is a representative sample of the full graph. Per-link contributions shown for that sample are estimates based on visible links; do not present them as a complete breakdown of the full GraphX graph.
- Spark partitions are data partitions. A partition count is not the same thing as the number of physical worker machines. If Spark runs with `local[*]`, it is running on one machine, not a multi-machine cluster.

## Academic accuracy

PageRank estimates structural importance from the hyperlink graph. It does not by itself determine whether a page is relevant to a particular search query. Google historically used PageRank, but modern Google Search uses many ranking systems and signals; this lab models the PageRank concept rather than Google's complete ranking stack.
