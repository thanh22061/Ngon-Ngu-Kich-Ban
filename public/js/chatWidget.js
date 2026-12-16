(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SZChatWidget = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderSafeMessage(text) {
    let html = escapeHtml(text);
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\[([^\]]+)\]\((\/[^)\s]*)\)/g, '<a href="$2" class="sz-chat-link">$1</a>');
    html = html.replace(/\n/g, '<br>');
    return html;
  }

  function initChatWidget() {
    if (typeof document === 'undefined' || document.getElementById('sz-chat-root')) return;

    const root = document.createElement('div');
    root.id = 'sz-chat-root';
    root.innerHTML = `
      <button id="sz-chat-toggle" type="button" aria-label="Mở trợ lý SportZone"
        style="position:fixed;bottom:20px;right:20px;z-index:9999;background:#0ea5e9;color:#fff;border:none;border-radius:999px;padding:12px 18px;font-weight:600;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.2);">
        💬 Trợ lý SportZone
      </button>
      <div id="sz-chat-panel" style="display:none;position:fixed;bottom:76px;right:20px;z-index:9999;width:360px;max-width:calc(100vw - 32px);height:500px;background:#fff;border:1px solid #e2e8f0;border-radius:14px;box-shadow:0 12px 32px rgba(0,0,0,.18);flex-direction:column;overflow:hidden;font-family:sans-serif;">
        <div style="background:#0f172a;color:#fff;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;">
          <strong>Trợ lý đặt sân</strong>
          <div>
            <button id="sz-chat-new" type="button" style="background:#1e293b;color:#fff;border:none;border-radius:6px;padding:4px 8px;cursor:pointer;font-size:12px;">+ Mới</button>
            <button id="sz-chat-close" type="button" style="background:transparent;color:#fff;border:none;font-size:16px;cursor:pointer;margin-left:6px;">✕</button>
          </div>
        </div>
        <div id="sz-chat-sessions" style="display:flex;gap:6px;overflow-x:auto;padding:6px 10px;background:#f8fafc;border-bottom:1px solid #e2e8f0;"></div>
        <div id="sz-chat-messages" style="flex:1;overflow-y:auto;padding:12px;font-size:14px;line-height:1.45;"></div>
        <div id="sz-chat-quick" style="padding:6px 10px;display:flex;gap:6px;flex-wrap:wrap;border-top:1px solid #f1f5f9;">
          <button type="button" class="sz-quick-btn" data-q="Tìm sân cầu lông Cầu Giấy" style="font-size:11px;padding:4px 8px;border:1px solid #cbd5e1;border-radius:999px;background:#fff;cursor:pointer;">Cầu lông Cầu Giấy</button>
          <button type="button" class="sz-quick-btn" data-q="Tìm sân pickleball" style="font-size:11px;padding:4px 8px;border:1px solid #cbd5e1;border-radius:999px;background:#fff;cursor:pointer;">Sân Pickleball</button>
          <button type="button" class="sz-quick-btn" data-q="Chính sách hủy và hoàn tiền?" style="font-size:11px;padding:4px 8px;border:1px solid #cbd5e1;border-radius:999px;background:#fff;cursor:pointer;">Chính sách hủy</button>
          <button type="button" class="sz-quick-btn" data-q="Mã giảm giá hiện có?" style="font-size:11px;padding:4px 8px;border:1px solid #cbd5e1;border-radius:999px;background:#fff;cursor:pointer;">Mã giảm giá</button>
        </div>
        <form id="sz-chat-form" style="display:flex;padding:8px;border-top:1px solid #e2e8f0;gap:6px;">
          <input id="sz-chat-input" type="text" placeholder="Hỏi về sân, giá, giờ trống..." maxlength="1000" style="flex:1;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:13px;" />
          <button id="sz-chat-send" type="submit" style="background:#0ea5e9;color:#fff;border:none;border-radius:8px;padding:8px 12px;font-weight:600;cursor:pointer;">Gửi</button>
        </form>
      </div>
    `;
    document.body.appendChild(root);

    const toggleBtn = document.getElementById('sz-chat-toggle');
    const closeBtn = document.getElementById('sz-chat-close');
    const newBtn = document.getElementById('sz-chat-new');
    const panel = document.getElementById('sz-chat-panel');
    const sessionsEl = document.getElementById('sz-chat-sessions');
    const messagesEl = document.getElementById('sz-chat-messages');
    const form = document.getElementById('sz-chat-form');
    const input = document.getElementById('sz-chat-input');
    const sendBtn = document.getElementById('sz-chat-send');

    let currentSessionId = null;
    let isSending = false;
    let failedAuthToken = null;

    function getStoredToken() {
      return (
        localStorage.getItem('sportzone_token') ||
        localStorage.getItem('token') ||
        localStorage.getItem('accessToken') ||
        null
      );
    }

    function authHeaders() {
      const token = getStoredToken();
      if (!token || token === failedAuthToken) {
        return { 'Content-Type': 'application/json' };
      }
      return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    }

    async function apiCall(url, opts = {}) {
      const tokenUsed = getStoredToken();
      const headers = { ...authHeaders(), ...(opts.headers || {}) };
      let res = await fetch(url, { ...opts, credentials: 'include', headers });
      if (res.status === 401 && headers.Authorization) {
        // Token cũ/offline không hợp lệ -> chuyển sang phiên khách vãng lai bằng cookie
        // Nếu người dùng đăng nhập lại với token mới, tự động dùng lại Authorization.
        failedAuthToken = tokenUsed;
        const retryHeaders = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
        delete retryHeaders.Authorization;
        res = await fetch(url, { ...opts, credentials: 'include', headers: retryHeaders });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data.message || `HTTP_${res.status}`);
        err.status = res.status;
        throw err;
      }
      return data.data;
    }

    function appendMsg(role, content, retryText) {
      const div = document.createElement('div');
      div.style.marginBottom = '10px';
      div.style.textAlign = role === 'user' ? 'right' : 'left';
      const bubble = document.createElement('div');
      bubble.style.display = 'inline-block';
      bubble.style.maxWidth = '85%';
      bubble.style.padding = '8px 11px';
      bubble.style.borderRadius = '10px';
      bubble.style.background = role === 'user' ? '#0ea5e9' : '#f1f5f9';
      bubble.style.color = role === 'user' ? '#fff' : '#0f172a';
      bubble.innerHTML = renderSafeMessage(content);
      div.appendChild(bubble);
      if (retryText) {
        const retryBtn = document.createElement('button');
        retryBtn.type = 'button';
        retryBtn.textContent = 'Gửi lại';
        retryBtn.style.cssText = 'display:block;margin-top:4px;font-size:11px;color:#0ea5e9;background:none;border:none;cursor:pointer;';
        retryBtn.onclick = () => submitMessage(retryText);
        div.appendChild(retryBtn);
      }
      messagesEl.appendChild(div);
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    async function loadSessions(allowCreate = true) {
      try {
        const list = await apiCall('/api/v1/chat/sessions');
        sessionsEl.innerHTML = '';
        for (const s of list) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.textContent = s.title;
          btn.style.cssText = `font-size:11px;padding:3px 8px;border-radius:6px;border:1px solid #cbd5e1;white-space:nowrap;cursor:pointer;background:${s.id === currentSessionId ? '#e0f2fe' : '#fff'};`;
          btn.onclick = () => selectSession(s.id).catch((err) => {
            messagesEl.innerHTML = `<div style="color:#64748b;text-align:center;padding:20px;">${escapeHtml(err?.message || 'Chatbot cần kết nối server')}</div>`;
          });
          sessionsEl.appendChild(btn);
        }
        if (!currentSessionId && list.length > 0) {
          await selectSession(list[0].id);
        } else if (list.length === 0 && allowCreate) {
          await createNewSession();
        }
      } catch (err) {
        messagesEl.innerHTML = `<div style="color:#64748b;text-align:center;padding:20px;">${escapeHtml(err?.message || 'Chatbot cần kết nối server')}</div>`;
      }
    }

    async function createNewSession() {
      const s = await apiCall('/api/v1/chat/sessions', { method: 'POST', body: '{}' });
      currentSessionId = s.id;
      messagesEl.innerHTML = '';
      appendMsg('assistant', 'Chào bạn! Mình là **Trợ lý SportZone**. Bạn cần tìm sân, xem chính sách hoàn hủy hay mã giảm giá?');
      await loadSessions(false);
    }

    async function selectSession(id) {
      currentSessionId = id;
      const detail = await apiCall(`/api/v1/chat/sessions/${id}`);
      messagesEl.innerHTML = '';
      const msgs = detail.messages || [];
      if (msgs.length === 0) {
        appendMsg('assistant', 'Chào bạn! Mình là **Trợ lý SportZone**. Bạn cần tìm sân, xem chính sách hoàn hủy hay mã giảm giá?');
      } else {
        for (const m of msgs) {
          appendMsg(m.role, m.content);
        }
      }
    }

    async function submitMessage(text) {
      if (isSending || !text.trim()) return;
      if (!currentSessionId) await createNewSession();
      isSending = true;
      sendBtn.disabled = true;
      sendBtn.textContent = '...';
      appendMsg('user', text);
      try {
        const clientMessageId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const res = await apiCall(`/api/v1/chat/sessions/${currentSessionId}/messages`, {
          method: 'POST',
          body: JSON.stringify({ content: text, clientMessageId }),
        });
        appendMsg('assistant', res.assistantMessage.content, res.fallback ? text : null);
      } catch (err) {
        appendMsg('assistant', err.message || 'Chatbot cần kết nối server', text);
      } finally {
        isSending = false;
        sendBtn.disabled = false;
        sendBtn.textContent = 'Gửi';
      }
    }

    toggleBtn.onclick = () => {
      const open = panel.style.display === 'flex';
      panel.style.display = open ? 'none' : 'flex';
      if (!open) loadSessions();
    };
    closeBtn.onclick = () => { panel.style.display = 'none'; };
    newBtn.onclick = () => createNewSession().catch((err) => {
      messagesEl.innerHTML = `<div style="color:#64748b;text-align:center;padding:20px;">${escapeHtml(err?.message || 'Chatbot cần kết nối server')}</div>`;
    });
    form.onsubmit = (e) => {
      e.preventDefault();
      const val = input.value;
      input.value = '';
      submitMessage(val);
    };
    root.querySelectorAll('.sz-quick-btn').forEach((btn) => {
      btn.onclick = () => submitMessage(btn.getAttribute('data-q'));
    });
    messagesEl.addEventListener('click', (e) => {
      const link = e.target.closest('a.sz-chat-link');
      if (!link) return;
      const href = link.getAttribute('href') || '';
      const match = href.match(/^\/#venue\/(.+)$/);
      if (match && typeof app !== 'undefined' && typeof app.navigate === 'function') {
        e.preventDefault();
        app.navigate('venue-detail', match[1]);
        panel.style.display = 'none';
      }
    });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initChatWidget);
    } else {
      initChatWidget();
    }
  }

  return { renderSafeMessage, initChatWidget };
}));
