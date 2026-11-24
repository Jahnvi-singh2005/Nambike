// Loads nambike_v2.html's single <script> block into a Node vm context with just enough browser-shaped
// stubs for it to execute top to bottom without throwing (it is not a module: every top-level statement,
// including state load and the final render() call, runs immediately). render() itself bails out as soon
// as it cannot find '#root' (document.getElementById('root') === null below), so the DOM/canvas/animation
// machinery is never actually exercised; only the plain functions and constants (scriptMix, the Roman to
// Kannada converter, generateParticipantCode, etc.) are needed and get attached to the returned context,
// callable directly from unit tests.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function noop() {}

function makeStubDocument() {
  const listeners = {};
  return {
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener: noop,
    createElement: () => ({ style: {}, setAttribute: noop, appendChild: noop, remove: noop, click: noop }),
    body: { appendChild: noop, innerText: '' },
    documentElement: { scrollWidth: 0, clientWidth: 0, scrollHeight: 0, clientHeight: 0 },
    hidden: false,
  };
}

function loadApp(htmlPath = path.resolve(__dirname, '..', '..', 'nambike_v2.html')) {
  const html = fs.readFileSync(htmlPath, 'utf8');
  const m = html.match(/<script>([\s\S]*)<\/script>/);
  if (!m) throw new Error('Could not find <script> block in ' + htmlPath);
  const code = m[1];

  const store = {};
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const sandbox = {
    console,
    Math, Date, JSON, Array, Object, String, Number, Boolean, RegExp, Promise, Map, Set,
    localStorage,
    location: { search: '', href: 'file:///nambike_v2.html', pathname: '/nambike_v2.html', protocol: 'file:' },
    history: { replaceState: noop },
    document: makeStubDocument(),
    navigator: { clipboard: { writeText: () => Promise.resolve() } },
    window: null, // filled in below to self-reference
    fetch: () => Promise.reject(new Error('no network in unit tests')),
    URL: URL,
    Blob: function Blob() {},
    setTimeout, clearTimeout, setInterval, clearInterval,
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    cancelAnimationFrame: clearTimeout,
    CSS: { escape: (s) => String(s) },
  };
  sandbox.window = sandbox;
  sandbox.window.innerWidth = 1366;
  sandbox.window.innerHeight = 768;
  sandbox.window.devicePixelRatio = 1;
  sandbox.window.addEventListener = noop;
  sandbox.window.removeEventListener = noop;
  sandbox.window.matchMedia = () => ({ matches: false });
  sandbox.window.location = sandbox.location;
  sandbox.window.localStorage = localStorage;
  sandbox.window.scrollTo = noop;
  sandbox.window.scrollY = 0;

  const context = vm.createContext(sandbox);
  vm.runInContext(code, context, { filename: 'nambike_v2-inline.js' });
  return context;
}

module.exports = { loadApp };
