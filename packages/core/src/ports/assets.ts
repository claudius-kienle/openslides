/**
 * Somewhere to put a picture.
 *
 * The editor cannot know where an image should live — that is a question about
 * accounts, storage and permissions, none of which it has any business knowing
 * about. So it is handed a function: give it a file, get back a `src` the
 * renderer can draw. The application supplies one that uploads to its server;
 * an embedder could supply one that writes to their own bucket; a host that
 * supplies none simply has no upload, and the editor keeps taking URLs.
 */
export interface UploadedImage {
  /** What the element's `src` becomes. */
  src: string;
  /** Natural size, so the element can be inserted at the right aspect ratio. */
  width?: number;
  height?: number;
}

export type ImageUploader = (file: File) => Promise<UploadedImage>;
