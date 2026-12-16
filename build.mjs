import { build } from 'esbuild';
import { readFileSync as read, writeFileSync } from 'node:fs';
const bundle = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'iife',
  minify: true,
  write: false,
});
const src = (f) => read('src/' + f, 'utf8');
const data = (f, t) => 'data:' + t + ';base64,' + read(f).toString('base64');
const css = src('style.css')
  .replace(/@file\((.*?)\)/g, (_, name) =>
    data('node_modules/@fontsource/' + name + '.woff2', 'font/woff2'),
  )
  .replaceAll('ARTWORK', data('assets/riviera.png', 'image/png'));
const notices = ['three', '@fontsource/barlow', '@fontsource/barlow-condensed']
  .map((name) => read('node_modules/' + name + '/LICENSE', 'utf8'))
  .join('\n');
writeFileSync(
  'index.html',
  src('layout.html')
    .replace('NOTICES', () => notices)
    .replace('STYLE', () => css)
    .replace('SCRIPT', () => bundle.outputFiles[0].text.replaceAll('</script', '<\\/script')),
);
