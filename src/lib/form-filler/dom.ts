// (Xperia fork) The few DOM moves the bookmarklet makes on a career site's
// page: setting a value as typing would, and the events that go with it.
// Frames have their own constructors, so each element uses its window's.

type Realm = typeof globalThis;

/** The window the element lives in. */
export const realmOf = (element: Element) => (element.ownerDocument.defaultView ?? window) as unknown as Realm;

const FOCUS_EVENTS = /^(focus|blur|focusin|focusout)$/;

export function fire(element: Element, ...types: string[]) {
  const realm = realmOf(element);
  for (const type of types) {
    // Only the two that end in "in" and "out" bubble.
    element.dispatchEvent(FOCUS_EVENTS.test(type) ? new realm.FocusEvent(type, { bubbles: type.length > 5, composed: true }) : new realm.Event(type, { bubbles: true }));
  }
}

/** Sets the value through the prototype's setter, which frameworks that track the value (React) notice. */
export function setValue(control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(control), "value")?.set;
  if (setter) setter.call(control, value);
  else control.value = value;
}

/** How long until an answer on the page is worth another look, when nothing said it changed. */
const LOOK_MS = 50;

/**
 * What `look` finds, as soon as it does; null after `ms`. It looks on every
 * change of the page too, since a page behind Dossier's window has its
 * timers held back.
 */
export function waitFor<T>(doc: Document, ms: number, look: () => T | null): Promise<T | null> {
  // The page is in the middle of changing: what can't be read now is looked for again.
  const check = () => {
    try {
      return look();
    } catch {
      return null;
    }
  };
  return new Promise((resolve) => {
    const first = check();
    if (first !== null || ms <= 0) return resolve(first);
    const end = Date.now() + ms;
    const finish = (found: T | null) => {
      observer.disconnect();
      clearInterval(timer);
      resolve(found);
    };
    const again = () => {
      const found = check();
      if (found !== null || Date.now() >= end) finish(found);
    };
    const observer = new MutationObserver(again);
    observer.observe(doc, { subtree: true, childList: true, attributes: true, characterData: true });
    const timer = setInterval(again, LOOK_MS);
  });
}

export const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
