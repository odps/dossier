/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F5): stubs, with their final signatures. */

// (Xperia fork) Choosing in a dropdown that isn't a <select> (react-select,
// Ashby's): it's opened, the option clicked, and what it then shows checked.
// Never with Enter, which could send the form.

/** Chooses the first of `candidates` the control offers; `ok` only when the page shows it chosen. */
export async function chooseOption(
  control: Element,
  candidates: readonly string[],
  options?: { timeoutMs?: number },
): Promise<{ ok: boolean; chosen?: string; why?: string }> {
  return { ok: false, why: "Choose this one yourself." };
}
