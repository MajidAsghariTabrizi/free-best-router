#!/usr/bin/env node
// cli.mjs — command-line entry for Free Best Router.
//   free-best-router [start]   start the router (default; same as `node src/index.mjs`)
//   free-best-router demo      deterministic offline fallback demo (simulated providers)
//   free-best-router doctor    check Node version, config, provider credentials, port and local endpoints
//   free-best-router --help / --version
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const rawArgs = process.argv.slice(2);
const first = rawArgs[0];
const cmd = !first || first.startsWith('-') ? (first === '--help' || first === '-h' ? 'help' : first === '--version' || first === '-v' ? 'version' : 'start') : first;

function readVersion() {
  try { return JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version || 'unknown'; } catch { return 'unknown'; }
}

function helpText() {
  return `Free Best Router ${readVersion()} — one OpenAI-compatible endpoint for free-tier models, with automatic fallback.

Usage:
  free-best-router [start]     Start the router (default; port 4098, override with FREE_ROUTER_PORT)
  free-best-router demo        Deterministic offline fallback demo (simulated providers, no keys, no network)
  free-best-router doctor      Check Node version, config, provider credentials (names only), port and local endpoints
  free-best-router --help      Show this help
  free-best-router --version   Show the version

Configuration:
  config.json in the package directory, or set FREE_ROUTER_CONFIG=/path/to/config.json
  Provider keys are read from environment variables (see .env.example and README).

Docs: https://github.com/MajidAsghariTabrizi/free-best-router`;
}

function checkNode() {
  const major = Number(process.versions.node.split('.')[0]);
  return { ok: major >= 22, detail: `Node ${process.versions.node} (>= 22 required)` };
}

function checkConfig() {
  const path = process.env.FREE_ROUTER_CONFIG || join(ROOT, 'config.json');
  if (!existsSync(path)) return { ok: false, path, config: null, detail: `config not found: ${path}` };
  try {
    const config = JSON.parse(readFileSync(path, 'utf8'));
    const hasPolicy = config.routing && config.routing.policy;
    return { ok: !!hasPolicy, path, config, detail: `loaded ${path}${hasPolicy ? ` (freeOnly=${config.routing.policy.freeOnly}, paidFallback=${config.routing.policy.paidFallback})` : ' — routing.policy missing'}` };
  } catch (err) {
    return { ok: false, path, config: null, detail: `invalid JSON in ${path}: ${err.message}` };
  }
}

function providerReport(config) {
  const entries = Object.entries((config && config.providers) || {});
  const lines = [];
  let anyConfigured = false;
  for (const [id, p] of entries) {
    if (!p || typeof p !== 'object') continue;
    const envName = p.apiKeyEnv || null;
    const keySet = envName ? !!process.env[envName] : null;
    let state;
    if (id === 'local') { state = p.enabled === false ? 'disabled' : 'auto-discovered (no credential)'; anyConfigured = anyConfigured || p.enabled !== false; }
    else if (id === 'freeai' && p.enabled !== true) state = 'disabled (opt-in: set providers.freeai.enabled=true)';
    else if (envName && keySet) { state = `configured (${envName} is set)`; anyConfigured = true; }
    else state = envName ? `no credential (${envName} not set)` : 'not configured';
    lines.push(`${id}: ${state}`);
  }
  return { lines, anyConfigured };
}

function portFree(host, port) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', (err) => resolve({ ok: false, detail: `port ${host}:${port} unavailable (${err.code || err.message})` }));
    s.once('listening', () => s.close(() => resolve({ ok: true, detail: `port ${host}:${port} is available` })));
    s.listen(port, host);
  });
}

function tcpProbe(host, port, timeoutMs = 400) {
  return new Promise((resolve) => {
    const s = net.connect({ host, port });
    const done = (v) => { try { s.destroy(); } catch {} resolve(v); };
    s.once('connect', () => done(true));
    s.once('error', () => done(false));
    s.setTimeout(timeoutMs, () => done(false));
  });
}

async function doctor() {
  let failures = 0;
  const line = (ok, label, detail) => { const tag = ok === null ? 'INFO' : ok ? 'OK  ' : 'FAIL'; if (ok === false) failures++; console.log(`[${tag}] ${label}: ${detail}`); };
  console.log(`Free Best Router doctor — v${readVersion()}`);
  line(checkNode().ok, 'node', checkNode().detail);
  const cfg = checkConfig();
  line(cfg.ok, 'config', cfg.detail);
  if (cfg.config) {
    const host = cfg.config.server?.host || '127.0.0.1';
    const port = Number(process.env.FREE_ROUTER_PORT || cfg.config.server?.port || 4098);
    const p = await portFree(host, port);
    line(p.ok, 'port', p.detail + (p.ok ? '' : ' — stop the process using it or set FREE_ROUTER_PORT'));
    const prov = providerReport(cfg.config);
    console.log('[INFO] providers (credential values are never printed):');
    for (const l of prov.lines) console.log(`       ${l}`);
    if (!prov.anyConfigured) line(null, 'providers', 'no provider credential or local endpoint looks configured — real requests will fail until at least one free provider key (or a local Ollama/LM Studio server) is available. `free-best-router demo` works without credentials.');
    const localProbes = [['ollama', 11434], ['lm-studio', 1234]];
    const found = [];
    for (const [name, lp] of localProbes) if (await tcpProbe('127.0.0.1', lp)) found.push(`${name} :${lp}`);
    line(null, 'local endpoints', found.length ? `reachable: ${found.join(', ')}` : 'no local Ollama (11434) / LM Studio (1234) detected');
  }
  console.log(failures === 0 ? '\nDoctor: no blocking issues found.' : `\nDoctor: ${failures} blocking issue(s) found.`);
  return failures === 0 ? 0 : 1;
}

if (cmd === 'help') { console.log(helpText()); process.exit(0); }
if (cmd === 'version') { console.log(readVersion()); process.exit(0); }
if (cmd === 'demo') {
  await import('../scripts/demo.mjs');
} else if (cmd === 'doctor') {
  process.exit(await doctor());
} else if (cmd === 'start') {
  await import('./index.mjs');
} else {
  console.error(`Unknown command: ${cmd}\n`);
  console.error(helpText());
  process.exit(2);
}
