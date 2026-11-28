// Gera index.html (página única) a partir de template.html + seed.json (cópia local usada quando o Notion não responde).
import { readFileSync, writeFileSync } from 'node:fs';
const dir = new URL('.', import.meta.url);
const seed = JSON.stringify(JSON.parse(readFileSync(new URL('seed.json', dir), 'utf8'))).replace(/</g, '\\u003c');
const html = readFileSync(new URL('template.html', dir), 'utf8').replace('/*SEED*/', () => seed);
writeFileSync(new URL('index.html', dir), html);
console.log('gta-acervo/index.html', (html.length / 1024).toFixed(0), 'KB');
