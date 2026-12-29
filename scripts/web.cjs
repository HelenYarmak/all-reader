// Build offline WebView sources from the pinned npm packages and our own scripts.
const fs = require('node:fs');
const path = require('node:path');
const read = (file) => fs.readFileSync(file, 'utf8');
const lib = (pkg, name) => read(path.join(path.dirname(require.resolve(pkg)), name));
const web = (file) => read(path.join('reader-web', file));
const data = JSON.stringify({
  readability: lib('@mozilla/readability', 'Readability.js'),
  purify: lib('dompurify', 'purify.min.js'),
  snapshot: web('snapshot.js'),
  extract: web('extract.js'),
  reader: web('reader.js'),
  css: web('reader.css'),
});
const output = 'src/web-sources.json';
if (!fs.existsSync(output) || read(output) !== data) fs.writeFileSync(output, data);
