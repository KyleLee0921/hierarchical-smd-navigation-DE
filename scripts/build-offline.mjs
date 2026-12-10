// Inline the local production bundle so the editor also opens via file://.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const html = readFileSync('dist/index.html', 'utf8');
const script = html.match(/<script [^>]*src="(\/assets\/[^"]+\.js)"[^>]*><\/script>/);
const style = html.match(/<link [^>]*href="(\/assets\/[^"]+\.css)"[^>]*>/);
if (!script || !style) throw new Error('Missing production assets. Run npm run build first.');
const read = asset => readFileSync(join('dist', asset), 'utf8');
const js = read(script[1]).replace(/<\/script/gi, '<\\/script');
const result = html.replace(script[0], () => '<script type="module">' + js + '</script>')
  .replace(style[0], () => '<style>' + read(style[1]) + '</style>');
const notices = ['react', 'react-dom', 'scheduler'].map(name =>
  name + '\n' + readFileSync(join('node_modules', name, 'LICENSE'), 'utf8')).join('\n');
writeFileSync('dist/SMD-Editor.html', result + '\n<!--\n' + notices + '\n-->\n');
