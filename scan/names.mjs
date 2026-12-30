import fs from 'node:fs'; import { looks } from './catalog.mjs';
const o = {}; for (const l of await looks()) o[`${l.rep.id}-${l.rep.face}`] = l.rep.name; fs.writeFileSync('cache/scan/names.json', JSON.stringify(o)); console.log(Object.keys(o).length);
