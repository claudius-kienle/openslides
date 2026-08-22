import { useCallback } from 'react';
import { insertElement, type CommandContext } from './commands.ts';
import { useCommandContext } from './context.tsx';

/**
 * Putting a picture on a slide.
 *
 * Before this, the Image button inserted an element with an empty `src` and the
 * only way to fill it was to paste a URL into the inspector — which means an
 * image had to already be hosted somewhere, and "somewhere" was the author's
 * problem. Now a file goes in: from the button, from the keyboard, dropped onto
 * the slide, or pasted.
 *
 * Where it goes *to* is not the editor's business — it hands the file to the
 * host's `ImageUploader` and gets back a `src`. Without one the editor still
 * takes URLs, exactly as before.
 */

/** The most of a slide a dropped image will take up before it is scaled down. */
const MAX_FRACTION = 0.6;

/** Whether this host can accept files at all. */
export function canUploadImages(context: CommandContext): boolean {
  return Boolean(context.host?.uploadImage) && !context.readOnly;
}

/** Inserts the image files out of a drop, a paste or a picker; ignores the rest. */
export async function insertImageFiles(
  context: CommandContext,
  files: readonly File[],
  at?: { x: number; y: number },
): Promise<void> {
  const upload = context.host?.uploadImage;
  const images = files.filter((file) => file.type.startsWith('image/'));
  if (!upload || context.readOnly || images.length === 0) return;

  context.ui
    .getState()
    .notify(images.length === 1 ? 'Adding the image…' : `Adding ${images.length} images…`);

  for (const file of images) {
    try {
      // Measured before the upload, because the file is already here and the
      // answer decides the element's shape — an image inserted square and then
      // corrected would jump under the pointer that dropped it.
      const natural = await measure(file);
      const uploaded = await upload(file);
      const size = fit(
        { width: uploaded.width ?? natural?.width, height: uploaded.height ?? natural?.height },
        context,
      );

      insertElement(context, 'image', { src: uploaded.src, ...size }, { at });
      context.ui.getState().notify(null);
    } catch (cause) {
      console.error('[editor] could not add an image:', cause);
      context.ui
        .getState()
        .notify(
          cause instanceof Error
            ? `Could not add that image: ${cause.message}`
            : 'Could not add that image',
        );
    }
  }
}

/** Opens the file picker, then inserts whatever was chosen. */
export function pickImageFiles(context: CommandContext, at?: { x: number; y: number }): void {
  if (!canUploadImages(context)) return;
  choose(true, (files) => void insertImageFiles(context, files, at));
}

/**
 * Puts a different picture in an element that already exists, keeping its box.
 *
 * The alternative — delete and insert — loses the position, the size and
 * anything else the slide was arranged around, which is never what "change this
 * image" means.
 */
export function replaceImageSrc(context: CommandContext, elementId: string): void {
  const upload = context.host?.uploadImage;
  if (!upload || !canUploadImages(context)) return;

  choose(false, ([file]) => {
    const { slide } = context;
    if (!file || !slide) return;

    context.ui.getState().notify('Adding the image…');
    upload(file)
      .then((uploaded) => {
        context.store.apply([
          { kind: 'element.patch', slideId: slide.id, elementId, patch: { src: uploaded.src } },
        ]);
        context.ui.getState().notify(null);
      })
      .catch((cause: unknown) => {
        console.error('[editor] could not replace an image:', cause);
        context.ui.getState().notify('Could not add that image');
      });
  });
}

/**
 * A detached input rather than one in the tree: the picker is a one-shot
 * dialog, and an `<input type="file">` living in the chrome would be one more
 * thing to keep hidden, labelled and out of the tab order.
 */
function choose(multiple: boolean, onFiles: (files: File[]) => void): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/png,image/jpeg,image/gif,image/webp';
  input.multiple = multiple;
  input.addEventListener('change', () => onFiles([...(input.files ?? [])]));
  input.click();
}

export interface ImageInsertion {
  supported: boolean;
  pick(at?: { x: number; y: number }): void;
  /** Swaps the picture in an existing image element, keeping its geometry. */
  replace(elementId: string): void;
  insertFiles(files: readonly File[], at?: { x: number; y: number }): Promise<void>;
}

/** The same three, bound to the editor a component is inside. */
export function useImageInsertion(): ImageInsertion {
  const context = useCommandContext();

  return {
    supported: canUploadImages(context),
    pick: useCallback((at?: { x: number; y: number }) => pickImageFiles(context, at), [context]),
    replace: useCallback((elementId: string) => replaceImageSrc(context, elementId), [context]),
    insertFiles: useCallback(
      (files: readonly File[], at?: { x: number; y: number }) =>
        insertImageFiles(context, files, at),
      [context],
    ),
  };
}

/** The image's natural size, or undefined if the browser cannot read it. */
async function measure(file: File): Promise<{ width: number; height: number } | undefined> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve) => {
      const image = new Image();
      image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
      image.onerror = () => resolve(undefined);
      image.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Keeps the aspect ratio and keeps the element inside the slide. */
function fit(
  natural: { width?: number; height?: number },
  context: CommandContext,
): { w: number; h: number } | undefined {
  const { width, height } = natural;
  if (!width || !height) return undefined;

  const limit = Math.min(
    (context.deck.meta.width * MAX_FRACTION) / width,
    (context.deck.meta.height * MAX_FRACTION) / height,
    1,
  );
  return { w: Math.round(width * limit), h: Math.round(height * limit) };
}
