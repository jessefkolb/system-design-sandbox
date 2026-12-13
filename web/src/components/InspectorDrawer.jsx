import React, { useEffect, useMemo, useState } from 'react';
import hljs from 'highlight.js';
import {
  X,
  RefreshCw,
  BookOpen,
  Activity,
  FileCode2,
  Power,
  Trash2,
  PauseCircle,
  PlayCircle,
  ExternalLink,
} from 'lucide-react';
import { NODE_METADATA } from '../data/nodeMetadata.js';

export default function InspectorDrawer({
  nodeId,
  activeTab,
  onChangeTab,
  status,
  controlPlaneUrl,
  onClose,
  onChaosAction,
  onFlushRedis,
  apolloStats,
  apolloPolicy,
  onChangeApolloPolicy,
  onClearApolloCache,
  tutorialTarget,
}) {
  const meta = NODE_METADATA[nodeId];
  const [selectedFileIndex, setSelectedFileIndex] = useState(0);
  const [fileData, setFileData] = useState(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState(null);

  useEffect(() => {
    setSelectedFileIndex(0);
    setFileData(null);
    setFileError(null);
  }, [nodeId]);

  const currentFile = meta?.files?.[selectedFileIndex] || null;

  const loadFile = async (fileObj) => {
    if (!fileObj) return;
    setFileLoading(true);
    setFileError(null);
    try {
      const res = await fetch(
        `${controlPlaneUrl}/control/files?path=${encodeURIComponent(fileObj.path)}`
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      setFileData(data);
    } catch (err) {
      setFileError(err.message);
      setFileData(null);
    } finally {
      setFileLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'source' && currentFile) {
      loadFile(currentFile);
    }
  }, [activeTab, nodeId, selectedFileIndex]);

  const highlightedHtml = useMemo(() => {
    if (!fileData?.content) return '';
    try {
      if (currentFile?.language && hljs.getLanguage(currentFile.language)) {
        return hljs.highlight(fileData.content, { language: currentFile.language }).value;
      }
      return hljs.highlightAuto(fileData.content).value;
    } catch {
      return fileData.content
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }
  }, [fileData, currentFile]);

  if (!nodeId || !meta) return null;

  const spotRing = (id) =>
    tutorialTarget?.type === 'inspector' && tutorialTarget?.id === id
      ? 'ring-2 ring-sky-400 ring-offset-2 ring-offset-slate-900 animate-pulse'
      : '';

  const renderMetricsAndChaos = () => {
    if (nodeId === 'client') {
      const snap = apolloStats?.snapshot || { itemCount: 0, totalKeys: 0, raw: {} };
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <MetricCard label="Cached Items" value={snap.itemCount} tone="emerald" />
            <MetricCard label="Apollo Hits (0ms)" value={apolloStats?.hits ?? 0} tone="emerald" />
            <MetricCard label="GraphQL Network" value={apolloStats?.misses ?? 0} tone="amber" />
            <MetricCard label="Fetch Policy" value={apolloPolicy || 'cache-first'} />
          </div>

          <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 space-y-3">
            <div className="text-sm font-semibold text-slate-200">
              Apollo Client Fetch Policy
            </div>
            <div className="grid grid-cols-2 gap-2">
              {['cache-first', 'network-only'].map((policy) => (
                <button
                  key={policy}
                  onClick={() => onChangeApolloPolicy(policy)}
                  className={`px-3 py-2 rounded-lg border text-xs font-mono transition ${
                    apolloPolicy === policy
                      ? 'bg-cyan-950 border-cyan-500 text-cyan-200 font-semibold'
                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {policy}
                </button>
              ))}
            </div>

            <button
              onClick={onClearApolloCache}
              className={`w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-sm font-semibold text-white transition ${spotRing(
                'chaos-clear-apollo'
              )}`}
            >
              <Trash2 className="w-4 h-4" />
              Clear Apollo InMemoryCache
            </button>
          </div>

          <div className="rounded-lg bg-slate-950 border border-slate-800 overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-slate-800 text-xs font-semibold text-slate-200">
              Normalized Cache Snapshot (RAM)
            </div>
            <pre className="p-3.5 text-xs font-mono text-cyan-200 max-h-56 overflow-auto">
              {snap.totalKeys > 0
                ? JSON.stringify(snap.raw, null, 2)
                : '// Apollo InMemoryCache is currently empty.\n// Click "GraphQL Read" to populate it.'}
            </pre>
          </div>
        </div>
      );
    }

    if (nodeId.startsWith('api-')) {
      const api = status?.apis?.[nodeId];
      const isDown = api ? !api.healthy : false;
      const dbLatency = api?.chaos?.dbLatencyMs || 0;

      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <MetricCard label="Status" value={isDown ? 'DOWN (503)' : 'Healthy'} tone={isDown ? 'red' : 'emerald'} />
            <MetricCard label="Requests" value={api?.stats?.requests ?? 0} />
            <MetricCard label="Redis Hits" value={api?.stats?.cacheHits ?? 0} tone="emerald" />
            <MetricCard label="Redis Misses" value={api?.stats?.cacheMisses ?? 0} tone="amber" />
            <MetricCard label="Writes" value={api?.stats?.writes ?? 0} />
            <MetricCard label="Jobs Queued" value={api?.stats?.jobsEnqueued ?? 0} tone="purple" />
          </div>

          <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 space-y-3">
            <div className="text-sm font-semibold text-slate-200">Chaos Controls ({nodeId})</div>
            <button
              onClick={() => onChaosAction({ target: nodeId, down: !isDown })}
              className={`w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-sm font-semibold transition ${
                isDown
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-rose-600 hover:bg-rose-500 text-white'
              } ${nodeId === 'api-1' ? spotRing('chaos-crash-api-1') : ''}`}
            >
              <Power className="w-4 h-4" />
              {isDown ? `Recover ${nodeId} (200 OK)` : `Simulate Crash on ${nodeId} (503)`}
            </button>

            <div className="space-y-1.5 pt-1">
              <div className="flex justify-between text-xs sm:text-sm">
                <span className="text-slate-300">Injected DB Latency</span>
                <span className="font-mono text-amber-300">{dbLatency} ms</span>
              </div>
              <input
                type="range"
                min={0}
                max={2000}
                step={100}
                value={dbLatency}
                onChange={(e) =>
                  onChaosAction({ target: nodeId, dbLatencyMs: Number(e.target.value) })
                }
                className="w-full accent-amber-500"
              />
              <div className="flex gap-2 pt-1">
                <button
                  onClick={() => onChaosAction({ target: 'all-apis', dbLatencyMs: 500 })}
                  className="flex-1 px-3 py-2 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-amber-300"
                >
                  Apply 500ms to All APIs
                </button>
                <button
                  onClick={() => onChaosAction({ target: 'all-apis', dbLatencyMs: 0 })}
                  className="px-3 py-2 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-300"
                >
                  Clear Delay
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (nodeId === 'redis') {
      const r = status?.redis;
      const total = (r?.hits || 0) + (r?.misses || 0);
      const hitRate = total > 0 ? `${Math.round((r.hits / total) * 100)}%` : '0%';
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <MetricCard label="Cached Keys" value={r?.keys ?? 0} tone="emerald" />
            <MetricCard label="Hit Ratio" value={hitRate} />
            <MetricCard label="Keyspace Hits" value={r?.hits ?? 0} tone="emerald" />
            <MetricCard label="Keyspace Misses" value={r?.misses ?? 0} tone="amber" />
            <MetricCard label="Memory Used" value={r?.usedMemoryHuman || '0B'} />
            <MetricCard label="TTL Policy" value="30s / key" />
          </div>

          <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 space-y-2.5">
            <div className="text-sm font-semibold text-slate-200">Cache Chaos</div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Wipe all cached keys immediately to force a cold-cache miss storm against PostgreSQL.
            </p>
            <button
              onClick={onFlushRedis}
              className={`w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-sm font-semibold text-white transition ${spotRing(
                'chaos-flush-redis'
              )}`}
            >
              <Trash2 className="w-4 h-4" />
              Flush Redis Cache (FLUSHALL)
            </button>
          </div>
        </div>
      );
    }

    if (nodeId === 'worker') {
      const w = status?.worker;
      const paused = Boolean(w?.paused);
      const failRatePct = Math.round((w?.chaos?.failRate || 0) * 100);
      const workMs = w?.chaos?.workDurationMs ?? 1500;

      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <MetricCard
              label="Consumer State"
              value={paused ? 'PAUSED' : (w?.stats?.active || 0) > 0 ? 'PROCESSING' : 'LISTENING'}
              tone={paused ? 'amber' : 'emerald'}
            />
            <MetricCard label="Completed Jobs" value={w?.stats?.processed ?? 0} tone="emerald" />
            <MetricCard label="Failed / Requeued" value={w?.stats?.failed ?? 0} tone="red" />
            <MetricCard label="Last Job ID" value={w?.stats?.lastJobId ?? '—'} />
          </div>

          <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 space-y-3">
            <div className="text-sm font-semibold text-slate-200">Worker Chaos Controls</div>
            <button
              onClick={() => onChaosAction({ target: 'worker', paused: !paused })}
              className={`w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-sm font-semibold transition ${
                paused
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-amber-600 hover:bg-amber-500 text-white'
              } ${spotRing('chaos-pause-worker')}`}
            >
              {paused ? <PlayCircle className="w-4 h-4" /> : <PauseCircle className="w-4 h-4" />}
              {paused ? 'Resume Worker Consumer' : 'Pause Worker Consumer'}
            </button>

            <div className="space-y-1">
              <div className="flex justify-between text-xs sm:text-sm">
                <span className="text-slate-300">Simulated Job Fail Rate</span>
                <span className="font-mono text-rose-300">{failRatePct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={10}
                value={failRatePct}
                onChange={(e) =>
                  onChaosAction({ target: 'worker', failRate: Number(e.target.value) / 100 })
                }
                className="w-full accent-rose-500"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs sm:text-sm">
                <span className="text-slate-300">Work Duration</span>
                <span className="font-mono text-purple-300">{workMs} ms</span>
              </div>
              <input
                type="range"
                min={200}
                max={4000}
                step={200}
                value={workMs}
                onChange={(e) =>
                  onChaosAction({ target: 'worker', workDurationMs: Number(e.target.value) })
                }
                className="w-full accent-purple-500"
              />
            </div>
          </div>
        </div>
      );
    }

    if (nodeId === 'rabbitmq') {
      const q = status?.rabbitmq;
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <MetricCard label="Queue Name" value={q?.queueName || 'jobs_queue'} />
            <MetricCard
              label="Messages Ready"
              value={q?.messagesReady ?? 0}
              tone={(q?.messagesReady || 0) > 0 ? 'amber' : 'emerald'}
            />
            <MetricCard label="Unacked (In-Flight)" value={q?.messagesUnacked ?? 0} tone="purple" />
            <MetricCard label="Active Consumers" value={q?.consumers ?? 0} />
          </div>

          <a
            href="http://localhost:15672"
            target="_blank"
            rel="noreferrer"
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sm text-orange-300 font-medium"
          >
            <ExternalLink className="w-4 h-4" />
            Open RabbitMQ Management (:15672 • sandbox/sandbox)
          </a>
        </div>
      );
    }

    if (nodeId === 'postgres') {
      const p = status?.postgres;
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <MetricCard label="Catalog Items" value={p?.itemCount ?? 0} />
            <MetricCard label="Completed Jobs" value={p?.completedJobs ?? 0} tone="emerald" />
            <MetricCard label="Pending / Active" value={(p?.pendingJobs || 0) + (p?.processingJobs || 0)} tone="amber" />
            <MetricCard label="Failed Attempts" value={p?.failedJobs ?? 0} tone="red" />
          </div>

          <div className="rounded-lg bg-slate-950 border border-slate-800 overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-slate-800 text-sm font-semibold text-slate-200">
              Recent Jobs Table
            </div>
            <div className="divide-y divide-slate-800/70 max-h-64 overflow-y-auto">
              {(p?.recentJobs || []).length === 0 ? (
                <div className="p-3.5 text-xs text-slate-500">No async jobs enqueued yet.</div>
              ) : (
                p.recentJobs.map((job) => (
                  <div key={job.id} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                    <span className="font-mono text-slate-300">
                      #{job.id} • {job.type}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded font-medium ${
                        job.status === 'COMPLETED'
                          ? 'bg-emerald-950 text-emerald-300'
                          : job.status === 'PROCESSING'
                          ? 'bg-purple-950 text-purple-300'
                          : job.status === 'FAILED'
                          ? 'bg-red-950 text-red-300'
                          : 'bg-amber-950 text-amber-300'
                      }`}
                    >
                      {job.status} (try {job.attempts})
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2.5">
          <MetricCard
            label="Health"
            value={
              nodeId === 'cdn'
                ? status?.cdn?.healthy
                  ? 'Healthy (:8080)'
                  : 'Offline'
                : nodeId === 'lb'
                ? status?.lb?.healthy
                  ? 'Healthy (:80)'
                  : 'Offline'
                : 'Active'
            }
            tone="emerald"
          />
          <MetricCard label="Tier" value={meta.tier} />
        </div>
        <div className="p-4 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-300 leading-relaxed space-y-2">
          <p>
            Configuration for <strong>{meta.title}</strong> is mounted live from disk. Switch to the{' '}
            <button
              onClick={() => onChangeTab('source')}
              className="text-sky-400 underline hover:text-sky-300"
            >
              Source &amp; Config
            </button>{' '}
            tab to inspect the real running config.
          </p>
        </div>
      </div>
    );
  };

  return (
    <aside className="w-[500px] max-w-[46vw] bg-slate-900 border-l border-slate-800 flex flex-col shrink-0 z-10">
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-slate-800 flex items-center justify-between">
        <div>
          <div className="text-xs uppercase tracking-wider text-sky-400 font-semibold">
            {meta.tier}
          </div>
          <h2 className="text-base font-bold text-slate-100">{meta.title}</h2>
          <div className="text-sm text-slate-400">{meta.subtitle}</div>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
          aria-label="Close inspector"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 border-b border-slate-800 bg-slate-950/60 text-sm">
        <button
          onClick={() => onChangeTab('overview')}
          className={`flex items-center justify-center gap-1.5 py-3 border-b-2 transition ${
            activeTab === 'overview'
              ? 'border-sky-400 text-sky-300 font-semibold bg-slate-900'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          Overview
        </button>
        <button
          onClick={() => onChangeTab('metrics')}
          className={`flex items-center justify-center gap-1.5 py-3 border-b-2 transition ${
            activeTab === 'metrics'
              ? 'border-sky-400 text-sky-300 font-semibold bg-slate-900'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          } ${spotRing('tab-metrics')}`}
        >
          <Activity className="w-4 h-4" />
          Metrics &amp; Chaos
        </button>
        <button
          onClick={() => onChangeTab('source')}
          className={`flex items-center justify-center gap-1.5 py-3 border-b-2 transition ${
            activeTab === 'source'
              ? 'border-sky-400 text-sky-300 font-semibold bg-slate-900'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          } ${spotRing('tab-source')}`}
        >
          <FileCode2 className="w-4 h-4" />
          Source / Config
        </button>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-4">
        {activeTab === 'overview' && (
          <div className="space-y-4 text-sm leading-relaxed">
            <section className="space-y-1.5">
              <h3 className="text-xs uppercase tracking-wider font-semibold text-slate-400">
                What It Does
              </h3>
              <p className="text-slate-200">{meta.overview}</p>
            </section>

            <section className="space-y-1.5">
              <h3 className="text-xs uppercase tracking-wider font-semibold text-slate-400">
                Why It Exists
              </h3>
              <p className="text-slate-300">{meta.whyItExists}</p>
            </section>

            <section className="space-y-2">
              <h3 className="text-xs uppercase tracking-wider font-semibold text-slate-400">
                Design Trade-Offs
              </h3>
              <ul className="space-y-2">
                {meta.tradeoffs.map((t, i) => (
                  <li
                    key={i}
                    className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-slate-300"
                  >
                    {t}
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}

        {activeTab === 'metrics' && renderMetricsAndChaos()}

        {activeTab === 'source' && (
          <div className="space-y-3 flex flex-col h-full">
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {meta.files.map((f, idx) => (
                  <button
                    key={f.path}
                    onClick={() => setSelectedFileIndex(idx)}
                    className={`px-2.5 py-1.5 rounded text-xs font-mono border transition ${
                      idx === selectedFileIndex
                        ? 'bg-sky-950 border-sky-500 text-sky-200'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {currentFile && (
                  <a
                    href={`#/code?path=${encodeURIComponent(currentFile.path)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-sky-950/70 hover:bg-sky-900 border border-sky-700/70 text-xs text-sky-300"
                    title="Open in full Read-Only Annotated Code Viewer in a new tab"
                  >
                    Annotated
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  onClick={() => loadFile(currentFile)}
                  disabled={fileLoading}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200"
                  title="Re-read actual file from disk"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${fileLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>
            </div>

            {currentFile && (
              <div className="text-xs font-mono text-slate-400 flex items-center justify-between">
                <span>{currentFile.path}</span>
                {fileData?.size != null && <span>{fileData.size} bytes</span>}
              </div>
            )}

            {fileError && (
              <div className="p-3 rounded-lg bg-red-950/60 border border-red-800 text-sm text-red-200">
                Failed to load file: {fileError}
              </div>
            )}

            {fileData && (
              <div className="flex-1 rounded-lg border border-slate-800 bg-[#0d1117] overflow-auto">
                <pre className="p-3.5 text-[13px] leading-6 font-mono">
                  <code
                    className="hljs"
                    dangerouslySetInnerHTML={{ __html: highlightedHtml }}
                  />
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}

function MetricCard({ label, value, tone = 'slate' }) {
  const toneMap = {
    slate: 'text-slate-100 border-slate-800',
    emerald: 'text-emerald-300 border-emerald-900/60',
    amber: 'text-amber-300 border-amber-900/60',
    red: 'text-red-300 border-red-900/70',
    purple: 'text-purple-300 border-purple-900/60',
  };

  return (
    <div className={`p-3 rounded-lg bg-slate-950 border ${toneMap[tone] || toneMap.slate}`}>
      <div className="text-xs uppercase tracking-wider text-slate-400">{label}</div>
      <div className="text-base font-bold font-mono mt-0.5 truncate">{value}</div>
    </div>
  );
}
