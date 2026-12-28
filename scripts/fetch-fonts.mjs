// Downloads OFL fonts from Google Fonts (latin subset only) and self-hosts them.
// Run once: node scripts/fetch-fonts.mjs
import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outDir = path.join(root, 'src', 'web', 'fonts');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const URL_CSS = 'https://fonts.googleapis.com/css2?family=Pirata+One&family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap';

const css = await (await fetch(URL_CSS, { headers: { 'User-Agent': UA } })).text();
const parts = css.split(/\/\*\s*([a-z-]+)\s*\*\//);
let out = '';
// parts = [pre, subset, block, subset, block, ...]
for (let i = 1; i < parts.length; i += 2) {
  const subset = parts[i];
  const block = parts[i + 1];
  if (!['latin'].includes(subset)) continue;
  const fam = /font-family:\s*'([^']+)'/.exec(block)[1];
  const style = /font-style:\s*(\w+)/.exec(block)[1];
  const weight = /font-weight:\s*(\d+)/.exec(block)[1];
  const url = /url\((https:[^)]+)\)/.exec(block)[1];
  const file = `${fam.toLowerCase().replace(/\s+/g, '-')}-${weight}${style === 'italic' ? '-italic' : ''}.woff2`;
  const buf = Buffer.from(await (await fetch(url, { headers: { 'User-Agent': UA } })).arrayBuffer());
  await writeFile(path.join(outDir, file), buf);
  out += `/* ${fam} ${weight} ${style} — SIL Open Font License 1.1 */\n` + block.replace(/url\(https:[^)]+\)/, `url('./${file}')`) + '\n';
  console.log('saved', file, buf.length);
}
await mkdir(outDir, { recursive: true });
await writeFile(path.join(outDir, 'fonts.css'), out);
console.log('wrote fonts.css', out.length, 'bytes');
