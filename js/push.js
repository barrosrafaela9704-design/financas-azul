(function () {
  const FinApp = (window.FinApp = window.FinApp || {});

  // Cole aqui a sua CHAVE PÚBLICA VAPID (segura para ficar no app).
  // NUNCA coloque a chave privada (VAPID_PRIVATE_KEY) aqui!
  const VAPID_PUBLIC_KEY = 'BLCCgNYt5m5JY_niKcJiQt70BVZBkJhiQWHpQqBYxSlYXTqvHVPXOUWJzKO2WxBq4sKmZXqG7JLIWY6ZQTd34lU';

  const SUPABASE_URL = 'https://jiqtxmlkfaqsnjfevmzm.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_I4mzLK_uaPBFptk0zQJsAA_tOLDEHpL';
  const NOTIF_CACHE_KEY = 'jr_finance_notifications_cache_v1';
  const PT_MONTHS = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];

  function extractFirstName(rawName) {
    const clean = String(rawName || '').trim().replace(/\s+/g, ' ');
    if (!clean) return '';
    const first = clean.split(' ')[0];
    return first.charAt(0).toUpperCase() + first.slice(1);
  }

  function personalizeText(template, rawName, greeting) {
    let text = String(template || '');
    const firstName = extractFirstName(rawName);
    const nowMonth = PT_MONTHS[new Date().getMonth()] || '';
    const greet = String(greeting || 'Olá').trim() || 'Olá';

    if (firstName) {
      text = text.replace(/\{nome\}/gi, firstName);
    } else {
      text = text
        .replace(/\{nome\}\s*[,!.:;–-]+\s*/gi, '')
        .replace(/\s*[,–-]+\s*\{nome\}/gi, '')
        .replace(/\s*\{nome\}\s*/gi, ' ');
    }

    text = text
      .replace(/\{saudacao\}/gi, greet)
      .replace(/\{mes\}/gi, nowMonth)
      .replace(/\s{2,}/g, ' ')
      .replace(/^[,;:\s]+/, '')
      .trim();

    if (text && !firstName) {
      text = text.charAt(0).toUpperCase() + text.slice(1);
    }
    return text;
  }

  function isConfigured() {
    return Boolean(VAPID_PUBLIC_KEY && VAPID_PUBLIC_KEY.length > 20);
  }

  function isSupported() {
    return (
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window
    );
  }

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(base64);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  function bufToBase64(buf) {
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  async function getCurrentSubscription() {
    if (!isSupported()) return null;
    try {
      const reg = await navigator.serviceWorker.ready;
      return await reg.pushManager.getSubscription();
    } catch (_) {
      return null;
    }
  }

  async function saveSubscriptionToCloud(sub) {
    const session = await FinApp.cloud.ensureValidSession();
    if (!session || !session.access_token || !session.user) {
      throw new Error('Entre na sua conta antes de ativar as notificações.');
    }
    const p256dh = bufToBase64(sub.getKey('p256dh'));
    const auth = bufToBase64(sub.getKey('auth'));
    const res = await fetch(`${SUPABASE_URL}/rest/v1/push_subscriptions?on_conflict=endpoint`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal'
      },
      body: JSON.stringify({
        user_id: session.user.id,
        endpoint: sub.endpoint,
        p256dh,
        auth,
        device_label: (navigator.userAgent || '').slice(0, 80)
      })
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(txt || 'Falha ao salvar inscrição no servidor.');
    }
  }

  async function removeSubscriptionFromCloud(endpoint) {
    const session = await FinApp.cloud.ensureValidSession();
    if (!session || !session.access_token) return;
    await fetch(`${SUPABASE_URL}/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`, {
      method: 'DELETE',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${session.access_token}`
      }
    }).catch(() => {});
  }

  async function subscribe() {
    if (!isSupported()) {
      throw new Error('Este navegador não suporta notificações Push. No iPhone, adicione primeiro à Tela de Início.');
    }
    if (!isConfigured()) {
      throw new Error('Notificações ainda não configuradas (falta inserir a chave pública VAPID).');
    }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      throw new Error('Permissão negada. Ative as notificações nas configurações do celular.');
    }
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
      });
    }
    await saveSubscriptionToCloud(sub);
    return sub;
  }

  async function unsubscribe() {
    const sub = await getCurrentSubscription();
    if (!sub) return;
    await removeSubscriptionFromCloud(sub.endpoint);
    await sub.unsubscribe().catch(() => {});
  }

  async function sendBroadcast(title, body, targetUserId) {
    const session = await FinApp.cloud.ensureValidSession();
    if (!session || !session.access_token) {
      throw new Error('Faça login como administradora para enviar.');
    }
    const res = await fetch(`${SUPABASE_URL}/functions/v1/send-push`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        title,
        body,
        targetUserId: targetUserId && targetUserId !== 'all' ? targetUserId : null
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Erro ao enviar notificação.');
    }
    return data;
  }

  async function listRecipients() {
    const session = await FinApp.cloud.ensureValidSession();
    if (!session || !session.access_token) return [];
    const res = await fetch(`${SUPABASE_URL}/functions/v1/send-push`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ action: 'list-users' })
    });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data.users) ? data.users : [];
  }

  function loadCachedNotifications() {
    try {
      const raw = localStorage.getItem(NOTIF_CACHE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveCachedNotifications(list) {
    try {
      localStorage.setItem(NOTIF_CACHE_KEY, JSON.stringify((list || []).slice(0, 30)));
    } catch (_) {}
  }

  function clearCachedNotifications() {
    try { localStorage.removeItem(NOTIF_CACHE_KEY); } catch (_) {}
  }

  async function fetchNotifications() {
    try {
      const session = await FinApp.cloud.ensureValidSession();
      if (!session || !session.access_token) return loadCachedNotifications();
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/app_notifications?select=id,title,body,target_user_id,created_at&order=created_at.desc&limit=30`,
        {
          method: 'GET',
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${session.access_token}`
          }
        }
      );
      if (!res.ok) return loadCachedNotifications();
      const data = await res.json();
      if (Array.isArray(data)) {
        saveCachedNotifications(data);
        return data;
      }
      return loadCachedNotifications();
    } catch (_) {
      return loadCachedNotifications();
    }
  }

  FinApp.push = {
    isConfigured,
    isSupported,
    extractFirstName,
    personalizeText,
    getCurrentSubscription,
    subscribe,
    unsubscribe,
    sendBroadcast,
    listRecipients,
    loadCachedNotifications,
    fetchNotifications,
    clearCachedNotifications
  };
})();
