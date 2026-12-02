// ================= Safari 초대 링크 접속 & PWA 원클릭 입장 감지 =================
    async function handleInviteUrlAndClipboard() {
      const urlParams = new URLSearchParams(window.location.search);
      const rawUrlCode = urlParams.get('code');
      const cleanUrlCode = normalize6DigitCode(rawUrlCode);
      const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
      if (cleanUrlCode) {
        try {
          await navigator.clipboard.writeText(cleanUrlCode);
        } catch (e) {}
        window.history.replaceState({}, document.title, window.location.pathname);
        if (!isStandalone) {
          document.getElementById('banner-copied-code').textContent = cleanUrlCode;
          document.getElementById('invite-safari-banner').classList.remove('hidden');
          lucide.createIcons();
        }
        openClipboardInviteModal(cleanUrlCode);
        return;
      }
      if (isStandalone && navigator.clipboard && navigator.clipboard.readText) {
        try {
          const clipText = (await navigator.clipboard.readText()).trim();
          const extracted = normalize6DigitCode(clipText);
          if (extracted && extracted !== currentGroup.code) {
            openClipboardInviteModal(extracted);
          }
        } catch (e) {}
      }
    }

    function openClipboardInviteModal(code) {
      pendingClipboardCode = code;
      document.getElementById('detected-invite-code').textContent = code;
      document.getElementById('clipboard-invite-modal').classList.remove('hidden');
      lucide.createIcons();
    }

    function dismissClipboardInvite() {
      pendingClipboardCode = null;
      document.getElementById('clipboard-invite-modal').classList.add('hidden');
    }

    async function acceptClipboardInvite() {
      if (!pendingClipboardCode) return;
      const code = pendingClipboardCode;
      dismissClipboardInvite();
      document.getElementById('join-code-input').value = code;
      await joinGroupWithCode(code);
    }

    // ================= A. 간편 로그인 & 기기 내 계정 저장/전환 =================
    function renderSavedAccountsBox() {
      const savedAccounts = JSON.parse(localStorage.getItem('y40_accounts') || '{}');
      const nicks = Object.keys(savedAccounts);
      const box = document.getElementById('saved-accounts-box');
      const list = document.getElementById('saved-accounts-list');
      if (nicks.length === 0) {
        box.classList.add('hidden');
        return;
      }
      box.classList.remove('hidden');
      list.innerHTML = nicks.map(nick => {
        const acc = savedAccounts[nick];
        const avatarVal = acc.photoUrl ? `IMG:${acc.photoUrl}` : (acc.avatar || '🙋🏻‍♂️');
        return `
          <div class="flex items-center justify-between bg-white border border-black/[0.08] px-2.5 py-1.5 rounded-xl">
            <button type="button" onclick="quickSwitchSavedAccount('${escapeHtml(nick)}')" class="flex items-center gap-2 flex-1 text-left min-w-0">
              ${renderAvatarBadgeHtml(avatarVal, 'w-6 h-6 text-xs')}
              <span class="text-xs font-extrabold text-[#0F3D38] truncate">${escapeHtml(nick)}</span>
              ${currentMember.nickname === nick ? '<span class="text-[9px] font-extrabold accent-soft-bg px-1.5 py-0.5 rounded-full">현재 접속</span>' : ''}
            </button>
            <button type="button" onclick="deleteSavedAccount('${escapeHtml(nick)}')" class="text-[10px] font-bold text-[#94908A] hover:text-rose-500 px-1.5">삭제</button>
          </div>
        `;
      }).join('');
    }

    async function quickSwitchSavedAccount(nick) {
      const savedAccounts = JSON.parse(localStorage.getItem('y40_accounts') || '{}');
      const acc = savedAccounts[nick];
      if (!acc) return;
      document.getElementById('login-nick-input').value = nick;
      document.getElementById('login-pw-input').value = acc.password || '';
      await submitDcLogin();
    }

    function deleteSavedAccount(nick) {
      const savedAccounts = JSON.parse(localStorage.getItem('y40_accounts') || '{}');
      delete savedAccounts[nick];
      if (typeof safeSetLocalStorage === 'function') {
        safeSetLocalStorage('y40_accounts', JSON.stringify(savedAccounts));
      } else {
        localStorage.setItem('y40_accounts', JSON.stringify(savedAccounts));
      }
      renderSavedAccountsBox();
    }

    function openDcLoginModal(allowClose = true) {
      renderSavedAccountsBox();
      document.getElementById('login-nick-input').value = (currentMember.nickname === '게스트' || currentMember.nickname.startsWith('유동_')) ? '' : (currentMember.nickname || '');
      document.getElementById('login-pw-input').value = currentMember.password || '';
      document.getElementById('dc-login-close-btn').classList.toggle('hidden', !allowClose);
      document.getElementById('dc-login-modal').classList.remove('hidden');
      lucide.createIcons();
    }

    function closeDcLoginModal() {
      document.getElementById('dc-login-modal').classList.add('hidden');
    }

    async function syncDcUserToSupabase(nick, pw, profileOverrides = {}) {
      if (!sb) return null;
      try {
        const { data: existingUser } = await sb
          .from('dc_users')
          .select('*')
          .eq('nickname', nick)
          .maybeSingle();
        if (existingUser) {
          if (existingUser.password && existingUser.password !== pw) {
            return { error: 'PASSWORD_MISMATCH' };
          }
          const updatedPayload = {
            password: pw,
            avatar: profileOverrides.avatar ?? existingUser.avatar ?? '🙋🏻‍♂️',
            photo_url: profileOverrides.photoUrl ?? existingUser.photo_url ?? '',
            bio: profileOverrides.bio ?? existingUser.bio ?? '',
            friends: profileOverrides.friends ?? existingUser.friends ?? friendsList,
            routines: profileOverrides.routines ?? existingUser.routines ?? routines,
            updated_at: new Date().toISOString()
          };
          const { data: updated } = await sb
            .from('dc_users')
            .update(updatedPayload)
            .eq('id', existingUser.id)
            .select()
            .maybeSingle();
          return { user: updated || { ...existingUser, ...updatedPayload }, isNew: false };
        } else {
          const insertPayload = {
            nickname: nick,
            password: pw,
            avatar: profileOverrides.avatar || '🙋🏻‍♂️',
            photo_url: profileOverrides.photoUrl || '',
            bio: profileOverrides.bio || '',
            friends: profileOverrides.friends || friendsList,
            routines: profileOverrides.routines || routines
          };
          const { data: inserted } = await sb
            .from('dc_users')
            .insert([insertPayload])
            .select()
            .maybeSingle();
          return { user: inserted || insertPayload, isNew: true };
        }
      } catch (e) {
        return null;
      }
    }

    async function submitDcLogin() {
      const nick = document.getElementById('login-nick-input').value.trim();
      const pw = document.getElementById('login-pw-input').value.trim();
      const shouldRemember = document.getElementById('login-remember-check').checked;
      if (!nick) { showToast('닉네임을 입력해 주세요!'); return; }
      if (pw.length < 4) { showToast('비밀번호를 4자리 이상 입력해 주세요!'); return; }
      const submitBtn = document.getElementById('dc-login-submit-btn');
      submitBtn.textContent = '로그인 확인 중...';
      submitBtn.disabled = true;
      const savedAccounts = JSON.parse(localStorage.getItem('y40_accounts') || '{}');
      const localExisting = savedAccounts[nick];
      if (localExisting && localExisting.password !== pw) {
        submitBtn.textContent = '닉네임 · 비밀번호로 입장하기 🚀';
        submitBtn.disabled = false;
        showToast('❌ 이미 사용 중인 닉네임이거나 비밀번호가 일치하지 않습니다.');
        return;
      }
      const remoteRes = await syncDcUserToSupabase(nick, pw, localExisting || {});
      if (remoteRes && remoteRes.error === 'PASSWORD_MISMATCH') {
        submitBtn.textContent = '닉네임 · 비밀번호로 입장하기 🚀';
        submitBtn.disabled = false;
        showToast('❌ 서버에 등록된 닉네임의 비밀번호와 일치하지 않습니다.');
        return;
      }
      if (remoteRes && remoteRes.user && !remoteRes.isNew) {
        const u = remoteRes.user;
        currentMember = {
          id: localExisting?.id || null,
          dcUserId: u.id || null,
          nickname: nick,
          password: pw,
          avatar: u.avatar || localExisting?.avatar || '🙋🏻‍♂️',
          photoUrl: u.photo_url || localExisting?.photoUrl || '',
          bio: u.bio || localExisting?.bio || ''
        };
        if (Array.isArray(u.friends)) {
          friendsList = u.friends;
          localStorage.setItem('y40_friends', JSON.stringify(friendsList));
        }
        if (Array.isArray(localExisting?.receivedFriendRequests)) {
          receivedFriendRequests = localExisting.receivedFriendRequests;
          localStorage.setItem('y40_friend_req_in', JSON.stringify(receivedFriendRequests));
        }
        if (Array.isArray(localExisting?.sentFriendRequests)) {
          sentFriendRequests = localExisting.sentFriendRequests;
          localStorage.setItem('y40_friend_req_out', JSON.stringify(sentFriendRequests));
        }
        if (Array.isArray(u.routines) && u.routines.length > 0) {
          routines = sortRoutinesByTime(normalizeRoutinesForToday(u.routines));
          localStorage.setItem('y40_routines', JSON.stringify(routines));
        }
        if (Array.isArray(localExisting?.savedRooms) && localExisting.savedRooms.length > 0) {
          savedRooms = localExisting.savedRooms;
          localStorage.setItem('y40_saved_rooms', JSON.stringify(savedRooms));
        }
        // ★ 서버(dc_users.is_plus) 권한 우선 동기화 (운영자 베타 PLUS 부여 반영)
        if (typeof u.is_plus === 'boolean') {
          isPlusMember = u.is_plus;
          localStorage.setItem('y40_is_plus', String(isPlusMember));
        } else if (typeof localExisting?.isPlusMember === 'boolean') {
          isPlusMember = localExisting.isPlusMember;
          localStorage.setItem('y40_is_plus', String(isPlusMember));
        }
        if (localExisting?.dailyHistory) {
          dailyHistory = { ...localExisting.dailyHistory, ...dailyHistory };
          if (typeof safeSetLocalStorage === 'function') {
            safeSetLocalStorage('y40_daily_history', JSON.stringify(dailyHistory));
          } else {
            localStorage.setItem('y40_daily_history', JSON.stringify(dailyHistory));
          }
        }
        if (Array.isArray(localExisting?.weeklyDiaries)) {
          weeklyDiaries = localExisting.weeklyDiaries;
          localStorage.setItem('y40_weekly_diaries', JSON.stringify(weeklyDiaries));
        }
        showToast(isPlusMember ? `👑 '${nick}'님 (PLUS 멤버)으로 로그인되었습니다!` : `🔓 '${nick}'님으로 로그인되었습니다!`);
      } else if (localExisting) {
        currentMember = {
          id: localExisting.id || null,
          dcUserId: remoteRes?.user?.id || localExisting.dcUserId || null,
          nickname: nick,
          password: pw,
          avatar: localExisting.avatar || '🙋🏻‍♂️',
          photoUrl: localExisting.photoUrl || '',
          bio: localExisting.bio || ''
        };
        if (Array.isArray(localExisting.friends)) {
          friendsList = localExisting.friends;
          localStorage.setItem('y40_friends', JSON.stringify(friendsList));
        }
        if (Array.isArray(localExisting.receivedFriendRequests)) {
          receivedFriendRequests = localExisting.receivedFriendRequests;
          localStorage.setItem('y40_friend_req_in', JSON.stringify(receivedFriendRequests));
        }
        if (Array.isArray(localExisting.sentFriendRequests)) {
          sentFriendRequests = localExisting.sentFriendRequests;
          localStorage.setItem('y40_friend_req_out', JSON.stringify(sentFriendRequests));
        }
        if (Array.isArray(localExisting.savedRooms) && localExisting.savedRooms.length > 0) {
          savedRooms = localExisting.savedRooms;
          localStorage.setItem('y40_saved_rooms', JSON.stringify(savedRooms));
        }
        if (typeof remoteRes?.user?.is_plus === 'boolean') {
          isPlusMember = remoteRes.user.is_plus;
          localStorage.setItem('y40_is_plus', String(isPlusMember));
        } else if (typeof localExisting.isPlusMember === 'boolean') {
          isPlusMember = localExisting.isPlusMember;
          localStorage.setItem('y40_is_plus', String(isPlusMember));
        }
        if (localExisting.routines) {
          routines = sortRoutinesByTime(normalizeRoutinesForToday(localExisting.routines));
          localStorage.setItem('y40_routines', JSON.stringify(routines));
        }
        if (localExisting.dailyHistory) {
          dailyHistory = localExisting.dailyHistory;
          if (typeof safeSetLocalStorage === 'function') {
            safeSetLocalStorage('y40_daily_history', JSON.stringify(dailyHistory));
          } else {
            localStorage.setItem('y40_daily_history', JSON.stringify(dailyHistory));
          }
        }
        if (Array.isArray(localExisting.weeklyDiaries)) {
          weeklyDiaries = localExisting.weeklyDiaries;
          localStorage.setItem('y40_weekly_diaries', JSON.stringify(weeklyDiaries));
        }
        showToast(isPlusMember ? `👑 '${nick}'님 (PLUS 멤버)으로 로그인되었습니다!` : `🔓 '${nick}'님으로 로그인되었습니다!`);
      } else {
        isPlusMember = Boolean(remoteRes?.user?.is_plus);
        localStorage.setItem('y40_is_plus', String(isPlusMember));
        currentMember = {
          id: null,
          dcUserId: remoteRes?.user?.id || null,
          nickname: nick,
          password: pw,
          avatar: currentMember.avatar || '🙋🏻‍♂️',
          photoUrl: currentMember.photoUrl || '',
          bio: currentMember.bio || ''
        };
        showToast(`🎉 '${nick}' 고정닉으로 입장 완료!`);
      }
      if (shouldRemember) {
        saveAccountToLocalRegistry();
      }
      persistCurrentMember();
      submitBtn.textContent = '닉네임 · 비밀번호로 입장하기 🚀';
      submitBtn.disabled = false;
      closeDcLoginModal();
      updatePlusUI();
      applyLobbyOrRoomView();
      renderSavedRoomsLobby();
      renderReportAndDiary();
      initRealtimeDmChannel();
      if (!isInLobbyHome) {
        await initRealtimeGroup();
      }
    }

    async function enterAsGuest() {
      const randomNum = Math.floor(100 + Math.random() * 900);
      isPlusMember = false;
      localStorage.setItem('y40_is_plus', 'false');
      currentMember = {
        id: null,
        dcUserId: null,
        nickname: `유동_${randomNum}`,
        password: '',
        avatar: '🙋🏻‍♂️',
        photoUrl: '',
        bio: ''
      };
      persistCurrentMember();
      closeDcLoginModal();
      updatePlusUI();
      applyLobbyOrRoomView();
      renderSavedRoomsLobby();
      renderTodayRoutines();
      initRealtimeDmChannel();
      if (!isInLobbyHome) {
        await initRealtimeGroup();
      }
      showToast(`👋 '${currentMember.nickname}'(유동)으로 입장했습니다.`);
    }

    function persistCurrentMember() {
      if (currentMember.id) localStorage.setItem('y40_member_id', currentMember.id);
      else localStorage.removeItem('y40_member_id');
      if (currentMember.dcUserId) localStorage.setItem('y40_dc_user_id', currentMember.dcUserId);
      else localStorage.removeItem('y40_dc_user_id');
      localStorage.setItem('y40_nickname', currentMember.nickname);
      localStorage.setItem('y40_password', currentMember.password || '');
      localStorage.setItem('y40_avatar', currentMember.avatar || '🙋🏻‍♂️');
      if (typeof safeSetLocalStorage === 'function') {
        safeSetLocalStorage('y40_photo_url', currentMember.photoUrl || '');
      } else {
        localStorage.setItem('y40_photo_url', currentMember.photoUrl || '');
      }
      localStorage.setItem('y40_bio', currentMember.bio || '');
    }

    function saveAccountToLocalRegistry() {
      if (!currentMember.nickname || !currentMember.password) return;
      const savedAccounts = JSON.parse(localStorage.getItem('y40_accounts') || '{}');
      savedAccounts[currentMember.nickname] = {
        id: currentMember.id,
        dcUserId: currentMember.dcUserId,
        password: currentMember.password,
        avatar: currentMember.avatar,
        photoUrl: currentMember.photoUrl,
        bio: currentMember.bio,
        isPlusMember,
        savedRooms,
        friends: friendsList,
        receivedFriendRequests,
        sentFriendRequests,
        routines,
        dailyHistory,
        weeklyDiaries
      };
      if (typeof safeSetLocalStorage === 'function') {
        safeSetLocalStorage('y40_accounts', JSON.stringify(savedAccounts));
      } else {
        localStorage.setItem('y40_accounts', JSON.stringify(savedAccounts));
      }
      if (sb && currentMember.password) {
        syncDcUserToSupabase(currentMember.nickname, currentMember.password, {
          avatar: currentMember.avatar,
          photoUrl: currentMember.photoUrl,
          bio: currentMember.bio,
          friends: friendsList,
          routines
        });
      }
    }

    // ================= B. 프로필 수정 모달 =================
    function openProfileModal() {
      tempProfileAvatar = currentMember.avatar || '🙋🏻‍♂️';
      tempProfilePhotoUrl = currentMember.photoUrl || '';
      tempProfilePhotoFile = null;
      document.getElementById('profile-nick-input').value = currentMember.nickname || '';
      document.getElementById('profile-pw-input').value = currentMember.password || '';
      document.getElementById('profile-bio-input').value = currentMember.bio || '';
      refreshProfilePreviewCircle();
      document.getElementById('profile-edit-modal').classList.remove('hidden');
      lucide.createIcons();
    }

    function closeProfileModal() {
      document.getElementById('profile-edit-modal').classList.add('hidden');
    }

    function refreshProfilePreviewCircle() {
      const circle = document.getElementById('profile-preview-circle');
      const resetBtn = document.getElementById('reset-profile-photo-btn');
      if (tempProfilePhotoUrl) {
        circle.innerHTML = `<img src="${escapeHtml(tempProfilePhotoUrl)}" class="w-full h-full object-cover" />`;
        resetBtn.classList.remove('hidden');
      } else {
        circle.innerHTML = escapeHtml(tempProfileAvatar);
        resetBtn.classList.add('hidden');
      }
    }

    function handleProfilePhotoSelect(event) {
      const file = event.target.files[0];
      if (!file) return;
      tempProfilePhotoFile = file;
      tempProfilePhotoUrl = URL.createObjectURL(file);
      refreshProfilePreviewCircle();
    }

    function resetProfileToEmoji() {
      tempProfilePhotoFile = null;
      tempProfilePhotoUrl = '';
      refreshProfilePreviewCircle();
    }

    function selectProfileEmoji(emoji) {
      tempProfilePhotoFile = null;
      tempProfilePhotoUrl = '';
      tempProfileAvatar = emoji;
      refreshProfilePreviewCircle();
    }

    function fileToCompressedDataUrl(file, maxSize = 240) {
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (e) => {
          const img = new Image();
          img.onload = () => {
            const canvas = document.createElement('canvas');
            let w = img.width;
            let h = img.height;
            if (w > h && w > maxSize) { h = Math.round((h * maxSize) / w); w = maxSize; }
            else if (h >= w && h > maxSize) { w = Math.round((w * maxSize) / h); h = maxSize; }
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL('image/jpeg', 0.8));
          };
          img.src = e.target.result;
        };
        reader.readAsDataURL(file);
      });
    }

    async function saveProfileChanges() {
      const newNick = document.getElementById('profile-nick-input').value.trim();
      const newPw = document.getElementById('profile-pw-input').value.trim();
      const newBio = document.getElementById('profile-bio-input').value.trim();
      if (!newNick) { showToast('닉네임을 입력해 주세요!'); return; }
      const btn = document.getElementById('save-profile-btn');
      btn.textContent = '프로필 저장 중...';
      btn.disabled = true;
      let finalPhotoUrl = tempProfilePhotoUrl;
      if (tempProfilePhotoFile) {
        let uploaded = null;
        if (typeof compressImageFile === 'function') {
          try {
            const { blob, dataUrl } = await compressImageFile(tempProfilePhotoFile, 400, 0.72);
            if (sb) {
              const fileName = `avatar_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.jpg`;
              const { error } = await sb.storage.from('routine-photos').upload(fileName, blob, { contentType: 'image/jpeg' });
              if (!error) {
                const { data } = sb.storage.from('routine-photos').getPublicUrl(fileName);
                uploaded = data?.publicUrl || null;
              }
            }
            if (!uploaded) uploaded = dataUrl;
          } catch (e) {}
        }
        if (!uploaded && sb) {
          const fileExt = tempProfilePhotoFile.name.split('.').pop();
          const fileName = `avatar_${Date.now()}_${Math.random().toString(36).substring(2)}.${fileExt}`;
          const { error } = await sb.storage.from('routine-photos').upload(fileName, tempProfilePhotoFile);
          if (!error) {
            const { data } = sb.storage.from('routine-photos').getPublicUrl(fileName);
            uploaded = data.publicUrl;
          }
        }
        finalPhotoUrl = uploaded || await fileToCompressedDataUrl(tempProfilePhotoFile);
      }
      currentMember.nickname = newNick;
      currentMember.password = newPw;
      currentMember.avatar = tempProfileAvatar;
      currentMember.photoUrl = finalPhotoUrl;
      currentMember.bio = newBio;
      persistCurrentMember();
      saveAccountToLocalRegistry();
      btn.textContent = '프로필 저장하기 ✅';
      btn.disabled = false;
      closeProfileModal();
      updateHeaderUI();
      initRealtimeDmChannel();
      if (!isInLobbyHome) {
        await syncMyMemberRecord();
        await fetchGroupMembers();
      }
      showToast('✅ 프로필이 저장되었습니다!');
    }

    function switchAccountFromProfile() {
      closeProfileModal();
      openDcLoginModal(true);
    }