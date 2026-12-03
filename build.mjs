#!/usr/bin/env node
/* Gera o index.html único a partir de src/template.html + src/game/*.js + assets. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)));
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const gameDir = path.join(root, 'src/game');
const gameFiles = fs.readdirSync(gameDir).filter(f => f.endsWith('.js')).sort();

const parts = {
  THREE: read('vendor/three.min.js'),
  QRCODE: read('vendor/qrcode.min.js'),
  WEAPON: read('src/assets/weapon.js'),
  MAP: read('src/assets/map.js'),
  NAVVOICE: read('src/assets/navvoice.js'),
  GAME: gameFiles.map(f => `\n/* ---- ${f} ---- */\n` + read(`src/game/${f}`)).join('\n')
};

function clean(js) {
  return js
    .replace(/\/\/# sourceMappingURL=.*$/gm, '')
    .replace(/\/\*# sourceMappingURL=.*?\*\//gs, '')
    .replace(/<\/script/gi, '<\\/script');
}

let out = read('src/template.html');
for (const key of Object.keys(parts)) {
  const marker = `/*__${key}__*/`;
  if (!out.includes(marker)) throw new Error('Marcador ausente no template: ' + marker);
  out = out.replace(marker, () => clean(parts[key]));
}
if (/\/\*__[A-Z]+__\*\//.test(out)) throw new Error('Sobrou marcador no build.');

fs.writeFileSync(path.join(root, 'index.html'), out);
const kb = (Buffer.byteLength(out) / 1024).toFixed(0);
console.log(`index.html gerado (${kb} KB) com ${gameFiles.length} módulos de jogo.`);
for (const f of gameFiles) console.log('  · src/game/' + f);
