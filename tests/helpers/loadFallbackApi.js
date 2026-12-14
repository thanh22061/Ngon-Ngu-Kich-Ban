const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

function createLocalStorage() {
  const store = new Map();
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };
}

/**
 * Nạp public/js/api.js vào sandbox kèm các module shared đúng như index.html.
 */
function loadFallbackApi() {
  const source = fs.readFileSync(path.join(__dirname, '../../public/js/api.js'), 'utf8');
  const localStorage = createLocalStorage();
  const sandbox = {
    window: { location: { port: '5000', pathname: '/' }, app: { handleSessionExpired() {} } },
    localStorage,
    fetch: async () => {
      throw new Error('Failed to fetch');
    },
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    URLSearchParams,
    TextEncoder,
    crypto: webcrypto,
    atob: (value) => Buffer.from(value, 'base64').toString('binary'),
    btoa: (value) => Buffer.from(value, 'binary').toString('base64'),
  };
  vm.createContext(sandbox);

  const sharedModules = [
    ['shared/roles.js', 'SZRoles'],
    ['shared/pricing.js', 'SZPricing'],
    ['shared/paymentPolicy.js', 'SZPaymentPolicy'],
  ];
  sharedModules.forEach(([file, globalName]) => {
    const sharedSource = fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
    vm.runInContext(sharedSource, sandbox, { filename: file });
    sandbox.window[globalName] = sandbox[globalName];
  });

  vm.runInContext(source, sandbox, { filename: 'public/js/api.js' });
  return { api: sandbox.window.api, localStorage, sandbox };
}

module.exports = { createLocalStorage, loadFallbackApi };
