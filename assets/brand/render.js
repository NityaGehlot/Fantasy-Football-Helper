const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const dir = process.argv[2];
const jobs = [
  ['logo.svg', 1024, 'preview-1024.png', true],
  ['logo-square.svg', 1024, '../icon.png', false],
  ['adaptive-foreground.svg', 1024, '../adaptive-icon.png', true],
  ['adaptive-foreground.svg', 1024, '../splash-icon.png', true],
  ['logo.svg', 48, '../favicon.png', true],
  ['logo-small.svg', 16, 'ext-16.png', true], ['logo-small.svg', 48, 'ext-48.png', true], ['logo.svg', 128, 'ext-128.png', true],
];
(async () => {
  const b = await chromium.launch();
  for (const [svg, size, out, transparent] of jobs) {
    const p = await b.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    const src = fs.readFileSync(path.join(dir, svg), 'utf8');
    await p.setContent(`<html><body style="margin:0;background:transparent">${src.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
    await p.screenshot({ path: path.join(dir, out), omitBackground: transparent, clip: { x: 0, y: 0, width: size, height: size } });
    await p.close();
  }
  // Preview sheet for review: the mark at real sizes on light and dark
  const p = await b.newPage({ viewport: { width: 760, height: 300 }, deviceScaleFactor: 2 });
  const big = fs.readFileSync(path.join(dir, 'logo.svg'), 'utf8').replace('<svg ', '<svg width="200" height="200" ');
  const img = (f, s) => `<img src="data:image/png;base64,${fs.readFileSync(path.join(dir, f)).toString('base64')}" width="${s}" height="${s}" style="image-rendering:pixelated">`;
  await p.setContent(`<body style="margin:0;display:flex;font-family:system-ui"><div style="flex:1;background:#f4f6fc;display:flex;align-items:center;justify-content:center;gap:24px">${big}${img('ext-48.png',48)}${img('ext-16.png',16)}</div><div style="flex:1;background:#111827;display:flex;align-items:center;justify-content:center;gap:24px">${big}${img('ext-48.png',48)}${img('ext-16.png',16)}</div></body>`);
  await p.screenshot({ path: path.join(dir, 'preview-sheet.png') });
  await b.close();
})();
