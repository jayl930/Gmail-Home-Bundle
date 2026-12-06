/** Gmail's theme can differ from the OS theme, so read it from the page itself. */
export function gmailIsDark(): boolean {
  const el = document.querySelector('div[role="main"]') ?? document.body;
  let node: Element | null = el;
  while (node) {
    const c = getComputedStyle(node).backgroundColor;
    const m = c.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/);
    if (m && (m[4] === undefined || Number(m[4]) > 0.5)) {
      const [r, g, b] = [m[1], m[2], m[3]].map(Number) as [number, number, number];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
    }
    node = node.parentElement;
  }
  return false;
}
