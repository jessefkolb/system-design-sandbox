import React, { useEffect, useMemo, useState } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  Handle,
  Position,
  MarkerType,
} from '@xyflow/react';
import {
  Globe,
  ShieldCheck,
  Network,
  Server,
  Zap,
  Database,
  Mail,
  Cog,
  AlertTriangle,
  Loader2,
  X,
} from 'lucide-react';

const ICONS = {
  client: Globe,
  cdn: ShieldCheck,
  lb: Network,
  'api-1': Server,
  'api-2': Server,
  'api-3': Server,
  redis: Zap,
  postgres: Database,
  rabbitmq: Mail,
  worker: Cog,
};

const TRACE_COLORS = {
  emerald: {
    ring: 'ring-2 ring-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.45)] border-emerald-400',
    stroke: '#10b981',
  },
  amber: {
    ring: 'ring-2 ring-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.45)] border-amber-400',
    stroke: '#f59e0b',
  },
  red: {
    ring: 'ring-2 ring-red-500 shadow-[0_0_20px_rgba(239,68,68,0.5)] border-red-500',
    stroke: '#ef4444',
  },
  purple: {
    ring: 'ring-2 ring-purple-400 shadow-[0_0_20px_rgba(168,85,247,0.45)] border-purple-400',
    stroke: '#a855f7',
  },
  cyan: {
    ring: 'ring-2 ring-cyan-400 shadow-[0_0_22px_rgba(34,211,238,0.55)] border-cyan-400',
    stroke: '#22d3ee',
  },
};

const SEGMENT_COLORS = {
  client: 'bg-cyan-400',
  edge: 'bg-sky-400',
  redis: 'bg-emerald-400',
  postgres: 'bg-rose-500',
  rabbitmq: 'bg-purple-400',
};

function getNodeStatusMeta(id, status, apolloStats) {
  if (id === 'client') {
    const count = apolloStats?.snapshot?.itemCount ?? 0;
    return {
      dot: count > 0 ? 'bg-cyan-400' : 'bg-sky-400',
      pill: `Apollo: ${count} cached`,
      pillTone:
        count > 0
          ? 'text-cyan-200 bg-cyan-950/70 border border-cyan-700/70'
          : 'text-sky-300 bg-sky-950/70 border border-sky-800/60',
    };
  }

  if (!status) {
    return { dot: 'bg-slate-500', pill: 'Connecting...', pillTone: 'text-slate-400 bg-slate-800' };
  }

  if (id === 'cdn') {
    const ok = status.cdn?.healthy;
    return {
      dot: ok ? 'bg-emerald-400' : 'bg-red-500',
      pill: ok ? '5 req/s • TTL 10s' : 'Offline',
      pillTone: ok ? 'text-emerald-300 bg-emerald-950/60 border border-emerald-800/50' : 'text-red-300 bg-red-950/70',
    };
  }

  if (id === 'lb') {
    const ok = status.lb?.healthy;
    return {
      dot: ok ? 'bg-emerald-400' : 'bg-red-500',
      pill: ok ? 'Round-Robin • :80' : 'Offline',
      pillTone: ok ? 'text-emerald-300 bg-emerald-950/60 border border-emerald-800/50' : 'text-red-300 bg-red-950/70',
    };
  }

  if (id.startsWith('api-')) {
    const node = status.apis?.[id];
    if (!node) return { dot: 'bg-slate-500', pill: 'Unknown', pillTone: 'text-slate-400 bg-slate-800' };
    if (!node.healthy) {
      return {
        dot: 'bg-red-500 animate-pulse',
        pill: 'DOWN (503)',
        pillTone: 'text-red-200 bg-red-950 border border-red-700 font-semibold',
      };
    }
    const latency = node.chaos?.dbLatencyMs || 0;
    const reqs = node.stats?.requests || 0;
    if (latency > 0) {
      return {
        dot: 'bg-amber-400',
        pill: `+${latency}ms DB • ${reqs} req`,
        pillTone: 'text-amber-200 bg-amber-950/70 border border-amber-700/60',
      };
    }
    return {
      dot: 'bg-emerald-400',
      pill: `${reqs} req • ${node.stats?.cacheHits || 0} hit`,
      pillTone: 'text-slate-200 bg-slate-800/90 border border-slate-700',
    };
  }

  if (id === 'redis') {
    const r = status.redis;
    if (!r?.healthy) return { dot: 'bg-red-500', pill: 'Offline', pillTone: 'text-red-300 bg-red-950' };
    const total = (r.hits || 0) + (r.misses || 0);
    const rate = total > 0 ? Math.round((r.hits / total) * 100) : 0;
    return {
      dot: 'bg-emerald-400',
      pill: `${r.keys} keys • ${rate}% hit`,
      pillTone: 'text-rose-200 bg-rose-950/60 border border-rose-800/50',
    };
  }

  if (id === 'postgres') {
    const p = status.postgres;
    if (!p?.healthy) return { dot: 'bg-red-500', pill: 'Offline', pillTone: 'text-red-300 bg-red-950' };
    return {
      dot: 'bg-emerald-400',
      pill: `${p.itemCount} items • ${p.completedJobs} done`,
      pillTone: 'text-blue-200 bg-blue-950/60 border border-blue-800/50',
    };
  }

  if (id === 'rabbitmq') {
    const q = status.rabbitmq;
    if (!q?.healthy) return { dot: 'bg-red-500', pill: 'Offline', pillTone: 'text-red-300 bg-red-950' };
    const depth = (q.messagesReady || 0) + (q.messagesUnacked || 0);
    return {
      dot: depth > 0 ? 'bg-amber-400 animate-pulse' : 'bg-emerald-400',
      pill: `Queue: ${depth} ready`,
      pillTone:
        depth > 0
          ? 'text-amber-200 bg-amber-950/80 border border-amber-600/70 font-semibold'
          : 'text-orange-200 bg-orange-950/50 border border-orange-800/50',
    };
  }

  if (id === 'worker') {
    const w = status.worker;
    if (!w?.healthy) return { dot: 'bg-red-500', pill: 'Offline', pillTone: 'text-red-300 bg-red-950' };
    if (w.paused) {
      return {
        dot: 'bg-amber-400 animate-pulse',
        pill: `PAUSED • ${w.stats?.processed || 0} done`,
        pillTone: 'text-amber-200 bg-amber-950 border border-amber-700 font-semibold',
      };
    }
    if ((w.stats?.active || 0) > 0) {
      return {
        dot: 'bg-purple-400 animate-ping',
        pill: `WORKING • ${w.stats?.processed || 0} done`,
        pillTone: 'text-purple-200 bg-purple-950 border border-purple-700',
      };
    }
    return {
      dot: 'bg-emerald-400',
      pill: `IDLE • ${w.stats?.processed || 0} done`,
      pillTone: 'text-slate-200 bg-slate-800 border border-slate-700',
    };
  }

  return { dot: 'bg-slate-400', pill: 'OK', pillTone: 'text-slate-300 bg-slate-800' };
}

function SystemNode({ data }) {
  const { id, title, subtitle, selected, status, apolloStats, activeColor, isTraceActive, isTutorialTarget } = data;
  const Icon = ICONS[id] || Server;
  const meta = getNodeStatusMeta(id, status, apolloStats);
  const traceStyle = isTraceActive && activeColor ? TRACE_COLORS[activeColor]?.ring : '';

  return (
    <div
      className={`relative w-[216px] rounded-xl bg-slate-900/95 px-3.5 py-3 border transition-all duration-200 cursor-pointer select-none ${
        isTutorialTarget
          ? 'border-sky-400 ring-2 ring-sky-400 ring-offset-2 ring-offset-slate-950 shadow-[0_0_24px_rgba(56,189,248,0.45)]'
          : traceStyle
          ? traceStyle
          : selected
          ? 'border-sky-400 ring-2 ring-sky-400/40 shadow-lg'
          : 'border-slate-700/80 hover:border-slate-500 shadow-md'
      }`}
    >
      {isTutorialTarget && (
        <span className="absolute -top-2.5 -right-2 px-2 py-0.5 rounded-full bg-sky-400 text-slate-950 text-[11px] font-bold uppercase tracking-wider shadow animate-bounce">
          Click
        </span>
      )}

      <Handle id="left" type="target" position={Position.Left} className="!bg-slate-500 !w-2.5 !h-2.5 !border-0" />
      <Handle id="top" type="source" position={Position.Top} className="!bg-slate-500 !w-2.5 !h-2.5 !border-0" />
      <Handle id="bottom" type="target" position={Position.Bottom} className="!bg-slate-500 !w-2.5 !h-2.5 !border-0" />

      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-sky-400 shrink-0">
            <Icon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[15px] font-bold text-slate-100 truncate leading-tight">{title}</div>
            <div className="text-xs text-slate-400 truncate mt-0.5">{subtitle}</div>
          </div>
        </div>
        <span className={`w-3 h-3 rounded-full shrink-0 ${meta.dot}`} />
      </div>

      <div className={`text-xs font-medium px-2.5 py-1 rounded-md truncate text-center ${meta.pillTone}`}>
        {meta.pill}
      </div>

      <Handle id="right" type="source" position={Position.Right} className="!bg-slate-500 !w-2.5 !h-2.5 !border-0" />
    </div>
  );
}

const nodeTypes = { systemNode: SystemNode };

const BASE_NODES = [
  { id: 'client', position: { x: 15, y: 205 }, data: { title: 'Browser Client', subtitle: 'React UI • :3000' } },
  { id: 'cdn', position: { x: 290, y: 205 }, data: { title: 'CDN / Edge', subtitle: 'Nginx Cache • :8080' } },
  { id: 'lb', position: { x: 565, y: 205 }, data: { title: 'Load Balancer', subtitle: 'Nginx Upstream' } },
  { id: 'api-1', position: { x: 845, y: 30 }, data: { title: 'api-1', subtitle: 'Express • :3001' } },
  { id: 'api-2', position: { x: 845, y: 205 }, data: { title: 'api-2', subtitle: 'Express • :3001' } },
  { id: 'api-3', position: { x: 845, y: 380 }, data: { title: 'api-3', subtitle: 'Express • :3001' } },
  { id: 'redis', position: { x: 1135, y: 30 }, data: { title: 'Redis Cache', subtitle: 'KV Store • :6379' } },
  { id: 'postgres', position: { x: 1135, y: 205 }, data: { title: 'PostgreSQL', subtitle: 'Primary DB • :5432' } },
  { id: 'rabbitmq', position: { x: 1135, y: 380 }, data: { title: 'RabbitMQ', subtitle: 'jobs_queue • :5672' } },
  { id: 'worker', position: { x: 1415, y: 380 }, data: { title: 'Worker', subtitle: 'Async Consumer' } },
];

const BASE_EDGES = [
  { id: 'client-cdn', source: 'client', target: 'cdn' },
  { id: 'cdn-lb', source: 'cdn', target: 'lb' },
  { id: 'lb-api-1', source: 'lb', target: 'api-1' },
  { id: 'lb-api-2', source: 'lb', target: 'api-2' },
  { id: 'lb-api-3', source: 'lb', target: 'api-3' },
  { id: 'api-1-redis', source: 'api-1', target: 'redis' },
  { id: 'api-2-redis', source: 'api-2', target: 'redis' },
  { id: 'api-3-redis', source: 'api-3', target: 'redis' },
  { id: 'api-1-postgres', source: 'api-1', target: 'postgres' },
  { id: 'api-2-postgres', source: 'api-2', target: 'postgres' },
  { id: 'api-3-postgres', source: 'api-3', target: 'postgres' },
  { id: 'api-1-rabbitmq', source: 'api-1', target: 'rabbitmq' },
  { id: 'api-2-rabbitmq', source: 'api-2', target: 'rabbitmq' },
  { id: 'api-3-rabbitmq', source: 'api-3', target: 'rabbitmq' },
  { id: 'rabbitmq-worker', source: 'rabbitmq', target: 'worker' },
  {
    id: 'worker-postgres',
    source: 'worker',
    target: 'postgres',
    sourceHandle: 'top',
    targetHandle: 'bottom',
  },
];

export default function ArchitectureGraph({
  status,
  apolloStats,
  selectedNodeId,
  onSelectNode,
  activeTrace,
  inFlight,
  tutorialTargetNodeId,
  onClearActiveTrace,
}) {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    if (!inFlight) {
      setElapsedMs(0);
      return;
    }
    setElapsedMs(Math.max(0, Math.round(performance.now() - inFlight.startedAt)));
    const id = setInterval(() => {
      setElapsedMs(Math.max(0, Math.round(performance.now() - inFlight.startedAt)));
    }, 50);
    return () => clearInterval(id);
  }, [inFlight]);

  const activeHopsSet = useMemo(
    () => new Set(activeTrace?.hops || []),
    [activeTrace]
  );

  const activeEdgePairs = useMemo(() => {
    const pairs = new Set();
    const hops = activeTrace?.hops || [];
    for (let i = 0; i < hops.length - 1; i += 1) {
      pairs.add(`${hops[i]}->${hops[i + 1]}`);
    }
    const apiHop = hops.find((h) => h.startsWith('api-'));
    if (apiHop && hops.includes('postgres')) {
      pairs.add(`${apiHop}->postgres`);
    }
    return pairs;
  }, [activeTrace]);

  const nodes = useMemo(
    () =>
      BASE_NODES.map((n) => ({
        ...n,
        type: 'systemNode',
        data: {
          ...n.data,
          id: n.id,
          status,
          apolloStats,
          selected: selectedNodeId === n.id,
          isTraceActive: activeHopsSet.has(n.id),
          activeColor: activeTrace?.color || 'emerald',
          isTutorialTarget: tutorialTargetNodeId === n.id,
        },
      })),
    [status, apolloStats, selectedNodeId, activeHopsSet, activeTrace, tutorialTargetNodeId]
  );

  const workerActive = (status?.worker?.stats?.active || 0) > 0;

  const edges = useMemo(
    () =>
      BASE_EDGES.map((e) => {
        const pairKey = `${e.source}->${e.target}`;
        const isInFlightEdge =
          Boolean(inFlight) && (pairKey === 'client->cdn' || pairKey === 'cdn->lb');
        const isTraceEdge = !inFlight && activeEdgePairs.has(pairKey);
        const isWorkerEdge =
          workerActive && (e.id === 'rabbitmq-worker' || e.id === 'worker-postgres');
        const highlighted = isInFlightEdge || isTraceEdge || isWorkerEdge;

        const ms = isTraceEdge ? activeTrace?.hopTimings?.[pairKey] : undefined;

        let color = '#334155';
        let strokeWidth = 1.4;

        if (isInFlightEdge) {
          color = '#38bdf8';
          strokeWidth = 2.6;
        } else if (isTraceEdge) {
          if (activeTrace?.color === 'red') {
            color = '#ef4444';
            strokeWidth = 2.8;
          } else if (ms != null && ms >= 150) {
            color = '#f43f5e';
            strokeWidth = 4;
          } else if (ms != null && ms >= 35) {
            color = '#f59e0b';
            strokeWidth = 3;
          } else {
            color = TRACE_COLORS[activeTrace?.color || 'emerald']?.stroke || '#10b981';
            strokeWidth = 2.5;
          }
        } else if (isWorkerEdge) {
          color = '#a855f7';
          strokeWidth = 2.5;
        }

        const label =
          isTraceEdge && ms != null
            ? ms === 0
              ? '<1ms'
              : `${ms}ms`
            : undefined;

        return {
          ...e,
          sourceHandle: e.sourceHandle || 'right',
          targetHandle: e.targetHandle || 'left',
          type: 'smoothstep',
          animated: highlighted,
          label,
          labelStyle: label
            ? {
                fill: ms >= 150 ? '#fda4af' : ms >= 35 ? '#fcd34d' : '#e2e8f0',
                fontSize: 12,
                fontWeight: 700,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              }
            : undefined,
          labelBgStyle: label
            ? {
                fill: '#020617',
                fillOpacity: 0.92,
                stroke: color,
                strokeWidth: 1,
              }
            : undefined,
          labelBgPadding: [7, 4],
          labelBgBorderRadius: 6,
          style: {
            stroke: color,
            strokeWidth,
            opacity: highlighted ? 1 : 0.65,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color,
            width: 14,
            height: 14,
          },
        };
      }),
    [activeEdgePairs, activeTrace, workerActive, inFlight]
  );

  const visibleSegments = useMemo(() => {
    if (!activeTrace?.segments?.length) return [];
    const total = Math.max(1, activeTrace.totalMs || 1);
    return activeTrace.segments.map((s) => ({
      ...s,
      pct: Math.max(4, Math.round((s.ms / total) * 100)),
    }));
  }, [activeTrace]);

  return (
    <div className="w-full h-full bg-slate-950 relative">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodeClick={(_event, node) => onSelectNode(node.id)}
        fitView
        fitViewOptions={{ padding: 0.08 }}
        minZoom={0.45}
        maxZoom={1.6}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={true}
        proOptions={{ hideAttribution: true }}
      >
        <Background color="#1e293b" gap={20} size={1} />
        <Controls showInteractive={false} />
      </ReactFlow>

      {/* Top-Center Live In-Flight or Trace Breakdown Pill */}
      {inFlight ? (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2.5 px-4 py-2 rounded-full bg-slate-900/95 backdrop-blur border border-sky-500/50 shadow-lg text-xs sm:text-sm">
          <Loader2 className="w-4 h-4 text-sky-400 animate-spin" />
          <span className="font-mono text-slate-200">
            In flight: <strong className="text-sky-300">{inFlight.method}</strong> {inFlight.path}
          </span>
          <span className="font-mono font-bold text-amber-300">{elapsedMs} ms</span>
        </div>
      ) : (
        activeTrace && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 flex flex-wrap items-center gap-3 px-4 py-2 rounded-full bg-slate-900/95 backdrop-blur border border-slate-700/90 shadow-lg text-xs sm:text-sm">
            <span className="font-mono text-slate-200">
              <strong className="text-sky-300">{activeTrace.method}</strong> {activeTrace.path}
            </span>
            <span className="font-mono font-bold text-slate-100">{activeTrace.totalMs} ms</span>

            {visibleSegments.length > 0 && (
              <div
                className="w-28 h-2.5 rounded-full bg-slate-800 overflow-hidden flex"
                title={visibleSegments.map((s) => `${s.label}: ${s.ms}ms`).join(' | ')}
              >
                {visibleSegments.map((s) => (
                  <div
                    key={s.key}
                    className={SEGMENT_COLORS[s.key] || 'bg-slate-400'}
                    style={{ width: `${s.pct}%` }}
                  />
                ))}
              </div>
            )}

            {activeTrace.bottleneck && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-950/90 border border-rose-700/80 text-rose-200 font-medium text-xs">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                Bottleneck: {activeTrace.bottleneck.label} ({activeTrace.bottleneck.ms}ms •{' '}
                {activeTrace.bottleneck.pct}%)
              </span>
            )}

            {onClearActiveTrace && (
              <button
                onClick={onClearActiveTrace}
                className="p-1 rounded-full text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                title="Dismiss trace highlight"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )
      )}

      {/* Legend */}
      <div className="absolute bottom-3 left-14 flex items-center gap-3.5 px-3.5 py-2 rounded-lg bg-slate-900/90 border border-slate-800 text-xs text-slate-300 pointer-events-none">
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" /> Cache HIT / Fast
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-400" /> 35–149ms / MISS
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Bottleneck (&ge;150ms)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-purple-400" /> Async Queue
        </span>
      </div>
    </div>
  );
}
