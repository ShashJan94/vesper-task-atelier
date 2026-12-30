// Records engineering evidence: SLOC, structure, requirement coverage, test results, API latency.
// Usage: node scripts/metrics.mjs
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT_DIR = path.join(ROOT, 'docs', 'metrics');
mkdirSync(OUT_DIR, { recursive: true });
const rel = (p) => path.relative(ROOT, p).replace(/\\/g, '/');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

// ---------- 1. SLOC ----------
const AREAS = [
  { key: 'server', label: 'Server (API, DB, middleware)', dir: 'src/server', exts: ['.mjs', '.sql'] },
  { key: 'web-js', label: 'Web client (JS modules)', dir: 'src/web', exts: ['.js'] },
  { key: 'web-ui', label: 'Web client (HTML + CSS)', dir: 'src/web', exts: ['.html', '.css'] },
  { key: 'scripts', label: 'Tooling & tests (seed, smoke, metrics, QA)', dir: 'scripts', exts: ['.mjs'] },
];

function countLines(file) {
  const ext = path.extname(file);
  const lines = readFileSync(file, 'utf8').split(/\r?\n/);
  let blank = 0, comment = 0, code = 0;
  let inBlock = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { blank += 1; continue; }
    if (ext === '.sql') { if (line.startsWith('--')) comment += 1; else code += 1; continue; }
    if (ext === '.css') {
      if (inBlock) { comment += 1; if (line.includes('*/')) inBlock = false; continue; }
      if (line.startsWith('/*')) { comment += 1; if (!line.includes('*/')) inBlock = true; continue; }
      code += 1; continue;
    }
    if (ext === '.html') { if (line.startsWith('<!--')) comment += 1; else code += 1; continue; }
    // js / mjs
    if (inBlock) { comment += 1; if (line.includes('*/')) inBlock = false; continue; }
    if (line.startsWith('//')) { comment += 1; continue; }
    if (line.startsWith('/*')) { comment += 1; if (!line.includes('*/')) inBlock = true; continue; }
    code += 1;
  }
  return { lines: lines.length, blank, comment, code };
}

const sloc = [];
const allProductFiles = [];
let totals = { files: 0, lines: 0, code: 0, comment: 0, blank: 0 };
for (const area of AREAS) {
  const dir = path.join(ROOT, area.dir);
  if (!existsSync(dir)) continue;
  const files = walk(dir).filter((f) => area.exts.includes(path.extname(f)));
  const acc = { files: files.length, lines: 0, code: 0, comment: 0, blank: 0 };
  for (const f of files) {
    if (area.key !== 'scripts') allProductFiles.push(f);
    const c = countLines(f);
    acc.lines += c.lines; acc.code += c.code; acc.comment += c.comment; acc.blank += c.blank;
  }
  sloc.push({ area: area.key, label: area.label, ...acc });
  totals = { files: totals.files + acc.files, lines: totals.lines + acc.lines, code: totals.code + acc.code, comment: totals.comment + acc.comment, blank: totals.blank + acc.blank };
}

// ---------- 2. structure ----------
const read = (f) => readFileSync(path.join(ROOT, f), 'utf8');
const serverFiles = walk(path.join(ROOT, 'src/server')).filter((f) => f.endsWith('.mjs'));
const webJs = walk(path.join(ROOT, 'src/web')).filter((f) => f.endsWith('.js'));
const allJs = [...serverFiles, ...webJs, ...walk(path.join(ROOT, 'scripts')).filter((f) => f.endsWith('.mjs'))];
let functions = 0, exported = 0, endpoints = 0, tables = 0, migrations = 0;
const endpointList = [];
for (const f of allJs) {
  const src = readFileSync(f, 'utf8');
  functions += (src.match(/\bfunction\s+[\w$]*\s*\(/g) || []).length + (src.match(/=>\s*\{/g) || []).length + (src.match(/^\s*(async\s+)?[a-zA-Z_$][\w$]*\s*\([^)]*\)\s*\{/gm) || []).length * 0;
  exported += (src.match(/export\s+(async\s+)?(function|const|class)\b/g) || []).length;
  if (f.includes(`${path.sep}modules${path.sep}`) || f.endsWith('server.mjs')) {
    for (const m of src.matchAll(/router\.(get|post|patch|delete)\('([^']+)'/g)) { endpoints += 1; endpointList.push(`${m[1].toUpperCase()} ${m[2]}`); }
  }
}
for (const f of walk(path.join(ROOT, 'src/server')).filter((p) => p.endsWith('.sql'))) {
  migrations += 1;
  const src = readFileSync(f, 'utf8');
  tables += (src.match(/CREATE TABLE\s+\w+/g) || []).length;
}
const views = readdirSync(path.join(ROOT, 'src/web/views')).filter((f) => f.endsWith('.js')).length;
const tokensCss = read('src/web/styles/tokens.css');
const designTokens = (tokensCss.match(/^\s*--[\w-]+:/gm) || []).length;
const charts = read('src/web/charts.js');
const chartRenderers = (charts.match(/export function (lineChart|barChart|stackedArea|donut|scatter|sparkline|hbars)/g) || []).length;
const cssRules = ['tokens', 'base', 'components', 'views'].reduce((a, n) => a + (read(`src/web/styles/${n}.css`).match(/\{/g) || []).length, 0);

// ---------- 3. requirements & tests ----------
const trace = JSON.parse(read('docs/traceability.json'));
const smoke = existsSync(path.join(OUT_DIR, 'smoke.json')) ? JSON.parse(readFileSync(path.join(OUT_DIR, 'smoke.json'), 'utf8')) : null;
const suites = {};
const passing = new Set();
for (const name of ['smoke', 'smtp-check', 'uitest']) {
  const file = path.join(OUT_DIR, `${name}.json`);
  if (!existsSync(file)) continue;
  const suite = JSON.parse(readFileSync(file, 'utf8'));
  suites[name] = { ran_at: suite.ran_at, total: suite.total, passed: suite.passed, failed: suite.failed };
  for (const r of suite.results || []) if (r.ok) passing.add(r.name);
}
const endpointSet = new Set(endpointList);
const requirements = trace.requirements.map((r) => {
  const missingFiles = (r.files || []).filter((f) => !existsSync(path.join(ROOT, f)));
  const missingEndpoints = (r.endpoints || []).filter((e) => !endpointSet.has(e));
  const declaredTests = r.tests || [];
  const verifiedTests = declaredTests.filter((t) => passing.has(t));
  const unverifiedTests = declaredTests.filter((t) => !passing.has(t));
  return {
    id: r.id, title: r.title, status: r.status || 'implemented', priority: r.priority || 'nfr',
    endpoints: r.endpoints || [], tests_declared: declaredTests.length, tests_passing: verifiedTests.length,
    missing_files: missingFiles, missing_endpoints: missingEndpoints, tests_not_in_smoke: unverifiedTests,
  };
});
const fr = requirements.filter((r) => r.id.startsWith('FR-'));
const nfr = requirements.filter((r) => r.id.startsWith('NFR-'));
const mustShould = fr.filter((r) => ['must', 'should'].includes(r.priority));
const implementedMustShould = mustShould.filter((r) => r.status === 'implemented');
const coverage = {
  functional_total: fr.length, functional_implemented: fr.filter((r) => r.status === 'implemented').length,
  functional_deferred: fr.filter((r) => r.status === 'deferred').length,
  nfr_total: nfr.length, nfr_implemented: nfr.filter((r) => r.status === 'implemented').length, nfr_partial: nfr.filter((r) => r.status === 'partial').length,
  must_should_total: mustShould.length, must_should_implemented: implementedMustShould.length,
  must_should_implemented_pct: mustShould.length ? Math.round((implementedMustShould.length / mustShould.length) * 100) : 0,
  requirements_with_passing_test: requirements.filter((r) => r.tests_passing > 0).length,
  requirements_with_missing_evidence: requirements.filter((r) => r.missing_files.length || r.missing_endpoints.length).length,
  tests_declared: requirements.reduce((a, r) => a + r.tests_declared, 0),
  tests_passing: requirements.reduce((a, r) => a + r.tests_passing, 0),
};

// ---------- 4. runtime latency on an isolated QA instance ----------
const qaDb = path.join(ROOT, 'data', 'metrics-qa.db');
const QA_PORT = 4179;
const runtime = { measured: false, base: `http://127.0.0.1:${QA_PORT}`, runs: 15 };
async function measureRuntime() {
  for (const s of ['', '-wal', '-shm']) { try { rmSync(qaDb + s, { force: true }); } catch { /* ignore */ } }
  const env = { ...process.env, VESPER_DB: qaDb, QUIET: '1', SEED_ADMIN_PASSWORD: 'vesper-gothic-2026' };
  const seed = spawnSync(process.execPath, ['scripts/seed.mjs', '--reset'], { cwd: ROOT, env, encoding: 'utf8' });
  if (seed.status !== 0) throw new Error(`QA seed failed: ${seed.stderr || seed.stdout}`);
  const child = spawn(process.execPath, ['src/server/server.mjs'], { cwd: ROOT, env: { ...env, PORT: String(QA_PORT) }, stdio: 'ignore' });
  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i += 1) {
      try { up = (await fetch(`${runtime.base}/api/health`)).ok; } catch { await new Promise((r) => setTimeout(r, 200)); }
    }
    if (!up) throw new Error('QA server did not start');

    const login = await fetch(`${runtime.base}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'vesper' },
      body: JSON.stringify({ email: 'admin@vesper.dev', password: 'vesper-gothic-2026' }),
    });
    const cookie = (login.headers.getSetCookie?.() || [])[0]?.split(';')[0] || '';

    const targets = [
      ['GET /api/health', '/api/health', false],
      ['GET / (index.html)', '/', false],
      ['GET /api/auth/me', '/api/auth/me', true],
      ['GET /api/tasks (list)', '/api/tasks', true],
      ['GET /api/metrics/overview?weeks=8', '/api/metrics/overview?weeks=8', true],
      ['GET /api/tasks/:id (detail)', '/api/tasks/1', true],
      ['GET /api/users (admin)', '/api/users', true],
    ];
    const rows = [];
    for (const [label, route, auth] of targets) {
      const times = [];
      let bytes = 0;
      for (let i = 0; i < runtime.runs; i += 1) {
        const t0 = performance.now();
        const res = await fetch(runtime.base + route, { headers: auth && cookie ? { Cookie: cookie } : {} });
        const text = await res.text();
        times.push(performance.now() - t0);
        bytes = Buffer.byteLength(text);
        if (!res.ok) throw new Error(`${route} → ${res.status}`);
      }
      times.sort((a, b) => a - b);
      const pct = (p) => Math.round(times[Math.min(times.length - 1, Math.floor(p * times.length))] * 10) / 10;
      rows.push({ route: label, p50_ms: pct(0.5), p95_ms: pct(0.95), min_ms: Math.round(times[0] * 10) / 10, max_ms: Math.round(times[times.length - 1] * 10) / 10, bytes, runs: runtime.runs });
    }
    runtime.measured = true;
    runtime.at = new Date().toISOString();
    runtime.node = process.version;
    runtime.rows = rows;
  } finally {
    child.kill();
    await new Promise((r) => setTimeout(r, 300));
    for (const s of ['', '-wal', '-shm']) { try { rmSync(qaDb + s, { force: true }); } catch { /* ignore */ } }
  }
}
try { await measureRuntime(); } catch (err) { runtime.error = err.message; console.error('runtime metrics skipped:', err.message); }

// ---------- 5. UI evidence ----------
const shotDir = path.join(OUT_DIR, 'screenshots');
const screenshots = existsSync(shotDir) ? readdirSync(shotDir).filter((f) => f.endsWith('.png')).sort() : [];

const metrics = {
  generated_at: new Date().toISOString(), app: 'Vesper', version: '1.0.0', course: trace.course, task: trace.task,
  runtime: { node: process.version, sqlite: 'node:sqlite (built-in)', external_dependencies: 0 },
  sloc: { areas: sloc, totals },
  structure: {
    files_product: allProductFiles.length, server_modules: ['auth', 'users', 'invitations', 'projects', 'tasks', 'focus', 'metrics', 'outbox', 'audit'],
    endpoints: endpoints, endpoint_list: endpointList, tables, migrations, views, chart_renderers: chartRenderers,
    design_tokens: designTokens, css_rules: cssRules, js_functions: functions, js_exports: exported,
  },
  coverage, requirements, tests: suites,
  performance: runtime,
  ui_evidence: { screenshots: screenshots.length, files: screenshots },
};
writeFileSync(path.join(OUT_DIR, 'metrics.json'), JSON.stringify(metrics, null, 2));

// ---------- 6. human-readable METRICS.md ----------
const md = [];
md.push(`# Vesper — recorded metrics`);
md.push(`Generated ${metrics.generated_at} · Node ${process.version} · zero external dependencies\n`);
md.push(`> Reproduce: \`node scripts/seed.mjs\`, \`node scripts/smoke.mjs\`, \`node scripts/visual.mjs\`, \`node scripts/metrics.mjs\`.`);
md.push(`\n## 1. Size (SLOC — physical lines)\n`);
md.push(`| Area | Files | Lines | Code | Comment | Blank |\n|---|---:|---:|---:|---:|---:|`);
for (const a of sloc) md.push(`| ${a.label} | ${a.files} | ${a.lines} | ${a.code} | ${a.comment} | ${a.blank} |`);
md.push(`| **Total** | **${totals.files}** | **${totals.lines}** | **${totals.code}** | **${totals.comment}** | **${totals.blank}** |`);
md.push(`\n## 2. Structure\n`);
md.push(`- HTTP endpoints: **${endpoints}** across 9 domain modules\n- SQL tables: **${tables}** (${migrations} migration file)\n- UI views: **${views}** · SVG chart renderers: **${chartRenderers}**\n- Design tokens: **${designTokens}** CSS custom properties · CSS rules: **${cssRules}**\n- JavaScript functions/arrows: **${functions}** · exports: **${exported}**`);
md.push(`\n## 3. Requirements coverage (docs/traceability.json)\n`);
md.push(`| Measure | Value |\n|---|---:|`);
md.push(`| Functional requirements implemented / total | ${coverage.functional_implemented} / ${coverage.functional_total} |`);
md.push(`| Functional requirements deferred | ${coverage.functional_deferred} |`);
md.push(`| Must/should requirements implemented | ${coverage.must_should_implemented} / ${coverage.must_should_total} (${coverage.must_should_implemented_pct}%) |`);
md.push(`| NFRs implemented · partial | ${coverage.nfr_implemented} · ${coverage.nfr_partial} |`);
md.push(`| Requirements with at least one passing acceptance test | ${coverage.requirements_with_passing_test} |`);
md.push(`| Requirements with declared tests passing | ${coverage.tests_passing} / ${coverage.tests_declared} |`);
md.push(`| Requirements with missing evidence (file/endpoint) | ${coverage.requirements_with_missing_evidence} |`);
md.push(`\n| ID | Requirement | Status | Endpoints | Tests passing / declared |\n|---|---|---|---:|---:|`);
for (const r of requirements) md.push(`| ${r.id} | ${r.title} | ${r.status} | ${r.endpoints.length} | ${r.tests_passing} / ${r.tests_declared} |`);
md.push(`\n## 4. Test suites\n`);
md.push(`| Suite | Script | Passed / total | Ran at |\n|---|---|---:|---|`);
const SUITE_LABEL = { smoke: 'API acceptance', 'smtp-check': 'SMTP delivery (fake local server)', uitest: 'UI click-through (real clicks)' };
for (const [k, v] of Object.entries(suites)) md.push(`| ${SUITE_LABEL[k] || k} | \`scripts/${k}.mjs\` | ${v.passed} / ${v.total} | ${v.ran_at} |`);
md.push(`\nPer-test detail: \`smoke.json\`, \`smtp-check.json\`, \`uitest.json\`.\n`);
md.push(`## 5. Performance (isolated instance, 15 runs per route)\n`);
if (runtime.measured) {
  md.push(`| Route | p50 (ms) | p95 (ms) | min | max | Response bytes |\n|---|---:|---:|---:|---:|---:|`);
  for (const r of runtime.rows) md.push(`| ${r.route} | ${r.p50_ms} | ${r.p95_ms} | ${r.min_ms} | ${r.max_ms} | ${r.bytes} |`);
  md.push(`\nMeasured on Node ${runtime.node}, loopback, seeded fixture of 104 tasks / 6 members. NFR-03 target: dashboard p95 < 300 ms → ${(runtime.rows.find((r) => r.route.includes('metrics'))?.p95_ms ?? Infinity) < 300 ? 'met' : 'not met'}.`);
} else md.push(`_Runtime measurement skipped: ${runtime.error || 'unknown error'}_`);
md.push(`\n## 6. UI evidence\n`);
md.push(`${screenshots.length} screenshots in \`docs/metrics/screenshots/\`: ${screenshots.map((s) => `\`${s}\``).join(', ')}`);
writeFileSync(path.join(OUT_DIR, 'METRICS.md'), md.join('\n') + '\n');
console.log(`metrics → docs/metrics/metrics.json and METRICS.md`);
console.log(`SLOC code=${totals.code} lines=${totals.lines} files=${totals.files}; endpoints=${endpoints}; must/should=${coverage.must_should_implemented}/${coverage.must_should_total}; tests=${smoke?.passed}/${smoke?.total}; p95 metrics=${runtime.rows?.find((r) => r.route.includes('metrics'))?.p95_ms}ms`);
