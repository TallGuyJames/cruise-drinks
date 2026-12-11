// Rasterises the placeholder icon sources used by @capacitor/assets.
// Run: node assets/make-sources.mjs && npx capacitor-assets generate --android
import sharp from 'sharp';
const glass = `<path d="M136 120h240l-30 270a40 40 0 0 1-40 36H206a40 40 0 0 1-40-36z" fill="#fff"/>
<path d="M158 210h196l-20 176a20 20 0 0 1-20 18H198a20 20 0 0 1-20-18z" fill="#4fd1a5"/>
<rect x="290" y="60" width="18" height="170" rx="9" transform="rotate(18 299 145)" fill="#ff6f61"/>`;
const svg = (inner, bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${bg ? `<rect width="512" height="512" fill="${bg}"/>` : ''}${inner}</svg>`;
const fg = (s) => `<g transform="translate(256 256) scale(${s}) translate(-256 -243)">${glass}</g>`;
const out = (name, s, size = 1024) => sharp(Buffer.from(s)).resize(size, size).png().toFile(`assets/${name}`);
await out('icon-only.png', svg(fg(0.9), '#0b3d5c'));
await out('icon-foreground.png', svg(fg(0.62)));
await out('icon-background.png', svg('', '#0b3d5c'));
await out('splash.png', svg(fg(0.4), '#0b3d5c'), 2732);
await out('splash-dark.png', svg(fg(0.4), '#0b3d5c'), 2732);
