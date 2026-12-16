// Boots the real Express app and dumps all live registered routes.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'x';
const app = require('../src/app');
const list = [];
function walk(stack, base) {
  for (const l of stack) {
    if (l.route) {
      for (const m of Object.keys(l.route.methods)) {
        list.push(`${m.toUpperCase()} ${(base + l.route.path).replace(/\/+/g, '/')}`);
      }
    } else if (l.name === 'router' && l.handle && l.handle.stack) {
      let p = '';
      const src = l.regexp && l.regexp.source ? l.regexp.source : '';
      const m = src.match(/\^\\\/([^\\?]+)/) || src.match(/\^\/?([^\\?]+)/);
      if (m) {
        p = '/' + m[1]
          .replace(/\\\//g, '/')
          .replace(/\(\?:\(\[\^\/\]\+\(\?:\/\)\?\)\)/g, ':id')
          .replace(/\(\[\^\/\]\+\(\?:\/\)\?\)/g, ':id')
          .replace(/\\/g, '');
      }
      walk(l.handle.stack, base + p);
    }
  }
}
walk(app._router.stack, '');
console.log('APP LOADED OK');
console.log('TOTAL LIVE ROUTES:', list.length);
console.log(list.sort().join('\n'));
process.exit(0);
