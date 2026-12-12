import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Trash2, Activity } from 'lucide-react';

const SEGMENT_COLORS = {
  client: 'bg-cyan-400',
  edge: 'bg-sky-400',
  redis: 'bg-emerald-400',
  postgres: 'bg-rose-500',
  rabbitmq: 'bg-purple-400',
};

export default function TraceLog({ traces, activeTraceId, onReplayTrace, onClearTraces }) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <section
      className={`bg-slate-900 border-t border-slate-800 flex flex-col shrink-0 transition-all duration-150 ${
        collapsed ? 'h-9' : 'h-52'
      }`}
    >
      {/* Header */}
      <div className="h-9 px-4 flex items-center justify-between border-b border-slate-800/80 shrink-0">
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="flex items-center gap-2 text-xs font-semibold text-slate-200 hover:text-white"
        >
          <Activity className="w-3.5 h-3.5 text-sky-400" />
          <span>Live Request Trace Log</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
            {traces.length}
          </span>
          {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>

        <div className="flex items-center gap-3">
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            Click any row to pin &amp; inspect per-hop timings on the graph
          </span>
          <button
            onClick={onClearTraces}
            className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200"
          >
            <Trash2 className="w-3 h-3" />
            Clear
          </button>
        </div>
      </div>

      {/* Table */}
      {!collapsed && (
        <div className="flex-1 overflow-y-auto font-mono text-[11px]">
          {traces.length === 0 ? (
            <div className="h-full flex items-center justify-center text-slate-500 text-xs font-sans">
              Send a Read, Write, Async Job, or Traffic Burst above to trace live requests through the stack.
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-slate-950 text-slate-400 text-[10px] uppercase">
                <tr>
                  <th className="py-1.5 px-3">Time</th>
                  <th className="py-1.5 px-2">Request</th>
                  <th className="py-1.5 px-2">Status</th>
                  <th className="py-1.5 px-2">Latency &amp; Breakdown</th>
                  <th className="py-1.5 px-2">CDN Edge</th>
                  <th className="py-1.5 px-2">App Cache</th>
                  <th className="py-1.5 px-2">Handled By</th>
                  <th className="py-1.5 px-3">Hops</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {traces.map((t) => {
                  const isSelected = activeTraceId === t.id;
                  const logWidthPct = Math.min(
                    100,
                    Math.max(12, Math.round((Math.log10(t.totalMs + 1) / Math.log10(2000)) * 100))
                  );
                  const breakdownTooltip =
                    t.segments && t.segments.length > 0
                      ? `Total: ${t.totalMs}ms — ${t.segments
                          .map((s) => `${s.label}: ${s.ms}ms`)
                          .join(' | ')}`
                      : `Total: ${t.totalMs}ms`;

                  return (
                    <tr
                      key={t.id}
                      onClick={() => onReplayTrace(t)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-sky-950/40' : 'hover:bg-slate-800/60'
                      }`}
                    >
                      <td className="py-1.5 px-3 text-slate-400 whitespace-nowrap">{t.time}</td>
                      <td className="py-1.5 px-2 text-slate-200 whitespace-nowrap">
                        <span className="text-sky-400 mr-1.5">{t.method}</span>
                        {t.path}
                      </td>
                      <td className="py-1.5 px-2 whitespace-nowrap">
                        <span
                          className={`px-1.5 py-0.5 rounded font-semibold ${
                            t.status >= 400
                              ? 'bg-red-950 text-red-300 border border-red-800/70'
                              : t.status === 202
                              ? 'bg-purple-950 text-purple-300 border border-purple-800/70'
                              : 'bg-emerald-950 text-emerald-300 border border-emerald-800/70'
                          }`}
                        >
                          {t.status}
                        </span>
                      </td>
                      <td className="py-1.5 px-2 whitespace-nowrap" title={breakdownTooltip}>
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-14 ${
                              t.totalMs >= 150
                                ? 'text-rose-300 font-semibold'
                                : t.totalMs >= 35
                                ? 'text-amber-300'
                                : 'text-slate-300'
                            }`}
                          >
                            {t.totalMs} ms
                          </span>
                          <div className="w-20 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className="h-full flex rounded-full overflow-hidden"
                              style={{ width: `${logWidthPct}%` }}
                            >
                              {(t.segments || []).length > 0 ? (
                                t.segments.map((s) => (
                                  <div
                                    key={s.key}
                                    className={SEGMENT_COLORS[s.key] || 'bg-slate-400'}
                                    style={{
                                      width: `${Math.max(
                                        8,
                                        Math.round((s.ms / Math.max(1, t.totalMs)) * 100)
                                      )}%`,
                                    }}
                                  />
                                ))
                              ) : (
                                <div className="w-full bg-slate-500" />
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-1.5 px-2 whitespace-nowrap">
                        <CacheBadge value={t.edgeCache} />
                      </td>
                      <td className="py-1.5 px-2 whitespace-nowrap">
                        {t.clientCache === 'HIT' ? (
                          <span className="px-1.5 py-0.5 rounded text-[10px] bg-cyan-950 text-cyan-300 border border-cyan-700/70">
                            APOLLO HIT
                          </span>
                        ) : (
                          <CacheBadge value={t.appCache} />
                        )}
                      </td>
                      <td className="py-1.5 px-2 text-sky-300 whitespace-nowrap">{t.handledBy}</td>
                      <td className="py-1.5 px-3 text-slate-300">
                        <div className="flex flex-wrap items-center gap-1">
                          {t.hops.map((hop, idx) => (
                            <React.Fragment key={`${hop}-${idx}`}>
                              <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 text-[10px]">
                                {hop}
                              </span>
                              {idx < t.hops.length - 1 && <span className="text-slate-500">→</span>}
                            </React.Fragment>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}
    </section>
  );
}

function CacheBadge({ value }) {
  if (!value || value === '—' || value === 'N/A') {
    return <span className="text-slate-500">—</span>;
  }
  const cls =
    value === 'HIT'
      ? 'bg-emerald-950 text-emerald-300 border border-emerald-800/70'
      : value === 'MISS'
      ? 'bg-amber-950 text-amber-300 border border-amber-800/70'
      : value === 'INVALIDATED'
      ? 'bg-indigo-950 text-indigo-300 border border-indigo-800/70'
      : 'bg-slate-800 text-slate-300';

  return <span className={`px-1.5 py-0.5 rounded text-[10px] ${cls}`}>{value}</span>;
}
