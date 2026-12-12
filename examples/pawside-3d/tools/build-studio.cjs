'use strict';
const fs = require('node:fs');
const path = require('node:path');
const dir = path.join(__dirname, '../web');
const file = process.argv[2] || 'Pawside-Studio.html';
const license = fs.readFileSync(path.join(dir, 'vendor/THREE-LICENSE'), 'utf8');

function bundle(folder) {
  const source = name => fs.readFileSync(path.resolve(folder, name), 'utf8');
  return source('index.html')
    .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, style) =>
      '<style>\n' + source(style) + '\n</style>')
    .replace(/<script src="([^"]+)"><\/script>/g, (_, filename) => {
      const credit = filename.endsWith('vendor/three.min.js') ? '/*\n' + license + '\n*/\n' : '';
      return '<script>\n' + credit + source(filename).replace(/<\/script/gi, '<\\/script') + '\n</script>';
    });
}

const starDir = path.join(dir, 'star');
const ref = 'ref/silvercoon-volume.webp';
const star = bundle(starDir).replace(ref, () => 'data:image/webp;base64,' +
  fs.readFileSync(path.join(starDir, ref)).toString('base64'));
const payload = '<script id="pawside-embedded-star" type="text/plain">' +
  Buffer.from(star, 'utf8').toString('base64') + '</script>';
const html = bundle(dir).replace('<body>', () => '<body>' + payload);
if (!html.includes(payload)) throw Error('Expected a <body> insertion point');
fs.writeFileSync(file, html);
if (process.argv[3]) fs.writeFileSync(process.argv[3], star);
