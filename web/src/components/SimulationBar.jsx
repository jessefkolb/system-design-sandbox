import React from 'react';
import {
  Play,
  PenLine,
  Send,
  Zap,
  Flame,
  RotateCcw,
  HelpCircle,
  FileCode2,
  GraduationCap,
  Layers,
  BookOpen,
  X,
} from 'lucide-react';
import { SCENARIOS } from '../data/nodeMetadata.js';

export default function SimulationBar({
  controlOnline,
  selectedItemId,
  onSelectItemId,
  bypassCdn,
  onToggleBypassCdn,
  busy,
  onSendRead,
  onGraphQLRead,
  onSendWrite,
  onEnqueueJob,
  onTrafficBurst,
  selectedScenarioId,
  onSelectScenarioId,
  onTriggerScenario,
  onResetFaults,
  showHint,
  onToggleHint,
  onInspectNode,
  tutorialActive,
  onToggleTutorial,
  tutorialTarget,
}) {
  const activeScenario = SCENARIOS.find((s) => s.id === selectedScenarioId) || SCENARIOS[0];

  const spotlightClass = (id) =>
    tutorialTarget?.type === 'button' && tutorialTarget?.id === id
      ? 'ring-2 ring-sky-400 ring-offset-2 ring-offset-slate-900 animate-pulse'
      : '';

  return (
    <header className="bg-slate-900 border-b border-slate-800 px-4 py-2.5 shrink-0 z-20">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Brand & Control Plane Status */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-sky-400 shadow-[0_0_8px_#38bdf8]" />
            <h1 className="text-base font-bold tracking-tight text-slate-100">
              System Design Sandbox
            </h1>
          </div>
          <span
            className={`text-xs px-2.5 py-0.5 rounded-full border ${
              controlOnline
                ? 'bg-emerald-950/60 border-emerald-800/70 text-emerald-300'
                : 'bg-red-950/70 border-red-800 text-red-300'
            }`}
          >
            {controlOnline ? 'Live Stack Connected' : 'Control Plane Offline'}
          </span>
        </div>

        {/* Traffic Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedItemId}
            onChange={(e) => onSelectItemId(Number(e.target.value))}
            className="bg-slate-800 border border-slate-700 text-slate-200 text-[13px] rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-sky-500"
            title="Select Item ID for Read/Write"
          >
            <option value={1}>Item #1 (Distributed Lock)</option>
            <option value={2}>Item #2 (Consistent Hash Ring)</option>
            <option value={3}>Item #3 (Write-Ahead Log)</option>
            <option value={4}>Item #4 (Bloom Filter)</option>
            <option value={5}>Item #5 (Raft Consensus)</option>
          </select>

          <label
            className={`flex items-center gap-2 text-[13px] text-slate-300 bg-slate-800/70 border border-slate-700/80 rounded-lg px-3 py-1.5 cursor-pointer select-none hover:border-slate-600 ${spotlightClass(
              'bypass-cdn'
            )}`}
          >
            <input
              type="checkbox"
              checked={bypassCdn}
              onChange={(e) => onToggleBypassCdn(e.target.checked)}
              className="accent-sky-400 rounded w-3.5 h-3.5"
            />
            Bypass CDN
          </label>

          <button
            onClick={() => onSendRead()}
            disabled={busy}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-[13px] font-medium text-white transition ${spotlightClass(
              'send-read'
            )}`}
          >
            <Play className="w-4 h-4" />
            Send Read (GET)
          </button>

          <button
            onClick={onGraphQLRead}
            disabled={busy}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-[13px] font-medium text-white transition ${spotlightClass(
              'graphql-read'
            )}`}
            title="Query item via Apollo Client (/graphql) using InMemoryCache"
          >
            <Layers className="w-4 h-4" />
            GraphQL Read
          </button>

          <button
            onClick={onSendWrite}
            disabled={busy}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-[13px] font-medium text-white transition ${spotlightClass(
              'send-write'
            )}`}
          >
            <PenLine className="w-4 h-4" />
            Send Write (POST)
          </button>

          <button
            onClick={onEnqueueJob}
            disabled={busy}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-[13px] font-medium text-white transition ${spotlightClass(
              'enqueue-job'
            )}`}
          >
            <Send className="w-4 h-4" />
            Enqueue Job (Async)
          </button>

          <button
            onClick={onTrafficBurst}
            disabled={busy}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-[13px] font-medium text-white transition ${spotlightClass(
              'traffic-burst'
            )}`}
          >
            <Zap className="w-4 h-4" />
            Traffic Burst (20x)
          </button>
        </div>

        {/* Tutorial, Docs & Scenario Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="#/docs/client-server-http"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[13px] font-medium text-slate-200 transition"
            title="Open beginner-friendly System Design Wiki in a new tab"
          >
            <BookOpen className="w-4 h-4 text-sky-400" />
            Docs
          </a>

          <button
            onClick={onToggleTutorial}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[13px] font-semibold transition ${
              tutorialActive
                ? 'bg-sky-600 hover:bg-sky-500 border-sky-400 text-white shadow-[0_0_12px_rgba(56,189,248,0.35)]'
                : 'bg-slate-800 hover:bg-slate-700 border-sky-700/60 text-sky-300'
            }`}
          >
            <GraduationCap className="w-4 h-4" />
            {tutorialActive ? 'Exit Tutorial Mode' : 'Tutorial Mode'}
          </button>

          {!tutorialActive && (
            <>
              <select
                value={selectedScenarioId}
                onChange={(e) => onSelectScenarioId(e.target.value)}
                className="bg-slate-800 border border-slate-700 text-slate-200 text-[13px] rounded-lg px-2.5 py-1.5 max-w-[235px] focus:outline-none focus:border-rose-500"
              >
                {SCENARIOS.map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.name}
                  </option>
                ))}
              </select>

              <button
                onClick={() => onTriggerScenario(activeScenario.id)}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-[13px] font-medium text-white transition"
              >
                <Flame className="w-4 h-4" />
                Trigger Fault
              </button>
            </>
          )}

          <button
            onClick={onResetFaults}
            disabled={busy}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[13px] font-medium text-slate-200 transition ${spotlightClass(
              'reset-faults'
            )}`}
            title="Reset all simulated API crashes, DB latency, and worker pauses"
          >
            <RotateCcw className="w-4 h-4" />
            Reset
          </button>

          {!tutorialActive && (
            <button
              onClick={onToggleHint}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[13px] font-medium transition ${
                showHint
                  ? 'bg-sky-950 border-sky-600 text-sky-200'
                  : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
              }`}
            >
              <HelpCircle className="w-4 h-4" />
              Hint / How to Fix
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Scenario Hint Banner (Free-Play Mode only) */}
      {!tutorialActive && showHint && activeScenario && (
        <div className="mt-2.5 p-3.5 rounded-lg bg-slate-950/90 border border-sky-800/60 flex items-start justify-between gap-4">
          <div className="space-y-1.5 text-sm">
            <div className="font-semibold text-sky-300 flex items-center gap-2">
              <span>{activeScenario.name}</span>
              <span className="text-xs px-2 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-800/60">
                Fault: {activeScenario.faultLabel}
              </span>
            </div>
            <p className="text-slate-300">{activeScenario.summary}</p>
            <p className="text-slate-400 leading-relaxed">
              <strong className="text-slate-200">What to observe &amp; fix:</strong>{' '}
              {activeScenario.hint}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => onInspectNode(activeScenario.focusNode, 'source')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[13px] text-sky-300"
            >
              <FileCode2 className="w-4 h-4" />
              Inspect {activeScenario.focusNode} Config
            </button>
            <button
              onClick={onToggleHint}
              className="p-1 text-slate-400 hover:text-slate-200"
              aria-label="Close hint"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
