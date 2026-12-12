import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Search,
  Lightbulb,
  FileCode2,
  Compass,
  Link2,
  ExternalLink,
  Code2,
} from 'lucide-react';
import { WIKI_CATEGORIES, WIKI_DOCS } from '../data/wikiDocs.js';

function WikiText({ text, onNavigate }) {
  const parts = useMemo(() => {
    const tokens = [];
    const regex = /\[\[([a-z0-9-]+)(?:\|([^\]]+))?\]\]/g;
    let lastIndex = 0;
    let match;
    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        tokens.push({ type: 'text', value: text.slice(lastIndex, match.index) });
      }
      const slug = match[1];
      const doc = WIKI_DOCS[slug];
      const label = match[2] || doc?.title || slug;
      tokens.push({ type: 'link', slug, label, valid: Boolean(doc) });
      lastIndex = regex.lastIndex;
    }
    if (lastIndex < text.length) {
      tokens.push({ type: 'text', value: text.slice(lastIndex) });
    }
    return tokens;
  }, [text]);

  return (
    <>
      {parts.map((part, idx) =>
        part.type === 'link' && part.valid ? (
          <a
            key={`${part.slug}-${idx}`}
            href={`#/docs/${part.slug}`}
            onClick={(e) => {
              e.preventDefault();
              onNavigate(part.slug);
            }}
            className="text-sky-400 hover:text-sky-300 underline decoration-sky-500/40 underline-offset-2 font-medium"
          >
            {part.label}
          </a>
        ) : (
          <React.Fragment key={idx}>{part.value || part.label}</React.Fragment>
        )
      )}
    </>
  );
}

export default function DocsPage({ slug, onNavigate, onBackToSandbox }) {
  const [search, setSearch] = useState('');
  const allDocs = useMemo(() => Object.values(WIKI_DOCS), []);
  const activeDoc = WIKI_DOCS[slug] || WIKI_DOCS['client-server-http'];

  const filteredByCategory = useMemo(() => {
    const q = search.trim().toLowerCase();
    const groups = {};
    for (const cat of WIKI_CATEGORIES) {
      groups[cat] = [];
    }
    for (const doc of allDocs) {
      if (
        q &&
        !doc.title.toLowerCase().includes(q) &&
        !doc.tldr.toLowerCase().includes(q) &&
        !doc.category.toLowerCase().includes(q)
      ) {
        continue;
      }
      if (!groups[doc.category]) groups[doc.category] = [];
      groups[doc.category].push(doc);
    }
    return groups;
  }, [allDocs, search]);

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      {/* Top Bar */}
      <header className="h-14 px-5 bg-slate-900 border-b border-slate-800 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-4">
          <a
            href="#/"
            onClick={(e) => {
              e.preventDefault();
              onBackToSandbox();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Live Sandbox
          </a>
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-sky-400" />
            <span className="text-sm font-bold text-slate-100">System Design Wiki</span>
            <span className="text-slate-600">/</span>
            <span className="text-xs text-slate-400">{activeDoc.category}</span>
            <span className="text-slate-600">/</span>
            <span className="text-xs text-sky-300 font-medium truncate max-w-[260px]">
              {activeDoc.title}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <a
            href="#/code?path=docker-compose.yml"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-emerald-300 transition"
            title="Browse all repository files in Read-Only Annotated Code Viewer"
          >
            <Code2 className="w-3.5 h-3.5" />
            Browse Code
            <ExternalLink className="w-3 h-3 opacity-80" />
          </a>
          <span className="text-xs text-slate-400 hidden md:inline">
            Beginner-friendly architecture reference • {allDocs.length} articles
          </span>
        </div>
      </header>

      {/* Main Split */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Sidebar */}
        <aside className="w-72 bg-slate-900/60 border-r border-slate-800 flex flex-col shrink-0">
          <div className="p-3 border-b border-slate-800">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search concepts..."
                className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>

          <nav className="flex-1 overflow-y-auto p-3 space-y-5">
            {WIKI_CATEGORIES.map((category) => {
              const items = filteredByCategory[category] || [];
              if (items.length === 0) return null;
              return (
                <div key={category}>
                  <div className="px-2 mb-1.5 text-[10px] uppercase tracking-wider font-semibold text-slate-500">
                    {category}
                  </div>
                  <ul className="space-y-0.5">
                    {items.map((doc) => {
                      const active = doc.slug === activeDoc.slug;
                      return (
                        <li key={doc.slug}>
                          <a
                            href={`#/docs/${doc.slug}`}
                            onClick={(e) => {
                              e.preventDefault();
                              onNavigate(doc.slug);
                            }}
                            className={`block px-2.5 py-1.5 rounded-lg text-xs transition ${
                              active
                                ? 'bg-sky-950/80 border border-sky-700/60 text-sky-200 font-semibold'
                                : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                            }`}
                          >
                            {doc.title}
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </nav>
        </aside>

        {/* Article Content */}
        <main className="flex-1 overflow-y-auto px-6 py-8 md:px-12">
          <article className="max-w-3xl mx-auto space-y-6">
            <div>
              <span className="inline-block px-2.5 py-0.5 rounded-full bg-sky-950 border border-sky-800 text-[11px] font-semibold text-sky-300 mb-2">
                {activeDoc.category}
              </span>
              <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-white">
                {activeDoc.title}
              </h1>
            </div>

            {/* TL;DR */}
            <div className="p-4 rounded-xl bg-sky-950/35 border border-sky-800/60 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-sky-300">
                <Compass className="w-3.5 h-3.5" />
                In Plain English (TL;DR)
              </div>
              <p className="text-sm text-slate-200 leading-relaxed">{activeDoc.tldr}</p>
            </div>

            {/* Real-World Analogy */}
            <div className="p-4 rounded-xl bg-amber-950/25 border border-amber-800/50 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
                <Lightbulb className="w-3.5 h-3.5" />
                Real-World Analogy
              </div>
              <p className="text-sm text-slate-200 leading-relaxed">{activeDoc.analogy}</p>
            </div>

            {/* Sections */}
            <div className="space-y-6 pt-2">
              {activeDoc.sections.map((sec) => (
                <section key={sec.heading} className="space-y-2">
                  <h2 className="text-lg font-bold text-slate-100 border-b border-slate-800 pb-1.5">
                    {sec.heading}
                  </h2>
                  <p className="text-sm text-slate-300 leading-7">
                    <WikiText text={sec.body} onNavigate={onNavigate} />
                  </p>
                </section>
              ))}
            </div>

            {/* In This Sandbox */}
            {activeDoc.inThisSandbox && (
              <section className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
                  <FileCode2 className="w-4 h-4" />
                  See It Live In This Sandbox
                </div>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {activeDoc.inThisSandbox.summary}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {activeDoc.inThisSandbox.files.map((f) => (
                    <a
                      key={f}
                      href={`#/code?path=${encodeURIComponent(f)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-950 hover:bg-slate-800 border border-slate-700 hover:border-sky-500/70 font-mono text-xs text-sky-300 transition"
                      title={`Open ${f} in Read-Only Annotated Code Viewer`}
                    >
                      <span>{f}</span>
                      <ExternalLink className="w-3 h-3 opacity-80" />
                    </a>
                  ))}
                </div>
              </section>
            )}

            {/* Related Concepts */}
            {activeDoc.related?.length > 0 && (
              <section className="pt-2 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
                  <Link2 className="w-3.5 h-3.5" />
                  Related Concepts
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {activeDoc.related.map((relSlug) => {
                    const rel = WIKI_DOCS[relSlug];
                    if (!rel) return null;
                    return (
                      <a
                        key={rel.slug}
                        href={`#/docs/${rel.slug}`}
                        onClick={(e) => {
                          e.preventDefault();
                          onNavigate(rel.slug);
                        }}
                        className="p-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 hover:border-sky-600/60 transition block"
                      >
                        <div className="text-[10px] uppercase tracking-wider text-sky-400 font-semibold">
                          {rel.category}
                        </div>
                        <div className="text-xs font-bold text-slate-100 mt-1">{rel.title}</div>
                      </a>
                    );
                  })}
                </div>
              </section>
            )}
          </article>
        </main>
      </div>
    </div>
  );
}
