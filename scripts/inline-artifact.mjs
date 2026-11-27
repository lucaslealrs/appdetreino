// Junta o build em um único HTML (artifact do Claude): sem <html>/<head>, com JS e CSS inline.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
const dir = 'dist-artifact/assets';
const files = readdirSync(dir);
const js = files.filter((f) => f.endsWith('.js')).map((f) => readFileSync(`${dir}/${f}`, 'utf8')).join('\n');
const css = files.filter((f) => f.endsWith('.css')).map((f) => readFileSync(`${dir}/${f}`, 'utf8')).join('\n');
const html = `<title>Treino</title>
<meta name="theme-color" content="#111214">
<style>${css}</style>
<div id="root"></div>
<script type="module">${js.replace(/<\/script/gi, '<\\/script')}</script>
`;
writeFileSync('dist-artifact/treino.html', html);
console.log('dist-artifact/treino.html', (html.length / 1024).toFixed(0), 'KB');
