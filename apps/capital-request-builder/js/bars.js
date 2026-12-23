// The sensitivity bars. Plain SVG, because four bars don't need a chart library, and SVG prints without extra settings.
const SVG = 'http://www.w3.org/2000/svg';

/** Where each bar starts and how long it is, in percent of the track, with zero always in view. */
export function barSizes(values) {
  const low = Math.min(0, ...values);
  const span = Math.max(0, ...values) - low || 1;
  const zero = (-low / span) * 100;
  return { zero, bars: values.map((v) => ({ start: ((Math.min(0, v) - low) / span) * 100, size: (Math.abs(v) / span) * 100 })) };
}

export function barDrawing({ start, size }, zero, loses) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 100 10');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const add = (x, y, width, height, name) => {
    const box = document.createElementNS(SVG, 'rect');
    for (const [key, value] of Object.entries({ x, y, width, height, class: name })) box.setAttribute(key, value);
    svg.append(box);
  };
  add(start, 1.5, size, 7, loses ? 'loss' : 'gain');
  add(Math.min(zero, 99.6), 0, 0.4, 10, 'zero');
  return svg;
}
