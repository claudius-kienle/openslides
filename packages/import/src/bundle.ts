/**
 * A folder or a `.zip`, turned into something addressable by path.
 *
 * Both shapes exist because both are what people have. A folder is what a deck
 * looks like on disk; a `.zip` is what slides.com hands you when you export,
 * and it is also the only shape a Playwright test can hand to a file input
 * without fighting the directory picker.
 *
 * Paths are normalised to be relative to the bundle root, with no leading
 * slash, so that `resolvePath` can do ordinary `../` arithmetic on them.
 */

export interface Bundle {
  /** Normalised path -> the bytes at it. */
  files: Map<string, Uint8Array>;
  /** Where the bundle came from, for the report. */
  label: string;
}

/** An HTML file in the bundle that might be the deck. */
export interface EntryCandidate {
  path: string;
  /** How many `<section>`s the markup appears to hold. */
  sections: number;
  /** Whether it looks like reveal at all — `.reveal > .slides`. */
  reveal: boolean;
}

const decoder = new TextDecoder();

export function decodeText(bytes: Uint8Array): string {
  return decoder.decode(bytes);
}

/**
 * `webkitdirectory` reports every path prefixed with the picked folder's own
 * name. Stripping it means a bundle picked at `promi-reveal/` and the same tree
 * inside a zip address identically, which is what lets one importer take both.
 */
export function fromFileList(files: readonly File[]): Promise<Bundle> {
  const paths = files.map((file) => webkitPath(file));
  const root = commonPrefix(paths);
  const label = root || 'folder';

  return Promise.all(
    files.map(async (file, index) => {
      const path = stripPrefix(paths[index] ?? '', root);
      return [path, new Uint8Array(await file.arrayBuffer())] as const;
    }),
  ).then((entries) => ({ files: new Map(entries), label }));
}

function webkitPath(file: File): string {
  const relative = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
  return normalisePath(relative && relative.length > 0 ? relative : file.name);
}

/**
 * The picked folder's own name, if every file shares it. A single file, or a
 * selection spanning two roots, yields no prefix and paths stay as they are.
 */
function commonPrefix(paths: readonly string[]): string {
  const first = paths[0];
  if (paths.length === 0 || first === undefined) return '';

  const slash = first.indexOf('/');
  if (slash === -1) return '';

  const candidate = first.slice(0, slash + 1);
  return paths.every((path) => path.startsWith(candidate)) ? candidate : '';
}

function stripPrefix(path: string, prefix: string): string {
  return prefix && path.startsWith(prefix) ? path.slice(prefix.length) : path;
}

/**
 * Collapses `.` and `..` and strips any leading slash or `./`.
 *
 * Deliberately not `new URL(...)`: a bundle path is not a URL, and running one
 * through a URL parser percent-encodes the spaces and brackets that people put
 * in filenames.
 */
export function normalisePath(path: string): string {
  const out: string[] = [];

  for (const segment of path.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') out.pop();
    else out.push(segment);
  }

  return out.join('/');
}

/**
 * Resolves a reference found *inside* `base` against the bundle root.
 *
 * The base is the referring file, not the entry document — `css/theme.css`
 * asking for `../assets/logo.png` means `assets/logo.png`, and getting that
 * wrong is how the logos silently vanish from an imported deck.
 */
export function resolvePath(base: string, reference: string): string {
  const directory = base.includes('/') ? base.slice(0, base.lastIndexOf('/')) : '';
  return normalisePath(`${directory}/${reference}`);
}

/** References we must not try to resolve against the bundle. */
export function isExternalUrl(reference: string): boolean {
  return (
    reference === '' ||
    reference.startsWith('data:') ||
    reference.startsWith('#') ||
    /^[a-z][a-z0-9+.-]*:/i.test(reference) ||
    reference.startsWith('//')
  );
}

/**
 * Every HTML file that could be the deck, best first.
 *
 * It does not guess: a repository like the target one holds five plausible HTML
 * files — a landing page, a layout reference, the page shell the decks are
 * built from, and two actual decks — and picking wrong wastes the user's time
 * in a way that is not obvious to them. So this ranks, and the caller asks.
 */
export function findEntryCandidates(bundle: Bundle): EntryCandidate[] {
  const candidates: EntryCandidate[] = [];

  for (const [path, bytes] of bundle.files) {
    if (!/\.x?html?$/i.test(path)) continue;

    const html = decodeText(bytes);
    const sections = (html.match(/<section\b/gi) ?? []).length;
    const reveal = /class\s*=\s*["'][^"']*\breveal\b/i.test(html) && /\bslides\b/i.test(html);

    if (sections === 0 && !reveal) continue;
    candidates.push({ path, sections, reveal });
  }

  return candidates.sort(
    (a, b) => Number(b.reveal) - Number(a.reveal) || b.sections - a.sections || a.path.localeCompare(b.path),
  );
}

/**
 * A `.zip`, which is what slides.com's export panel produces: an `index.html`,
 * the deck's custom CSS, and a `lib/` of the JS, CSS and fonts it needs.
 *
 * `fflate` rather than a hand-rolled central-directory reader — decompression
 * is a solved, security-sensitive problem and this is not the place to have
 * opinions about it.
 */
export async function fromZip(file: File): Promise<Bundle> {
  const { unzipSync } = await import('fflate');
  const unpacked = unzipSync(new Uint8Array(await file.arrayBuffer()));

  const entries = Object.entries(unpacked)
    // Directory entries arrive as zero-byte members with a trailing slash.
    .filter(([path]) => !path.endsWith('/'))
    .map(([path, bytes]) => [normalisePath(path), bytes] as const);

  const root = commonPrefix(entries.map(([path]) => path));

  return {
    files: new Map(entries.map(([path, bytes]) => [stripPrefix(path, root), bytes])),
    label: file.name,
  };
}

/** Whichever shape the user gave us. */
export function fromInput(files: readonly File[]): Promise<Bundle> {
  const only = files.length === 1 ? files[0] : undefined;
  return only && /\.zip$/i.test(only.name) ? fromZip(only) : fromFileList(files);
}

/**
 * Markup on its own, with nothing around it.
 *
 * Pasting a document is what slides.com's own import takes, and a deck written
 * as one self-contained file is common enough to be worth its own door. It is
 * the degenerate bundle: one file, no assets, every external reference reported
 * as missing rather than silently dropped.
 */
export function fromHTML(html: string, label = 'pasted markup'): Bundle {
  return { files: new Map([['index.html', new TextEncoder().encode(html)]]), label };
}
