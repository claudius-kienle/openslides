import { ArrowRight, Github } from 'lucide-react';
import { useEffect } from 'react';
import { useSession } from '../auth-client.ts';

/**
 * The front door.
 *
 * What was here before was the editor itself, on a fixture deck — which told a
 * first-time visitor nothing about what this is and gave a returning one a
 * document they did not ask for. A landing page has one job: say what the thing
 * is, in the visitor's terms, and get out of the way.
 *
 * The three claims below are the three that are both true and unusual. None of
 * them is aspirational: each one is asserted by a test in this repository, which
 * is the only reason they are worth writing down.
 */
const POINTS = [
  {
    title: 'What you build is what they see',
    body: 'The editor and the presentation share one layout implementation, and a screenshot test holds them to it — 0.0000% of pixels differ. No “export and hope”.',
  },
  {
    title: 'Two people, one deck, no saving',
    body: 'Edits merge per character, cursors and selections are live, and the document is a CRDT — so the network dropping is an inconvenience rather than lost work.',
  },
  {
    title: 'Yours, including the parts you dislike',
    body: 'AGPL, self-hostable, reveal.js underneath and plain JSON on top. Nothing here needs our servers to keep working.',
  },
];

export function LandingRoute() {
  const { data: session, isPending } = useSession();

  // Somebody who is already signed in did not come here to read about it.
  useEffect(() => {
    if (!isPending && session) window.location.hash = '#/decks';
  }, [isPending, session]);

  return (
    <div className="h-full overflow-auto bg-[#0b0d12] text-slate-200">
      <header className="mx-auto flex w-full max-w-5xl items-center gap-3 px-6 py-5">
        <span className="text-sm font-semibold">openslides</span>
        <div className="flex-1" />
        <a
          href="#/signin"
          className="rounded-md px-3 py-1.5 text-sm text-slate-300 hover:bg-[#1a2130] hover:text-white"
        >
          Sign in
        </a>
      </header>

      <main className="mx-auto w-full max-w-5xl px-6">
        <section className="pt-16 pb-14 sm:pt-24">
          <h1 className="max-w-3xl text-4xl font-semibold leading-tight tracking-tight text-white sm:text-5xl">
            Slide decks that present exactly as you built them.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-400">
            A collaborative visual editor for{' '}
            <a
              className="underline decoration-slate-600 underline-offset-2 hover:text-slate-200"
              href="https://revealjs.com"
              target="_blank"
              rel="noreferrer"
            >
              reveal.js
            </a>
            . Drag things where you want them, invite the people you work with, and present from
            the browser — with no rendering surprises between the two.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <a
              href="#/signin"
              className="flex items-center gap-2 rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-blue-50 hover:bg-blue-600"
            >
              Get started <ArrowRight size={15} />
            </a>
            <span className="text-xs text-slate-500">
              No password — we mail you a sign-in link.
            </span>
          </div>
        </section>

        <section className="grid gap-8 border-t border-[#1e2430] py-14 sm:grid-cols-3">
          {POINTS.map((point) => (
            <div key={point.title}>
              <h2 className="text-sm font-semibold text-slate-100">{point.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">{point.body}</p>
            </div>
          ))}
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#1e2430] px-6 py-6 text-xs text-slate-500">
        <span>openslides — AGPL-3.0</span>
        <a
          className="flex items-center gap-1.5 hover:text-slate-300"
          href="https://github.com/"
          target="_blank"
          rel="noreferrer"
        >
          <Github size={13} /> Source
        </a>
        <div className="flex-1" />
        <span>reveal.js is MIT, and stays that way.</span>
      </footer>
    </div>
  );
}
