import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { OrbitControls, Line, Stars, Html } from "@react-three/drei";
import { Activity, BookOpen, CircleHelp, Gauge, Pause, Play, RotateCcw, SkipForward } from "lucide-react";

type NodeData = { id: number; actualId?: number; position: [number, number, number] };
type Edge = { source: number; target: number };
type Snapshot = number[];

type GraphXResponse = {
  vertices: number;
  edges: number;
  iteration_count: number;
  converged: boolean;
  final_delta: number;
  elapsed_seconds: number;
  compute_seconds: number;
  partitions: number;
  execution_mode: string;
  engine: string;
  ranking: { id: number; score: number }[];
  iterations: { iteration: number; delta: number; dangling_mass: number; scores: { id: number; score: number }[] }[];
  visualization: { node_ids: number[]; edges: Edge[]; node_count: number; edge_count: number; note: string };
};
type ActiveGraph = { nodes: NodeData[]; edges: Edge[]; snapshots: Snapshot[]; result: GraphXResponse };


const NODE_COUNT = 10;
const DAMPING = 0.85;
const MAX_STEPS = 30;

function makeGraph() {
  const nodes: NodeData[] = Array.from({ length: NODE_COUNT }, (_, index) => {
    const angle = (index / NODE_COUNT) * Math.PI * 2;
    const radius = index === 0 ? 0.65 : 3.45;
    const y = index === 0 ? 0.15 : Math.sin(index * 1.3) * 0.8;
    return {
      id: index,
      actualId: index + 1,
      position: [Math.cos(angle) * radius, y, Math.sin(angle) * radius],
    };
  });
  // Page 10 is deliberately dangling to demonstrate dangling-mass redistribution.
  const edges: Edge[] = [
    { source: 0, target: 1 }, { source: 0, target: 2 }, { source: 0, target: 3 },
    { source: 1, target: 2 }, { source: 1, target: 3 },
    { source: 2, target: 0 }, { source: 2, target: 3 }, { source: 2, target: 4 },
    { source: 3, target: 4 },
    { source: 4, target: 2 }, { source: 4, target: 5 },
    { source: 5, target: 3 }, { source: 5, target: 6 },
    { source: 6, target: 4 }, { source: 6, target: 7 },
    { source: 7, target: 6 }, { source: 7, target: 8 },
    { source: 8, target: 6 }, { source: 8, target: 9 },
  ];
  return { nodes, edges };
}

function calculateSnapshots(edges: Edge[], count: number): Snapshot[] {
  const outgoing = Array.from({ length: count }, () => [] as number[]);
  edges.forEach(({ source, target }) => outgoing[source].push(target));
  let ranks = Array.from({ length: count }, () => 1 / count);
  const snapshots: Snapshot[] = [ranks];
  for (let step = 0; step < MAX_STEPS; step += 1) {
    const next = Array.from({ length: count }, () => (1 - DAMPING) / count);
    for (let source = 0; source < count; source += 1) {
      const targets = outgoing[source];
      if (targets.length === 0) {
        for (let target = 0; target < count; target += 1) next[target] += DAMPING * ranks[source] / count;
      } else {
        const share = DAMPING * ranks[source] / targets.length;
        targets.forEach((target) => { next[target] += share; });
      }
    }
    ranks = next;
    snapshots.push([...ranks]);
  }
  return snapshots;
}

function NodeMesh({ node, score, selected, onSelect, maxScore }: {
  node: NodeData; score: number; selected: boolean; onSelect: (id: number) => void; maxScore: number;
}) {
  const intensity = Math.min(1, score / maxScore);
  const radius = 0.075 + intensity * 0.15;
  const color = selected ? "#ffffff" : intensity > 0.72 ? "#fbbf24" : intensity > 0.42 ? "#38bdf8" : "#64748b";
  return (
    <mesh position={node.position} onClick={(event) => { event.stopPropagation(); onSelect(node.id); }}>
      <sphereGeometry args={[radius, 16, 16]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={selected ? 0.8 : 0.24} />
    </mesh>
  );
}

function FlowParticles({ nodes, edges, ranks, playing }: {
  nodes: NodeData[]; edges: Edge[]; ranks: number[]; playing: boolean;
}) {
  const pointsRef = useRef<THREE.Points>(null);
  const elapsedRef = useRef(0);
  const geometry = useMemo(() => {
    const value = new THREE.BufferGeometry();
    const count = edges.length * 2;
    value.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    value.setAttribute("color", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    return value;
  }, [edges]);
  const paths = useMemo(() => edges.map((edge, index) => ({
    start: nodes[edge.source]?.position ?? [0, 0, 0] as [number, number, number],
    end: nodes[edge.target]?.position ?? [0, 0, 0] as [number, number, number],
    source: edge.source,
    phase: (index * 0.61803398875) % 1,
  })), [edges, nodes]);
  const outDegrees = useMemo(() => {
    const values = Array.from({ length: nodes.length }, () => 0);
    edges.forEach((edge) => { values[edge.source] = (values[edge.source] ?? 0) + 1; });
    return values;
  }, [edges, nodes]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame((_, delta) => {
    if (playing) elapsedRef.current += delta;
    const elapsedTime = elapsedRef.current;
    const position = geometry.getAttribute("position") as THREE.BufferAttribute;
    const color = geometry.getAttribute("color") as THREE.BufferAttribute;
    const maxRank = Math.max(...ranks, 1e-12);
    paths.forEach((path, index) => {
      const sourceRank = ranks[path.source] ?? 0;
      const contribution = sourceRank / Math.max(1, outDegrees[path.source] ?? 0);
      const intensity = Math.min(1, contribution / maxRank * 3);
      const tint = new THREE.Color().setHSL(0.53 - intensity * 0.12, 0.92, 0.48 + intensity * 0.18);
      for (let particle = 0; particle < 2; particle += 1) {
        const slot = index * 2 + particle;
        const speed = 0.22 + intensity * 0.55;
        const progress = (elapsedTime * speed + path.phase + particle * 0.5) % 1;
        position.setXYZ(
          slot,
          path.start[0] + (path.end[0] - path.start[0]) * progress,
          path.start[1] + (path.end[1] - path.start[1]) * progress,
          path.start[2] + (path.end[2] - path.start[2]) * progress,
        );
        color.setXYZ(slot, tint.r, tint.g, tint.b);
      }
    });
    position.needsUpdate = true;
    color.needsUpdate = true;
  });

  return (
    <points ref={pointsRef} geometry={geometry}>
      <pointsMaterial size={0.075} vertexColors transparent opacity={0.95} sizeAttenuation depthWrite={false} />
    </points>
  );
}

function GraphScene({ nodes, edges, ranks, selected, onSelect, playing }: {
  nodes: NodeData[]; edges: Edge[]; ranks: number[]; selected: number | null; onSelect: (id: number) => void; playing: boolean;
}) {
  const maxScore = Math.max(...ranks);
  const positions = useMemo(() => new Map(nodes.map((node) => [node.id, node.position])), [nodes]);
  return (
    <>
      <ambientLight intensity={0.8} />
      <pointLight position={[8, 8, 8]} intensity={1.4} />
      <Stars radius={70} depth={30} count={900} factor={2} fade speed={0.25} />
      {edges.map((edge, index) => {
        const start = positions.get(edge.source)!;
        const end = positions.get(edge.target)!;
        const isActive = selected === edge.source || selected === edge.target;
        const startVector = new THREE.Vector3(...start);
        const endVector = new THREE.Vector3(...end);
        const direction = endVector.clone().sub(startVector).normalize();
        const arrowPosition = startVector.clone().lerp(endVector, 0.82);
        const arrowRotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
        return <group key={index}>
          <Line points={[start, end]} color={isActive ? "#38bdf8" : "#26364d"} transparent opacity={isActive ? 0.9 : 0.34} lineWidth={isActive ? 1.4 : 0.65} />
          <mesh position={arrowPosition} quaternion={arrowRotation}>
            <coneGeometry args={[0.065, 0.19, 8]} />
            <meshBasicMaterial color={isActive ? "#7dd3fc" : "#52677f"} transparent opacity={isActive ? 0.95 : 0.7} />
          </mesh>
        </group>;
      })}
      <FlowParticles nodes={nodes} edges={edges} ranks={ranks} playing={playing} />
      {nodes.map((node) => (
        <NodeMesh key={node.id} node={node} score={ranks[node.id]} maxScore={maxScore}
          selected={selected === node.id} onSelect={onSelect} />
      ))}
      {selected !== null && <Html position={positions.get(selected)!} distanceFactor={10}>
        <div className="node-tag">Page {nodes[selected]?.actualId ?? selected + 1}</div>
      </Html>}
      <OrbitControls makeDefault enableDamping dampingFactor={0.08} />
    </>
  );
}

export default function App() {
  const localGraph = useMemo(makeGraph, []);
  const localSnapshots = useMemo(() => calculateSnapshots(localGraph.edges, localGraph.nodes.length), [localGraph]);
  const [activeGraph, setActiveGraph] = useState<ActiveGraph | null>(null);
  const [graphXMode, setGraphXMode] = useState(false);
  const [password, setPassword] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let mounted = true;
    fetch("/api/session", { credentials: "include" })
      .then((response) => response.ok ? response.json() : { authenticated: false })
      .then((data) => { if (mounted) setAuthenticated(Boolean(data.authenticated)); })
      .catch(() => { if (mounted) setAuthenticated(false); });
    return () => { mounted = false; };
  }, []);
  const [nodeCount, setNodeCount] = useState(1000);
  const [apiError, setApiError] = useState("");
  const nodes = activeGraph?.nodes ?? localGraph.nodes;
  const edges = activeGraph?.edges ?? localGraph.edges;
  const snapshots = activeGraph?.snapshots ?? localSnapshots;
  const maxSteps = Math.max(0, snapshots.length - 1);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(850);
  const [selected, setSelected] = useState<number | null>(0);
  const ranks = snapshots[step];
  const ranked = useMemo(() => ranks.map((score, id) => ({ id, score })).sort((a, b) => b.score - a.score), [ranks]);
  const incoming = selected === null ? [] : edges.filter((edge) => edge.target === selected).map((edge) => edge.source);
  const outgoing = selected === null ? [] : edges.filter((edge) => edge.source === selected).map((edge) => edge.target);
  const graphIteration = activeGraph && step > 0 ? activeGraph.result.iterations[step - 1] : undefined;
  const delta = activeGraph ? (graphIteration?.delta ?? 0) : (step === 0 ? 0 : ranks.reduce((sum, score, index) => sum + Math.abs(score - snapshots[step - 1][index]), 0));
  const selectedPageId = selected === null ? null : (nodes[selected]?.actualId ?? selected + 1);
  const incomingContributions = useMemo(() => {
    if (selected === null || step === 0) return [];
    const previousRanks = snapshots[step - 1] ?? snapshots[0];
    const visibleOutDegrees = Array.from({ length: nodes.length }, () => 0);
    edges.forEach((edge) => { visibleOutDegrees[edge.source] = (visibleOutDegrees[edge.source] ?? 0) + 1; });
    return edges
      .filter((edge) => edge.target === selected)
      .map((edge) => {
        const degree = visibleOutDegrees[edge.source] ?? 0;
        const previousScore = previousRanks[edge.source] ?? 0;
        return {
          source: edge.source,
          sourcePage: nodes[edge.source]?.actualId ?? edge.source + 1,
          previousScore,
          outDegree: degree,
          contribution: degree > 0 ? DAMPING * previousScore / degree : 0,
        };
      })
      .sort((a, b) => b.contribution - a.contribution);
  }, [selected, step, snapshots, edges, nodes]);
  const teleportContribution = (1 - DAMPING) / (activeGraph?.result.vertices ?? nodes.length);
  const danglingRedistribution = useMemo(() => {
    if (step === 0) return 0;
    const totalVertices = activeGraph?.result.vertices ?? nodes.length;
    if (activeGraph) return DAMPING * (graphIteration?.dangling_mass ?? 0) / totalVertices;
    const previousRanks = snapshots[step - 1] ?? snapshots[0];
    const outDegrees = Array.from({ length: nodes.length }, () => 0);
    edges.forEach((edge) => { outDegrees[edge.source] = (outDegrees[edge.source] ?? 0) + 1; });
    const danglingMass = previousRanks.reduce((sum, rank, index) => sum + (outDegrees[index] === 0 ? rank : 0), 0);
    return DAMPING * danglingMass / totalVertices;
  }, [step, activeGraph, graphIteration, snapshots, nodes, edges]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setStep((current) => {
        if (current >= maxSteps) { setPlaying(false); return current; }
        return current + 1;
      });
    }, speed);
    return () => window.clearInterval(timer);
  }, [playing, speed, maxSteps]);

  const reset = () => { setPlaying(false); setStep(0); };
  const signIn = async () => {
    setApiError("");
    try {
      const response = await fetch("/api/session", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ password }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail ?? "Sign-in failed");
      setAuthenticated(true);
    } catch (error) { setApiError(error instanceof Error ? error.message : "Could not sign in"); }
  };
  const runGraphX = async () => {
    setBusy(true); setApiError(""); setPlaying(false);
    try {
      const response = await fetch("/api/run", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario: "Google-style Web", nodes: nodeCount, avg_out_degree: 4, seed: 42, partitions: 4, tolerance: 0.000001, max_iterations: 30 })
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.detail ?? "GraphX simulation failed");
      const ids = payload.visualization.node_ids as number[];
      const indexById = new Map(ids.map((id, index) => [id, index]));
      const positions: NodeData[] = ids.map((actualId, index) => {
        const angle = index * 2.399963;
        const radius = 3.1 + (index % 5) * 0.2;
        return { id: index, actualId, position: [Math.cos(angle) * radius, Math.sin(index * 1.7) * 1.55, Math.sin(angle) * radius] };
      });
      const graphEdges: Edge[] = payload.visualization.edges.flatMap((edge: Edge) => {
        const source = indexById.get(edge.source); const target = indexById.get(edge.target);
        return source === undefined || target === undefined ? [] : [{ source, target }];
      });
      const iterationSnapshots: Snapshot[] = payload.iterations.map((snapshot: GraphXResponse["iterations"][number]) => {
        const scores = Array.from({ length: ids.length }, () => 0);
        snapshot.scores.forEach((row) => { const index = indexById.get(row.id); if (index !== undefined) scores[index] = row.score; });
        return scores;
      });
      if (!iterationSnapshots.length) throw new Error("GraphX returned no iteration snapshots");
      const graphSnapshots: Snapshot[] = [
        Array.from({ length: ids.length }, () => 1 / payload.vertices),
        ...iterationSnapshots,
      ];
      setActiveGraph({ nodes: positions, edges: graphEdges, snapshots: graphSnapshots, result: payload as GraphXResponse });
      setGraphXMode(true); setStep(0); setSelected(0);
    } catch (error) { setApiError(error instanceof Error ? error.message : "GraphX request failed"); }
    finally { setBusy(false); }
  };
  const returnToLearning = () => { setPlaying(false); setGraphXMode(false); setActiveGraph(null); setStep(0); setSelected(0); };
  const explanation = step === 0
    ? "Every page starts with an equal share of importance."
    : "Each page receives importance from pages that link to it. A source page divides its score among its outgoing links.";

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-mark">PR</div>
        <div className="brand-copy"><strong>PageRank <span>3D Lab</span></strong><small>BIG DATA • INTERACTIVE LEARNING</small></div>
        <div className="top-pill"><span className="live-dot" /> {graphXMode ? "GRAPHX LIVE" : "LEARNING MODE"}</div>
      </header>

      <section className="intro">
        <div>
          <div className="eyebrow"><BookOpen size={14} /> GOOGLE-STYLE WEB GRAPH</div>
          <h1>See how the web <em>gets ranked.</em></h1>
          <p>Explore how importance flows through hyperlinks and changes the PageRank of each page, one iteration at a time.</p>
        </div>
        <div className="intro-note"><CircleHelp size={17} /><span>Fictional web pages and links. This is an educational model, not Google's production ranking system.</span></div>
      </section>

      <section className="mode-bar">
        <div className="mode-copy"><strong>{graphXMode ? "Apache Spark GraphX results" : "Learning Mode"}</strong><span>{graphXMode ? "Actual distributed-graph algorithm output · sampled 3D view" : "Local teaching example · 10 synthetic pages"}</span></div>
        <div className="mode-actions">
          {graphXMode ? <button className="mode-button" onClick={returnToLearning}>Back to Learning Mode</button> : <>
            {!authenticated ? <><input aria-label="Lab access password" type="password" placeholder="Lab access password" value={password} onChange={(event) => setPassword(event.target.value)} /><button className="mode-button" onClick={signIn}>Sign in</button></> : <><select value={nodeCount} onChange={(event) => setNodeCount(Number(event.target.value))}><option value={1000}>1,000 pages</option><option value={5000}>5,000 pages</option><option value={10000}>10,000 pages</option><option value={25000}>25,000 pages</option></select><button className="mode-button primary-mode" disabled={busy} onClick={runGraphX}>{busy ? "Running GraphX…" : "Run GraphX"}</button></>}
          </>}
        </div>
      </section>
      {apiError && <div className="api-error" role="alert">{apiError}</div>}
      {graphXMode && activeGraph && <section className="result-banner"><span><b>{activeGraph.result.engine}</b> · {activeGraph.result.vertices.toLocaleString()} vertices · {activeGraph.result.edges.toLocaleString()} links</span><span>{activeGraph.result.elapsed_seconds.toFixed(2)}s · {activeGraph.result.converged ? "Converged" : "Max iterations reached"} · {activeGraph.result.partitions} partitions</span><small>{activeGraph.result.visualization.note} Execution: {activeGraph.result.execution_mode}.</small></section>}
      <section className="workspace">
        <div className="visual-panel">
          <div className="panel-heading">
            <div><span className="section-kicker">LIVE GRAPH VIEW</span><h2>Web topology</h2></div>
            <div className="view-hint">DRAG TO ROTATE · SCROLL TO ZOOM</div>
          </div>
          <div className="canvas-wrap">
            <Canvas camera={{ position: [0, 4, 11], fov: 48 }} onPointerMissed={() => setSelected(null)}>
              <color attach="background" args={["#080f1d"]} />
              <GraphScene nodes={nodes} edges={edges} ranks={ranks} selected={selected} onSelect={setSelected} playing={playing} />
            </Canvas>
            <div className="graph-legend"><span><i className="legend-dot low" />LOW</span><span><i className="legend-dot mid" />MEDIUM</span><span><i className="legend-dot high" />HIGH</span></div>\n            <div className="particle-legend"><i /> PARTICLES = PAGE RANK CONTRIBUTION FLOW</div>
            <div className="graph-count">{graphXMode && activeGraph ? activeGraph.result.vertices.toLocaleString() : nodes.length} PAGES <b>·</b> {graphXMode && activeGraph ? activeGraph.result.edges.toLocaleString() : edges.length} HYPERLINKS {graphXMode ? "· 3D SAMPLE" : ""}</div>
          </div>
          <div className="timeline">
            <div className="timeline-label"><span>ITERATION</span><strong>{String(step).padStart(2, "0")} <small>/ {maxSteps}</small></strong></div>
            <input aria-label="Iteration" type="range" min="0" max={maxSteps} value={step} onChange={(event) => { setPlaying(false); setStep(Number(event.target.value)); }} />
            <div className="timeline-ends"><span>INITIAL RANK</span><span>ITERATIVE PROPAGATION</span><span>CONVERGENCE</span></div>
          </div>
          <div className="transport">
            <div className="transport-buttons">
              <button className="control-button" onClick={reset} title="Reset"><RotateCcw size={16} /></button>
              <button className="control-button primary" onClick={() => setPlaying((value) => !value)} title={playing ? "Pause" : "Play"}>
                {playing ? <Pause size={16} /> : <Play size={16} />}
              </button>
              <button className="control-button" onClick={() => { setPlaying(false); setStep((value) => Math.min(maxSteps, value + 1)); }} title="Next step"><SkipForward size={16} /></button>
            </div>
            <label className="speed-control">SPEED
              <select value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
                <option value={1500}>0.7×</option><option value={850}>1×</option><option value={400}>2×</option>
              </select>
            </label>
            <span className="iteration-state">{playing ? "ANIMATION RUNNING" : "READY TO EXPLORE"}</span>
          </div>
        </div>

        <aside className="side-column">
          <div className="insight-card">
            <div className="card-title"><Activity size={16} /> ITERATION INSIGHT</div>
            <div className="big-number">{step}<span> / {maxSteps}</span></div>
            <p>{graphXMode ? `GraphX iteration ${graphIteration?.iteration ?? 0}. Scores below are read from the actual Spark output.` : explanation}</p>
            <div className="delta-row"><span>RANK CHANGE (L1)</span><strong>{delta.toFixed(5)}</strong></div>{graphXMode && activeGraph && <div className="delta-row"><span>DANGLING MASS</span><strong>{(graphIteration?.dangling_mass ?? 0).toFixed(5)}</strong></div>}
          </div>
          <div className="insight-card selected-card">
            <div className="card-title"><Gauge size={16} /> SELECTED WEB PAGE</div>
            {selected === null ? <p className="muted">Select a node in the 3D graph to inspect it.</p> : <>
              <h3>Page {selectedPageId}</h3>
              <div className="score-block"><span>PageRank score</span><strong>{ranks[selected].toFixed(6)}</strong></div>
              <div className="link-stats"><div><strong>{incoming.length}</strong><span>INCOMING</span></div><div><strong>{outgoing.length}</strong><span>OUTGOING</span></div></div>
              <div className="link-list"><span>LINKS TO</span><p>{outgoing.length ? outgoing.map((id) => `Page ${nodes[id]?.actualId ?? id + 1}`).join(" · ") : "No outgoing links"}</p></div>
            </>}
          </div>
          <div className="insight-card contribution-card">
            <div className="card-title"><Activity size={16} /> INCOMING CONTRIBUTIONS</div>
            {selected === null ? <p className="muted">Select a page to inspect incoming PageRank contributions.</p> : step === 0 ? <p className="muted">Initial state: all pages start with an equal rank. Advance one iteration to see incoming contributions.</p> : <>
              <div className="contribution-total"><span>TELEPORT BASE</span><strong>{teleportContribution.toFixed(7)}</strong></div>
              <div className="contribution-total dangling-total"><span>DANGLING REDISTRIBUTION</span><strong>{danglingRedistribution.toFixed(7)}</strong></div>
              {incomingContributions.length ? incomingContributions.slice(0, 6).map((item) => (
                <div className="contribution-row" key={item.source}>
                  <div><strong>Page {item.sourcePage}</strong><small>Previous rank {item.previousScore.toFixed(6)} ÷ {item.outDegree} outgoing links</small></div>
                  <b>{item.contribution.toFixed(7)}</b>
                </div>
              )) : <p className="muted">No visible incoming links for this page.</p>}
              <p className="contribution-note">{graphXMode ? "Contributions are estimated from the displayed graph sample; GraphX computes using the full graph." : "Exact for this complete teaching graph. Each displayed value includes the damping factor (0.85)."}</p>
            </>}
          </div>
          <div className="insight-card ranking-card">
            <div className="card-title">TOP-RANKED PAGES <span>LIVE</span></div>
            {ranked.slice(0, 5).map((item, index) => <button className={selected === item.id ? "rank-row active" : "rank-row"} key={item.id} onClick={() => setSelected(item.id)}>
              <span className="rank-index">{String(index + 1).padStart(2, "0")}</span><span className="rank-name">Page {nodes[item.id]?.actualId ?? item.id + 1}</span><strong>{item.score.toFixed(5)}</strong>
            </button>)}
          </div>
        </aside>
      </section>

      <section className="learning-strip">
        <div><span className="section-kicker">THE CORE IDEA</span><h2>Importance is passed through links.</h2></div>
        <p>A page gains importance when other important pages link to it. The damping factor models the chance that a user follows a link rather than jumping to another page.</p>
        <div className="formula">PRₜ₊₁(A) = (1 − d) / N + d <small>Σ PRₜ(T) / C(T) + Dₜ / N</small><small>Incoming link shares + redistributed dangling-page rank</small></div>
      </section>
      <footer><span>PageRank 3D Learning Lab</span><span>{graphXMode ? "SPARK GRAPHX COMPUTATION · 3D DISPLAY SAMPLE" : "CLIENT-SIDE TEACHING SIMULATION · SYNTHETIC DATA"}</span></footer>
    </main>
  );
}
