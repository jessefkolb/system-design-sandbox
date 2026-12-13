import React, { useState } from 'react';
import {
  GraduationCap,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  BookOpen,
  ExternalLink,
  Minus,
  Maximize2,
  X,
} from 'lucide-react';

export default function TutorialOverlay({
  tutorials,
  tutorial,
  stepIndex,
  evaluation,
  onSelectTutorial,
  onPrevStep,
  onNextStep,
  onQuickAction,
  onExit,
}) {
  const [minimized, setMinimized] = useState(false);

  if (!tutorial) return null;

  const step = tutorial.steps[stepIndex];
  const totalSteps = tutorial.steps.length;
  const isLastStep = stepIndex === totalSteps - 1;
  const isLastTutorial = tutorials.findIndex((t) => t.id === tutorial.id) === tutorials.length - 1;
  const completed = Boolean(evaluation?.completed);
  const observation = evaluation?.observation;

  if (minimized) {
    return (
      <div className="absolute bottom-14 left-4 z-20 flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-slate-900/95 backdrop-blur border border-sky-500/40 shadow-2xl text-sm">
        <GraduationCap className="w-4 h-4 text-sky-400" />
        <span className="font-semibold text-slate-100">
          Tutorial: Step {stepIndex + 1}/{totalSteps}
        </span>
        <button
          onClick={() => setMinimized(false)}
          className="p-1 rounded hover:bg-slate-800 text-slate-300"
          title="Expand tutorial guide"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
        <button
          onClick={onExit}
          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs"
        >
          Exit
        </button>
      </div>
    );
  }

  return (
    <div className="absolute bottom-14 left-4 z-20 w-[430px] max-w-[92vw] rounded-xl bg-slate-900/95 backdrop-blur-md border border-sky-500/40 shadow-2xl text-slate-100 overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <GraduationCap className="w-4 h-4 text-sky-400 shrink-0" />
          <select
            value={tutorial.id}
            onChange={(e) => onSelectTutorial(e.target.value)}
            className="bg-slate-900 border border-slate-700 text-[13px] font-semibold text-slate-100 rounded-md px-2.5 py-1 truncate max-w-[235px] focus:outline-none focus:border-sky-400"
          >
            {tutorials.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => setMinimized(true)}
            className="p-1 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800"
            title="Minimize tutorial card"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            onClick={onExit}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition"
            title="Exit Tutorial Mode (Esc)"
          >
            <X className="w-3.5 h-3.5" />
            Exit
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="h-1 bg-slate-800">
        <div
          className="h-full bg-sky-400 transition-all duration-300"
          style={{ width: `${((stepIndex + (completed ? 1 : 0.35)) / totalSteps) * 100}%` }}
        />
      </div>

      {/* Step Body */}
      <div className="p-4 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="uppercase tracking-wider font-semibold text-sky-400">
            Step {stepIndex + 1} of {totalSteps}
          </span>
          {completed ? (
            <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
              <CheckCircle2 className="w-4 h-4" />
              Observed
            </span>
          ) : (
            <span className="text-slate-400">Waiting for action...</span>
          )}
        </div>

        <div>
          <h3 className="text-base font-bold text-slate-100">{step.title}</h3>
          <p className="text-sm text-slate-200 mt-1 leading-relaxed">{step.instruction}</p>
        </div>

        {/* Real-time Telemetry Observation */}
        {observation && (
          <div
            className={`p-3 rounded-lg border text-[13px] leading-relaxed ${
              completed
                ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-200'
                : 'bg-sky-950/50 border-sky-800/70 text-sky-200'
            }`}
          >
            <span className="font-semibold mr-1">Live:</span>
            {observation}
          </div>
        )}

        <div className="space-y-2">
          <p className="text-xs text-slate-400 leading-relaxed">
            <strong className="text-slate-300">Why:</strong> {step.why}
          </p>

          {/* More Info Wiki Links (opens in new tab) */}
          {step.docSlug && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <a
                href={`#/docs/${step.docSlug}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-sky-950/80 hover:bg-sky-900 border border-sky-700/70 text-xs font-medium text-sky-300 transition"
              >
                <BookOpen className="w-3.5 h-3.5" />
                More info
                <ExternalLink className="w-3 h-3 opacity-80" />
              </a>

              {step.extraDocs?.map((doc) => (
                <a
                  key={doc.slug}
                  href={`#/docs/${doc.slug}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-xs text-slate-300 transition"
                >
                  {doc.label}
                  <ExternalLink className="w-3 h-3 opacity-70" />
                </a>
              ))}
            </div>
          )}
        </div>

        {/* Footer Navigation */}
        <div className="pt-1 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              onClick={onPrevStep}
              disabled={stepIndex === 0}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-slate-700 text-[13px] text-slate-200 transition"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>

            {step.quickAction && !completed && (
              <button
                onClick={() => onQuickAction(step.quickAction)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600/90 hover:bg-indigo-500 text-[13px] font-medium text-white transition"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {step.quickAction.label}
              </button>
            )}
          </div>

          <button
            onClick={onNextStep}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[13px] font-semibold transition ${
              completed
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-[0_0_12px_rgba(16,185,129,0.4)]'
                : 'bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200'
            }`}
          >
            {isLastStep ? (isLastTutorial ? 'Finish & Free Play' : 'Next Scenario') : 'Next Step'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
