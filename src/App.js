import React, { useCallback, useEffect, useMemo, useState } from "react";
import ReactFlow, {
  ReactFlowProvider,
  MiniMap,
  Controls,
  Background,
  useNodesState,
  useEdgesState,
  MarkerType,
  Handle,
  useReactFlow,
} from "reactflow";
import "reactflow/dist/style.css";

/* =========================
 *  Status & Style Config
 *  ========================= */
const STATUS = {
  ENERGIZED: "energized",
  READY: "ready",
  FAULTED: "faulted",
  UNFAULTED: "unfaulted",
};

const VOLTAGE = {
  KV138: "138kv",
  KV69: "69kv",
};

const nodeColors = {
  energized: "#ef4444", // red
  ready: "#10b981",     // green
  faulted: "#f59e0b",   // yellow
  unfaulted: "#6b7280", // gray
};

const edgeColors = {
  energized: "#ef4444",
  ready: "#10b981",
  faulted: "#f59e0b",
  unfaulted: "#6b7280",
};

const feederColors = nodeColors;
const strokeByVoltage = (voltage) => (voltage === VOLTAGE.KV138 ? 6 : 3);

/* =========================
 *  Seed Data (fallback if no save)
 *  ========================= */
const initialNodesRaw = [
  { id: "Bogue", label: "BOGUE", position: { x: 40, y: 40 }, status: STATUS.READY, feeders: [] },
  { id: "QueensDr", label: "QUEENS DR", position: { x: 200, y: 36 }, status: STATUS.UNFAULTED, feeders: [] },
  { id: "Paradise", label: "PARADISE", position: { x: 40, y: 160 }, status: STATUS.FAULTED, feeders: [] },
  { id: "Duncans", label: "DUNCANS", position: { x: 320, y: 160 }, status: STATUS.READY, feeders: [] },
  { id: "Bellevue", label: "BELLEVUE", position: { x: 520, y: 160 }, status: STATUS.UNFAULTED, feeders: [] },
  { id: "OldHarbour", label: "OLD HARBOUR", position: { x: 320, y: 260 }, status: STATUS.ENERGIZED, feeders: [] },
  { id: "Tredegar", label: "TREDEGAR", position: { x: 520, y: 240 }, status: STATUS.FAULTED, feeders: [] },
  { id: "Duhaney", label: "DUHANEY", position: { x: 760, y: 320 }, status: STATUS.ENERGIZED, feeders: [] },
  { id: "WkHse", label: "WKHSE", position: { x: 960, y: 320 }, status: STATUS.ENERGIZED, feeders: [] },
  { id: "Hope", label: "HOPE", position: { x: 1120, y: 320 }, status: STATUS.ENERGIZED, feeders: [] },
  { id: "GoodYr", label: "GOOD YR", position: { x: 1280, y: 320 }, status: STATUS.UNFAULTED, feeders: [] },
  { id: "Lyssons", label: "LYSSONS", position: { x: 1440, y: 320 }, status: STATUS.UNFAULTED, feeders: [] },
];

const initialEdgesRaw = []; // start clean

/* =========================
 *  Storage Helpers
 *  ========================= */
const STORAGE_KEY = "transmission-dashboard-v2";

function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveToStorage(nodes, edges) {
  const payload = {
    nodes: nodes.map(({ id, position, data }) => ({
      id,
      position,
      status: data?.status,
      feeders: data?.feeders ?? [],
      label: data?.label,
      drawingMode: !!data?.drawingMode,
    })),
    edges: edges.map(({ id, source, target, data, type, sourceHandle, targetHandle }) => ({
      id,
      source,
      target,
      sourceHandle,
      targetHandle,
      status: data?.status,
      voltage: data?.voltage,
      type,
      points: data?.points || [],
    })),
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

/* =========================
 *  Adapters
 *  ========================= */
function toFlowNode(n) {
  return {
    id: n.id,
    data: {
      label: n.label ?? n.id,
      status: n.status ?? STATUS.UNFAULTED,
      feeders: n.feeders ?? [],
      drawingMode: !!n.drawingMode,
    },
    position: n.position,
    type: "stationNode",
    draggable: true,
    selectable: true,
  };
}

function toFlowEdge(e) {
  const status = e.status ?? STATUS.UNFAULTED;
  const voltage = e.voltage ?? VOLTAGE.KV138;
  return {
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle,
    targetHandle: e.targetHandle,
    type: e.type || "straight",
    data: { status, voltage, points: Array.isArray(e.points) ? e.points : [] },
    animated: status === STATUS.FAULTED,
    style: { stroke: edgeColors[status], strokeWidth: strokeByVoltage(voltage) },
    markerEnd: { type: MarkerType.ArrowClosed, color: edgeColors[status] },
  };
}

/* =========================
 *  Station Node with 8 Ports (2 per side)
 *  ========================= */
const PORTS = [
  { id: "topA", pos: "top", style: { left: "28%", top: -4 } },
  { id: "topB", pos: "top", style: { left: "72%", top: -4 } },
  { id: "bottomA", pos: "bottom", style: { left: "28%", bottom: -4 } },
  { id: "bottomB", pos: "bottom", style: { left: "72%", bottom: -4 } },
  { id: "leftA", pos: "left", style: { top: "28%", left: -4 } },
  { id: "leftB", pos: "left", style: { top: "72%", left: -4 } },
  { id: "rightA", pos: "right", style: { top: "28%", right: -4 } },
  { id: "rightB", pos: "right", style: { top: "72%", right: -4 } },
];

const StationNode = ({ data }) => {
  const color = nodeColors[data.status] || nodeColors.unfaulted;
  const dimStyles = data.dimmed ? { filter: "grayscale(80%)", opacity: 0.35 } : {};
/*
  const renderFeeder = (f, index, nodeId) => {
  const fColor = feederColors[f.status] || feederColors.unfaulted;
  const { x = 100, y = 0, rotation = 0 } = f;

  return (
    <div
      key={f.id}
      className="feeder-item"
      style={{
        position: "absolute",
        left: x,
        top: y,
        transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
        cursor: "grab",
        zIndex: 9999,
      }}
      onMouseDown={(e) => startFeederDrag(e, nodeId, index)}
      onClick={(e) => e.stopPropagation()}
      title={`${f.label} (${f.status})`}
    >
      <div style={{ width: 28, height: 3, background: fColor, borderRadius: 2 }} />
      <div
        style={{
          width: 0,
          height: 0,
          borderLeft: "6px solid transparent",
          borderRight: "6px solid transparent",
          borderTop: `10px solid ${fColor}`,
          margin: "2px auto 0",
        }}
      />
      <div
        style={{
          background: "white",
          padding: "0px 4px",
          fontSize: 10,
          borderRadius: 4,
          marginTop: 4,
          transform: `rotate(${-rotation}deg)`,
          boxShadow: "0 1px 3px rgba(0,0,0,0.15)",
        }}
      >
        {f.label}
      </div>
    </div>
  );
};
*/

  return (
    <div
      className="bg-white/90 drop-shadow-md rounded-md border p-1 w-36 text-xs text-center transition-all duration-200 relative"
      style={dimStyles}
    >
      <div className="flex items-center justify-center gap-2">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="9" stroke={color} strokeWidth="2" fill={color + "22"} />
          <rect x="9" y="9" width="6" height="6" rx="1" fill="#fff" />
        </svg>
        <div className="font-semibold" style={{ color }}>
          {data.label}
        </div>
      </div>
      <div className="mt-1 text-[11px]">
        <span className="inline-block px-2 py-0.5 rounded-full text-white" style={{ background: color }}>
          {data.status?.toUpperCase?.()}
        </span>
      </div>



      {/* During Draw Mode we turn off pointer events on handles so node body receives click */}
      {PORTS.map((p) => (
        <Handle
          key={p.id}
          id={p.id}
          type="source"
          position={p.pos}
          style={{
            background: color,
            width: 8,
            height: 8,
            borderRadius: 8,
            pointerEvents: data.drawingMode ? "none" : "auto",
            ...p.style,
          }}
        />
      ))}
      {PORTS.map((p) => (
        <Handle
          key={p.id + "-t"}
          id={p.id + "-t"}
          type="target"
          position={p.pos}
          style={{
            background: color,
            width: 8,
            height: 8,
            borderRadius: 8,
            opacity: 0,
            pointerEvents: data.drawingMode ? "none" : "auto",
            ...p.style,
          }}
        />
      ))}
    </div>
  );
};

const nodeTypes = { stationNode: StationNode };

/* =========================
 *  Right-Angle Polyline (interactive)
 *  ========================= */
function RightAngleEdge({ id, sourceX, sourceY, targetX, targetY, data, style }) {
  const rf = useReactFlow();
  const [dragIndex, setDragIndex] = useState(null);
  const points = data?.points || [];
  const all = [{ x: sourceX, y: sourceY }, ...points, { x: targetX, y: targetY }];

  const d = all.reduce((acc, p, i, arr) => {
    if (i === 0) return `M ${p.x} ${p.y}`;
    const prev = arr[i - 1];
    const corner = { x: p.x, y: prev.y }; // 90° turn: H then V
    return acc + ` L ${corner.x} ${corner.y} L ${p.x} ${p.y}`;
  }, "");

  const onDoubleClick = (evt) => {
    const pt = rf.project({ x: evt.clientX, y: evt.clientY });
    rf.setEdges((es) =>
      es.map((e) => (e.id === id ? { ...e, data: { ...e.data, points: [...(e.data.points || []), pt] } } : e))
    );
  };

  const onMouseMove = useCallback(
    (evt) => {
      if (dragIndex == null) return;
      const pt = rf.project({ x: evt.clientX, y: evt.clientY });
      rf.setEdges((es) =>
        es.map((e) => {
          if (e.id !== id) return e;
          const next = [...(e.data.points || [])];
          next[dragIndex] = pt;
          return { ...e, data: { ...e.data, points: next } };
        })
      );
    },
    [dragIndex, id, rf]
  );

  useEffect(() => {
    const up = () => setDragIndex(null);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", up);
    };
  }, [onMouseMove]);

  return (
    <g>
      <path d={d} style={{ ...style, fill: "none", cursor: "pointer" }} strokeLinecap="round" onDoubleClick={onDoubleClick} />
      {(data?.points || []).map((p, idx) => (
        <circle
          key={idx}
          cx={p.x}
          cy={p.y}
          r={7}
          stroke="#333"
          fill="#fff"
          onMouseDown={() => setDragIndex(idx)}
          style={{ cursor: "grab" }}
        />
      ))}
    </g>
  );
}

function StraightEdge({ sourceX, sourceY, targetX, targetY, style }) {
  const d = `M ${sourceX} ${sourceY} L ${targetX} ${targetY}`;
  return (
    <g>
      <path d={d} style={{ ...style, fill: "none" }} strokeLinecap="round" />
    </g>
  );
}

const edgeTypes = { rightAngle: RightAngleEdge, straight: StraightEdge };

/* =========================
 *  Helpers: choose ports / dual circuits
 *  ========================= */
function chooseSide(from, to) {
  const dx = to.position.x - from.position.x;
  const dy = to.position.y - from.position.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? { fromSide: "right", toSide: "left" } : { fromSide: "left", toSide: "right" };
  } else {
    return dy >= 0 ? { fromSide: "bottom", toSide: "top" } : { fromSide: "top", toSide: "bottom" };
  }
}

/* IMPORTANT: make handles match your ids (`leftA` for source, `leftA-t` for target) */
function nextPortsForPair(edges, sourceId, targetId, fromSide, toSide) {
  const alreadyHasA = edges.some((e) => {
    const between =
      (e.source === sourceId && e.target === targetId) ||
      (e.source === targetId && e.target === sourceId);
    if (!between) return false;
    const src = (e.source === sourceId ? e.sourceHandle : e.targetHandle) || "";
    return src.includes(fromSide) && src.endsWith("A");
  });

  const slot = alreadyHasA ? "B" : "A";

  return {
    sourceHandle: `${fromSide}${slot}`,      // e.g., "rightA"
    targetHandle: `${toSide}${slot}-t`,      // e.g., "leftA-t"  <-- FIXED
  };
}

/* =========================
 *  Inner App
 *  ========================= */
function InnerApp() {
 
 const rf = useReactFlow();


  // Build initial graph from storage, then add seeds if missing
  const { initialNodes, initialEdges } = useMemo(() => {
    const saved = loadFromStorage();
    let nodes = [];
    let edges = [];

    if (saved?.nodes?.length) nodes = saved.nodes.map(toFlowNode);
    if (saved?.edges?.length) edges = saved.edges.map(toFlowEdge);

    const existingNodeIds = new Set(nodes.map((n) => n.id));
    const existingEdgeIds = new Set(edges.map((e) => e.id));

    const seedNodesToAdd = initialNodesRaw.filter((n) => !existingNodeIds.has(n.id)).map(toFlowNode);
    const seedEdgesToAdd = initialEdgesRaw.filter((e) => !existingEdgeIds.has(e.id)).map(toFlowEdge);

    return {
      initialNodes: nodes.length ? [...nodes, ...seedNodesToAdd] : initialNodesRaw.map(toFlowNode),
      initialEdges: edges.length ? [...edges, ...seedEdgesToAdd] : initialEdgesRaw.map(toFlowEdge),
    };
  }, []);

  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);

  const [filter, setFilter] = useState("");
  const [selectedId, setSelectedId] = useState(null);

  // Draw Mode state
  const [drawingMode, setDrawingMode] = useState(false);
  const [drawingType, setDrawingType] = useState("rightAngle"); // 'straight' | 'rightAngle'
  const [drawingVoltage, setDrawingVoltage] = useState(VOLTAGE.KV138);
  const [drawingStatus, setDrawingStatus] = useState(STATUS.UNFAULTED);
  const [startNodeId, setStartNodeId] = useState(null);
  const [drawingPoints, setDrawingPoints] = useState([]); // manual bends

  // Sidebar docking
  const [dockSide, setDockSide] = useState("right"); // 'left' | 'right'
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Collapsible sections
  const [openDraw, setOpenDraw] = useState(true);
  const [openSubs, setOpenSubs] = useState(true);
  const [openLines, setOpenLines] = useState(true);

  // Feeder editor
  const [feederLabel, setFeederLabel] = useState("FEEDER");
  const [feederStatus, setFeederStatus] = useState(STATUS.UNFAULTED);

  /* Filtering with DIM */
  const { dimmedNodes, dimmedEdges } = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) {
      return {
        dimmedNodes: nodes.map((n) => ({ ...n, data: { ...n.data, dimmed: false } })),
        dimmedEdges: edges.map((e) => ({ ...e, style: { ...e.style, opacity: 1, filter: "none" } })),
      };
    }
    const matchingIds = new Set(nodes.filter((n) => String(n.data?.label ?? "").toLowerCase().includes(q)).map((n) => n.id));
    const nextNodes = nodes.map((n) => ({ ...n, data: { ...n.data, dimmed: !matchingIds.has(n.id) } }));
    const nextEdges = edges.map((e) => {
      const connected = matchingIds.has(e.source) || matchingIds.has(e.target);
      return { ...e, style: { ...e.style, opacity: connected ? 1 : 0.25, filter: connected ? "none" : "grayscale(100%)" } };
    });
    return { dimmedNodes: nextNodes, dimmedEdges: nextEdges };
  }, [filter, nodes, edges]);

  /* Persist (debounced) */
  useEffect(() => {
    const t = setTimeout(() => saveToStorage(nodes, edges), 400);
    return () => clearTimeout(t);
  }, [nodes, edges]);

  /* When drawingMode toggles, update nodes so handles ignore clicks */
  useEffect(() => {
    setNodes((ns) => ns.map((n) => ({ ...n, data: { ...n.data, drawingMode } })));
  }, [drawingMode, setNodes]);

  /* Updates */
  const updateNodeStatus = useCallback((id, s) => {
    setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, data: { ...n.data, status: s } } : n)));
  }, [setNodes]);

  const updateEdgeStatus = useCallback((edgeId, s) => {
    setEdges((es) => es.map((e) =>
      e.id === edgeId
        ? { ...e, data: { ...e.data, status: s }, style: { ...e.style, stroke: edgeColors[s] }, animated: s === STATUS.FAULTED,
            markerEnd: { type: MarkerType.ArrowClosed, color: edgeColors[s] } }
        : e
    ));
  }, [setEdges]);

  const updateEdgeVoltage = useCallback((edgeId, v) => {
    setEdges((es) => es.map((e) =>
      e.id === edgeId
        ? { ...e, data: { ...e.data, voltage: v }, style: { ...e.style, strokeWidth: strokeByVoltage(v) } }
        : e
    ));
  }, [setEdges]);
/* === FEEDER HELPERS: AUTO-SPACE 360° === */
const recalcFeederAngles = (feeders) => {
  const count = feeders.length;
  if (count === 0) return feeders;
  return feeders.map((f, i) => ({
    ...f,
    angle: (360 / count) * i
  }));
};

// === UPDATED FEEDER: MANUAL POSITION + ROTATION ===
const addFeeder = (nodeId) => {
  const node = nodes.find(n => n.id === nodeId);
  const pt = rf.project({ x: node.position.x + 80, y: node.position.y });
  
  setNodes((ns) =>
    ns.map((n) =>
      n.id !== nodeId
        ? n
        : {
            ...n,
            data: {
              ...n.data,
              feeders: [
                ...(n.data.feeders || []),
                {
                  id: `FD-${Date.now()}`,
                  label: "FD",
                  status: STATUS.UNFAULTED,
                  x: pt.x,
                  y: pt.y,
                  rotation: 0,
                }
              ]
            }
          }
    )
  );
};

const updateFeeder = (nodeId, index, patch) => {
  setNodes((ns) =>
    ns.map((n) =>
      n.id !== nodeId
        ? n
        : {
            ...n,
            data: {
              ...n.data,
              feeders: n.data.feeders.map((fd, i) =>
                i === index ? { ...fd, ...patch } : fd
              )
            }
          }
    )
  );
};
// === Feeder Drag State ===
const [draggedFeeder, setDraggedFeeder] = useState(null);

const startFeederDrag = (e, nodeId, index) => {
  e.stopPropagation();
  setDraggedFeeder({
    nodeId,
    index,
    offsetX: e.clientX,
    offsetY: e.clientY,
  });
};

const onMouseMoveFeeder = useCallback((e) => {
  if (!draggedFeeder) return;

  const { nodeId, index, offsetX, offsetY } = draggedFeeder;
  const dx = e.clientX - offsetX;
  const dy = e.clientY - offsetY;

  setDraggedFeeder({
    ...draggedFeeder,
    offsetX: e.clientX,
    offsetY: e.clientY
  });

const p = rf.project({ x: e.clientX, y: e.clientY });

updateFeeder(nodeId, index, {
  x: p.x,
  y: p.y,
});
}, [draggedFeeder, updateFeeder]);

useEffect(() => {
  const stop = () => setDraggedFeeder(null);
  window.addEventListener("mouseup", stop);
  window.addEventListener("mousemove", onMouseMoveFeeder);
  return () => {
    window.removeEventListener("mouseup", stop);
    window.removeEventListener("mousemove", onMouseMoveFeeder);
  };
}, [onMouseMoveFeeder]);


const removeFeeder = (nodeId, index) => {
  setNodes((ns) =>
    ns.map((n) =>
      n.id !== nodeId
        ? n
        : {
            ...n,
            data: {
              ...n.data,
              feeders: recalcFeederAngles(
                n.data.feeders.filter((_, i) => i !== index)
              )
            }
          }
    )
  );
};

  const toggleFaultEdge = useCallback((edgeId) => {
    setEdges((es) => es.map((e) => {
      if (e.id !== edgeId) return e;
      const next = e.data?.status === STATUS.FAULTED ? STATUS.UNFAULTED : STATUS.FAULTED;
      return { ...e, data: { ...e.data, status: next }, style: { ...e.style, stroke: edgeColors[next] },
        animated: next === STATUS.FAULTED, markerEnd: { type: MarkerType.ArrowClosed, color: edgeColors[next] } };
    }));
  }, [setEdges]);

  const removeEdgeById = useCallback((edgeId) => {
    setEdges((es) => es.filter((e) => e.id !== edgeId));
    if (selectedId === edgeId) setSelectedId(null);
  }, [setEdges, selectedId]);

  const addSubstation = () => {
    const id = `SUB-${Date.now().toString().slice(-6)}`;
    const label = prompt("New substation name?", id) || id;
    setNodes((ns) => [...ns, toFlowNode({ id, label, status: STATUS.READY, feeders: [], position: { x: 200, y: 200 } })]);
  };

  /* Drawing: node → canvas bends → node (manual bend placement) */
  const createEdgeBetween = useCallback((aId, bId) => {
    if (!aId || !bId || aId === bId) return;
    const a = nodes.find((n) => n.id === aId);
    const b = nodes.find((n) => n.id === bId);
    if (!a || !b) return;

    const { fromSide, toSide } = chooseSide(a, b);
    const { sourceHandle, targetHandle } = nextPortsForPair(edges, aId, bId, fromSide, toSide);

    const id = `e-${aId}-${bId}-${Date.now()}`;
    setEdges((es) => [
      ...es,
      {
        id,
        source: aId,
        target: bId,
        sourceHandle,
        targetHandle,
        type: drawingType,
        data: {
          status: drawingStatus,
          voltage: drawingVoltage,
          points: drawingType === "rightAngle" ? drawingPoints : [],
        },
        style: { stroke: edgeColors[drawingStatus], strokeWidth: strokeByVoltage(drawingVoltage) },
        markerEnd: { type: MarkerType.ArrowClosed, color: edgeColors[drawingStatus] },
        animated: drawingStatus === STATUS.FAULTED,
      },
    ]);
    setStartNodeId(null);
    setDrawingPoints([]);
  }, [nodes, edges, drawingType, drawingStatus, drawingVoltage, drawingPoints, setEdges]);

  const handleNodeClick = useCallback((event, node) => {
  const isHandle = event?.target?.classList?.contains?.("react-flow__handle");

  if (isHandle) {
    // Prevent handle clicks from blocking normal node selection
    event.stopPropagation();
  }

  if (!drawingMode) {
    // Normal mode = select node only
    setSelectedId(node.id);
    return;
  }

  // DRAWING MODE
  if (!startNodeId) {
    // Start drawing from this node
    setStartNodeId(node.id);
    setSelectedId(node.id);
    setDrawingPoints([]);
  } else if (node.id !== startNodeId) {
    // Finish line at second node
    createEdgeBetween(startNodeId, node.id);
    setSelectedId(null);
  }
}, [drawingMode, startNodeId, createEdgeBetween]);


  // While drawing and after first node chosen, clicks on the pane add bend points
  const onPaneClick = useCallback((evt) => {
    if (!drawingMode || !startNodeId) return;
    const pt = rf.project({ x: evt.clientX, y: evt.clientY });
    setDrawingPoints((ps) => [...ps, pt]);
  }, [drawingMode, startNodeId, rf]);


  // Zoom helpers
  const zoomToNode = useCallback((nodeId) => {
    const n = nodes.find((x) => x.id === nodeId);
    if (!n) return;
    rf.setCenter(n.position.x, n.position.y, { zoom: 1.5, duration: 400 });
    setSelectedId(nodeId);
  }, [nodes, rf]);

  const zoomToEdgeMidpoint = useCallback((edge) => {
    const s = nodes.find((n) => n.id === edge.source);
    const t = nodes.find((n) => n.id === edge.target);
    if (!s || !t) return;
    const mx = (s.position.x + t.position.x) / 2;
    const my = (s.position.y + t.position.y) / 2;
    rf.setCenter(mx, my, { zoom: 1.4, duration: 400 });
    setSelectedId(edge.id);
  }, [nodes, rf]);

  const selectedNode = nodes.find((n) => n.id === selectedId);

  // Keyboard delete (node or edge) + remove edges when node deleted
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Delete" || e.key === "Backspace") {
        setEdges((es) => es.filter((edge) => edge.id !== selectedId));
        setNodes((ns) => ns.filter((n) => n.id !== selectedId));
        setEdges((es) => es.filter((e) => e.source !== selectedId && e.target !== selectedId));
        setSelectedId(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedId, setNodes, setEdges]);

  const edgeTypesMemo = useMemo(() => edgeTypes, []);

  // Sidebar rendering (dockable)
  const renderSidebar = (
    <aside
      className="border-l bg-white p-3 flex flex-col gap-3"
      style={{
        width: sidebarCollapsed ? 0 : 360,
        overflow: "hidden auto",
        transition: "width 180ms ease",
        borderLeft: dockSide === "right" ? "1px solid #e5e7eb" : "none",
        borderRight: dockSide === "left" ? "1px solid #e5e7eb" : "none",
      }}
    >
      {/* Dock / Collapse controls */}
      <div className="flex items-center justify-between">
        <div className="font-semibold">Transmission Control</div>
        <div className="flex items-center gap-2">
          <button
            className="px-2 py-1 border rounded"
            onClick={() => setDockSide((s) => (s === "right" ? "left" : "right"))}
            title="Dock Left/Right"
          >
            {dockSide === "right" ? "⟵ Dock Left" : "Dock Right ⟶"}
          </button>
          <button
            className="px-2 py-1 border rounded"
            onClick={() => setSidebarCollapsed((c) => !c)}
            title="Collapse/Expand"
          >
            {sidebarCollapsed ? "Expand" : "Collapse"}
          </button>
        </div>
      </div>

      {/* Drawing Tools */}
      <section>
        <button
          className="w-full text-left font-medium px-2 py-1 rounded bg-gray-100"
          onClick={() => setOpenDraw((o) => !o)}
        >
          {openDraw ? "▼" : "►"} Drawing Tools
        </button>
        {openDraw && (
          <div className="mt-2 flex flex-col gap-2">
            <div className="flex gap-2 items-center flex-wrap">
              <button
                onClick={() => { setDrawingMode((d) => !d); setStartNodeId(null); setDrawingPoints([]); }}
                className={`px-3 py-2 ${drawingMode ? "bg-red-500 text-white" : "bg-sky-600 text-white"} rounded`}
              >
                {drawingMode ? "Exit Draw" : "Draw Line"}
              </button>
              <select value={drawingType} onChange={(e) => setDrawingType(e.target.value)} className="border rounded p-1 text-sm">
                <option value="straight">Straight</option>
                <option value="rightAngle">90° (editable)</option>
              </select>
              <select value={drawingVoltage} onChange={(e) => setDrawingVoltage(e.target.value)} className="border rounded p-1 text-sm">
                {Object.values(VOLTAGE).map((v) => <option key={v} value={v}>{v.toUpperCase()}</option>)}
              </select>
              <select value={drawingStatus} onChange={(e) => setDrawingStatus(e.target.value)} className="border rounded p-1 text-sm">
                {Object.values(STATUS).map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="text-xs text-gray-600">
              Draw: Click a node → click canvas to add bends → click another node to finish.
              <br />90° lines: double-click to add bends; drag white circles to reshape.
            </div>
            <div className="flex gap-2">
              <button onClick={addSubstation} className="px-3 py-2 bg-emerald-600 text-white rounded">+ Substation</button>
              <button onClick={() => saveToStorage(nodes, edges)} className="px-3 py-2 bg-sky-600 text-white rounded">Save</button>
              <button onClick={() => { localStorage.removeItem(STORAGE_KEY); window.location.reload(); }} className="px-3 py-2 border rounded">Reset</button>
            </div>
            <div>
              <label className="block text-sm font-medium">Search substation</label>
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Search by name"
                className="mt-1 w-full border rounded-md p-2"
              />
            </div>
          </div>
        )}
      </section>

     {/* Substations */}
<section>
  <button
    className="w-full text-left font-medium px-2 py-1 rounded bg-gray-100"
    onClick={() => setOpenSubs((o) => !o)}
  >
    {openSubs ? "▼" : "►"} Substations
  </button>

  {openSubs && (
    <div className="mt-2 space-y-3">
      {nodes.map((node) => (
        <div
          key={node.id}
          className={`p-3 border rounded-md ${
            selectedId === node.id ? "ring-2 ring-sky-500" : ""
          }`}
          onClick={() => !drawingMode && zoomToNode(node.id)}
          title="Click to zoom"
        >
          {/* Header: name + status + Add Feeder */}
          <div className="flex items-center justify-between">
            <div>
              <div className="font-semibold text-sm">{node.data.label}</div>
              <div className="text-xs text-gray-500">{node.id}</div>
            </div>

            <div
              className="flex items-center gap-2"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Status dropdown */}
              <select
                value={node.data.status}
                onChange={(e) => updateNodeStatus(node.id, e.target.value)}
                className="border rounded p-1 text-xs"
              >
                {Object.values(STATUS).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              {/* Add Feeder */}
              <button
                className="px-2 py-1 rounded bg-emerald-600 text-white text-xs"
                onClick={(e) => {
                  e.stopPropagation();
                  addFeeder(node.id);
                }}
              >
                + Feeder
              </button>
            </div>
          </div>

          {/* Feeders List */}
          {Array.isArray(node.data.feeders) &&
            node.data.feeders.length > 0 && (
              <div
                className="mt-2 space-y-2"
                onClick={(e) => e.stopPropagation()}
              >
               {node.data.feeders.map((fd, index) => (
                  <div
                    key={fd.id}
                    className="p-2 border rounded bg-gray-50 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      {/* Label Input */}
                      <input
                        className="border rounded p-1 w-24"
                        value={fd.label}
                        onChange={(e) =>
                          updateFeeder(node.id, index, { label: e.target.value })
                        }
                      />

                      {/* Status Dropdown */}
                      <select
                        value={fd.status}
                        onChange={(e) =>
                          updateFeeder(node.id, index, {
                            status: e.target.value,
                          })
                        }
                        className="border rounded p-1"
                      >
                        {Object.values(STATUS).map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>

                      {/* Remove */}
                      <button
                        className="px-2 py-1 rounded border border-red-500 text-red-600"
                        onClick={() => removeFeeder(node.id, index)}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
        </div>
      ))}
    </div>
  )}
</section>


      {/* Transmission Lines */}
      <section>
        <button
          className="w-full text-left font-medium px-2 py-1 rounded bg-gray-100"
          onClick={() => setOpenLines((o) => !o)}
        >
          {openLines ? "▼" : "►"} Transmission Lines
        </button>
        {openLines && (
          <div className="mt-2 space-y-2">
            {edges.map((edge) => (
              <div
                key={edge.id}
                className={`p-2 border rounded flex items-center justify-between ${selectedId === edge.id ? "ring-2 ring-sky-500" : ""}`}
                onClick={() => !drawingMode && zoomToEdgeMidpoint(edge)}
                title="Click to zoom to line midpoint"
              >
                <div>
                  <div className="font-medium">{edge.id}</div>
                  <div className="text-xs text-gray-500">
                    {edge.source}{edge.sourceHandle ? `.${edge.sourceHandle}` : ""} → {edge.target}{edge.targetHandle ? `.${edge.targetHandle}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                  <select
                    value={edge.data.status}
                    onChange={(e) => updateEdgeStatus(edge.id, e.target.value)}
                    className="border rounded p-1 text-sm"
                  >
                    {Object.values(STATUS).map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <select
                    value={edge.data.voltage}
                    onChange={(e) => updateEdgeVoltage(edge.id, e.target.value)}
                    className="border rounded p-1 text-sm"
                  >
                    {Object.values(VOLTAGE).map((v) => <option key={v} value={v}>{v.toUpperCase()}</option>)}
                  </select>
                  <button onClick={() => toggleFaultEdge(edge.id)} className="px-2 py-1 rounded border">
                    Toggle Fault
                  </button>
                  <button
                    onClick={() => removeEdgeById(edge.id)}
                    className="px-2 py-1 rounded border text-red-600"
                    title="Delete line"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="text-xs text-gray-500 pb-2">
        Tip: In Draw Mode, node handles are disabled so body clicks start/finish lines. Use Delete key to remove a selected node/edge.
      </div>
    </aside>
  );

  const collapsedTab = (
    <button
      onClick={() => setSidebarCollapsed(false)}
      className="absolute top-4 z-10 bg-white border rounded px-2 py-1 shadow"
      style={dockSide === "right" ? { right: 6 } : { left: 6 }}
      title="Expand panel"
    >
      {dockSide === "right" ? "◀ Panel" : "Panel ▶"}
    </button>
  );

  return (
    <div className="h-screen w-screen flex bg-gray-50" style={{ position: "relative" }}>
      {dockSide === "left" && (sidebarCollapsed ? collapsedTab : renderSidebar)}

      <div className="flex-1 relative">
        <ReactFlow
          nodes={dimmedNodes}
          edges={dimmedEdges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={() => {}}
          connectOnClick={drawingMode}
          nodesConnectable={drawingMode}
          nodesDraggable={!drawingMode}
          elementsSelectable={!drawingMode}
          panOnDrag={!drawingMode}
          zoomOnPinch={!drawingMode}
          zoomOnScroll={!drawingMode}
          zoomOnDoubleClick={!drawingMode}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypesMemo}
          fitView
          proOptions={{ hideAttribution: true }}
          onNodeClick={handleNodeClick}
          onEdgeClick={!drawingMode ? ((_, e) => setSelectedId(e.id)) : undefined}
          onPaneClick={onPaneClick}
        >
          
          {/* ✅ Feeder objects rendered inside canvas */}
{nodes.map(node =>
  node.data.feeders?.map((f, i) => {
    const pt = rf.project({ x: f.x, y: f.y });

    return (
      <div
        key={f.id}
        style={{
          position: "absolute",
          left: pt.x,
          top: pt.y,
          transform: `translate(-50%, -50%) rotate(${f.rotation || 0}deg)`,
          cursor: "grab",
          zIndex: 999,
        }}
        onMouseDown={(e) => startFeederDrag(e, node.id, i)}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Feeder Graphic */}
        <div style={{ width: 28, height: 3, background: feederColors[f.status], borderRadius: 2 }} />
        <div style={{
          width: 0,
          height: 0,
          borderLeft: "6px solid transparent",
          borderRight: "6px solid transparent",
          borderTop: `10px solid ${feederColors[f.status]}`,
          margin: "2px auto 0"
        }} />
        <div style={{
          background: "#fff",
          padding: "0px 4px",
          fontSize: 10,
          borderRadius: 4,
          marginTop: 4,
          boxShadow: "0 1px 3px rgba(0,0,0,0.15)",
          transform: `rotate(${-(f.rotation || 0)}deg)`,
        }}>{f.label}</div>
      </div>
    );
  })
)}

          <MiniMap nodeColor={(n) => nodeColors[n.data?.status] || "#ccc"} nodeStrokeWidth={2} />
          <Controls />
          <Background gap={16} />
        </ReactFlow>

        {/* Legend */}
        <div className="absolute right-6 top-6 bg-white/95 p-3 rounded-md drop-shadow-md w-60">
          <h4 className="font-semibold mb-2">Legend</h4>
          <div className="flex flex-col gap-2 text-sm">
            <div className="flex items-center gap-2"><span className="w-4 h-4 rounded-full" style={{ background: nodeColors.energized }}></span> Energized</div>
            <div className="flex items-center gap-2"><span className="w-4 h-4 rounded-full" style={{ background: nodeColors.ready }}></span> Ready</div>
            <div className="flex items-center gap-2"><span className="w-4 h-4 rounded-full" style={{ background: nodeColors.faulted }}></span> Faulted</div>
            <div className="flex items-center gap-2"><span className="w-4 h-4 rounded-full" style={{ background: nodeColors.unfaulted }}></span> Unfaulted</div>
            <div className="mt-2 text-xs text-gray-600">Line width: 138kV thicker, 69kV thinner</div>
          </div>
        </div>

        {drawingMode && startNodeId && (
          <div className="absolute left-4 bottom-4 bg-white/95 px-3 py-2 rounded shadow text-xs">
            Click to add bends. Click another substation to finish.
          </div>
        )}
      </div>

      {dockSide === "right" && (sidebarCollapsed ? collapsedTab : renderSidebar)}
    </div>
  );
}

/* =========================
 *  Export with Provider
 *  ========================= */
export default function App() {
  return (
    <ReactFlowProvider>
      <InnerApp />
    </ReactFlowProvider>
  );
}
