const stages = [
  ['01', 'Mortgage core', 'An independent home for authoritative mortgage workflows.'],
  ['02', 'Integrations', 'An event boundary for future CRM and loan system connections.'],
  ['03', 'AI agents', 'A separate workspace for future assistive intelligence.'],
];

export default function Home() {
  return (
    <>
      <a href="#main" className="skip-link">Skip to content</a>
      <header className="mx-auto flex max-w-7xl items-center justify-between px-6 py-7 lg:px-12">
        <a href="#" aria-label="Maestro AI home" className="flex items-center gap-3 text-xl font-semibold tracking-tight">
          <span className="brand-mark" aria-hidden="true">M</span> Maestro<span className="font-normal opacity-60">AI</span>
        </a>
        <nav aria-label="Main navigation" className="flex items-center gap-5 text-sm">
          <a className="nav-link hidden sm:inline" href="#platform">The platform</a>
          <a className="nav-link" href="#foundation">Our foundation <span aria-hidden="true">↗</span></a>
        </nav>
      </header>
      <main id="main">
        <section className="mx-auto grid max-w-7xl items-center gap-16 px-6 pb-24 pt-16 lg:grid-cols-[1.05fr_1fr] lg:px-12 lg:pb-32 lg:pt-24">
          <div>
            <p className="eyebrow mb-7"><span className="status-dot" /> Built for the mortgage professional</p>
            <h1 className="max-w-2xl text-5xl leading-[1.06] font-medium tracking-[-0.055em] sm:text-7xl">
              Every moving part.<br /><span className="serif italic text-teal-800">One clear direction.</span>
            </h1>
            <p className="mt-8 max-w-lg text-lg leading-8 text-slate-600">
              Maestro AI is taking shape: a connected platform for mortgage brokers and loan officers, with clarity at the heart of every workflow.
            </p>
            <a href="#platform" className="mt-10 inline-flex items-center gap-7 rounded-full bg-slate-900 px-7 py-4 text-sm font-medium text-white transition-colors hover:bg-teal-900">
              Explore the foundation <span aria-hidden="true">↓</span>
            </a>
            <p className="mt-5 text-xs text-slate-500">Foundation milestone · Synthetic data only</p>
          </div>
          <div className="workflow-board" aria-label="Illustrative architecture: the gateway connects to mortgage core, which sends a synthetic event to integrations; AI agents remain separate.">
            <div className="mb-8 flex items-center justify-between border-b border-slate-200 pb-5">
              <span className="text-sm font-medium">A connected foundation</span><span className="text-xs text-slate-500">PLATFORM / 01</span>
            </div>
            <div className="workflow-node"><span className="node-icon">↗</span><div><p className="font-medium">API gateway</p><p className="mt-1 text-xs text-slate-500">One entry point. Explicit boundaries.</p></div><span className="ml-auto text-teal-700">●</span></div>
            <div className="workflow-line" aria-hidden="true" />
            <div className="workflow-node border-teal-200! bg-teal-50!"><span className="node-icon bg-teal-800! text-white!">M</span><div><p className="font-medium">Mortgage core</p><p className="mt-1 text-xs text-slate-500">Owns the source of truth</p></div></div>
            <div className="my-3 flex items-center gap-3 pl-7"><span className="h-9 border-l border-dashed border-teal-600" aria-hidden="true" /><span className="rounded-full bg-teal-100 px-3 py-1 font-mono text-[10px] text-teal-900">synthetic.requested.v1</span></div>
            <div className="workflow-node"><span className="node-icon">⇄</span><div><p className="font-medium">Integrations</p><p className="mt-1 text-xs text-slate-500">Receives once. Records durably.</p></div></div>
            <div className="mt-7 flex items-center gap-3 rounded-xl border border-dashed border-slate-300 p-4 text-sm"><span aria-hidden="true">✳</span><span>AI agents</span><span className="ml-auto text-xs text-slate-500">Separate by design</span></div>
            <p className="mt-5 text-[11px] leading-5 text-slate-500">Architecture illustration. Customer workflows and AI features are not yet enabled.</p>
          </div>
        </section>
        <section id="platform" className="border-y border-slate-200 bg-white/60">
          <div className="mx-auto max-w-7xl px-6 py-20 lg:px-12">
            <div className="mb-12 flex flex-wrap items-end justify-between gap-5"><div><p className="eyebrow mb-4">Purposeful separation</p><h2 className="text-3xl font-medium tracking-tight sm:text-4xl">Connected work. Clear ownership.</h2></div><p className="max-w-xs text-sm leading-6 text-slate-500">Independent services, working together through explicit, versioned contracts.</p></div>
            <div className="grid gap-8 md:grid-cols-3">{stages.map(([number, title, description]) => <article key={number} className="border-t border-slate-300 pt-7"><p className="mb-8 font-mono text-xs text-teal-800">{number} /</p><h3 className="mb-3 text-xl font-medium">{title}</h3><p className="max-w-sm text-sm leading-7 text-slate-600">{description}</p></article>)}</div>
          </div>
        </section>
        <section id="foundation" className="mx-auto grid max-w-7xl gap-10 px-6 py-20 lg:grid-cols-2 lg:px-12">
          <div><p className="eyebrow mb-4">Start with trust</p><h2 className="max-w-md text-3xl leading-tight font-medium tracking-tight">The groundwork matters.<br /><span className="serif italic text-teal-800">So we start there.</span></h2></div>
          <div className="space-y-6 text-sm leading-7 text-slate-600">
            <p>This first milestone establishes service-owned data, durable messaging, and correlation across requests and events.</p>
            <p>It uses synthetic fixtures exclusively. Authentication, borrower records, external connections, and AI model calls are reserved for future milestones.</p>
            <div className="flex flex-wrap gap-2">{['Service-owned data', 'Versioned events', 'Traceable requests'].map(label => <span key={label} className="rounded-full border border-slate-300 px-4 py-1 text-xs text-slate-700">{label}</span>)}</div>
          </div>
        </section>
      </main>
      <footer className="mx-auto flex max-w-7xl flex-wrap justify-between gap-4 border-t border-slate-200 px-6 py-7 text-xs text-slate-500 lg:px-12"><span>Maestro AI</span><span>A considered foundation for what comes next.</span></footer>
    </>
  );
}
