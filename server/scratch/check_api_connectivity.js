// Checks client api.<verb>('<path>') calls against registered server routes,
// correctly expanding nested router.use('<path>', subRouter) mounts.
const fs = require('node:fs');
const path = require('node:path');

const clientRoot = path.join(__dirname, '..', '..', 'client', 'src');
const serverRoot = path.join(__dirname, '..', 'src', 'modules');
const appJs = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');

function walk(dir, exts, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, exts, acc);
    else if (exts.some(e => entry.name.endsWith(e))) acc.push(full);
  }
  return acc;
}

// ─── top-level mounts from app.js ─────────────────────────────
const mountMap = {}; // routerRequirePath -> base path
for (const m of appJs.matchAll(/app\.use\('([^']+)',\s*([\w.]+|require\('[^']+'\))\)/g)) {
  mountMap[m[2]] = m[1];
}

const routes = new Set();
const routeRe = /router\.(get|post|patch|put|delete)\(\s*'([^']+)'/gm;
const subMountRe = /router\.use\(\s*'([^']*)'\s*,\s*(\w+)\s*\)/g;

function registerRoutes(file, prefix) {
  const raw = fs.readFileSync(fs.existsSync(file) ? file : file + '.js', 'utf8');
  const text = raw.split('\n').filter(l => !l.trim().startsWith('//')).join('\n');
  for (const m of text.matchAll(routeRe)) {
    const full = `${prefix}/${m[2] === '/' ? '' : m[2]}`.replace(/\/{2,}/g, '/');
    routes.add(`${m[1].toUpperCase()} ${full.startsWith('/') ? full : '/' + full}`.replace(/\/$/, '') || '/');
  }
  for (const m of text.matchAll(subMountRe)) {
    const subVar = m[2];
    // find require for subVar
    const reqRe = new RegExp(`const\\s+${subVar}\\s*=\\s*require\\('([^']+)'\\)`);
    const req = text.match(reqRe);
    if (!req) continue;
    const subPath = path.join(path.dirname(file), req[1].replace(/^\.\//,'').replace(/\//g, path.sep));
    registerRoutes(subPath, `${prefix}/${m[1]}`.replace(/\/+/g, '/'));
  }
}

for (const [requireExpr, base] of Object.entries(mountMap)) {
  let reqPath;
  if (requireExpr.startsWith('require(')) {
    reqPath = requireExpr.match(/require\('([^']+)'\)/)[1];
  } else {
    const reqRe = new RegExp(`const\\s+${requireExpr.replace(/\./g, '\\.')}(?:\\.routes)?\\s*=\\s*require\\('([^']+)'\\)`);
    const req = appJs.match(reqRe);
    if (!req) continue;
    reqPath = req[1];
  }
  const routePath = path.join(__dirname, '..', 'src', reqPath.replace(/^\.\//, '').replace(/\//g, path.sep));
  const resolved = fs.existsSync(routePath) ? routePath : routePath + '.js';
  registerRoutes(resolved, base);
}

// ─── client calls ─────────────────────────────────────────────
const clientFiles = walk(clientRoot, ['.js', '.jsx']);
const calls = new Set();
const callRe = /api\.(get|post|patch|put|delete)\((['"`])([^'"`?]+)\2/g;
for (const file of clientFiles) {
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(callRe)) {
    calls.add(`${m[1].toUpperCase()} ${m[3]}`);
  }
}

// ─── compare ──────────────────────────────────────────────────
const missing = [];
for (const call of [...calls].sort()) {
  const sp = call.indexOf(' ');
  const verb = call.slice(0, sp);
  const callPath = ('/api' + call.slice(sp + 1)).replace(/[$][{][^}]+[}]/g, ':id').replace(/[/]+/g, '/');
  let found = false;
  for (const route of routes) {
    const rsp = route.indexOf(' ');
    const rv = route.slice(0, rsp);
    const rp = route.slice(rsp + 1);
    if (rv !== verb) continue;
    const rx = new RegExp('^' + rp.replace(/:[^/]+/g, '[^/]+') + '$');
    if (rx.test(callPath)) { found = true; break; }
  }
  if (!found) missing.push(`${verb} ${callPath}`);
}

console.log(`Distinct client api calls: ${calls.size}`);
console.log(`Registered server routes: ${routes.size}`);
console.log('');
console.log('=== CLIENT CALLS WITH NO MATCHING SERVER ROUTE ===');
if (!missing.length) console.log('(none — every client call maps to a server route)');
else missing.forEach(m => console.log('  ' + m));
console.log('');
console.log('=== SERVER ROUTES NEVER CALLED FROM CLIENT ===');
const unused = [...routes].sort().filter(r => {
  const rsp = r.indexOf(' ');
  const rv = r.slice(0, rsp);
  const rp = r.slice(rsp + 1).replace(/:[^/]+/g, '[^/]+');
  const rx = new RegExp('^' + rp + '$');
  for (const c of calls) {
    const csp = c.indexOf(' ');
    if (c.slice(0, csp) !== rv) continue;
    const cp = c.slice(csp + 1).replace(/\$\{[^}]+\}/g, ':id').replace(/\/+/g, '/');
    if (new RegExp('^' + rp.replace(/:[^/]+/g, '[^/]+') + '$').test(cp)) return false;
  }
  return true;
});
if (!unused.length) console.log('(none)');
else unused.forEach(u => console.log('  ' + u));

