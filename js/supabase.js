(function () {
  const FinApp = (window.FinApp = window.FinApp || {});

  const SUPABASE_URL = 'https://jiqtxmlkfaqsnjfevmzm.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_I4mzLK_uaPBFptk0zQJsAA_tOLDEHpL';
  const SESSION_KEY = 'financas_azul_auth_session_v1';
  const LAST_USER_KEY = 'financas_azul_last_uid_v1';
  const LAST_EMAIL_KEY = 'jr_finance_last_email_v1';
  const TABLE = 'user_records';

  let currentSession = null;
  let refreshInFlight = null;

  function translateError(msg) {
    const m = String(msg || '').toLowerCase();
    if (m.includes('invalid login credentials')) return 'E-mail ou senha incorretos.';
    if (m.includes('email not confirmed')) return 'Confirme seu e-mail pelo link que enviamos antes de entrar.';
    if (m.includes('user already registered') || m.includes('already been registered')) return 'Este e-mail já está cadastrado. Toque em Entrar.';
    if (m.includes('password should be at least')) return 'A senha precisa ter pelo menos 6 caracteres.';
    if (m.includes('new password should be different') || m.includes('same password')) return 'A nova senha precisa ser diferente da senha anterior.';
    if (m.includes('otp_expired') || m.includes('invalid or has expired') || m.includes('access_denied')) return 'Este link expirou ou já foi usado. Solicite um novo link de recuperação.';
    if (m.includes('unable to validate email') || m.includes('invalid format')) return 'Digite um e-mail válido.';
    if (m.includes('rate limit') || m.includes('too many requests')) return 'Muitas tentativas seguidas. Aguarde alguns instantes e tente de novo.';
    if (m.includes('failed to fetch') || m.includes('networkerror')) return 'Sem conexão com a internet no momento.';
    if (m.includes('demorou demais')) return msg;
    if (m.includes('relation') && m.includes('user_records')) return 'Tabela user_records ainda não encontrada no Supabase.';
    return msg || 'Não foi possível concluir a operação.';
  }

  function loadStoredSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (raw) {
        currentSession = JSON.parse(raw);
        return currentSession;
      }
    } catch (_) {}
    currentSession = null;
    return null;
  }

  function saveSession(session) {
    currentSession = session;
    try {
      if (session) {
        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      } else {
        localStorage.removeItem(SESSION_KEY);
      }
    } catch (_) {}
  }

  function clearLocalSession() {
    saveSession(null);
  }

  function getLastUserId() {
    try { return localStorage.getItem(LAST_USER_KEY) || ''; } catch (_) { return ''; }
  }

  function setLastUserId(uid) {
    try {
      if (uid) localStorage.setItem(LAST_USER_KEY, uid);
      else localStorage.removeItem(LAST_USER_KEY);
    } catch (_) {}
  }

  function getLastEmail() {
    try { return localStorage.getItem(LAST_EMAIL_KEY) || ''; } catch (_) { return ''; }
  }

  function setLastEmail(email) {
    try {
      if (email) localStorage.setItem(LAST_EMAIL_KEY, email);
      else localStorage.removeItem(LAST_EMAIL_KEY);
    } catch (_) {}
  }

  function normalizeSession(payload) {
    if (!payload || !payload.access_token || !payload.user) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    const expiresAt = payload.expires_at || (nowSec + (Number(payload.expires_in) || 3600));
    const metaName = (payload.user.user_metadata && (payload.user.user_metadata.full_name || payload.user.user_metadata.name)) || '';
    const metaSex = (payload.user.user_metadata && payload.user.user_metadata.sex) || '';
    return {
      access_token: payload.access_token,
      refresh_token: payload.refresh_token,
      expires_at: expiresAt,
      user: {
        id: payload.user.id,
        email: payload.user.email,
        full_name: metaName,
        sex: metaSex
      }
    };
  }

  async function fetchWithTimeout(url, options, timeoutMs) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs || 15000) : null;
    try {
      return await fetch(url, controller ? { ...options, signal: controller.signal } : options);
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw new Error('A conexão demorou demais. Verifique sua internet e tente novamente.');
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function authRequest(path, body, token, method) {
    const headers = {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      'Content-Type': 'application/json'
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetchWithTimeout(`${SUPABASE_URL}/auth/v1${path}`, {
      method: method || 'POST',
      headers,
      body: body ? JSON.stringify(body) : undefined
    }, 15000);
    const text = await res.text();
    let json = {};
    try { json = text ? JSON.parse(text) : {}; } catch (_) {}
    if (!res.ok) {
      const errMsg = json.error_description || json.msg || json.message || json.error || `Erro ${res.status}`;
      const err = new Error(translateError(errMsg));
      err.status = res.status;
      throw err;
    }
    return json;
  }

  async function refreshSession() {
    if (!currentSession || !currentSession.refresh_token) return null;
    if (refreshInFlight) return refreshInFlight;
    const tokenUsed = currentSession.refresh_token;
    refreshInFlight = (async () => {
      try {
        const json = await authRequest('/token?grant_type=refresh_token', {
          refresh_token: tokenUsed
        });
        const next = normalizeSession(json);
        if (next) {
          saveSession(next);
          return next;
        }
      } catch (err) {
        // NEVER log the user out on transient network/offline errors — only on explicit invalid token,
        // and never wipe a session that was already rotated by another concurrent call!
        if (err && (err.status === 400 || err.status === 401)) {
          if (currentSession && currentSession.refresh_token === tokenUsed) {
            saveSession(null);
            return null;
          }
          return currentSession;
        }
        return currentSession;
      }
      return currentSession;
    })();
    try {
      return await refreshInFlight;
    } finally {
      refreshInFlight = null;
    }
  }

  async function ensureValidSession() {
    if (!currentSession) loadStoredSession();
    if (!currentSession) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    // Refresh proactively when within 5 minutes of expiry so user never gets kicked out
    if (currentSession.expires_at && currentSession.expires_at - nowSec < 300) {
      return await refreshSession();
    }
    return currentSession;
  }

  async function signIn(email, password) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const json = await authRequest('/token?grant_type=password', {
      email: cleanEmail,
      password: String(password || '')
    });
    const session = normalizeSession(json);
    if (!session) throw new Error('Não foi possível iniciar a sessão.');
    setLastEmail(cleanEmail);
    saveSession(session);
    return session;
  }

  async function signUp(email, password, fullName, sex) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const body = {
      email: cleanEmail,
      password: String(password || '')
    };
    const meta = {};
    if (fullName && String(fullName).trim()) meta.full_name = String(fullName).trim();
    if (sex === 'F' || sex === 'M' || sex === 'O') meta.sex = sex;
    if (Object.keys(meta).length) body.data = meta;
    const json = await authRequest('/signup', body);
    setLastEmail(cleanEmail);
    const session = normalizeSession(json);
    if (session) {
      saveSession(session);
      return { session, needsConfirmation: false };
    }
    return { session: null, needsConfirmation: true };
  }

  async function resetPassword(email) {
    const redirectTo = window.location.origin + window.location.pathname;
    await authRequest('/recover', {
      email: String(email || '').trim().toLowerCase(),
      gotrue_meta_security: {},
      redirect_to: redirectTo
    });
  }

  function consumeAuthHash() {
    try {
      const rawHash = window.location.hash || '';
      if (!rawHash || rawHash.length < 2) return null;
      const params = new URLSearchParams(rawHash.slice(1));
      const accessToken = params.get('access_token') || '';
      const refreshToken = params.get('refresh_token') || '';
      const type = (params.get('type') || '').toLowerCase();
      const errCode = params.get('error_code') || params.get('error') || '';
      const errDesc = params.get('error_description') || '';
      if (!accessToken && !errCode && !errDesc) return null;

      // Immediately remove tokens/errors from browser URL & history
      try {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      } catch (_) {}

      if (errCode || errDesc) {
        return { type: 'error', error: translateError(errDesc || errCode) };
      }
      if (type === 'recovery' && accessToken) {
        return { type: 'recovery', access_token: accessToken, refresh_token: refreshToken };
      }
      if ((type === 'signup' || type === 'email_change') && accessToken) {
        return { type, access_token: accessToken };
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  async function updatePassword(newPassword, accessToken) {
    const pass = String(newPassword || '');
    if (pass.length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres.');
    if (!accessToken) throw new Error('Link de recuperação inválido ou expirado. Solicite um novo link.');
    const json = await authRequest('/user', { password: pass }, accessToken, 'PUT');
    if (json && json.email) setLastEmail(String(json.email).trim().toLowerCase());
    return json;
  }

  async function signOut() {
    const session = currentSession || loadStoredSession();
    if (session && session.access_token) {
      try {
        await authRequest('/logout', {}, session.access_token);
      } catch (_) {}
    }
    saveSession(null);
  }

  async function restRequest(path, options, _retried) {
    const opts = options || {};
    const session = await ensureValidSession();
    if (!session) {
      const err = new Error('Sessão expirada. Entre novamente.');
      err.status = 401;
      throw err;
    }
    const headers = {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${session.access_token}`,
      ...(opts.headers || {})
    };
    const res = await fetchWithTimeout(`${SUPABASE_URL}/rest/v1${path}`, {
      ...opts,
      headers
    }, 15000);
    if (res.status === 401 && !_retried) {
      const refreshed = await refreshSession();
      if (refreshed && refreshed.access_token) {
        return await restRequest(path, opts, true);
      }
      const err = new Error('Sessão expirada. Entre novamente.');
      err.status = 401;
      throw err;
    }
    if (res.status === 204) return null;
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (_) {}
    if (!res.ok) {
      const msg = (data && (data.message || data.error_description || data.hint)) || `Erro ${res.status}`;
      const err = new Error(translateError(msg));
      err.status = res.status;
      throw err;
    }
    return data;
  }

  async function fetchAllRecords() {
    // Paginate cleanly in chunks of 1000 so large histories never truncate
    const allRows = [];
    const pageSize = 1000;
    let offset = 0;
    while (true) {
      const rows = await restRequest(`/${TABLE}?select=store,id,data&order=store.asc,id.asc&limit=${pageSize}&offset=${offset}`, {
        method: 'GET'
      });
      if (!Array.isArray(rows) || !rows.length) break;
      allRows.push(...rows);
      if (rows.length < pageSize) break;
      offset += pageSize;
    }
    const grouped = {
      transactions: [],
      categories: [],
      accounts: [],
      recurring: [],
      settings: []
    };
    for (const row of allRows) {
      if (grouped[row.store] && row.data && typeof row.data === 'object') {
        grouped[row.store].push(row.data);
      }
    }
    return grouped;
  }

  async function upsertRecords(store, items) {
    if (!Array.isArray(items) || !items.length) return;
    const session = await ensureValidSession();
    if (!session) throw new Error('Sessão expirada. Entre novamente.');
    const uid = session.user.id;
    const rows = items.map((item) => ({
      user_id: uid,
      store,
      id: String(item.id),
      data: item
    }));
    // Batch upserts in chunks of 100
    for (let i = 0; i < rows.length; i += 100) {
      const chunk = rows.slice(i, i + 100);
      await restRequest(`/${TABLE}?on_conflict=user_id,store,id`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal'
        },
        body: JSON.stringify(chunk)
      });
    }
  }

  async function deleteRecord(store, id) {
    const session = await ensureValidSession();
    if (!session) throw new Error('Sessão expirada. Entre novamente.');
    const encStore = encodeURIComponent(store);
    const encId = encodeURIComponent(String(id));
    await restRequest(`/${TABLE}?store=eq.${encStore}&id=eq.${encId}`, {
      method: 'DELETE'
    });
  }

  async function clearStore(store) {
    const session = await ensureValidSession();
    if (!session) throw new Error('Sessão expirada. Entre novamente.');
    const encStore = encodeURIComponent(store);
    await restRequest(`/${TABLE}?store=eq.${encStore}`, {
      method: 'DELETE'
    });
  }

  FinApp.cloud = {
    isConfigured: true,
    url: SUPABASE_URL,
    loadStoredSession,
    clearLocalSession,
    ensureValidSession,
    getSession: () => currentSession,
    getLastUserId,
    setLastUserId,
    getLastEmail,
    setLastEmail,
    refreshSession,
    signIn,
    signUp,
    resetPassword,
    consumeAuthHash,
    updatePassword,
    signOut,
    fetchAllRecords,
    upsertRecords,
    deleteRecord,
    clearStore
  };
})();
