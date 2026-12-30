// The street-sign frame: a tile with notched corners, a thick line and a thin one inside it. It is drawn here, so that
// its colours follow the theme.

function frame(line, fill) {
  const box = (a, r) => {
    const z = 90 - a;
    return `M${a + r} ${a}H${z - r}A${r} ${r} 0 0 0 ${z} ${a + r}V${z - r}A${r} ${r} 0 0 0 ${z - r} ${z}H${a + r}A${r} ${r} 0 0 0 ${a} ${z - r}V${a + r}A${r} ${r} 0 0 0 ${a + r} ${a}Z`;
  };
  const outer = `<path d="${box(2, 13)}" fill="${fill}" stroke="${line}" stroke-width="3.5"/>`;
  const inner = `<path d="${box(9, 11)}" fill="none" stroke="${line}" stroke-width="1.2"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="90" height="90" viewBox="0 0 90 90">${outer}${inner}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

const FRAMES = { '--frame': '--kiln', '--frame-turq': '--turq', '--frame-red': '--red' };
export function paintFrames() {
  const probe = document.createElement('i');
  document.body.append(probe);
  const color = (name) => {
    probe.style.color = `var(${name})`;
    return getComputedStyle(probe).color;
  };
  const fill = color('--glaze');
  for (const [name, line] of Object.entries(FRAMES)) {
    document.documentElement.style.setProperty(name, frame(color(line), fill));
  }
  probe.remove();
}
