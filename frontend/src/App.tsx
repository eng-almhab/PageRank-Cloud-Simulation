import { useEffect, useMemo, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, Line, Stars, Html } from "@react-three/drei";
import { Activity, BookOpen, CircleHelp, Gauge, Pause, Play, RotateCcw, SkipForward } from "lucide-react";

type NodeData = { id: number; position: [number, number, number] };
type Edge = { source: number; target: number };
type Snapshot = number[];

const NODE_COUNT = 34;
const DAMPING = 0.85;
const MAX_STEPS = 20;

function makeGraph() {
  const nodes: NodeData[] = Array.from({ length: NODE_COUNT }, (_, index) => {
    const t = index * 2.399963;
    const radius = 3.1 + (index % 5) * 0.2;
    const y = Math.sin(index * 1.7) * 1.55;
    return { id: index, position: [Math.cos(t) * radius, y, Math.sin(t) * radius] };
  });
  const edges: Edge[] = [];
  for (let i = 0; i < NODE_COUNT; i += 1) {
    edges.push({ source: i, target: (i + 1) % NODE_COUNT });
    edges.push({ source: i, target: (i * 7 + 11) % NODE_COUNT });
    if (i % 3 === 0) edges.push({ source: i, target: (i + 9) % NODE_COUNT });
  }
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

function GraphScene({ nodes, edges, ranks, selected, onSelect }: {
  nodes: NodeData[]; edges: Edge[]; ranks: number[]; selected: number | null; onSelect: (id: number) => void;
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
        return <Line key={index} points={[start, end]} color={isActive ? "#38bdf8" : "#26364d"} transparent opacity={isActive ? 0.9 : 0.34} lineWidth={isActive ? 1.4 : 0.65} />;
      })}
      {nodes.map((node) => (
        <NodeMesh key={node.id} node={node} score={ranks[node.id]} maxScore={maxScore}
          selected={selected === node.id} onSelect={onSelect} />
      ))}
      {selected !== null && <Html position={positions.get(selected)!} distanceFactor={10}>
        <div className="node-tag">Page {selected + 1}</div>
      </Html>}
      <OrbitControls makeDefault enableDamping dampingFactor={0.08} />
    </>
  );
}

export default function App() {
  const { nodes, edges } = useMemo(makeGraph, []);
  const snapshots = useMemo(() => calculateSnapshots(edges, nodes.length), [edges, nodes.length]);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(850);
  const [selected, setSelected] = useState<number | null>(0);
  const ranks = snapshots[step];
  const ranked = useMemo(() => ranks.map((score, id) => ({ id, score })).sort((a, b) => b.score - a.score), [ranks]);
  const incoming = selected === null ? [] : edges.filter((edge) => edge.target === selected).map((edge) => edge.source);
  const outgoing = selected === null ? [] : edges.filter((edge) => edge.source === selected).map((edge) => edge.target);
  const delta = step === 0 ? 0 : ranks.reduce((sum, score, index) => sum + Math.abs(score - snapshots[step - 1][index]), 0);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setStep((current) => {
        if (current >= MAX_STEPS) { setPlaying(false); return current; }
        return current + 1;
      });
    }, speed);
    return () => window.clearInterval(timer);
  }, [playing, speed]);

  const reset = () => { setPlaying(false); setStep(0); };
  const explanation = step === 0
    ? "Every page starts with an equal share of importance."
    : "Each page receives importance from pages that link to it. A source page divides its score among its outgoing links.";

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-mark">PR</div>
        <div className="brand-copy"><strong>PageRank <span>3D Lab</span></strong><small>BIG DATA • INTERACTIVE LEARNING</small></div>
        <div className="top-pill"><span className="live-dot" /> EDUCATION MODE</div>
      </header>

      <section className="intro">
        <div>
          <div className="eyebrow"><BookOpen size={14} /> GOOGLE-STYLE WEB GRAPH</div>
          <h1>See how the web <em>gets ranked.</em></h1>
          <p>Explore how importance flows through hyperlinks and changes the PageRank of each page, one iteration at a time.</p>
        </div>
        <div className="intro-note"><CircleHelp size={17} /><span>Fictional web pages and links. This is an educational model, not Google's production ranking system.</span></div>
      </section>

      <section className="workspace">
        <div className="visual-panel">
          <div className="panel-heading">
            <div><span className="section-kicker">LIVE GRAPH VIEW</span><h2>Web topology</h2></div>
            <div className="view-hint">DRAG TO ROTATE · SCROLL TO ZOOM</div>
          </div>
          <div className="canvas-wrap">
            <Canvas camera={{ position: [0, 4, 11], fov: 48 }} onPointerMissed={() => setSelected(null)}>
              <color attach="background" args={["#080f1d"]} />
              <GraphScene nodes={nodes} edges={edges} ranks={ranks} selected={selected} onSelect={setSelected} />
            </Canvas>
            <div className="graph-legend"><span><i className="legend-dot low" />LOW</span><span><i className="legend-dot mid" />MEDIUM</span><span><i className="legend-dot high" />HIGH</span></div>
            <div className="graph-count">{nodes.length} PAGES <b>·</b> {edges.length} HYPERLINKS</div>
          </div>
          <div className="timeline">
            <div className="timeline-label"><span>ITERATION</span><strong>{String(step).padStart(2, "0")} <small>/ {MAX_STEPS}</small></strong></div>
            <input aria-label="Iteration" type="range" min="0" max={MAX_STEPS} value={step} onChange={(event) => { setPlaying(false); setStep(Number(event.target.value)); }} />
            <div className="timeline-ends"><span>INITIAL RANK</span><span>ITERATIVE PROPAGATION</span><span>CONVERGENCE</span></div>
          </div>
          <div className="transport">
            <div className="transport-buttons">
              <button className="control-button" onClick={reset} title="Reset"><RotateCcw size={16} /></button>
              <button className="control-button primary" onClick={() => setPlaying((value) => !value)} title={playing ? "Pause" : "Play"}>
                {playing ? <Pause size={16} /> : <Play size={16} />}
              </button>
              <button className="control-button" onClick={() => { setPlaying(false); setStep((value) => Math.min(MAX_STEPS, value + 1)); }} title="Next step"><SkipForward size={16} /></button>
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
            <div className="big-number">{step}<span> / {MAX_STEPS}</span></div>
            <p>{explanation}</p>
            <div className="delta-row"><span>RANK CHANGE (L1)</span><strong>{delta.toFixed(5)}</strong></div>
          </div>
          <div className="insight-card selected-card">
            <div className="card-title"><Gauge size={16} /> SELECTED WEB PAGE</div>
            {selected === null ? <p className="muted">Select a node in the 3D graph to inspect it.</p> : <>
              <h3>Page {selected + 1}</h3>
              <div className="score-block"><span>PageRank score</span><strong>{ranks[selected].toFixed(6)}</strong></div>
              <div className="link-stats"><div><strong>{incoming.length}</strong><span>INCOMING</span></div><div><strong>{outgoing.length}</strong><span>OUTGOING</span></div></div>
              <div className="link-list"><span>LINKS TO</span><p>{outgoing.length ? outgoing.map((id) => `Page ${id + 1}`).join(" · ") : "No outgoing links"}</p></div>
            </>}
          </div>
          <div className="insight-card ranking-card">
            <div className="card-title">TOP-RANKED PAGES <span>LIVE</span></div>
            {ranked.slice(0, 5).map((item, index) => <button className={selected === item.id ? "rank-row active" : "rank-row"} key={item.id} onClick={() => setSelected(item.id)}>
              <span className="rank-index">{String(index + 1).padStart(2, "0")}</span><span className="rank-name">Page {item.id + 1}</span><strong>{item.score.toFixed(5)}</strong>
            </button>)}
          </div>
        </aside>
      </section>

      <section className="learning-strip">
        <div><span className="section-kicker">THE CORE IDEA</span><h2>Importance is passed through links.</h2></div>
        <p>A page gains importance when other important pages link to it. The damping factor models the chance that a user follows a link rather than jumping to another page.</p>
        <div className="formula">PR(A) = (1 − d) / N + d Σ <small>PR(Tᵢ) / C(Tᵢ)</small></div>
      </section>
      <footer><span>PageRank 3D Learning Lab</span><span>CLIENT-SIDE TEACHING SIMULATION · SYNTHETIC DATA</span></footer>
    </main>
  );
}
