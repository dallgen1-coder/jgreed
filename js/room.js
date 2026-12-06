// ================= 그룹 방 정원 제한 체크 (무료 3명 / PLUS 6명) =================
    async function checkRoomCapacityAvailable(groupObj, targetNickname) {
      if (!sb || !groupObj?.id) return { allowed: true };
      const maxCapacity = groupObj.is_plus ? 6 : 3;

      const { data: members, error } = await sb
        .from('group_members')
        .select('id, nickname')
        .eq('group_id', groupObj.id);

      if (error) {
        console.warn('정원 확인 조회 오류:', error.message);
        return { allowed: true };
      }

      const list = members || [];
      const cleanTarget = (targetNickname || '').trim();
      const isAlreadyMember = list.some(m => (m.nickname || '').trim() === cleanTarget);
      if (isAlreadyMember) {
        return { allowed: true, maxCapacity, currentCount: list.length };
      }

      if (list.length >= maxCapacity) {
        return {
          allowed: false,
          maxCapacity,
          currentCount: list.length,
          reason: `🚫 정원 초과! 이 방은 최대 ${maxCapacity}명(${groupObj.is_plus ? 'PLUS' : '무료'} 방)까지 입장할 수 있습니다.`
        };
      }

      return { allowed: true, maxCapacity, currentCount: list.length };
    }

    // ================= 1. 실시간 그룹 초기화 및 구독 =================
    async function initRealtimeGroup() {
      updateHeaderUI();
      if (!sb) {
        document.getElementById('db-status-badge').textContent = '● LOCAL';
        document.getElementById('db-status-badge').className = 'text-[10px] font-extrabold text-amber-600';
        const bioPrefix = currentMember.bio ? `"${currentMember.bio}" · ` : '';
        membersList = [{
          id: 'local-me',
          nickname: currentMember.nickname,
          avatar: getEncodedAvatarValue(),
          progress: calcMyProgress().pct,
          status_text: `${bioPrefix}${calcMyProgress().done}/${calcMyProgress().total} 완료`
        }];
        upsertSavedRoom({ code: currentGroup.code, name: currentGroup.name, id: null, memberId: 'local-me' });
        renderGroupMembers();
        return;
      }
      let { data: groupData } = await sb.from('groups').select('*').eq('invite_code', currentGroup.code).maybeSingle();
      if (!groupData) {
        const { data: created } = await sb.from('groups').insert([{
          name: currentGroup.name,
          invite_code: currentGroup.code,
          is_plus: Boolean(isPlusMember),
          routine_mode: currentGroup.routineMode || 'PERSONAL_SHARE',
          host_nickname: currentGroup.hostNickname || currentMember.nickname || '',
          fixed_routines: currentGroup.fixedRoutines || [],
          kicked_users: []
        }]).select().single();
        groupData = created;
      }
      if (groupData) {
        const kickedList = Array.isArray(groupData.kicked_users) ? groupData.kicked_users : [];
        if (kickedList.includes((currentMember.nickname || '').trim())) {
          savedRooms = savedRooms.filter(r => r.code !== currentGroup.code);
          localStorage.setItem('y40_saved_rooms', JSON.stringify(savedRooms));
          goToLobbyHome();
          showToast('🚫 방장에 의해 내보내기 처리된 방입니다.');
          return;
        }

        const capCheck = await checkRoomCapacityAvailable(groupData, currentMember.nickname);
        if (!capCheck.allowed) {
          savedRooms = savedRooms.filter(r => r.code !== currentGroup.code);
          localStorage.setItem('y40_saved_rooms', JSON.stringify(savedRooms));
          goToLobbyHome();
          showToast(capCheck.reason);
          return false;
        }

        currentGroup.id = groupData.id;
        currentGroup.name = groupData.name;
        currentGroup.code = groupData.invite_code;
        currentGroup.isPlus = Boolean(groupData.is_plus);
        currentGroup.avatar = groupData.avatar_url || getRoomAvatar(currentGroup.code, currentGroup.avatar || '🎯');
        localStorage.setItem('y40_group_avatar', currentGroup.avatar);
        saveRoomAvatarToMap(currentGroup.code, currentGroup.avatar);
        currentGroup.routineMode = groupData.routine_mode || currentGroup.routineMode || 'PERSONAL_SHARE';
        currentGroup.hostNickname = groupData.host_nickname || currentGroup.hostNickname || '';
        currentGroup.fixedRoutines = Array.isArray(groupData.fixed_routines) ? groupData.fixed_routines : (currentGroup.fixedRoutines || []);
        if (groupData.weekly_coupon_limit !== undefined && groupData.weekly_coupon_limit !== null) {
          currentGroup.weeklyCouponLimit = sanitizeWeeklyCouponLimit(groupData.weekly_coupon_limit, 2);
        } else {
          currentGroup.weeklyCouponLimit = sanitizeWeeklyCouponLimit(currentGroup.weeklyCouponLimit, 2);
        }
        localStorage.setItem('y40_group_weekly_coupon_limit', String(currentGroup.weeklyCouponLimit));
        currentGroup.kickedUsers = kickedList;
        localStorage.setItem('y40_group_id', currentGroup.id);
        localStorage.setItem('y40_group_name', currentGroup.name);
        localStorage.setItem('y40_invite_code', currentGroup.code);
        localStorage.setItem('y40_group_kicked_users', JSON.stringify(kickedList));
        persistFixedGroupState();
        applyLobbyOrRoomView();
        renderTodayRoutines();
      }
      await syncMyMemberRecord();
      await fetchGroupMembers();
      await fetchGroupFeeds();
      upsertSavedRoom({
        code: currentGroup.code,
        name: currentGroup.name,
        id: currentGroup.id,
        memberId: currentMember.id,
        routineMode: currentGroup.routineMode,
        hostNickname: currentGroup.hostNickname,
        fixedRoutines: currentGroup.fixedRoutines,
        weeklyCouponLimit: currentGroup.weeklyCouponLimit
      });
      if (activeRoomChannel) {
        sb.removeChannel(activeRoomChannel);
      }
      activeRoomChannel = sb.channel(`room-${currentGroup.id}`)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'groups', filter: `id=eq.${currentGroup.id}` }, payload => {
          if (payload.new) {
            const updatedKicked = Array.isArray(payload.new.kicked_users) ? payload.new.kicked_users : [];
            currentGroup.kickedUsers = updatedKicked;
            localStorage.setItem('y40_group_kicked_users', JSON.stringify(updatedKicked));
            if (updatedKicked.includes((currentMember.nickname || '').trim())) {
              savedRooms = savedRooms.filter(r => r.code !== currentGroup.code);
              localStorage.setItem('y40_saved_rooms', JSON.stringify(savedRooms));
              goToLobbyHome();
              showToast('🚫 방장에 의해 해당 그룹 방에서 내보내기 되었습니다.');
              return;
            }
            const prevFixedStr = JSON.stringify(currentGroup.fixedRoutines || []);
            if (payload.new.name) {
              currentGroup.name = payload.new.name;
              localStorage.setItem('y40_group_name', currentGroup.name);
            }
            if (payload.new.avatar_url) {
              currentGroup.avatar = payload.new.avatar_url;
              localStorage.setItem('y40_group_avatar', currentGroup.avatar);
              saveRoomAvatarToMap(currentGroup.code, currentGroup.avatar);
            }
            if (typeof payload.new.is_plus !== 'undefined') {
              currentGroup.isPlus = Boolean(payload.new.is_plus);
            }
            currentGroup.routineMode = payload.new.routine_mode || currentGroup.routineMode;
            currentGroup.hostNickname = payload.new.host_nickname || currentGroup.hostNickname;
            currentGroup.fixedRoutines = Array.isArray(payload.new.fixed_routines) ? payload.new.fixed_routines : [];
            if (payload.new.weekly_coupon_limit !== undefined && payload.new.weekly_coupon_limit !== null) {
              currentGroup.weeklyCouponLimit = sanitizeWeeklyCouponLimit(payload.new.weekly_coupon_limit, 2);
              localStorage.setItem('y40_group_weekly_coupon_limit', String(currentGroup.weeklyCouponLimit));
            }
            persistFixedGroupState();
            upsertSavedRoom({
              code: currentGroup.code,
              name: currentGroup.name,
              avatar: currentGroup.avatar,
              id: currentGroup.id,
              routineMode: currentGroup.routineMode,
              hostNickname: currentGroup.hostNickname,
              fixedRoutines: currentGroup.fixedRoutines,
              weeklyCouponLimit: currentGroup.weeklyCouponLimit
            });
            applyLobbyOrRoomView();
            renderTodayRoutines();
            if (!isCurrentRoomHost() && prevFixedStr !== JSON.stringify(currentGroup.fixedRoutines)) {
              showToast('🔒 방장이 우리 방 고정 루틴을 업데이트했습니다!');
            }
          }
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'group_members', filter: `group_id=eq.${currentGroup.id}` }, payload => {
          if (payload.eventType === 'DELETE' && payload.old && payload.old.id === currentMember.id) {
            savedRooms = savedRooms.filter(r => r.code !== currentGroup.code);
            localStorage.setItem('y40_saved_rooms', JSON.stringify(savedRooms));
            goToLobbyHome();
            showToast('🚫 방장에 의해 해당 그룹 방에서 내보내기 되었습니다.');
            return;
          }
          fetchGroupMembers();
          if (payload.eventType === 'INSERT' && payload.new.id !== currentMember.id) {
            showToast(`🎉 새로운 멤버 '${payload.new.nickname}'님이 초대코드로 입장했습니다!`);
          }
        })
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'feeds', filter: `group_id=eq.${currentGroup.id}` }, payload => {
          const row = payload.new || {};
          const isRowPrivate = row.is_private === true || String(row.is_private).toLowerCase() === 'true';
          const isOtherUser = (row.author_name || '').trim() !== (currentMember.nickname || '').trim();
          if (isRowPrivate && isOtherUser) return;
          fetchGroupFeeds();
          if (isOtherUser) {
            showToast(`🔔 ${row.author_name}: ${row.content}`);
          }
        })
        .on('broadcast', { event: 'member_routines_sync' }, ({ payload }) => {
          if (!payload || !payload.nickname) return;
          const snap = Array.isArray(payload.routines) ? payload.routines : [];
          if (!window.memberRoutinesCache) window.memberRoutinesCache = {};
          window.memberRoutinesCache[payload.nickname] = snap;
          const m = membersList.find(item => item.nickname === payload.nickname);
          if (m) {
            m.routines_snapshot = snap;
            const total = snap.length;
            const done = snap.filter(r => Boolean(r.completed)).length;
            const pct = total === 0 ? 0 : Math.round((done / total) * 100);
            m.progress = pct;
            m.completed_count = done;
            m.total_count = total;
            m.updated_at = payload.updatedAt || new Date().toISOString();
            const bioPart = String(m.status_text || '').includes('·')
              ? String(m.status_text).split('·')[0].trim() + ' · '
              : '';
            m.status_text = `${bioPart}${done}/${total} 루틴 완료`;
          }
          renderGroupMembers();
          if (selectedPeerMember && selectedPeerMember.nickname === payload.nickname && typeof renderPeerRoutineDetails === 'function') {
            renderPeerRoutineDetails(selectedPeerMember);
          }
        })
        .on('broadcast', { event: 'request_routines_sync' }, () => {
          if (typeof buildMyRoutineSnapshot === 'function') {
            broadcastMyRoutineSnapshot(buildMyRoutineSnapshot());
          }
        })
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            try {
              activeRoomChannel.send({ type: 'broadcast', event: 'request_routines_sync', payload: { from: currentMember.nickname } });
              if (typeof buildMyRoutineSnapshot === 'function') {
                broadcastMyRoutineSnapshot(buildMyRoutineSnapshot());
              }
            } catch (e) {}
          }
        });
      if (window.groupSyncIntervalId) clearInterval(window.groupSyncIntervalId);
      window.groupSyncIntervalId = setInterval(() => {
        if (!isInLobbyHome && currentGroup.id && !document.hidden) {
          fetchGroupMembers();
          fetchGroupFeeds();
        }
      }, 5000);
      return true;
    }

    function buildMyRoutineSnapshot() {
      return getActiveRoutinesList().map(r => ({
        id: r.id,
        title: r.title,
        time: r.time || '',
        completed: Boolean(r.completed),
        restProtected: Boolean(r.restProtected),
        verifyMethod: r.verifyMethod || null
      }));
    }

    function broadcastMyRoutineSnapshot(snapshot) {
      if (!activeRoomChannel || !currentMember.nickname) return;
      try {
        activeRoomChannel.send({
          type: 'broadcast',
          event: 'member_routines_sync',
          payload: {
            nickname: currentMember.nickname,
            memberId: currentMember.id,
            routines: snapshot,
            updatedAt: new Date().toISOString()
          }
        });
      } catch (e) {}
    }

    async function syncMyMemberRecord() {
      const { pct, done, total } = calcMyProgress();
      const bioPrefix = currentMember.bio ? `💬 ${currentMember.bio} · ` : '';
      const statusText = `${bioPrefix}${done}/${total} 루틴 완료`;
      const encodedAvatar = getEncodedAvatarValue();
      const routineSnapshot = buildMyRoutineSnapshot();
      const nowIso = new Date().toISOString();

      if (!window.memberRoutinesCache) window.memberRoutinesCache = {};
      if (currentMember.nickname) {
        window.memberRoutinesCache[currentMember.nickname] = routineSnapshot;
      }

      const myLocalIdx = membersList.findIndex(m => m.id === currentMember.id || m.nickname === currentMember.nickname);
      if (myLocalIdx >= 0) {
        membersList[myLocalIdx].updated_at = nowIso;
        membersList[myLocalIdx].progress = pct;
        membersList[myLocalIdx].status_text = statusText;
        membersList[myLocalIdx].routines_snapshot = routineSnapshot;
      }

      if (!sb || !currentGroup.id) {
        membersList = [{
          id: 'local-me',
          nickname: currentMember.nickname,
          avatar: encodedAvatar,
          progress: pct,
          status_text: statusText,
          routines_snapshot: routineSnapshot,
          updated_at: nowIso
        }];
        renderGroupMembers();
        return;
      }

      broadcastMyRoutineSnapshot(routineSnapshot);

      if (!currentMember.id && currentMember.nickname) {
        const { data: existingMember } = await sb
          .from('group_members')
          .select('id')
          .eq('group_id', currentGroup.id)
          .eq('nickname', currentMember.nickname)
          .maybeSingle();
        if (existingMember?.id) {
          currentMember.id = existingMember.id;
          localStorage.setItem('y40_member_id', existingMember.id);
        }
      }

      if (currentMember.id) {
        let { data, error } = await sb.from('group_members').update({
          group_id: currentGroup.id,
          nickname: currentMember.nickname,
          avatar: encodedAvatar,
          progress: pct,
          completed_count: done,
          total_count: total,
          status_text: statusText,
          routines_snapshot: routineSnapshot,
          updated_at: nowIso
        }).eq('id', currentMember.id).select().maybeSingle();

        if (error) {
          const fallback = await sb.from('group_members').update({
            nickname: currentMember.nickname,
            avatar: encodedAvatar,
            progress: pct,
            status_text: statusText,
            updated_at: nowIso
          }).eq('id', currentMember.id).select().maybeSingle();
          data = fallback.data;
          if (fallback.error) {
            const minimal = await sb.from('group_members').update({
              progress: pct,
              status_text: statusText
            }).eq('id', currentMember.id).select().maybeSingle();
            data = minimal.data;
          }
        }
        if (data) return;
      }

      let { data: inserted, error: insErr } = await sb.from('group_members').insert([{
        group_id: currentGroup.id,
        nickname: currentMember.nickname,
        avatar: encodedAvatar,
        progress: pct,
        completed_count: done,
        total_count: total,
        status_text: statusText,
        routines_snapshot: routineSnapshot
      }]).select().single();

      if (insErr) {
        const fallbackIns = await sb.from('group_members').insert([{
          group_id: currentGroup.id,
          nickname: currentMember.nickname,
          avatar: encodedAvatar,
          progress: pct,
          completed_count: done,
          total_count: total,
          status_text: statusText
        }]).select().single();
        inserted = fallbackIns.data;
      }

      if (inserted) {
        currentMember.id = inserted.id;
        localStorage.setItem('y40_member_id', inserted.id);
        upsertSavedRoom({
          code: currentGroup.code,
          name: currentGroup.name,
          id: currentGroup.id,
          memberId: inserted.id
        });
      }
    }

    async function fetchGroupMembers() {
      if (!sb || !currentGroup.id) return;
      const { data } = await sb.from('group_members').select('*').eq('group_id', currentGroup.id).order('created_at', { ascending: true });
      if (data) {
        membersList = data;
        renderGroupMembers();
        const sheet = document.getElementById('room-invite-bottom-sheet');
        if (sheet && !sheet.classList.contains('hidden') && typeof renderRoomInviteFriendsList === 'function') {
          renderRoomInviteFriendsList();
        }
      }
    }

    function isFeedVisibleToMe(feed) {
      if (!feed || !feed.isPrivate) return true;
      const myNick = (currentMember.nickname || '').trim();
      const authorNick = (feed.author || feed.author_name || '').trim();
      return myNick !== '' && authorNick === myNick;
    }

    async function fetchGroupFeeds() {
      if (!sb || !currentGroup.id) return;
      const { data } = await sb.from('feeds').select('*').eq('group_id', currentGroup.id).order('created_at', { ascending: false }).limit(40);
      if (data) {
        const myNick = (currentMember.nickname || '').trim();
        liveFeeds = data
          .filter(f => {
            const isPriv = f.is_private === true || String(f.is_private).toLowerCase() === 'true';
            if (!isPriv) return true;
            return (f.author_name || '').trim() === myNick;
          })
          .map(f => ({
            id: f.id,
            author: f.author_name,
            text: f.content,
            photoUrl: f.photo_url,
            time: new Date(f.created_at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }),
            isPrivate: f.is_private === true || String(f.is_private).toLowerCase() === 'true'
          }));
        renderLiveFeeds();
      }
    }

    // ================= 2. 숫자 6자리 초대코드 생성 & 방 이동 =================
    function openInviteJoinModal() {
      const activeBox = document.getElementById('invite-modal-active-room-box');
      if (isInLobbyHome) {
        activeBox.classList.add('hidden');
      } else {
        activeBox.classList.remove('hidden');
        document.getElementById('modal-current-code').textContent = currentGroup.code;
      }
      document.getElementById('join-code-input').value = '';
      document.getElementById('invite-join-modal').classList.remove('hidden');
    }

    function closeInviteJoinModal() {
      document.getElementById('invite-join-modal').classList.add('hidden');
    }

    let tempNewRoomAvatar = '🎯';
    let tempNewRoomPhotoFile = null;

    function selectNewRoomEmoji(emoji) {
      tempNewRoomAvatar = emoji;
      tempNewRoomPhotoFile = null;
      const prev = document.getElementById('new-room-avatar-preview');
      if (prev) prev.innerHTML = escapeHtml(emoji);
    }

    function handleNewRoomPhotoSelect(event) {
      const file = event.target.files[0];
      if (!file) return;
      tempNewRoomPhotoFile = file;
      const url = URL.createObjectURL(file);
      const prev = document.getElementById('new-room-avatar-preview');
      if (prev) prev.innerHTML = `<img src="${escapeHtml(url)}" class="w-full h-full object-cover" />`;
    }

    function openCreateRoomModeModal() {
      tempNewRoomAvatar = '🎯';
      tempNewRoomPhotoFile = null;
      const prev = document.getElementById('new-room-avatar-preview');
      if (prev) prev.innerHTML = '🎯';
      const pInput = document.getElementById('new-room-photo-input');
      if (pInput) pInput.value = '';
      document.getElementById('new-room-title-input').value = '';
      const couponSelect = document.getElementById('new-room-weekly-coupon-select');
      if (couponSelect) couponSelect.value = '2';
      const fixedRadio = document.querySelector('input[name="roomRoutineMode"][value="FIXED_GROUP"]');
      if (fixedRadio) fixedRadio.checked = true;
      updateCreateRoomModeCardStyle();
      document.getElementById('create-room-mode-modal').classList.remove('hidden');
      lucide.createIcons();
    }

    function closeCreateRoomModeModal() {
      document.getElementById('create-room-mode-modal').classList.add('hidden');
    }

    function updateCreateRoomModeCardStyle() {
      const val = document.querySelector('input[name="roomRoutineMode"]:checked')?.value || 'FIXED_GROUP';
      const fixedCard = document.getElementById('mode-card-fixed');
      const personalCard = document.getElementById('mode-card-personal');
      if (!fixedCard || !personalCard) return;
      if (val === 'FIXED_GROUP') {
        fixedCard.className = 'flex items-start gap-2.5 p-3 rounded-2xl border-2 border-[#0F3D38] bg-[#F2FBF9] cursor-pointer transition';
        personalCard.className = 'flex items-start gap-2.5 p-3 rounded-2xl border border-black/[0.1] bg-white cursor-pointer transition';
      } else {
        personalCard.className = 'flex items-start gap-2.5 p-3 rounded-2xl border-2 border-[#0F3D38] bg-[#F2FBF9] cursor-pointer transition';
        fixedCard.className = 'flex items-start gap-2.5 p-3 rounded-2xl border border-black/[0.1] bg-white cursor-pointer transition';
      }
    }

    async function uploadOrCompressRoomPhoto(file) {
      if (!file) return null;
      try {
        if (typeof compressImageFile === 'function') {
          const { blob, dataUrl } = await compressImageFile(file, 480, 0.7);
          if (sb) {
            const fileName = `room_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.jpg`;
            const { error } = await sb.storage.from('routine-photos').upload(fileName, blob, { contentType: 'image/jpeg' });
            if (!error) {
              const { data } = sb.storage.from('routine-photos').getPublicUrl(fileName);
              if (data?.publicUrl) return `IMG:${data.publicUrl}`;
            }
          }
          return `IMG:${dataUrl}`;
        }
      } catch (e) {
        console.warn('방 대표 사진 압축 실패, 기본 방식 진행:', e);
      }
      if (sb) {
        const ext = file.name.split('.').pop();
        const fileName = `room_${Date.now()}_${Math.random().toString(36).substring(2)}.${ext}`;
        const { error } = await sb.storage.from('routine-photos').upload(fileName, file);
        if (!error) {
          const { data } = sb.storage.from('routine-photos').getPublicUrl(fileName);
          if (data?.publicUrl) return `IMG:${data.publicUrl}`;
        }
      }
      const dataUrl = await fileToCompressedDataUrl(file, 240);
      return `IMG:${dataUrl}`;
    }

    async function submitCreateRoomWithMode() {
      const customTitle = document.getElementById('new-room-title-input').value.trim();
      const selectedMode = document.querySelector('input[name="roomRoutineMode"]:checked')?.value || 'FIXED_GROUP';
      const couponSel = document.getElementById('new-room-weekly-coupon-select');
      const weeklyCouponLimit = sanitizeWeeklyCouponLimit(couponSel ? couponSel.value : 2, 2);
      let finalRoomAvatar = tempNewRoomAvatar || '🎯';
      if (tempNewRoomPhotoFile) {
        const uploaded = await uploadOrCompressRoomPhoto(tempNewRoomPhotoFile);
        if (uploaded) finalRoomAvatar = uploaded;
      }
      closeCreateRoomModeModal();
      await createNewGroupRoom(selectedMode, customTitle, finalRoomAvatar, weeklyCouponLimit);
    }

    async function createNewGroupRoom(routineMode = 'FIXED_GROUP', customTitle = '', roomAvatar = '🎯', weeklyCouponLimit = 2) {
      const randomCode = generateNumeric6Code();
      const roomIsPlus = Boolean(isPlusMember);
      const validWeeklyCoupon = sanitizeWeeklyCouponLimit(weeklyCouponLimit, 2);
      currentGroup.code = randomCode;
      currentGroup.name = customTitle || `그룹 (${randomCode})`;
      currentGroup.avatar = roomAvatar || '🎯';
      currentGroup.id = null;
      currentGroup.isPlus = roomIsPlus;
      currentGroup.routineMode = routineMode;
      currentGroup.hostNickname = currentMember.nickname || '게스트';
      currentGroup.fixedRoutines = [];
      currentGroup.weeklyCouponLimit = validWeeklyCoupon;
      currentMember.id = null;
      isInLobbyHome = false;
      localStorage.removeItem('y40_member_id');
      localStorage.removeItem('y40_group_id');
      localStorage.setItem('y40_invite_code', randomCode);
      localStorage.setItem('y40_group_name', currentGroup.name);
      localStorage.setItem('y40_group_avatar', currentGroup.avatar);
      localStorage.setItem('y40_group_weekly_coupon_limit', String(validWeeklyCoupon));
      saveRoomAvatarToMap(randomCode, currentGroup.avatar);
      localStorage.setItem('y40_in_lobby', 'false');
      persistFixedGroupState();
      closeInviteJoinModal();
      applyLobbyOrRoomView();
      renderTodayRoutines();
      if (sb) {
        const insertPayload = {
          name: currentGroup.name,
          invite_code: randomCode,
          is_plus: roomIsPlus,
          routine_mode: routineMode,
          host_nickname: currentGroup.hostNickname,
          fixed_routines: []
        };
        let { data, error } = await sb.from('groups').insert([{
          ...insertPayload,
          avatar_url: currentGroup.avatar,
          weekly_coupon_limit: validWeeklyCoupon
        }]).select().single();
        if (error) {
          const fallbackRes = await sb.from('groups').insert([insertPayload]).select().single();
          data = fallbackRes.data;
        }
        if (data) currentGroup.id = data.id;
        await initRealtimeGroup();
      } else {
        upsertSavedRoom({
          code: randomCode,
          name: currentGroup.name,
          avatar: currentGroup.avatar,
          id: null,
          memberId: 'local-me',
          routineMode,
          hostNickname: currentGroup.hostNickname,
          fixedRoutines: [],
          weeklyCouponLimit: validWeeklyCoupon
        });
        updateHeaderUI();
      }
      const modeDesc = routineMode === 'FIXED_GROUP' ? '그룹 고정 스케줄 방' : '개인 스케줄 공유 방';
      const capDesc = roomIsPlus ? ' · PLUS 최대 6명' : ' · 최대 3명';
      showToast(`✨ ${modeDesc}(${randomCode}${capDesc})이 개설되었습니다!`);
    }

    async function joinGroupWithCode(overrideCode = null) {
      const rawInput = overrideCode ?? document.getElementById('join-code-input').value;
      const code = normalize6DigitCode(rawInput);
      if (!code) {
        showToast('숫자 6자리 초대코드를 정확히 입력해 주세요!');
        return;
      }

      const existingSaved = savedRooms.find(r => r.code === code);

      if (sb) {
        let { data: targetGroup } = await sb.from('groups').select('*').eq('invite_code', code).maybeSingle();
        if (!targetGroup) {
          const { data: created } = await sb.from('groups').insert([{
            name: `그룹 (${code})`,
            invite_code: code,
            is_plus: Boolean(isPlusMember),
            routine_mode: 'PERSONAL_SHARE',
            host_nickname: currentMember.nickname || '',
            fixed_routines: []
          }]).select().single();
          targetGroup = created;
        }

        if (targetGroup) {
          const kickedList = Array.isArray(targetGroup.kicked_users) ? targetGroup.kicked_users : [];
          if (kickedList.includes((currentMember.nickname || '').trim())) {
            showToast('🚫 방장에 의해 내보내기 처리되어 재입장이 차단된 방입니다.');
            return;
          }

          const capCheck = await checkRoomCapacityAvailable(targetGroup, currentMember.nickname);
          if (!capCheck.allowed) {
            showToast(capCheck.reason);
            return;
          }

          currentMember.id = existingSaved?.memberId || null;
          if (currentMember.id) localStorage.setItem('y40_member_id', currentMember.id);
          else localStorage.removeItem('y40_member_id');

          currentGroup.id = targetGroup.id;
          currentGroup.code = code;
          currentGroup.name = targetGroup.name;
          currentGroup.isPlus = Boolean(targetGroup.is_plus);
          currentGroup.routineMode = targetGroup.routine_mode || 'PERSONAL_SHARE';
          currentGroup.hostNickname = targetGroup.host_nickname || '';
          currentGroup.fixedRoutines = Array.isArray(targetGroup.fixed_routines) ? targetGroup.fixed_routines : [];
          currentGroup.weeklyCouponLimit = (targetGroup.weekly_coupon_limit !== undefined && targetGroup.weekly_coupon_limit !== null)
            ? sanitizeWeeklyCouponLimit(targetGroup.weekly_coupon_limit, 2)
            : (existingSaved?.weeklyCouponLimit !== undefined ? existingSaved.weeklyCouponLimit : 2);
          localStorage.setItem('y40_group_weekly_coupon_limit', String(currentGroup.weeklyCouponLimit));
          isInLobbyHome = false;

          localStorage.setItem('y40_invite_code', code);
          localStorage.setItem('y40_group_id', targetGroup.id);
          localStorage.setItem('y40_group_name', targetGroup.name);
          localStorage.setItem('y40_in_lobby', 'false');
          persistFixedGroupState();
          closeInviteJoinModal();
          applyLobbyOrRoomView();
          renderTodayRoutines();

          const entered = await initRealtimeGroup();
          if (entered === false) return;

          if (!existingSaved) {
            await pushFeedToBackend({
              author: currentMember.nickname,
              text: `초대코드(${code})로 그룹에 합류했습니다! 👋`,
              isPrivate: false
            });
          }
          showToast(`🎉 '${currentMember.nickname}'님으로 [${currentGroup.name}]에 입장 완료!`);
          return;
        }
      }

      currentMember.id = existingSaved?.memberId || null;
      if (currentMember.id) localStorage.setItem('y40_member_id', currentMember.id);
      else localStorage.removeItem('y40_member_id');
      currentGroup.code = code;
      currentGroup.name = existingSaved?.name || `그룹 (${code})`;
      currentGroup.routineMode = existingSaved?.routineMode || 'PERSONAL_SHARE';
      currentGroup.hostNickname = existingSaved?.hostNickname || '';
      currentGroup.fixedRoutines = existingSaved?.fixedRoutines || [];
      isInLobbyHome = false;
      localStorage.setItem('y40_invite_code', code);
      localStorage.setItem('y40_in_lobby', 'false');
      persistFixedGroupState();
      closeInviteJoinModal();
      applyLobbyOrRoomView();
      renderTodayRoutines();
      upsertSavedRoom({
        code,
        name: currentGroup.name,
        id: null,
        memberId: 'local-me',
        routineMode: currentGroup.routineMode,
        hostNickname: currentGroup.hostNickname,
        fixedRoutines: currentGroup.fixedRoutines
      });
      updateHeaderUI();
      showToast(`🚪 방 코드(${code})로 입장했습니다.`);
    }

    function copyInviteInfo() {
      const targetCode = (!isInLobbyHome && currentGroup.code)
        ? currentGroup.code
        : (savedRooms[0]?.code || '');
      const baseUrl = window.location.origin + window.location.pathname;
      if (!targetCode) {
        navigator.clipboard?.writeText(baseUrl);
        showToast('🔗 앱 접속 링크가 복사되었습니다! 방을 만든 뒤 초대코드를 공유해 보세요.');
        return;
      }
      const inviteUrl = `${baseUrl}?code=${targetCode}`;
      const shareText = `[영포티루틴 초대]
우리 그룹 루틴방에 함께해요!
링크: ${inviteUrl}
초대코드: ${targetCode}`;
      navigator.clipboard?.writeText(shareText);
      showToast(`🔗 초대 링크와 숫자 코드(${targetCode})가 복사되었습니다!`);
    }

    function updateHeaderUI() {
      if (isInLobbyHome) {
        document.getElementById('header-group-name').textContent = '홈 · 내 루틴 라운지';
        document.getElementById('header-invite-code').textContent = `참여 중인 방 ${savedRooms.length}개`;
      } else {
        document.getElementById('header-group-name').textContent = currentGroup.name;
        document.getElementById('header-invite-code').textContent = `초대코드: ${currentGroup.code}`;
        const rBox = document.getElementById('header-room-avatar-box');
        if (rBox) rBox.innerHTML = renderRoomAvatarInnerHtml(currentGroup.avatar);
      }
      document.getElementById('header-nickname-text').textContent = currentMember.nickname || '게스트';
      document.getElementById('header-friend-count').textContent = String(friendsList.length);
      const avatarBox = document.getElementById('header-avatar-box');
      if (currentMember.photoUrl) {
        avatarBox.innerHTML = `<img src="${escapeHtml(currentMember.photoUrl)}" class="w-full h-full object-cover" />`;
      } else {
        avatarBox.textContent = currentMember.avatar || '🙋🏻‍♂️';
      }
    }
