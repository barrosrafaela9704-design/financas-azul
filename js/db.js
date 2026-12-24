(function () {
  const FinApp = (window.FinApp = window.FinApp || {});

  const DB_NAME = 'financas_azul_db';
  const DB_VERSION = 2;
  const STORES = ['transactions', 'categories', 'accounts', 'recurring', 'settings'];
  const FALLBACK_KEY = 'financas_azul_fallback_v1';
  const RECURRING_LS_KEY = 'financas_azul_recurring_sidecar_v1';

  let dbInstance = null;
  let useFallback = false;
  let recurringInLocalStorage = false;
  let cloudSyncEnabled = false;
  let onCloudError = null;
  let localWriteCounter = 0;

  function setCloudSync(enabled, errorHandler) {
    cloudSyncEnabled = Boolean(enabled);
    if (typeof errorHandler === 'function') onCloudError = errorHandler;
  }

  function notifyCloudError(err) {
    if (onCloudError) onCloudError(err);
  }

  function fireCloud(promise) {
    if (!cloudSyncEnabled || !FinApp.cloud) return;
    promise.catch((err) => notifyCloudError(err));
  }

  function readRecurringLS() {
    try {
      const raw = localStorage.getItem(RECURRING_LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch (_) {}
    return [];
  }

  function writeRecurringLS(list) {
    try {
      localStorage.setItem(RECURRING_LS_KEY, JSON.stringify(list));
    } catch (_) {}
  }

  function readFallback() {
    try {
      const raw = localStorage.getItem(FALLBACK_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return { transactions: [], categories: [], accounts: [], recurring: [], settings: [] };
  }

  function writeFallback(data) {
    try {
      localStorage.setItem(FALLBACK_KEY, JSON.stringify(data));
    } catch (_) {}
  }

  function openDB(version) {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      let settled = false;
      const done = (fn, arg) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        fn(arg);
      };

      const req = version ? indexedDB.open(DB_NAME, version) : indexedDB.open(DB_NAME);
      const timer = setTimeout(() => {
        done(reject, new Error('IndexedDB open timeout'));
      }, 1800);

      req.onupgradeneeded = () => {
        const db = req.result;
        STORES.forEach((name) => {
          if (!db.objectStoreNames.contains(name)) {
            db.createObjectStore(name, { keyPath: 'id' });
          }
        });
      };
      req.onblocked = () => {
        done(reject, new Error('IndexedDB blocked'));
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          try { db.close(); } catch (_) {}
        };
        done(resolve, db);
      };
      req.onerror = () => done(reject, req.error || new Error('IndexedDB open error'));
    });
  }

  async function init() {
    try {
      dbInstance = await openDB(DB_VERSION);
      useFallback = false;
      recurringInLocalStorage = false;
      // Migrate any recurring rules previously saved in sidecar localStorage
      const sidecar = readRecurringLS();
      if (sidecar.length && dbInstance.objectStoreNames.contains('recurring')) {
        await putMany('recurring', sidecar);
        writeRecurringLS([]);
      }
    } catch (_) {
      // If another older tab blocked the v1->v2 upgrade, open the existing DB version safely
      try {
        dbInstance = await openDB();
        useFallback = false;
        recurringInLocalStorage = !dbInstance.objectStoreNames.contains('recurring');
      } catch (__) {
        useFallback = true;
        recurringInLocalStorage = true;
      }
    }

    const [categories, accounts] = await Promise.all([
      getAll('categories'),
      getAll('accounts')
    ]);

    if (!categories.length) {
      await putMany('categories', FinApp.DEFAULT_CATEGORIES);
    } else {
      // Safe non-destructive migration for updated category labels (Faxineira -> Serviços gerais, Internet separated from Plano de celular)
      const updates = [];
      const hasInternet = categories.some((c) => c.id === 'cat-internet');
      if (!hasInternet) {
        updates.push({ id: 'cat-internet', name: 'Internet', type: 'expense', color: '#2563EB', icon: '🌐' });
      }
      const cel = categories.find((c) => c.id === 'cat-celular');
      if (cel && cel.name === 'Celular / Internet') {
        updates.push({ ...cel, name: 'Plano de celular', color: '#0891B2' });
      }
      const fax = categories.find((c) => c.id === 'cat-faxineira');
      if (fax && (fax.name === 'Faxineira' || fax.name === 'Serviços Gerais')) {
        updates.push({ ...fax, name: 'Serviços gerais', icon: fax.icon || '🧹' });
      }
      // Smart emoji upgrade for custom categories still using generic placeholders (📌, 🏷️, empty)
      for (const cat of categories) {
        if (!cat.icon || cat.icon === '📌' || cat.icon === '🏷️' || cat.icon === '•') {
          const suggested = FinApp.suggestCategoryIcon(cat.name, cat.icon);
          if (suggested && suggested !== cat.icon) {
            updates.push({ ...cat, icon: suggested });
          }
        }
      }
      if (updates.length) {
        await putMany('categories', updates);
      }
    }
    if (!accounts.length) {
      await putMany('accounts', FinApp.DEFAULT_ACCOUNTS);
    } else {
      // Safely add any newly introduced default cards & keep logoKey mapped
      const existingIds = new Set(accounts.map((a) => a.id));
      const missing = FinApp.DEFAULT_ACCOUNTS.filter((a) => !existingIds.has(a.id));
      const logoUpdates = accounts
        .filter((a) => !a.logoKey)
        .map((a) => {
          const def = FinApp.DEFAULT_ACCOUNTS.find((d) => d.id === a.id);
          return def && def.logoKey ? { ...a, logoKey: def.logoKey } : null;
        })
        .filter(Boolean);
      const toSave = [...missing, ...logoUpdates];
      if (toSave.length) {
        await putMany('accounts', toSave);
      }
    }
  }

  function getAll(storeName) {
    if (storeName === 'recurring' && recurringInLocalStorage) {
      return Promise.resolve(readRecurringLS());
    }
    if (useFallback) {
      const data = readFallback();
      return Promise.resolve(Array.isArray(data[storeName]) ? data[storeName] : []);
    }
    return new Promise((resolve, reject) => {
      const tx = dbInstance.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  function putLocal(storeName, item) {
    if (storeName === 'recurring' && recurringInLocalStorage) {
      const list = readRecurringLS();
      const idx = list.findIndex((x) => x.id === item.id);
      if (idx >= 0) list[idx] = item;
      else list.push(item);
      writeRecurringLS(list);
      return Promise.resolve(item);
    }
    if (useFallback) {
      const data = readFallback();
      const list = Array.isArray(data[storeName]) ? data[storeName] : [];
      const idx = list.findIndex((x) => x.id === item.id);
      if (idx >= 0) list[idx] = item;
      else list.push(item);
      data[storeName] = list;
      writeFallback(data);
      return Promise.resolve(item);
    }
    return new Promise((resolve, reject) => {
      const tx = dbInstance.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(item);
      tx.oncomplete = () => resolve(item);
      tx.onerror = () => reject(tx.error);
    });
  }

  function put(storeName, item) {
    localWriteCounter++;
    return putLocal(storeName, item).then((saved) => {
      fireCloud(FinApp.cloud.upsertRecords(storeName, [item]));
      return saved;
    });
  }

  function putManyLocal(storeName, items) {
    if (storeName === 'recurring' && recurringInLocalStorage) {
      const list = readRecurringLS();
      items.forEach((item) => {
        const idx = list.findIndex((x) => x.id === item.id);
        if (idx >= 0) list[idx] = item;
        else list.push(item);
      });
      writeRecurringLS(list);
      return Promise.resolve();
    }
    if (useFallback) {
      const data = readFallback();
      const list = Array.isArray(data[storeName]) ? data[storeName] : [];
      items.forEach((item) => {
        const idx = list.findIndex((x) => x.id === item.id);
        if (idx >= 0) list[idx] = item;
        else list.push(item);
      });
      data[storeName] = list;
      writeFallback(data);
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const tx = dbInstance.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      items.forEach((item) => store.put(item));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function putMany(storeName, items) {
    localWriteCounter++;
    return putManyLocal(storeName, items).then(() => {
      fireCloud(FinApp.cloud.upsertRecords(storeName, items));
    });
  }

  function removeLocal(storeName, id) {
    if (storeName === 'recurring' && recurringInLocalStorage) {
      writeRecurringLS(readRecurringLS().filter((x) => x.id !== id));
      return Promise.resolve();
    }
    if (useFallback) {
      const data = readFallback();
      const list = Array.isArray(data[storeName]) ? data[storeName] : [];
      data[storeName] = list.filter((x) => x.id !== id);
      writeFallback(data);
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const tx = dbInstance.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function remove(storeName, id) {
    localWriteCounter++;
    return removeLocal(storeName, id).then(() => {
      fireCloud(FinApp.cloud.deleteRecord(storeName, id));
    });
  }

  function clearLocal(storeName) {
    if (storeName === 'recurring' && recurringInLocalStorage) {
      writeRecurringLS([]);
      return Promise.resolve();
    }
    if (useFallback) {
      const data = readFallback();
      data[storeName] = [];
      writeFallback(data);
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const tx = dbInstance.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function clear(storeName) {
    localWriteCounter++;
    return clearLocal(storeName).then(() => {
      fireCloud(FinApp.cloud.clearStore(storeName));
    });
  }

  async function snapshotLocal() {
    const [transactions, categories, accounts, recurring, settings] = await Promise.all([
      getAll('transactions'),
      getAll('categories'),
      getAll('accounts'),
      getAll('recurring'),
      getAll('settings')
    ]);
    return { transactions, categories, accounts, recurring, settings };
  }

  async function replaceLocalAll(grouped) {
    await Promise.all([
      clearLocal('transactions'),
      clearLocal('categories'),
      clearLocal('accounts'),
      clearLocal('recurring'),
      clearLocal('settings')
    ]);
    const tasks = [];
    if (grouped.categories && grouped.categories.length) tasks.push(putManyLocal('categories', grouped.categories));
    if (grouped.accounts && grouped.accounts.length) tasks.push(putManyLocal('accounts', grouped.accounts));
    if (grouped.transactions && grouped.transactions.length) tasks.push(putManyLocal('transactions', grouped.transactions));
    if (grouped.recurring && grouped.recurring.length) tasks.push(putManyLocal('recurring', grouped.recurring));
    if (grouped.settings && grouped.settings.length) tasks.push(putManyLocal('settings', grouped.settings));
    await Promise.all(tasks);
  }

  async function pushSnapshotToCloud(snap) {
    const stores = ['categories', 'accounts', 'transactions', 'recurring', 'settings'];
    for (const s of stores) {
      if (snap[s] && snap[s].length) {
        await FinApp.cloud.upsertRecords(s, snap[s]);
      }
    }
  }

  async function clearAllLocal() {
    await Promise.all([
      clearLocal('transactions'),
      clearLocal('categories'),
      clearLocal('accounts'),
      clearLocal('recurring'),
      clearLocal('settings')
    ]);
  }

  async function getSetting(id, fallback) {
    try {
      const all = await getAll('settings');
      const found = all.find((x) => x.id === id);
      return found ? found.value : fallback;
    } catch (_) {
      return fallback;
    }
  }

  async function putSetting(id, value) {
    return put('settings', { id, value });
  }

  async function exportBackup() {
    const [transactions, categories, accounts, recurring, settings] = await Promise.all([
      getAll('transactions'),
      getAll('categories'),
      getAll('accounts'),
      getAll('recurring'),
      getAll('settings')
    ]);
    return {
      app: 'jr-finance',
      version: 3,
      exportedAt: new Date().toISOString(),
      transactions,
      categories,
      accounts,
      recurring,
      settings
    };
  }

  async function importBackup(payload) {
    if (!payload || !Array.isArray(payload.transactions)) {
      throw new Error('Arquivo de backup inválido.');
    }
    const categories = Array.isArray(payload.categories) && payload.categories.length
      ? payload.categories
      : FinApp.DEFAULT_CATEGORIES;
    const accounts = Array.isArray(payload.accounts) && payload.accounts.length
      ? payload.accounts
      : FinApp.DEFAULT_ACCOUNTS;
    const recurring = Array.isArray(payload.recurring) ? payload.recurring : [];
    const settings = Array.isArray(payload.settings) ? payload.settings : [];

    // Update local DB atomically first
    await replaceLocalAll({
      transactions: payload.transactions,
      categories,
      accounts,
      recurring,
      settings
    });

    // If cloud sync is active, clear and re-upload SEQUENTIALLY so DELETE never races POST
    if (cloudSyncEnabled && FinApp.cloud) {
      for (const s of STORES) {
        await FinApp.cloud.clearStore(s);
      }
      await pushSnapshotToCloud({
        transactions: payload.transactions,
        categories,
        accounts,
        recurring,
        settings
      });
    }
  }

  FinApp.db = {
    init,
    getAll,
    put,
    putMany,
    remove,
    clear,
    getSetting,
    putSetting,
    exportBackup,
    importBackup,
    setCloudSync,
    snapshotLocal,
    replaceLocalAll,
    pushSnapshotToCloud,
    clearAllLocal,
    getLocalWriteCounter: () => localWriteCounter,
    isFallback: () => useFallback
  };
})();
