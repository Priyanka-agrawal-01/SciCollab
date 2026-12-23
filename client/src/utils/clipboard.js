/**
 * Copy text to the clipboard. Resolves to false when the browser doesn't allow it
 * (no permission, or a page opened over plain http on another device).
 */
export const copyText = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};
