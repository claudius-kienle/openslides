/**
 * Reconciles sanitized authored HTML into a real DOM while retaining nodes with
 * stable OpenSlides ids. Runtime Reveal/plugin nodes live elsewhere and are
 * never observed back into the document.
 */
export function reconcileAuthoredHtml(container: HTMLElement, html: string): void {
  const template = document.createElement('template');
  template.innerHTML = html;
  reconcileChildren(container, template.content);
}

function reconcileChildren(actual: Node, desired: Node): void {
  const wanted = [...desired.childNodes];
  for (let index = 0; index < wanted.length; index += 1) {
    const next = wanted[index]!;
    const current = findMatch(actual, next, index);
    const node = current ?? next.cloneNode(false);
    if (actual.childNodes[index] !== node) actual.insertBefore(node, actual.childNodes[index] ?? null);
    syncNode(node, next);
  }
  while (actual.childNodes.length > wanted.length) actual.lastChild?.remove();
}

function findMatch(parent: Node, desired: Node, index: number): Node | undefined {
  if (desired instanceof HTMLElement) {
    const id = desired.dataset.osId ?? desired.dataset.osSlideId;
    if (id) {
      return [...parent.childNodes].find(
        (node) => node instanceof HTMLElement && (node.dataset.osId === id || node.dataset.osSlideId === id),
      );
    }
  }
  const candidate = parent.childNodes[index];
  if (candidate?.nodeType !== desired.nodeType) return undefined;
  if (candidate instanceof Element && desired instanceof Element && candidate.tagName !== desired.tagName) return undefined;
  return candidate;
}

function syncNode(actual: Node, desired: Node): void {
  if (actual.nodeType === Node.TEXT_NODE) {
    if (actual.textContent !== desired.textContent) actual.textContent = desired.textContent;
    return;
  }
  if (!(actual instanceof Element) || !(desired instanceof Element)) return;
  for (const attribute of [...actual.attributes]) {
    // `contenteditable` is the editor's own runtime state, not deck content.
    // A caret open in one object while another object's edit is committed must
    // survive the render that commit causes.
    if (attribute.name === 'contenteditable') continue;
    if (!desired.hasAttribute(attribute.name)) actual.removeAttribute(attribute.name);
  }
  for (const attribute of [...desired.attributes]) {
    if (actual.getAttribute(attribute.name) !== attribute.value) actual.setAttribute(attribute.name, attribute.value);
  }
  reconcileChildren(actual, desired);
}
