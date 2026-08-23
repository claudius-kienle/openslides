import { DeckEditor } from '@openslides/editor';
import {
  findEntryCandidates,
  fromInput,
  importRevealBundle,
  type Bundle,
  type EntryCandidate,
  type ImportFinding,
} from '@openslides/import';
import type { Deck } from '@openslides/schema';
import { useCallback, useMemo, useRef, useState } from 'react';
import { createFixtureStore } from '../deck-store.ts';

/**
 * The importer, on its own, with nothing else attached.
 *
 * **Development only**, like `#/parity` — it is an instrument for the slice of
 * work that has to be proved before anything is built on top of it: that a
 * reveal deck can be rendered, measured, and turned into elements that land
 * where the original put them. It takes a folder, shows what came back, and
 * previews the result through the real editor.
 *
 * It does not create a deck on the server and does not upload anything;
 * pictures stay as the `data:` URIs the bundle was flattened into. That keeps
 * this route to exactly one question — does measuring work — and leaves
 * accounts, assets and persistence to the import feature proper.
 */
export function ImportProbeRoute() {
  const [bundle, setBundle] = useState<Bundle | null>(null);
  const [candidates, setCandidates] = useState<EntryCandidate[]>([]);
  const [deck, setDeck] = useState<Deck | null>(null);
  const [findings, setFindings] = useState<ImportFinding[]>([]);
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const onPick = useCallback(async (files: FileList | null) => {
    if (!files?.length) return;
    setError(null);
    setDeck(null);
    setStage('reading');

    try {
      const next = await fromInput([...files]);
      setBundle(next);
      setCandidates(findEntryCandidates(next));
      setStage(null);
    } catch (cause) {
      setError(String(cause instanceof Error ? cause.message : cause));
      setStage(null);
    }
  }, []);

  const run = useCallback(
    async (entry: string) => {
      if (!bundle) return;
      setError(null);
      setDeck(null);
      const started = performance.now();

      try {
        const result = await importRevealBundle(bundle, { entry, onProgress: setStage });
        setDeck(result.deck);
        setFindings(result.findings);
        setElapsed(Math.round(performance.now() - started));
      } catch (cause) {
        setError(String(cause instanceof Error ? cause.message : cause));
      } finally {
        setStage(null);
      }
    },
    [bundle],
  );

  return (
    <div className="flex h-full flex-col bg-[#0b0d12] text-slate-300">
      <header className="flex items-center gap-3 border-b border-[#1e2430] px-4 py-2 text-sm">
        <strong className="text-slate-100">Import probe</strong>
        <span className="text-xs text-slate-500">development only</span>

        <input
          ref={input}
          type="file"
          multiple
          // Not in the JSX types: it is what turns a file input into a folder
          // picker, and it is the only way to reach a deck's CSS and images.
          {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
          onChange={(event) => void onPick(event.target.files)}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="rounded-md bg-blue-700 px-3 py-1.5 text-xs font-medium text-blue-50 hover:bg-blue-600"
        >
          Choose a folder…
        </button>

        {stage && <span className="text-xs text-amber-400">{stage}…</span>}
        {elapsed !== null && !stage && <span className="text-xs text-slate-500">{elapsed} ms</span>}
        {deck && (
          <span className="text-xs text-slate-400">
            {deck.slides.length} slides · {deck.slides.reduce((n, s) => n + s.elements.length, 0)} elements
          </span>
        )}
      </header>

      {error && <p className="border-b border-rose-900/50 bg-rose-950/30 px-4 py-2 text-xs text-rose-300">{error}</p>}

      {bundle && !deck && (
        <div className="p-4">
          <p className="text-xs text-slate-500">
            {bundle.files.size} files in <code className="text-slate-300">{bundle.label}</code>. Which one is the deck?
          </p>
          <ul className="mt-3 space-y-1">
            {candidates.map((candidate) => (
              <li key={candidate.path}>
                <button
                  type="button"
                  onClick={() => void run(candidate.path)}
                  className="rounded px-2 py-1 text-left text-xs hover:bg-[#1a2130]"
                >
                  <span className="text-slate-200">{candidate.path}</span>
                  <span className="ml-2 text-slate-500">
                    {candidate.sections} sections{candidate.reveal ? ' · reveal' : ''}
                  </span>
                </button>
              </li>
            ))}
            {candidates.length === 0 && <li className="text-xs text-slate-500">Nothing here looks like a deck.</li>}
          </ul>
        </div>
      )}

      {deck && <Preview deck={deck} findings={findings} />}
    </div>
  );
}

function Preview({ deck, findings }: { deck: Deck; findings: ImportFinding[] }) {
  // A throwaway document: no persistence key and no room, so nothing about this
  // instrument can reach a real deck.
  const store = useMemo(() => createFixtureStore({ initial: deck }), [deck]);

  return (
    <div className="flex min-h-0 flex-1">
      <div className="min-w-0 flex-1">
        <DeckEditor store={store} />
      </div>
      {findings.length > 0 && (
        <aside className="w-80 shrink-0 overflow-auto border-l border-[#1e2430] p-3 text-xs">
          <h2 className="mb-2 font-medium text-slate-200">What did not come across</h2>
          <ul className="space-y-2">
            {findings.map((finding, index) => (
              <li key={index}>
                <span
                  className={
                    finding.severity === 'lost'
                      ? 'text-rose-400'
                      : finding.severity === 'approximated'
                        ? 'text-amber-400'
                        : 'text-slate-500'
                  }
                >
                  {finding.severity}
                </span>{' '}
                <span className="text-slate-400">
                  {finding.slideIndex !== undefined && `slide ${finding.slideIndex + 1}: `}
                  {finding.message}
                </span>
              </li>
            ))}
          </ul>
        </aside>
      )}
    </div>
  );
}
