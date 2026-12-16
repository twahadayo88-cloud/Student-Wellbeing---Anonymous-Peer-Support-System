const fs = require('fs');
const p = 'server/scratch/check_api_connectivity.js';
let t = fs.readFileSync(p, 'utf8');
// replace the double-escaped \\\\{ with single {
const lines = t.split('\n');
lines.forEach((l, i) => {
  if (l.includes('callPath = ') && l.includes(':id')) {
    lines[i] = "  const callPath = ('/api' + call.slice(sp + 1)).replace(/[$][{][^}]+[}]/g, ':id').replace(/[/]+/g, '/');";
  }
});
fs.writeFileSync(p, lines.join('\n'));
console.log(lines[77]);
