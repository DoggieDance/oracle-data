// Runs a copy of the app's own script (cache/engine-<name>.js) in Node, without its start-up code, and hands out the engine's functions.
const fs = require('fs'), vm = require('vm'), path = require('path');
module.exports = function load(name) {
let src = fs.readFileSync(path.join(__dirname, '..', 'cache', 'engine-' + name + '.js'), 'utf8');
const cut = src.indexOf('const __oracleRoot = ReactDOM.createRoot');
if (cut < 0) throw new Error('start-up code not found');
const tryAt = src.lastIndexOf('try {', cut);
src = src.slice(0, tryAt);
const noop = () => {}, el = () => ({ style: {}, classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, setAttribute: noop, appendChild: noop, addEventListener: noop, removeEventListener: noop, querySelector: () => null, querySelectorAll: () => [], getContext: () => null, dataset: {} });
const store = new Map();
const g = {
  console: { log: noop, info: noop, warn: noop, error: (...a) => console.error('[page]', ...a.map(x => String(x).slice(0, 300))), table: noop, group: noop, groupEnd: noop, groupCollapsed: noop },
  setTimeout, clearTimeout, setInterval: () => 0, clearInterval: noop, requestAnimationFrame: noop, cancelAnimationFrame: noop, queueMicrotask, URL, URLSearchParams, TextEncoder, TextDecoder, Blob: globalThis.Blob, AbortController, performance, structuredClone, crypto: globalThis.crypto, Intl,
  fetch: () => new Promise(noop),
  localStorage: { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k), key: () => null, length: 0 },
  navigator: { userAgent: 'node', language: 'en-US', platform: 'node', onLine: true, maxTouchPoints: 0 },
  matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop, addListener: noop, removeListener: noop }),
  location: { href: 'http://localhost/', search: '', hash: '', pathname: '/', origin: 'http://localhost', hostname: 'localhost', protocol: 'http:' },
  history: { state: null, pushState: noop, replaceState: noop, back: noop },
  React: new Proxy({ createElement: () => null, Fragment: 'f', Component: class {}, memo: f => f, forwardRef: f => f, createContext: () => ({ Provider: 'p' }), useState: v => [v, noop], useEffect: noop, useRef: v => ({ current: v }), useCallback: f => f, useMemo: f => f(), useUnmount: noop }, { get: (t, k) => k in t ? t[k] : noop }),
  ReactDOM: { createRoot: () => ({ render: noop }), createPortal: () => null },
  innerWidth: 1200, innerHeight: 800, devicePixelRatio: 1, addEventListener: noop, removeEventListener: noop, dispatchEvent: noop, scrollTo: noop, Image: class {}, MutationObserver: class { observe() {} disconnect() {} }, IntersectionObserver: class { observe() {} disconnect() {} }, ResizeObserver: class { observe() {} disconnect() {} }, Event: class {}, CustomEvent: class {}, HTMLElement: class {}, indexedDB: { open: () => ({}) }, getComputedStyle: () => ({ getPropertyValue: () => '' }), Worker: class { postMessage() {} }, BroadcastChannel: class { postMessage() {} close() {} }
};
g.document = Object.assign(el(), { getElementById: () => el(), createElement: el, createElementNS: el, documentElement: el(), body: el(), head: el(), visibilityState: 'visible', hidden: false, readyState: 'complete', cookie: '' });
g.window = g; g.self = g; g.globalThis = g; g.top = g; g.parent = g;
vm.createContext(g);
const want = ['buildEngineModel', 'extractAtoms', 'readRoles', 'roleShelves', 'roleAssign', 'computeCoverage', 'classifyCard', 'ATOMS', 'RAILS', 'STUDY_DB', 'PACKAGES', 'ROLE_TRIGGERS', 'ROLE_EFFECTS', 'BUILD', 'GATES', 'railGate', 'railLeadFirst', 'railRebuild', 'RAIL_SHELF_CAP', 'PACKAGE_FILL_Q', 'roleJobLine', 'oracleOf'];
vm.runInContext(src + '\n;globalThis.__X = {' + want.map(w => w + ': (typeof ' + w + " === 'undefined' ? undefined : " + w + ')').join(',') + '};', g, { filename: 'engine.js' });
return g.__X;
};
