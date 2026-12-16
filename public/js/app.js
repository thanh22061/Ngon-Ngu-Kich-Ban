/**
 * SportZone / Sân Nhà Frontend Application
 * Thiết kế chuẩn theo Figma "Sân Nhà":
 * 1. Trang chủ (Hero Card xanh đậm, Thanh tìm kiếm nổi, Môn thể thao dạng thẻ, Sân nổi bật, 3 bước đặt, Testimonials, FAQ)
 * 2. Kết quả tìm sân (Bộ lọc đa chiều bên trái + Danh sách sân có badge & tag + Bản đồ bên phải)
 * 3. Chi tiết sân (Ảnh lớn & phụ, Tiện ích, Bảng giá rõ ràng, Đánh giá, Ma trận giờ chọn nhanh)
 * 4. Chọn sân & giờ / Chốt kèo (Stepper 1-2-3, ma trận slot thời gian thực, tóm tắt lịch chơi)
 * 5. Thanh toán (Thông tin người đặt, chuyển khoản VietQR / MoMo / VNPay / Tiền mặt, tóm tắt chi phí)
 * 6. Lịch đặt của tôi (Tabs trạng thái, thẻ đặt sân, chi tiết lượt đặt, nút thanh toán/hủy/đánh giá)
 */

const app = {
  currentPage: 'home',
  sports: [],
  venues: [],
  googleClientId:
    localStorage.getItem('sportzone_google_client_id') ||
    '55742071497-0tai5jviva56bg578kgkcrbf5hckb0n0.apps.googleusercontent.com',
  searchCurrentPage: 1,
  searchPageSize: 5,
  filters: {
    search: '',
    sport: '',
    district: '',
    date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    timeRange: '',
    courtType: '',
    facilities: [],
    spaceType: 'all',
    sortBy: 'recommended',
  },
  matchFilters: {
    sport: 'all',
    district: 'all',
    type: 'all',
    level: 'all',
    search: '',
  },
  matches: [],
  selectedVenue: null,
  availabilityData: null,
  pendingTwoFactor: null,
  twoFactorResendTimer: null,
  twoFactorEnableChallenge: null,
  twoFactorDisableChallenge: null,
  twoFactorBackupCodesOnce: null,
  bookingDraft: {
    date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    courtId: null,
    courtName: '',
    courtType: '',
    selectedSlots: [],
    couponCode: '',
    quote: null,
    paymentMethod: window.SZPaymentPolicy?.PAYMENT_METHOD?.VIETQR || 'VIETQR',
    note: '',
    bookerName: '',
    bookerPhone: '',
    bookerEmail: '',
  },

  handleSessionExpired() {
    this.syncAuthUI();
    this.navigate('home');
    this.openAuthModal('login');
  },

  async init() {
    this.syncAuthUI();
    await this.loadInitialData();

    // Điền trước thông tin người đặt nếu đã đăng nhập
    const currentUser = api.getCurrentUser();
    if (currentUser) {
      this.bookingDraft.bookerName = currentUser.fullName || '';
      this.bookingDraft.bookerPhone = currentUser.phone || '';
      this.bookingDraft.bookerEmail = currentUser.email || '';
    }

    this.navigate('home');

    // VNPay redirect về kèm ?payment=success|failed&code=...
    const returnParams = new URLSearchParams(window.location.search);
    if (returnParams.get('payment')) {
      const paid = returnParams.get('payment') === 'success';
      const code = returnParams.get('code') || '';
      this.toast(
        paid
          ? `Thanh toán thành công${code ? ` cho đơn ${code}` : ''}!`
          : `Thanh toán chưa hoàn tất${code ? ` cho đơn ${code}` : ''}. Vui lòng kiểm tra lại.`,
        paid ? 'success' : 'error'
      );
      window.history.replaceState({}, '', window.location.pathname);
      this.navigate('my-bookings');
    }

    document.addEventListener('click', (e) => {
      const wrapper = document.getElementById('notif-wrapper');
      const dropdown = document.getElementById('notif-dropdown');
      if (wrapper && dropdown && !wrapper.contains(e.target)) {
        dropdown.classList.add('hidden');
      }
      if (!e.target.closest('#home-search-box') && !e.target.closest('#search-page-box')) {
        this.closeAllSuggestions();
      }
    });
  },

  toast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const colors = {
      success: 'bg-[#0f3d26] text-white border-emerald-500/40',
      error: 'bg-red-600 text-white border-red-700',
      info: 'bg-slate-900 text-white border-slate-800',
    };

    const el = document.createElement('div');
    el.className = `toast-enter pointer-events-auto px-4 py-3 rounded-2xl shadow-xl border text-xs font-semibold flex items-center justify-between gap-3 ${colors[type] || colors.info}`;
    const contentWrap = document.createElement('div');
    contentWrap.className = 'flex items-center gap-2';
    const iconSpan = document.createElement('span');
    iconSpan.textContent = type === 'success' ? '✓' : type === 'error' ? '✕' : 'ℹ';
    const msgSpan = document.createElement('span');
    msgSpan.textContent = String(message ?? '');
    contentWrap.appendChild(iconSpan);
    contentWrap.appendChild(msgSpan);

    const closeBtn = document.createElement('button');
    closeBtn.className = 'text-white/80 hover:text-white font-bold text-sm';
    closeBtn.textContent = '×';
    closeBtn.onclick = () => el.remove();

    el.appendChild(contentWrap);
    el.appendChild(closeBtn);
    container.prepend(el);
    setTimeout(() => {
      if (el.parentElement) el.remove();
    }, 4000);
  },

  formatVND(amount) {
    return `<span class="tabular-nums">${Number(amount || 0).toLocaleString('vi-VN')}</span>đ`;
  },

  formatVNDRaw(amount) {
    return Number(amount || 0).toLocaleString('vi-VN') + 'đ';
  },

  /** Hiển thị rút gọn dạng "220k" cho nhãn nhỏ trên bản đồ/lịch. */
  formatVNDShort(amount) {
    if (amount === null || amount === undefined || amount === '') return '—';
    return `${Math.round(Number(amount) / 1000)}k`;
  },

  /** Số giờ của khung giờ đã chọn: ưu tiên durationMinutes server tính. */
  getSelectionHours(quote, slots) {
    if (quote && Number.isFinite(Number(quote.durationMinutes))) {
      return Number(quote.durationMinutes) / 60;
    }
    const slotMinutes = (window.SZPricing && window.SZPricing.SLOT_MINUTES) || 30;
    return ((slots ? slots.length : 0) * slotMinutes) / 60;
  },

  /** Giá thấp nhất lấy từ shared/pricing — frontend không tự tính giá. */
  getMinHourlyPrice(priceRules) {
    return window.SZPricing ? window.SZPricing.getMinHourlyPrice(priceRules) : null;
  },

  getVenueMinHourlyPrice(venue) {
    const court = (venue && venue.courts && venue.courts[0]) || {};
    return this.getMinHourlyPrice(court.priceRules || []);
  },

  formatHourlyPrice(price, unit = 'h') {
    if (price === null || price === undefined) {
      return '<span class="text-slate-400">Đang cập nhật</span>';
    }
    return `${this.formatVND(price)}<span class="text-xs font-normal text-slate-400">/${unit}</span>`;
  },

  getSportSvg(slug, className = 'w-5 h-5') {
    switch (slug) {
      case 'bong-da-mini':
        return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polygon points="12 7 8 10 9 14 15 14 16 10 12 7"/><line x1="12" y1="2" x2="12" y2="7"/><line x1="2.05" y1="9" x2="8" y2="10"/><line x1="4.08" y1="18.5" x2="9" y2="14"/><line x1="19.92" y1="18.5" x2="15" y2="14"/><line x1="21.95" y1="9" x2="16" y2="10"/></svg>`;
      case 'cau-long':
        return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m14 18 4-4"/><path d="m9 13 4 4"/><path d="M4 17c1.5 1.5 4 1.5 5.5 0l8.5-8.5a4 4 0 0 0-5.5-5.5L4 11.5C2.5 13 2.5 15.5 4 17z"/><path d="M12 6.5 17.5 12"/><line x1="20" y1="20" x2="16" y2="16"/></svg>`;
      case 'pickleball':
        return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="9" r="7"/><circle cx="8" cy="8" r="0.7" fill="currentColor"/><circle cx="12" cy="8" r="0.7" fill="currentColor"/><circle cx="10" cy="11" r="0.7" fill="currentColor"/><line x1="15" y1="14" x2="21" y2="20" stroke-width="2.5"/><rect x="18" y="17" width="4" height="2" rx="1" transform="rotate(45 18 17)"/></svg>`;
      case 'tennis':
        return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12a10 10 0 0 0 10 10"/><path d="M12 2a10 10 0 0 1 10 10"/></svg>`;
      case 'bong-ro':
        return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="12" y1="2" x2="12" y2="22"/><path d="M4.93 4.93c4.24 3.03 6.07 7.07 6.07 12.07"/><path d="M19.07 4.93c-4.24 3.03-6.07 7.07-6.07 12.07"/></svg>`;
      default:
        return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/></svg>`;
    }
  },

  getAmenitySvg(key, className = 'w-4 h-4') {
    switch (key) {
      case 'standard':
        return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="12" y1="4" x2="12" y2="20"/><circle cx="12" cy="12" r="3"/></svg>`;
      case 'lighting':
        return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v3"/><path d="M12 19v3"/><path d="M5 5l2.2 2.2"/><path d="M16.8 16.8L19 19"/><path d="M2 12h3"/><path d="M19 12h3"/><path d="M5 19l2.2-2.2"/><path d="M16.8 7.2L19 5"/><circle cx="12" cy="12" r="4"/></svg>`;
      case 'shower':
        return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h7a4 4 0 0 1 4 4v12"/><path d="M11 8h8"/><line x1="15" y1="12" x2="15" y2="12.01"/><line x1="17" y1="14" x2="17" y2="14.01"/><line x1="13" y1="14" x2="13" y2="14.01"/><line x1="15" y1="16" x2="15" y2="16.01"/></svg>`;
      case 'parking':
        return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M9 17V7h4a3 3 0 0 1 0 6H9"/></svg>`;
      case 'canteen':
        return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><line x1="6" y1="1" x2="6" y2="4"/><line x1="10" y1="1" x2="10" y2="4"/><line x1="14" y1="1" x2="14" y2="4"/></svg>`;
      case 'rental':
        return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7"/><line x1="15" y1="15" x2="21" y2="21" stroke-width="2.5"/><path d="M7 10h6"/><path d="M10 7v6"/></svg>`;
      default:
        return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
    }
  },

  getUiSvg(type, className = 'w-4 h-4') {
    switch (type) {
      case 'star':
        return `<svg class="${className}" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>`;
      case 'pin':
        return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>`;
      case 'clock':
        return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
      case 'phone':
        return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`;
      case 'direction':
        return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>`;
      case 'check':
        return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
      case 'shield':
        return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`;
      case 'flame':
        return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`;
      default:
        return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/></svg>`;
    }
  },

  syncAuthUI() {
    const user = api.getCurrentUser();
    const guestActions = document.getElementById('guest-actions');
    const userActions = document.getElementById('user-actions');
    const notifWrapper = document.getElementById('notif-wrapper');
    const navMyBookings = document.getElementById('nav-my-bookings');
    const navAdmin = document.getElementById('nav-admin');

    if (user) {
      if (guestActions) guestActions.classList.add('hidden');
      if (userActions) {
        userActions.classList.remove('hidden');
        userActions.classList.add('flex');
      }
      if (notifWrapper) notifWrapper.classList.remove('hidden');

      const nameEl = document.getElementById('user-name');
      const roleBadge = document.getElementById('user-role-badge');
      const avatarEl = document.getElementById('user-avatar');

      if (nameEl) nameEl.textContent = user.fullName;
      if (roleBadge) roleBadge.textContent = user.role;
      if (avatarEl) {
        if (user.avatar) {
          avatarEl.innerHTML = `<img src="${user.avatar}" alt="${user.fullName}" class="w-full h-full object-cover rounded-full" />`;
        } else {
          const initials = user.fullName
            ? user.fullName.split(' ').map((n) => n[0]).slice(-2).join('').toUpperCase()
            : 'U';
          avatarEl.textContent = initials;
        }
      }

      this.bookingDraft.bookerName = user.fullName || this.bookingDraft.bookerName;
      this.bookingDraft.bookerPhone = user.phone || this.bookingDraft.bookerPhone;
      this.bookingDraft.bookerEmail = user.email || this.bookingDraft.bookerEmail;

      if (navMyBookings) {
        navMyBookings.classList.remove('hidden');
        navMyBookings.classList.add('inline-flex');
      }
      if (navAdmin) {
        if (window.SZRoles.isAdmin(user)) navAdmin.classList.remove('hidden');
        else navAdmin.classList.add('hidden');
      }

      this.loadNotifications();
    } else {
      if (guestActions) guestActions.classList.remove('hidden');
      if (userActions) {
        userActions.classList.add('hidden');
        userActions.classList.remove('flex');
      }
      if (notifWrapper) notifWrapper.classList.add('hidden');
      if (navMyBookings) {
        navMyBookings.classList.add('hidden');
        navMyBookings.classList.remove('inline-flex');
      }
      if (navAdmin) navAdmin.classList.add('hidden');
    }
  },

  async loadNotifications() {
    try {
      const data = await api.request('/notifications');
      const badge = document.getElementById('notif-badge');
      const list = document.getElementById('notif-list');
      if (!badge || !list) return;

      if (data.unreadCount > 0) {
        badge.textContent = data.unreadCount;
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }

      if (!data.notifications || data.notifications.length === 0) {
        list.innerHTML = `<div class="p-6 text-center text-xs text-slate-400">Chưa có thông báo nào</div>`;
        return;
      }

      list.innerHTML = data.notifications
        .map(
          (n) => `
          <div class="p-3.5 text-xs ${n.isRead ? 'bg-white' : 'bg-emerald-50/70'} hover:bg-slate-50 transition">
            <div class="font-bold text-slate-800 mb-0.5">${this.escapeHtml(n.title)}</div>
            <div class="text-slate-600 leading-relaxed">${this.escapeHtml(n.message)}</div>
            <div class="text-[10px] text-slate-400 mt-1">${new Date(n.createdAt).toLocaleString('vi-VN')}</div>
          </div>
        `
        )
        .join('');
    } catch (e) {
      // ignore
    }
  },

  toggleNotifications() {
    const dropdown = document.getElementById('notif-dropdown');
    if (dropdown) dropdown.classList.toggle('hidden');
  },

  async markAllNotificationsRead() {
    try {
      await api.request('/notifications/read-all', { method: 'PATCH' });
      await this.loadNotifications();
      this.toast('Đã đánh dấu tất cả thông báo là đã đọc');
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  async loadInitialData() {
    try {
      const [sportsRes, venuesRes, googleCfgRes] = await Promise.all([
        api.request('/sports'),
        api.request('/venues?limit=200'),
        api.request('/auth/google-config').catch(() => ({ clientId: '' })),
      ]);
      this.sports = sportsRes.sports || [];
      this.venues = venuesRes.venues || [];
      if (googleCfgRes && googleCfgRes.clientId) {
        this.googleClientId = googleCfgRes.clientId;
        localStorage.setItem('sportzone_google_client_id', googleCfgRes.clientId);
      }
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  highlightNav(page) {
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      if (btn.dataset.nav === page) {
        btn.className = 'nav-btn px-3.5 py-2 rounded-lg text-sm font-bold text-brand-800 bg-brand-100/70';
      } else if (!btn.classList.contains('hidden')) {
        btn.className = 'nav-btn px-3.5 py-2 rounded-lg text-sm font-semibold text-slate-700 hover:text-brand-700 hover:bg-brand-50/60 transition';
      }
    });
  },

  scrollToSection(sectionId) {
    if (this.currentPage !== 'home') {
      this.navigate('home');
      setTimeout(() => {
        const el = document.getElementById(sectionId);
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }, 200);
    } else {
      const el = document.getElementById(sectionId);
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }
  },

  openAdminArea() {
    const user = api.getCurrentUser();
    if (window.SZRoles.isAdmin(user)) {
      this.navigate('admin');
    } else if (user) {
      this.toast('Chỉ Quản trị viên mới truy cập khu vực quản trị', 'error');
    } else {
      this.openAuthModal('login');
    }
  },

  async navigate(page, param = null) {
    this.currentPage = page;
    this.highlightNav(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (page === 'home') {
      await this.renderHome();
    } else if (page === 'search') {
      await this.renderSearchPage();
    } else if (page === 'matches') {
      await this.renderMatchmakingPage();
    } else if (page === 'venue-detail') {
      await this.renderVenueDetail(param);
    } else if (page === 'checkout') {
      await this.renderCheckoutPage();
    } else if (page === 'my-bookings') {
      await this.renderMyBookings();
    } else if (page === 'admin') {
      await this.renderAdminDashboard();
    }
  },

  getVenueCoordinates(v) {
    const districtDefaults = {
      'Bắc Từ Liêm': [21.0468, 105.7852],
      'Cầu Giấy': [21.0328, 105.7896],
      'Nam Từ Liêm': [21.0225, 105.7682],
      'Tây Hồ': [21.0685, 105.8185],
      'Ba Đình': [21.0352, 105.8152],
      'Đống Đa': [21.0168, 105.8265],
      'Hai Bà Trưng': [21.0055, 105.8455],
      'Thanh Xuân': [20.9965, 105.8125],
      'Hoàng Mai': [20.9825, 105.8565],
      'Hà Đông': [20.9685, 105.7720],
      'Long Biên': [21.0525, 105.9085],
      'Hoàn Kiếm': [21.0285, 105.8542],
      'Gia Lâm': [20.9935, 105.9455],
      'Hoài Đức': [20.9995, 105.7315],
    };
    const lat = Number(v.latitude) || (districtDefaults[v.district] && districtDefaults[v.district][0]) || 21.0285;
    const lng = Number(v.longitude) || (districtDefaults[v.district] && districtDefaults[v.district][1]) || 105.8048;
    return { lat, lng };
  },

  /**
   * Trả về bộ ảnh 100% lưu cục bộ trên máy (/images/venues/*.svg) — không phụ thuộc mạng ngoài, không bao giờ lỗi hay mất ảnh
   */
  getVenueImages(v) {
    const sportSlug =
      v?.sport?.slug ||
      (v?.sportId === 1
        ? 'pickleball'
        : v?.sportId === 2
        ? 'cau-long'
        : v?.sportId === 3
        ? 'bong-da-mini'
        : v?.sportId === 4
        ? 'tennis'
        : 'bong-ro');

    const vid = Number(v?.id || 1);
    const idx1 = ((vid * 3) % 20) + 1;
    const idx2 = ((vid * 7 + 5) % 20) + 1;

    const cover =
      vid >= 1 && vid <= 100
        ? `/images/venues/venue-${vid}.svg`
        : `/images/venues/${sportSlug}-${(vid % 20) + 1}.svg`;

    return {
      cover,
      sub1: `/images/venues/${sportSlug}-${idx1}.svg`,
      sub2: `/images/venues/${sportSlug}-${idx2}.svg`,
    };
  },

  removeVietnameseTones(str) {
    if (!str) return '';
    str = str.toLowerCase();
    str = str.replace(/à|á|ạ|ả|ã|â|ầ|ấ|ậ|ẩ|ẫ|ă|ằ|ắ|ặ|ẳ|ẵ/g, 'a');
    str = str.replace(/è|é|ẹ|ẻ|ẽ|ê|ề|ế|ệ|ể|ễ/g, 'e');
    str = str.replace(/ì|í|ị|ỉ|ĩ/g, 'i');
    str = str.replace(/ò|ó|ọ|ỏ|õ|ô|ồ|ố|ộ|ổ|ỗ|ơ|ờ|ớ|ợ|ở|ỡ/g, 'o');
    str = str.replace(/ù|ú|ụ|ủ|ũ|ư|ừ|ứ|ự|ử|ữ/g, 'u');
    str = str.replace(/ỳ|ý|ỵ|ỷ|ỹ/g, 'y');
    str = str.replace(/đ/g, 'd');
    str = str.replace(/\u0300|\u0301|\u0303|\u0309|\u0323/g, '');
    str = str.replace(/\u02C6|\u0306|\u031B/g, '');
    return str.trim();
  },

  getSearchSuggestions(keyword) {
    if (!keyword || !keyword.trim()) return [];
    const rawQ = keyword.trim().toLowerCase();
    const cleanQ = this.removeVietnameseTones(rawQ);
    const results = [];

    // 1. Môn thể thao (vd: gõ 'p' -> Pickleball, 'b' -> Bóng đá)
    this.sports.forEach((s) => {
      const sClean = this.removeVietnameseTones(s.name);
      if (sClean.includes(cleanQ) || s.slug.includes(cleanQ)) {
        const count = s._count?.venues || this.venues.filter((v) => v.sportId === s.id).length || 0;
        results.push({
          type: 'sport',
          badge: 'Môn thể thao',
          badgeColor: 'bg-emerald-100 text-[#15803d]',
          title: s.name,
          icon: s.icon || '🏅',
          subtitle: `Khám phá ${count} cụm sân ${s.name}`,
          slug: s.slug,
        });
      }
    });

    // 2. Cụm sân thể thao (vd: Gia Định, EPU, D7, Phú Thọ...)
    this.venues.forEach((v) => {
      const vClean = this.removeVietnameseTones(v.name);
      const addrClean = this.removeVietnameseTones(v.address + ' ' + v.district);
      if (vClean.includes(cleanQ) || addrClean.includes(cleanQ)) {
        const minPrice = this.getVenueMinHourlyPrice(v);
        results.push({
          type: 'venue',
          badge: 'Cụm sân',
          badgeColor: 'bg-blue-100 text-blue-800',
          title: v.name,
          icon: v.sport?.icon || '🏟️',
          subtitle: `📍 Quận ${v.district} • Giá từ ${this.formatHourlyPrice(minPrice)}`,
          slug: v.slug,
          id: v.id,
        });
      }
    });

    // 3. Quận / Khu vực
    const districts = ['Cầu Giấy', 'Bắc Từ Liêm', 'Nam Từ Liêm', 'Tây Hồ', 'Ba Đình', 'Đống Đa', 'Thanh Xuân', 'Hai Bà Trưng', 'Hoàng Mai', 'Hà Đông', 'Long Biên', 'Bình Thạnh', 'Quận 7'];
    districts.forEach((d) => {
      const dClean = this.removeVietnameseTones(d);
      if (dClean.includes(cleanQ)) {
        const vCount = this.venues.filter((v) => this.removeVietnameseTones(v.district).includes(dClean)).length;
        if (vCount > 0) {
          results.push({
            type: 'district',
            badge: 'Khu vực',
            badgeColor: 'bg-purple-100 text-purple-800',
            title: `Quận ${d}`,
            icon: '📍',
            subtitle: `${vCount} cụm sân đang hoạt động`,
            district: d,
          });
        }
      }
    });

    // Sắp xếp ưu tiên: từ nào bắt đầu bằng query lên đầu tiên
    const rankItem = (itemTitle) => {
      const cleanTitle = this.removeVietnameseTones(itemTitle);
      if (cleanTitle.startsWith(cleanQ)) return 0;
      const words = cleanTitle.split(/\s+/);
      if (words.some((w) => w.startsWith(cleanQ))) return 1;
      return 2;
    };

    results.sort((a, b) => {
      const rankA = rankItem(a.title);
      const rankB = rankItem(b.title);
      if (rankA !== rankB) return rankA - rankB;
      if (a.type === 'sport' && b.type !== 'sport') return -1;
      if (b.type === 'sport' && a.type !== 'sport') return 1;
      return a.title.localeCompare(b.title);
    });

    return results.slice(0, 8);
  },

  handleSearchAutocomplete(keyword, dropdownId, source = 'home') {
    const dropdown = document.getElementById(dropdownId);
    if (!dropdown) return;

    if (!keyword || !keyword.trim()) {
      dropdown.classList.add('hidden');
      dropdown.innerHTML = '';
      return;
    }

    const suggestions = this.getSearchSuggestions(keyword);

    if (suggestions.length === 0) {
      dropdown.innerHTML = `
        <div class="p-4 text-center text-xs text-slate-400">
          Không tìm thấy gợi ý cho "<strong>${keyword}</strong>". Nhấn Enter để duyệt toàn bộ cụm sân.
        </div>
      `;
      dropdown.classList.remove('hidden');
      return;
    }

    dropdown.innerHTML = suggestions
      .map((item) => {
        const encoded = encodeURIComponent(JSON.stringify(item));
        return `
        <div
          onclick="app.selectAutocompleteItem('${encoded}', '${source}')"
          class="p-3 hover:bg-emerald-50/70 cursor-pointer transition flex items-center justify-between gap-3 text-left group"
        >
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-8 h-8 rounded-xl bg-slate-100 group-hover:bg-white text-base flex items-center justify-center shrink-0 border border-slate-200/60 shadow-2xs">
              ${item.icon}
            </div>
            <div class="min-w-0">
              <div class="font-extrabold text-xs text-slate-900 group-hover:text-[#15803d] truncate flex items-center gap-2">
                <span>${item.title}</span>
                <span class="px-2 py-0.5 rounded-full text-[9px] font-bold ${item.badgeColor}">${item.badge}</span>
              </div>
              <div class="text-[11px] text-slate-500 mt-0.5 truncate">${item.subtitle}</div>
            </div>
          </div>
          <span class="text-slate-300 group-hover:text-[#15803d] text-xs font-bold shrink-0">→</span>
        </div>
      `;
      })
      .join('');

    dropdown.classList.remove('hidden');
  },

  selectAutocompleteItem(encodedItem, source = 'home') {
    this.closeAllSuggestions();
    let item;
    try {
      item = JSON.parse(decodeURIComponent(encodedItem));
    } catch (e) {
      return;
    }

    if (item.type === 'venue') {
      this.navigate('venue-detail', item.slug);
    } else if (item.type === 'sport') {
      this.filters.sport = item.slug;
      this.filters.search = '';
      this.navigate('search');
    } else if (item.type === 'district') {
      this.filters.district = item.district;
      this.filters.search = '';
      this.navigate('search');
    }
  },

  closeAllSuggestions() {
    const d1 = document.getElementById('home-autocomplete-dropdown');
    const d2 = document.getElementById('search-page-autocomplete-dropdown');
    if (d1) {
      d1.classList.add('hidden');
      d1.innerHTML = '';
    }
    if (d2) {
      d2.classList.add('hidden');
      d2.innerHTML = '';
    }
  },

  selectSportAndSearch(slug) {
    this.searchCurrentPage = 1;
    this.filters.sport = slug;
    this.navigate('search');
  },

  // =========================================================================
  // 1. TRANG CHỦ — FIGMA "SÂN NHÀ · TRANG CHỦ" & BẢN ĐỒ CỤM SÂN TƯƠNG TÁC
  // =========================================================================
  homeViewMode: 'both', // 'both' | 'map' | 'grid'
  leafletMap: null,
  mapMarkers: {},
  userLocation: null, // { lat, lng }

  // Tính khoảng cách đường chim bay (km) giữa 2 tọa độ GPS (Haversine)
  calcDistanceKm(lat1, lon1, lat2, lon2) {
    if (!lat1 || !lon1 || !lat2 || !lon2) return null;
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  },

  async openMapExplorer() {
    if (this.currentPage !== 'home') {
      this.homeViewMode = 'both';
      await this.navigate('home');
    }
    this.highlightNav('map');
    const mapSection = document.getElementById('map-explorer-section');
    if (mapSection) {
      mapSection.classList.remove('hidden');
      mapSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setTimeout(() => {
        if (this.leafletMap) this.leafletMap.invalidateSize();
      }, 250);
    }
  },

  setHomeViewMode(mode) {
    this.homeViewMode = mode;
    const mapSection = document.getElementById('map-explorer-section');
    const gridSection = document.getElementById('venue-grid-wrapper');
    const mapCanvas = document.getElementById('venues-leaflet-map');

    document.querySelectorAll('.view-mode-btn').forEach((btn) => {
      if (btn.dataset.mode === mode) {
        btn.className = 'view-mode-btn px-3.5 py-1.5 rounded-xl text-xs font-bold bg-[#15803d] text-white shadow-2xs transition';
      } else {
        btn.className = 'view-mode-btn px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition';
      }
    });

    if (mode === 'grid') {
      if (mapSection) mapSection.classList.add('hidden');
      if (gridSection) gridSection.classList.remove('hidden');
    } else if (mode === 'map') {
      if (mapSection) mapSection.classList.remove('hidden');
      if (gridSection) gridSection.classList.add('hidden');
      if (mapCanvas) mapCanvas.style.height = '600px';
    } else {
      if (mapSection) mapSection.classList.remove('hidden');
      if (gridSection) gridSection.classList.remove('hidden');
      if (mapCanvas) mapCanvas.style.height = '460px';
    }

    setTimeout(() => {
      if (this.leafletMap) {
        this.leafletMap.invalidateSize();
        this.resetMapBounds();
      }
    }, 200);
  },

  initOrUpdateHomeMap() {
    const mapEl = document.getElementById('venues-leaflet-map');
    if (!mapEl || typeof L === 'undefined') return;

    if (this.leafletMap) {
      this.leafletMap.remove();
      this.leafletMap = null;
    }

    this.leafletMap = L.map(mapEl, {
      center: [21.0285, 105.8048],
      zoom: 12,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
      maxZoom: 20,
      subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
      attribution: '&copy; Google Maps | Sân Nhà Map',
    }).addTo(this.leafletMap);

    this.mapMarkers = {};
    const bounds = [];

    // Vẽ vị trí người dùng nếu đã định vị
    if (this.userLocation) {
      const userIcon = L.divIcon({
        className: '',
        html: `<div style="background:#2563eb;color:#fff;padding:4px 10px;border-radius:999px;font-weight:800;font-size:11px;border:2px solid #fff;box-shadow:0 4px 12px rgba(37,99,235,0.5);white-space:nowrap;transform:translate(-50%,-50%);">📍 Vị trí của bạn</div>`,
        iconSize: [0, 0],
      });
      const um = L.marker([this.userLocation.lat, this.userLocation.lng], { icon: userIcon }).addTo(this.leafletMap);
      um.bindPopup('<div class="p-3 text-xs font-bold text-slate-800">📍 Vị trí hiện tại của bạn</div>');
      this.mapMarkers['_user'] = um;
      bounds.push([this.userLocation.lat, this.userLocation.lng]);
    }

    // Vẽ từng cụm sân lên bản đồ
    this.venues.forEach((v) => {
      const { lat, lng } = this.getVenueCoordinates(v);
      const firstCourt = (v.courts && v.courts[0]) || {};
      const coverImg =
        (firstCourt.images && firstCourt.images[0] && firstCourt.images[0].imageUrl) ||
        'https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&q=80';
      const minPrice = this.getVenueMinHourlyPrice(v);

      const markerIcon = L.divIcon({
        className: '',
        html: `
          <div class="sz-map-marker cursor-pointer" id="map-pin-${v.id}">
            <span>${v.sport?.icon || '🏟️'}</span>
            <span>${this.formatVNDShort(minPrice)}</span>
          </div>
        `,
        iconSize: [0, 0],
      });

      const gmapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
      const distBadge =
        v._distanceKm != null
          ? `<span class="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-bold text-[10px]">📏 Cách ${v._distanceKm.toFixed(1)} km</span>`
          : '';

      const popupHtml = `
        <div class="font-sans">
          <div class="relative h-28 bg-slate-200 overflow-hidden">
            <img src="${coverImg}" alt="${v.name}" class="w-full h-full object-cover" />
            <span class="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-bold bg-black/60 text-white backdrop-blur">
              ${v.sport?.name || 'Thể thao'}
            </span>
            <span class="absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-black bg-white text-slate-900">
              ★ ${Number(v.ratingAvg || 4.9).toFixed(1)}
            </span>
          </div>
          <div class="p-3">
            <div class="flex items-center justify-between gap-1 mb-1">
              <span class="text-[10px] font-bold text-[#15803d] uppercase">📍 Quận ${v.district}</span>
              ${distBadge}
            </div>
            <h4 class="text-xs font-extrabold text-slate-900 leading-snug cursor-pointer hover:text-[#15803d]" onclick="app.navigate('venue-detail', '${v.slug}')">
              ${v.name}
            </h4>
            <p class="text-[11px] text-slate-500 mt-0.5 line-clamp-1">${v.address}</p>
            <div class="flex items-center justify-between mt-2 pt-2 border-t border-slate-100">
              <div>
                <span class="text-[9px] text-slate-400 block">Giá từ</span>
                <span class="text-xs font-black text-[#0f3d26]">${this.formatHourlyPrice(minPrice)}</span>
              </div>
              <span class="text-[10px] text-slate-500">🕒 ${v.openTime} - ${v.closeTime}</span>
            </div>
            <div class="grid grid-cols-2 gap-1.5 mt-2.5">
              <button onclick="app.navigate('venue-detail', '${v.slug}')" class="py-1.5 px-2 rounded-lg bg-[#15803d] hover:bg-[#0f3d26] text-white text-[11px] font-bold text-center">
                📅 Đặt sân
              </button>
              <a href="${gmapsUrl}" target="_blank" rel="noopener" class="py-1.5 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold text-center no-underline flex items-center justify-center gap-1">
                🧭 Chỉ đường
              </a>
            </div>
          </div>
        </div>
      `;

      const marker = L.marker([lat, lng], { icon: markerIcon }).addTo(this.leafletMap);
      marker.bindPopup(popupHtml);
      this.mapMarkers[v.id] = marker;
      bounds.push([lat, lng]);
    });

    const mapCountEl = document.getElementById('map-venue-count');
    if (mapCountEl) {
      mapCountEl.textContent = `Đang hiển thị ${this.venues.length} cụm sân trên bản đồ Hà Nội`;
    }

    if (bounds.length > 0) {
      this.leafletMap.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
    }
  },

  resetMapBounds() {
    if (!this.leafletMap) return;
    const bounds = this.venues.map((v) => {
      const { lat, lng } = this.getVenueCoordinates(v);
      return [lat, lng];
    });
    if (this.userLocation) {
      bounds.push([this.userLocation.lat, this.userLocation.lng]);
    }
    if (bounds.length > 0) {
      this.leafletMap.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
    }
  },

  focusVenueOnMap(venueId) {
    const venue = this.venues.find((v) => v.id === Number(venueId));
    if (!venue) return;

    const mapSection = document.getElementById('map-explorer-section');
    if (mapSection && mapSection.classList.contains('hidden')) {
      this.setHomeViewMode('both');
    }

    if (mapSection) {
      mapSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    const { lat, lng } = this.getVenueCoordinates(venue);
    setTimeout(() => {
      if (this.leafletMap) {
        this.leafletMap.invalidateSize();
        this.leafletMap.flyTo([lat, lng], 15, { duration: 0.8 });
        const marker = this.mapMarkers[venue.id];
        if (marker) {
          marker.openPopup();
        }
      }
    }, 250);
  },

  locateUserOnMap() {
    const applyCoords = (lat, lng, label) => {
      this.userLocation = { lat, lng };
      this.venues.forEach((v) => {
        const c = this.getVenueCoordinates(v);
        v._distanceKm = this.calcDistanceKm(lat, lng, c.lat, c.lng);
      });
      this.venues.sort((a, b) => (a._distanceKm || 999) - (b._distanceKm || 999));
      this.renderHomeFeaturedGrid();
      this.initOrUpdateHomeMap();
      this.toast(`${label} — Đã sắp xếp cụm sân từ gần đến xa!`);
    };

    if (!navigator.geolocation) {
      applyCoords(21.0468, 105.7852, 'Định vị mặc định (ĐH Điện Lực - Hoàng Quốc Việt)');
      return;
    }

    this.toast('Đang xác định vị trí GPS của bạn...', 'info');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        applyCoords(pos.coords.latitude, pos.coords.longitude, 'Đã xác định vị trí GPS của bạn');
      },
      () => {
        applyCoords(21.0468, 105.7852, 'Sử dụng vị trí trung tâm (Hoàng Quốc Việt, Hà Nội)');
      },
      { timeout: 6000 }
    );
  },

  async renderHome() {
    const container = document.getElementById('app-content');
    const featuredVenues = this.venues.slice(0, 6);
    let homeMatches = [];
    try {
      const matchRes = await api.request('/matches?status=OPEN');
      this.matches = (matchRes && matchRes.matches) ? matchRes.matches : [];
      homeMatches = this.matches.slice(0, 3);
    } catch (e) {
      this.matches = [];
    }

    container.innerHTML = `
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-16 space-y-12">

        <!-- 1. BENTO HERO SHOWCASE (UI/UX Pro Max Style 39) -->
        <div class="bento-grid">

          <!-- Bento Tile 1 (Span 8): Main Athletic Showcase -->
          <div class="col-span-12 lg:col-span-8 sannha-hero-bg rounded-3xl p-8 sm:p-12 text-white shadow-xl flex flex-col justify-between relative overflow-hidden min-h-[380px] sm:min-h-[420px]">
            <div class="relative z-10">
              <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold bg-white/10 text-emerald-200 border border-white/15 mb-4 backdrop-blur">
                <span class="w-2 h-2 rounded-full bg-volt animate-ping"></span>
                <span>NỀN TẢNG THỂ THAO THẾ HỆ MỚI • BENTO EDITION</span>
              </div>
              
              <h1 class="font-display font-black text-3xl sm:text-5xl lg:text-6xl tracking-tight leading-[1.1]">
                Sân gần bạn.<br />Cuộc chơi <span class="text-volt font-black">chờ bạn.</span>
              </h1>
              
              <p class="mt-4 text-xs sm:text-sm text-emerald-100/90 max-w-lg leading-relaxed">
                Hệ thống đặt sân thể thao thông minh chuẩn Bento Grid: xem trước mặt sân, tra cứu giờ trống thời gian thực và giữ chỗ tức thì trong 60 giây.
              </p>

              <!-- Quick Action Buttons -->
              <div class="mt-6 flex flex-wrap items-center gap-3">
                <button onclick="app.scrollToSection('home-search-box')" class="tactile-btn tactile-btn-accent px-6 py-3 rounded-2xl text-xs font-black shadow-md">
                  <span>Tìm sân ngay</span>
                  <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg>
                </button>
                <button onclick="app.navigate('matches')" class="tactile-btn px-5 py-3 rounded-2xl text-xs font-bold bg-white/10 hover:bg-white/20 text-white border border-white/20 backdrop-blur transition">
                  ${this.getUiSvg('flame', 'w-4 h-4 text-volt')}
                  <span>Chợ kèo giao lưu</span>
                </button>
              </div>
            </div>

            <!-- Real-time Stats Chips -->
            <div class="relative z-10 mt-8 pt-6 border-t border-white/15 grid grid-cols-3 gap-4 text-xs">
              <div>
                <span class="font-display font-black text-xl sm:text-2xl text-volt block tabular-nums">100+</span>
                <span class="text-[11px] text-emerald-200/90 font-medium">Cụm sân chuẩn BWF & FIFA</span>
              </div>
              <div>
                <span class="font-display font-black text-xl sm:text-2xl text-white block tabular-nums">15.000+</span>
                <span class="text-[11px] text-emerald-200/90 font-medium">Lượt chơi mỗi tháng</span>
              </div>
              <div>
                <span class="font-display font-black text-xl sm:text-2xl text-volt block tabular-nums">100%</span>
                <span class="text-[11px] text-emerald-200/90 font-medium">Cam kết giữ sân tức thì</span>
              </div>
            </div>

            <!-- Background Decorative Tennis/Court Lines -->
            <div class="absolute -right-12 -bottom-12 w-80 h-80 rounded-full border-8 border-white/5 pointer-events-none"></div>
            <div class="absolute right-20 -top-20 w-64 h-64 rounded-full border-4 border-white/5 pointer-events-none"></div>
          </div>

          <!-- Bento Tile 2 (Span 4): Live Hot Match Widget -->
          <div class="col-span-12 lg:col-span-4 bento-card p-6 flex flex-col justify-between border-brand-100 bg-gradient-to-b from-white via-emerald-50/20 to-white">
            <div>
              <div class="flex items-center justify-between pb-3 border-b border-slate-100">
                <span class="inline-flex items-center gap-1.5 text-xs font-black text-brand-800">
                  ${this.getUiSvg('flame', 'w-4 h-4 text-orange-600')}
                  <span>KÈO NÓNG ĐANG GHÉP</span>
                </span>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700 animate-pulse">Thiếu 1</span>
              </div>

              <!-- Hot Match Info -->
              <div class="mt-4 space-y-3">
                <div class="flex items-center gap-2.5">
                  <div class="w-10 h-10 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center font-bold">
                    ${this.getSportSvg('pickleball', 'w-5 h-5')}
                  </div>
                  <div>
                    <h4 class="font-display font-extrabold text-sm text-slate-900 line-clamp-1">Giao lưu Pickleball Cầu Giấy</h4>
                    <p class="text-[11px] text-slate-400">Trình độ 2.5 - 3.5 • Đôi nam nữ</p>
                  </div>
                </div>

                <div class="p-3 rounded-2xl bg-slate-50 border border-slate-100 text-xs space-y-1.5">
                  <div class="flex justify-between text-slate-600">
                    <span>Thời gian:</span>
                    <strong class="text-slate-800 tabular-nums">18:30 - 20:30 Hôm nay</strong>
                  </div>
                  <div class="flex justify-between text-slate-600">
                    <span>Địa điểm:</span>
                    <strong class="text-brand-800">Sân Pickleball Dịch Vọng</strong>
                  </div>
                  <div class="flex justify-between text-slate-600">
                    <span>Chi phí:</span>
                    <strong class="text-slate-800">Chia đều tiền sân (~40k)</strong>
                  </div>
                </div>

                <!-- Progress Bar -->
                <div>
                  <div class="flex justify-between text-[11px] font-bold text-slate-700 mb-1">
                    <span>Đã tham gia:</span>
                    <span class="text-brand-800 tabular-nums">3 / 4 người</span>
                  </div>
                  <div class="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div class="h-full rounded-full bg-brand-600" style="width: 75%"></div>
                  </div>
                </div>
              </div>
            </div>

            <button onclick="app.navigate('matches')" class="tactile-btn tactile-btn-primary w-full py-2.5 rounded-2xl text-xs font-bold shadow-xs mt-4">
              <span>Tham gia kèo này</span>
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
            </button>
          </div>

          <!-- Bento Tile 3 (Span 4): Weather & Golden Hour Widget -->
          <div class="col-span-12 sm:col-span-6 lg:col-span-4 bento-card p-5 space-y-3">
            <div class="flex items-center justify-between">
              <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Thời tiết & Giờ vàng</span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">Hà Nội • Hôm nay</span>
            </div>
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center font-bold text-lg">
                🌤️
              </div>
              <div>
                <div class="font-display font-extrabold text-sm text-slate-900">24°C • Mát mẻ, gió nhẹ</div>
                <div class="text-[11px] text-emerald-700 font-semibold mt-0.5">Thời tiết lý tưởng cho thể thao ngoài trời</div>
              </div>
            </div>
            <div class="p-2.5 rounded-xl bg-slate-50 text-xs text-slate-600 flex items-center justify-between">
              <span>Giờ vàng cao điểm:</span>
              <strong class="text-brand-800 font-black tabular-nums">17:00 - 22:00</strong>
            </div>
          </div>

          <!-- Bento Tile 4 (Span 4): GPS Quick Distance Locator -->
          <div class="col-span-12 sm:col-span-6 lg:col-span-4 bento-card p-5 space-y-3">
            <div class="flex items-center justify-between">
              <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Tìm kiếm siêu tốc</span>
              <span class="w-2 h-2 rounded-full bg-blue-500 animate-pulse"></span>
            </div>
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center">
                ${this.getUiSvg('direction', 'w-5 h-5')}
              </div>
              <div>
                <div class="font-display font-extrabold text-sm text-slate-900">Sân gần bạn nhất</div>
                <p class="text-[11px] text-slate-500">Quét trong bán kính 3km kèm chỉ đường</p>
              </div>
            </div>
            <button onclick="app.locateUserForSearch()" class="tactile-btn w-full py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold transition">
              <span>Bật GPS tìm sân gần</span>
            </button>
          </div>

          <!-- Bento Tile 5 (Span 4): New Player Voucher Card -->
          <div class="col-span-12 lg:col-span-4 bento-card p-5 space-y-3 bg-gradient-to-br from-emerald-900 to-[#0b291a] text-white">
            <div class="flex items-center justify-between">
              <span class="text-[10px] font-bold text-limeaccent uppercase tracking-wider">Ưu đãi chào sân</span>
              <span class="px-2 py-0.5 rounded-full bg-white/10 text-limeaccent text-[10px] font-bold">Giảm 10%</span>
            </div>
            <div>
              <div class="font-display font-extrabold text-sm">Mã: CHAOBANMOI</div>
              <p class="text-[11px] text-emerald-200/90 mt-0.5">Áp dụng cho lượt đặt đầu tiên trên toàn hệ thống.</p>
            </div>
            <button onclick="app.copyToClipboard('CHAOBANMOI', 'Đã sao chép mã CHAOBANMOI')" class="tactile-btn w-full py-2 rounded-xl bg-limeaccent text-brand-950 text-xs font-black">
              <span>Sao chép mã giảm giá</span>
            </button>
          </div>

        </div>

        <!-- 2. FLOATING SEARCH BAR (Bento Glassmorphism Search Bar) -->
        <div class="-mt-8 relative z-20 max-w-5xl mx-auto bg-white p-3 sm:p-4 rounded-3xl shadow-xl border border-slate-200/80">
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-slate-800">
            <!-- 1. Từ khóa / Tên sân / Môn chơi -->
            <div class="relative px-3.5 py-2 rounded-2xl hover:bg-slate-50 border border-slate-100 transition sm:col-span-2 lg:col-span-1" id="home-search-box">
              <label class="flex items-center gap-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">
                <svg class="w-3 h-3 text-brand-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                <span>Tìm kiếm / Tên sân</span>
              </label>
              <input
                id="home-filter-search"
                type="text"
                autocomplete="off"
                placeholder="Gõ tên sân, 'pickleball'..."
                oninput="app.handleSearchAutocomplete(this.value, 'home-autocomplete-dropdown', 'home')"
                onfocus="if (this.value) app.handleSearchAutocomplete(this.value, 'home-autocomplete-dropdown', 'home')"
                onkeydown="if (event.key === 'Enter') app.handleHomeSearchSubmit()"
                class="w-full bg-transparent font-bold text-xs text-slate-800 focus:outline-none placeholder:text-slate-400"
              />
              <div id="home-autocomplete-dropdown" class="absolute left-0 right-0 top-full mt-2 z-50 hidden bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden divide-y divide-slate-100 max-h-80 overflow-y-auto"></div>
            </div>

            <!-- 2. Khu vực / Quận -->
            <div class="px-3.5 py-2 rounded-2xl hover:bg-slate-50 border border-slate-100 transition">
              <label class="flex items-center gap-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">
                ${this.getUiSvg('pin', 'w-3 h-3 text-brand-700')}
                <span>Địa điểm / Quận</span>
              </label>
              <select id="home-filter-district" class="w-full bg-transparent font-bold text-xs text-slate-800 focus:outline-none cursor-pointer">
                <option value="">Tất cả Quận (Hà Nội)</option>
                <option value="Cầu Giấy">Quận Cầu Giấy</option>
                <option value="Bắc Từ Liêm">Quận Bắc Từ Liêm</option>
                <option value="Nam Từ Liêm">Quận Nam Từ Liêm</option>
                <option value="Tây Hồ">Quận Tây Hồ</option>
                <option value="Ba Đình">Quận Ba Đình</option>
                <option value="Đống Đa">Quận Đống Đa</option>
                <option value="Thanh Xuân">Quận Thanh Xuân</option>
                <option value="Hai Bà Trưng">Quận Hai Bà Trưng</option>
                <option value="Hoàng Mai">Quận Hoàng Mai</option>
                <option value="Hà Đông">Quận Hà Đông</option>
                <option value="Long Biên">Quận Long Biên</option>
                <option value="Hoàn Kiếm">Quận Hoàn Kiếm</option>
                <option value="Gia Lâm">Huyện Gia Lâm</option>
                <option value="Hoài Đức">Huyện Hoài Đức</option>
              </select>
            </div>

            <!-- 3. Môn thể thao -->
            <div class="px-3.5 py-2 rounded-2xl hover:bg-slate-50 border border-slate-100 transition">
              <label class="flex items-center gap-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">
                <svg class="w-3 h-3 text-brand-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="m4.93 4.93 4.24 4.24"/><path d="m14.83 9.17 4.24-4.24"/><path d="m14.83 14.83 4.24 4.24"/><path d="m9.17 14.83-4.24 4.24"/></svg>
                <span>Môn thể thao</span>
              </label>
              <select id="home-filter-sport" class="w-full bg-transparent font-bold text-xs text-slate-800 focus:outline-none cursor-pointer">
                <option value="">Tất cả môn</option>
                ${this.sports.map((s) => `<option value="${s.slug}">${s.name}</option>`).join('')}
              </select>
            </div>

            <!-- 4. Ngày chơi -->
            <div class="px-3.5 py-2 rounded-2xl hover:bg-slate-50 border border-slate-100 transition">
              <label class="flex items-center gap-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">
                <svg class="w-3 h-3 text-brand-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                <span>Ngày chơi</span>
              </label>
              <input
                id="home-filter-date"
                type="date"
                value="${this.filters.date}"
                min="${new Date().toISOString().slice(0, 10)}"
                class="w-full bg-transparent font-bold text-xs text-slate-800 focus:outline-none cursor-pointer tabular-nums"
              />
            </div>

            <!-- 5. Khung giờ & Nút Tìm -->
            <div class="flex items-center gap-2">
              <div class="flex-1 px-3.5 py-2 rounded-2xl hover:bg-slate-50 border border-slate-100 transition">
                <label class="flex items-center gap-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">
                  ${this.getUiSvg('clock', 'w-3 h-3 text-brand-700')}
                  <span>Khung giờ</span>
                </label>
                <select id="home-filter-time" class="w-full bg-transparent font-bold text-xs text-slate-800 focus:outline-none cursor-pointer">
                  <option value="">Cả ngày</option>
                  <option value="morning">Sáng (06:00 - 12:00)</option>
                  <option value="afternoon">Chiều (12:00 - 17:00)</option>
                  <option value="evening" selected>Tối (17:00 - 23:00)</option>
                </select>
              </div>
              <button
                onclick="app.handleHomeSearchSubmit()"
                class="tactile-btn tactile-btn-primary h-full px-5 py-3 rounded-2xl text-xs font-black shadow-md shrink-0"
              >
                <span>Tìm sân</span>
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
              </button>
            </div>
          </div>

          <!-- Quick tags dưới search bar -->
          <div class="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <div class="flex items-center gap-2">
              <span class="font-medium text-slate-400">Gợi ý tìm nhanh:</span>
              <button onclick="app.quickFilterSearch('Pickleball', 'Cầu Giấy')" class="hover:text-brand-700 font-semibold transition">Pickleball Cầu Giấy</button>
              <span class="text-slate-300">•</span>
              <button onclick="app.quickFilterSearch('Bóng đá', 'Mỹ Đình')" class="hover:text-brand-700 font-semibold transition">Sân bóng Mỹ Đình</button>
              <span class="text-slate-300">•</span>
              <button onclick="app.quickFilterSearch('Cầu lông', 'Thanh Xuân')" class="hover:text-brand-700 font-semibold transition">Cầu lông Thanh Xuân</button>
            </div>
            <div class="hidden sm:flex items-center gap-4 text-slate-600 font-semibold">
              <span class="flex items-center gap-1">${this.getUiSvg('star', 'w-3 h-3 text-amber-500')} 4.9/5 từ 2.400+ lượt đặt</span>
              <span class="flex items-center gap-1">${this.getUiSvg('check', 'w-3 h-3 text-emerald-600')} 100% giữ chỗ thật</span>
            </div>
          </div>
        </div>

        <!-- 3. SECTION: MỖI ĐAM MÊ, MỘT SÂN CHƠI (FIGMA SPORTS SECTION) -->
        <section id="sports-section" class="pt-4">
          <div class="flex items-center justify-between mb-5">
            <div>
              <span class="text-xs font-bold text-brand-700 uppercase tracking-wider">Danh mục thể thao</span>
              <h2 class="text-xl sm:text-2xl font-extrabold text-slate-900 mt-0.5">Mỗi đam mê, một sân chơi</h2>
            </div>
            <button onclick="app.navigate('search')" class="text-xs font-bold text-brand-700 hover:underline flex items-center gap-1">
              Xem tất cả môn →
            </button>
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
            ${this.renderFigmaSportCards()}
          </div>
        </section>

        <!-- 4. SECTION: BẢN ĐỒ VỊ TRÍ CỤM SÂN & ĐỊNH VỊ (THE HOMEPAGE MAP AS REQUESTED) -->
        <section id="map-explorer-section" class="bg-white rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden">
          <div class="px-6 py-4 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center justify-between gap-4">
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center shrink-0">
                <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>
              </div>
              <div>
                <h3 class="font-display font-extrabold text-sm text-slate-900">Bản Đồ Vị Trí Các Cụm Sân Thể Thao</h3>
                <p id="map-venue-count" class="text-[11px] text-slate-500">Nhấp vào từng ghim giá trên bản đồ để xem chi tiết sân, chỉ đường hoặc đặt lịch</p>
              </div>
            </div>

            <!-- Map Controls & View Mode -->
            <div class="flex flex-wrap items-center gap-2.5">
              <button onclick="app.locateUserOnMap()" class="tactile-btn px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition flex items-center gap-1.5">
                ${this.getUiSvg('pin', 'w-3.5 h-3.5')}
                <span>Tìm sân gần tôi</span>
              </button>
              <button onclick="app.resetMapBounds()" class="tactile-btn px-3 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold transition flex items-center gap-1.5">
                <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>
                <span>Toàn cảnh</span>
              </button>
              <div class="inline-flex items-center bg-slate-100 p-1 rounded-2xl border border-slate-200/60">
                <button onclick="app.setHomeViewMode('both')" data-mode="both" class="view-mode-btn tactile-btn px-3 py-1 rounded-xl text-xs font-bold bg-[#15803d] text-white shadow-xs transition">
                  <span>Bản đồ & Danh sách</span>
                </button>
                <button onclick="app.setHomeViewMode('map')" data-mode="map" class="view-mode-btn tactile-btn px-3 py-1 rounded-xl text-xs font-semibold text-slate-600 hover:bg-white transition">
                  <span>Bản đồ lớn</span>
                </button>
                <button onclick="app.setHomeViewMode('grid')" data-mode="grid" class="view-mode-btn tactile-btn px-3 py-1 rounded-xl text-xs font-semibold text-slate-600 hover:bg-white transition">
                  <span>Danh sách</span>
                </button>
              </div>
            </div>
          </div>
          <div id="venues-leaflet-map" style="height: 460px; width: 100%; z-index: 10;"></div>
        </section>

        <!-- 5. SECTION: SÂN NỔI BẬT GẦN BẠN (FIGMA FEATURED VENUES) -->
        <section id="venue-grid-wrapper">
          <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
            <div>
              <span class="text-xs font-bold text-brand-700 uppercase tracking-wider">Được đặt nhiều</span>
              <h2 class="font-display font-extrabold text-xl sm:text-2xl text-slate-900 mt-0.5">Sân nổi bật gần bạn</h2>
              <p class="text-xs text-slate-500 mt-1">Cụm sân có lượt đặt cao, mặt sân chuẩn thi đấu và được cộng đồng đánh giá tốt nhất</p>
            </div>

            <!-- Tab pills filter nhanh -->
            <div class="flex items-center gap-1.5 p-1 bg-slate-100 rounded-2xl w-fit overflow-x-auto">
              <button onclick="app.filterHomeVenuesBySport('')" class="home-sport-tab tactile-btn px-3.5 py-1.5 rounded-xl text-xs font-bold bg-white text-slate-900 shadow-xs">Tất cả</button>
              <button onclick="app.filterHomeVenuesBySport('pickleball')" class="home-sport-tab tactile-btn px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1">
                ${this.getSportSvg('pickleball', 'w-3.5 h-3.5')}
                <span>Pickleball</span>
              </button>
              <button onclick="app.filterHomeVenuesBySport('cau-long')" class="home-sport-tab tactile-btn px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1">
                ${this.getSportSvg('cau-long', 'w-3.5 h-3.5')}
                <span>Cầu lông</span>
              </button>
              <button onclick="app.filterHomeVenuesBySport('bong-da-mini')" class="home-sport-tab tactile-btn px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1">
                ${this.getSportSvg('bong-da-mini', 'w-3.5 h-3.5')}
                <span>Bóng đá</span>
              </button>
              <button onclick="app.filterHomeVenuesBySport('tennis')" class="home-sport-tab tactile-btn px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1">
                ${this.getSportSvg('tennis', 'w-3.5 h-3.5')}
                <span>Tennis</span>
              </button>
              <button onclick="app.filterHomeVenuesBySport('bong-ro')" class="home-sport-tab tactile-btn px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1">
                ${this.getSportSvg('bong-ro', 'w-3.5 h-3.5')}
                <span>Bóng rổ</span>
              </button>
            </div>
          </div>

          <!-- Featured Venues Grid with Map Integration Buttons -->
          <div id="home-featured-grid" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            ${this.renderFigmaVenueCards(featuredVenues)}
          </div>

          <div class="mt-8 text-center">
            <button onclick="app.navigate('search')" class="tactile-btn px-7 py-3 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 font-extrabold text-xs shadow-xs transition">
              <span>Khám phá toàn bộ 100 cụm sân trên trang tìm kiếm</span>
              <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
            </button>
          </div>
        </section>

        <!-- 5.5. SECTION: KÈO GIAO LƯU & TÌM ĐỐI HÔM NAY -->
        <section class="bg-gradient-to-br from-emerald-50/60 via-white to-lime-50/50 rounded-3xl p-6 sm:p-8 border border-emerald-100/90 shadow-xs">
          <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
            <div>
              <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold bg-[#15803d]/10 text-[#15803d] mb-2">
                ${this.getUiSvg('flame', 'w-3.5 h-3.5 text-orange-600')}
                <span>CỘNG ĐỒNG GHÉP ĐỘI & TÌM ĐỐI THỦ</span>
              </div>
              <h2 class="font-display font-extrabold text-xl sm:text-2xl text-slate-900 tracking-tight">Kèo giao lưu đang tìm người hôm nay</h2>
              <p class="text-xs text-slate-500 mt-1">Thiếu chân Pickleball, cầu lông hoặc đội bóng mini cần đối cọ xát? Lên sân cùng anh em ngay!</p>
            </div>
            <div class="flex items-center gap-2">
              <button onclick="app.openCreateMatchModal()" class="tactile-btn tactile-btn-primary px-4 py-2.5 rounded-2xl text-xs font-bold shadow-xs">
                <span class="text-base leading-none">+</span>
                <span>Đăng kèo mới</span>
              </button>
              <button onclick="app.navigate('matches')" class="tactile-btn tactile-btn-secondary px-4 py-2.5 rounded-2xl text-xs font-bold shadow-2xs">
                <span>Xem tất cả kèo</span>
                <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
            ${this.renderMatchCards(homeMatches, true)}
          </div>
        </section>

        <!-- 6. SECTION: TỪ LÊN KÈO ĐẾN RA SÂN, CHỈ 3 BƯỚC (FIGMA HOW IT WORKS) -->
        <section id="how-it-works-section" class="bg-white rounded-3xl p-8 sm:p-12 border border-slate-200/80 shadow-xs">
          <div class="text-center max-w-xl mx-auto mb-10">
            <span class="text-xs font-bold text-brand-700 uppercase tracking-wider">Quy trình đặt sân đơn giản</span>
            <h2 class="text-2xl font-extrabold text-slate-900 mt-1">Từ lên kèo đến ra sân, chỉ 3 bước</h2>
            <p class="text-xs text-slate-500 mt-2">Không còn cảnh gọi điện từng sân hỏi còn giờ trống hay không. Mọi thứ minh bạch và sẵn sàng.</p>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div class="relative p-6 rounded-2xl bg-slate-50 border border-slate-100 flex flex-col justify-between">
              <div>
                <span class="text-3xl font-black text-brand-200 block mb-2 font-mono">01</span>
                <h3 class="text-base font-extrabold text-slate-900 mb-1.5">Tìm sân ưng ý</h3>
                <p class="text-xs text-slate-600 leading-relaxed">
                  Lọc theo môn thể thao, vị trí quận gần nhà hoặc tìm kiếm theo bản đồ GPS trực quan.
                </p>
              </div>
              <div class="mt-4 pt-3 border-t border-slate-200/60 text-[11px] font-bold text-brand-700 flex items-center gap-1.5">
                ${this.getUiSvg('check', 'w-3.5 h-3.5 text-brand-700')}
                <span>Xem trước ảnh & tiện ích</span>
              </div>
            </div>

            <div class="relative p-6 rounded-2xl bg-slate-50 border border-slate-100 flex flex-col justify-between">
              <div>
                <span class="text-3xl font-black text-brand-200 block mb-2 font-mono">02</span>
                <h3 class="text-base font-extrabold text-slate-900 mb-1.5">Chọn giờ, chốt lịch</h3>
                <p class="text-xs text-slate-600 leading-relaxed">
                  Ma trận khung giờ trống theo thời gian thực. Bấm chọn ô giờ, áp mã ưu đãi và thanh toán toàn bộ tiền sân trong ${window.SZPaymentPolicy.HOLD_MINUTES} phút giữ chỗ.
                </p>
              </div>
              <div class="mt-4 pt-3 border-t border-slate-200/60 text-[11px] font-bold text-brand-700 flex items-center gap-1.5">
                ${this.getUiSvg('check', 'w-3.5 h-3.5 text-brand-700')}
                <span>Chống trùng giờ 100%</span>
              </div>
            </div>

            <div class="relative p-6 rounded-2xl bg-slate-50 border border-slate-100 flex flex-col justify-between">
              <div>
                <span class="text-3xl font-black text-brand-200 block mb-2 font-mono">03</span>
                <h3 class="text-base font-extrabold text-slate-900 mb-1.5">Đến sân, vào cuộc</h3>
                <p class="text-xs text-slate-600 leading-relaxed">
                  Nhận mã đặt sân và chỉ đường Google Maps một chạm. Đến sân đọc mã là có sân chơi ngay.
                </p>
              </div>
              <div class="mt-4 pt-3 border-t border-slate-200/60 text-[11px] font-bold text-brand-700 flex items-center gap-1.5">
                ${this.getUiSvg('check', 'w-3.5 h-3.5 text-brand-700')}
                <span>Hỗ trợ hủy & hoàn tiền</span>
              </div>
            </div>
          </div>
        </section>

        <!-- 7. SECTION: TESTIMONIAL & PARTNER BANNER (FIGMA TESTIMONIAL) -->
        <section class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div class="lg:col-span-5 rounded-3xl overflow-hidden shadow-xs relative min-h-[260px]">
            <img
              src="https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80"
              alt="Người chơi thể thao vui vẻ"
              class="w-full h-full object-cover"
            />
            <div class="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent flex items-end p-6">
              <span class="px-3 py-1.5 rounded-full bg-white/90 backdrop-blur text-brand-900 font-extrabold text-xs flex items-center gap-1.5">
                ${this.getSportSvg('tennis', 'w-3.5 h-3.5 text-brand-700')}
                <span>15.000+ người chơi mỗi tuần</span>
              </span>
            </div>
          </div>

          <div class="lg:col-span-7 bg-white rounded-3xl p-8 sm:p-10 border border-slate-200/80 shadow-xs flex flex-col justify-between">
            <div>
              <div class="flex items-center gap-1 text-amber-400 text-sm mb-3">
                ${this.getUiSvg('star', 'w-4 h-4 text-amber-500')}
                ${this.getUiSvg('star', 'w-4 h-4 text-amber-500')}
                ${this.getUiSvg('star', 'w-4 h-4 text-amber-500')}
                ${this.getUiSvg('star', 'w-4 h-4 text-amber-500')}
                ${this.getUiSvg('star', 'w-4 h-4 text-amber-500')}
              </div>
              <blockquote class="text-lg sm:text-xl font-extrabold text-slate-900 leading-snug">
                “Không còn cảnh nhắn tin hỏi từng sân rồi chờ trả lời. Cả nhóm chọn được sân ngay gần cơ quan, biết giá trước và chốt lịch chỉ trong 1 phút.”
              </blockquote>
            </div>

            <div class="mt-6 pt-5 border-t border-slate-100 flex items-center justify-between">
              <div>
                <div class="text-xs font-extrabold text-slate-900">Văn Tuấn</div>
                <div class="text-[11px] text-slate-500">Đội trưởng CLB Pickleball Cầu Giấy</div>
              </div>
              <span class="px-3 py-1 rounded-full bg-brand-50 text-brand-700 text-xs font-bold">Người dùng đã xác thực</span>
            </div>
          </div>
        </section>

        <!-- 8. BANNER DÀNH CHO QUẢN TRỊ VIÊN -->
        <div class="sannha-hero-bg rounded-3xl p-8 sm:p-10 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-6 shadow-lg">
          <div>
            <span class="text-[10px] font-bold text-limeaccent uppercase tracking-wider">Dành cho quản trị viên</span>
            <h3 class="font-display font-extrabold text-xl sm:text-2xl tracking-tight mt-1">Lấp đầy lịch sân. Mở rộng cuộc chơi.</h3>
            <p class="text-xs text-emerald-100/90 mt-1 max-w-lg leading-relaxed">
              Tiếp cận hàng ngàn người chơi thể thao tại Hà Nội và quản lý lịch đặt trống hoàn toàn tự động.
            </p>
          </div>
          <button
            onclick="app.openAdminArea()"
            class="tactile-btn tactile-btn-accent px-6 py-3.5 rounded-2xl text-xs font-black shadow-md shrink-0"
          >
            <span>Đăng nhập quản trị</span>
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
          </button>
        </div>

        <!-- 9. SECTION: FAQ (FIGMA BẠN HỎI, SÂN NHÀ TRẢ LỜI) -->
        <section id="faq-section" class="bg-white rounded-3xl p-8 sm:p-12 border border-slate-200/80 shadow-xs">
          <div class="max-w-2xl mb-8">
            <span class="text-xs font-bold text-brand-700 uppercase tracking-wider">Giải đáp thắc mắc</span>
            <h2 class="font-display font-extrabold text-2xl text-slate-900 mt-1">Bạn hỏi, Sân Nhà trả lời.</h2>
            <p class="text-xs text-slate-500 mt-1">Những câu hỏi phổ biến nhất khi bạn đặt sân lần đầu tại Sân Nhà.</p>
          </div>

          <div class="space-y-3">
            <details class="group p-4 rounded-2xl bg-slate-50 border border-slate-200/80 cursor-pointer" open>
              <summary class="font-bold text-xs text-slate-900 flex items-center justify-between list-none">
                <span>Tôi có xem được giờ trống đúng với thực tế không?</span>
                <svg class="w-4 h-4 text-slate-400 group-open:rotate-180 transition-transform" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>
              </summary>
              <p class="text-xs text-slate-600 mt-2.5 leading-relaxed">
                Có. Lịch đặt được đồng bộ trực tiếp với hệ thống quản lý của chủ sân. Khung giờ nào hiển thị khả dụng là bạn có thể chốt lịch và thanh toán giữ sân ngay.
              </p>
            </details>

            <details class="group p-4 rounded-2xl bg-slate-50 border border-slate-200/80 cursor-pointer">
              <summary class="font-bold text-xs text-slate-900 flex items-center justify-between list-none">
                <span>Tôi có thể hủy lịch hoặc đổi giờ đặt không?</span>
                <svg class="w-4 h-4 text-slate-400 group-open:rotate-180 transition-transform" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>
              </summary>
              <p class="text-xs text-slate-600 mt-2.5 leading-relaxed">
                Có. Bạn có thể tự thao tác hủy lịch trong mục "Lịch đặt của tôi". Hủy trước giờ chơi tối thiểu ${window.SZPaymentPolicy.REFUND_MIN_HOURS} tiếng sẽ được hoàn 100% số tiền đã thanh toán; ADMIN xác nhận chuyển hoàn.
              </p>
            </details>

            <details class="group p-4 rounded-2xl bg-slate-50 border border-slate-200/80 cursor-pointer">
              <summary class="font-bold text-xs text-slate-900 flex items-center justify-between list-none">
                <span>Làm sao để biết sân nào ở gần tôi nhất?</span>
                <svg class="w-4 h-4 text-slate-400 group-open:rotate-180 transition-transform" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>
              </summary>
              <p class="text-xs text-slate-600 mt-2.5 leading-relaxed">
                Ngay tại trang chủ hoặc trang "Tìm sân", bạn bấm nút <strong>Tìm sân gần tôi</strong>, hệ thống sẽ tự tính khoảng cách đường chim bay và sắp xếp các cụm sân từ gần đến xa kèm chỉ đường Google Maps.
              </p>
            </details>
          </div>
        </section>

      </div>
    `;

    // Tự động khởi tạo bản đồ trang chủ ngay khi render
    setTimeout(() => {
      this.initOrUpdateHomeMap();
    }, 100);
  },

  renderHomeFeaturedGrid() {
    const grid = document.getElementById('home-featured-grid');
    if (grid) {
      grid.innerHTML = this.renderFigmaVenueCards(this.venues.slice(0, 6));
    }
  },

  renderFigmaSportCards() {
    return this.sports
      .map((s) => {
        const isSelected = this.filters.sport === s.slug;
        const iconSvg = this.getSportSvg(s.slug, isSelected ? 'w-5 h-5 text-limeaccent' : 'w-5 h-5 text-brand-700');
        const venueCount = s._count?.venues || this.venues.filter((v) => v.sportId === s.id).length || 0;

        return `
          <button
            onclick="app.selectSportAndSearch('${s.slug}')"
            class="tactile-btn p-4 rounded-2xl border text-left transition flex items-center gap-3.5 group ${
              isSelected
                ? 'bg-[#0f3d26] text-white border-[#0f3d26] shadow-md ring-2 ring-limeaccent/30'
                : 'bg-white text-slate-800 border-slate-200/90 hover:border-brand-400 hover:bg-brand-50/30 shadow-xs'
            }"
          >
            <div class="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${
              isSelected ? 'bg-white/10' : 'bg-brand-50 text-brand-700 group-hover:bg-brand-100'
            }">
              ${iconSvg}
            </div>
            <div>
              <div class="font-extrabold text-xs leading-snug">${s.name}</div>
              <div class="text-[10px] ${isSelected ? 'text-emerald-200' : 'text-slate-400'} mt-0.5 tabular-nums">
                ${venueCount} cụm sân hoạt động
              </div>
            </div>
          </button>
        `;
      })
      .join('');
  },

  renderFigmaVenueCards(venuesList) {
    if (!venuesList || venuesList.length === 0) {
      return `
        <div class="col-span-full bg-white p-12 rounded-3xl border border-slate-200 text-center text-xs text-slate-400 space-y-2">
          <svg class="w-8 h-8 text-slate-300 mx-auto" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <p class="font-bold text-slate-600">Không tìm thấy cụm sân nào phù hợp</p>
          <p class="text-[11px] text-slate-400">Hãy thử đổi môn thể thao hoặc chọn khu vực quận khác.</p>
        </div>
      `;
    }

    return venuesList
      .map((v) => {
        const coverImg = this.getVenueImages(v).cover;
        const minPrice = this.getVenueMinHourlyPrice(v);
        const { lat, lng } = this.getVenueCoordinates(v);
        const gmapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

        return `
        <div class="venue-card bg-white rounded-3xl border border-slate-200/90 overflow-hidden flex flex-col shadow-xs group">
          <!-- Image Header -->
          <div class="relative h-48 bg-slate-200 overflow-hidden cursor-pointer" onclick="app.navigate('venue-detail', '${v.slug}')">
            <img src="${coverImg}" onerror="this.onerror=null;this.src='/images/venues/venue-1.svg'" alt="${v.name}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
            <div class="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-80"></div>
            
            <div class="absolute top-3 left-3 px-3 py-1 rounded-full text-[11px] font-bold bg-black/60 text-white backdrop-blur flex items-center gap-1.5 border border-white/10">
              ${this.getSportSvg(v.sport?.slug, 'w-3 h-3 text-limeaccent')}
              <span>${v.sport?.name || 'Thể thao'}</span>
            </div>
            
            <div class="absolute top-3 right-3 px-2.5 py-1 rounded-full text-[11px] font-black bg-white text-slate-900 flex items-center gap-1 shadow-xs">
              ${this.getUiSvg('star', 'w-3.5 h-3.5 text-amber-500')}
              <span class="tabular-nums">${Number(v.ratingAvg || 4.9).toFixed(1)}</span>
            </div>
            
            ${
              v._distanceKm != null
                ? `<div class="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg text-[10px] font-black bg-emerald-600 text-white shadow-xs flex items-center gap-1">
                    ${this.getUiSvg('pin', 'w-3 h-3')}
                    <span class="tabular-nums">Cách ${v._distanceKm.toFixed(1)} km</span>
                  </div>`
                : `<div class="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-black/50 text-white backdrop-blur flex items-center gap-1">
                    <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                    <span>Đang mở cửa</span>
                  </div>`
            }
          </div>

          <!-- Card Body -->
          <div class="p-5 flex-1 flex flex-col justify-between space-y-4">
            <div>
              <div class="text-[11px] font-bold text-brand-700 uppercase tracking-wider mb-1 flex items-center gap-1">
                ${this.getUiSvg('pin', 'w-3.5 h-3.5')}
                <span>Quận ${v.district}, ${v.city}</span>
              </div>
              
              <h3
                onclick="app.navigate('venue-detail', '${v.slug}')"
                class="font-display font-extrabold text-base text-slate-900 hover:text-brand-700 cursor-pointer line-clamp-1 transition"
              >
                ${v.name}
              </h3>
              
              <p class="text-xs text-slate-500 mt-1 line-clamp-1">${v.address}</p>

              <!-- Map and Navigation Action Buttons -->
              <div class="flex items-center gap-2 mt-3">
                <button
                  onclick="app.focusVenueOnMap(${v.id})"
                  class="tactile-btn px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#15803d] border border-emerald-200/80 text-[11px] font-bold transition flex items-center gap-1.5"
                >
                  <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>
                  <span>Chỉ sân trên Map</span>
                </button>
                <a
                  href="${gmapsUrl}"
                  target="_blank"
                  rel="noopener"
                  class="tactile-btn px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold transition flex items-center gap-1"
                >
                  ${this.getUiSvg('direction', 'w-3.5 h-3.5 text-slate-600')}
                  <span>Google Maps</span>
                </a>
              </div>

              <!-- Quick Time Slot Preview Pills -->
              <div class="mt-3.5 pt-3 border-t border-slate-100">
                <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">Giờ trống hôm nay</span>
                <div class="flex items-center gap-1.5 text-[11px]">
                  <span class="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-800 font-bold border border-emerald-100 tabular-nums">17:00</span>
                  <span class="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-800 font-bold border border-emerald-100 tabular-nums">18:00</span>
                  <span class="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-800 font-bold border border-emerald-100 tabular-nums">19:30</span>
                  <span class="text-[10px] text-slate-400 font-medium">+5 khung</span>
                </div>
              </div>
            </div>

            <!-- Price & Action -->
            <div class="pt-3 border-t border-slate-100 flex items-center justify-between">
              <div>
                <span class="text-[10px] text-slate-400 block font-medium">Giá chỉ từ</span>
                <span class="font-display font-black text-base text-brand-800">${this.formatHourlyPrice(minPrice)}</span>
              </div>
              <button
                onclick="app.navigate('venue-detail', '${v.slug}')"
                class="tactile-btn tactile-btn-primary px-4 py-2 rounded-xl text-xs font-black shadow-xs"
              >
                <span>Đặt sân</span>
                <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
              </button>
            </div>
          </div>
        </div>
      `;
      })
      .join('');
  },

  filterHomeVenuesBySport(slug) {
    document.querySelectorAll('.home-sport-tab').forEach((btn) => {
      const text = btn.textContent.trim().toLowerCase();
      const match = (slug === '' && text === 'tất cả') || (slug && text.includes(slug.replace(/-/g, ' ').toLowerCase()));
      if (match) {
        btn.className = 'home-sport-tab tactile-btn px-3.5 py-1.5 rounded-xl text-xs font-bold bg-white text-slate-900 shadow-xs flex items-center gap-1';
      } else {
        btn.className = 'home-sport-tab tactile-btn px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1';
      }
    });

    const filtered = slug ? this.venues.filter((v) => v.sport?.slug === slug) : this.venues;
    const grid = document.getElementById('home-featured-grid');
    if (grid) {
      grid.innerHTML = this.renderFigmaVenueCards(filtered.slice(0, 6));
    }
  },

  handleHomeSearchSubmit() {
    this.closeAllSuggestions();
    this.searchCurrentPage = 1;
    this.filters.search = document.getElementById('home-filter-search')?.value.trim() || '';
    this.filters.district = document.getElementById('home-filter-district')?.value || '';
    this.filters.sport = document.getElementById('home-filter-sport')?.value || '';
    this.filters.date = document.getElementById('home-filter-date')?.value || this.filters.date;
    this.filters.timeRange = document.getElementById('home-filter-time')?.value || '';
    if (this.filters.date) {
      this.bookingDraft.date = this.filters.date;
    }
    this.navigate('search');
  },

  quickFilterSearch(sportKeyword, district) {
    this.searchCurrentPage = 1;
    const s = this.sports.find((sp) => sp.name.toLowerCase().includes(sportKeyword.toLowerCase()));
    if (s) this.filters.sport = s.slug;
    this.filters.district = district;
    this.navigate('search');
  },
  // =========================================================================
  // 2. KẾT QUẢ TÌM SÂN — FIGMA "SÂN NHÀ · KẾT QUẢ TÌM SÂN"
  // =========================================================================
  async renderSearchPage() {
    const container = document.getElementById('app-content');

    // Lọc danh sách sân hiện tại theo filters
    let list = [...this.venues];
    if (this.filters.search) {
      const q = this.filters.search.toLowerCase();
      list = list.filter((v) => v.name.toLowerCase().includes(q) || v.address.toLowerCase().includes(q));
    }
    if (this.filters.sport) {
      list = list.filter((v) => v.sport?.slug === this.filters.sport);
    }
    if (this.filters.district) {
      list = list.filter((v) => v.district.toLowerCase().includes(this.filters.district.toLowerCase()));
    }
    if (this.filters.courtType) {
      list = list.filter((v) => (v.courts || []).some((c) => c.courtType.includes(this.filters.courtType)));
    }
    if (this.filters.facilities && this.filters.facilities.length > 0) {
      list = list.filter((v) => {
        const vFacNames = (v.venueFacilities || [])
          .map((vf) => (vf.facility?.name || '').toLowerCase())
          .join(' ');
        const vFacIds = v.facilityIds || (v.venueFacilities || []).map((vf) => Number(vf.facilityId || vf.facility?.id));
        return this.filters.facilities.every((fid) => {
          if (vFacIds.includes(Number(fid))) return true;
          if (fid === 1 && vFacNames.includes('đèn')) return true;
          if (fid === 2 && vFacNames.includes('wifi')) return true;
          if (fid === 3 && vFacNames.includes('ô tô')) return true;
          if (fid === 5 && vFacNames.includes('thay đồ')) return true;
          return false;
        });
      });
    }
    if (this.filters.spaceType === 'covered') {
      list = list.filter((v) => (v.courts || []).some((c) => Boolean(c.isCovered)));
    } else if (this.filters.spaceType === 'outdoor') {
      list = list.filter((v) => (v.courts || []).some((c) => !c.isCovered));
    }
    if (this.filters.timeRange) {
      list = list.filter((v) => {
        const openH = parseInt((v.openTime || '06:00').split(':')[0], 10);
        const closeH = parseInt((v.closeTime || '23:00').split(':')[0], 10);
        if (this.filters.timeRange === 'morning') return openH <= 11;
        if (this.filters.timeRange === 'afternoon') return openH <= 17 && closeH >= 14;
        if (this.filters.timeRange === 'evening') return closeH >= 18;
        return true;
      });
    }

    // Áp dụng sắp xếp theo sortBy
    if (this.filters.sortBy === 'price-asc') {
      list.sort((a, b) => {
        const pa = this.getVenueMinHourlyPrice(a);
        const pb = this.getVenueMinHourlyPrice(b);
        return (pa === null ? Infinity : pa) - (pb === null ? Infinity : pb);
      });
    } else if (this.filters.sortBy === 'rating-desc') {
      list.sort((a, b) => (b.ratingAvg || 0) - (a.ratingAvg || 0));
    } else if (this.filters.sortBy === 'distance') {
      list.sort((a, b) => {
        const ca = this.getVenueCoordinates(a);
        const cb = this.getVenueCoordinates(b);
        const da = a._dist ?? this.calcDistanceKm(21.0285, 105.8048, ca.lat, ca.lng);
        const db = b._dist ?? this.calcDistanceKm(21.0285, 105.8048, cb.lat, cb.lng);
        return da - db;
      });
    }

    // Phân trang 5 sân 1 trang
    const totalVenues = list.length;
    const pageSize = this.searchPageSize || 5;
    const totalPages = Math.max(1, Math.ceil(totalVenues / pageSize));
    if (this.searchCurrentPage > totalPages) {
      this.searchCurrentPage = 1;
    }
    if (this.searchCurrentPage < 1) {
      this.searchCurrentPage = 1;
    }
    const startIndex = (this.searchCurrentPage - 1) * pageSize;
    const endIndex = Math.min(startIndex + pageSize, totalVenues);
    const pageList = list.slice(startIndex, endIndex);

    container.innerHTML = `
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">

        <!-- Breadcrumbs -->
        <div class="flex items-center gap-2 text-xs text-slate-500">
          <a href="#" onclick="app.navigate('home'); return false;" class="hover:text-brand-700">Trang chủ</a>
          <span>/</span>
          <span class="text-slate-800 font-bold">Tìm sân</span>
          ${this.filters.district ? `<span>/</span><span class="text-brand-700 font-bold">Quận ${this.filters.district}</span>` : ''}
        </div>

        <!-- Top Inline Search Bar (Figma Compact Search) -->
        <div class="bg-white p-3 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-wrap items-center justify-between gap-3 text-xs">
          <div class="flex flex-wrap items-center gap-3 flex-1">
            <div class="relative flex-1 min-w-[200px]" id="search-page-box">
              <div class="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-100 w-full">
                <span class="text-slate-400">🔍</span>
                <input
                  id="search-input-text"
                  type="text"
                  autocomplete="off"
                  value="${this.filters.search}"
                  placeholder="Gõ 'p', 'pick', tên sân, quận..."
                  oninput="app.handleSearchAutocomplete(this.value, 'search-page-autocomplete-dropdown', 'search')"
                  onfocus="if (this.value) app.handleSearchAutocomplete(this.value, 'search-page-autocomplete-dropdown', 'search')"
                  onkeydown="if (event.key === 'Enter') app.handleSearchPageFilterSubmit()"
                  class="w-full bg-transparent font-semibold text-xs focus:outline-none"
                />
              </div>
              <div id="search-page-autocomplete-dropdown" class="absolute left-0 right-0 top-full mt-2 z-50 hidden bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden divide-y divide-slate-100 max-h-80 overflow-y-auto"></div>
            </div>

            <select id="search-select-sport" class="px-3 py-2 rounded-xl bg-slate-50 border border-slate-100 font-semibold text-xs focus:outline-none">
              <option value="">Tất cả môn</option>
              ${this.sports.map((s) => `<option value="${s.slug}" ${this.filters.sport === s.slug ? 'selected' : ''}>${s.name}</option>`).join('')}
            </select>

            <select id="search-select-district" class="px-3 py-2 rounded-xl bg-slate-50 border border-slate-100 font-semibold text-xs focus:outline-none">
              <option value="">Tất cả Quận (Hà Nội)</option>
              <option value="Cầu Giấy" ${this.filters.district === 'Cầu Giấy' ? 'selected' : ''}>Quận Cầu Giấy</option>
              <option value="Bắc Từ Liêm" ${this.filters.district === 'Bắc Từ Liêm' ? 'selected' : ''}>Quận Bắc Từ Liêm</option>
              <option value="Nam Từ Liêm" ${this.filters.district === 'Nam Từ Liêm' ? 'selected' : ''}>Quận Nam Từ Liêm</option>
              <option value="Tây Hồ" ${this.filters.district === 'Tây Hồ' ? 'selected' : ''}>Quận Tây Hồ</option>
              <option value="Ba Đình" ${this.filters.district === 'Ba Đình' ? 'selected' : ''}>Quận Ba Đình</option>
              <option value="Đống Đa" ${this.filters.district === 'Đống Đa' ? 'selected' : ''}>Quận Đống Đa</option>
              <option value="Thanh Xuân" ${this.filters.district === 'Thanh Xuân' ? 'selected' : ''}>Quận Thanh Xuân</option>
              <option value="Hai Bà Trưng" ${this.filters.district === 'Hai Bà Trưng' ? 'selected' : ''}>Quận Hai Bà Trưng</option>
              <option value="Hoàng Mai" ${this.filters.district === 'Hoàng Mai' ? 'selected' : ''}>Quận Hoàng Mai</option>
              <option value="Hà Đông" ${this.filters.district === 'Hà Đông' ? 'selected' : ''}>Quận Hà Đông</option>
              <option value="Long Biên" ${this.filters.district === 'Long Biên' ? 'selected' : ''}>Quận Long Biên</option>
              <option value="Hoàn Kiếm" ${this.filters.district === 'Hoàn Kiếm' ? 'selected' : ''}>Quận Hoàn Kiếm</option>
              <option value="Gia Lâm" ${this.filters.district === 'Gia Lâm' ? 'selected' : ''}>Huyện Gia Lâm</option>
              <option value="Hoài Đức" ${this.filters.district === 'Hoài Đức' ? 'selected' : ''}>Huyện Hoài Đức</option>
            </select>

            <input
              id="search-select-date"
              type="date"
              value="${this.filters.date}"
              onchange="app.filters.date = this.value; app.bookingDraft.date = this.value;"
              class="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-100 font-semibold text-xs focus:outline-none"
              title="Ngày đặt sân"
            />

            <select id="search-select-time" onchange="app.filters.timeRange = this.value; app.renderSearchPage();" class="px-3 py-2 rounded-xl bg-slate-50 border border-slate-100 font-semibold text-xs focus:outline-none">
              <option value="" ${!this.filters.timeRange ? 'selected' : ''}>Mọi khung giờ</option>
              <option value="morning" ${this.filters.timeRange === 'morning' ? 'selected' : ''}>Ca sáng (06h - 11h)</option>
              <option value="afternoon" ${this.filters.timeRange === 'afternoon' ? 'selected' : ''}>Ca chiều (14h - 17h)</option>
              <option value="evening" ${this.filters.timeRange === 'evening' ? 'selected' : ''}>Giờ vàng tối (17h - 22h)</option>
            </select>
          </div>

          <div class="flex items-center gap-2">
            <button
              onclick="app.handleSearchPageFilterSubmit()"
              class="px-5 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs shadow-xs"
            >
              Tìm kiếm
            </button>
            <button
              onclick="app.locateUserForSearch()"
              class="px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-xs border border-blue-200"
            >
              📍 Gần tôi
            </button>
          </div>
        </div>

        <!-- Title & Count -->
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h1 class="text-2xl font-black text-slate-900">Tìm sân đúng ý, lên kèo ngay</h1>
            <p class="text-xs text-slate-500 mt-0.5">Tìm thấy <strong class="text-brand-800 font-extrabold">${list.length} cụm sân</strong> khả dụng theo tiêu chí của bạn</p>
          </div>
          <div class="flex items-center gap-2 text-xs">
            <span class="text-slate-400">Sắp xếp:</span>
            <select onchange="app.sortSearchResults(this.value)" class="bg-white px-3 py-1.5 rounded-xl border border-slate-200 font-bold text-slate-800 focus:outline-none">
              <option value="recommended" ${this.filters.sortBy === 'recommended' ? 'selected' : ''}>Gợi ý tốt nhất</option>
              <option value="price-asc" ${this.filters.sortBy === 'price-asc' ? 'selected' : ''}>Giá thấp đến cao</option>
              <option value="rating-desc" ${this.filters.sortBy === 'rating-desc' ? 'selected' : ''}>Đánh giá cao nhất</option>
              <option value="distance" ${this.filters.sortBy === 'distance' ? 'selected' : ''}>Khoảng cách gần nhất</option>
            </select>
          </div>
        </div>

        <!-- 2-COLUMN FULL-WIDTH LAYOUT: LEFT = SIDEBAR FILTERS (col-span-3), RIGHT = WIDE VENUE LIST (col-span-9) -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

          <!-- Sidebar Bộ Lọc (lg:col-span-3) -->
          <div class="lg:col-span-3 bg-white rounded-3xl p-5 border border-slate-200/90 shadow-2xs space-y-5 text-xs lg:sticky lg:top-20">
            <div class="flex items-center justify-between pb-3 border-b border-slate-100">
              <span class="font-extrabold text-slate-900 text-sm">Bộ lọc</span>
              <button onclick="app.resetFilters()" class="text-slate-400 hover:text-brand-700 text-[11px] font-semibold">Đặt lại</button>
            </div>

            <!-- Loại sân -->
            <div>
              <label class="block font-bold text-slate-700 mb-2">Loại mặt sân</label>
              <div class="space-y-1.5 text-slate-600">
                <label class="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="court_type" value="" ${!this.filters.courtType ? 'checked' : ''} onchange="app.setCourtTypeFilter('')" class="text-brand-700" />
                  <span>Tất cả loại sân</span>
                </label>
                <label class="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="court_type" value="Cushion" ${this.filters.courtType === 'Cushion' ? 'checked' : ''} onchange="app.setCourtTypeFilter('Cushion')" class="text-brand-700" />
                  <span>Thảm Cushion chuyên dụng</span>
                </label>
                <label class="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="court_type" value="Taraflex" ${this.filters.courtType === 'Taraflex' ? 'checked' : ''} onchange="app.setCourtTypeFilter('Taraflex')" class="text-brand-700" />
                  <span>Thảm Taraflex (Cầu lông)</span>
                </label>
                <label class="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="court_type" value="nhân tạo" ${this.filters.courtType === 'nhân tạo' ? 'checked' : ''} onchange="app.setCourtTypeFilter('nhân tạo')" class="text-brand-700" />
                  <span>Cỏ nhân tạo (Bóng đá)</span>
                </label>
                <label class="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="court_type" value="Acrylic" ${this.filters.courtType === 'Acrylic' ? 'checked' : ''} onchange="app.setCourtTypeFilter('Acrylic')" class="text-brand-700" />
                  <span>Mặt sơn Acrylic</span>
                </label>
              </div>
            </div>

            <!-- Tiện ích -->
            <div class="pt-3 border-t border-slate-100">
              <label class="block font-bold text-slate-700 mb-2">Tiện ích cụm sân</label>
              <div class="space-y-1.5 text-slate-600">
                <label class="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" ${(this.filters.facilities || []).includes(1) ? 'checked' : ''} onchange="app.toggleFacilityFilter(1)" class="rounded text-brand-700" />
                  <span>Đèn chiếu sáng ban đêm</span>
                </label>
                <label class="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" ${(this.filters.facilities || []).includes(3) ? 'checked' : ''} onchange="app.toggleFacilityFilter(3)" class="rounded text-brand-700" />
                  <span>Bãi đỗ ô tô rộng rãi</span>
                </label>
                <label class="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" ${(this.filters.facilities || []).includes(5) ? 'checked' : ''} onchange="app.toggleFacilityFilter(5)" class="rounded text-brand-700" />
                  <span>Phòng thay đồ & tắm</span>
                </label>
                <label class="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" ${(this.filters.facilities || []).includes(2) ? 'checked' : ''} onchange="app.toggleFacilityFilter(2)" class="rounded text-brand-700" />
                  <span>Wifi tốc độ cao</span>
                </label>
              </div>
            </div>

            <!-- Mái che -->
            <div class="pt-3 border-t border-slate-100">
              <label class="block font-bold text-slate-700 mb-2">Không gian sân</label>
              <div class="space-y-1.5 text-slate-600">
                <label class="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="space_type" value="all" ${(!this.filters.spaceType || this.filters.spaceType === 'all') ? 'checked' : ''} onchange="app.setSpaceTypeFilter('all')" class="text-brand-700" />
                  <span>Tất cả không gian</span>
                </label>
                <label class="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="space_type" value="covered" ${this.filters.spaceType === 'covered' ? 'checked' : ''} onchange="app.setSpaceTypeFilter('covered')" class="text-brand-700" />
                  <span>Có mái che trong nhà</span>
                </label>
                <label class="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="space_type" value="outdoor" ${this.filters.spaceType === 'outdoor' ? 'checked' : ''} onchange="app.setSpaceTypeFilter('outdoor')" class="text-brand-700" />
                  <span>Sân ngoài trời thoáng gió</span>
                </label>
              </div>
            </div>
          </div>

          <!-- Danh Sách Thẻ Sân Kéo Dài Ngang Toàn Khung (lg:col-span-9) -->
          <div class="lg:col-span-9 space-y-4" id="search-results-container">
            <div id="search-results-top"></div>
            ${this.renderSearchVenueHorizontalCards(pageList)}
            ${this.renderSearchPagination(totalVenues, totalPages, this.searchCurrentPage, totalVenues === 0 ? 0 : startIndex + 1, endIndex)}
          </div>

        </div>

      </div>
    `;
  },

  renderSearchVenueHorizontalCards(venuesList) {
    if (venuesList.length === 0) {
      return `
        <div class="bg-white p-12 rounded-3xl border border-slate-200 text-center space-y-2">
          <svg class="w-10 h-10 text-slate-300 mx-auto" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><path d="M16 16s-1.5-2-4-2-4 2-4 2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>
          <h4 class="font-extrabold text-slate-800 text-base">Không tìm thấy sân phù hợp</h4>
          <p class="text-xs text-slate-500">Vui lòng thử chọn lại khu vực quận hoặc môn thể thao khác.</p>
        </div>
      `;
    }

    return venuesList
      .map((v) => {
        const coverImg = this.getVenueImages(v).cover;
        const minPrice = this.getVenueMinHourlyPrice(v);
        const courtCount = (v.courts || []).length;
        const { lat, lng } = this.getVenueCoordinates(v);
        const gmapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
        const facilityBadges = (v.venueFacilities || [])
          .slice(0, 3)
          .map(
            (vf) => `
            <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-medium">
              ${this.getUiSvg('check', 'w-3 h-3 text-brand-700')}
              <span>${vf.facility?.name || 'Tiện ích'}</span>
            </span>
          `
          )
          .join('');

        return `
        <div class="bento-card-interactive bg-white rounded-3xl border border-slate-200/90 overflow-hidden p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row gap-5">
          <!-- Thumbnail -->
          <div class="relative w-full sm:w-64 h-44 bg-slate-200 rounded-2xl overflow-hidden shrink-0 cursor-pointer group" onclick="app.navigate('venue-detail', '${v.slug}')">
            <img src="${coverImg}" onerror="this.onerror=null;this.src='/images/venues/venue-1.svg'" alt="${v.name}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
            <div class="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-80"></div>
            
            <div class="absolute top-2.5 left-2.5 px-3 py-1 rounded-full text-[11px] font-bold bg-black/60 text-white backdrop-blur flex items-center gap-1.5 border border-white/10">
              ${this.getSportSvg(v.sport?.slug, 'w-3 h-3 text-limeaccent')}
              <span>${v.sport?.name || 'Thể thao'}</span>
            </div>
            
            ${
              v._dist != null
                ? `<div class="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-lg text-[10px] font-black bg-emerald-600 text-white shadow-xs flex items-center gap-1">
                    ${this.getUiSvg('pin', 'w-3 h-3')}
                    <span class="tabular-nums">Cách ${v._dist.toFixed(1)} km</span>
                  </div>`
                : `<div class="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-black/50 text-white backdrop-blur flex items-center gap-1">
                    <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                    <span>Đang mở</span>
                  </div>`
            }
          </div>

          <!-- Body -->
          <div class="flex-1 flex flex-col justify-between text-xs space-y-3">
            <div>
              <div class="flex items-center justify-between gap-2 mb-1.5">
                <span class="text-[11px] font-bold text-brand-700 uppercase tracking-wide flex items-center gap-1">
                  ${this.getUiSvg('pin', 'w-3 h-3')}
                  <span>Quận ${v.district}, ${v.city || 'Hà Nội'} • ${v.openTime || '06:00'} - ${v.closeTime || '23:00'}</span>
                </span>
                <span class="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 font-extrabold text-amber-800 flex items-center gap-1">
                  ${this.getUiSvg('star', 'w-3 h-3 text-amber-500')}
                  <span class="tabular-nums">${Number(v.ratingAvg || 4.9).toFixed(1)}</span>
                  <span class="text-slate-400 font-normal">(${v.reviewCount || 24})</span>
                </span>
              </div>

              <h3
                onclick="app.navigate('venue-detail', '${v.slug}')"
                class="font-display font-extrabold text-base sm:text-lg text-slate-900 hover:text-brand-700 cursor-pointer line-clamp-1 transition"
              >
                ${v.name}
              </h3>
              
              <p class="text-xs text-slate-500 line-clamp-1 mt-1">${v.address}</p>

              <!-- Facility Badges & Quick Slot Times -->
              <div class="mt-3 flex items-center gap-2 flex-wrap">
                ${facilityBadges}
              </div>

              <div class="mt-2.5 flex items-center gap-1.5 flex-wrap">
                <span class="text-[11px] text-slate-400 font-semibold mr-1">Giờ trống hôm nay:</span>
                <span class="text-[11px] text-emerald-800 font-bold bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded-lg tabular-nums">17:00</span>
                <span class="text-[11px] text-emerald-800 font-bold bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded-lg tabular-nums">18:00</span>
                <span class="text-[11px] text-emerald-800 font-bold bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded-lg tabular-nums">19:30</span>
                <span class="text-[11px] text-slate-400 font-medium ml-1">• Quy mô ${courtCount} sân con</span>
              </div>
            </div>

            <!-- Price & Button -->
            <div class="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-baseline gap-1.5">
                <span class="text-xs text-slate-400">Giá thuê từ:</span>
                <span class="font-display font-black text-base sm:text-lg text-brand-800">${this.formatHourlyPrice(minPrice)}</span>
              </div>
              <div class="flex items-center gap-2">
                <a
                  href="${gmapsUrl}"
                  target="_blank"
                  rel="noopener"
                  class="tactile-btn tactile-btn-secondary px-3.5 py-2 rounded-xl text-xs font-bold"
                >
                  ${this.getUiSvg('direction', 'w-3.5 h-3.5 text-slate-600')}
                  <span>Google Maps</span>
                </a>
                <button
                  onclick="app.navigate('venue-detail', '${v.slug}')"
                  class="tactile-btn tactile-btn-primary px-5 py-2 rounded-xl text-xs font-black shadow-xs"
                >
                  <span>Xem chi tiết & Đặt sân</span>
                  <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
                </button>
              </div>
            </div>
          </div>
        </div>
      `;
      })
      .join('');
  },

  renderSearchPagination(total, totalPages, currentPage, startItem, endItem) {
    if (total <= 0) return '';

    let pages = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      if (currentPage <= 3) {
        pages = [1, 2, 3, 4, '...', totalPages];
      } else if (currentPage >= totalPages - 2) {
        pages = [1, '...', totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
      } else {
        pages = [1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages];
      }
    }

    const pageButtons = pages.map((p) => {
      if (p === '...') {
        return `<span class="w-8 h-8 flex items-center justify-center text-slate-400 font-bold text-xs select-none">...</span>`;
      }
      if (p === currentPage) {
        return `<button class="w-8 h-8 rounded-xl bg-[#0f3d26] text-white font-extrabold text-xs flex items-center justify-center shadow-xs">${p}</button>`;
      }
      return `<button onclick="app.changeSearchPage(${p})" class="w-8 h-8 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 hover:border-slate-300 font-bold text-xs flex items-center justify-center transition">${p}</button>`;
    }).join('');

    const prevDisabled = currentPage === 1;
    const nextDisabled = currentPage === totalPages;

    return `
      <div class="pt-6 pb-2 flex flex-col md:flex-row items-center justify-between gap-4 border-t border-slate-200/80 text-xs mt-6">
        <div class="flex flex-wrap items-center gap-3">
          <span class="text-slate-500 font-medium">
            Hiển thị <strong class="text-slate-900 font-extrabold">${startItem} - ${endItem}</strong> trong tổng số <strong class="text-[#0f3d26] font-extrabold">${total}</strong> cụm sân
          </span>
          <div class="flex items-center gap-1.5 pl-3 border-l border-slate-200">
            <span class="text-slate-400 text-[11px] font-medium">Mỗi trang:</span>
            <select onchange="app.changeSearchPageSize(this.value)" class="bg-white border border-slate-200 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-700 focus:outline-none cursor-pointer hover:border-brand-300 transition">
              <option value="5" ${this.searchPageSize === 5 ? 'selected' : ''}>5 sân / trang</option>
              <option value="10" ${this.searchPageSize === 10 ? 'selected' : ''}>10 sân / trang</option>
              <option value="20" ${this.searchPageSize === 20 ? 'selected' : ''}>20 sân / trang</option>
              <option value="1000" ${this.searchPageSize >= 1000 ? 'selected' : ''}>Xem tất cả (${total} sân)</option>
            </select>
          </div>
        </div>

        ${totalPages > 1 ? `
        <div class="flex items-center gap-1.5 select-none">
          <!-- Nút Trang trước -->
          <button
            onclick="app.changeSearchPage(${currentPage - 1})"
            ${prevDisabled ? 'disabled class="w-8 h-8 rounded-xl border border-slate-200 text-slate-300 cursor-not-allowed flex items-center justify-center font-bold text-xs"' : 'class="w-8 h-8 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 hover:border-slate-300 flex items-center justify-center font-bold text-xs transition" title="Trang trước"'}
          >
            ‹
          </button>

          <!-- Các nút số trang -->
          ${pageButtons}

          <!-- Nút Trang sau -->
          <button
            onclick="app.changeSearchPage(${currentPage + 1})"
            ${nextDisabled ? 'disabled class="w-8 h-8 rounded-xl border border-slate-200 text-slate-300 cursor-not-allowed flex items-center justify-center font-bold text-xs"' : 'class="w-8 h-8 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 hover:border-slate-300 flex items-center justify-center font-bold text-xs transition" title="Trang sau"'}
          >
            ›
          </button>
        </div>` : ''}
      </div>
    `;
  },

  changeSearchPage(page) {
    if (page < 1) return;
    this.searchCurrentPage = page;
    this.renderSearchPage();
    const target = document.getElementById('search-results-top');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  },

  changeSearchPageSize(size) {
    this.searchPageSize = parseInt(size, 10);
    this.searchCurrentPage = 1;
    this.renderSearchPage();
  },

  locateUserForSearch() {
    this.toast('Đang xác định vị trí GPS của bạn...', 'info');
    navigator.geolocation?.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        this.venues.forEach((v) => {
          const c = this.getVenueCoordinates(v);
          v._dist = this.calcDistanceKm(latitude, longitude, c.lat, c.lng);
        });
        this.venues.sort((a, b) => (a._dist || 999) - (b._dist || 999));
        this.renderSearchPage();
        this.toast('Đã sắp xếp các cụm sân gần bạn nhất!');
      },
      () => {
        this.toast('Không thể lấy vị trí GPS, dùng vị trí trung tâm Hà Nội', 'info');
      }
    );
  },

  handleSearchPageFilterSubmit() {
    this.closeAllSuggestions();
    this.searchCurrentPage = 1;
    this.filters.search = document.getElementById('search-input-text')?.value.trim() || '';
    this.filters.sport = document.getElementById('search-select-sport')?.value || '';
    this.filters.district = document.getElementById('search-select-district')?.value || '';
    const dateVal = document.getElementById('search-select-date')?.value;
    if (dateVal) {
      this.filters.date = dateVal;
      this.bookingDraft.date = dateVal;
    }
    this.filters.timeRange = document.getElementById('search-select-time')?.value || '';
    this.renderSearchPage();
  },

  setCourtTypeFilter(type) {
    this.searchCurrentPage = 1;
    this.filters.courtType = type;
    this.renderSearchPage();
  },

  toggleFacilityFilter(facilityId) {
    this.searchCurrentPage = 1;
    const list = this.filters.facilities || [];
    const idx = list.indexOf(facilityId);
    if (idx === -1) {
      list.push(facilityId);
    } else {
      list.splice(idx, 1);
    }
    this.filters.facilities = list;
    this.renderSearchPage();
  },

  setSpaceTypeFilter(spaceType) {
    this.searchCurrentPage = 1;
    this.filters.spaceType = spaceType;
    this.renderSearchPage();
  },

  resetFilters() {
    this.searchCurrentPage = 1;
    this.filters = {
      search: '',
      sport: '',
      district: '',
      date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
      timeRange: '',
      courtType: '',
      facilities: [],
      spaceType: 'all',
      sortBy: 'recommended',
    };
    this.renderSearchPage();
  },

  sortSearchResults(val) {
    this.searchCurrentPage = 1;
    this.filters.sortBy = val;
    if (val === 'distance') {
      this.locateUserForSearch();
      return;
    }
    this.renderSearchPage();
  },

  // =========================================================================
  // 3. CHI TIẾT SÂN & CHỌN GIỜ — FIGMA "SÂN NHÀ · CHI TIẾT SÂN" & "CHỌN SÂN VÀ GIỜ"
  // =========================================================================
  async renderVenueDetail(slugOrId) {
    const container = document.getElementById('app-content');
    container.innerHTML = `<div class="max-w-7xl mx-auto px-4 py-16 text-center text-xs text-slate-400">Đang tải thông tin chi tiết cụm sân...</div>`;

    try {
      const { venue } = await api.request(`/venues/${slugOrId}`);
      this.selectedVenue = venue;
      if (this.filters.date) {
        this.bookingDraft.date = this.filters.date;
      }
      this.bookingDraft.courtId = venue.courts && venue.courts[0] ? venue.courts[0].id : null;
      this.bookingDraft.courtName = venue.courts && venue.courts[0] ? venue.courts[0].name : '';
      this.bookingDraft.courtType = venue.courts && venue.courts[0] ? venue.courts[0].courtType : '';
      this.bookingDraft.selectedSlots = [];
      this.bookingDraft.couponCode = '';

      const avail = await api.request(`/venues/${venue.id}/availability?date=${this.bookingDraft.date}`);
      this.availabilityData = avail;

      this.drawFigmaVenueDetailView();
    } catch (e) {
      this.toast(e.message, 'error');
      this.navigate('home');
    }
  },

  drawFigmaVenueDetailView() {
    const v = this.selectedVenue;
    const container = document.getElementById('app-content');
    const { lat, lng } = this.getVenueCoordinates(v);
    const gmapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

    const courts = v.courts || [];
    const firstCourt = courts[0] || {};
    const venueImgs = this.getVenueImages(v);
    const mainImg = venueImgs.cover;
    const subImg1 = venueImgs.sub1;
    const subImg2 = venueImgs.sub2;

    const minPrice = this.getVenueMinHourlyPrice(v);

    // Bảng giá chỉ hiển thị rule thật từ DB, không suy diễn thêm giá.
    const priceRules = [];
    const seenRules = new Set();
    courts.forEach((court) => {
      (court.priceRules || []).forEach((rule) => {
        const key = `${rule.startTime}|${rule.endTime}|${rule.dayOfWeek ?? ''}|${rule.price}|${rule.name || ''}`;
        if (seenRules.has(key)) return;
        seenRules.add(key);
        priceRules.push(rule);
      });
    });

    // Lấy reviews
    const allReviews = [];
    courts.forEach((c) => {
      (c.reviews || []).forEach((r) => allReviews.push({ ...r, courtName: c.name }));
    });

    container.innerHTML = `
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">

        <!-- Breadcrumbs & Quick Back -->
        <div class="flex items-center justify-between text-xs">
          <nav class="flex items-center gap-2 text-slate-500 font-medium">
            <a href="#" onclick="app.navigate('home'); return false;" class="hover:text-brand-700 flex items-center gap-1 transition">
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
              Trang chủ
            </a>
            <span class="text-slate-300">/</span>
            <a href="#" onclick="app.navigate('search'); return false;" class="hover:text-brand-700 transition">${v.sport?.name || 'Sân thể thao'}</a>
            <span class="text-slate-300">/</span>
            <span class="text-slate-900 font-bold truncate max-w-[200px] sm:max-w-xs">${v.name}</span>
          </nav>
          <button onclick="app.navigate('search')" class="tactile-btn text-xs font-bold text-slate-600 hover:text-brand-700 transition">
            <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
            Quay lại danh sách
          </button>
        </div>

        <!-- Venue Title & Status Header -->
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-2 border-b border-slate-100">
          <div>
            <div class="flex flex-wrap items-center gap-2 mb-2">
              <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-brand-50 text-brand-800 border border-brand-200">
                ${this.getSportSvg(v.sport?.slug, 'w-3.5 h-3.5')}
                ${v.sport?.name || 'Thể thao'}
              </span>
              <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                ${this.getUiSvg('star', 'w-3.5 h-3.5 text-amber-500')}
                <span class="tabular-nums">${Number(v.ratingAvg || 4.9).toFixed(1)}</span>
                <span class="text-slate-400 font-normal">(${v.reviewCount || allReviews.length || 24} đánh giá)</span>
              </span>
              <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                <span>Mở cửa: ${v.openTime} - ${v.closeTime}</span>
              </span>
              <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                ${this.getUiSvg('shield', 'w-3.5 h-3.5 text-brand-700')}
                <span>Chủ sân xác thực</span>
              </span>
            </div>
            <h1 class="font-display font-black text-2xl sm:text-3xl lg:text-4xl text-slate-900 tracking-tight">${v.name}</h1>
            <p class="text-xs sm:text-sm text-slate-600 mt-1.5 flex flex-wrap items-center gap-2">
              <span class="inline-flex items-center gap-1">
                ${this.getUiSvg('pin', 'w-3.5 h-3.5 text-brand-700')}
                <span>${v.address}, Quận ${v.district}, ${v.city}</span>
              </span>
              <span class="text-slate-300">•</span>
              <span class="inline-flex items-center gap-1">
                ${this.getUiSvg('phone', 'w-3.5 h-3.5 text-slate-500')}
                <span>Hotline: <strong class="text-slate-800">${v.phone}</strong></span>
              </span>
            </p>
          </div>

          <!-- Quick Action Buttons -->
          <div class="flex items-center gap-2.5 shrink-0">
            <a href="${gmapsUrl}" target="_blank" rel="noopener" class="tactile-btn tactile-btn-secondary px-4 py-2.5 rounded-2xl text-xs font-bold">
              ${this.getUiSvg('direction', 'w-4 h-4 text-brand-700')}
              <span>Chỉ đường</span>
            </a>
            <button onclick="app.copyVenueLink()" class="tactile-btn tactile-btn-secondary px-3.5 py-2.5 rounded-2xl text-xs font-bold" title="Sao chép liên kết chia sẻ">
              <svg class="w-4 h-4 text-slate-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
            </button>
            <button onclick="app.scrollToBookingStep()" class="tactile-btn tactile-btn-primary px-5 py-2.5 rounded-2xl text-xs font-extrabold shadow-sm">
              <span>Đặt sân ngay</span>
              <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/></svg>
            </button>
          </div>
        </div>

        <!-- BENTO BOX GRID LAYOUT (UI/UX Pro Max Style 39) -->
        <div class="bento-grid">

          <!-- BENTO TILE 1 (Span 8): Visual Showcase & Photo Gallery -->
          <div class="col-span-12 lg:col-span-8 bento-card overflow-hidden h-[340px] sm:h-[420px] relative group">
            <img
              id="venue-detail-hero-img"
              src="${mainImg}"
              onerror="this.onerror=null;this.src='/images/venues/venue-1.svg'"
              alt="${v.name}"
              class="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
            <div class="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent"></div>

            <!-- Bottom Left Info Pills -->
            <div class="absolute bottom-4 left-4 right-24 sm:right-auto flex flex-wrap items-center gap-2">
              <span class="px-3 py-1.5 rounded-xl bg-black/60 backdrop-blur border border-white/20 text-white text-xs font-bold flex items-center gap-1.5">
                ${this.getSportSvg(v.sport?.slug, 'w-3.5 h-3.5 text-limeaccent')}
                <span>Mặt sân tiêu chuẩn thi đấu</span>
              </span>
              <span class="hidden sm:inline-flex px-3 py-1.5 rounded-xl bg-white/90 backdrop-blur text-slate-900 text-xs font-extrabold shadow-sm">
                ${courts.length} sân con hoạt động
              </span>
            </div>

            <!-- Bottom Right Photo Switcher Thumbnails -->
            <div class="absolute bottom-4 right-4 flex items-center gap-1.5 bg-black/50 backdrop-blur p-1.5 rounded-2xl border border-white/20">
              <button onclick="app.switchVenueDetailPhoto('${mainImg}')" class="w-10 h-10 rounded-xl overflow-hidden border-2 border-white focus:outline-none transition hover:opacity-100 opacity-90">
                <img src="${mainImg}" onerror="this.onerror=null;this.src='/images/venues/venue-1.svg'" class="w-full h-full object-cover" />
              </button>
              <button onclick="app.switchVenueDetailPhoto('${subImg1}')" class="w-10 h-10 rounded-xl overflow-hidden border-2 border-transparent hover:border-white focus:outline-none transition hover:opacity-100 opacity-80">
                <img src="${subImg1}" onerror="this.onerror=null;this.src='/images/venues/venue-2.svg'" class="w-full h-full object-cover" />
              </button>
              <button onclick="app.switchVenueDetailPhoto('${subImg2}')" class="w-10 h-10 rounded-xl overflow-hidden border-2 border-transparent hover:border-white focus:outline-none transition hover:opacity-100 opacity-80">
                <img src="${subImg2}" onerror="this.onerror=null;this.src='/images/venues/venue-3.svg'" class="w-full h-full object-cover" />
              </button>
            </div>
          </div>

          <!-- BENTO TILE 2 (Span 4): Live Pricing & Fast Action Card -->
          <div class="col-span-12 lg:col-span-4 bento-card p-6 flex flex-col justify-between border-brand-100 bg-gradient-to-b from-white via-brand-50/20 to-white">
            <div>
              <div class="flex items-center justify-between pb-3 border-b border-slate-100">
                <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Bảng giá niêm yết</span>
                <span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800">Cập nhật hôm nay</span>
              </div>

              <!-- Big Price Display -->
              <div class="mt-4">
                <span class="text-xs text-slate-500 block">Giá từ</span>
                <div class="font-display font-black text-3xl sm:text-4xl text-[#0f3d26] tracking-tight">
                  ${this.formatHourlyPrice(minPrice, 'giờ')}
                </div>
              </div>

              <!-- Peak Hour Alert -->
              <div class="mt-3.5 p-3 rounded-2xl bg-amber-50/80 border border-amber-200/80 text-amber-900 text-xs">
                <div class="font-bold flex items-center gap-1.5">
                  ${this.getUiSvg('flame', 'w-4 h-4 text-orange-600')}
                  <span>Giờ vàng (17:00 - 22:00)</span>
                </div>
                <p class="text-[11px] text-amber-800 mt-1 leading-snug">Khung giờ đông khách nhất. Khuyến nghị đặt trước 4 tiếng để giữ sân đẹp.</p>
              </div>

              <!-- Trust Guarantee -->
              <div class="mt-4 space-y-2 text-xs text-slate-600">
                <div class="flex items-center gap-2">
                  ${this.getUiSvg('check', 'w-4 h-4 text-brand-700')}
                  <span>100% giữ sân tức thì qua hệ thống</span>
                </div>
                <div class="flex items-center gap-2">
                  ${this.getUiSvg('check', 'w-4 h-4 text-brand-700')}
                  <span>Hủy & hoàn tiền linh hoạt trước giờ chơi</span>
                </div>
              </div>
            </div>

            <!-- Fast Action CTAs -->
            <div class="mt-6 pt-4 border-t border-slate-100 space-y-2">
              <button onclick="app.scrollToBookingStep()" class="tactile-btn tactile-btn-primary w-full py-3 rounded-2xl text-xs font-black shadow-sm">
                <span>Chọn khung giờ đặt sân</span>
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg>
              </button>
              <a href="tel:${v.phone}" class="tactile-btn tactile-btn-secondary w-full py-2.5 rounded-2xl text-xs font-bold">
                ${this.getUiSvg('phone', 'w-3.5 h-3.5 text-slate-600')}
                <span>Gọi hotline sân (${v.phone})</span>
              </a>
            </div>
          </div>

          <!-- BENTO TILE 3 (Span 4): Key Specs & Amenities Bento -->
          <div class="col-span-12 lg:col-span-4 bento-card p-6 space-y-5">
            <div>
              <h3 class="font-display font-extrabold text-base text-slate-900">Thông số & Tiện ích</h3>
              <p class="text-xs text-slate-500 mt-0.5">Tiêu chuẩn trang bị tại cụm sân</p>
            </div>

            <!-- 3 Key Metric Badges -->
            <div class="grid grid-cols-3 gap-2 p-3 rounded-2xl bg-slate-50 border border-slate-100 text-center text-xs">
              <div>
                <span class="text-slate-400 block text-[10px] uppercase font-bold">Quy mô</span>
                <span class="font-display font-black text-slate-900 text-sm tabular-nums">${courts.length} sân</span>
              </div>
              <div>
                <span class="text-slate-400 block text-[10px] uppercase font-bold">Không gian</span>
                <span class="font-bold text-slate-800 text-xs">Trong nhà</span>
              </div>
              <div>
                <span class="text-slate-400 block text-[10px] uppercase font-bold">Phục vụ</span>
                <span class="font-display font-extrabold text-brand-800 text-xs tabular-nums">${v.openTime}</span>
              </div>
            </div>

            <!-- Amenities 6 Items with Clean SVGs -->
            <div class="space-y-2.5 pt-1 text-xs text-slate-700">
              <div class="flex items-center gap-2.5 p-2 rounded-xl hover:bg-slate-50 transition">
                <div class="w-7 h-7 rounded-lg bg-emerald-50 text-brand-700 flex items-center justify-center shrink-0">
                  ${this.getAmenitySvg('standard', 'w-4 h-4')}
                </div>
                <span class="font-medium">Mặt sân đạt chuẩn thi đấu</span>
              </div>
              <div class="flex items-center gap-2.5 p-2 rounded-xl hover:bg-slate-50 transition">
                <div class="w-7 h-7 rounded-lg bg-emerald-50 text-brand-700 flex items-center justify-center shrink-0">
                  ${this.getAmenitySvg('lighting', 'w-4 h-4')}
                </div>
                <span class="font-medium">Dàn đèn LED 800 Lux chống chói</span>
              </div>
              <div class="flex items-center gap-2.5 p-2 rounded-xl hover:bg-slate-50 transition">
                <div class="w-7 h-7 rounded-lg bg-emerald-50 text-brand-700 flex items-center justify-center shrink-0">
                  ${this.getAmenitySvg('shower', 'w-4 h-4')}
                </div>
                <span class="font-medium">Phòng thay đồ & tắm nóng lạnh</span>
              </div>
              <div class="flex items-center gap-2.5 p-2 rounded-xl hover:bg-slate-50 transition">
                <div class="w-7 h-7 rounded-lg bg-emerald-50 text-brand-700 flex items-center justify-center shrink-0">
                  ${this.getAmenitySvg('parking', 'w-4 h-4')}
                </div>
                <span class="font-medium">Bãi đỗ ô tô & xe máy an ninh</span>
              </div>
              <div class="flex items-center gap-2.5 p-2 rounded-xl hover:bg-slate-50 transition">
                <div class="w-7 h-7 rounded-lg bg-emerald-50 text-brand-700 flex items-center justify-center shrink-0">
                  ${this.getAmenitySvg('canteen', 'w-4 h-4')}
                </div>
                <span class="font-medium">Căn tin giải khát & tiếp nước</span>
              </div>
              <div class="flex items-center gap-2.5 p-2 rounded-xl hover:bg-slate-50 transition">
                <div class="w-7 h-7 rounded-lg bg-emerald-50 text-brand-700 flex items-center justify-center shrink-0">
                  ${this.getAmenitySvg('rental', 'w-4 h-4')}
                </div>
                <span class="font-medium">Cho thuê vợt, bóng & giày thể thao</span>
              </div>
            </div>
          </div>

          <!-- BENTO TILE 4 (Span 8): Introduction & Rules -->
          <div class="col-span-12 lg:col-span-8 bento-card p-6 sm:p-7 flex flex-col justify-between space-y-4">
            <div>
              <div class="flex items-center justify-between mb-2">
                <h3 class="font-display font-extrabold text-base text-slate-900">Giới thiệu cụm sân</h3>
                <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider">SportZone Verified</span>
              </div>
              <p class="text-xs sm:text-sm text-slate-600 leading-relaxed">
                ${v.description || 'Cụm sân thể thao tiêu chuẩn chất lượng cao, không gian thoáng đãng, hệ thống chiếu sáng LED chống chói chuyên dụng và đội ngũ hỗ trợ nhiệt tình. Sân luôn được vệ sinh bề mặt định kỳ mỗi ngày đảm bảo an toàn tối đa cho người chơi.'}
              </p>
            </div>

            <!-- Court Rules & Notes -->
            <div class="p-4 rounded-2xl bg-slate-50 border border-slate-100 text-xs text-slate-600 space-y-1.5">
              <div class="font-bold text-slate-800">Quy định khi vào sân:</div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                <div class="flex items-center gap-1.5"><span>•</span> Mang giày đế kếp / giày chuyên dụng cho thể thao</div>
                <div class="flex items-center gap-1.5"><span>•</span> Giữ gìn vệ sinh chung, không mang kẹo cao su</div>
                <div class="flex items-center gap-1.5"><span>•</span> Nhận sân đúng giờ đã đặt để đảm bảo lịch</div>
                <div class="flex items-center gap-1.5"><span>•</span> Có hỗ trợ bảo quản tư trang tại quầy lễ tân</div>
              </div>
            </div>
          </div>

          <!-- BENTO TILE 5 (Span 8): Interactive Court Selector & Slot Matrix -->
          <div id="booking-step-container" class="col-span-12 lg:col-span-8 bento-card p-6 sm:p-7 space-y-6 scroll-mt-24">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <span class="text-[10px] font-black text-brand-700 uppercase tracking-wider">Bước 1: Chọn lịch thi đấu</span>
                <h3 class="font-display font-black text-lg text-slate-900 mt-0.5">Chọn giờ, chốt kèo của bạn</h3>
                <p class="text-xs text-slate-500">Nhấp chọn sân con, ngày chơi và khung giờ bạn muốn đặt</p>
              </div>

              <!-- Modern Date Picker with Preset Shortcuts -->
              <div class="flex items-center gap-2 bg-slate-50 px-3 py-2 rounded-2xl border border-slate-200">
                <label class="text-xs font-bold text-slate-600">Ngày chơi:</label>
                <input
                  type="date"
                  value="${this.bookingDraft.date}"
                  min="${new Date().toISOString().slice(0, 10)}"
                  onchange="app.changeBookingDate(this.value)"
                  class="bg-transparent font-extrabold text-xs text-slate-800 focus:outline-none cursor-pointer tabular-nums"
                />
              </div>
            </div>

            <!-- 1. Chọn Sân Con (Bento Court Pills) -->
            <div>
              <label class="block text-xs font-extrabold text-slate-800 mb-2.5">1. Chọn sân thi đấu:</label>
              <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                ${courts
                  .map((c) => {
                    const isSelected = this.bookingDraft.courtId === c.id;
                    const courtNormalPrice = this.getMinHourlyPrice(c.priceRules || []);
                    return `
                    <button
                      onclick="app.selectCourtSub(${c.id}, '${c.name.replace(/'/g, "\\'")}', '${c.courtType}')"
                      class="tactile-btn p-3.5 rounded-2xl border text-left flex flex-col justify-between transition ${
                        isSelected
                          ? 'bg-brand-50 border-brand-700 shadow-xs ring-2 ring-brand-700/20'
                          : 'bg-white border-slate-200 hover:border-brand-300 hover:bg-slate-50'
                      }"
                    >
                      <div class="w-full flex items-center justify-between">
                        <span class="font-extrabold text-xs text-slate-900">${c.name}</span>
                        ${isSelected ? '<span class="w-2 h-2 rounded-full bg-brand-700"></span>' : ''}
                      </div>
                      <div class="w-full flex items-center justify-between mt-2 pt-2 border-t border-slate-100">
                        <span class="text-[11px] text-slate-500">${c.courtType || 'Tiêu chuẩn'}</span>
                        <span class="text-[11px] font-black text-brand-800 tabular-nums">${courtNormalPrice === null ? 'Đang cập nhật' : `${this.formatVNDRaw(courtNormalPrice)}/h`}</span>
                      </div>
                    </button>
                  `;
                  })
                  .join('')}
              </div>
            </div>

            <!-- 2. Chọn Khung Giờ (Matrix) -->
            <div>
              <div class="flex items-center justify-between mb-3">
                <label class="text-xs font-extrabold text-slate-800">2. Chọn khung giờ chơi:</label>
                <div class="flex items-center gap-3 text-[11px]">
                  <span class="flex items-center gap-1.5"><span class="w-3 h-3 rounded bg-white border border-slate-300 inline-block shadow-2xs"></span> Trống</span>
                  <span class="flex items-center gap-1.5"><span class="w-3 h-3 rounded bg-brand-700 inline-block"></span> Đang chọn</span>
                  <span class="flex items-center gap-1.5"><span class="w-3 h-3 rounded bg-slate-200 inline-block"></span> Đã đặt</span>
                </div>
              </div>

              <div id="slot-matrix-container" class="pt-1"></div>
            </div>
          </div>

          <!-- BENTO TILE 6 (Span 4): Sticky Live Booking Summary Box -->
          <div class="col-span-12 lg:col-span-4 space-y-4">
            <div class="bento-card p-6 sticky top-20 border-brand-100">
              <div class="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
                <h4 class="font-display font-extrabold text-sm text-slate-900">Lịch chơi của bạn</h4>
                <span class="text-[10px] font-black text-brand-700 bg-brand-50 px-2.5 py-0.5 rounded-full border border-brand-200">Tạm tính</span>
              </div>

              <!-- Selected Court Info Pill -->
              <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 flex items-center gap-3 mb-4">
                <img src="${mainImg}" alt="${v.name}" class="w-12 h-12 rounded-xl object-cover shrink-0" />
                <div class="text-xs overflow-hidden">
                  <div class="font-extrabold text-slate-900 truncate">${v.name}</div>
                  <div class="text-slate-500 text-[11px] mt-0.5 flex items-center gap-1" id="summary-court-name">
                    <span class="w-1.5 h-1.5 rounded-full bg-brand-600"></span>
                    <span>${this.bookingDraft.courtName || 'Chưa chọn sân con'}</span>
                  </div>
                </div>
              </div>

              <div id="booking-summary-content"></div>
            </div>

            <!-- Promotion Bento Card -->
            <div class="sannha-hero-bg rounded-3xl p-5 text-white shadow-xs">
              <div class="flex items-center justify-between mb-1.5">
                <span class="text-[10px] font-black text-limeaccent uppercase tracking-wider">Ưu đãi hôm nay</span>
                <span class="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-limeaccent">CHAOBANMOI</span>
              </div>
              <div class="font-black text-sm">Giảm ngay 10% tổng hóa đơn</div>
              <p class="text-[11px] text-emerald-100/90 mt-1 leading-relaxed">Nhập mã khuyến mãi tại bước xác nhận thanh toán để nhận ưu đãi.</p>
            </div>
          </div>

          <!-- BENTO TILE 7 (Span 8): Transparent Price Table -->
          <div class="col-span-12 lg:col-span-8 bento-card p-6 sm:p-7">
            <div class="flex items-center justify-between mb-2">
              <div>
                <h3 class="font-display font-extrabold text-base text-slate-900">Bảng giá niêm yết</h3>
                <p class="text-xs text-slate-500">Lấy trực tiếp từ cấu hình giá của sân, không phụ thu ẩn</p>
              </div>
              <span class="text-[10px] font-bold text-slate-400">Đơn vị: VNĐ / giờ</span>
            </div>

            <div class="overflow-x-auto mt-4">
              <table class="w-full text-left text-xs border-collapse">
                <thead>
                  <tr class="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <th class="py-3 px-4 font-bold rounded-l-xl">Khung giờ</th>
                    <th class="py-3 px-4 font-bold">Tên khung giá</th>
                    <th class="py-3 px-4 font-bold">Áp dụng</th>
                    <th class="py-3 px-4 font-bold rounded-r-xl text-right">Giá</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-slate-700">
                  ${
                    priceRules.length
                      ? priceRules
                          .map((rule) => {
                            const dayValue = rule.dayOfWeek;
                            const dayLabel =
                              dayValue === null || dayValue === undefined
                                ? 'Tất cả các ngày'
                                : ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'][Number(dayValue) % 7];
                            return `
                              <tr class="${rule.isPeak ? 'bg-brand-50/30' : 'hover:bg-slate-50/50'} transition">
                                <td class="py-3 px-4 font-bold text-slate-900 tabular-nums">${rule.startTime} - ${rule.endTime}</td>
                                <td class="py-3 px-4 font-medium">${rule.name || 'Giờ thường'}</td>
                                <td class="py-3 px-4 text-slate-500">${dayLabel}</td>
                                <td class="py-3 px-4 font-black text-brand-800 tabular-nums text-right">${this.formatVND(rule.price)}/h</td>
                              </tr>
                            `;
                          })
                          .join('')
                      : '<tr><td class="py-4 px-4 text-slate-400" colspan="4">Sân chưa cấu hình bảng giá.</td></tr>'
                  }
                </tbody>
              </table>
            </div>
          </div>

          <!-- BENTO TILE 8 (Span 12): Community Reviews & Player Feedback -->
          <div class="col-span-12 bento-card p-6 sm:p-8 space-y-6">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <h3 class="font-display font-extrabold text-lg text-slate-900">Đánh giá từ cộng đồng người chơi</h3>
                <span class="text-xs text-slate-500">${allReviews.length || 24} lượt nhận xét chân thực từ người chơi đã trải nghiệm thực tế</span>
              </div>
              <div class="flex items-center gap-3">
                <div class="text-right">
                  <div class="font-display font-black text-3xl text-brand-800 tabular-nums">${Number(v.ratingAvg || 4.9).toFixed(1)}</div>
                  <div class="flex items-center gap-0.5 text-amber-500 text-xs">
                    ${this.getUiSvg('star', 'w-3.5 h-3.5')}${this.getUiSvg('star', 'w-3.5 h-3.5')}${this.getUiSvg('star', 'w-3.5 h-3.5')}${this.getUiSvg('star', 'w-3.5 h-3.5')}${this.getUiSvg('star', 'w-3.5 h-3.5')}
                  </div>
                </div>
              </div>
            </div>

            ${
              allReviews.length === 0
                ? `<div class="p-8 text-center text-xs text-slate-400 bg-slate-50 rounded-2xl border border-dashed border-slate-200">Chưa có đánh giá nào. Hãy là người đầu tiên đặt sân và chia sẻ trải nghiệm nhé!</div>`
                : `<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    ${allReviews
                      .map((r) => {
                        const initials = (r.user?.fullName || 'KH')
                          .split(' ')
                          .map((n) => n[0])
                          .slice(-2)
                          .join('')
                          .toUpperCase();
                        return `
                      <div class="p-4 rounded-2xl bg-slate-50 border border-slate-100 text-xs space-y-2">
                        <div class="flex items-center justify-between">
                          <div class="flex items-center gap-2.5">
                            <div class="w-8 h-8 rounded-full bg-emerald-100 text-brand-800 font-extrabold text-[11px] flex items-center justify-center">
                              ${initials}
                            </div>
                            <div>
                              <div class="font-bold text-slate-900">${r.user?.fullName || 'Người chơi ẩn danh'}</div>
                              <div class="text-[10px] text-slate-400">${r.courtName || 'Sân tiêu chuẩn'}</div>
                            </div>
                          </div>
                          <div class="flex items-center gap-1 text-amber-500 text-xs font-bold">
                            ${this.getUiSvg('star', 'w-3.5 h-3.5')}
                            <span>${r.rating}.0</span>
                          </div>
                        </div>
                        <p class="text-slate-600 leading-relaxed text-xs">${r.comment}</p>
                        ${
                          r.reply
                            ? `<div class="mt-2.5 p-2.5 rounded-xl bg-white border border-brand-200 text-brand-900 text-[11px] flex items-start gap-1.5">
                                <span class="font-bold shrink-0">Chủ sân:</span>
                                <span>${r.reply}</span>
                              </div>`
                            : ''
                        }
                      </div>
                    `;
                      })
                      .join('')}
                  </div>`
            }
          </div>

        </div>

      </div>
    `;

    this.drawSlotMatrix();
    this.updateBookingSummaryBox();
  },

  switchVenueDetailPhoto(src) {
    const el = document.getElementById('venue-detail-hero-img');
    if (el) {
      el.style.opacity = '0.4';
      setTimeout(() => {
        el.src = src;
        el.style.opacity = '1';
      }, 150);
    }
  },

  copyVenueLink() {
    this.copyToClipboard(window.location.href, 'Đã sao chép liên kết cụm sân vào bộ nhớ tạm!');
  },

  selectCourtSub(courtId, courtName, courtType) {
    this.bookingDraft.courtId = courtId;
    this.bookingDraft.courtName = courtName;
    this.bookingDraft.courtType = courtType;
    this.bookingDraft.selectedSlots = [];

    const labelEl = document.getElementById('summary-court-name');
    if (labelEl) labelEl.textContent = courtName;

    this.drawFigmaVenueDetailView();
  },

  scrollToBookingStep() {
    const el = document.getElementById('booking-step-container');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  },

  async changeBookingDate(newDate) {
    this.bookingDraft.date = newDate;
    this.bookingDraft.selectedSlots = [];
    try {
      const avail = await api.request(`/venues/${this.selectedVenue.id}/availability?date=${newDate}`);
      this.availabilityData = avail;
      this.drawSlotMatrix();
      this.updateBookingSummaryBox();
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  toggleSlotSelection(courtId, courtName, startTime, endTime, price) {
    if (this.bookingDraft.courtId !== courtId) {
      this.bookingDraft.courtId = courtId;
      this.bookingDraft.courtName = courtName;
      this.bookingDraft.selectedSlots = [];
    }

    const existsIdx = this.bookingDraft.selectedSlots.findIndex((s) => s.startTime === startTime);

    if (existsIdx !== -1) {
      if (existsIdx > 0 && existsIdx < this.bookingDraft.selectedSlots.length - 1) {
        this.toast('Vui lòng bỏ chọn từ đầu hoặc cuối khung giờ để giữ khoảng liên tục!', 'info');
        return;
      }
      this.bookingDraft.selectedSlots.splice(existsIdx, 1);
    } else {
      this.bookingDraft.selectedSlots.push({ startTime, endTime, price: Number(price) });
      this.bookingDraft.selectedSlots.sort((a, b) => a.startTime.localeCompare(b.startTime));

      // Kiểm tra tính liên tục của khung giờ
      for (let i = 1; i < this.bookingDraft.selectedSlots.length; i++) {
        if (this.bookingDraft.selectedSlots[i].startTime !== this.bookingDraft.selectedSlots[i - 1].endTime) {
          this.toast('Vui lòng chọn các khung giờ liên tiếp nhau trên cùng 1 sân!', 'info');
          this.bookingDraft.selectedSlots = [{ startTime, endTime, price: Number(price) }];
          break;
        }
      }
    }

    this.drawSlotMatrix();
    this.updateBookingSummaryBox();
    this.refreshBookingQuote();
  },

  getSelectedRange() {
    const slots = this.bookingDraft.selectedSlots;
    if (!slots.length) return null;
    const sorted = [...slots].sort((a, b) => a.startTime.localeCompare(b.startTime));
    return {
      startTime: sorted[0].startTime,
      endTime: sorted[sorted.length - 1].endTime,
    };
  },

  /**
   * Giá và tổng tiền LUÔN lấy từ server (/bookings/quote); frontend không tự tính.
   */
  async refreshBookingQuote() {
    const range = this.getSelectedRange();
    if (!range || !this.bookingDraft.courtId) {
      this.bookingDraft.quote = null;
      this.updateBookingSummaryBox();
      return null;
    }

    if (!api.getCurrentUser()) {
      this.bookingDraft.quote = null;
      this.updateBookingSummaryBox();
      return null;
    }

    try {
      const res = await api.request('/bookings/quote', {
        method: 'POST',
        body: JSON.stringify({
          courtId: this.bookingDraft.courtId,
          bookingDate: this.bookingDraft.date,
          startTime: range.startTime,
          endTime: range.endTime,
          couponCode: this.bookingDraft.couponCode || undefined,
        }),
      });
      this.bookingDraft.quote = res.quote;
      this.updateBookingSummaryBox();
      if (this.currentPage === 'checkout') {
        this.renderCheckoutPage();
      }
      return res.quote;
    } catch (error) {
      this.bookingDraft.quote = null;
      this.toast(error.message, 'error');
      this.updateBookingSummaryBox();
      return null;
    }
  },

  drawSlotMatrix() {
    const matrixEl = document.getElementById('slot-matrix-container');
    if (!matrixEl || !this.availabilityData) return;

    const courts = this.availabilityData.courts || [];
    const activeCourt = courts.find((c) => c.courtId === this.bookingDraft.courtId) || courts[0];

    if (!activeCourt) {
      matrixEl.innerHTML = `<div class="p-8 text-center text-xs text-slate-400 bg-slate-50 rounded-2xl border border-dashed border-slate-200">Cụm sân chưa có danh sách sân con.</div>`;
      return;
    }

    matrixEl.innerHTML = `
      <div class="grid grid-cols-3 sm:grid-cols-6 md:grid-cols-9 gap-2">
        ${activeCourt.slots
          .map((slot) => {
            const isSelected = this.bookingDraft.selectedSlots.some((s) => s.startTime === slot.startTime);

            if (slot.isBooked) {
              return `
                <button disabled class="slot-btn booked p-2.5 rounded-xl border text-center select-none" title="Khung giờ này đã có người đặt">
                  <div class="text-xs font-bold tabular-nums">${slot.startTime}</div>
                  <div class="text-[10px] text-slate-400 mt-0.5">Đã đặt</div>
                </button>
              `;
            }

            if (slot.price === null || slot.price === undefined) {
              return `
                <button disabled class="slot-btn booked p-2.5 rounded-xl border text-center select-none" title="Chưa cấu hình giá cho khung giờ này">
                  <div class="text-xs font-bold tabular-nums">${slot.startTime}</div>
                  <div class="text-[10px] text-slate-400 mt-0.5">Chưa có giá</div>
                </button>
              `;
            }

            return `
              <button
                onclick="app.toggleSlotSelection(${activeCourt.courtId}, '${activeCourt.courtName.replace(/'/g, "\\'")}', '${slot.startTime}', '${slot.endTime}', ${slot.price})"
                class="slot-btn available ${
                  isSelected ? 'selected' : 'bg-white border-slate-200 text-slate-800'
                } p-2.5 rounded-xl border text-center relative focus:outline-none"
              >
                ${
                  slot.isPeak
                    ? `<span class="absolute top-1 right-1 text-orange-500" title="Giờ vàng">${this.getUiSvg('flame', 'w-2.5 h-2.5')}</span>`
                    : ''
                }
                <div class="text-xs font-extrabold tabular-nums">${slot.startTime}</div>
                <div class="text-[10px] ${isSelected ? 'text-white font-black' : 'text-brand-800 font-bold'} tabular-nums mt-0.5">${this.formatVNDShort(slot.price)}</div>
              </button>
            `;
          })
          .join('')}
      </div>
    `;
  },

  updateBookingSummaryBox() {
    const box = document.getElementById('booking-summary-content');
    if (!box) return;

    const slots = this.bookingDraft.selectedSlots;
    if (slots.length === 0) {
      box.innerHTML = `
        <div class="p-6 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-xs text-slate-400">
          <svg class="w-8 h-8 text-slate-300 mx-auto mb-2" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
          Nhấp chọn ít nhất 1 khung giờ trống để tính phí và tiếp tục đặt lịch.
        </div>
      `;
      return;
    }

    const quote = this.bookingDraft.quote;
    const startTime = slots[0].startTime;
    const endTime = slots[slots.length - 1].endTime;
    const hours = this.getSelectionHours(quote, slots);

    box.innerHTML = `
      <div class="space-y-2.5 text-xs">
        <div class="flex justify-between items-center text-slate-600">
          <span>Ngày chơi:</span>
          <span class="font-bold text-slate-900 tabular-nums">${this.bookingDraft.date}</span>
        </div>
        <div class="flex justify-between items-center text-slate-600">
          <span>Khung giờ (${hours} tiếng):</span>
          <span class="font-black text-brand-800 tabular-nums">${startTime} - ${endTime}</span>
        </div>
        ${this.renderPriceSummaryRows(quote, hours, { compact: true })}
      </div>

      <button
        onclick="app.proceedToCheckout()"
        class="tactile-btn tactile-btn-primary mt-4 w-full py-3.5 rounded-2xl text-xs font-black shadow-md"
      >
        <span>Tiếp tục thanh toán</span>
        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
      </button>
    `;
  },

  renderPriceSummaryRows(quote, hours, options = {}) {
    const isLoggedIn = Boolean(api.getCurrentUser());
    const pendingText = isLoggedIn ? 'Đang tính...' : 'Đăng nhập để xem giá';
    const labelSubtotal = options.compact ? 'Tiền sân niêm yết:' : `Tiền thuê sân (${hours} tiếng):`;
    const labelTotal = options.compact ? 'Tổng cộng:' : 'Tổng thanh toán:';
    const labelHold = options.compact ? 'Giữ chỗ:' : 'Thời gian giữ chỗ:';
    const couponLabel = this.escapeHtml(this.bookingDraft.couponCode || '');

    return `
      <div class="flex justify-between items-center text-slate-600 ${options.compact ? 'pt-2 border-t border-slate-100' : ''}">
        <span>${labelSubtotal}</span>
        <span class="font-bold text-slate-800 tabular-nums">${quote ? this.formatVND(quote.subtotal) : pendingText}</span>
      </div>
      ${
        quote && quote.discount > 0
          ? `
        <div class="flex justify-between items-center text-emerald-700">
          <span>Giảm giá (${couponLabel}):</span>
          <span class="font-black tabular-nums">-${this.formatVND(quote.discount)}</span>
        </div>
      `
          : ''
      }
      <div class="flex justify-between items-center pt-2 border-t border-slate-100 text-sm">
        <span class="font-extrabold text-slate-900">${labelTotal}</span>
        <span class="font-display font-black text-brand-800 text-base tabular-nums">${quote ? this.formatVND(quote.total) : pendingText}</span>
      </div>
      <div class="flex justify-between items-center p-3 rounded-xl bg-amber-50 text-amber-900 border border-amber-200/80 text-xs">
        <div class="flex items-center gap-1.5 font-bold">
          ${this.getUiSvg('shield', 'w-3.5 h-3.5 text-amber-700')}
          <span>${labelHold}</span>
        </div>
        <span class="font-black text-sm tabular-nums">${quote ? `${quote.holdMinutes} phút` : '--'}</span>
      </div>
    `;
  },

  renderBookingStatusBadge(status) {
    const BS = window.SZPaymentPolicy?.BOOKING_STATUS || {};
    const clsMap = {
      [BS.PENDING]: 'bg-amber-100 text-amber-800',
      [BS.CONFIRMED]: 'bg-emerald-100 text-emerald-800',
      [BS.CANCELLED]: 'bg-red-100 text-red-700',
      [BS.EXPIRED]: 'bg-slate-100 text-slate-600',
    };
    const cls = clsMap[status] || 'bg-slate-100 text-slate-700';
    return `<span class="px-2.5 py-0.5 rounded-full font-bold text-[10px] ${cls}">${this.escapeHtml(this.bookingStatusLabel(status))}</span>`;
  },

  proceedToCheckout() {
    if (this.bookingDraft.selectedSlots.length === 0) {
      this.toast('Vui lòng chọn khung giờ trước khi tiếp tục!', 'error');
      return;
    }
    this.navigate('checkout');
  },

  // =========================================================================
  // 4. THANH TOÁN — FIGMA "SÂN NHÀ · THANH TOÁN"
  // =========================================================================
  async renderCheckoutPage() {
    const container = document.getElementById('app-content');
    const v = this.selectedVenue;
    const slots = this.bookingDraft.selectedSlots;

    if (!v || slots.length === 0) {
      this.navigate('home');
      return;
    }

    const quote = this.bookingDraft.quote;
    if (!quote) {
      this.refreshBookingQuote();
    }
    const startTime = slots[0].startTime;
    const endTime = slots[slots.length - 1].endTime;
    const hours = this.getSelectionHours(quote, slots);

    container.innerHTML = `
      <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">

        <!-- Stepper (Figma 1. Chọn sân & giờ -> 2. Thanh toán -> 3. Hoàn tất) -->
        <div class="flex items-center justify-center gap-6 text-xs font-bold text-slate-400">
          <div class="flex items-center gap-2 text-brand-800">
            <span class="w-6 h-6 rounded-full bg-brand-100 text-brand-800 flex items-center justify-center text-xs">✓</span>
            <span>1. Chọn sân & giờ</span>
          </div>
          <span class="text-slate-300">—</span>
          <div class="flex items-center gap-2 text-brand-900 font-black">
            <span class="w-6 h-6 rounded-full bg-brand-800 text-white flex items-center justify-center text-xs">2</span>
            <span>2. Thanh toán</span>
          </div>
          <span class="text-slate-300">—</span>
          <div class="flex items-center gap-2 text-slate-400">
            <span class="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-xs">3</span>
            <span>3. Nhận mã sân</span>
          </div>
        </div>

        <div class="text-center">
          <h1 class="text-2xl font-black text-slate-900">Một bước nữa là đến sân</h1>
          <p class="text-xs text-slate-500 mt-0.5">Kiểm tra thông tin người đặt và chọn phương thức thanh toán toàn bộ tiền sân</p>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">

          <!-- Left Form (8 cols) -->
          <div class="lg:col-span-7 space-y-6">

            <!-- Thông tin người đặt (Figma Form) -->
            <div class="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/90 shadow-2xs space-y-4 text-xs">
              <h3 class="text-sm font-extrabold text-slate-900 pb-2 border-b border-slate-100">Thông tin người đặt</h3>

              <div>
                <label class="block font-bold text-slate-700 mb-1">Họ và tên người nhận sân *</label>
                <input
                  id="checkout-booker-name"
                  type="text"
                  value="${this.bookingDraft.bookerName}"
                  placeholder="VD: Nguyễn Văn A"
                  class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-700"
                />
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block font-bold text-slate-700 mb-1">Số điện thoại nhận tin nhắn *</label>
                  <input
                    id="checkout-booker-phone"
                    type="text"
                    value="${this.bookingDraft.bookerPhone}"
                    placeholder="0981234567"
                    class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-700"
                  />
                </div>
                <div>
                  <label class="block font-bold text-slate-700 mb-1">Email nhận biên lai</label>
                  <input
                    id="checkout-booker-email"
                    type="email"
                    value="${this.bookingDraft.bookerEmail}"
                    placeholder="email@gmail.com"
                    class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-700"
                  />
                </div>
              </div>

              <div>
                <label class="block font-bold text-slate-700 mb-1">Ghi chú cho chủ sân (Tùy chọn)</label>
                <input
                  id="checkout-booker-note"
                  type="text"
                  value="${this.escapeHtml(this.bookingDraft.note || '')}"
                  placeholder="Thuê thêm bóng, vợt, áo pitch..."
                  class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs"
                />
              </div>
            </div>

            <!-- Phương thức thanh toán (Figma VietQR / VNPay / Tiền mặt) -->
            <div class="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/90 shadow-2xs space-y-4 text-xs">
              <h3 class="text-sm font-extrabold text-slate-900 pb-2 border-b border-slate-100">Phương thức thanh toán</h3>

              <div class="space-y-2.5">
                <!-- VietQR -->
                <label class="p-3.5 rounded-2xl border flex items-center justify-between cursor-pointer hover:bg-slate-50 transition ${this.bookingDraft.paymentMethod === window.SZPaymentPolicy.PAYMENT_METHOD.VIETQR ? 'border-brand-700 bg-brand-50/50' : 'border-slate-200'}">
                  <div class="flex items-center gap-3">
                    <input type="radio" name="pay_method" value="${window.SZPaymentPolicy.PAYMENT_METHOD.VIETQR}" ${this.bookingDraft.paymentMethod === window.SZPaymentPolicy.PAYMENT_METHOD.VIETQR ? 'checked' : ''} onchange="app.bookingDraft.paymentMethod = window.SZPaymentPolicy.PAYMENT_METHOD.VIETQR" class="text-brand-700" />
                    <div>
                      <div class="font-extrabold text-slate-900">Chuyển khoản VietQR (Mã QR tự động)</div>
                      <div class="text-[11px] text-slate-500">Quét mã bằng mọi app ngân hàng (VCB, MB, Techcombank,...)</div>
                    </div>
                  </div>
                  <span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-black text-[10px]">Khuyên dùng</span>
                </label>

                <!-- VNPay -->
                <label class="p-3.5 rounded-2xl border flex items-center justify-between cursor-pointer hover:bg-slate-50 transition ${this.bookingDraft.paymentMethod === window.SZPaymentPolicy.PAYMENT_METHOD.VNPAY ? 'border-brand-700 bg-brand-50/50' : 'border-slate-200'}">
                  <div class="flex items-center gap-3">
                    <input type="radio" name="pay_method" value="${window.SZPaymentPolicy.PAYMENT_METHOD.VNPAY}" ${this.bookingDraft.paymentMethod === window.SZPaymentPolicy.PAYMENT_METHOD.VNPAY ? 'checked' : ''} onchange="app.bookingDraft.paymentMethod = window.SZPaymentPolicy.PAYMENT_METHOD.VNPAY" class="text-brand-700" />
                    <div>
                      <div class="font-extrabold text-slate-900">Cổng VNPay Sandbox</div>
                      <div class="text-[11px] text-slate-500">Thẻ ATM nội địa, QR Pay, Visa/Mastercard</div>
                    </div>
                  </div>
                  <span class="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-bold text-[10px]">Sandbox</span>
                </label>

                <!-- Tiền mặt -->
                <label class="p-3.5 rounded-2xl border flex items-center justify-between cursor-pointer hover:bg-slate-50 transition ${this.bookingDraft.paymentMethod === window.SZPaymentPolicy.PAYMENT_METHOD.CASH ? 'border-brand-700 bg-brand-50/50' : 'border-slate-200'}">
                  <div class="flex items-center gap-3">
                    <input type="radio" name="pay_method" value="${window.SZPaymentPolicy.PAYMENT_METHOD.CASH}" ${this.bookingDraft.paymentMethod === window.SZPaymentPolicy.PAYMENT_METHOD.CASH ? 'checked' : ''} onchange="app.bookingDraft.paymentMethod = window.SZPaymentPolicy.PAYMENT_METHOD.CASH" class="text-brand-700" />
                    <div>
                      <div class="font-extrabold text-slate-900">Thanh toán trực tiếp tại sân</div>
                      <div class="text-[11px] text-slate-500">Thanh toán cho nhân viên quản lý khi nhận sân</div>
                    </div>
                  </div>
                </label>
              </div>

              <div class="pt-2 text-[11px] text-slate-400">
                🔒 Thông tin đặt sân và thanh toán được mã hóa an toàn trên hệ thống Sân Nhà.
              </div>
            </div>

          </div>

          <!-- Right Column: Đơn đặt sân của bạn (5 cols) -->
          <div class="lg:col-span-5 bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/90 shadow-2xs space-y-4 text-xs">
            <h3 class="text-sm font-extrabold text-slate-900 pb-2 border-b border-slate-100">Đơn đặt sân của bạn</h3>

            <div>
              <div class="font-black text-slate-900 text-base">${v.name}</div>
              <div class="text-slate-500 text-[11px] mt-0.5">📍 ${v.address}, Quận ${v.district}</div>
            </div>

            <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-1.5">
              <div class="flex justify-between">
                <span class="text-slate-500">Sân con:</span>
                <span class="font-extrabold text-slate-900">${this.bookingDraft.courtName}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-slate-500">Ngày chơi:</span>
                <span class="font-bold text-slate-900">${this.bookingDraft.date}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-slate-500">Thời gian:</span>
                <span class="font-bold text-brand-800">${startTime} - ${endTime} (${hours} tiếng)</span>
              </div>
            </div>

            <!-- Mã giảm giá -->
            <div>
              <label class="block font-bold text-slate-600 mb-1">Mã giảm giá</label>
              <div class="flex gap-2">
                <input
                  id="checkout-coupon-code"
                  type="text"
                  value="${this.bookingDraft.couponCode}"
                  placeholder="Nhập CHAOBANMOI"
                  class="flex-1 px-3 py-2 rounded-xl border border-slate-200 uppercase font-bold text-xs"
                />
                <button
                  onclick="app.applyCheckoutCoupon()"
                  class="px-4 py-2 rounded-xl bg-slate-900 hover:bg-black text-white font-bold text-xs"
                >
                  Áp dụng
                </button>
              </div>
            </div>

            <!-- Summary Prices -->
            <div class="space-y-2 pt-3 border-t border-slate-100">
              ${this.renderPriceSummaryRows(quote, hours)}
            </div>

            <button
              onclick="app.submitFinalBooking()"
              class="w-full py-3.5 rounded-2xl bg-brand-700 hover:bg-brand-800 text-white font-black text-xs shadow-md transition"
            >
              ✅ Xác nhận đặt sân & giữ chỗ
            </button>
          </div>

        </div>

      </div>
    `;
  },

  async applyCheckoutCoupon() {
    const code = document.getElementById('checkout-coupon-code')?.value.trim().toUpperCase();
    if (!code) {
      this.toast('Vui lòng nhập mã giảm giá', 'info');
      return;
    }
    const range = this.getSelectedRange();
    if (!range) {
      this.toast('Vui lòng chọn khung giờ trước khi áp mã', 'error');
      return;
    }
    try {
      const res = await api.request('/bookings/quote', {
        method: 'POST',
        body: JSON.stringify({
          courtId: this.bookingDraft.courtId,
          bookingDate: this.bookingDraft.date,
          startTime: range.startTime,
          endTime: range.endTime,
          couponCode: code,
        }),
      });
      this.bookingDraft.bookerName = document.getElementById('checkout-booker-name')?.value ?? this.bookingDraft.bookerName;
      this.bookingDraft.bookerPhone = document.getElementById('checkout-booker-phone')?.value ?? this.bookingDraft.bookerPhone;
      this.bookingDraft.bookerEmail = document.getElementById('checkout-booker-email')?.value ?? this.bookingDraft.bookerEmail;
      this.bookingDraft.note = document.getElementById('checkout-booker-note')?.value ?? this.bookingDraft.note;
      this.bookingDraft.couponCode = code;
      this.bookingDraft.quote = res.quote;
      this.toast(`Áp dụng mã ${code} giảm ${this.formatVNDRaw(res.quote.discount)}!`);
      this.renderCheckoutPage();
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  async submitFinalBooking() {
    const user = api.getCurrentUser();
    if (!user) {
      this.toast('Vui lòng đăng nhập để hoàn tất đơn đặt sân!', 'info');
      this.openAuthModal('login');
      return;
    }

    const bookerName = document.getElementById('checkout-booker-name')?.value.trim();
    const bookerPhone = document.getElementById('checkout-booker-phone')?.value.trim();
    const note = document.getElementById('checkout-booker-note')?.value.trim();

    if (!bookerName || !bookerPhone) {
      this.toast('Vui lòng điền họ tên và số điện thoại người nhận sân!', 'error');
      return;
    }

    const slots = this.bookingDraft.selectedSlots;
    const startTime = slots[0].startTime;
    const endTime = slots[slots.length - 1].endTime;
    const { PAYMENT_METHOD } = window.SZPaymentPolicy;
    const paymentMethod = this.bookingDraft.paymentMethod || PAYMENT_METHOD.VIETQR;

    try {
      const res = await api.request('/bookings', {
        method: 'POST',
        body: JSON.stringify({
          courtId: this.bookingDraft.courtId,
          bookingDate: this.bookingDraft.date,
          startTime,
          endTime,
          couponCode: this.bookingDraft.couponCode || undefined,
          paymentMethod,
          note: note ? `${note} (Tên: ${bookerName}, SĐT: ${bookerPhone})` : `Người nhận: ${bookerName} - ${bookerPhone}`,
        }),
      });

      this.toast(`Đặt sân thành công! Mã đơn: ${res.booking.bookingCode}`);
      this.bookingDraft.quote = null;
      this.bookingDraft.couponCode = '';
      await this.loadNotifications();

      if (paymentMethod === PAYMENT_METHOD.VNPAY) {
        await this.payWithVNPay(res.booking.id);
      } else if (paymentMethod === PAYMENT_METHOD.VIETQR) {
        this.openVietQRModal(res.booking);
      } else {
        this.toast('Vui lòng thanh toán tiền mặt tại sân. ADMIN sẽ xác nhận sau khi thu tiền.', 'info');
        this.navigate('my-bookings');
      }
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  crc16Ccitt(data) {
    let crc = 0xffff;
    for (let i = 0; i < data.length; i++) {
      crc ^= data.charCodeAt(i) << 8;
      for (let j = 0; j < 8; j++) {
        if ((crc & 0x8000) !== 0) {
          crc = ((crc << 1) ^ 0x1021) & 0xffff;
        } else {
          crc = (crc << 1) & 0xffff;
        }
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  },

  generateVietQrPayload({ bin = '970422', accountNo = '6220620056868', amount, message }) {
    function tlv(tag, val) {
      const len = String(val.length).padStart(2, '0');
      return tag + len + val;
    }
    const sub01 = tlv('00', bin) + tlv('01', accountNo);
    const tag38 = tlv('00', 'A000000727') + tlv('01', sub01) + tlv('02', 'QRIBFTTA');
    let raw = tlv('00', '01') + tlv('01', amount ? '12' : '11') + tlv('38', tag38) + tlv('53', '704');
    if (amount) raw += tlv('54', String(Math.round(amount)));
    raw += tlv('58', 'VN');
    if (message) {
      const cleanMsg = String(message).replace(/[^a-zA-Z0-9 ]/g, '').slice(0, 25);
      raw += tlv('62', tlv('08', cleanMsg));
    }
    raw += '6304';
    return raw + this.crc16Ccitt(raw);
  },

  copyToClipboard(text, successMsg = 'Đã sao chép vào bộ nhớ tạm!') {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        this.toast(successMsg);
      }).catch(() => {
        this.fallbackCopyText(text, successMsg);
      });
    } else {
      this.fallbackCopyText(text, successMsg);
    }
  },

  fallbackCopyText(text, successMsg) {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.opacity = '0';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    try {
      document.execCommand('copy');
      this.toast(successMsg);
    } catch (err) {
      this.toast('Không thể sao chép, bạn vui lòng copy thủ công', 'error');
    }
    document.body.removeChild(textArea);
  },

  openVietQRModal(booking) {
    const amount = Number(booking.payment?.amount ?? booking.totalAmount ?? 0);
    const bookingCode = booking.bookingCode || `SZ${booking.id}`;
    const emvPayload = this.generateVietQrPayload({
      bin: '970422',
      accountNo: '6220620056868',
      amount,
      message: bookingCode,
    });

    this.showModal(`
      <div class="p-6 space-y-5">
        <!-- Header -->
        <div class="flex items-center justify-between pb-3.5 border-b border-slate-100">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-800 to-[#0b291a] text-white flex items-center justify-center font-black shadow-xs">
              <svg class="w-5 h-5 text-volt" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                <rect x="3" y="3" width="7" height="7" />
                <rect x="14" y="3" width="7" height="7" />
                <rect x="14" y="14" width="7" height="7" />
                <rect x="3" y="14" width="7" height="7" />
              </svg>
            </div>
            <div>
              <h3 class="font-display font-extrabold text-base text-slate-900 leading-snug">Chuyển khoản VietQR Thanh Toán</h3>
              <p class="text-[11px] text-slate-500">Mã đơn: <strong class="font-mono text-brand-800 font-bold">${bookingCode}</strong> • Giữ sân ${window.SZPaymentPolicy.HOLD_MINUTES} phút</p>
            </div>
          </div>
          <button onclick="app.closeModal(); app.navigate('my-bookings');" class="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition font-bold text-lg">&times;</button>
        </div>

        <!-- QR Display + Transfer Details -->
        <div class="bg-gradient-to-b from-slate-50 via-white to-slate-50 rounded-3xl p-5 border border-slate-200/80 shadow-2xs space-y-4">
          <!-- QR Canvas Box -->
          <div class="flex flex-col items-center">
            <div id="vietqr-code-box" class="w-[210px] h-[210px] bg-white rounded-2xl border-2 border-emerald-800/20 shadow-md p-2 flex items-center justify-center relative overflow-hidden">
              <div class="text-[11px] text-slate-400 font-bold flex items-center gap-1.5 animate-pulse">
                <svg class="w-4 h-4 animate-spin text-brand-700" viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="10" stroke-width="4" stroke="currentColor" stroke-dasharray="32" stroke-linecap="round"/></svg>
                <span>Đang tạo mã VietQR...</span>
              </div>
            </div>
            <div class="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-[#15803d] border border-emerald-200/80 text-[11px] font-bold">
              <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              <span>Quét tự động điền STK & Số tiền trên mọi App Ngân Hàng</span>
            </div>
          </div>

          <!-- Account Transfer Details Cards -->
          <div class="space-y-2 text-xs">
            <!-- Bank row -->
            <div class="flex items-center justify-between p-2.5 rounded-xl bg-white border border-slate-100 shadow-2xs">
              <span class="text-slate-500 font-medium">Ngân hàng thụ hưởng:</span>
              <strong class="text-slate-900 font-extrabold flex items-center gap-1.5">
                <span class="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-black">MB</span>
                <span>MB Bank (Quân Đội)</span>
              </strong>
            </div>

            <!-- Account number row with copy -->
            <div class="flex items-center justify-between p-2.5 rounded-xl bg-white border border-slate-100 shadow-2xs">
              <div>
                <span class="text-slate-500 block text-[11px]">Số tài khoản:</span>
                <span class="font-mono text-brand-900 font-black text-sm tracking-wide">6220620056868</span>
              </div>
              <button onclick="app.copyToClipboard('6220620056868', 'Đã sao chép STK: 6220620056868')" class="tactile-btn px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] flex items-center gap-1 transition">
                <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                <span>Sao chép</span>
              </button>
            </div>

            <!-- Owner name row -->
            <div class="flex items-center justify-between p-2.5 rounded-xl bg-white border border-slate-100 shadow-2xs">
              <span class="text-slate-500 font-medium">Chủ tài khoản:</span>
              <strong class="text-slate-900 font-extrabold">TRIEU QUANG THANH</strong>
            </div>

            <!-- Deposit amount row with copy -->
            <div class="flex items-center justify-between p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-100 shadow-2xs">
              <div>
                <span class="text-emerald-800 block text-[11px] font-semibold">Số tiền cần chuyển:</span>
                <span class="font-black text-[#15803d] text-base tabular-nums">${this.formatVND(amount)}</span>
              </div>
              <button onclick="app.copyToClipboard('${amount}', 'Đã sao chép số tiền: ${amount}')" class="tactile-btn px-2.5 py-1.5 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-900 font-bold text-[11px] flex items-center gap-1 transition">
                <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                <span>Sao chép</span>
              </button>
            </div>

            <!-- Transfer memo row with copy -->
            <div class="flex items-center justify-between p-2.5 rounded-xl bg-amber-50/70 border border-amber-200/80 shadow-2xs">
              <div>
                <span class="text-amber-800 block text-[11px] font-semibold">Nội dung chuyển khoản (Bắt buộc):</span>
                <span class="font-mono text-slate-900 font-black text-sm tracking-wider">${bookingCode}</span>
              </div>
              <button onclick="app.copyToClipboard('${bookingCode}', 'Đã sao chép nội dung: ${bookingCode}')" class="tactile-btn px-2.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-[11px] flex items-center gap-1 transition">
                <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                <span>Sao chép</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Action Buttons -->
        <div class="flex flex-col sm:flex-row gap-2.5 text-xs pt-1">
          <button onclick="app.notifyVietQRTransfer(${booking.id})" class="tactile-btn tactile-btn-primary flex-1 py-3.5 rounded-2xl text-xs font-black shadow-md flex items-center justify-center gap-2">
            <svg class="w-4 h-4 text-volt" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
            <span>Tôi đã chuyển khoản (chờ ADMIN xác nhận)</span>
          </button>
          <button onclick="app.closeModal(); app.navigate('my-bookings');" class="tactile-btn px-5 py-3.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold transition">
            Xem lịch đặt
          </button>
        </div>
      </div>
    `);

    // Render local canvas QR with zero network dependency
    setTimeout(() => {
      const qrBox = document.getElementById('vietqr-code-box');
      if (!qrBox) return;
      qrBox.innerHTML = '';

      if (typeof QRCode !== 'undefined') {
        try {
          new QRCode(qrBox, {
            text: emvPayload,
            width: 194,
            height: 194,
            colorDark: '#0b291a',
            colorLight: '#ffffff',
            correctLevel: QRCode.CorrectLevel.M,
          });

          // Overlay small MB Bank center logo for official aesthetic
          const centerBadge = document.createElement('div');
          centerBadge.className = 'absolute inset-0 flex items-center justify-center pointer-events-none';
          centerBadge.innerHTML = '<div class="w-8 h-8 rounded-lg bg-blue-700 text-white font-black text-[11px] flex items-center justify-center shadow-md border-2 border-white tracking-tighter">MB</div>';
          qrBox.appendChild(centerBadge);
          return;
        } catch (err) {
          console.warn('Local QRCode generator error, falling back to CDN image:', err);
        }
      }

      // Robust fallback image chain
      const fallbackQrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(emvPayload)}`;
      qrBox.innerHTML = `
        <img
          src="${fallbackQrUrl}"
          alt="VietQR MB Bank"
          class="w-[194px] h-[194px] object-contain rounded-xl"
          onerror="this.onerror=null;this.src='https://img.vietqr.io/image/MB-6220620056868-compact2.png?amount=${amount}&addInfo=${encodeURIComponent(bookingCode)}&accountName=TRIEU%20QUANG%20THANH';"
        />
      `;
    }, 60);
  },

  async notifyVietQRTransfer(bookingId) {
    try {
      await api.request(`/payments/${bookingId}/transfer-notice`, { method: 'POST' });
      this.closeModal();
      this.toast('Đã ghi nhận. Vui lòng chờ ADMIN đối chiếu và xác nhận thanh toán.');
      await this.loadNotifications();
      this.navigate('my-bookings');
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  async startBookingPayment(bookingId) {
    const { PAYMENT_METHOD } = window.SZPaymentPolicy;
    const booking = (this.myBookingsList || []).find((x) => Number(x.id) === Number(bookingId));
    const method = booking?.payment?.paymentMethod || PAYMENT_METHOD.VIETQR;
    if (method === PAYMENT_METHOD.VNPAY) {
      await this.payWithVNPay(bookingId);
      return;
    }
    if (method === PAYMENT_METHOD.CASH) {
      this.toast('Đơn thanh toán tiền mặt: vui lòng trả tại sân, ADMIN sẽ xác nhận sau khi thu tiền.', 'info');
      return;
    }
    this.openVietQRModalById(bookingId);
  },

  openVietQRModalById(id) {
    const booking = (this.myBookingsList || []).find((x) => Number(x.id) === Number(id));
    if (booking) {
      this.openVietQRModal(booking);
    } else {
      this.toast('Không tìm thấy thông tin đơn đặt sân', 'error');
    }
  },

  async payWithVNPay(bookingId) {
    try {
      const res = await api.request(`/payments/${bookingId}/vnpay`, { method: 'POST' });
      if (!res.paymentUrl) {
        this.toast('Chưa cấu hình cổng VNPay. Vui lòng chọn VietQR hoặc tiền mặt.', 'error');
        return;
      }
      this.toast(`Đang chuyển tới VNPay cho đơn ${res.bookingCode} (${this.formatVNDRaw(res.amount)})...`, 'info');
      window.location.href = res.paymentUrl;
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  // =========================================================================
  // 5. LỊCH ĐẶT CỦA TÔI — FIGMA "SÂN NHÀ · LỊCH ĐẶT CỦA TÔI"
  // =========================================================================
  myBookingsFilter: 'ALL',
  selectedBookingId: null,

  async renderMyBookings() {
    const container = document.getElementById('app-content');
    const user = api.getCurrentUser();

    if (!user) {
      container.innerHTML = `
        <div class="max-w-xl mx-auto px-4 py-16">
          <div class="bg-white rounded-3xl p-8 border border-slate-200/90 shadow-2xs text-center space-y-4">
            <div class="w-14 h-14 rounded-2xl bg-brand-50 text-brand-700 flex items-center justify-center mx-auto text-2xl">
              📅
            </div>
            <h2 class="text-lg font-black text-slate-900">Vui lòng đăng nhập để xem Lịch đặt của bạn</h2>
            <p class="text-xs text-slate-500 leading-relaxed">
              Đăng nhập tài khoản để theo dõi trạng thái đặt sân, mã QR nhận sân, thanh toán hoặc hủy lịch dễ dàng.
            </p>
            <div class="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button onclick="app.openAuthModal('login')" class="px-5 py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs shadow-xs">
                Đăng nhập ngay
              </button>
              <button onclick="app.navigate('search')" class="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs">
                Tìm sân thể thao
              </button>
            </div>
          </div>
        </div>
      `;
      this.openAuthModal('login');
      return;
    }

    container.innerHTML = `<div class="max-w-7xl mx-auto px-4 py-16 text-center text-xs text-slate-400">Đang tải lịch đặt của bạn...</div>`;

    try {
      const res = await api.request('/bookings/me');
      const allBookings = res.bookings || [];
      this.myBookingsList = allBookings;

      const { BOOKING_STATUS } = window.SZPaymentPolicy;
      let list = allBookings;
      if (this.myBookingsFilter === BOOKING_STATUS.CONFIRMED) {
        list = allBookings.filter((b) => b.status === BOOKING_STATUS.CONFIRMED || b.status === BOOKING_STATUS.PENDING);
      } else if (this.myBookingsFilter === 'FINISHED') {
        list = allBookings.filter((b) => this.isBookingFinished(b));
      } else if (this.myBookingsFilter !== 'ALL') {
        list = allBookings.filter((b) => b.status === this.myBookingsFilter);
      }

      const activeBooking =
        list.find((b) => Number(b.id) === Number(this.selectedBookingId)) ||
        list[0] ||
        allBookings[0] ||
        null;

      container.innerHTML = `
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">

          <!-- Breadcrumbs -->
          <div class="flex items-center gap-2 text-xs text-slate-500">
            <a href="#" onclick="app.navigate('home'); return false;" class="hover:text-brand-700">Trang chủ</a>
            <span>/</span>
            <span class="text-slate-800 font-bold">Lịch đặt của tôi</span>
          </div>

          <!-- FIGMA 3-COLUMN DASHBOARD LAYOUT -->
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

            <!-- Left: User Mini Profile Card (3 cols) -->
            <div class="lg:col-span-3 space-y-4">
              <div class="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-2xs text-center space-y-3">
                <div class="w-16 h-16 rounded-full bg-brand-100 text-brand-800 font-black text-xl flex items-center justify-center mx-auto overflow-hidden">
                  ${
                    user.avatar
                      ? `<img src="${user.avatar}" alt="${user.fullName}" class="w-full h-full object-cover" />`
                      : (user.fullName || 'U').charAt(0).toUpperCase()
                  }
                </div>
                <div>
                  <div class="font-extrabold text-sm text-slate-900">${user.fullName || 'Người dùng'}</div>
                  <div class="text-[11px] text-slate-500">${user.phone || user.email || ''}</div>
                </div>
                <div class="pt-3 border-t border-slate-100 flex justify-around text-center text-xs">
                  <div>
                    <span class="text-slate-400 block text-[10px] uppercase font-bold">Đã đặt</span>
                    <span class="font-black text-slate-900">${allBookings.length}</span>
                  </div>
                  <div>
                    <span class="text-slate-400 block text-[10px] uppercase font-bold">Thành công</span>
                    <span class="font-black text-brand-800">${allBookings.filter((b) => b.status === BOOKING_STATUS.CONFIRMED).length}</span>
                  </div>
                </div>
              </div>

              <!-- Quick Promo Banner -->
              <div class="sannha-hero-bg rounded-3xl p-5 text-white shadow-xs text-xs">
                <span class="text-limeaccent font-bold block mb-1">Thành viên thân thiết</span>
                <p class="text-emerald-100/90 text-[11px] leading-relaxed">
                  Tích điểm mỗi trận đấu để đổi voucher giảm giá sân vào cuối tuần.
                </p>
              </div>
            </div>

            <!-- Middle: Tabs & Bookings List (5 cols) -->
            <div class="lg:col-span-5 space-y-4">
              <div class="flex items-center justify-between">
                <h1 class="text-xl font-black text-slate-900">Lịch đặt của tôi</h1>
                <button onclick="app.navigate('search')" class="px-3.5 py-1.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs">
                  + Đặt thêm sân
                </button>
              </div>

              <!-- Status Tabs (Figma Look: Tất cả, Sắp tới, Hoàn thành, Đã hủy) -->
              <div class="flex items-center gap-1 p-1 bg-slate-100 rounded-2xl text-xs font-bold text-slate-600">
                <button
                  onclick="app.filterMyBookings('ALL')"
                  class="flex-1 py-1.5 rounded-xl transition ${this.myBookingsFilter === 'ALL' ? 'bg-white text-slate-900 shadow-2xs' : 'hover:text-slate-900'}"
                >
                  Tất cả (${allBookings.length})
                </button>
                <button
                  onclick="app.filterMyBookings('${BOOKING_STATUS.CONFIRMED}')"
                  class="flex-1 py-1.5 rounded-xl transition ${this.myBookingsFilter === BOOKING_STATUS.CONFIRMED ? 'bg-white text-slate-900 shadow-2xs' : 'hover:text-slate-900'}"
                >
                  Sắp tới (${allBookings.filter((b) => b.status === BOOKING_STATUS.CONFIRMED || b.status === BOOKING_STATUS.PENDING).length})
                </button>
                <button
                  onclick="app.filterMyBookings('FINISHED')"
                  class="flex-1 py-1.5 rounded-xl transition ${this.myBookingsFilter === 'FINISHED' ? 'bg-white text-slate-900 shadow-2xs' : 'hover:text-slate-900'}"
                >
                  Đã chơi xong (${allBookings.filter((b) => this.isBookingFinished(b)).length})
                </button>
                <button
                  onclick="app.filterMyBookings('${BOOKING_STATUS.CANCELLED}')"
                  class="flex-1 py-1.5 rounded-xl transition ${this.myBookingsFilter === BOOKING_STATUS.CANCELLED ? 'bg-white text-slate-900 shadow-2xs' : 'hover:text-slate-900'}"
                >
                  Đã hủy (${allBookings.filter((b) => b.status === BOOKING_STATUS.CANCELLED).length})
                </button>
              </div>

              <!-- Cards List -->
              ${
                list.length === 0
                  ? `
                <div class="bg-white rounded-3xl p-10 border border-slate-200 text-center space-y-3">
                  <div class="text-xs text-slate-400">Chưa có lịch đặt nào trong mục này.</div>
                  <button onclick="app.navigate('search')" class="px-4 py-2 rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-800 font-bold text-xs">
                    Tìm & đặt sân ngay →
                  </button>
                </div>
              `
                  : `
                <div class="space-y-3">
                  ${list
                    .map((b) => {
                      const isSelected = activeBooking && Number(activeBooking.id) === Number(b.id);

                      return `
                      <div
                        onclick="app.selectBookingForDetail(${b.id})"
                        class="bg-white rounded-3xl p-4 border transition cursor-pointer ${
                          isSelected ? 'border-brand-700 shadow-xs' : 'border-slate-200/90 hover:border-brand-300'
                        }"
                      >
                        <div class="flex items-center justify-between text-[11px] mb-2">
                          <span class="font-mono font-extrabold text-brand-800 bg-brand-50 px-2 py-0.5 rounded-md border border-brand-200">${this.escapeHtml(b.bookingCode)}</span>
                          ${this.renderBookingStatusBadge(b.status)}
                        </div>
                        <h4 class="font-extrabold text-sm text-slate-900">${this.escapeHtml(b.court?.name || 'Sân con')}</h4>
                        <p class="text-[11px] text-slate-500">${this.escapeHtml(b.court?.venue?.name || '')}</p>
                        <div class="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                          <span class="text-slate-600 font-semibold">📅 ${this.formatBookingDate(b.bookingDate)} (${b.startTime}-${b.endTime})</span>
                          <span class="font-black text-brand-800">${this.formatVND(b.totalAmount)}</span>
                        </div>
                      </div>
                    `;
                    })
                    .join('')}
                </div>
              `
              }
            </div>

            <!-- Right: Chi tiết lượt đặt (4 cols) (Figma "Chi tiết lượt đặt" Panel) -->
            <div class="lg:col-span-4 sticky top-20 bg-white rounded-3xl p-6 border border-slate-200/90 shadow-2xs space-y-4 text-xs">
              ${this.renderBookingDetailPanel(activeBooking)}
            </div>

          </div>

        </div>
      `;
    } catch (e) {
      this.toast(e.message, 'error');
      container.innerHTML = `
        <div class="max-w-xl mx-auto px-4 py-16">
          <div class="bg-white rounded-3xl p-8 border border-slate-200 text-center space-y-3">
            <div class="text-sm font-bold text-slate-800">Không thể tải lịch đặt sân</div>
            <p class="text-xs text-slate-500">${e.message || 'Đã có lỗi xảy ra'}</p>
            <button onclick="app.renderMyBookings()" class="px-4 py-2 rounded-xl bg-brand-700 text-white font-bold text-xs">
              Thử lại
            </button>
          </div>
        </div>
      `;
    }
  },

  filterMyBookings(status) {
    this.myBookingsFilter = status;
    this.renderMyBookings();
  },

  isBookingFinished(booking) {
    const policy = window.SZPaymentPolicy;
    if (!policy || !booking || booking.status !== policy.BOOKING_STATUS.CONFIRMED) return false;
    const endAt = policy.toGmt7Instant(
      this.formatBookingDate(booking.bookingDate),
      booking.endTime || '00:00'
    );
    return Boolean(endAt) && endAt.getTime() <= Date.now();
  },

  formatBookingDate(date) {
    return String(date || '').slice(0, 10);
  },

  bookingStatusLabel(status) {
    const labels = (window.SZPaymentPolicy && window.SZPaymentPolicy.BOOKING_STATUS_LABELS) || {};
    return labels[status] || status;
  },

  paymentStatusLabel(status, fallback = '') {
    const labels = (window.SZPaymentPolicy && window.SZPaymentPolicy.PAYMENT_STATUS_LABELS) || {};
    return labels[status || ''] || status || fallback;
  },

  paymentMethodLabel(method) {
    const labels = (window.SZPaymentPolicy && window.SZPaymentPolicy.PAYMENT_METHOD_LABELS) || {};
    return labels[method || ''] || method || '';
  },

  selectBookingForDetail(bookingId) {
    this.selectedBookingId = bookingId;
    this.renderMyBookings();
  },

  renderBookingDetailPanel(b) {
    if (!b) {
      return `<div class="p-8 text-center text-xs text-slate-400">Chọn một đơn đặt sân bên trái để xem chi tiết.</div>`;
    }

    const policy = window.SZPaymentPolicy || {};
    const BS = policy.BOOKING_STATUS || {};
    const PS = policy.PAYMENT_STATUS || {};
    const PM = policy.PAYMENT_METHOD || {};
    const payStatus = b.payment?.status || PS.PENDING;
    const payMethod = b.payment?.paymentMethod || PM.VIETQR;
    const canPay = payStatus === PS.PENDING && b.status === BS.PENDING;
    const canCancel =
      policy.canTransitionBooking(b.status, BS.CANCELLED) &&
      ![PS.REFUND_PENDING, PS.REFUNDED].includes(payStatus);
    const canReview = b.status === BS.CONFIRMED && this.isBookingFinished(b) && !b.review;
    const bookingLabel = this.bookingStatusLabel(b.status);
    const payLabel = this.paymentStatusLabel(payStatus);
    const methodLabel = this.paymentMethodLabel(payMethod);

    return `
      <div class="flex items-center justify-between pb-3 border-b border-slate-100">
        <h3 class="font-extrabold text-sm text-slate-900">Chi tiết lượt đặt</h3>
        <span class="font-mono font-bold text-brand-800 text-xs">${b.bookingCode}</span>
      </div>

      <!-- Ticket QR Badge -->
      <div class="p-4 rounded-2xl bg-slate-50 border border-slate-100 text-center space-y-2">
        <div class="font-black text-sm text-slate-900">${b.court?.name || 'Sân con'}</div>
        <div class="text-[11px] text-slate-500">${b.court?.venue?.name || ''}</div>
        <div class="font-mono text-lg font-black tracking-widest text-brand-800 bg-white py-2 rounded-xl border border-dashed border-slate-200">
          ${b.bookingCode}
        </div>
        <span class="text-[10px] text-slate-400 block">Đưa mã này cho nhân viên khi đến sân</span>
      </div>

      <div class="space-y-2 text-slate-600">
        <div class="flex justify-between">
          <span>Ngày chơi:</span>
          <strong class="text-slate-900">${this.formatBookingDate(b.bookingDate)}</strong>
        </div>
        <div class="flex justify-between">
          <span>Khung giờ:</span>
          <strong class="text-brand-800">${b.startTime} - ${b.endTime}</strong>
        </div>
        <div class="flex justify-between">
          <span>Trạng thái:</span>
          <span class="font-bold text-slate-900">${bookingLabel}</span>
        </div>
        <div class="flex justify-between">
          <span>Thanh toán:</span>
          <span class="font-bold text-slate-900">${payLabel} (${methodLabel})</span>
        </div>
        <div class="flex justify-between pt-2 border-t border-slate-100">
          <span>Tổng tiền:</span>
          <strong class="text-base font-black text-brand-800">${this.formatVND(b.totalAmount)}</strong>
        </div>
      </div>

      <!-- Actions -->
      <div class="pt-2 space-y-2">
        ${
          canPay
            ? `
          <button onclick="app.startBookingPayment(${b.id})" class="tactile-btn tactile-btn-primary w-full py-2.5 rounded-xl text-xs font-black shadow-xs flex items-center justify-center gap-1.5">
            <svg class="w-4 h-4 text-volt" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
            <span>Thanh toán ${this.formatVND(b.payment?.amount ?? b.totalAmount)}</span>
          </button>
        `
            : ''
        }
        ${
          canReview
            ? `
          <button onclick="app.openReviewModal(${b.id}, '${b.bookingCode}')" class="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs">
            ⭐ Viết đánh giá sân
          </button>
        `
            : ''
        }
        ${
          canCancel
            ? `
          <button onclick="app.cancelMyBooking(${b.id})" class="w-full py-2.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 font-bold text-xs">
            Hủy lịch đặt sân
          </button>
        `
            : ''
        }
      </div>
    `;
  },

  async cancelMyBooking(bookingId) {
    if (!confirm(`Bạn có chắc chắn muốn hủy lịch đặt sân này? Hủy trước giờ chơi tối thiểu ${window.SZPaymentPolicy.REFUND_MIN_HOURS} tiếng sẽ được hoàn 100% số tiền đã thanh toán.`)) {
      return;
    }
    try {
      const res = await api.request(`/bookings/${bookingId}/cancel`, { method: 'POST' });
      const refund = res && res.refund;
      this.toast(
        refund && refund.eligible
          ? `Đã hủy lịch. ADMIN sẽ chuyển hoàn ${this.formatVNDRaw(refund.refundAmount)}.`
          : 'Đã hủy lịch đặt sân thành công',
        'success'
      );
      this.renderMyBookings();
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  openReviewModal(bookingId, bookingCode) {
    this.showModal(`
      <div class="p-6">
        <div class="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
          <h3 class="text-base font-extrabold text-slate-900">⭐ Đánh Giá Trải Nghiệm Sân (${bookingCode})</h3>
          <button onclick="app.closeModal()" class="text-slate-400 hover:text-slate-600 font-bold text-lg">&times;</button>
        </div>

        <div class="space-y-4 text-xs">
          <div>
            <label class="block font-bold text-slate-700 mb-1">Mức độ hài lòng (Số sao)</label>
            <select id="review-rating" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold text-amber-600">
              <option value="5">★★★★★ — 5 sao (Tuyệt vời)</option>
              <option value="4">★★★★☆ — 4 sao (Tốt)</option>
              <option value="3">★★★☆☆ — 3 sao (Bình thường)</option>
              <option value="2">★★☆☆☆ — 2 sao (Kém)</option>
              <option value="1">★☆☆☆☆ — 1 sao (Rất tệ)</option>
            </select>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Nhận xét chi tiết về mặt sân, ánh sáng, dịch vụ</label>
            <textarea id="review-comment" rows="3" placeholder="Mặt sân mới, đèn sáng không chói, chủ sân nhiệt tình..." class="w-full px-3 py-2 rounded-xl border border-slate-200"></textarea>
          </div>
          <button onclick="app.submitReview(${bookingId})" class="w-full py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs">
            Gửi Đánh Giá
          </button>
        </div>
      </div>
    `);
  },

  async submitReview(bookingId) {
    const rating = document.getElementById('review-rating')?.value || 5;
    const comment = document.getElementById('review-comment')?.value || '';
    if (!comment.trim()) {
      this.toast('Vui lòng nhập nội dung nhận xét!', 'error');
      return;
    }
    try {
      await api.request('/reviews', {
        method: 'POST',
        body: JSON.stringify({ bookingId, rating, comment }),
      });
      this.closeModal();
      this.toast('Cảm ơn bạn đã gửi đánh giá! Điểm trung bình cụm sân đã được cập nhật.');
      this.renderMyBookings();
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  // =========================================================================
  // 6. KHU VỰC QUẢN TRỊ HỆ THỐNG (ADMIN DASHBOARD)
  // =========================================================================
  async adminConfirmPayment(bookingId) {
    if (!confirm('Xác nhận đã thu đủ tiền của đơn này? Thao tác này sẽ chuyển đơn sang CONFIRMED.')) {
      return;
    }
    try {
      await api.request(`/payments/${bookingId}/confirm`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      this.toast('Đã xác nhận thanh toán và chuyển đơn sang CONFIRMED');
      this.renderAdminDashboard();
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  async adminConfirmRefund(bookingId) {
    if (!confirm('Xác nhận đã chuyển khoản hoàn tiền cho khách?')) {
      return;
    }
    try {
      await api.request(`/payments/${bookingId}/refund/confirm`, { method: 'POST' });
      this.toast('Đã xác nhận hoàn tiền cho khách');
      this.renderAdminDashboard();
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  async toggleCourtMaintenance(courtId, currentStatus) {
    const nextStatus = currentStatus === 'ACTIVE' ? 'MAINTENANCE' : 'ACTIVE';
    try {
      await api.request(`/courts/${courtId}`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus }),
      });
      this.toast(`Đã cập nhật trạng thái sân con sang ${nextStatus}`);
      this.renderAdminDashboard();
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  async adminDeleteCourt(courtId) {
    if (!confirm('Bạn có chắc muốn xóa sân con này?')) return;
    try {
      await api.request(`/courts/${courtId}`, { method: 'DELETE' });
      this.toast('Đã xóa sân con thành công');
      this.renderAdminDashboard();
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  openCreateVenueModal() {
    this.showModal(`
      <div class="p-6">
        <div class="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
          <h3 class="text-base font-extrabold text-slate-900">🏟️ Đăng Ký Cụm Sân Mới</h3>
          <button onclick="app.closeModal()" class="text-slate-400 hover:text-slate-600 font-bold text-lg">&times;</button>
        </div>
        <div class="space-y-3 text-xs">
          <div>
            <label class="block font-bold text-slate-700 mb-1">Tên cụm sân</label>
            <input id="new-venue-name" type="text" placeholder="VD: Sân Bóng Gia Định" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Môn thể thao</label>
              <select id="new-venue-sport" class="w-full px-3 py-2 rounded-xl border border-slate-200">
                ${this.sports.map((s) => `<option value="${s.id}">${s.name}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Quận / Huyện</label>
              <input id="new-venue-district" type="text" value="Cầu Giấy" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Địa chỉ chi tiết</label>
            <input id="new-venue-address" type="text" placeholder="Số nhà, đường phố..." class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div class="grid grid-cols-3 gap-2">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Số điện thoại</label>
              <input id="new-venue-phone" type="text" value="0987654321" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Giờ mở cửa</label>
              <input id="new-venue-open" type="text" value="06:00" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Giờ đóng cửa</label>
              <input id="new-venue-close" type="text" value="23:00" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
          </div>
          <button onclick="app.submitCreateVenue()" class="w-full py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs">
            Gửi Tạo Cụm Sân
          </button>
        </div>
      </div>
    `);
  },

  async submitCreateVenue() {
    const name = document.getElementById('new-venue-name')?.value;
    const sportId = document.getElementById('new-venue-sport')?.value;
    const district = document.getElementById('new-venue-district')?.value;
    const address = document.getElementById('new-venue-address')?.value;
    const phone = document.getElementById('new-venue-phone')?.value;
    const openTime = document.getElementById('new-venue-open')?.value;
    const closeTime = document.getElementById('new-venue-close')?.value;

    try {
      await api.request('/venues', {
        method: 'POST',
        body: JSON.stringify({
          name,
          sportId,
          district,
          address,
          phone,
          openTime,
          closeTime,
          facilityIds: [1, 2, 3],
        }),
      });
      this.closeModal();
      this.toast('Đã tạo cụm sân mới thành công!');
      await this.loadInitialData();
      this.renderAdminDashboard();
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  openCreateCourtModal(defaultVenueId) {
    const myVenues = (this.adminManagedVenues && this.adminManagedVenues.length > 0) ? this.adminManagedVenues : (this.venues || []);
    const venueOptionsHtml = myVenues
      .map(
        (v) =>
          `<option value="${v.id}" ${Number(v.id) === Number(defaultVenueId) ? 'selected' : ''}>#${v.id} — ${v.name} (Quận ${v.district})</option>`
      )
      .join('');

    this.showModal(`
      <div class="p-6">
        <div class="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
          <h3 class="text-base font-extrabold text-slate-900">➕ Thêm Sân Con & Bảng Giá</h3>
          <button onclick="app.closeModal()" class="text-slate-400 hover:text-slate-600 font-bold text-lg">&times;</button>
        </div>
        <div class="space-y-3 text-xs">
          <div>
            <label class="block font-bold text-slate-700 mb-1">Chọn Cụm sân</label>
            <select id="new-court-venue-id" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold text-slate-800 focus:outline-none">
              ${venueOptionsHtml}
            </select>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Tên sân con</label>
            <input id="new-court-name" type="text" placeholder="VD: Sân 7 người số 1" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Loại mặt sân</label>
            <input id="new-court-type" type="text" value="Cỏ nhân tạo 50mm" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Giá thường (06:00-17:00)</label>
              <input id="new-court-price-normal" type="number" value="250000" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Giá cao điểm (17:00-23:00)</label>
              <input id="new-court-price-peak" type="number" value="400000" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
          </div>
          <button onclick="app.submitCreateCourt()" class="w-full py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs">
            Lưu Sân Con
          </button>
        </div>
      </div>
    `);
  },

  async submitCreateCourt() {
    const venueId = document.getElementById('new-court-venue-id')?.value;
    const name = document.getElementById('new-court-name')?.value;
    const courtType = document.getElementById('new-court-type')?.value;
    const normalPrice = Number(document.getElementById('new-court-price-normal')?.value || 250000);
    const peakPrice = Number(document.getElementById('new-court-price-peak')?.value || 400000);

    try {
      await api.request('/courts', {
        method: 'POST',
        body: JSON.stringify({
          venueId,
          name,
          courtType,
          isCovered: true,
          priceRules: [
            { name: 'Giờ thường', startTime: '06:00', endTime: '17:00', price: normalPrice, isPeak: false },
            { name: 'Giờ vàng cao điểm', startTime: '17:00', endTime: '23:00', price: peakPrice, isPeak: true },
          ],
        }),
      });
      this.closeModal();
      this.toast('Đã thêm sân con thành công!');
      this.renderAdminDashboard();
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  async renderAdminDashboard() {
    const container = document.getElementById('app-content');
    container.innerHTML = `<div class="max-w-7xl mx-auto px-4 py-10 text-center text-xs text-slate-400">Đang tải Admin Dashboard...</div>`;

    try {
      const [statsRes, usersRes, venuesRes, managedVenuesRes, bookingsRes] = await Promise.all([
        api.request('/admin/stats'),
        api.request('/admin/users'),
        api.request('/admin/venues'),
        api.request('/venues/owner/me'),
        api.request('/bookings/owner'),
      ]);

      const summary = statsRes.summary || {};
      const users = usersRes.users || [];
      const passwordMode = usersRes.passwordMode || 'PLAIN';
      const allVenues = venuesRes.venues || [];
      const managedVenues = managedVenuesRes.venues || [];
      this.adminManagedVenues = managedVenues;
      const bookings = bookingsRes.bookings || [];
      const totalCourts = managedVenues.reduce((sum, v) => sum + (v.courts?.length || 0), 0);

      container.innerHTML = `
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 class="text-2xl font-black text-slate-900">Quản Trị Hệ Thống (Admin)</h1>
              <p class="text-xs text-slate-500 mt-1">Quản lý cụm sân, sân con, lịch đặt thanh toán, kiểm duyệt cụm sân và tài khoản người dùng</p>
            </div>
            <div class="flex gap-2 shrink-0">
              <button onclick="app.openCreateVenueModal()" class="px-4 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-bold shadow-xs">
                + Thêm Cụm Sân Mới
              </button>
              <button onclick="app.openCreateCourtModal(${managedVenues[0]?.id || ''})" class="px-4 py-2 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-bold">
                + Thêm Sân Con
              </button>
            </div>
          </div>

          <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div class="bg-white p-5 rounded-3xl border border-slate-200">
              <span class="text-xs text-slate-500">Tài khoản</span>
              <div class="text-xl font-black text-slate-900 mt-1">${summary.totalUsers || users.length}</div>
            </div>
            <div class="bg-white p-5 rounded-3xl border border-slate-200">
              <span class="text-xs text-slate-500">Cụm sân / Sân con</span>
              <div class="text-xl font-black text-slate-900 mt-1">${summary.totalVenues || allVenues.length} / ${totalCourts} sân</div>
            </div>
            <div class="bg-white p-5 rounded-3xl border border-slate-200">
              <span class="text-xs text-slate-500">Chờ duyệt</span>
              <div class="text-xl font-black text-amber-600 mt-1">${summary.pendingVenues || 0}</div>
            </div>
            <div class="bg-white p-5 rounded-3xl border border-slate-200">
              <span class="text-xs text-slate-500">Doanh thu hệ thống</span>
              <div class="text-xl font-black text-brand-800 mt-1">${this.formatVND(summary.totalRevenue)}</div>
            </div>
          </div>

          <!-- Bookings Table -->
          <div class="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-2xs">
            <h2 class="text-base font-extrabold text-slate-900 mb-4">📋 Lịch Đặt & Xác Nhận Thanh Toán</h2>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse text-xs">
                <thead>
                  <tr class="border-b border-slate-200 text-slate-400 uppercase">
                    <th class="py-2.5 px-2">Mã đơn</th>
                    <th class="py-2.5 px-2">Khách hàng</th>
                    <th class="py-2.5 px-2">Sân con</th>
                    <th class="py-2.5 px-2">Ngày & Giờ</th>
                    <th class="py-2.5 px-2">Tổng tiền</th>
                    <th class="py-2.5 px-2">Trạng thái</th>
                    <th class="py-2.5 px-2 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${bookings
                    .map(
                      (b) => `
                    <tr class="hover:bg-slate-50">
                      <td class="py-2.5 px-2 font-mono font-bold text-brand-800">${this.escapeHtml(b.bookingCode)}</td>
                      <td class="py-2.5 px-2">
                        <div class="font-bold text-slate-900">${this.escapeHtml(b.user?.fullName || 'Khách hàng')}</div>
                        <div class="text-slate-400 text-[11px]">${this.escapeHtml(b.user?.phone || '')}</div>
                      </td>
                      <td class="py-2.5 px-2 font-semibold text-slate-800">${this.escapeHtml(b.court?.name || '')}</td>
                      <td class="py-2.5 px-2">${this.formatBookingDate(b.bookingDate)} <strong class="text-brand-800">${b.startTime}-${b.endTime}</strong></td>
                      <td class="py-2.5 px-2 font-black">${this.formatVND(b.totalAmount)}</td>
                      <td class="py-2.5 px-2">
                        ${this.renderBookingStatusBadge(b.status)}
                        <div class="text-[10px] mt-0.5 ${
                          b.payment?.status === window.SZPaymentPolicy.PAYMENT_STATUS.PAID
                            ? 'text-emerald-700 font-bold'
                            : b.payment?.status === window.SZPaymentPolicy.PAYMENT_STATUS.REFUND_PENDING
                              ? 'text-amber-700 font-bold'
                              : 'text-slate-500'
                        }">
                          ${this.paymentStatusLabel(b.payment?.status, 'Chưa thanh toán')}
                          • ${this.paymentMethodLabel(b.payment?.paymentMethod)}
                        </div>
                      </td>
                      <td class="py-2.5 px-2 text-right space-x-1">
                        ${
                          b.payment?.status === window.SZPaymentPolicy.PAYMENT_STATUS.PENDING &&
                          b.status === window.SZPaymentPolicy.BOOKING_STATUS.PENDING
                            ? `<button onclick="app.adminConfirmPayment(${b.id})" class="px-2.5 py-1 rounded-lg bg-brand-700 text-white font-bold">Xác nhận đã thu tiền</button>`
                            : ''
                        }
                        ${
                          b.payment?.status === window.SZPaymentPolicy.PAYMENT_STATUS.REFUND_PENDING
                            ? `<button onclick="app.adminConfirmRefund(${b.id})" class="px-2.5 py-1 rounded-lg bg-amber-500 text-white font-bold">Xác nhận hoàn tiền</button>`
                            : ''
                        }
                      </td>
                    </tr>
                  `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>

          <!-- Venue & Courts Management -->
          <div class="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-2xs">
            <h2 class="text-base font-extrabold text-slate-900 mb-4">Quản Lý Cụm Sân & Sân Con</h2>
            <div class="space-y-4">
              ${managedVenues
                .map(
                  (v) => `
                <div class="p-4 rounded-2xl border border-slate-200 bg-slate-50/50">
                  <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div>
                      <span class="font-extrabold text-sm text-slate-900">${v.name}</span>
                      <span class="ml-2 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        v.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                      }">${v.status}</span>
                      <p class="text-xs text-slate-500 mt-0.5">📍 ${v.address}, ${v.district} • 🕒 ${v.openTime} - ${v.closeTime}</p>
                    </div>
                    <button onclick="app.openCreateCourtModal(${v.id})" class="px-3 py-1.5 rounded-xl bg-brand-700 text-white text-xs font-bold">
                      + Thêm sân con
                    </button>
                  </div>

                  <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                    ${(v.courts || [])
                      .map(
                        (c) => `
                      <div class="bg-white p-3.5 rounded-2xl border border-slate-200 flex items-center justify-between text-xs">
                        <div>
                          <div class="font-bold text-slate-800">${c.name} <span class="font-normal text-slate-400">(${c.courtType})</span></div>
                          <div class="text-[11px] text-slate-500 mt-0.5">
                            ${(c.priceRules || []).map((r) => `${r.startTime}-${r.endTime}: ${this.formatVNDShort(r.price)}`).join(' | ')}
                          </div>
                        </div>
                        <div class="flex items-center gap-1.5">
                          <button onclick="app.toggleCourtMaintenance(${c.id}, '${c.status}')" class="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                            ${c.status === 'ACTIVE' ? 'Bảo trì' : 'Mở lại'}
                          </button>
                          <button onclick="app.adminDeleteCourt(${c.id})" class="px-2.5 py-1 rounded-lg bg-red-50 text-red-600 font-semibold">
                            Xóa
                          </button>
                        </div>
                      </div>
                    `
                      )
                      .join('')}
                  </div>
                </div>
              `
                )
                .join('')}
            </div>
          </div>

          <!-- Users & SQL Password Mode Toggle Section -->
          <div class="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-2xs space-y-4">
            <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <div class="flex items-center gap-2.5">
                  <h2 class="text-base font-extrabold text-slate-900">Quản Lý Tài Khoản & Mật Khẩu SQL Server</h2>
                  ${
                    passwordMode === 'BCRYPT'
                      ? '<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">🔐 Đang Mã hóa Bcrypt ($2a$10$...)</span>'
                      : '<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">🔓 Đang hiển thị Chữ rõ (Plain Text)</span>'
                  }
                </div>
                <p class="text-xs text-slate-500 mt-1">
                  Chuyển đổi 1 chạm giữa <strong>Chữ rõ</strong> (để đọc trực tiếp trong bảng <code>dbo.users</code> của SSMS) và <strong>Mã hóa Bcrypt</strong> (chuẩn bảo mật khi bảo vệ đồ án).
                </p>
              </div>

              <div class="flex items-center gap-2 shrink-0 bg-slate-100 p-1.5 rounded-2xl">
                <button
                  onclick="app.adminTogglePasswordMode('PLAIN')"
                  class="px-3.5 py-2 rounded-xl text-xs font-extrabold transition flex items-center gap-1.5 ${
                    passwordMode === 'PLAIN'
                      ? 'bg-[#15803d] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }"
                >
                  <span>🔓</span>
                  <span>Chữ rõ (Đọc mật khẩu)</span>
                </button>
                <button
                  onclick="app.adminTogglePasswordMode('BCRYPT')"
                  class="px-3.5 py-2 rounded-xl text-xs font-extrabold transition flex items-center gap-1.5 ${
                    passwordMode === 'BCRYPT'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }"
                >
                  <span>🔐</span>
                  <span>Mã hóa Bcrypt ($2a$10$...)</span>
                </button>
              </div>
            </div>

            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse text-xs">
                <thead>
                  <tr class="border-b border-slate-200 text-slate-400 uppercase">
                    <th class="py-2.5 px-2">ID</th>
                    <th class="py-2.5 px-2">Họ và tên</th>
                    <th class="py-2.5 px-2">Email / SĐT</th>
                    <th class="py-2.5 px-2">Vai trò</th>
                    <th class="py-2.5 px-2">🔑 Mật khẩu gốc (Đọc được)</th>
                    <th class="py-2.5 px-2">🗄️ Cột <code>password</code> trong SQL Server</th>
                    <th class="py-2.5 px-2">Trạng thái</th>
                    <th class="py-2.5 px-2 text-right">Hành động</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${users
                    .map((u) => {
                      const roleName = u.role?.name || u.role || window.SZRoles.ROLES.CUSTOMER;
                      const isHashed = String(u.password || '').startsWith('$2');
                      const readablePwd = u.plainPassword || (!isHashed ? u.password : 'password123');
                      return `
                        <tr class="hover:bg-slate-50/70">
                          <td class="py-2.5 px-2 font-mono font-bold">#${u.id}</td>
                          <td class="py-2.5 px-2 font-bold text-slate-900">${u.fullName}</td>
                          <td class="py-2.5 px-2">
                            <div class="font-semibold text-slate-700">${u.email}</div>
                            <div class="text-[11px] text-slate-400">${u.phone || ''}</div>
                          </td>
                          <td class="py-2.5 px-2">
                            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              roleName === window.SZRoles.ROLES.ADMIN
                                ? 'bg-sky-100 text-sky-800'
                                : 'bg-slate-100 text-slate-700'
                            }">${roleName}</span>
                          </td>
                          <td class="py-2.5 px-2">
                            <code class="px-2.5 py-1 rounded-lg font-mono text-xs font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-200 inline-block">
                              ${readablePwd}
                            </code>
                          </td>
                          <td class="py-2.5 px-2">
                            <code class="px-2.5 py-1 rounded-lg font-mono text-[11px] font-bold border inline-block max-w-[240px] truncate ${
                              isHashed
                                ? 'bg-amber-50 text-amber-900 border-amber-200'
                                : 'bg-slate-50 text-slate-700 border-slate-200'
                            }" title="${u.password || ''}">
                              ${u.password || ''}
                            </code>
                          </td>
                          <td class="py-2.5 px-2">
                            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              u.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'
                            }">${u.status}</span>
                          </td>
                          <td class="py-2.5 px-2 text-right">
                            ${
                              u.status === 'ACTIVE'
                                ? `<button onclick="app.adminUpdateUserStatus(${u.id}, 'BANNED')" class="px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 font-bold">Khóa</button>`
                                : `<button onclick="app.adminUpdateUserStatus(${u.id}, 'ACTIVE')" class="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold">Mở khóa</button>`
                            }
                          </td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>

          <!-- Venues Table -->
          <div class="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-2xs">
            <h2 class="text-base font-extrabold text-slate-900 mb-4">Duyệt Cụm Sân</h2>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse text-xs">
                <thead>
                  <tr class="border-b border-slate-200 text-slate-400 uppercase">
                    <th class="py-2.5 px-2">ID</th>
                    <th class="py-2.5 px-2">Tên sân</th>
                    <th class="py-2.5 px-2">Môn</th>
                    <th class="py-2.5 px-2">Chủ sân</th>
                    <th class="py-2.5 px-2">Trạng thái</th>
                    <th class="py-2.5 px-2 text-right">Hành động</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${allVenues
                    .map(
                      (v) => `
                    <tr>
                      <td class="py-2.5 px-2 font-mono">#${v.id}</td>
                      <td class="py-2.5 px-2 font-bold">${v.name} (${v.district})</td>
                      <td class="py-2.5 px-2">${v.sport?.name || ''}</td>
                      <td class="py-2.5 px-2">${v.owner?.fullName || ''}</td>
                      <td class="py-2.5 px-2"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100">${v.status}</span></td>
                      <td class="py-2.5 px-2 text-right space-x-1">
                        <button onclick="app.adminUpdateVenueStatus(${v.id}, 'APPROVED')" class="px-2.5 py-1 rounded-lg bg-brand-700 text-white font-bold">Duyệt</button>
                        <button onclick="app.adminUpdateVenueStatus(${v.id}, 'REJECTED')" class="px-2.5 py-1 rounded-lg bg-red-50 text-red-600 font-bold">Từ chối</button>
                      </td>
                    </tr>
                  `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  async adminUpdateVenueStatus(venueId, status) {
    try {
      await api.request(`/admin/venues/${venueId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      this.toast(`Đã cập nhật trạng thái sang ${status}`);
      await this.loadInitialData();
      this.renderAdminDashboard();
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  async adminTogglePasswordMode(mode) {
    try {
      await api.request('/admin/users/password-mode', {
        method: 'POST',
        body: JSON.stringify({ mode }),
      });
      this.toast(
        mode === 'BCRYPT'
          ? '🔐 Đã chuyển toàn bộ mật khẩu trong SQL Server sang mã hóa Bcrypt ($2a$10$...)'
          : '🔓 Đã chuyển toàn bộ mật khẩu trong SQL Server sang Chữ rõ (Plain Text)'
      );
      this.renderAdminDashboard();
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  async adminUpdateUserStatus(userId, status) {
    try {
      await api.request(`/admin/users/${userId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      this.toast(`Đã cập nhật trạng thái tài khoản sang ${status}`);
      this.renderAdminDashboard();
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  // =========================================================================
  // 7. LÊN KÈO & TÌM ĐỐI THỦ (MATCHMAKING & FIND OPPONENTS)
  // =========================================================================
  renderMatchCards(matches, isHomeWidget = false) {
    if (!matches || matches.length === 0) {
      return `
        <div class="col-span-full py-12 px-6 bg-white rounded-3xl border border-dashed border-slate-300 text-center space-y-3">
          <div class="w-12 h-12 rounded-2xl bg-brand-50 text-brand-700 mx-auto flex items-center justify-center">
            <svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/></svg>
          </div>
          <h3 class="text-sm font-extrabold text-slate-800">Chưa có kèo nào phù hợp với bộ lọc</h3>
          <p class="text-xs text-slate-500 max-w-sm mx-auto">Bạn có sân nhưng thiếu người hoặc đang muốn tìm đối tác giao hữu? Hãy là người đầu tiên tạo kèo!</p>
          <button onclick="app.openCreateMatchModal()" class="tactile-btn tactile-btn-primary px-5 py-2.5 rounded-2xl text-xs font-bold shadow-xs">
            <span>+</span>
            <span>Đăng kèo giao lưu ngay</span>
          </button>
        </div>
      `;
    }

    return matches.map((m) => {
      const isFull = m.status === 'FULL';
      const isCancelled = m.status === 'CANCELLED';
      const isFindingRival = m.matchType === 'TIM_DOI_THU';
      const typeBadge = isFindingRival
        ? '<span class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-900 border border-amber-200">Tìm đối thủ</span>'
        : '<span class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-900 border border-emerald-200">Ghép người</span>';

      const statusBadge = isCancelled
        ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500">Đã hủy</span>'
        : isFull
        ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700">Đã chốt đủ</span>'
        : '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>Đang nhận</span>';

      const currentJoined = Number(m.joinedCount) || 1;
      const maxCount = Number(m.maxCount) || 4;
      const progressPercent = Math.min(100, Math.round((currentJoined / maxCount) * 100));

      const venueObj = this.venues.find(v => v.id === m.venueId || v.name.toLowerCase().includes((m.venueName || '').toLowerCase()));
      const venueDetailLink = venueObj
        ? `<button onclick="app.navigate('venue-detail', '${venueObj.slug}')" class="text-[11px] font-bold text-[#15803d] hover:underline shrink-0">Xem sân</button>`
        : '';

      const sportSlug = venueObj?.sport?.slug || 'cau-long';

      return `
        <div class="bento-card-interactive p-5 flex flex-col justify-between group">
          <div>
            <!-- Top Row: Sport icon & Badges -->
            <div class="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div class="flex items-center gap-2 min-w-0">
                <span class="w-9 h-9 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center shrink-0 border border-brand-100 shadow-2xs">
                  ${this.getSportSvg(sportSlug, 'w-4 h-4')}
                </span>
                <div class="min-w-0">
                  <span class="font-display font-extrabold text-xs text-slate-900 block truncate">${m.sportName || 'Thể thao'}</span>
                  <span class="text-[10px] text-slate-400 block truncate flex items-center gap-0.5">
                    ${this.getUiSvg('pin', 'w-2.5 h-2.5 text-brand-700')}
                    <span>Quận ${m.district || 'Hà Nội'}</span>
                  </span>
                </div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                ${typeBadge}
                ${statusBadge}
              </div>
            </div>

            <!-- Match Title -->
            <h3 class="font-display font-extrabold text-sm text-slate-900 mt-3 line-clamp-2 leading-snug group-hover:text-[#15803d] transition">
              ${m.title}
            </h3>

            <!-- Venue & Time info -->
            <div class="mt-3 space-y-1.5 text-xs text-slate-600 bg-slate-50/70 p-3 rounded-2xl border border-slate-100">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-1.5 min-w-0">
                  <svg class="w-3.5 h-3.5 text-slate-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="12" y1="4" x2="12" y2="20"/><circle cx="12" cy="12" r="3"/></svg>
                  <span class="font-bold text-slate-800 truncate">${m.venueName}</span>
                </div>
                ${venueDetailLink}
              </div>
              <div class="flex items-center gap-1.5">
                ${this.getUiSvg('clock', 'w-3.5 h-3.5 text-slate-400')}
                <span class="font-semibold text-slate-800">
                  ${m.startTime} - ${m.endTime} • <span class="text-slate-500">${m.date}</span>
                </span>
              </div>
              <div class="flex items-center justify-between gap-2 text-[11px] pt-1 border-t border-slate-200/60">
                <span class="text-slate-500">Trình độ: <strong class="text-slate-800">${m.level}</strong></span>
                <span class="text-[#0f3d26] font-bold">${m.costType}</span>
              </div>
            </div>

            <!-- Member Progress Bar -->
            <div class="mt-3.5">
              <div class="flex items-center justify-between text-[11px] mb-1">
                <span class="font-bold text-slate-700">
                  ${isFindingRival ? 'Tình trạng đối tác' : 'Số thành viên đã tham gia'}:
                </span>
                <span class="font-extrabold ${isFull ? 'text-red-600' : 'text-[#15803d]'}">
                  ${currentJoined}/${maxCount} ${isFindingRival ? 'đội' : 'người'} ${isFull ? '(Đủ)' : `(Thiếu ${m.neededCount})`}
                </span>
              </div>
              <div class="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                <div class="h-full rounded-full transition-all duration-500 ${isFull ? 'bg-red-500' : 'bg-[#15803d]'}" style="width: ${progressPercent}%"></div>
              </div>
            </div>

            <!-- Note / Quote from Creator -->
            ${m.note ? `
              <div class="mt-3 text-[11px] text-slate-600 bg-emerald-50/40 p-2.5 rounded-xl border border-emerald-100/60 italic line-clamp-2">
                “${m.note}”
              </div>
            ` : ''}

            <!-- Creator & Participants list -->
            <div class="mt-3.5 flex items-center justify-between gap-2 text-xs">
              <div class="flex items-center gap-2 min-w-0">
                <div class="w-7 h-7 rounded-full bg-[#0f3d26] text-limeaccent font-extrabold text-[10px] flex items-center justify-center shrink-0 shadow-2xs">
                  ${m.creatorAvatar || 'SN'}
                </div>
                <div class="min-w-0">
                  <div class="text-[11px] font-bold text-slate-800 truncate">${m.creatorName || 'Chủ kèo'}</div>
                  <div class="text-[10px] text-slate-400">Đội trưởng lên kèo</div>
                </div>
              </div>
              <div class="flex -space-x-1.5 overflow-hidden">
                ${(m.participants || []).slice(0, 3).map(p => `
                  <div class="inline-block h-6 w-6 rounded-full ring-2 ring-white bg-slate-200 text-slate-700 text-[9px] font-black flex items-center justify-center" title="${p.name}">
                    ${(p.name || 'U').slice(0, 1).toUpperCase()}
                  </div>
                `).join('')}
              </div>
            </div>
          </div>

          <!-- Actions Footer -->
          <div class="mt-4 pt-3 border-t border-slate-100 grid grid-cols-2 gap-2">
            ${isFull || isCancelled ? `
              <button disabled class="col-span-1 py-2 px-3 rounded-xl bg-slate-100 text-slate-400 font-bold text-xs cursor-not-allowed">
                ${isCancelled ? 'Đã hủy' : 'Đã đủ người'}
              </button>
            ` : `
              <button onclick="app.openJoinMatchModal(${m.id})" class="tactile-btn tactile-btn-primary col-span-1 py-2 px-3 rounded-xl text-xs font-bold shadow-xs">
                <span>Vào kèo ngay</span>
              </button>
            `}
            <a href="tel:${m.creatorPhone}" class="tactile-btn tactile-btn-secondary col-span-1 py-2 px-3 rounded-xl text-xs font-bold text-center no-underline">
              ${this.getUiSvg('phone', 'w-3 h-3 text-slate-600')}
              <span>Gọi / Zalo</span>
            </a>
          </div>
        </div>
      `;
    }).join('');
  },

  async renderMatchmakingPage() {
    const container = document.getElementById('app-content');
    container.innerHTML = `
      <div class="max-w-7xl mx-auto px-4 py-16 text-center text-xs text-slate-400">
        Đang tải chợ kèo thể thao & tìm kiếm đối thủ...
      </div>
    `;

    try {
      // Build query string from this.matchFilters
      const params = new URLSearchParams();
      if (this.matchFilters.sport && this.matchFilters.sport !== 'all') params.set('sport', this.matchFilters.sport);
      if (this.matchFilters.district && this.matchFilters.district !== 'all') params.set('district', this.matchFilters.district);
      if (this.matchFilters.type && this.matchFilters.type !== 'all') params.set('type', this.matchFilters.type);
      if (this.matchFilters.level && this.matchFilters.level !== 'all') params.set('level', this.matchFilters.level);
      if (this.matchFilters.search) params.set('search', this.matchFilters.search);

      const res = await api.request(`/matches?${params.toString()}`);
      this.matches = (res && res.matches) || [];

      const openMatchesCount = this.matches.filter(m => m.status === 'OPEN').length;
      const neededSlotsCount = this.matches
        .filter(m => m.status === 'OPEN')
        .reduce((sum, m) => sum + (Number(m.neededCount) || 0), 0);

      container.innerHTML = `
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-16 space-y-8">

          <!-- 1. HERO BANNER "CHỢ KÈO THỂ THAO" (SÂN NHÀ FIGMA STYLE) -->
          <div class="sannha-hero-bg rounded-3xl p-8 sm:p-12 text-white shadow-xl relative overflow-hidden">
            <div class="relative z-10 max-w-2xl">
              <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-white/10 text-emerald-200 border border-white/15 mb-3">
                <span class="w-2 h-2 rounded-full bg-limeaccent animate-pulse"></span>
                <span>CHỢ KÈO THỂ THAO HÀ NỘI • HOÀN TOÀN MIỄN PHÍ</span>
              </div>
              <h1 class="text-3xl sm:text-4xl font-black tracking-tight leading-tight">
                Lên Kèo & Tìm Đối Thủ.<br />
                <span class="text-limeaccent">Không lo thiếu chân, tự tin ra sân!</span>
              </h1>
              <p class="mt-3 text-xs sm:text-sm text-emerald-100/90 leading-relaxed">
                Nơi kết nối các tay vợt Pickleball, cầu lông, tennis và các đội bóng đá phong trào. Tìm người ghép đôi hoặc bắt kèo giao lưu cọ xát ngay hôm nay.
              </p>
              <div class="mt-6 flex flex-wrap items-center gap-3">
                <button onclick="app.openCreateMatchModal()" class="px-5 py-3 rounded-2xl bg-limeaccent hover:bg-lime-400 text-[#0f3d26] font-black text-xs shadow-lg transition flex items-center gap-2">
                  <span class="text-base font-black">+</span>
                  <span>Đăng kèo tìm người / đối thủ mới</span>
                </button>
                <div class="px-4 py-2.5 rounded-2xl bg-white/10 backdrop-blur border border-white/15 text-xs font-bold text-white flex items-center gap-2">
                  <span>⚡ Đang có:</span>
                  <span class="text-limeaccent font-black">${openMatchesCount} kèo mở</span>
                  <span>(${neededSlotsCount} suất chờ người)</span>
                </div>
              </div>
            </div>

            <!-- Background decorative shape -->
            <div class="absolute -right-16 -bottom-16 w-80 h-80 rounded-full bg-white/5 pointer-events-none blur-2xl"></div>
          </div>

          <!-- 2. QUICK SPORT TABS -->
          <div class="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
            <button onclick="app.filterMatchesBySport('all')" class="match-sport-tab shrink-0 px-4 py-2 rounded-2xl text-xs font-bold transition ${this.matchFilters.sport === 'all' ? 'bg-[#0f3d26] text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'}">
              🏆 Tất cả môn
            </button>
            <button onclick="app.filterMatchesBySport('pickleball')" class="match-sport-tab shrink-0 px-4 py-2 rounded-2xl text-xs font-bold transition ${this.matchFilters.sport === 'pickleball' ? 'bg-[#0f3d26] text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'}">
              🏓 Pickleball
            </button>
            <button onclick="app.filterMatchesBySport('cau-long')" class="match-sport-tab shrink-0 px-4 py-2 rounded-2xl text-xs font-bold transition ${this.matchFilters.sport === 'cau-long' ? 'bg-[#0f3d26] text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'}">
              🏸 Cầu lông
            </button>
            <button onclick="app.filterMatchesBySport('bong-da-mini')" class="match-sport-tab shrink-0 px-4 py-2 rounded-2xl text-xs font-bold transition ${this.matchFilters.sport === 'bong-da-mini' ? 'bg-[#0f3d26] text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'}">
              ⚽ Bóng đá mini
            </button>
            <button onclick="app.filterMatchesBySport('tennis')" class="match-sport-tab shrink-0 px-4 py-2 rounded-2xl text-xs font-bold transition ${this.matchFilters.sport === 'tennis' ? 'bg-[#0f3d26] text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'}">
              🎾 Quần vợt (Tennis)
            </button>
            <button onclick="app.filterMatchesBySport('bong-ro')" class="match-sport-tab shrink-0 px-4 py-2 rounded-2xl text-xs font-bold transition ${this.matchFilters.sport === 'bong-ro' ? 'bg-[#0f3d26] text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'}">
              🏀 Bóng rổ
            </button>
          </div>

          <!-- 3. COMPREHENSIVE FILTER BAR -->
          <div class="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/90 shadow-2xs space-y-4">
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <!-- Loại kèo -->
              <div>
                <label class="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Loại nhu cầu</label>
                <select id="match-filter-type" onchange="app.setMatchFilter('type', this.value)" class="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-bold text-slate-800 focus:outline-none cursor-pointer">
                  <option value="all" ${this.matchFilters.type === 'all' ? 'selected' : ''}>Tất cả (Ghép người & Tìm đối)</option>
                  <option value="GHEP_NGUOI" ${this.matchFilters.type === 'GHEP_NGUOI' ? 'selected' : ''}>🤝 Ghép thêm người / đôi</option>
                  <option value="TIM_DOI_THU" ${this.matchFilters.type === 'TIM_DOI_THU' ? 'selected' : ''}>⚔️ Tìm đối thủ / đội giao lưu</option>
                </select>
              </div>

              <!-- Khu vực / Quận -->
              <div>
                <label class="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Khu vực / Quận</label>
                <select id="match-filter-district" onchange="app.setMatchFilter('district', this.value)" class="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-bold text-slate-800 focus:outline-none cursor-pointer">
                  <option value="all" ${this.matchFilters.district === 'all' ? 'selected' : ''}>Tất cả các quận</option>
                  <option value="Cầu Giấy" ${this.matchFilters.district === 'Cầu Giấy' ? 'selected' : ''}>Quận Cầu Giấy</option>
                  <option value="Bắc Từ Liêm" ${this.matchFilters.district === 'Bắc Từ Liêm' ? 'selected' : ''}>Quận Bắc Từ Liêm</option>
                  <option value="Nam Từ Liêm" ${this.matchFilters.district === 'Nam Từ Liêm' ? 'selected' : ''}>Quận Nam Từ Liêm</option>
                  <option value="Tây Hồ" ${this.matchFilters.district === 'Tây Hồ' ? 'selected' : ''}>Quận Tây Hồ</option>
                  <option value="Ba Đình" ${this.matchFilters.district === 'Ba Đình' ? 'selected' : ''}>Quận Ba Đình</option>
                  <option value="Đống Đa" ${this.matchFilters.district === 'Đống Đa' ? 'selected' : ''}>Quận Đống Đa</option>
                  <option value="Thanh Xuân" ${this.matchFilters.district === 'Thanh Xuân' ? 'selected' : ''}>Quận Thanh Xuân</option>
                  <option value="Hà Đông" ${this.matchFilters.district === 'Hà Đông' ? 'selected' : ''}>Quận Hà Đông</option>
                </select>
              </div>

              <!-- Trình độ -->
              <div>
                <label class="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Trình độ mong muốn</label>
                <select id="match-filter-level" onchange="app.setMatchFilter('level', this.value)" class="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-bold text-slate-800 focus:outline-none cursor-pointer">
                  <option value="all" ${this.matchFilters.level === 'all' ? 'selected' : ''}>Mọi trình độ</option>
                  <option value="Mới chơi" ${this.matchFilters.level === 'Mới chơi' ? 'selected' : ''}>Mới chơi - Rèn luyện</option>
                  <option value="Phong trào" ${this.matchFilters.level === 'Phong trào' ? 'selected' : ''}>Phong trào trung bình</option>
                  <option value="Khá" ${this.matchFilters.level === 'Khá' ? 'selected' : ''}>Khá - Căng tay / Bán chuyên</option>
                </select>
              </div>

              <!-- Tìm kiếm từ khóa -->
              <div>
                <label class="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Tìm theo tên sân / từ khóa</label>
                <div class="relative">
                  <input
                    id="match-search-input"
                    type="text"
                    placeholder="EPU, Thành Phát, FC Bão Lửa..."
                    value="${this.matchFilters.search || ''}"
                    onkeydown="if (event.key === 'Enter') app.setMatchFilter('search', this.value)"
                    class="w-full pl-3 pr-8 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-800 focus:outline-none"
                  />
                  <button onclick="app.setMatchFilter('search', document.getElementById('match-search-input').value)" class="absolute right-2.5 top-2.5 text-slate-400 hover:text-[#15803d]">
                    🔍
                  </button>
                </div>
              </div>
            </div>

            <div class="flex items-center justify-between pt-3 border-t border-slate-100 text-xs">
              <span class="text-slate-500 font-medium">
                Tìm thấy <strong class="text-slate-900 font-extrabold">${this.matches.length} kèo</strong> thể thao khả dụng
              </span>
              <button onclick="app.resetMatchFilters()" class="text-slate-400 hover:text-[#15803d] font-bold">
                ✕ Đặt lại bộ lọc
              </button>
            </div>
          </div>

          <!-- 4. MATCHES GRID -->
          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            ${this.renderMatchCards(this.matches, false)}
          </div>

          <!-- 5. COMMUNITY FAQ / GUIDE CALLOUT -->
          <div class="bg-slate-50 rounded-3xl p-6 sm:p-8 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div>
              <h3 class="text-sm font-extrabold text-slate-900">Văn hóa giao lưu trên Sân Nhà</h3>
              <p class="text-xs text-slate-500 mt-1 max-w-xl leading-relaxed">
                Tôn trọng đối thủ, đúng giờ, chia sẻ chi phí minh bạch và thi đấu hết mình trên tinh thần thể thao cao thượng (Fair-play).
              </p>
            </div>
            <button onclick="app.openCreateMatchModal()" class="px-5 py-2.5 rounded-2xl bg-[#0f3d26] hover:bg-[#15803d] text-white font-bold text-xs shadow-xs transition shrink-0">
              + Tạo kèo giao lưu mới
            </button>
          </div>

        </div>
      `;
    } catch (e) {
      container.innerHTML = `<div class="max-w-7xl mx-auto px-4 py-16 text-center text-xs text-red-600">Lỗi khi tải chợ kèo: ${e.message}</div>`;
    }
  },

  filterMatchesBySport(sportSlug) {
    this.matchFilters.sport = sportSlug;
    this.renderMatchmakingPage();
  },

  setMatchFilter(key, value) {
    this.matchFilters[key] = value;
    this.renderMatchmakingPage();
  },

  resetMatchFilters() {
    this.matchFilters = {
      sport: 'all',
      district: 'all',
      type: 'all',
      level: 'all',
      search: '',
    };
    this.renderMatchmakingPage();
  },

  openCreateMatchModal() {
    const user = api.getCurrentUser();
    const today = new Date().toISOString().slice(0, 10);

    const venueOptions = (this.venues || []).map(v => `
      <option value="${v.id}" data-name="${v.name}" data-district="${v.district}" data-address="${v.address}" data-sport="${v.sport?.slug || 'pickleball'}">
        ${v.name} (${v.district})
      </option>
    `).join('');

    this.showModal(`
      <div class="p-6">
        <div class="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
          <div>
            <h3 class="text-base font-extrabold text-slate-900">🔥 Đăng Kèo Giao Lưu & Tìm Đối</h3>
            <p class="text-[11px] text-slate-500 mt-0.5">Đăng tin miễn phí để kết nối đồng đội và đối thủ giao hữu</p>
          </div>
          <button onclick="app.closeModal()" class="text-slate-400 hover:text-slate-600 font-bold text-lg">&times;</button>
        </div>

        <form onsubmit="app.submitCreateMatch(event)" class="space-y-4 text-xs">
          <!-- 1. Tiêu đề kèo -->
          <div>
            <label class="block font-bold text-slate-700 mb-1">Tiêu đề kèo giao lưu <span class="text-red-500">*</span></label>
            <input
              id="cm-title"
              type="text"
              required
              placeholder="VD: Kèo Pickleball đôi nam nữ vui vẻ rèn luyện sức khỏe"
              class="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold text-slate-800 focus:outline-none focus:border-[#15803d]"
            />
          </div>

          <!-- 2. Môn thể thao & Loại kèo -->
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Môn thể thao <span class="text-red-500">*</span></label>
              <select id="cm-sport" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold focus:outline-none focus:border-[#15803d]">
                <option value="pickleball" data-name="Pickleball" data-icon="🏓">🏓 Pickleball</option>
                <option value="cau-long" data-name="Cầu lông" data-icon="🏸">🏸 Cầu lông</option>
                <option value="bong-da-mini" data-name="Bóng đá mini" data-icon="⚽">⚽ Bóng đá mini</option>
                <option value="tennis" data-name="Tennis" data-icon="🎾">🎾 Quần vợt (Tennis)</option>
                <option value="bong-ro" data-name="Bóng rổ" data-icon="🏀">🏀 Bóng rổ</option>
              </select>
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Mục đích kèo <span class="text-red-500">*</span></label>
              <select id="cm-type" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold focus:outline-none focus:border-[#15803d]">
                <option value="GHEP_NGUOI">🤝 Ghép thêm người / đôi</option>
                <option value="TIM_DOI_THU">⚔️ Tìm đội đối thủ giao lưu</option>
              </select>
            </div>
          </div>

          <!-- 3. Cụm sân thi đấu -->
          <div>
            <label class="block font-bold text-slate-700 mb-1">Cụm sân thi đấu <span class="text-red-500">*</span></label>
            <select id="cm-venue-select" onchange="app.handleMatchVenueSelect(this)" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold focus:outline-none focus:border-[#15803d] mb-2">
              <option value="">-- Chọn cụm sân có sẵn trên hệ thống --</option>
              ${venueOptions}
              <option value="custom">Sân khác (Nhập thủ công)</option>
            </select>
            <div id="cm-custom-venue-box" class="grid grid-cols-2 gap-2 hidden">
              <input id="cm-venue-name" type="text" placeholder="Tên sân (VD: Sân Thành Phát)" class="px-3 py-2 rounded-xl border border-slate-200 font-semibold" />
              <input id="cm-district" type="text" placeholder="Quận (VD: Cầu Giấy)" class="px-3 py-2 rounded-xl border border-slate-200 font-semibold" />
            </div>
          </div>

          <!-- 4. Ngày & Giờ chơi -->
          <div class="grid grid-cols-3 gap-2">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Ngày chơi <span class="text-red-500">*</span></label>
              <input id="cm-date" type="date" value="${today}" required class="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold focus:outline-none focus:border-[#15803d]" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Bắt đầu <span class="text-red-500">*</span></label>
              <input id="cm-start" type="time" value="18:00" required class="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold focus:outline-none focus:border-[#15803d]" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Kết thúc <span class="text-red-500">*</span></label>
              <input id="cm-end" type="time" value="20:00" required class="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold focus:outline-none focus:border-[#15803d]" />
            </div>
          </div>

          <!-- 5. Trình độ & Số người cần -->
          <div class="grid grid-cols-3 gap-2">
            <div class="col-span-2">
              <label class="block font-bold text-slate-700 mb-1">Trình độ mong muốn</label>
              <select id="cm-level" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold focus:outline-none focus:border-[#15803d]">
                <option value="Mới chơi - Phong trào">Mới chơi - Phong trào vui vẻ</option>
                <option value="Phong trào trung bình">Phong trào trung bình</option>
                <option value="Khá - Căng tay">Khá - Căng tay / Bán chuyên</option>
              </select>
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Cần tìm thêm</label>
              <input id="cm-needed" type="number" min="1" max="20" value="2" required class="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold focus:outline-none focus:border-[#15803d]" />
            </div>
          </div>

          <!-- 6. Hình thức tiền sân -->
          <div>
            <label class="block font-bold text-slate-700 mb-1">Hình thức chia tiền sân</label>
            <select id="cm-cost" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold focus:outline-none focus:border-[#15803d]">
              <option value="Chia đều tiền sân">Chia đều tiền sân cho các thành viên</option>
              <option value="Đội thua trả 100% tiền sân">Đội thua trả 100% tiền sân</option>
              <option value="Chia đều 50/50 tiền sân">Chia đều 50/50 tiền sân</option>
              <option value="Chủ kèo bao sân (Giao lưu miễn phí)">Chủ kèo bao sân (Giao lưu miễn phí)</option>
            </select>
          </div>

          <!-- 7. Thông tin liên hệ -->
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Họ tên của bạn <span class="text-red-500">*</span></label>
              <input id="cm-name" type="text" required value="${user ? user.fullName : ''}" placeholder="Văn Tuấn" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Số điện thoại / Zalo <span class="text-red-500">*</span></label>
              <input id="cm-phone" type="tel" required value="${user ? user.phone : ''}" placeholder="0981234567" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold" />
            </div>
          </div>

          <!-- 8. Lời nhắn / Mô tả -->
          <div>
            <label class="block font-bold text-slate-700 mb-1">Lời nhắn gửi bạn chơi</label>
            <textarea id="cm-note" rows="2" placeholder="VD: Bên mình đã có sẵn bóng và nước uống, anh em mới chơi cứ tự tin đăng ký nhé!" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-medium"></textarea>
          </div>

          <div class="pt-2">
            <button type="submit" class="w-full py-3 rounded-2xl bg-[#15803d] hover:bg-[#0f3d26] text-white font-extrabold text-xs shadow-md transition">
              🚀 Đăng Kèo Giao Lưu Ngay
            </button>
          </div>
        </form>
      </div>
    `);
  },

  handleMatchVenueSelect(selectEl) {
    const box = document.getElementById('cm-custom-venue-box');
    if (!box) return;
    if (selectEl.value === 'custom') {
      box.classList.remove('hidden');
    } else {
      box.classList.add('hidden');
    }
  },

  async submitCreateMatch(event) {
    if (event) event.preventDefault();

    const title = document.getElementById('cm-title')?.value;
    const sportSelect = document.getElementById('cm-sport');
    const sportSlug = sportSelect?.value;
    const sportName = sportSelect?.options[sportSelect.selectedIndex]?.dataset?.name || 'Pickleball';
    const sportIcon = sportSelect?.options[sportSelect.selectedIndex]?.dataset?.icon || '🏓';
    const matchType = document.getElementById('cm-type')?.value;

    const venueSelect = document.getElementById('cm-venue-select');
    let venueId = null;
    let venueName = '';
    let venueAddress = '';
    let district = 'Hà Nội';

    if (venueSelect && venueSelect.value !== 'custom' && venueSelect.value !== '') {
      venueId = Number(venueSelect.value);
      const selectedOption = venueSelect.options[venueSelect.selectedIndex];
      venueName = selectedOption.dataset.name || '';
      district = selectedOption.dataset.district || 'Hà Nội';
      venueAddress = selectedOption.dataset.address || '';
    } else {
      venueName = document.getElementById('cm-venue-name')?.value || 'Sân thể thao Hà Nội';
      district = document.getElementById('cm-district')?.value || 'Hà Nội';
    }

    const date = document.getElementById('cm-date')?.value;
    const startTime = document.getElementById('cm-start')?.value;
    const endTime = document.getElementById('cm-end')?.value;
    const level = document.getElementById('cm-level')?.value;
    const neededCount = document.getElementById('cm-needed')?.value || 2;
    const costType = document.getElementById('cm-cost')?.value;
    const creatorName = document.getElementById('cm-name')?.value;
    const creatorPhone = document.getElementById('cm-phone')?.value;
    const note = document.getElementById('cm-note')?.value;

    if (!title || !creatorPhone || !venueName) {
      this.toast('Vui lòng điền đầy đủ tiêu đề, cụm sân và số điện thoại liên hệ!', 'error');
      return;
    }

    try {
      await api.request('/matches', {
        method: 'POST',
        body: JSON.stringify({
          title,
          sportSlug,
          sportName,
          sportIcon,
          venueId,
          venueName,
          venueAddress,
          district,
          date,
          startTime,
          endTime,
          matchType,
          level,
          neededCount,
          costType,
          creatorName,
          creatorPhone,
          note
        })
      });

      this.closeModal();
      this.toast('🎉 Đăng kèo giao lưu thành công! Các bạn chơi có thể nhìn thấy và tham gia ngay.');
      if (this.currentPage === 'matches') {
        await this.renderMatchmakingPage();
      } else {
        await this.navigate('matches');
      }
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  openJoinMatchModal(matchId) {
    const match = (this.matches || []).find(m => m.id === Number(matchId));
    if (!match) {
      this.toast('Không tìm thấy thông tin kèo này', 'error');
      return;
    }

    const user = api.getCurrentUser();
    const remaining = match.neededCount || 1;

    this.showModal(`
      <div class="p-6">
        <div class="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
          <div>
            <h3 class="text-base font-extrabold text-slate-900">🤝 Tham Gia Kèo Giao Lưu</h3>
            <p class="text-[11px] text-slate-500 mt-0.5">Xác nhận để chủ kèo giữ chỗ cho bạn</p>
          </div>
          <button onclick="app.closeModal()" class="text-slate-400 hover:text-slate-600 font-bold text-lg">&times;</button>
        </div>

        <!-- Tóm tắt kèo -->
        <div class="bg-slate-50 p-4 rounded-2xl border border-slate-100 text-xs space-y-2 mb-4">
          <div class="font-extrabold text-slate-900 text-sm flex items-center gap-1.5">
            <span>${match.sportIcon}</span>
            <span>${match.title}</span>
          </div>
          <div class="grid grid-cols-2 gap-2 text-slate-600 text-[11px]">
            <div>🏟️ <strong>${match.venueName}</strong> (${match.district})</div>
            <div>🕒 <strong>${match.startTime} - ${match.endTime}</strong> (${match.date})</div>
            <div>🎯 Trình độ: <strong>${match.level}</strong></div>
            <div>💰 <strong>${match.costType}</strong></div>
          </div>
          <div class="pt-2 border-t border-slate-200/60 flex items-center justify-between text-[11px]">
            <span class="text-slate-500">Đội trưởng lên kèo: <strong>${match.creatorName}</strong></span>
            <span class="text-[#15803d] font-bold">Còn trống ${remaining} suất</span>
          </div>
        </div>

        <form onsubmit="app.submitJoinMatch(event, ${match.id})" class="space-y-3.5 text-xs">
          <div>
            <label class="block font-bold text-slate-700 mb-1">Họ và tên của bạn <span class="text-red-500">*</span></label>
            <input
              id="jm-name"
              type="text"
              required
              value="${user ? user.fullName : ''}"
              placeholder="Nguyễn Văn A"
              class="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold focus:outline-none focus:border-[#15803d]"
            />
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Số điện thoại / Zalo <span class="text-red-500">*</span></label>
              <input
                id="jm-phone"
                type="tel"
                required
                value="${user ? user.phone : ''}"
                placeholder="0981234567"
                class="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold focus:outline-none focus:border-[#15803d]"
              />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Số người tham gia <span class="text-red-500">*</span></label>
              <select id="jm-count" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold focus:outline-none focus:border-[#15803d]">
                <option value="1">Đi 1 người</option>
                ${remaining >= 2 ? '<option value="2">Đi 2 người (Đi đôi)</option>' : ''}
                ${remaining >= 3 ? '<option value="3">Đi 3 người</option>' : ''}
                ${remaining >= 4 ? '<option value="4">Đi 4 người (Cả nhóm)</option>' : ''}
              </select>
            </div>
          </div>

          <div>
            <label class="block font-bold text-slate-700 mb-1">Lời nhắn gửi chủ kèo (Tùy chọn)</label>
            <input
              id="jm-note"
              type="text"
              placeholder="VD: Mình có mang theo vợt, hẹn gặp các bạn lúc 18h nhé!"
              class="w-full px-3 py-2 rounded-xl border border-slate-200 font-medium focus:outline-none focus:border-[#15803d]"
            />
          </div>

          <div class="pt-2">
            <button type="submit" class="w-full py-3 rounded-2xl bg-[#15803d] hover:bg-[#0f3d26] text-white font-extrabold text-xs shadow-md transition">
              ✓ Xác Nhận Tham Gia Kèo Này
            </button>
          </div>
        </form>
      </div>
    `);
  },

  async submitJoinMatch(event, matchId) {
    if (event) event.preventDefault();

    const name = document.getElementById('jm-name')?.value;
    const phone = document.getElementById('jm-phone')?.value;
    const count = Number(document.getElementById('jm-count')?.value || 1);
    const note = document.getElementById('jm-note')?.value;

    if (!name || !phone) {
      this.toast('Vui lòng nhập họ tên và số điện thoại liên hệ!', 'error');
      return;
    }

    try {
      await api.request(`/matches/${matchId}/join`, {
        method: 'POST',
        body: JSON.stringify({ name, phone, count, note })
      });

      this.closeModal();
      this.toast('🎉 Đã tham gia kèo thành công! Đội trưởng sẽ liên hệ với bạn trước giờ bóng lăn.');
      if (this.currentPage === 'matches') {
        await this.renderMatchmakingPage();
      } else if (this.currentPage === 'home') {
        await this.renderHome();
      }
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  // =========================================================================
  // 8. MODALS (AUTH & PROFILE)
  // =========================================================================
  showModal(html) {
    const backdrop = document.getElementById('modal-backdrop');
    const body = document.getElementById('modal-body');
    body.innerHTML = html;
    backdrop.classList.remove('hidden');
  },

  escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  clearTwoFactorUiState() {
    this.pendingTwoFactor = null;
    this.twoFactorEnableChallenge = null;
    this.twoFactorDisableChallenge = null;
    this.twoFactorBackupCodesOnce = null;
  },

  closeModal() {
    if (this.twoFactorResendTimer) {
      clearInterval(this.twoFactorResendTimer);
      this.twoFactorResendTimer = null;
    }
    this.twoFactorBackupCodesOnce = null;
    const backdrop = document.getElementById('modal-backdrop');
    backdrop.classList.add('hidden');
  },

  openAuthModal(mode = 'login') {
    const googleBtnHtml = `
      <button
        type="button"
        onclick="app.openGoogleAuthPicker()"
        class="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-50 text-slate-800 font-bold text-xs border border-slate-200 shadow-2xs transition flex items-center justify-center gap-2.5 group"
      >
        <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24">
          <path fill="#4285F4" d="M23.49 12.275c0-.85-.075-1.675-.215-2.475H12v4.69h6.445c-.28 1.49-1.12 2.755-2.385 3.605v2.995h3.86c2.26-2.08 3.57-5.145 3.57-8.815z"/>
          <path fill="#34A853" d="M12 24c3.24 0 5.955-1.075 7.94-2.91l-3.86-2.995c-1.075.72-2.45 1.145-4.08 1.145-3.135 0-5.79-2.115-6.735-4.96H1.275v3.09C3.25 21.3 7.31 24 12 24z"/>
          <path fill="#FBBC05" d="M5.265 14.28c-.24-.72-.38-1.49-.38-2.28s.14-1.56.38-2.28V6.63H1.275C.465 8.245 0 10.07 0 12s.465 3.755 1.275 5.37l3.99-3.09z"/>
          <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.605 4.585 1.795l3.435-3.435C17.95 1.185 15.235 0 12 0 7.31 0 3.25 2.7 1.275 6.63l3.99 3.09c.945-2.845 3.6-4.97 6.735-4.97z"/>
        </svg>
        <span>Tiếp tục với Google</span>
      </button>

      <div class="relative flex items-center py-1">
        <div class="grow border-t border-slate-200"></div>
        <span class="shrink mx-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Hoặc dùng Email</span>
        <div class="grow border-t border-slate-200"></div>
      </div>
    `;

    if (mode === 'login') {
      this.showModal(`
        <div class="p-6">
          <div class="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
            <h3 class="text-base font-extrabold text-slate-900">Đăng Nhập Sân Nhà</h3>
            <button onclick="app.closeModal()" class="text-slate-400 hover:text-slate-600 font-bold text-lg">&times;</button>
          </div>

          <div class="space-y-3 text-xs">
            ${googleBtnHtml}
            <div>
              <label class="block font-bold text-slate-700 mb-1">Email</label>
              <input id="login-email" type="email" placeholder="Nhập email của bạn" class="w-full px-3 py-2.5 rounded-xl border border-slate-200 font-semibold" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Mật khẩu</label>
              <input id="login-password" type="password" placeholder="Nhập mật khẩu" class="w-full px-3 py-2.5 rounded-xl border border-slate-200 font-semibold" />
            </div>
            <button onclick="app.submitLogin()" class="w-full py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs shadow-xs">
              Đăng nhập ngay
            </button>
            <div class="pt-1">
              <div class="text-[11px] font-bold text-slate-500 mb-1.5 text-center">Điền nhanh tài khoản demo</div>
              <div class="grid grid-cols-2 gap-2">
                <button type="button" onclick="app.fillDemoLogin(window.SZRoles.ROLES.CUSTOMER)" class="py-2 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-[11px] transition">
                  👤 Khách hàng
                </button>
                <button type="button" onclick="app.fillDemoLogin(window.SZRoles.ROLES.ADMIN)" class="py-2 px-3 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-[11px] transition">
                  🛡️ Quản trị (Admin)
                </button>
              </div>
            </div>
            <div class="p-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200 text-[11px] text-emerald-800 flex items-start gap-2">
              <span class="shrink-0">🔐</span>
              <span><strong>Bảo mật 2 lớp (2FA):</strong> Sau khi xác nhận Email/Mật khẩu hoặc Google, hệ thống sẽ gửi mã OTP 6 số về email của bạn để hoàn tất đăng nhập.</span>
            </div>
            <p class="text-center text-slate-500 pt-1">
              Chưa có tài khoản?
              <a href="#" onclick="app.openAuthModal('register'); return false;" class="text-brand-700 font-bold hover:underline">Đăng ký mới</a>
            </p>
          </div>
        </div>
      `);
    } else {
      this.showModal(`
        <div class="p-6">
          <div class="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
            <h3 class="text-base font-extrabold text-slate-900">Đăng Ký Tài Khoản Sân Nhà</h3>
            <button onclick="app.closeModal()" class="text-slate-400 hover:text-slate-600 font-bold text-lg">&times;</button>
          </div>
          <div class="space-y-3 text-xs">
            ${googleBtnHtml}
            <div>
              <label class="block font-bold text-slate-700 mb-1">Họ và tên</label>
              <input id="reg-fullname" type="text" placeholder="Nguyễn Văn A" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block font-bold text-slate-700 mb-1">Email</label>
                <input id="reg-email" type="email" placeholder="email@gmail.com" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label class="block font-bold text-slate-700 mb-1">Số điện thoại</label>
                <input id="reg-phone" type="text" placeholder="0981234567" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
              </div>
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Mật khẩu</label>
              <input id="reg-password" type="password" placeholder="******" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <button onclick="app.submitRegister()" class="w-full py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs shadow-xs">
              Tạo tài khoản
            </button>
            <p class="text-center text-slate-500 pt-2">
              Đã có tài khoản?
              <a href="#" onclick="app.openAuthModal('login'); return false;" class="text-brand-700 font-bold hover:underline">Đăng nhập</a>
            </p>
          </div>
        </div>
      `);
    }
  },

  openGoogleAuthPicker() {
    const clientId = (this.googleClientId || localStorage.getItem('sportzone_google_client_id') || '').trim();

    if (!clientId) {
      this.openGoogleConfigModal();
      return;
    }

    if (!window.google || !window.google.accounts || !window.google.accounts.oauth2) {
      this.toast('Đang tải thư viện Google Identity Services, vui lòng thử lại sau 1 giây...', 'info');
      return;
    }

    try {
      // Mở cửa sổ Popup Google Account Chooser thật của accounts.google.com
      // Hiển thị danh sách các tài khoản Google thật đang đăng nhập trên trình duyệt của người dùng
      const tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: 'openid email profile',
        prompt: 'select_account',
        callback: async (tokenResponse) => {
          if (tokenResponse && tokenResponse.error) {
            if (tokenResponse.error !== 'popup_closed_by_user' && tokenResponse.error !== 'access_denied') {
              this.toast(`Lỗi xác thực Google: ${tokenResponse.error}`, 'error');
            }
            return;
          }
          if (tokenResponse && tokenResponse.access_token) {
            try {
              const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
                headers: { Authorization: `Bearer ${tokenResponse.access_token}` },
              });
              if (!userInfoRes.ok) {
                throw new Error('Không thể lấy thông tin tài khoản từ Google');
              }
              const profile = await userInfoRes.json();
              await this.submitGoogleLogin({
                accessToken: tokenResponse.access_token,
                email: profile.email,
                fullName: profile.name,
                avatar: profile.picture,
              });
            } catch (err) {
              this.toast(err.message || 'Lỗi khi đăng nhập với Google', 'error');
            }
          }
        },
      });

      tokenClient.requestAccessToken({ prompt: 'select_account' });
    } catch (e) {
      this.toast('Không thể mở cửa sổ Google OAuth. Vui lòng kiểm tra lại Google Client ID.', 'error');
      this.openGoogleConfigModal();
    }
  },

  openGoogleConfigModal() {
    const currentOrigin = window.location.origin;
    const savedId = (this.googleClientId || localStorage.getItem('sportzone_google_client_id') || '').trim();

    this.showModal(`
      <div class="p-6 sm:p-7">
        <div class="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
          <div class="flex items-center gap-2">
            <svg class="w-5 h-5" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M23.49 12.275c0-.85-.075-1.675-.215-2.475H12v4.69h6.445c-.28 1.49-1.12 2.755-2.385 3.605v2.995h3.86c2.26-2.08 3.57-5.145 3.57-8.815z"/>
              <path fill="#34A853" d="M12 24c3.24 0 5.955-1.075 7.94-2.91l-3.86-2.995c-1.075.72-2.45 1.145-4.08 1.145-3.135 0-5.79-2.115-6.735-4.96H1.275v3.09C3.25 21.3 7.31 24 12 24z"/>
              <path fill="#FBBC05" d="M5.265 14.28c-.24-.72-.38-1.49-.38-2.28s.14-1.56.38-2.28V6.63H1.275C.465 8.245 0 10.07 0 12s.465 3.755 1.275 5.37l3.99-3.09z"/>
              <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.605 4.585 1.795l3.435-3.435C17.95 1.185 15.235 0 12 0 7.31 0 3.25 2.7 1.275 6.63l3.99 3.09c.945-2.845 3.6-4.97 6.735-4.97z"/>
            </svg>
            <h3 class="text-sm font-extrabold text-slate-900">Kết nối Google OAuth 2.0 Thật</h3>
          </div>
          <button onclick="app.openAuthModal('login')" class="text-slate-400 hover:text-slate-600 text-xs font-semibold">← Quay lại</button>
        </div>

        <div class="space-y-3.5 text-xs text-slate-600">
          <div class="p-3.5 rounded-2xl bg-blue-50/80 border border-blue-200 text-slate-700 leading-relaxed">
            Để trình duyệt bật cửa sổ <strong>accounts.google.com</strong> cho phép người dùng chọn tài khoản Google thật đang đăng nhập trên máy, Google yêu cầu 1 mã <strong>OAuth 2.0 Client ID</strong>.
          </div>

          <div class="space-y-2 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
            <div class="font-extrabold text-slate-800">Hướng dẫn lấy mã trong 30 giây (miễn phí):</div>
            <ol class="list-decimal list-inside space-y-1.5 text-[11px] text-slate-600">
              <li>
                Mở <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener" class="text-blue-600 font-bold underline">Google Cloud Console Credentials ↗</a>
              </li>
              <li>
                Nhấn <strong>Create Credentials</strong> → <strong>OAuth client ID</strong> → Chọn loại <strong>Web application</strong>.
              </li>
              <li>
                Tại mục <strong>Authorized JavaScript origins</strong>, nhấn <strong>Add URI</strong> và dán địa chỉ web hiện tại:
                <div class="mt-1 flex items-center gap-1.5">
                  <code class="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-mono text-slate-800 font-bold select-all flex-1">${currentOrigin}</code>
                  <button type="button" onclick="app.copyOriginUrl('${currentOrigin}')" class="px-2.5 py-1 rounded-lg bg-slate-800 text-white font-bold text-[10px] hover:bg-slate-700">Copy</button>
                </div>
              </li>
              <li>Nhấn <strong>Create</strong> rồi copy mã <strong>Client ID</strong> dán vào ô bên dưới:</li>
            </ol>
          </div>

          <div>
            <label class="block font-bold text-slate-800 mb-1">Google OAuth Client ID</label>
            <input
              id="google-client-id-input"
              type="text"
              value="${savedId}"
              placeholder="VD: 1234567890-abcdefg.apps.googleusercontent.com"
              class="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-mono text-xs focus:border-blue-600 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onclick="app.saveGoogleClientIdAndLogin()"
            class="w-full py-2.5 rounded-xl bg-[#1a73e8] hover:bg-[#1557b0] text-white font-bold text-xs shadow-xs transition flex items-center justify-center gap-2"
          >
            <span>Lưu Client ID & Mở cửa sổ chọn tài khoản Google</span>
          </button>
        </div>
      </div>
    `);
  },

  copyOriginUrl(url) {
    this.copyToClipboard(url, `Đã sao chép: ${url}`);
  },

  async saveGoogleClientIdAndLogin() {
    const input = document.getElementById('google-client-id-input');
    const clientId = (input?.value || '').trim();
    if (!clientId || !clientId.includes('.apps.googleusercontent.com')) {
      this.toast('Vui lòng nhập đúng Google Client ID (có đuôi .apps.googleusercontent.com)', 'error');
      return;
    }

    try {
      await api.request('/auth/google-config', {
        method: 'POST',
        body: JSON.stringify({ clientId }),
      });
    } catch (_) {}

    this.googleClientId = clientId;
    localStorage.setItem('sportzone_google_client_id', clientId);
    this.toast('Đã lưu Google Client ID! Đang mở cửa sổ chọn tài khoản Google...');
    this.openAuthModal('login');
    setTimeout(() => {
      this.openGoogleAuthPicker();
    }, 200);
  },

  handlePostAuthRedirect(user) {
    if (user) {
      this.bookingDraft.bookerName = this.bookingDraft.bookerName || user.fullName || '';
      this.bookingDraft.bookerPhone = this.bookingDraft.bookerPhone || user.phone || '';
      this.bookingDraft.bookerEmail = this.bookingDraft.bookerEmail || user.email || '';
    }
    if (this.currentPage === 'checkout') {
      this.renderCheckoutPage();
    } else if (this.currentPage === 'venue-detail' && this.selectedVenue) {
      this.drawFigmaVenueDetailView();
    } else if (this.currentPage === 'my-bookings') {
      this.renderMyBookings();
    } else if (this.currentPage === 'matches') {
      this.renderMatchmakingPage();
    } else if (window.SZRoles.isAdmin(user)) {
      this.navigate('admin');
    } else {
      this.navigate('home');
    }
  },

  async submitGoogleLogin(profile) {
    try {
      const res = await api.request('/auth/google', {
        method: 'POST',
        body: JSON.stringify(profile),
      });

      this.completeAuthFlow(res, `Đăng nhập Google thành công! Xin chào ${res.user?.fullName || ''}`);
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  completeAuthFlow(res, successMessage) {
    if (res.requires2FA || res.requiresTwoFactor) {
      this.renderTwoFactorLoginModal(res);
      return;
    }

    api.setAuth(res.accessToken || res.token, res.user, res.refreshToken);
    this.closeModal();
    this.syncAuthUI();
    this.toast(successMessage || `Xin chào ${res.user.fullName}!`);
    this.handlePostAuthRedirect(res.user);
  },

  fillDemoLogin(role) {
    const isAdminRole = role === window.SZRoles?.ROLES?.ADMIN;
    const emailEl = document.getElementById('login-email');
    const passEl = document.getElementById('login-password');
    if (emailEl) emailEl.value = isAdminRole ? 'thanh220906@gmail.com' : 'son.nguyen@gmail.com';
    if (passEl) passEl.value = isAdminRole ? '123456' : 'password123';
    this.toast(isAdminRole ? 'Đã điền tài khoản demo Admin' : 'Đã điền tài khoản demo Khách hàng', 'info');
  },

  async submitLogin() {
    const email = document.getElementById('login-email')?.value;
    const password = document.getElementById('login-password')?.value;
    try {
      const res = await api.request('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });

      this.completeAuthFlow(res);
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  renderTwoFactorLoginModal(data, mode = 'otp') {
    this.pendingTwoFactor = {
      tempToken: data.tempToken,
      emailMasked: data.emailMasked,
      devOtp: data.devOtp,
      mode,
    };

    const isBackupMode = mode === 'backup';

    this.showModal(`
      <div class="p-6">
        <div class="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
          <div>
            <h3 class="text-base font-extrabold text-slate-900">🔐 Xác Thực 2 Lớp (2FA)</h3>
            <p class="text-[11px] text-slate-500 mt-0.5">
              ${isBackupMode
                ? 'Nhập một trong các mã dự phòng (dùng 1 lần) đã lưu khi bật 2FA'
                : `Nhập mã OTP 6 số đã gửi tới <strong>${this.escapeHtml(data.emailMasked || 'email của bạn')}</strong>`}
            </p>
          </div>
          <button onclick="app.closeModal()" class="text-slate-400 hover:text-slate-600 font-bold text-lg">&times;</button>
        </div>

        ${!isBackupMode && data.devOtp ? `
          <div class="mb-4 p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs">
            <div class="font-bold text-amber-800 mb-1">⚡ Chế độ Demo (DEV_PREVIEW)</div>
            <div class="text-amber-700">Mã OTP của bạn là: <strong class="font-mono text-base tracking-widest">${this.escapeHtml(data.devOtp)}</strong></div>
          </div>
        ` : (!isBackupMode ? `
          <div class="mb-4 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
            📩 Nếu chưa thấy trong Hộp thư đến, vui lòng kiểm tra mục <strong>Thư rác (Spam)</strong> hoặc <strong>Thư đã gửi</strong>.
          </div>
        ` : '')}

        <div id="2fa-login-error" class="hidden mb-3 p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold"></div>

        <div class="space-y-3 text-xs">
          ${isBackupMode ? `
            <div>
              <label class="block font-bold text-slate-700 mb-1">Mã dự phòng (Backup Code)</label>
              <input id="2fa-backup-code" type="text" maxlength="9" placeholder="XXXX-XXXX"
                class="w-full px-3 py-3 rounded-xl border border-slate-300 text-center font-mono text-base uppercase tracking-widest font-bold focus:border-brand-600 focus:outline-none" />
            </div>
          ` : `
            <div>
              <label class="block font-bold text-slate-700 mb-1">Mã OTP (6 chữ số)</label>
              <input id="2fa-otp" type="text" inputmode="numeric" maxlength="6" placeholder="______"
                class="w-full px-3 py-3 rounded-xl border border-slate-300 text-center font-mono text-lg tracking-[0.5em] font-bold focus:border-brand-600 focus:outline-none" />
            </div>
          `}
          <button id="2fa-submit-btn" onclick="app.submitTwoFactorLogin()" class="w-full py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white font-bold text-xs shadow-xs">
            Xác nhận đăng nhập
          </button>
          <div class="flex items-center justify-between pt-1">
            ${isBackupMode ? `
              <button onclick="app.renderTwoFactorLoginModal(app.pendingTwoFactor, 'otp')"
                class="text-[11px] font-bold text-brand-700 hover:underline">
                ← Dùng mã OTP qua Email
              </button>
            ` : `
              <div class="flex items-center gap-3">
                <button id="2fa-resend-btn" onclick="app.resendTwoFactorLogin()" disabled
                  class="text-[11px] font-bold text-slate-400 disabled:cursor-not-allowed">
                  Gửi lại mã OTP
                </button>
                <button onclick="app.renderTwoFactorLoginModal(app.pendingTwoFactor, 'backup')"
                  class="text-[11px] font-bold text-brand-700 hover:underline">
                  Dùng mã dự phòng
                </button>
              </div>
            `}
            <button onclick="app.closeModal()" class="text-[11px] font-semibold text-slate-500 hover:text-slate-700">
              Hủy bỏ
            </button>
          </div>
        </div>
      </div>
    `);

    if (!isBackupMode) {
      this.startTwoFactorResendCountdown(60);
    }
  },

  startTwoFactorResendCountdown(seconds) {
    if (this.twoFactorResendTimer) {
      clearInterval(this.twoFactorResendTimer);
      this.twoFactorResendTimer = null;
    }

    let remaining = Math.max(0, Number(seconds) || 0);
    const button = document.getElementById('2fa-resend-btn');
    const paint = () => {
      if (!button) return;
      if (remaining > 0) {
        button.disabled = true;
        button.textContent = `Gửi lại mã OTP (${remaining}s)`;
      } else {
        button.disabled = false;
        button.textContent = 'Gửi lại mã OTP';
      }
    };
    paint();
    if (remaining <= 0) return;

    this.twoFactorResendTimer = setInterval(() => {
      remaining -= 1;
      paint();
      if (remaining <= 0 && this.twoFactorResendTimer) {
        clearInterval(this.twoFactorResendTimer);
        this.twoFactorResendTimer = null;
      }
    }, 1000);
  },

  async submitTwoFactorLogin() {
    if (!this.pendingTwoFactor) {
      this.toast('Phiên xác thực đã hết hạn, vui lòng đăng nhập lại', 'error');
      return;
    }

    const isBackupMode = this.pendingTwoFactor.mode === 'backup';
    const errEl = document.getElementById('2fa-login-error');
    const btn = document.getElementById('2fa-submit-btn');
    const showErr = (msg) => {
      if (errEl) {
        errEl.textContent = msg;
        errEl.classList.remove('hidden');
      }
      this.toast(msg, 'error');
    };

    const payload = { tempToken: this.pendingTwoFactor.tempToken };
    if (isBackupMode) {
      const backupCode = (document.getElementById('2fa-backup-code')?.value || '').trim();
      if (!backupCode) {
        showErr('Vui lòng nhập mã dự phòng');
        return;
      }
      payload.backupCode = backupCode;
    } else {
      const otp = (document.getElementById('2fa-otp')?.value || '').trim();
      if (!/^\d{6}$/.test(otp)) {
        showErr('Vui lòng nhập mã OTP gồm 6 chữ số');
        return;
      }
      payload.otp = otp;
    }

    if (errEl) errEl.classList.add('hidden');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Đang xác thực...';
    }

    try {
      const res = await api.request('/auth/2fa/verify-login', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      this.pendingTwoFactor = null;
      this.completeAuthFlow(res, `Xác thực 2 lớp thành công! Xin chào ${res.user.fullName}`);
    } catch (e) {
      showErr(e.message);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Xác nhận đăng nhập';
      }
    }
  },

  async resendTwoFactorLogin() {
    if (!this.pendingTwoFactor) {
      this.toast('Phiên xác thực đã hết hạn, vui lòng đăng nhập lại', 'error');
      return;
    }

    try {
      const res = await api.request('/auth/2fa/resend-login', {
        method: 'POST',
        body: JSON.stringify({ tempToken: this.pendingTwoFactor.tempToken }),
      });
      this.pendingTwoFactor = { ...this.pendingTwoFactor, ...res };
      this.renderTwoFactorLoginModal(this.pendingTwoFactor);
      this.toast('Đã gửi lại mã OTP về email của bạn');
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  async submitRegister() {
    const fullName = document.getElementById('reg-fullname')?.value;
    const email = document.getElementById('reg-email')?.value;
    const phone = document.getElementById('reg-phone')?.value;
    const password = document.getElementById('reg-password')?.value;

    try {
      const res = await api.request('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ fullName, email, phone, password }),
      });
      this.completeAuthFlow(res, 'Đăng ký tài khoản thành công!');
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  openProfileModal() {
    const user = api.getCurrentUser();
    if (!user) return;

    const twoFactorEnabled = Boolean(user.twoFactorEnabled);
    const enableChallenge = this.twoFactorEnableChallenge;
    const disableChallenge = this.twoFactorDisableChallenge;
    const backupCodesOnce = this.twoFactorBackupCodesOnce;

    const twoFactorSection = backupCodesOnce
      ? `
        <div class="space-y-3">
          <div class="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
            <div class="font-extrabold mb-1">⚠️ Lưu lại 8 mã dự phòng ngay bây giờ</div>
            <div>Các mã này chỉ hiển thị <strong>duy nhất 1 lần</strong>. Mỗi mã dùng 1 lần để đăng nhập khi bạn không nhận được email OTP.</div>
          </div>
          <div class="grid grid-cols-2 gap-2 p-3 rounded-2xl bg-slate-900 text-emerald-300 font-mono text-xs text-center">
            ${backupCodesOnce.map((c) => `<div class="py-1 rounded bg-slate-800 tracking-wider">${this.escapeHtml(c)}</div>`).join('')}
          </div>
          <div class="flex gap-2">
            <button onclick="app.copyBackupCodes()" class="flex-1 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs">
              📋 Sao chép mã
            </button>
            <button onclick="app.dismissBackupCodes()" class="flex-1 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs">
              Tôi đã lưu
            </button>
          </div>
        </div>
      `
      : twoFactorEnabled
        ? `
          <div class="space-y-3">
            <div class="flex items-center gap-2 p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800">
              <span class="text-base">✅</span>
              <span class="text-[11px] font-semibold">2FA qua Email đang được bật. Mỗi lần đăng nhập bạn sẽ nhập mã OTP 6 số gửi tới email (hoặc mã dự phòng).</span>
            </div>
            ${disableChallenge ? `
              <div class="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
                Mã OTP xác nhận tắt 2FA đã gửi tới <strong>${this.escapeHtml(disableChallenge.emailMasked || user.email)}</strong>.
                ${disableChallenge.devOtp ? `<div class="mt-1">⚡ OTP Demo: <strong class="font-mono text-sm tracking-widest">${this.escapeHtml(disableChallenge.devOtp)}</strong></div>` : ''}
              </div>
            ` : `
              <button onclick="app.requestDisable2FA()" class="w-full py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] transition">
                Gửi mã OTP xác nhận tắt 2FA qua Email
              </button>
            `}
            <div>
              <label class="block font-bold text-slate-700 mb-1">Mật khẩu hiện tại</label>
              <input id="prof-2fa-password" type="password" placeholder="Mật khẩu hiện tại" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Mã OTP 6 số (hoặc mã dự phòng)</label>
              <input id="prof-2fa-code" type="text" placeholder="123456 hoặc XXXX-XXXX" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" />
            </div>
            <button onclick="app.disable2FA()" class="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-2xs transition">
              Tắt xác thực 2 lớp
            </button>
          </div>
        `
      : enableChallenge
        ? `
          <div class="space-y-3">
            <div class="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
              Mã OTP đã gửi tới <strong>${this.escapeHtml(enableChallenge.emailMasked || user.email)}</strong>.
              ${enableChallenge.devOtp ? `<div class="mt-1">⚡ OTP Demo: <strong class="font-mono text-sm tracking-widest">${this.escapeHtml(enableChallenge.devOtp)}</strong></div>` : ''}
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Nhập mã OTP để kích hoạt</label>
              <input id="2fa-enable-otp" type="text" inputmode="numeric" maxlength="6" placeholder="______"
                class="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-center font-mono text-base tracking-[0.4em] font-bold focus:border-brand-600 focus:outline-none" />
            </div>
            <button onclick="app.confirmEnable2FA()" class="w-full py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs shadow-2xs transition">
              Xác nhận bật 2FA
            </button>
            <button onclick="app.cancelEnable2FA()" class="w-full py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-[11px] transition">
              Hủy
            </button>
          </div>
        `
        : `
          <div class="space-y-3">
            <div class="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
              Bật 2FA để bảo vệ tài khoản bằng mã OTP 6 số gửi qua email mỗi lần đăng nhập.
            </div>
            <button onclick="app.requestEnable2FA()" class="w-full py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs shadow-2xs transition">
              Bật 2FA qua Email
            </button>
          </div>
        `;

    this.showModal(`
      <div class="p-6 space-y-5">
        <div class="flex items-center justify-between pb-3 border-b border-slate-200">
          <h3 class="text-base font-extrabold text-slate-900">👤 Hồ Sơ Cá Nhân & Bảo Mật</h3>
          <button onclick="app.closeModal()" class="text-slate-400 hover:text-slate-600 font-bold text-lg">&times;</button>
        </div>

        <!-- Phần 1: Thông tin cá nhân -->
        <div class="space-y-3 text-xs">
          <div class="font-extrabold text-slate-800 uppercase text-[11px] tracking-wider">1. Thông tin liên hệ</div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Email đăng nhập</label>
            <input type="text" disabled value="${user.email}" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-100 text-slate-500" />
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Họ và tên</label>
              <input id="prof-fullname" type="text" value="${user.fullName || ''}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Số điện thoại</label>
              <input id="prof-phone" type="text" value="${user.phone || ''}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold" />
            </div>
          </div>
          <button onclick="app.submitUpdateProfile()" class="w-full py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs shadow-2xs transition">
            Lưu Thông Tin Cá Nhân
          </button>
        </div>

        <!-- Phần 2: Đổi mật khẩu -->
        <div class="pt-4 border-t border-slate-200 space-y-3 text-xs">
          <div class="font-extrabold text-slate-800 uppercase text-[11px] tracking-wider">2. Đổi mật khẩu đăng nhập</div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Mật khẩu hiện tại</label>
            <input id="prof-current-pwd" type="password" placeholder="Nhập mật khẩu đang dùng" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Mật khẩu mới (tối thiểu 6 ký tự)</label>
              <input id="prof-new-pwd" type="password" placeholder="******" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Nhập lại mật khẩu mới</label>
              <input id="prof-confirm-pwd" type="password" placeholder="******" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
          </div>
          <button onclick="app.submitChangePassword()" class="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-black text-white font-bold text-xs shadow-2xs transition">
            🔒 Cập Nhật Mật Khẩu Mới
          </button>
        </div>

        <!-- Phần 3: Xác thực 2 lớp (2FA qua Email) -->
        <div class="pt-4 border-t border-slate-200 space-y-3 text-xs">
          <div class="flex items-center justify-between">
            <div class="font-extrabold text-slate-800 uppercase text-[11px] tracking-wider">3. Xác thực 2 lớp (2FA qua Email)</div>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${twoFactorEnabled ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}">
              ${twoFactorEnabled ? 'Đang bật' : 'Đang tắt'}
            </span>
          </div>
          ${twoFactorSection}
        </div>
      </div>
    `);
  },

  async requestEnable2FA() {
    try {
      const res = await api.request('/auth/2fa/enable/request', { method: 'POST' });
      this.twoFactorEnableChallenge = res;
      this.openProfileModal();
      this.toast('Đã gửi mã OTP xác nhận tới email của bạn');
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  async confirmEnable2FA() {
    const otp = (document.getElementById('2fa-enable-otp')?.value || '').trim();
    if (!/^\d{6}$/.test(otp)) {
      this.toast('Vui lòng nhập mã OTP gồm 6 chữ số', 'error');
      return;
    }
    try {
      const res = await api.request('/auth/2fa/enable/confirm', {
        method: 'POST',
        body: JSON.stringify({ otp }),
      });
      api.setAuth(api.getToken(), res.user);
      this.twoFactorEnableChallenge = null;
      this.twoFactorBackupCodesOnce = Array.isArray(res.backupCodes) ? res.backupCodes : null;
      this.syncAuthUI();
      this.openProfileModal();
      this.toast('Đã bật xác thực 2 lớp (2FA)! Hãy lưu lại 8 mã dự phòng.');
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  copyBackupCodes() {
    if (!this.twoFactorBackupCodesOnce) return;
    this.copyToClipboard(this.twoFactorBackupCodesOnce.join('\n'), 'Đã sao chép 8 mã dự phòng!');
  },

  dismissBackupCodes() {
    this.twoFactorBackupCodesOnce = null;
    this.openProfileModal();
  },

  cancelEnable2FA() {
    this.twoFactorEnableChallenge = null;
    this.openProfileModal();
  },

  async requestDisable2FA() {
    try {
      const res = await api.request('/auth/2fa/disable/request', { method: 'POST' });
      this.twoFactorDisableChallenge = res;
      this.openProfileModal();
      this.toast('Đã gửi mã OTP xác nhận tắt 2FA tới email của bạn');
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  async disable2FA() {
    const password = document.getElementById('prof-2fa-password')?.value;
    const code = (document.getElementById('prof-2fa-code')?.value || '').trim();
    if (!password || !code) {
      this.toast('Vui lòng nhập mật khẩu hiện tại và mã OTP (hoặc mã dự phòng)', 'error');
      return;
    }
    try {
      const res = await api.request('/auth/2fa/disable', {
        method: 'POST',
        body: JSON.stringify({ password, code }),
      });
      api.setAuth(api.getToken(), res.user);
      this.twoFactorDisableChallenge = null;
      this.syncAuthUI();
      this.closeModal();
      this.toast('Đã tắt xác thực 2 lớp (2FA)');
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  async submitUpdateProfile() {
    const fullName = document.getElementById('prof-fullname')?.value.trim();
    const phone = document.getElementById('prof-phone')?.value.trim();
    if (!fullName || !phone) {
      this.toast('Vui lòng nhập đầy đủ họ tên và số điện thoại', 'error');
      return;
    }
    try {
      const res = await api.request('/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({ fullName, phone }),
      });
      api.setAuth(api.getToken(), res.user);
      this.syncAuthUI();
      this.closeModal();
      this.toast('Cập nhật hồ sơ cá nhân thành công!');
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  async submitChangePassword() {
    const currentPassword = document.getElementById('prof-current-pwd')?.value;
    const newPassword = document.getElementById('prof-new-pwd')?.value;
    const confirmPassword = document.getElementById('prof-confirm-pwd')?.value;

    if (!currentPassword || !newPassword) {
      this.toast('Vui lòng nhập mật khẩu hiện tại và mật khẩu mới!', 'error');
      return;
    }
    if (newPassword.length < 6) {
      this.toast('Mật khẩu mới phải có ít nhất 6 ký tự!', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      this.toast('Mật khẩu xác nhận không khớp!', 'error');
      return;
    }

    try {
      await api.request('/auth/change-password', {
        method: 'PUT',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      this.closeModal();
      this.toast('Đã đổi mật khẩu thành công!');
    } catch (e) {
      this.toast(e.message, 'error');
    }
  },

  async logout() {
    try {
      if (api.getToken()) {
        await api.request('/auth/logout', { method: 'POST' });
      }
    } catch (_) {}
    this.clearTwoFactorUiState();
    api.clearAuth();
    this.syncAuthUI();
    this.toast('Đã đăng xuất tài khoản');
    this.navigate('home');
  },
};

window.app = app;
window.addEventListener('DOMContentLoaded', () => app.init());
