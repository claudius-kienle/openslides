/**
 * The mark, and the name beside it.
 *
 * The artwork is `public/logo.svg` rather than a component full of path data,
 * so there is exactly one copy of it: the same file is the tab icon, the source
 * every raster in `public/` is generated from, and what is drawn here. It is
 * requested by path instead of imported so that the favicon and this stay in
 * step — a bundler-hashed second copy could drift from the one in the manifest.
 *
 * The word is text, not part of the drawing. It stays crisp at any size, it is
 * what a screen reader reads, and it can take the surrounding colour — which
 * matters, because the banner sets "open" in near-black and this application is
 * dark. Only the accent half is fixed, and it is the mark's own purple.
 */
export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`tracking-tight ${className}`}>
      open<span className="text-[#8b6cf8]">slides</span>
    </span>
  );
}

export interface LogoProps {
  /** Height of the mark in pixels. The word takes its size from the context. */
  size?: number;
  className?: string;
}

export function Logo({ size = 20, className = '' }: LogoProps) {
  return (
    <span className={`inline-flex select-none items-center gap-2 ${className}`}>
      {/*
        `alt` is empty on purpose: the name is right there in text, and a second
        reading of it is noise rather than help.
      */}
      <img src="/logo.svg" alt="" width={size} height={size} className="shrink-0" draggable={false} />
      <Wordmark className="font-semibold" />
    </span>
  );
}
