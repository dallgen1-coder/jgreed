// =========================================================================
    // PWA Manifest & 앱 아이콘 동적 생성

    // =========================================================================
    (function setupPWA() {
      const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#7CE3D3"/><circle cx="268" cy="272" r="175" fill="#B91C1C"/><circle cx="252" cy="256" r="175" fill="#EF4444"/><circle cx="252" cy="256" r="125" fill="#FFFFFF"/><circle cx="252" cy="256" r="78" fill="#EF4444"/><circle cx="252" cy="256" r="34" fill="#FFFFFF"/><g transform="translate(252,256) rotate(-42)"><rect x="-120" y="-14" width="75" height="28" rx="12" fill="#E2E8F0"/><rect x="-195" y="-11" width="80" height="22" rx="8" fill="#2563EB"/><polygon points="-160,-11 -225,-52 -200,-11" fill="#1D4ED8"/><polygon points="-160,11 -225,52 -200,11" fill="#1E40AF"/></g></svg>`;
      const iconUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(iconSvg);
      document.getElementById('apple-touch-icon').href = iconUrl;
      const manifest = {
        name: '영포티루틴 - 실시간 그룹 루틴',
        short_name: '영포티루틴',
        start_url: window.location.pathname,
        display: 'standalone',
        background_color: '#F2FBF9',
        theme_color: '#F2FBF9',
        icons: [{ src: iconUrl, sizes: '512x512', type: 'image/svg+xml', purpose: 'any maskable' }]
      };
      const blob = new Blob([JSON.stringify(manifest)], { type: 'application/json' });
      document.getElementById('pwa-manifest').href = URL.createObjectURL(blob);
    })();

    // =========================================================================
    // Supabase 연결 설정

    // =========================================================================
    const SUPABASE_URL = 'https://envyzxfscaxfrckhleqn.supabase.co';
    const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVudnl6eGZzY2F4ZnJja2hsZXFuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU0OTI0ODgsImV4cCI6MjExMTA2ODQ4OH0.RDjM8UkVknTC75BR72vKAGVLpV15Fd9ek3fBiw6KppA';
    const isSupabaseConfigured = !SUPABASE_URL.includes('YOUR_PROJECT_ID');
    const sb = isSupabaseConfigured ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
    function escapeHtml(str) {
      return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }
    function normalize6DigitCode(raw) {
      const digits = String(raw ?? '').replace(/^y40-/i, '').replace(/\D/g, '');
      return digits.length === 6 ? digits : '';
    }
    function generateNumeric6Code() {
      return String(Math.floor(100000 + Math.random() * 900000));
    }
    function getTodayStr() {
      const now = new Date();
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const d = String(now.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    function getWeekLabel(dateStr) {
      const d = new Date(dateStr);
      const firstDayOfMonth = new Date(d.getFullYear(), d.getMonth(), 1);
      const weekNum = Math.ceil((d.getDate() + firstDayOfMonth.getDay()) / 7);
      return `${d.getMonth() + 1}월 ${weekNum}주차`;
    }

    // ================= PLUS 멤버십 상태 및 정책 헬퍼 (월 7,900원 · 6명 함께 내는 그룹 패스) =================
    const PLUS_MONTHLY_PRICE = 7900;
    const PLUS_MARKET_DISCOUNT_RATE = 0.30; // PLUS 구독자 전문가 루틴 30% 상시 할인
    let isPlusMember = localStorage.getItem('y40_is_plus') === 'true';
    let purchasedMarketIds = JSON.parse(localStorage.getItem('y40_purchased_market_ids') || '[]');

    function isMarketItemPurchased(itemId) {
      return purchasedMarketIds.includes(String(itemId));
    }
    function markMarketItemPurchased(itemId) {
      const idStr = String(itemId);
      if (!purchasedMarketIds.includes(idStr)) {
        purchasedMarketIds.push(idStr);
        localStorage.setItem('y40_purchased_market_ids', JSON.stringify(purchasedMarketIds));
      }
    }
    function getMarketItemFinalPrice(item) {
      const base = Number(item?.price) || 0;
      if (!item?.isPaid || base <= 0) return { original: 0, final: 0, discounted: false, discountPct: 0 };
      if (isPlusMember) {
        const discountedPrice = Math.max(100, Math.round((base * (1 - PLUS_MARKET_DISCOUNT_RATE)) / 10) * 10);
        return { original: base, final: discountedPrice, discounted: true, discountPct: Math.round(PLUS_MARKET_DISCOUNT_RATE * 100) };
      }
      return { original: base, final: base, discounted: false, discountPct: 0 };
    }
    function formatKrw(amount) {
      return Number(amount || 0).toLocaleString('ko-KR') + '원';
    }
    function getMaxRoutinesLimit() {
      return isPlusMember ? Infinity : 5;
    }
    function getMaxRoomCapacity() {
      return isPlusMember ? 6 : 3;
    }
    function updatePlusUI() {
      const badge = document.getElementById('header-plus-badge');
      const statusPill = document.getElementById('plus-status-pill');
      const mainBtn = document.getElementById('plus-subscribe-main-btn');
      const marketBannerText = document.getElementById('market-plus-banner-text');
      const marketBannerBtn = document.getElementById('market-plus-banner-btn');
      if (isPlusMember) {
        if (badge) badge.classList.remove('hidden');
        if (statusPill) {
          statusPill.textContent = '✨ PLUS 구독중 (6인 패스)';
          statusPill.className = 'text-[11px] font-extrabold text-[#10B981] bg-[#10B981]/15 px-2.5 py-1 rounded-full';
        }
        if (mainBtn) {
          mainBtn.textContent = '✅ 영포티루틴 PLUS 이용중 (해지하기)';
          mainBtn.className = 'w-full py-3 bg-white/15 hover:bg-white/25 text-white font-extrabold text-xs rounded-2xl transition';
          mainBtn.onclick = cancelPlusMembership;
        }
        if (marketBannerText) marketBannerText.textContent = '👑 PLUS 30% 회원 할인 자동 적용중 · 전문가 루틴을 할인가로 소장하세요!';
        if (marketBannerBtn) marketBannerBtn.classList.add('hidden');
      } else {
        if (badge) badge.classList.add('hidden');
        if (statusPill) {
          statusPill.textContent = '현재: 무료 플랜';
          statusPill.className = 'text-[11px] font-bold text-neutral-300 bg-white/10 px-2.5 py-1 rounded-full';
        }
        if (mainBtn) {
          mainBtn.textContent = '월 7,900원 (6명 함께 구독 · 1인 1,317원) 시작하기 🚀';
          mainBtn.className = 'accent-btn w-full py-3.5 font-extrabold text-xs rounded-2xl shadow-lg';
          mainBtn.onclick = activatePlusMembership;
        }
        if (marketBannerText) marketBannerText.textContent = 'PLUS 구독 시(월 7,900원 · 6명 공동부담) 전문가 유료 루틴 30% 즉시 할인!';
        if (marketBannerBtn) marketBannerBtn.classList.remove('hidden');
      }
      renderTodayRoutines();
      renderMarketList(currentMarketCat);
      renderGroupMembers();
    }
    function activatePlusMembership() {
      isPlusMember = true;
      localStorage.setItem('y40_is_plus', 'true');
      refreshRestCouponsState();
      saveAccountToLocalRegistry();
      updatePlusUI();
      showToast('🎉 영포티루틴 PLUS(월 7,900원 · 6명 함께 쓰는 패스)가 활성화되었습니다! 루틴 무제한 · 전문가 마켓 30% 할인!');
    }
    function cancelPlusMembership() {
      isPlusMember = false;
      localStorage.setItem('y40_is_plus', 'false');
      saveAccountToLocalRegistry();
      updatePlusUI();
      showToast('무료 플랜으로 전환되었습니다.');
    }
    function openPlusUpsellModal(title, desc) {
      document.getElementById('upsell-modal-title').textContent = title;
      document.getElementById('upsell-modal-desc').textContent = desc;
      document.getElementById('plus-upsell-modal').classList.remove('hidden');
      lucide.createIcons();
    }
    function closePlusUpsellModal() {
      document.getElementById('plus-upsell-modal').classList.add('hidden');
    }
    function confirmUpsellUpgrade() {
      closePlusUpsellModal();
      activatePlusMembership();
    }

    // ================= 홈(로비) vs 활성 방 전환 & 내가 참여한 방 목록 자동 저장 =================
    // 앱 최초 실행·새로고침 시 항상 홈 화면(로비)부터 시작하도록 설정
    let isInLobbyHome = true;
    localStorage.setItem('y40_in_lobby', 'true');
    const storedRawCode = localStorage.getItem('y40_invite_code');
    const initialCode = normalize6DigitCode(storedRawCode) || '';
    let currentGroup = {
      id: localStorage.getItem('y40_group_id') || null,
      name: localStorage.getItem('y40_group_name') || '홈 · 내 루틴 라운지',
      code: initialCode,
      avatar: localStorage.getItem('y40_group_avatar') || '🎯',
      routineMode: localStorage.getItem('y40_group_mode') || 'PERSONAL_SHARE',
      hostNickname: localStorage.getItem('y40_group_host') || '',
      fixedRoutines: JSON.parse(localStorage.getItem('y40_group_fixed_routines') || '[]'),
      kickedUsers: JSON.parse(localStorage.getItem('y40_group_kicked_users') || '[]'),
      weeklyCouponLimit: Math.min(7, Math.max(0, Number(localStorage.getItem('y40_group_weekly_coupon_limit') ?? 2)))
    };
    function getRoomAvatarMap() {
      return JSON.parse(localStorage.getItem('y40_room_avatars') || '{}');
    }
    function saveRoomAvatarToMap(code, avatarVal) {
      if (!code) return;
      const map = getRoomAvatarMap();
      map[code] = avatarVal || '🎯';
      localStorage.setItem('y40_room_avatars', JSON.stringify(map));
    }
    function getRoomAvatar(code, fallback = '🎯') {
      const map = getRoomAvatarMap();
      return (code && map[code]) ? map[code] : (fallback || '🎯');
    }
    function renderRoomAvatarInnerHtml(rawAvatar) {
      const parsed = parseAvatarDisplay(rawAvatar || '🎯');
      if (parsed.isImage) {
        return `<img src="${escapeHtml(parsed.src)}" alt="방 이미지" class="w-full h-full object-cover" />`;
      }
      return `<span>${escapeHtml(parsed.emoji || '🎯')}</span>`;
    }
    // 그룹 고정 방에서 내 개인별 오늘 인증/체크 상태만 별도 보관 (방장 원본/내 개인루틴과 완전히 분리)
    let groupMemberChecks = JSON.parse(localStorage.getItem('y40_group_member_checks') || '{}');
    function isViewingFixedGroupRoom() {
      return !isInLobbyHome && currentGroup.routineMode === 'FIXED_GROUP';
    }
    function isCurrentRoomHost() {
      if (isInLobbyHome) return true;
      const myNick = (currentMember.nickname || '').trim();
      const hostNick = (currentGroup.hostNickname || '').trim();
      if (!hostNick) return false;
      return myNick === hostNick;
    }
    const ALL_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];
    const DAY_LABELS_KO = ['일', '월', '화', '수', '목', '금', '토'];
    function isRoutineActiveToday(r) {
      if (!Array.isArray(r.days) || r.days.length === 0) return true;
      const todayDay = new Date().getDay();
      return r.days.includes(todayDay);
    }
    function formatRoutineDaysBadge(days) {
      if (!Array.isArray(days) || days.length === 0 || days.length === 7) return '매일';
      const sorted = [...days].sort((a, b) => (a === 0 ? 7 : a) - (b === 0 ? 7 : b));
      if (sorted.join(',') === '1,2,3,4,5') return '평일';
      if (sorted.join(',') === '6,0') return '주말';
      return sorted.map(d => DAY_LABELS_KO[d]).join('·');
    }

    // ================= 24시간제 시간 파싱 및 자동 정렬 유틸리티 =================
    function parseRoutineStartMinutes(timeStr) {
      const str = String(timeStr || '09:00').trim();
      const match = str.match(/(\d{1,2}):(\d{2})/);
      if (!match) return 9 * 60;
      const h = Math.min(23, Math.max(0, parseInt(match[1], 10)));
      const m = Math.min(59, Math.max(0, parseInt(match[2], 10)));
      return h * 60 + m;
    }
    function parseRoutineTimeRange(timeStr) {
      const str = String(timeStr || '09:00').trim();
      const matches = [...str.matchAll(/(\d{1,2}):(\d{2})/g)];
      if (matches.length === 0) {
        return { startHour: '09', startMin: '00', endHour: '', endMin: '' };
      }
      const startHour = String(Math.min(23, Math.max(0, parseInt(matches[0][1], 10)))).padStart(2, '0');
      const startMin = String(Math.min(59, Math.max(0, parseInt(matches[0][2], 10)))).padStart(2, '0');
      if (matches.length >= 2) {
        const endHour = String(Math.min(23, Math.max(0, parseInt(matches[1][1], 10)))).padStart(2, '0');
        const endMin = String(Math.min(59, Math.max(0, parseInt(matches[1][2], 10)))).padStart(2, '0');
        return { startHour, startMin, endHour, endMin };
      }
      return { startHour, startMin, endHour: '', endMin: '' };
    }
    function sortRoutinesByTime(list) {
      if (!Array.isArray(list)) return [];
      return [...list].sort((a, b) => {
        const diff = parseRoutineStartMinutes(a.time) - parseRoutineStartMinutes(b.time);
        if (diff !== 0) return diff;
        return String(a.id || '').localeCompare(String(b.id || ''));
      });
    }

    function getActiveRoutinesList() {
      if (!isViewingFixedGroupRoom()) {
        return sortRoutinesByTime(routines.filter(isRoutineActiveToday));
      }
      const today = getTodayStr();
      const roomChecks = (groupMemberChecks[currentGroup.code] && groupMemberChecks[currentGroup.code][today]) || {};
      return sortRoutinesByTime((currentGroup.fixedRoutines || []).filter(isRoutineActiveToday)).map(fr => {
        const chk = roomChecks[String(fr.id)] || {};
        return {
          ...fr,
          completed: !!chk.completed,
          restProtected: !!chk.restProtected,
          verifyMethod: chk.verifyMethod || null,
          streak: chk.streak || fr.streak || 1
        };
      });
    }
    function persistFixedGroupState() {
      localStorage.setItem('y40_group_mode', currentGroup.routineMode || 'PERSONAL_SHARE');
      localStorage.setItem('y40_group_host', currentGroup.hostNickname || '');
      localStorage.setItem('y40_group_fixed_routines', JSON.stringify(currentGroup.fixedRoutines || []));
      localStorage.setItem('y40_group_member_checks', JSON.stringify(groupMemberChecks));
    }
    let savedRooms = JSON.parse(localStorage.getItem('y40_saved_rooms') || '[]');
    // 예전 자동 생성된 기본 더미 방(202601) 정리
    if (savedRooms.length === 1 && savedRooms[0].code === '202601' && !savedRooms[0].id) {
      savedRooms = [];
      localStorage.setItem('y40_saved_rooms', JSON.stringify(savedRooms));
    }
    let currentMember = {
      id: localStorage.getItem('y40_member_id') || null,
      dcUserId: localStorage.getItem('y40_dc_user_id') || null,
      nickname: localStorage.getItem('y40_nickname') || '',
      password: localStorage.getItem('y40_password') || '',
      avatar: localStorage.getItem('y40_avatar') || '🙋🏻‍♂️',
      photoUrl: localStorage.getItem('y40_photo_url') || '',
      bio: localStorage.getItem('y40_bio') || ''
    };
    let activeRoomChannel = null;
    function upsertSavedRoom(roomObj) {
      if (!roomObj || !roomObj.code) return;
      const idx = savedRooms.findIndex(r => r.code === roomObj.code);
      const prev = idx >= 0 ? savedRooms[idx] : {};
      const resolvedAvatar = roomObj.avatar || prev.avatar || getRoomAvatar(roomObj.code, '🎯');
      saveRoomAvatarToMap(roomObj.code, resolvedAvatar);
      const entry = {
        code: roomObj.code,
        name: roomObj.name || prev.name || `그룹 (${roomObj.code})`,
        avatar: resolvedAvatar,
        id: roomObj.id || prev.id || null,
        memberId: roomObj.memberId !== undefined ? roomObj.memberId : (prev.memberId || null),
        routineMode: roomObj.routineMode || prev.routineMode || 'PERSONAL_SHARE',
        hostNickname: roomObj.hostNickname !== undefined ? roomObj.hostNickname : (prev.hostNickname || ''),
        fixedRoutines: roomObj.fixedRoutines !== undefined ? roomObj.fixedRoutines : (prev.fixedRoutines || []),
        weeklyCouponLimit: roomObj.weeklyCouponLimit !== undefined ? Math.min(7, Math.max(0, Number(roomObj.weeklyCouponLimit))) : (prev.weeklyCouponLimit !== undefined ? prev.weeklyCouponLimit : 2),
        lastVisited: new Date().toISOString()
      };
      if (idx >= 0) {
        savedRooms[idx] = entry;
      } else {
        savedRooms.unshift(entry);
      }
      localStorage.setItem('y40_saved_rooms', JSON.stringify(savedRooms));
      saveAccountToLocalRegistry();
      renderSavedRoomsLobby();
    }
    function removeSavedRoom(code, event) {
      if (event) event.stopPropagation();
      savedRooms = savedRooms.filter(r => r.code !== code);
      localStorage.setItem('y40_saved_rooms', JSON.stringify(savedRooms));
      saveAccountToLocalRegistry();
      renderSavedRoomsLobby();
      updateHeaderUI();
      showToast(`🗑️ 방(${code})이 내 목록에서 제거되었습니다.`);
    }
    function goToLobbyHome() {
      isInLobbyHome = true;
      localStorage.setItem('y40_in_lobby', 'true');
      if (activeRoomChannel && sb) {
        sb.removeChannel(activeRoomChannel);
        activeRoomChannel = null;
      }
      applyLobbyOrRoomView();
      renderTodayRoutines();
      renderSavedRoomsLobby();
      showToast('🏠 홈 화면(내 원래 개인 루틴)으로 복귀했습니다.');
    }
    async function enterSavedRoom(code) {
      const target = savedRooms.find(r => r.code === code);
      isInLobbyHome = false;
      localStorage.setItem('y40_in_lobby', 'false');
      currentGroup.code = code;
      currentGroup.name = target?.name || `그룹 (${code})`;
      currentGroup.avatar = target?.avatar || getRoomAvatar(code, '🎯');
      currentGroup.id = target?.id || null;
      currentGroup.routineMode = target?.routineMode || 'PERSONAL_SHARE';
      currentGroup.hostNickname = target?.hostNickname || '';
      currentGroup.fixedRoutines = target?.fixedRoutines || [];
      currentGroup.weeklyCouponLimit = target?.weeklyCouponLimit !== undefined ? Math.min(7, Math.max(0, Number(target.weeklyCouponLimit))) : 2;
      currentMember.id = target?.memberId || null;
      localStorage.setItem('y40_invite_code', currentGroup.code);
      localStorage.setItem('y40_group_name', currentGroup.name);
      localStorage.setItem('y40_group_avatar', currentGroup.avatar);
      persistFixedGroupState();
      if (currentGroup.id) localStorage.setItem('y40_group_id', currentGroup.id);
      else localStorage.removeItem('y40_group_id');
      if (currentMember.id) localStorage.setItem('y40_member_id', currentMember.id);
      else localStorage.removeItem('y40_member_id');
      applyLobbyOrRoomView();
      renderTodayRoutines();
      await initRealtimeGroup();
      showToast(`🚪 [${currentGroup.name}] 방에 입장했습니다!`);
    }
    function applyLobbyOrRoomView() {
      const lobbySec = document.getElementById('home-lobby-section');
      const roomSec = document.getElementById('active-room-section');
      const headerHomeBtn = document.getElementById('header-home-btn');
      const headerBrandIcon = document.getElementById('header-brand-icon');
      const headerRoomAvatar = document.getElementById('header-room-avatar-box');
      const routineHomeBtn = document.getElementById('routine-section-home-btn');
      const dashSub = document.getElementById('dashboard-subtitle-text');
      const modeBadge = document.getElementById('header-room-mode-badge');
      const secHeading = document.getElementById('routine-section-heading');
      const addRoutineBtn = document.getElementById('add-routine-action-btn');
      const soloBox = document.getElementById('solo-progress-box');
      const splitBox = document.getElementById('split-group-progress-box');
      if (isInLobbyHome) {
        if (soloBox) soloBox.classList.remove('hidden');
        if (splitBox) splitBox.classList.add('hidden');
        lobbySec.classList.remove('hidden');
        roomSec.classList.add('hidden');
        headerHomeBtn.classList.add('hidden');
        if (headerRoomAvatar) headerRoomAvatar.classList.add('hidden');
        headerBrandIcon.classList.remove('hidden');
        routineHomeBtn.classList.add('hidden');
        if (modeBadge) modeBadge.classList.add('hidden');
        if (secHeading) secHeading.textContent = '나의 오늘 루틴';
        if (addRoutineBtn) addRoutineBtn.classList.remove('hidden');
        dashSub.classList.remove('hidden');
        dashSub.textContent = '나만의 핵심 루틴을 관리하고, 아래 참여 중인 그룹 방을 선택해 입장하세요.';
      } else {
        if (soloBox) soloBox.classList.add('hidden');
        if (splitBox) splitBox.classList.remove('hidden');
        lobbySec.classList.add('hidden');
        roomSec.classList.remove('hidden');
        headerHomeBtn.classList.remove('hidden');
        headerBrandIcon.classList.add('hidden');
        if (headerRoomAvatar) {
          headerRoomAvatar.classList.remove('hidden');
          headerRoomAvatar.innerHTML = renderRoomAvatarInnerHtml(currentGroup.avatar);
        }
        routineHomeBtn.classList.remove('hidden');
        dashSub.classList.add('hidden');
        if (isViewingFixedGroupRoom()) {
          const isHost = isCurrentRoomHost();
          if (modeBadge) {
            modeBadge.classList.remove('hidden');
            modeBadge.textContent = isHost ? '🔒 고정·방장' : '🔒 그룹고정';
          }
          if (secHeading) secHeading.textContent = '우리 방 고정 루틴';
          if (addRoutineBtn) addRoutineBtn.classList.toggle('hidden', !isHost);
        } else {
          if (modeBadge) {
            modeBadge.classList.remove('hidden');
            modeBadge.textContent = '👤 개인공유';
          }
          if (secHeading) secHeading.textContent = '나의 오늘 루틴';
          if (addRoutineBtn) addRoutineBtn.classList.remove('hidden');
        }
      }
      refreshRestCouponsState(false);
      updateHeaderUI();
      lucide.createIcons();
    }
    function renderSavedRoomsLobby() {
      const container = document.getElementById('saved-rooms-list');
      const countBadge = document.getElementById('saved-rooms-count-badge');
      if (countBadge) countBadge.textContent = `${savedRooms.length}개`;
      if (!container) return;
      if (savedRooms.length === 0) {
        container.innerHTML = `
          <div class="text-center py-7 bg-[#F2FBF9] rounded-2xl border border-dashed border-black/15 space-y-1">
            <p class="text-xs font-extrabold text-[#5F5C58]">아직 참여 중인 그룹 방이 없습니다</p>
            <p class="text-[11px] text-[#94908A]">아래 버튼으로 새 방을 만들거나 친구의 초대코드로 입장해 보세요!</p>
          </div>
        `;
        return;
      }
      container.innerHTML = savedRooms.map(room => {
        const isFixed = room.routineMode === 'FIXED_GROUP';
        const modeTag = isFixed
          ? '<span class="text-[9px] font-extrabold bg-[#10B981]/12 text-[#10B981] px-1.5 py-0.2 rounded shrink-0">🔒 그룹고정</span>'
          : '<span class="text-[9px] font-extrabold bg-black/[0.06] text-[#5F5C58] px-1.5 py-0.2 rounded shrink-0">👤 개인공유</span>';
        return `
        <div onclick="enterSavedRoom('${escapeHtml(room.code)}')" class="p-3 rounded-2xl bg-[#F2FBF9] hover:bg-[#E2F4F0] border border-black/[0.07] flex items-center justify-between gap-2 cursor-pointer transition group">
          <div class="flex items-center gap-3 min-w-0 flex-1">
            <div class="w-11 h-11 rounded-xl bg-[#0F3D38] text-white flex items-center justify-center text-lg overflow-hidden shrink-0 border border-black/10">
              ${renderRoomAvatarInnerHtml(room.avatar || getRoomAvatar(room.code, '🎯'))}
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <p class="text-xs font-extrabold text-[#0F3D38] group-hover:text-[#10B981] truncate transition">${escapeHtml(room.name)}</p>
                ${modeTag}
              </div>
              <p class="text-[10px] text-[#5F5C58] mt-0.5">초대코드: <span class="font-mono font-bold">${escapeHtml(room.code)}</span> · 터치하여 입장</p>
            </div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <span class="primary-dark-btn px-2.5 py-1.5 text-[10px] font-extrabold rounded-lg">입장 →</span>
            <button type="button" onclick="removeSavedRoom('${escapeHtml(room.code)}', event)" class="p-1.5 text-[#94908A] hover:text-rose-500 rounded-lg" title="목록에서 방 나가기">
              <i data-lucide="log-out" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>
      `;
      }).join('');
      lucide.createIcons();
    }

    // ================= 루틴 초기화 및 상태 =================
    let activeRoutineDateKey = getTodayStr();
    function normalizeRoutinesForToday(list) {
      const today = getTodayStr();
      if (!Array.isArray(list)) return [];
      return list.map(r => {
        const isDoneToday = r.completed === true && r.completedDate === today;
        const isRestToday = r.restProtected === true && r.completedDate === today;
        return {
          ...r,
          completed: isDoneToday || isRestToday,
          restProtected: isRestToday,
          completedDate: (isDoneToday || isRestToday) ? today : null,
          verifyMethod: (isDoneToday || isRestToday) ? (r.verifyMethod || 'check') : null
        };
      });
    }
    const defaultRoutinesSeed = [
      { id: 1, title: '💧 아침 기상 후 물 한 잔 & 스트레칭', time: '07:30 ~ 08:00', type: 'check', completed: false, restProtected: false, completedDate: null, streak: 1 },
      { id: 2, title: '📚 오늘의 핵심 집중 학습 50분', time: '13:00 ~ 15:00', type: 'check', completed: false, restProtected: false, completedDate: null, streak: 1 },
      { id: 3, title: '🏃🏻‍♂️ 가벼운 산책 또는 운동 30분', time: '20:00 ~ 20:30', type: 'check', completed: false, restProtected: false, completedDate: null, streak: 1 }
    ];
    const storedRoutinesRaw = JSON.parse(localStorage.getItem('y40_routines') || 'null');
    let routines = sortRoutinesByTime(storedRoutinesRaw ? normalizeRoutinesForToday(storedRoutinesRaw) : defaultRoutinesSeed);
    localStorage.setItem('y40_routines', JSON.stringify(routines));
    localStorage.setItem('y40_routine_active_date', activeRoutineDateKey);
    function checkAndResetDailyRoutines(notify = false) {
      refreshRestCouponsState(notify);
      const nowToday = getTodayStr();
      if (nowToday !== activeRoutineDateKey) {
        activeRoutineDateKey = nowToday;
        routines = normalizeRoutinesForToday(routines);
        localStorage.setItem('y40_routines', JSON.stringify(routines));
        localStorage.setItem('y40_routine_active_date', nowToday);
        if (typeof saveAccountToLocalRegistry === 'function') {
          saveAccountToLocalRegistry();
        }
        if (typeof updateTodayDateBadge === 'function') updateTodayDateBadge();
        if (typeof updateSoundToggleBtn === 'function') updateSoundToggleBtn();
        if (typeof updateBullseyeStreakBadge === 'function') updateBullseyeStreakBadge();
        if (typeof renderTodayRoutines === 'function') renderTodayRoutines();
        if (typeof renderGroupMembers === 'function') renderGroupMembers();
        if (typeof renderReportAndDiary === 'function') renderReportAndDiary();
        if (!isInLobbyHome && typeof syncMyMemberRecord === 'function') {
          syncMyMemberRecord();
        }
        if (notify) {
          showToast('🌅 새로운 하루가 시작되어 오늘 루틴과 달성률이 초기화되었습니다!');
        }
      }
    }
    setInterval(() => checkAndResetDailyRoutines(true), 60 * 1000);
    let dailyHistory = JSON.parse(localStorage.getItem('y40_daily_history') || '{}');
    let groupDailyHistory = JSON.parse(localStorage.getItem('y40_group_daily_history') || '{}');
    let reportGrassMode = 'personal';
    let weeklyDiaries = JSON.parse(localStorage.getItem('y40_weekly_diaries') || '[]');
    // ================= 주간 쉬는 날 쿠폰 (매주 월요일 00:00 KST 자동 리셋 & 이월 불가) =================
    // 기존에 누적·증가되던 구버전 y40_coupons 값 초기화 (1회성 마이그레이션)
    if (!localStorage.getItem('y40_weekly_coupon_migrated_v1')) {
      localStorage.removeItem('y40_coupons');
      localStorage.setItem('y40_weekly_coupon_migrated_v1', 'true');
    }

    function getKstMondayWeekKey(dateObj = new Date()) {
      // KST (UTC+9) 기준 시각으로 변환
      const utcMs = dateObj.getTime() + (dateObj.getTimezoneOffset() * 60000);
      const kstDate = new Date(utcMs + 9 * 3600000);
      const dayOfWeek = kstDate.getUTCDay(); // 0(일) ~ 6(토)
      const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      const monday = new Date(Date.UTC(
        kstDate.getUTCFullYear(),
        kstDate.getUTCMonth(),
        kstDate.getUTCDate() + diffToMonday
      ));
      const y = monday.getUTCFullYear();
      const m = String(monday.getUTCMonth() + 1).padStart(2, '0');
      const d = String(monday.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }

    function sanitizeWeeklyCouponLimit(val, fallback = 2) {
      if (val === undefined || val === null || val === '') return fallback;
      const num = Number(val);
      if (Number.isNaN(num)) return fallback;
      return Math.min(7, Math.max(0, Math.floor(num)));
    }

    function getActiveCouponScopeKey() {
      if (!isInLobbyHome && currentGroup && currentGroup.code) {
        return `room_${currentGroup.code}`;
      }
      return 'personal_home';
    }

    function getWeeklyCouponLimitForCurrentContext() {
      if (!isInLobbyHome && currentGroup && currentGroup.code) {
        return sanitizeWeeklyCouponLimit(currentGroup.weeklyCouponLimit, 2);
      }
      return sanitizeWeeklyCouponLimit(localStorage.getItem('y40_personal_weekly_coupon_limit'), 2);
    }

    function getWeeklyCouponUsageStore() {
      try {
        return JSON.parse(localStorage.getItem('y40_weekly_coupon_usage') || '{}');
      } catch (e) {
        return {};
      }
    }

    function getWeeklyCouponUsedCount() {
      const store = getWeeklyCouponUsageStore();
      const scope = getActiveCouponScopeKey();
      const currentWeek = getKstMondayWeekKey();
      const entry = store[scope];
      if (!entry || entry.weekKey !== currentWeek) {
        // 월요일 00:00 (KST)이 지나 주차가 바뀌면 사용 횟수 0으로 자동 리셋 (미사용 쿠폰 이월 불가)
        if (entry && entry.weekKey !== currentWeek) {
          store[scope] = { weekKey: currentWeek, used: 0 };
          localStorage.setItem('y40_weekly_coupon_usage', JSON.stringify(store));
        }
        return 0;
      }
      return Math.max(0, Math.floor(Number(entry.used) || 0));
    }

    function incrementWeeklyCouponUsedCount() {
      const store = getWeeklyCouponUsageStore();
      const scope = getActiveCouponScopeKey();
      const currentWeek = getKstMondayWeekKey();
      const prevUsed = (store[scope] && store[scope].weekKey === currentWeek)
        ? Math.max(0, Math.floor(Number(store[scope].used) || 0))
        : 0;
      store[scope] = { weekKey: currentWeek, used: prevUsed + 1 };
      localStorage.setItem('y40_weekly_coupon_usage', JSON.stringify(store));
    }

    let restCoupons = 2;
    let lastKnownKstWeekKey = getKstMondayWeekKey();

    function refreshRestCouponsState(notifyReset = false) {
      const currentWeek = getKstMondayWeekKey();
      const weekChanged = lastKnownKstWeekKey && lastKnownKstWeekKey !== currentWeek;
      lastKnownKstWeekKey = currentWeek;
      const limit = getWeeklyCouponLimitForCurrentContext();
      const used = getWeeklyCouponUsedCount();
      // 잔여 쿠폰 = 설정된 주간 쿠폰 한도 - 이번 주 사용 횟수 (최소 0, 최대 설정 한도 — 이월 불가)
      restCoupons = Math.max(0, limit - used);
      const badgeEl = document.getElementById('coupon-count-text');
      if (badgeEl) badgeEl.textContent = String(restCoupons);
      if (notifyReset && weekChanged) {
        showToast(`🎫 월요일 00:00 (KST) 기준으로 주간 쉬는 날 쿠폰이 ${limit}장으로 초기화되었습니다!`);
      }
      return { limit, used, remaining: restCoupons };
    }
    refreshRestCouponsState(false);
    let friendsList = JSON.parse(localStorage.getItem('y40_friends') || '[]');
    let receivedFriendRequests = JSON.parse(localStorage.getItem('y40_friend_req_in') || '[]');
    let sentFriendRequests = JSON.parse(localStorage.getItem('y40_friend_req_out') || '[]');
    let hasUnreadDm = false;
    let dmMessages = JSON.parse(localStorage.getItem('y40_dm_messages') || '{}');
    let activeDmPartner = null;
    let dmChannel = null;
    let membersList = [];
    let liveFeeds = [];
    let selectedPeerMember = null;
    let pendingClipboardCode = null;
    let isDiaryPrivate = false;
    let selectedQuickMood = '🔥';
    let editingRoutineId = null;
    let tempProfileAvatar = '🙋🏻‍♂️';
    let tempProfilePhotoUrl = '';
    let tempProfilePhotoFile = null;

    // ================= 루틴 참고 · 마켓 (무료 + 유료 프리미엄 루틴) =================
    const marketItems = [
      {
        id: 'mk-prof',
        category: 'univ',
        isPaid: false,
        price: 0,
        creatorName: '김민형 교수',
        priceLabel: '무료',
        badge: '🆓 무료 · 교수 시그니처',
        title: '현직 교수 김민형 아침 연구 루틴',
        rate: '94%',
        preview: [
          '07:00 ~ 07:30 스마트폰 OFF · 백지 손글씨 사색 30분',
          '07:30 ~ 08:30 골든타임 딥워크 (핵심 1가지 완결)',
          '12:30 ~ 12:55 이어폰 없는 사색 산책 25분'
        ],
        importTasks: [
          { title: '✍️ 스마트폰 OFF · 백지 손글씨 사색 30분', time: '07:00 ~ 07:30', type: 'check' },
          { title: '🧠 오전 골든타임 딥워크 (핵심 1가지 완결)', time: '07:30 ~ 08:30', type: 'check' },
          { title: '🚶🏻‍♂️ 이어폰 없는 사색 산책 25분', time: '12:30 ~ 12:55', type: 'check' }
        ]
      },
      {
        id: 'mk-worker-free',
        category: 'worker',
        isPaid: false,
        price: 0,
        creatorName: '영포티 에디터',
        priceLabel: '무료',
        badge: '🆓 무료 · 직장인 기본',
        title: '직장인 퇴근 후 1시간 자기계발 루틴',
        rate: '86%',
        preview: ['19:30 ~ 19:45 퇴근 직후 15분 스트레칭', '20:00 ~ 20:30 직무 독서 30분'],
        importTasks: [
          { title: '🧘🏻‍♂️ 퇴근 직후 15분 스트레칭', time: '19:30 ~ 19:45', type: 'check' },
          { title: '📚 퇴근 후 직무 아티클·독서 30분', time: '20:00 ~ 20:30', type: 'check' }
        ]
      },
      {
        id: 'mk-cpa-paid',
        category: 'exam',
        isPaid: true,
        price: 1900,
        creatorName: '박세무 수석합격생',
        priceLabel: '1,900원',
        badge: '💎 전문가 루틴 · 수석 합격생 비법',
        title: '세무사·CPA 동차 합격생 14시간 순공 루틴',
        rate: '96%',
        preview: ['07:00 ~ 07:40 세법 조문 백지복습 40분', '13:30 ~ 15:00 재무회계 기출 타임어택', '21:30 ~ 22:30 오답노트 3회독 마감'],
        importTasks: [
          { title: '💻 세법 조문 백지복습 40분 집중', time: '07:00 ~ 07:40', type: 'check' },
          { title: '✍️ 재무회계 기출 20문제 타임어택', time: '13:30 ~ 15:00', type: 'check' },
          { title: '📒 당일 틀린 문제 오답노트 3회독', time: '21:30 ~ 22:30', type: 'check' }
        ]
      },
      {
        id: 'mk-exec-paid',
        category: 'worker',
        isPaid: true,
        price: 1200,
        creatorName: '이준호 시니어 PM',
        priceLabel: '1,200원',
        badge: '💎 전문가 루틴 · 상위 1% 미라클모닝',
        title: '실리콘밸리 시니어 PM의 새벽 5시 몰입 루틴',
        rate: '93%',
        preview: ['05:15 ~ 05:35 냉수 샤워 & 10분 명상', '05:40 ~ 07:10 딥워크 핵심 기획 90분', '22:30 ~ 23:00 디지털 디톡스 취침 준비'],
        importTasks: [
          { title: '🧘 새벽 기상 후 10분 호흡 명상', time: '05:15 ~ 05:35', type: 'check' },
          { title: '🚀 딥워크 핵심 과제 90분 몰입', time: '05:40 ~ 07:10', type: 'check' },
          { title: '🌙 스마트폰 끄고 수면 루틴 준비', time: '22:30 ~ 23:00', type: 'check' }
        ]
      },
      {
        id: 'mk-univ-paid',
        category: 'univ',
        isPaid: true,
        price: 500,
        creatorName: '최유진 전액장학생',
        priceLabel: '500원',
        badge: '💎 전문가 루틴 · 전액장학생 풀패키지',
        title: '학점 4.5 + 영어 스피킹 동시 달성 루틴',
        rate: '92%',
        preview: ['08:30 ~ 08:55 원어민 쉐도잉 25분', '16:00 ~ 16:40 당일 전공 필기 당일 복습'],
        importTasks: [
          { title: '🇬🇧 아침 원어민 쉐도잉 25분', time: '08:30 ~ 08:55', type: 'check' },
          { title: '📖 당일 전공 수업 내용 40분 복습', time: '16:00 ~ 16:40', type: 'check' }
        ]
      }
    ];
    let currentMarketCat = 'all';
    let pendingImportPayload = null;
    function parseAvatarDisplay(rawAvatar) {
      const val = String(rawAvatar || '🙋🏻‍♂️');
      if (val.startsWith('IMG:')) {
        return { isImage: true, src: val.slice(4), emoji: '🙋🏻‍♂️' };
      }
      if (val.startsWith('http://') || val.startsWith('https://') || val.startsWith('data:image/')) {
        return { isImage: true, src: val, emoji: '🙋🏻‍♂️' };
      }
      return { isImage: false, src: '', emoji: val };
    }
    function getEncodedAvatarValue() {
      if (currentMember.photoUrl) {
        return `IMG:${currentMember.photoUrl}`;
      }
      return currentMember.avatar || '🙋🏻‍♂️';
    }
    function renderAvatarBadgeHtml(rawAvatar, sizeClass = 'w-8 h-8 text-lg') {
      const parsed = parseAvatarDisplay(rawAvatar);
      if (parsed.isImage) {
        return `<img src="${escapeHtml(parsed.src)}" alt="프로필" class="${sizeClass} rounded-full object-cover border border-black/10 shrink-0" />`;
      }
      return `<span class="${sizeClass} rounded-full bg-[#E2F4F0] border border-black/[0.06] flex items-center justify-center shrink-0">${escapeHtml(parsed.emoji)}</span>`;
    }


    // ================= 실시간 그룹 방 초대 상태 & 예외 처리 설정 =================
    const ROOM_INVITE_TTL_MS = 24 * 60 * 60 * 1000;      // 초대 유효시간: 24시간
    const ROOM_INVITE_COOLDOWN_MS = 5 * 60 * 1000;     // 재전송 쿨타임: 5분 (도배 방지)

    let receivedRoomInvites = JSON.parse(localStorage.getItem('y40_room_invites_in') || '[]');
    let sentRoomInvites = JSON.parse(localStorage.getItem('y40_room_invites_out') || '[]');
    let roomInviteCooldowns = JSON.parse(localStorage.getItem('y40_room_invite_cooldowns') || '{}');
    let selectedInviteFriendNicks = new Set();

    function isRoomInviteExpired(inv) {
      if (!inv || !inv.expiresAt) return false;
      return Date.now() > new Date(inv.expiresAt).getTime();
    }

    function getInviteCooldownRemainingMs(roomCode, targetNick) {
      const key = `${roomCode}:${targetNick}`;
      const lastSentAt = roomInviteCooldowns[key];
      if (!lastSentAt) return 0;
      const elapsed = Date.now() - Number(lastSentAt);
      return Math.max(0, ROOM_INVITE_COOLDOWN_MS - elapsed);
    }

    function updateRoomInviteBadges() {
      const validInCount = receivedRoomInvites.filter(inv => !isRoomInviteExpired(inv)).length;
      const lobbyBadge = document.getElementById('lobby-room-invite-badge');
      const roomDot = document.getElementById('room-header-invite-dot');
      if (lobbyBadge) {
        lobbyBadge.textContent = String(validInCount);
        lobbyBadge.classList.toggle('hidden', validInCount === 0);
      }
      if (roomDot) {
        roomDot.classList.toggle('hidden', validInCount === 0);
      }
      if (typeof updateFriendNotificationBadge === 'function') {
        updateFriendNotificationBadge();
      }
    }

    function saveRoomInvitesState() {
      localStorage.setItem('y40_room_invites_in', JSON.stringify(receivedRoomInvites));
      localStorage.setItem('y40_room_invites_out', JSON.stringify(sentRoomInvites));
      localStorage.setItem('y40_room_invite_cooldowns', JSON.stringify(roomInviteCooldowns));
      updateRoomInviteBadges();
      if (typeof saveAccountToLocalRegistry === 'function') {
        saveAccountToLocalRegistry();
      }
    }
