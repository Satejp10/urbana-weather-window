// Compare data-driven params (renderer/climate-params.js + data/urbana_climate.json) with the approved frames in tools/frames.json.
//   node tools/check_params.js            print every field, its frame value, its data value, and whether it matches
//   node tools/check_params.js --json     also write tools/out/params.json (data-driven params for each frame, for tools/render.py)
// Sun and moon pass within 0.5 deg. A field listed in EXPECTED differs on purpose (a rule chosen after the frame was made);
// any other difference fails. Exit code 1 on failure.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const CP = require(path.join(ROOT, 'renderer', 'climate-params.js'));
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'urbana_climate.json')));
const frames = JSON.parse(fs.readFileSync(path.join(__dirname, 'frames.json')));

const FRAMES = {   // the date and hour each approved frame shows; frames were drawn with 2026's sky
  'jan15-0740': { month: 1, day: 15, hour: 7 + 40 / 60, wet: false, year: 2026 },
  'jun10-1700-dry': { month: 6, day: 10, hour: 17, wet: false, year: 2026 },
  'jun10-1700-wet': { month: 6, day: 10, hour: 17, wet: true, year: 2026 },
};
// Why a field may differ from the approved frame.
const DRY = 'dry-day rule: the January frame used all-day values; the default view now uses dry-day averages';
const EXPECTED = {
  'jan15-0740': { tempNow: DRY + ', and the hour is read at 7:40 (between the 7:00 and 8:00 readings) instead of the 8:00 reading', lo: DRY, hi: DRY, cloud: DRY },
};
const ANGLE = new Set(['sun.az', 'sun.alt', 'moon.az', 'moon.alt']);
const flat = (o, p = '', out = {}) => { for (const [k, v] of Object.entries(o)) (v && typeof v === 'object') ? flat(v, p + k + '.', out) : (out[p + k] = v); return out; };

let fail = 0; const outParams = {};
for (const [name, q] of Object.entries(FRAMES)) {
  const P = CP.paramsFor(data, q); outParams[name] = P;
  const a = flat(frames[name]), b = flat(P);
  console.log(`\n${name}`);
  for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])]) {
    const x = a[k], y = b[k];
    let ok, note = '';
    if (ANGLE.has(k)) ok = x === undefined || Math.abs(x - y) <= 0.5;
    else if (x === undefined) { ok = true; note = k.startsWith('moon') ? 'frame has no moon (below the horizon)' : k === 'wet' ? 'frame leaves it out (same as false)' : 'not in frame'; }
    else ok = Math.abs(x - y) < 1e-9 || x === y;
    const why = EXPECTED[name] && EXPECTED[name][k.split('.')[0]];
    const tag = ok ? 'ok' : why ? 'differs (expected)' : 'FAIL';
    if (!ok && !why) fail++;
    console.log(`  ${tag.padEnd(18)} ${k.padEnd(11)} frame ${String(x).padEnd(8)} data ${String(y).padEnd(8)} ${note || (!ok && why) || ''}`);
  }
}
if (process.argv.includes('--json')) {
  fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'out', 'params.json'), JSON.stringify(outParams, null, 1));
}
console.log(fail ? `\n${fail} unexpected difference(s)` : '\nall fields match or differ only where a rule changed');
process.exit(fail ? 1 : 0);
