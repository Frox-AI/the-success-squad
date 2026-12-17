import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const file = new URL('../dist/index.html', import.meta.url);
if (!existsSync(file)) { console.error('dist/index.html missing'); process.exit(1); }
let html = readFileSync(file, 'utf8');
const head = [
  '<link rel="manifest" href="manifest.json" />',
  '<meta name="theme-color" content="#061214" />',
  '<meta name="mobile-web-app-capable" content="yes" />',
  '<meta name="apple-mobile-web-app-capable" content="yes" />',
  '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />',
  '<meta name="apple-mobile-web-app-title" content="Success Squad" />',
  '<link rel="apple-touch-icon" href="icons/apple-touch-icon.png" />',
].join('\n');
if (!html.includes('rel="manifest"')) html = html.replace('</head>', head + '\n</head>');
const sw = `<script>if('serviceWorker' in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('sw.js').catch(function(){});});}</script>`;
if (!html.includes("serviceWorker.register('sw.js')")) html = html.replace('</body>', sw + '\n</body>');
writeFileSync(file, html);
console.log('PWA tags + service worker registration injected into dist/index.html');
