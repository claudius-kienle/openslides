import type { DeckStore } from '@openslides/core';
import {
  findEntryCandidates,
  fromHTML,
  fromInput,
  importRevealBundle,
  type Bundle,
  type EntryCandidate,
  type ImportFinding,
  type ImportStage,
} from '@openslides/import';
import { ClipboardType, FileUp, Upload } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.ts';
import { createFixtureStore, serverDeckKey } from '../deck-store.ts';
import { uploadImportedPictures, whenSeeded } from '../import-deck.ts';
import { Logo } from '../Logo.tsx';
import { useRequiredSession } from '../session.ts';
import { AccountMenu } from './DecksRoute.tsx';

/**
 * Bringing an existing presentation in.
 *
 * A reveal.js deck as a `.zip` — which is the shape slides.com exports, and
 * deliberately so: leaving a hosted editor should cost nothing — or a single
 * self-contained HTML file, or markup pasted straight in, which is what
 * slides.com's own import takes.
 *
 * The deck is *measured* rather than parsed. A reveal deck keeps its geometry
 * in a stylesheet, so the only thing that knows where the title on slide forty
 * sits is a browser that has laid it out; `@openslides/import` renders the deck
 * in a sandboxed frame and reads the boxes back. What that approach owes the
 * person importing is honesty about the parts that did not survive, which is
 * what the report at the end is for — a silent lossy import is worse than a
 * loud one.
 */

type Phase =
  | { kind: 'waiting' }
  | { kind: 'scanning' }
  | { kind: 'entry'; bundle: Bundle; candidates: EntryCandidate[] }
  | { kind: 'working'; label: string }
  | {
      kind: 'done';
      deckId: string;
      title: string;
      slides: number;
      elements: number;
      findings: ImportFinding[];
      saved: boolean;
    }
  | { kind: 'failed'; message: string };

const STAGE_LABELS: Record<ImportStage, string> = {
  reading: 'Reading the folder',
  inlining: 'Gathering stylesheets and pictures',
  measuring: 'Laying the deck out in a browser',
  converting: 'Turning slides into elements',
};

export function ImportRoute() {
  const { user, pending } = useRequiredSession();
  const [phase, setPhase] = useState<Phase>({ kind: 'waiting' });

  /**
   * The document stays open until this route goes away. Seeding is a write like
   * any other and it reaches the server over the socket this store owns, so
   * closing that socket the instant the deck appears locally would be a race
   * against the deck arriving anywhere else.
   */
  const store = useRef<(DeckStore & { whenReady: Promise<void> }) | null>(null);
  useEffect(() => () => store.current?.destroy(), []);

  const open = useCallback(async (source: readonly File[] | Bundle) => {
    if (Array.isArray(source) && source.length === 0) return;
    setPhase({ kind: 'scanning' });

    try {
      const bundle = Array.isArray(source) ? await fromInput([...source]) : (source as Bundle);
      const candidates = findEntryCandidates(bundle);

      if (candidates.length === 0) {
        setPhase({
          kind: 'failed',
          message: 'Nothing in there looks like a presentation — no HTML file with slides in it.',
        });
        return;
      }
      setPhase({ kind: 'entry', bundle, candidates });
    } catch (cause) {
      setPhase({ kind: 'failed', message: describe(cause) });
    }
  }, []);

  const run = useCallback(async (bundle: Bundle, entry: string) => {
    try {
      setPhase({ kind: 'working', label: STAGE_LABELS.reading });
      const imported = await importRevealBundle(bundle, {
        entry,
        onProgress: (stage) => setPhase({ kind: 'working', label: STAGE_LABELS[stage] }),
      });

      const title = imported.deck.meta.title || 'Imported deck';
      const elements = imported.deck.slides.reduce((n, slide) => n + slide.elements.length, 0);

      // The deck row first: a picture cannot be uploaded until there is a deck
      // for it to belong to, and it is the deck that decides who may write it.
      setPhase({ kind: 'working', label: 'Creating the deck' });
      const created = await api.createDeck(title);

      const stored = await uploadImportedPictures(created.id, imported.deck, ({ done, total }) =>
        setPhase({ kind: 'working', label: `Storing pictures — ${done} of ${total}` }),
      );

      setPhase({ kind: 'working', label: 'Saving' });
      store.current = createFixtureStore({
        initial: stored.deck,
        persistenceKey: serverDeckKey(created.id),
        room: `deck:${created.id}`,
        token: () => api.ticket(created.id).then((issued) => issued.token),
      });
      const saved = await whenSeeded(store.current);

      setPhase({
        kind: 'done',
        deckId: created.id,
        title,
        slides: imported.deck.slides.length,
        elements,
        findings: [...imported.findings, ...stored.findings],
        saved,
      });
    } catch (cause) {
      setPhase({ kind: 'failed', message: describe(cause) });
    }
  }, []);

  // One plausible deck is not a question worth asking.
  useEffect(() => {
    if (phase.kind === 'entry' && phase.candidates.length === 1) {
      void run(phase.bundle, phase.candidates[0]!.path);
    }
  }, [phase, run]);

  if (pending || !user) return <Centered>Loading…</Centered>;

  return (
    <div className="h-full overflow-auto bg-[#0b0d12]">
      <header className="flex items-center gap-3 border-b border-[#1e2430] bg-[#0f1117] px-4 py-2">
        <a href="#/decks">
          <Logo size={22} className="text-sm text-slate-200" />
        </a>
        <div className="flex-1" />
        <AccountMenu email={user.email} name={user.name ?? undefined} />
      </header>

      <main className="mx-auto w-full max-w-2xl px-4 py-10">
        <h1 className="text-xl font-semibold text-slate-100">Import a presentation</h1>

        {phase.kind === 'waiting' && <Picker onSource={(source) => void open(source)} />}
        {phase.kind === 'scanning' && <Working label="Opening it" />}
        {phase.kind === 'working' && <Working label={phase.label} />}
        {phase.kind === 'entry' &&
          (phase.candidates.length > 1 ? (
            <EntryChoice
              bundle={phase.bundle}
              candidates={phase.candidates}
              onPick={(entry) => void run(phase.bundle, entry)}
            />
          ) : (
            <Working label={STAGE_LABELS.reading} />
          ))}

        {phase.kind === 'failed' && (
          <div className="mt-6 rounded-lg border border-rose-900/50 bg-rose-950/20 p-4">
            <p className="text-sm text-rose-300">{phase.message}</p>
            <button
              type="button"
              onClick={() => setPhase({ kind: 'waiting' })}
              className="mt-3 text-xs text-slate-400 underline hover:text-slate-200"
            >
              Try another folder
            </button>
          </div>
        )}

        {phase.kind === 'done' && <Done {...phase} />}
      </main>
    </div>
  );
}

function Picker({ onSource }: { onSource: (source: readonly File[] | Bundle) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [markup, setMarkup] = useState('');
  const [pasting, setPasting] = useState(false);

  return (
    <>
      <p className="mt-2 text-sm text-slate-400">
        A reveal.js deck as a <code className="text-slate-300">.zip</code> — which is what slides.com
        exports — or a single HTML file.
      </p>

      <div
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          onSource([...event.dataTransfer.files]);
        }}
        className={`mt-6 rounded-lg border border-dashed p-10 text-center transition-colors ${
          over ? 'border-blue-600 bg-blue-950/20' : 'border-[#2a3446]'
        }`}
      >
        <Upload size={22} className="mx-auto text-slate-600" />
        <p className="mt-3 text-sm text-slate-400">Drop it here, or</p>

        <div className="mt-4 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => file.current?.click()}
            className="flex items-center gap-1.5 rounded-md bg-blue-700 px-3 py-1.5 text-sm font-medium text-blue-50 hover:bg-blue-600"
          >
            <FileUp size={14} /> Choose a file
          </button>
          <button
            type="button"
            onClick={() => setPasting((was) => !was)}
            className="flex items-center gap-1.5 rounded-md border border-[#2a3446] px-3 py-1.5 text-sm text-slate-300 hover:bg-[#1a2130]"
          >
            <ClipboardType size={14} /> Paste markup
          </button>
        </div>

        <input
          ref={file}
          type="file"
          accept=".zip,.html,.htm,application/zip,text/html"
          data-testid="import-file"
          onChange={(event) => onSource([...(event.target.files ?? [])])}
          className="hidden"
        />
      </div>

      {pasting && (
        <div className="mt-4">
          <label htmlFor="import-markup" className="text-xs text-slate-500">
            The deck's HTML. Anything it links to — a stylesheet, a logo — is not here to be fetched,
            so paste a document that stands on its own, or bring the `.zip`.
          </label>
          <textarea
            id="import-markup"
            value={markup}
            onChange={(event) => setMarkup(event.target.value)}
            spellCheck={false}
            rows={10}
            placeholder="<div class=&quot;reveal&quot;><div class=&quot;slides&quot;>…"
            className="mt-2 w-full rounded-md border border-[#2a3446] bg-[#0f1117] p-3 font-mono text-xs text-slate-300 outline-none focus:border-blue-700"
          />
          <button
            type="button"
            disabled={markup.trim() === ''}
            onClick={() => onSource(fromHTML(markup))}
            className="mt-2 rounded-md bg-blue-700 px-3 py-1.5 text-sm font-medium text-blue-50 hover:bg-blue-600 disabled:opacity-40"
          >
            Import this markup
          </button>
        </div>
      )}

      <p className="mt-6 text-xs text-slate-600">
        A deck keeps its geometry in its stylesheet, so the archive has to hold that stylesheet and the
        pictures it references — zip the folder the presentation lives in, not the one its{' '}
        <code>index.html</code> is in.
      </p>
    </>
  );
}

function EntryChoice({
  bundle,
  candidates,
  onPick,
}: {
  bundle: Bundle;
  candidates: readonly EntryCandidate[];
  onPick: (entry: string) => void;
}) {
  return (
    <div className="mt-6">
      <p className="text-sm text-slate-400">
        {bundle.files.size} files in <code className="text-slate-300">{bundle.label}</code>. More than one
        of them is a presentation — which would you like?
      </p>
      <ul className="mt-3 divide-y divide-[#1e2430] rounded-lg border border-[#1e2430]">
        {candidates.map((candidate) => (
          <li key={candidate.path}>
            <button
              type="button"
              onClick={() => onPick(candidate.path)}
              className="flex w-full items-baseline gap-3 px-3 py-2.5 text-left hover:bg-[#141a26]"
            >
              <span className="min-w-0 flex-1 truncate text-sm text-slate-200">{candidate.path}</span>
              <span className="shrink-0 text-xs text-slate-500">
                {candidate.sections} slides{candidate.reveal ? ' · reveal.js' : ''}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Working({ label }: { label: string }) {
  return (
    <div className="mt-8 flex items-center gap-3">
      <span className="size-4 animate-spin rounded-full border-2 border-slate-700 border-t-blue-500" />
      <p className="text-sm text-slate-400">{label}…</p>
    </div>
  );
}

function Done({
  deckId,
  title,
  slides,
  elements,
  findings,
  saved,
}: {
  deckId: string;
  title: string;
  slides: number;
  elements: number;
  findings: readonly ImportFinding[];
  saved: boolean;
}) {
  return (
    <div className="mt-6">
      <p className="text-sm text-slate-200" data-testid="import-summary">
        <strong className="font-medium">{title}</strong> — {slides} slides, {elements} elements.
      </p>
      {!saved && (
        <p className="mt-2 text-xs text-amber-400">
          The deck is on this computer, but the server has not confirmed it yet. Open it while you are
          online and it will catch up.
        </p>
      )}

      <div className="mt-4 flex items-center gap-2">
        <a
          href={`#/edit?id=${deckId}`}
          className="rounded-md bg-blue-700 px-3 py-1.5 text-sm font-medium text-blue-50 hover:bg-blue-600"
        >
          Open {title}
        </a>
        <a
          href="#/decks"
          className="rounded-md border border-[#2a3446] px-3 py-1.5 text-sm text-slate-300 hover:bg-[#1a2130]"
        >
          Your decks
        </a>
      </div>

      {findings.length > 0 && <Findings findings={findings} />}
    </div>
  );
}

const SEVERITY_STYLES: Record<ImportFinding['severity'], string> = {
  lost: 'text-rose-400',
  approximated: 'text-amber-400',
  note: 'text-slate-500',
};

/**
 * What did not come across.
 *
 * Shown here, once, rather than as a badge to be discovered later: the moment
 * to learn that the text on every slide is frozen at the size it was fitted to
 * is before spending an afternoon editing it.
 */
function Findings({ findings }: { findings: readonly ImportFinding[] }) {
  return (
    <section className="mt-8">
      <h2 className="text-sm font-medium text-slate-200">What did not come across</h2>
      <ul className="mt-2 space-y-1.5">
        {findings.map((finding, index) => (
          <li key={index} className="flex gap-2 text-xs">
            <span className={`w-24 shrink-0 ${SEVERITY_STYLES[finding.severity]}`}>{finding.severity}</span>
            <span className="text-slate-400">
              {finding.slideIndex !== undefined && `Slide ${finding.slideIndex + 1}: `}
              {finding.message}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="grid h-full place-items-center text-sm text-slate-500">{children}</div>;
}

function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
