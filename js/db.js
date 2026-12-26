(function () {
  const FinApp = (window.FinApp = window.FinApp || {});

  const DB_NAME = 'financas_azul_db';
  const DB_VERSION = 2;
  const STORES = ['transactions', 'categories', 'accounts', 'recurring', 'settings'];
  const FALLBACK_KEY = 'financas_azul_fallback_v1';
  const RECURRING_LS_KEY = 'financas_azul_recurring_sidecar_v1';
  const PENDING_SYNC_KEY = 'jr_finance_pending_sync_v1';
  const PENDING_SEQ_KEY = 'jr_finance_pending_seq_v1';
  const SYNC_LOCK_NAME = 'jr-finance-sync-lock-v1';
  const SYNC_CHANNEL_NAME = 'jr-finance-db-sync-v1';

  let dbInstance = null;
  let useFallback = false;
  let recurringInLocalStorage = false;
  let cloudSyncEnabled = false;
  let onCloudError = null;
  let localWriteCounter = 0;
  let pendingSeq = 0;
  let flushPromise = null;
  let localSyncChain = Promise.resolve();
  let memoryPendingQueue = null;
  let lastQuotaWarnAt = 0;
  let syncChannel = null;

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      syncChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      syncChannel.onmessage = (ev) => {
        if (ev && ev.data && ev.data.type === 'db-changed') {
          localWriteCounter++;
        }
      };
    }
  } catch (_) {}

  function notifyOtherTabs() {
    if (!syncChannel) return;
    try { syncChannel.postMessage({ type: 'db-changed', at: Date.now() }); } catch (_) {}
  }

  function withSyncLock(fn) {
    if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
      return navigator.locks.request(SYNC_LOCK_NAME, { mode: 'exclusive' }, () => fn());
    }
    const next = localSyncChain.then(() => fn(), () => fn());
    localSyncChain = next.catch(() => {});
    return next;
  }

  function isQuotaError(err) {
    if (!err) return false;
    return (
      err.name === 'QuotaExceededError' ||
      err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      err.code === 22 ||
      err.code === 1014
    );
  }

  try {
    pendingSeq = Number(localStorage.getItem(PENDING_SEQ_KEY) || 0) || 0;
  } catch (_) {}

  function nextSeq() {
    try {
      const stored = Number(localStorage.getItem(PENDING_SEQ_KEY) || 0) || 0;
      if (stored > pendingSeq) pendingSeq = stored;
    } catch (_) {}
    pendingSeq += 1;
    try { localStorage.setItem(PENDING_SEQ_KEY, String(pendingSeq)); } catch (_) {}
    return pendingSeq;
  }

  function readPendingQueue() {
    if (Array.isArray(memoryPendingQueue)) {
      return memoryPendingQueue.slice();
    }
    try {
      const raw = localStorage.getItem(PENDING_SYNC_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch (_) {}
    return [];
  }

  function writePendingQueue(list) {
    const cleanList = Array.isArray(list) ? list : [];
    try {
      if (cleanList.length) localStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(cleanList));
      else localStorage.removeItem(PENDING_SYNC_KEY);
      memoryPendingQueue = null;
      return true;
    } catch (err) {
      if (isQuotaError(err)) {
        // Keep queue in memory so current session can still flush when online, and warn the user explicitly!
        memoryPendingQueue = cleanList.length ? cleanList.slice() : null;
        const now = Date.now();
        if (now - lastQuotaWarnAt > 8000) {
          lastQuotaWarnAt = now;
          const qErr = new Error('Armazenamento local cheio (QuotaExceededError). Conecte-se à internet antes de fechar esta aba para não perder alterações pendentes.');
          qErr.name = 'QuotaExceededError';
          notifyCloudError(qErr);
        }
      }
      return false;
    }
  }

  function enqueuePendingOp(op) {
    if (!cloudSyncEnabled || !FinApp.cloud) return null;
    const seq = nextSeq();
    const entry = { ...op, seq };
    let queue = readPendingQueue();
    if (entry.op === 'clear') {
      queue = queue.filter((q) => q.store !== entry.store);
    } else {
      queue = queue.filter((q) => !(q.store === entry.store && q.id === entry.id));
    }
    queue.push(entry);
    writePendingQueue(queue);
    return seq;
  }

  function ackPendingOps(store, ids, seq) {
    if (!seq) return;
    const idSet = new Set(ids.map(String));
    const queue = readPendingQueue().filter((q) => {
      if (q.store !== store || !idSet.has(String(q.id))) return true;
      return q.seq > seq;
    });
    writePendingQueue(queue);
  }

  function hasPendingSync() {
    return readPendingQueue().length > 0;
  }

  function clearPendingSync() {
    writePendingQueue([]);
  }

  function setCloudSync(enabled, errorHandler) {
    cloudSyncEnabled = Boolean(enabled);
    if (typeof errorHandler === 'function') onCloudError = errorHandler;
  }

  function notifyCloudError(err) {
    if (onCloudError) onCloudError(err);
  }

  function scheduleFlush() {
    if (!cloudSyncEnabled || !FinApp.cloud) return;
    flushPendingSync(true).catch(() => {});
  }

  async function flushPendingSync(notifyOnErr) {
    if (!cloudSyncEnabled || !FinApp.cloud) return false;
    if (flushPromise) return flushPromise;
    flushPromise = withSyncLock(async () => {
      let flushedAny = false;
      while (cloudSyncEnabled && FinApp.cloud) {
        const queue = readPendingQueue().slice().sort((a, b) => (a.seq || 0) - (b.seq || 0));
        if (!queue.length) {
          if (flushedAny) notifyOtherTabs();
          return true;
        }
        let i = 0;
        while (i < queue.length) {
          const cur = queue[i];
          try {
            if (cur.op === 'clear') {
              await FinApp.cloud.clearStore(cur.store);
              ackPendingOps(cur.store, ['__ALL__'], cur.seq);
              flushedAny = true;
              i++;
            } else if (cur.op === 'delete') {
              await FinApp.cloud.deleteRecord(cur.store, cur.id);
              ackPendingOps(cur.store, [cur.id], cur.seq);
              flushedAny = true;
              i++;
            } else if (cur.op === 'upsert') {
              const batch = [cur];
              while (
                i + batch.length < queue.length &&
                queue[i + batch.length].op === 'upsert' &&
                queue[i + batch.length].store === cur.store
              ) {
                batch.push(queue[i + batch.length]);
              }
              const items = batch.map((b) => b.item).filter(Boolean);
              await FinApp.cloud.upsertRecords(cur.store, items);
              for (const b of batch) ackPendingOps(b.store, [b.id], b.seq);
              flushedAny = true;
              i += batch.length;
            } else {
              ackPendingOps(cur.store, [cur.id], cur.seq);
              i++;
            }
          } catch (err) {
            if (notifyOnErr) notifyCloudError(err);
            // Stop on first network/auth error and keep remaining ops queued safely!
            return false;
          }
        }
      }
      if (flushedAny) notifyOtherTabs();
      return !hasPendingSync();
    });
    try {
      return await flushPromise;
    } finally {
      flushPromise = null;
    }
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

    const [categories, accounts, settings] = await Promise.all([
      getAll('categories'),
      getAll('accounts'),
      getAll('settings')
    ]);
    const defaultsSeeded = settings.some((s) => s && s.id === 'defaults-seeded' && s.value === true);

    if (!categories.length && !defaultsSeeded) {
      await putManyLocal('categories', FinApp.DEFAULT_CATEGORIES);
    } else if (categories.length) {
      // Safe non-destructive migration for existing category labels/icons ONLY
      const updates = [];
      if (!defaultsSeeded && !categories.some((c) => c.id === 'cat-internet')) {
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
      for (const cat of categories) {
        if (!cat.icon || cat.icon === '📌' || cat.icon === '🏷️' || cat.icon === '•') {
          const suggested = FinApp.suggestCategoryIcon(cat.name, cat.icon);
          if (suggested && suggested !== cat.icon) {
            updates.push({ ...cat, icon: suggested });
          }
        }
      }
      if (updates.length) {
        await putManyLocal('categories', updates);
      }
    }

    if (!accounts.length && !defaultsSeeded) {
      await putManyLocal('accounts', FinApp.DEFAULT_ACCOUNTS);
    } else if (accounts.length) {
      // IMPORTANT: NEVER resurrect deleted default banks/cards!
      // Only ensure existing default accounts keep their logoKey mapped.
      const logoUpdates = accounts
        .filter((a) => !a.logoKey)
        .map((a) => {
          const def = FinApp.DEFAULT_ACCOUNTS.find((d) => d.id === a.id);
          return def && def.logoKey ? { ...a, logoKey: def.logoKey } : null;
        })
        .filter(Boolean);
      if (logoUpdates.length) {
        await putManyLocal('accounts', logoUpdates);
      }
    }

    // Mark defaults as seeded once initialized so future deletions stay deleted forever
    if (!defaultsSeeded) {
      await putLocal('settings', { id: 'defaults-seeded', value: true });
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
    enqueuePendingOp({ op: 'upsert', store: storeName, id: String(item.id), item });
    return putLocal(storeName, item).then((saved) => {
      scheduleFlush();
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
    if (!Array.isArray(items) || !items.length) return Promise.resolve();
    items.forEach((item) => {
      enqueuePendingOp({ op: 'upsert', store: storeName, id: String(item.id), item });
    });
    return putManyLocal(storeName, items).then(() => {
      scheduleFlush();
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
    const strId = String(id);
    enqueuePendingOp({ op: 'delete', store: storeName, id: strId });
    return removeLocal(storeName, id).then(() => {
      scheduleFlush();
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
    enqueuePendingOp({ op: 'clear', store: storeName, id: '__ALL__' });
    return clearLocal(storeName).then(() => {
      scheduleFlush();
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
    return withSyncLock(async () => {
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
      notifyOtherTabs();
    });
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
    try { localStorage.removeItem(FALLBACK_KEY); } catch (_) {}
    try { localStorage.removeItem(RECURRING_LS_KEY); } catch (_) {}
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
    const rawSettings = Array.isArray(payload.settings) ? payload.settings.filter((s) => s && s.id) : [];
    const hasSeededFlag = rawSettings.some((s) => s.id === 'defaults-seeded' && s.value === true);
    const settings = (!hasSeededFlag && (payload.transactions.length || categories.length || accounts.length))
      ? [...rawSettings, { id: 'defaults-seeded', value: true }]
      : rawSettings;

    const snapshot = {
      transactions: payload.transactions,
      categories,
      accounts,
      recurring,
      settings
    };

    // Wait for any in-flight flush before replacing data so old ops cannot race with backup restore
    if (cloudSyncEnabled && FinApp.cloud && flushPromise) {
      await flushPromise.catch(() => {});
    }

    // Update local DB atomically first and bump write counter so background pulls won't overwrite it
    localWriteCounter++;
    await replaceLocalAll(snapshot);

    // If cloud sync is active, clear and re-upload SEQUENTIALLY so DELETE never races POST.
    // On any mid-way failure, enqueue a complete recovery queue so local data is never overwritten by a half-cleared cloud!
    if (cloudSyncEnabled && FinApp.cloud) {
      clearPendingSync();
      try {
        const session = await FinApp.cloud.ensureValidSession();
        if (!session) throw new Error('Sessão expirada. Entre novamente.');
        for (const s of STORES) {
          await FinApp.cloud.clearStore(s);
        }
        await pushSnapshotToCloud(snapshot);
        clearPendingSync();
      } catch (err) {
        const recoveryQueue = [];
        for (const s of STORES) {
          recoveryQueue.push({ op: 'clear', store: s, id: '__ALL__', seq: nextSeq() });
          const items = Array.isArray(snapshot[s]) ? snapshot[s] : [];
          for (const item of items) {
            if (item && item.id != null) {
              recoveryQueue.push({ op: 'upsert', store: s, id: String(item.id), item, seq: nextSeq() });
            }
          }
        }
        writePendingQueue(recoveryQueue);
        throw new Error('Backup restaurado neste aparelho, mas a nuvem não pôde ser atualizada agora. Ele será sincronizado assim que a conexão voltar.');
      }
    }
  }

  FinApp.db = {
    init,
    getAll,
    put,
    putLocal,
    putMany,
    remove,
    clear,
    getSetting,
    putSetting,
    exportBackup,
    importBackup,
    setCloudSync,
    flushPendingSync,
    hasPendingSync,
    clearPendingSync,
    snapshotLocal,
    replaceLocalAll,
    pushSnapshotToCloud,
    clearAllLocal,
    getLocalWriteCounter: () => localWriteCounter,
    isFallback: () => useFallback
  };
})();
