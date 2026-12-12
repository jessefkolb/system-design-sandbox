import React, { useCallback, useEffect, useMemo, useState } from 'react';
import hljs from 'highlight.js';
import {
  ArrowLeft,
  BookOpen,
  Code2,
  ExternalLink,
  FileCode2,
  FolderOpen,
  HelpCircle,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { CODE_ANNOTATIONS, resolveFileBlocks } from '../data/codeAnnotations.js';
import { WIKI_DOCS } from '../data/wikiDocs.js';

const FALLBACK_FILES = [
  'docker-compose.yml',
  'README.md',
  'infra/cdn/nginx.conf',
  'infra/lb/nginx.conf',
  'infra/postgres/init.sql',
  'services/api/server.js',
  'services/api/graphql.js',
  'services/worker/worker.js',
  'services/control-plane/server.js',
  'web/src/App.jsx',
  'web/src/apolloClient.js',
];

function inferLanguage(filePath) {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('nginx.conf')) return 'nginx';
  if (lower.endsWith('dockerfile') || lower.includes('/dockerfile')) return 'dockerfile';
  if (lower.endsWith('.sql')) return 'sql';
  if (lower.endsWith('.yml') || lower.endsWith('.yaml')) return 'yaml';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.html')) return 'xml';
  if (lower.endsWith('.md')) return 'markdown';
  if (lower.endsWith('.js') || lower.endsWith('.jsx')) return 'javascript';
  return null;
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function splitHighlightedHtmlByLines(content, filePath) {
  const lang = inferLanguage(filePath);
  let highlighted = '';
  try {
    if (lang && hljs.getLanguage(lang)) {
      highlighted = hljs.highlight(content, { language: lang }).value;
    } else {
      highlighted = hljs.highlightAuto(content).value;
    }
  } catch {
    highlighted = escapeHtml(content);
  }

  const rawLines = highlighted.split(/\r?\n/);
  const result = [];
  let openTags = [];
  const tokenRegex = /<span\b[^>]*>|<\/span>/g;

  for (const rawLine of rawLines) {
    const prefix = openTags.join('');
    let match;
    tokenRegex.lastIndex = 0;
    while ((match = tokenRegex.exec(rawLine)) !== null) {
      if (match[0] === '</span>') {
        openTags.pop();
      } else {
        openTags.push(match[0]);
      }
    }
    const suffix = '</span>'.repeat(openTags.length);
    result.push(prefix + rawLine + suffix);
  }

  return result;
}

function InlineWikiText({ text }) {
  const tokens = useMemo(() => {
    const parts = [];
    const regex = /\[\[([a-z0-9-]+)(?:\|([^\]]+))?\]\]/g;
    let last = 0;
    let match;
    while ((match = regex.exec(text)) !== null) {
      if (match.index > last) {
        parts.push({ type: 'text', value: text.slice(last, match.index) });
      }
      const slug = match[1];
      const doc = WIKI_DOCS[slug];
      parts.push({
        type: 'link',
        slug,
        label: match[2] || doc?.title || slug,
        valid: Boolean(doc),
      });
      last = regex.lastIndex;
    }
    if (last < text.length) {
      parts.push({ type: 'text', value: text.slice(last) });
    }
    return parts;
  }, [text]);

  return (
    <>
      {tokens.map((p, idx) =>
        p.type === 'link' && p.valid ? (
          <a
            key={`${p.slug}-${idx}`}
            href={`#/docs/${p.slug}`}
            target="_blank"
            rel="noreferrer"
            className="text-sky-400 hover:text-sky-300 underline decoration-sky-500/40 underline-offset-2 font-medium"
          >
            {p.label}
          </a>
        ) : (
          <React.Fragment key={idx}>{p.value || p.label}</React.Fragment>
        )
      )}
    </>
  );
}

export default function CodeViewerPage({
  filePath,
  initialAnchor,
  controlPlaneUrl,
  onSelectFile,
  onBackToSandbox,
}) {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [fileTree, setFileTree] = useState(FALLBACK_FILES);
  const [treeFilter, setTreeFilter] = useState('');
  const [fileData, setFileData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [openNotes, setOpenNotes] = useState(() =>
    initialAnchor ? { [initialAnchor]: true } : {}
  );

  // Sync initialAnchor when navigating to a new anchor/file
  useEffect(() => {
    if (initialAnchor) {
      setOpenNotes({ [initialAnchor]: true });
    } else {
      setOpenNotes({});
    }
  }, [filePath, initialAnchor]);

  // Fetch repository file tree
  useEffect(() => {
    let active = true;
    fetch(`${controlPlaneUrl}/control/files/tree`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (active && Array.isArray(data.files) && data.files.length > 0) {
          setFileTree(data.files);
        }
      })
      .catch(() => {
        // Keep FALLBACK_FILES if control plane is offline
      });
    return () => {
      active = false;
    };
  }, [controlPlaneUrl]);

  const loadFile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${controlPlaneUrl}/control/files?path=${encodeURIComponent(filePath)}`
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      setFileData(data);
    } catch (err) {
      setError(err.message);
      setFileData(null);
    } finally {
      setLoading(false);
    }
  }, [controlPlaneUrl, filePath]);

  useEffect(() => {
    loadFile();
  }, [loadFile]);

  const { lines, blocks } = useMemo(
    () => resolveFileBlocks(fileData?.content || '', filePath),
    [fileData, filePath]
  );

  const highlightedLines = useMemo(
    () => (fileData?.content ? splitHighlightedHtmlByLines(fileData.content, filePath) : []),
    [fileData, filePath]
  );

  // Scroll target anchor block into view after content loads
  useEffect(() => {
    if (!initialAnchor || !fileData?.content) return;
    const timer = setTimeout(() => {
      const el = document.getElementById(`code-block-${initialAnchor}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 80);
    return () => clearTimeout(timer);
  }, [initialAnchor, fileData]);

  const annotationCount = useMemo(
    () => blocks.filter((b) => b.type === 'annotated').length,
    [blocks]
  );

  const allExpanded = useMemo(() => {
    if (annotationCount === 0) return false;
    return blocks
      .filter((b) => b.type === 'annotated')
      .every((b) => Boolean(openNotes[b.annotation.id]));
  }, [blocks, openNotes, annotationCount]);

  const toggleExpandAll = () => {
    if (allExpanded) {
      setOpenNotes({});
    } else {
      const next = {};
      for (const b of blocks) {
        if (b.type === 'annotated') next[b.annotation.id] = true;
      }
      setOpenNotes(next);
    }
  };

  const groupedTree = useMemo(() => {
    const q = treeFilter.trim().toLowerCase();
    const groups = { Root: [], 'infra/': [], 'services/': [], 'web/': [], Other: [] };
    for (const f of fileTree) {
      if (q && !f.toLowerCase().includes(q)) continue;
      if (!f.includes('/')) groups.Root.push(f);
      else if (f.startsWith('infra/')) groups['infra/'].push(f);
      else if (f.startsWith('services/')) groups['services/'].push(f);
      else if (f.startsWith('web/')) groups['web/'].push(f);
      else groups.Other.push(f);
    }
    return groups;
  }, [fileTree, treeFilter]);

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      {/* Top Bar */}
      <header className="h-14 px-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={() => setSidebarOpen((v) => !v)}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300"
            title="Toggle repository file tree"
          >
            {sidebarOpen ? (
              <PanelLeftClose className="w-4 h-4" />
            ) : (
              <PanelLeftOpen className="w-4 h-4" />
            )}
          </button>

          <a
            href="#/"
            onClick={(e) => {
              e.preventDefault();
              onBackToSandbox();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Sandbox
          </a>

          <a
            href="#/docs/client-server-http"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-sky-300 transition shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5" />
            Wiki
            <ExternalLink className="w-2.5 h-2.5 opacity-75" />
          </a>

          <div className="flex items-center gap-2 min-w-0 pl-1">
            <Code2 className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="font-mono text-xs sm:text-sm font-semibold text-slate-100 truncate">
              {filePath}
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-[10px] text-slate-300 shrink-0">
              <Lock className="w-2.5 h-2.5 text-amber-400" />
              Read-Only
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {annotationCount > 0 && (
            <button
              onClick={toggleExpandAll}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-sky-300 transition"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              {allExpanded ? `Collapse Notes (${annotationCount})` : `Expand All Notes (${annotationCount})`}
            </button>
          )}

          <button
            onClick={loadFile}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </header>

      {/* Main Split */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Repository File Explorer Sidebar */}
        {sidebarOpen && (
          <aside className="w-64 bg-slate-900/70 border-r border-slate-800 flex flex-col shrink-0">
            <div className="p-2.5 border-b border-slate-800">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={treeFilter}
                  onChange={(e) => setTreeFilter(e.target.value)}
                  placeholder="Filter repo files..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-2.5 py-1 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
              {Object.entries(groupedTree).map(([group, files]) => {
                if (files.length === 0) return null;
                return (
                  <div key={group}>
                    <div className="px-2 mb-1 flex items-center gap-1.5 text-[10px] uppercase tracking-wider font-semibold text-slate-500">
                      <FolderOpen className="w-3 h-3" />
                      {group}
                    </div>
                    <ul className="space-y-0.5">
                      {files.map((f) => {
                        const active = f === filePath;
                        const noteCount = CODE_ANNOTATIONS[f]?.length || 0;
                        const displayName =
                          group === 'Root' || group === 'Other' ? f : f.slice(group.length);

                        return (
                          <li key={f} className="group flex items-center gap-1">
                            <a
                              href={`#/code?path=${encodeURIComponent(f)}`}
                              onClick={(e) => {
                                e.preventDefault();
                                onSelectFile(f);
                              }}
                              className={`flex-1 min-w-0 flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md font-mono text-[11px] transition ${
                                active
                                  ? 'bg-sky-950/80 border border-sky-700/60 text-sky-200 font-semibold'
                                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                              }`}
                              title={f}
                            >
                              <span className="flex items-center gap-1.5 min-w-0">
                                <FileCode2 className="w-3 h-3 text-slate-500 shrink-0" />
                                <span className="truncate">{displayName}</span>
                              </span>
                              {noteCount > 0 && (
                                <span className="px-1.5 py-0.2 rounded bg-sky-950 text-sky-300 border border-sky-800/60 text-[9px] shrink-0">
                                  {noteCount}
                                </span>
                              )}
                            </a>
                            <a
                              href={`#/code?path=${encodeURIComponent(f)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1 rounded text-slate-500 hover:text-sky-300 opacity-0 group-hover:opacity-100 transition"
                              title={`Open ${f} in a new tab`}
                            >
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          </aside>
        )}

        {/* Code + Side-by-Side Plain-English Annotations */}
        <main className="flex-1 overflow-y-auto bg-[#0d1117]">
          {error && (
            <div className="m-6 p-4 rounded-xl bg-red-950/60 border border-red-800 text-xs text-red-200 space-y-1">
              <div className="font-bold">Could not load {filePath} from Control Plane</div>
              <div>{error}</div>
              <div className="text-slate-400 pt-1">
                Ensure the Docker stack (specifically <code>control-plane</code> on port 4000) is running.
              </div>
            </div>
          )}

          {!error && fileData && (
            <div className="min-w-0 pb-16">
              {/* Sub-header metadata bar */}
              <div className="px-4 py-2 bg-slate-950/90 border-b border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400">
                <span>
                  {lines.length} lines • {fileData.size} bytes
                  {annotationCount > 0
                    ? ` • ${annotationCount} plain-English "More info" walkthrough notes available`
                    : ' • Raw read-only view'}
                </span>
                <span className="hidden md:inline">
                  Click any "More info" button beside a code block to inspect how it works
                </span>
              </div>

              {/* Blocks */}
              <div>
                {blocks.map((block, idx) => {
                  const isAnnotated = block.type === 'annotated';
                  const ann = block.annotation;
                  const isOpen = isAnnotated ? Boolean(openNotes[ann.id]) : false;

                  return (
                    <div
                      key={`${block.startLine}-${block.endLine}-${idx}`}
                      id={isAnnotated ? `code-block-${ann.id}` : undefined}
                      className={`grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] transition-colors ${
                        isAnnotated && isOpen
                          ? 'bg-sky-950/20 border-y border-sky-800/50'
                          : isAnnotated
                          ? 'hover:bg-slate-900/35'
                          : ''
                      }`}
                    >
                      {/* Left: Numbered Syntax-Highlighted Code Lines */}
                      <div
                        className={`overflow-x-auto font-mono text-[12px] leading-6 py-0.5 ${
                          isAnnotated && isOpen ? 'border-l-2 border-sky-400' : ''
                        }`}
                      >
                        {Array.from(
                          { length: block.endLine - block.startLine + 1 },
                          (_, offset) => {
                            const lineNum = block.startLine + offset;
                            const html = highlightedLines[lineNum - 1] ?? '';
                            return (
                              <div key={lineNum} className="flex px-2 hover:bg-slate-800/30">
                                <span className="w-11 shrink-0 text-right pr-3 text-slate-600 select-none">
                                  {lineNum}
                                </span>
                                <code
                                  className="hljs whitespace-pre !bg-transparent !p-0"
                                  dangerouslySetInnerHTML={{ __html: html || ' ' }}
                                />
                              </div>
                            );
                          }
                        )}
                      </div>

                      {/* Right: Unobtrusive More Info Button or Expanded Plain-English Card */}
                      <div className="border-t lg:border-t-0 lg:border-l border-slate-800/60 bg-slate-950/45 px-3 py-1.5 flex items-start">
                        {isAnnotated && !isOpen && (
                          <button
                            onClick={() =>
                              setOpenNotes((prev) => ({ ...prev, [ann.id]: true }))
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900/90 hover:bg-sky-950 border border-slate-700/80 hover:border-sky-500/60 text-[11px] text-slate-300 hover:text-sky-200 transition group"
                            title={ann.title}
                          >
                            <HelpCircle className="w-3.5 h-3.5 text-sky-400" />
                            <span>More info</span>
                            <span className="text-slate-500 group-hover:text-sky-300/80 truncate max-w-[190px]">
                              • {ann.title}
                            </span>
                          </button>
                        )}

                        {isAnnotated && isOpen && (
                          <div className="w-full rounded-xl bg-slate-900 border border-sky-500/50 shadow-xl p-3.5 space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="text-[10px] font-mono text-sky-400">
                                  Lines {block.startLine}–{block.endLine}
                                </div>
                                <h3 className="text-xs font-bold text-slate-100 mt-0.5">
                                  {ann.title}
                                </h3>
                              </div>
                              <button
                                onClick={() =>
                                  setOpenNotes((prev) => ({ ...prev, [ann.id]: false }))
                                }
                                className="p-1 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                                aria-label="Close note"
                                title="Close note"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <p className="text-xs text-slate-300 leading-relaxed">
                              <InlineWikiText text={ann.body} />
                            </p>

                            {/* Cross-file deep links (open in new tab) */}
                            {ann.codeLinks?.length > 0 && (
                              <div className="pt-1 space-y-1">
                                <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-500">
                                  Related Code (New Tab)
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {ann.codeLinks.map((cl) => (
                                    <a
                                      key={`${cl.path}-${cl.anchor}`}
                                      href={`#/code?path=${encodeURIComponent(
                                        cl.path
                                      )}&anchor=${encodeURIComponent(cl.anchor)}`}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 hover:border-sky-500/60 font-mono text-[10px] text-emerald-300 transition"
                                    >
                                      <FileCode2 className="w-2.5 h-2.5" />
                                      {cl.label}
                                      <ExternalLink className="w-2.5 h-2.5 opacity-75" />
                                    </a>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Wiki concept chips (open in new tab) */}
                            {ann.wikiSlugs?.length > 0 && (
                              <div className="pt-0.5 flex flex-wrap gap-1.5">
                                {ann.wikiSlugs.map((slug) => {
                                  const doc = WIKI_DOCS[slug];
                                  if (!doc) return null;
                                  return (
                                    <a
                                      key={slug}
                                      href={`#/docs/${slug}`}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-950/70 hover:bg-sky-900 border border-sky-800/70 text-[10px] text-sky-300 transition"
                                    >
                                      <BookOpen className="w-2.5 h-2.5" />
                                      {doc.title}
                                      <ExternalLink className="w-2.5 h-2.5 opacity-75" />
                                    </a>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
