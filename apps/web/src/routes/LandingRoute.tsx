import { ArrowRight, Github } from 'lucide-react';
import { useEffect } from 'react';
import { useSession } from '../auth-client.ts';
import { Logo, Wordmark } from '../Logo.tsx';

/**
 * The front door.
 *
 * What was here before was the editor itself, on a fixture deck — which told a
 * first-time visitor nothing about what this is and gave a returning one a
 * document they did not ask for. A landing page has one job: say what the thing
 * is, in the visitor's terms, and get out of the way.
 *
 * "In the visitor's terms" is the whole constraint, and it is easy to lose:
 * pixel parity between two renderers is the property this project is proudest
 * of, and it is still the wrong thing to tell somebody who has not yet decided
 * whether they want a slide editor. Claims that need the architecture explained
 * before they mean anything belong in the README.
 */
const POINTS = [
  {
    title: 'Two people, one deck, no saving',
    body: 'Edits merge as you type, you can see where everyone is working, and losing the network costs you nothing — your changes are waiting when it comes back.',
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
        <Logo size={24} className="text-base" />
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

        <section className="grid gap-8 border-t border-[#1e2430] py-14 sm:grid-cols-2">
          {POINTS.map((point) => (
            <div key={point.title}>
              <h2 className="text-sm font-semibold text-slate-100">{point.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">{point.body}</p>
            </div>
          ))}
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#1e2430] px-6 py-6 text-xs text-slate-500">
        <span>
          <Wordmark /> — AGPL-3.0
        </span>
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
