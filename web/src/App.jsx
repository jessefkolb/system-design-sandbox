import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ArchitectureGraph from './components/ArchitectureGraph.jsx';
import SimulationBar from './components/SimulationBar.jsx';
import InspectorDrawer from './components/InspectorDrawer.jsx';
import TraceLog from './components/TraceLog.jsx';
import TutorialOverlay from './components/TutorialOverlay.jsx';
import DocsPage from './components/DocsPage.jsx';
import CodeViewerPage from './components/CodeViewerPage.jsx';
import { SCENARIOS } from './data/nodeMetadata.js';
import { TUTORIALS } from './data/tutorials.js';
import {
  apolloClient,
  GET_ITEM_QUERY,
  clearApolloCache,
  getApolloCacheSnapshot,
  getNetworkFetchCount,
} from './apolloClient.js';

const CDN_URL = 'http://localhost:8080';
const CONTROL_PLANE_URL = 'http://localhost:4000';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function buildTraceBreakdown({ totalMs, edgeCache, httpStatus, hops, timings }) {
  const safeTotal = Math.max(0, totalMs);
  const hopTimings = {};

  if (edgeCache === 'HIT' || httpStatus === 429) {
    hopTimings['client->cdn'] = safeTotal;
    return {
      hopTimings,
      segments: [{ key: 'edge', label: edgeCache === 'HIT' ? 'CDN Cache' : 'CDN Edge', ms: safeTotal }],
      bottleneck: null,
    };
  }

  const rawTimings = timings || {};
  const redisMs = Math.min(safeTotal, Math.max(0, rawTimings.redisMs || 0));
  const postgresMs = Math.min(Math.max(0, safeTotal - redisMs), Math.max(0, rawTimings.postgresMs || 0));
  const rabbitmqMs = Math.min(
    Math.max(0, safeTotal - redisMs - postgresMs),
    Math.max(0, rawTimings.rabbitmqMs || 0)
  );
  const edgeMs = Math.max(0, safeTotal - redisMs - postgresMs - rabbitmqMs);

  const segments = [
    { key: 'edge', label: 'Edge/LB', ms: edgeMs },
    { key: 'redis', label: 'Redis', ms: redisMs },
    { key: 'postgres', label: 'Postgres', ms: postgresMs },
    { key: 'rabbitmq', label: 'RabbitMQ', ms: rabbitmqMs },
  ].filter((s) => s.ms > 0);

  if (segments.length === 0) {
    segments.push({ key: 'edge', label: 'Edge/LB', ms: 0 });
  }

  let bottleneck = null;
  if (safeTotal >= 100) {
    const largest = segments.reduce((a, b) => (b.ms > a.ms ? b : a), segments[0]);
    const pct = Math.round((largest.ms / Math.max(1, safeTotal)) * 100);
    if (largest.ms >= 100 && pct >= 50) {
      bottleneck = { label: largest.label, ms: largest.ms, pct };
    }
  }

  const apiHop = hops.find((h) => h.startsWith('api-'));
  const clientCdn = Math.round(edgeMs * 0.45);
  const cdnLb = Math.floor(edgeMs * 0.25);
  const lbApi = Math.max(0, edgeMs - clientCdn - cdnLb);

  hopTimings['client->cdn'] = clientCdn;
  if (hops.includes('lb')) hopTimings['cdn->lb'] = cdnLb;
  if (apiHop) hopTimings[`lb->${apiHop}`] = lbApi;
  if (apiHop && hops.includes('redis')) hopTimings[`${apiHop}->redis`] = redisMs;
  if (apiHop && hops.includes('postgres')) hopTimings[`${apiHop}->postgres`] = postgresMs;
  if (apiHop && hops.includes('rabbitmq')) hopTimings[`${apiHop}->rabbitmq`] = rabbitmqMs;

  return { hopTimings, segments, bottleneck };
}

export default function App() {
  const [routeHash, setRouteHash] = useState(() => window.location.hash || '#/');
  const [status, setStatus] = useState(null);
  const [controlOnline, setControlOnline] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [inspectorTab, setInspectorTab] = useState('overview');
  const [traces, setTraces] = useState([]);
  const [activeTrace, setActiveTrace] = useState(null);
  const [inFlight, setInFlight] = useState(null);
  const [selectedItemId, setSelectedItemId] = useState(1);
  const [bypassCdn, setBypassCdn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selectedScenarioId, setSelectedScenarioId] = useState(SCENARIOS[0].id);
  const [showHint, setShowHint] = useState(false);

  // Apollo Client Frontend Cache state
  const [apolloPolicy, setApolloPolicy] = useState('cache-first');
  const [apolloStats, setApolloStats] = useState(() => ({
    hits: 0,
    misses: 0,
    snapshot: getApolloCacheSnapshot(),
  }));
  const [apolloClearedAtTraceId, setApolloClearedAtTraceId] = useState(-1);

  // Interactive Tutorial Mode state
  const [tutorialActive, setTutorialActive] = useState(false);
  const [tutorialId, setTutorialId] = useState(TUTORIALS[0].id);
  const [stepIndex, setStepIndex] = useState(0);
  const [stepStartTraceId, setStepStartTraceId] = useState(0);
  const [hadBacklogInStep, setHadBacklogInStep] = useState(false);

  const traceTimerRef = useRef(null);
  const traceSeqRef = useRef(1);

  useEffect(() => {
    const onHashChange = () => setRouteHash(window.location.hash || '#/');
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch(`${CONTROL_PLANE_URL}/control/status`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setStatus(data);
      setControlOnline(true);
    } catch {
      setControlOnline(false);
    }
  }, []);

  useEffect(() => {
    if (routeHash.startsWith('#/docs') || routeHash.startsWith('#/code')) return;
    fetchStatus();
    const timer = setInterval(fetchStatus, 1500);
    return () => clearInterval(timer);
  }, [fetchStatus, routeHash]);

  useEffect(() => {
    if (!tutorialActive) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setTutorialActive(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tutorialActive]);

  useEffect(() => {
    if (!tutorialActive) return;
    const ready = status?.rabbitmq?.messagesReady || 0;
    const unacked = status?.rabbitmq?.messagesUnacked || 0;
    if (ready > 0 || unacked > 0) {
      setHadBacklogInStep(true);
    }
  }, [tutorialActive, status]);

  const highlightTrace = useCallback((traceObj, { pinned = false } = {}) => {
    if (traceTimerRef.current) {
      clearTimeout(traceTimerRef.current);
      traceTimerRef.current = null;
    }
    setActiveTrace(traceObj);
    if (!pinned && traceObj) {
      const duration = traceObj.totalMs >= 200 ? 6000 : 4500;
      traceTimerRef.current = setTimeout(() => {
        setActiveTrace(null);
      }, duration);
    }
  }, []);

  const executeRequest = useCallback(
    async (method, path, body = null, { trackInFlight = false } = {}) => {
      const t0 = performance.now();
      const cleanPath = path.split('?')[0];
      if (trackInFlight) {
        setInFlight({ method, path: cleanPath, startedAt: t0 });
      }

      let httpStatus = 0;
      let edgeCache = '—';
      let appCache = '—';
      let handledBy = '—';
      let hops = ['client', 'cdn'];
      let totalMs = 0;
      let timings = null;

      try {
        const res = await fetch(`${CDN_URL}${path}`, {
          method,
          headers: body ? { 'Content-Type': 'application/json' } : undefined,
          body: body ? JSON.stringify(body) : undefined,
        });
        httpStatus = res.status;
        totalMs = Math.round(performance.now() - t0);
        edgeCache = res.headers.get('X-Edge-Cache') || (httpStatus === 429 ? 'BYPASS' : '—');

        let json = null;
        try {
          json = await res.json();
        } catch {
          json = null;
        }

        if (edgeCache === 'HIT') {
          hops = ['client', 'cdn'];
          handledBy = 'cdn';
          appCache = '—';
        } else if (httpStatus === 429) {
          hops = ['client', 'cdn'];
          handledBy = 'cdn';
          appCache = 'N/A';
        } else {
          hops = json?.meta?.hops || ['client', 'cdn', 'lb'];
          handledBy = json?.meta?.handledBy || res.headers.get('X-Handled-By') || 'unknown';
          appCache = json?.meta?.cacheStatus || '—';
          timings = json?.meta?.timings || {
            redisMs: 0,
            postgresMs: json?.meta?.dbLatencyMs || 0,
            rabbitmqMs: 0,
            apiMs: totalMs,
          };
        }
      } catch {
        httpStatus = 503;
        totalMs = Math.round(performance.now() - t0);
        handledBy = 'network-error';
        hops = ['client'];
      } finally {
        if (trackInFlight) {
          setInFlight(null);
        }
      }

      const color =
        httpStatus >= 400
          ? 'red'
          : method === 'POST' && cleanPath.startsWith('/api/jobs')
          ? 'purple'
          : edgeCache === 'HIT' || appCache === 'HIT'
          ? 'emerald'
          : 'amber';

      const breakdown = buildTraceBreakdown({
        totalMs,
        edgeCache,
        httpStatus,
        hops,
        timings,
      });

      const entry = {
        id: traceSeqRef.current++,
        time: new Date().toLocaleTimeString(),
        method,
        path: cleanPath,
        status: httpStatus,
        totalMs,
        edgeCache,
        appCache,
        clientCache: null,
        handledBy,
        hops,
        color,
        timings,
        ...breakdown,
      };

      setTraces((prev) => [entry, ...prev].slice(0, 60));
      highlightTrace(entry);
      return entry;
    },
    [highlightTrace]
  );

  const handleSendRead = async (overrideBypass) => {
    const useBypass = typeof overrideBypass === 'boolean' ? overrideBypass : bypassCdn;
    const suffix = useBypass ? '?bypass_cdn=1' : '';
    await executeRequest('GET', `/api/items/${selectedItemId}${suffix}`, null, {
      trackInFlight: true,
    });
    fetchStatus();
  };

  const handleGraphQLRead = async () => {
    const t0 = performance.now();
    const netBefore = getNetworkFetchCount();
    let entry;

    try {
      const result = await apolloClient.query({
        query: GET_ITEM_QUERY,
        variables: { id: String(selectedItemId) },
        fetchPolicy: apolloPolicy,
      });
      const totalMs = Math.round(performance.now() - t0);
      const hitNetwork = getNetworkFetchCount() > netBefore;

      if (!hitNetwork) {
        entry = {
          id: traceSeqRef.current++,
          time: new Date().toLocaleTimeString(),
          method: 'GQL',
          path: `/graphql (item #${selectedItemId})`,
          status: 200,
          totalMs,
          edgeCache: '—',
          appCache: '—',
          clientCache: 'HIT',
          handledBy: 'apollo-cache',
          hops: ['client'],
          color: 'cyan',
          hopTimings: {},
          segments: [{ key: 'client', label: 'Apollo Cache', ms: totalMs }],
          bottleneck: null,
        };
        setApolloStats((prev) => ({
          hits: prev.hits + 1,
          misses: prev.misses,
          snapshot: getApolloCacheSnapshot(),
        }));
      } else {
        const meta = result?.data?.item?.meta || {};
        const hops = meta.hops || ['client', 'cdn', 'lb'];
        const appCache = meta.cacheStatus || 'MISS';
        const breakdown = buildTraceBreakdown({
          totalMs,
          edgeCache: 'BYPASS',
          httpStatus: 200,
          hops,
          timings: meta.timings,
        });

        entry = {
          id: traceSeqRef.current++,
          time: new Date().toLocaleTimeString(),
          method: 'GQL',
          path: `/graphql (item #${selectedItemId})`,
          status: 200,
          totalMs,
          edgeCache: 'BYPASS',
          appCache,
          clientCache: 'MISS',
          handledBy: meta.handledBy || 'api',
          hops,
          color: appCache === 'HIT' ? 'emerald' : 'amber',
          timings: meta.timings,
          ...breakdown,
        };
        setApolloStats((prev) => ({
          hits: prev.hits,
          misses: prev.misses + 1,
          snapshot: getApolloCacheSnapshot(),
        }));
      }
    } catch (err) {
      const totalMs = Math.round(performance.now() - t0);
      const statusCode = err?.networkError?.statusCode || 503;
      entry = {
        id: traceSeqRef.current++,
        time: new Date().toLocaleTimeString(),
        method: 'GQL',
        path: `/graphql (item #${selectedItemId})`,
        status: statusCode,
        totalMs,
        edgeCache: 'BYPASS',
        appCache: 'N/A',
        clientCache: 'MISS',
        handledBy: statusCode === 429 ? 'cdn' : 'error',
        hops: statusCode === 429 ? ['client', 'cdn'] : ['client', 'cdn', 'lb'],
        color: 'red',
        hopTimings: { 'client->cdn': totalMs },
        segments: [{ key: 'edge', label: 'Edge', ms: totalMs }],
        bottleneck: null,
      };
      setApolloStats((prev) => ({
        hits: prev.hits,
        misses: prev.misses + 1,
        snapshot: getApolloCacheSnapshot(),
      }));
    }

    setTraces((prev) => [entry, ...prev].slice(0, 60));
    highlightTrace(entry);
    fetchStatus();
  };

  const handleClearApolloCache = async () => {
    await clearApolloCache();
    setApolloClearedAtTraceId(traceSeqRef.current - 1);
    setApolloStats((prev) => ({
      ...prev,
      snapshot: getApolloCacheSnapshot(),
    }));
  };

  const handleSendWrite = async () => {
    await executeRequest(
      'POST',
      '/api/items',
      {
        id: selectedItemId,
        price: Number((20 + Math.random() * 80).toFixed(2)),
      },
      { trackInFlight: true }
    );
    fetchStatus();
  };

  const handleEnqueueJob = async () => {
    await executeRequest(
      'POST',
      '/api/jobs',
      {
        type: 'process_order',
        payload: { itemId: selectedItemId, requestedAt: new Date().toISOString() },
      },
      { trackInFlight: true }
    );
    fetchStatus();
  };

  const handleTrafficBurst = async () => {
    setBusy(true);
    try {
      const ts = Date.now();
      await Promise.all(
        Array.from({ length: 20 }, (_, idx) => {
          const item = (idx % 5) + 1;
          return executeRequest('GET', `/api/items/${item}?bypass_cdn=1&burst=${ts}_${idx}`);
        })
      );
      await fetchStatus();
    } finally {
      setBusy(false);
    }
  };

  const handleChaosAction = async (payload) => {
    await fetch(`${CONTROL_PLANE_URL}/control/chaos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    await fetchStatus();
  };

  const handleFlushRedis = async () => {
    await fetch(`${CONTROL_PLANE_URL}/control/chaos/flush-redis`, {
      method: 'POST',
    });
    await fetchStatus();
  };

  const handleResetFaults = async () => {
    setBusy(true);
    try {
      await fetch(`${CONTROL_PLANE_URL}/control/chaos/reset`, { method: 'POST' });
      await fetchStatus();
    } finally {
      setBusy(false);
    }
  };

  const handleTriggerScenario = async (scenarioId) => {
    setBusy(true);
    setShowHint(true);
    try {
      if (scenarioId === 'node-crash') {
        await handleChaosAction({ target: 'api-1', down: true });
        setBypassCdn(true);
        setSelectedNodeId('api-1');
        setInspectorTab('metrics');
      } else if (scenarioId === 'cold-cache') {
        await handleFlushRedis();
        await handleChaosAction({ target: 'all-apis', dbLatencyMs: 500 });
        setBypassCdn(true);
        setSelectedNodeId('redis');
        setInspectorTab('metrics');
      } else if (scenarioId === 'worker-outage') {
        await handleChaosAction({ target: 'worker', paused: true });
        setSelectedNodeId('worker');
        setInspectorTab('metrics');
        for (let i = 0; i < 10; i += 1) {
          await executeRequest('POST', '/api/jobs', {
            type: 'batch_job',
            payload: { seq: i + 1 },
          });
          if (i < 9) await sleep(220);
        }
      } else if (scenarioId === 'rate-limit') {
        setSelectedNodeId('cdn');
        setInspectorTab('source');
        const ts = Date.now();
        await Promise.all(
          Array.from({ length: 20 }, (_, idx) =>
            executeRequest('GET', `/api/items/${(idx % 5) + 1}?bypass_cdn=1&burst=${ts}_${idx}`)
          )
        );
      } else if (scenarioId === 'stateless-scaling') {
        await fetch(`${CONTROL_PLANE_URL}/control/chaos/reset`, { method: 'POST' });
        setBypassCdn(true);
        setSelectedNodeId('lb');
        setInspectorTab('source');
        for (let i = 0; i < 6; i += 1) {
          await executeRequest('GET', `/api/items/${(i % 5) + 1}?bypass_cdn=1`);
          if (i < 5) await sleep(220);
        }
      } else if (scenarioId === 'apollo-frontend-cache') {
        await handleClearApolloCache();
        await handleFlushRedis();
        setSelectedNodeId('client');
        setInspectorTab('metrics');
        await handleGraphQLRead();
        await sleep(220);
        await handleGraphQLRead();
      }
      await fetchStatus();
    } finally {
      setBusy(false);
    }
  };

  const handleInspectNode = (nodeId, tab = 'overview') => {
    setSelectedNodeId(nodeId);
    setInspectorTab(tab);
  };

  // Tutorial helpers
  const activeTutorial = useMemo(
    () => TUTORIALS.find((t) => t.id === tutorialId) || TUTORIALS[0],
    [tutorialId]
  );
  const activeStep = activeTutorial.steps[stepIndex] || activeTutorial.steps[0];

  const resetStepTracking = useCallback(() => {
    setStepStartTraceId(traceSeqRef.current - 1);
    setHadBacklogInStep(false);
  }, []);

  const handleToggleTutorial = () => {
    setTutorialActive((prev) => {
      const next = !prev;
      if (next) {
        setTutorialId(selectedScenarioId);
        setStepIndex(0);
        resetStepTracking();
      }
      return next;
    });
  };

  const handleSelectTutorial = (id) => {
    setTutorialId(id);
    setStepIndex(0);
    resetStepTracking();
  };

  const handlePrevStep = () => {
    if (stepIndex > 0) {
      setStepIndex((i) => i - 1);
      resetStepTracking();
    }
  };

  const handleNextStep = () => {
    if (stepIndex < activeTutorial.steps.length - 1) {
      setStepIndex((i) => i + 1);
      resetStepTracking();
      return;
    }
    const currentIdx = TUTORIALS.findIndex((t) => t.id === activeTutorial.id);
    if (currentIdx < TUTORIALS.length - 1) {
      setTutorialId(TUTORIALS[currentIdx + 1].id);
      setStepIndex(0);
      resetStepTracking();
    } else {
      setTutorialActive(false);
    }
  };

  const handleTutorialQuickAction = async (action) => {
    if (!action) return;
    setBusy(true);
    try {
      if (action.type === 'crash-api-1') {
        await handleChaosAction({ target: 'api-1', down: true });
      } else if (action.type === 'inspect-lb-source') {
        setSelectedNodeId('lb');
        setInspectorTab('source');
      } else if (action.type === 'setup-cold-cache') {
        await handleFlushRedis();
        await handleChaosAction({ target: 'all-apis', dbLatencyMs: 500 });
        setBypassCdn(true);
      } else if (action.type === 'pause-worker') {
        await handleChaosAction({ target: 'worker', paused: true });
      } else if (action.type === 'resume-worker') {
        await handleChaosAction({ target: 'worker', paused: false });
      } else if (action.type === 'inspect-cdn-source') {
        setSelectedNodeId('cdn');
        setInspectorTab('source');
      } else if (action.type === 'reset-clean') {
        await handleResetFaults();
        setBypassCdn(true);
      } else if (action.type === 'inspect-api-source') {
        setSelectedNodeId('api-1');
        setInspectorTab('source');
      } else if (action.type === 'flush-redis') {
        await handleFlushRedis();
      } else if (action.type === 'clear-apollo-cache') {
        await handleClearApolloCache();
      }
    } finally {
      setBusy(false);
    }
  };

  const tutorialEvaluation = useMemo(() => {
    if (!tutorialActive || !activeStep) return null;
    const newTraces = traces.filter((t) => t.id > stepStartTraceId);
    return activeStep.evaluate({
      status,
      selectedNodeId,
      inspectorTab,
      bypassCdn,
      newTraces,
      hadBacklogInStep,
      apolloStats,
      apolloClearedAtTraceId,
      stepStartTraceId,
    });
  }, [
    tutorialActive,
    activeStep,
    traces,
    stepStartTraceId,
    status,
    selectedNodeId,
    inspectorTab,
    bypassCdn,
    hadBacklogInStep,
    apolloStats,
    apolloClearedAtTraceId,
  ]);

  const tutorialTarget = tutorialActive ? tutorialEvaluation?.target || null : null;
  const tutorialTargetNodeId =
    tutorialTarget?.type === 'node' ? tutorialTarget.id : null;

  // Render the System Design Wiki when navigating to #/docs[/<slug>]
  if (routeHash.startsWith('#/docs')) {
    const slug = routeHash.replace(/^#\/docs\/?/, '') || 'client-server-http';
    return (
      <DocsPage
        slug={slug}
        onNavigate={(nextSlug) => {
          window.location.hash = `#/docs/${nextSlug}`;
        }}
        onBackToSandbox={() => {
          window.location.hash = '#/';
        }}
      />
    );
  }

  // Render the Read-Only Annotated Code Viewer when navigating to #/code?path=...
  if (routeHash.startsWith('#/code')) {
    const queryIdx = routeHash.indexOf('?');
    const params = new URLSearchParams(queryIdx >= 0 ? routeHash.slice(queryIdx + 1) : '');
    const filePath = params.get('path') || 'docker-compose.yml';
    const initialAnchor = params.get('anchor') || null;
    return (
      <CodeViewerPage
        filePath={filePath}
        initialAnchor={initialAnchor}
        controlPlaneUrl={CONTROL_PLANE_URL}
        onSelectFile={(nextPath) => {
          window.location.hash = `#/code?path=${encodeURIComponent(nextPath)}`;
        }}
        onBackToSandbox={() => {
          window.location.hash = '#/';
        }}
      />
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      <SimulationBar
        controlOnline={controlOnline}
        selectedItemId={selectedItemId}
        onSelectItemId={setSelectedItemId}
        bypassCdn={bypassCdn}
        onToggleBypassCdn={setBypassCdn}
        busy={busy}
        onSendRead={handleSendRead}
        onGraphQLRead={handleGraphQLRead}
        onSendWrite={handleSendWrite}
        onEnqueueJob={handleEnqueueJob}
        onTrafficBurst={handleTrafficBurst}
        selectedScenarioId={selectedScenarioId}
        onSelectScenarioId={setSelectedScenarioId}
        onTriggerScenario={handleTriggerScenario}
        onResetFaults={handleResetFaults}
        showHint={showHint}
        onToggleHint={() => setShowHint((v) => !v)}
        onInspectNode={handleInspectNode}
        tutorialActive={tutorialActive}
        onToggleTutorial={handleToggleTutorial}
        tutorialTarget={tutorialTarget}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 min-w-0 h-full relative">
          <ArchitectureGraph
            status={status}
            apolloStats={apolloStats}
            selectedNodeId={selectedNodeId}
            onSelectNode={(id) => {
              setSelectedNodeId(id);
            }}
            activeTrace={activeTrace}
            inFlight={inFlight}
            tutorialTargetNodeId={tutorialTargetNodeId}
            onClearActiveTrace={() => highlightTrace(null, { pinned: true })}
          />

          {tutorialActive && (
            <TutorialOverlay
              tutorials={TUTORIALS}
              tutorial={activeTutorial}
              stepIndex={stepIndex}
              evaluation={tutorialEvaluation}
              onSelectTutorial={handleSelectTutorial}
              onPrevStep={handlePrevStep}
              onNextStep={handleNextStep}
              onQuickAction={handleTutorialQuickAction}
              onExit={() => setTutorialActive(false)}
            />
          )}
        </div>

        {selectedNodeId && (
          <InspectorDrawer
            nodeId={selectedNodeId}
            activeTab={inspectorTab}
            onChangeTab={setInspectorTab}
            status={status}
            controlPlaneUrl={CONTROL_PLANE_URL}
            onClose={() => setSelectedNodeId(null)}
            onChaosAction={handleChaosAction}
            onFlushRedis={handleFlushRedis}
            apolloStats={apolloStats}
            apolloPolicy={apolloPolicy}
            onChangeApolloPolicy={setApolloPolicy}
            onClearApolloCache={handleClearApolloCache}
            tutorialTarget={tutorialTarget}
          />
        )}
      </div>

      <TraceLog
        traces={traces}
        activeTraceId={activeTrace?.id}
        onReplayTrace={(t) => highlightTrace(t, { pinned: true })}
        onClearTraces={() => {
          setTraces([]);
          highlightTrace(null, { pinned: true });
        }}
      />
    </div>
  );
}
