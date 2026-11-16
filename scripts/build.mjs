import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';

const files = {};
const types = {html:'text/html; charset=utf-8', css:'text/css', js:'text/javascript', json:'application/json', webp:'image/webp', woff:'font/woff'};
for (const file of await readdir('public', {recursive:true, withFileTypes:true})) {
  if (!file.isFile()) continue;
  const path = file.parentPath + '/' + file.name;
  const route = '/' + path.slice('public/'.length);
  files[route] = [types[file.name.split('.').at(-1)], (await readFile(path)).toString('base64')];
}
await mkdir('dist/server', {recursive:true});
await writeFile('dist/server/index.js', 'const files = ' + JSON.stringify(files) + ';\n' + await readFile('worker/index.js','utf8'));
