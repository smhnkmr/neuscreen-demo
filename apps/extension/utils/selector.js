/**
 * Generate a lightweight unique CSS selector for a DOM element.
 * Priority: #id > [data-testid] > tag.class ancestor chain (max 3 levels)
 * Max 200 chars.
 */
export function getSelector(el) {
  if (!el || el.nodeType !== 1) return '';

  // 1. ID
  if (el.id) return `#${CSS.escape(el.id)}`;

  // 2. data-testid
  const testId = el.getAttribute('data-testid');
  if (testId) return `[data-testid="${testId}"]`;

  // 3. Build tag.class path up to 3 ancestors
  const parts = [];
  let current = el;
  for (let i = 0; i < 3 && current && current !== document.body; i++) {
    let part = current.tagName.toLowerCase();

    // Add class names (first two only)
    const classes = Array.from(current.classList).slice(0, 2);
    if (classes.length > 0) {
      part += '.' + classes.map((c) => CSS.escape(c)).join('.');
    }

    // Add nth-child if parent has multiple children of same tag
    if (current.parentElement) {
      const siblings = current.parentElement.children;
      const sameTag = Array.from(siblings).filter(
        (s) => s.tagName === current.tagName
      );
      if (sameTag.length > 1) {
        const idx = sameTag.indexOf(current) + 1;
        part += `:nth-child(${idx})`;
      }
    }

    parts.unshift(part);
    current = current.parentElement;
  }

  const selector = parts.join(' > ');
  return selector.length > 200 ? selector.slice(0, 200) : selector;
}
