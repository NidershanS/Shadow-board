const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync(require.resolve('../outputs/index.html'), 'utf8');
const fn = html.match(/    function fitCutCurve\([\s\S]*?\n    }/)[0];
const outline = [[0,0],[14,0],[14.002,.008],[3,10],[0,0]].map(([x,y])=>({x,y}));
const result = vm.runInNewContext(fn+'; fitCutCurve(outline,0)', {outline});
assert.deepEqual(result.points, outline);
