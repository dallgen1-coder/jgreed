    // ================= C & D & E. 상대방 프로필 상세 보기, 친구 요청(수락/거절) & 실시간 1:1 메시지 =================
    function isFriend(nickname) {
      return friendsList.some(f => f.nickname === nickname);
    }
    function hasIncomingFriendRequest(nickname) {
      return receivedFriendRequests.some(r => r.nickname === nickname);
    }
    function hasSentFriendRequest(nickname) {
      return sentFriendRequests.some(r => r.nickname === nickname);
    }
    function saveFriendsList() {
      localStorage.setItem('y40_friends', JSON.stringify(friendsList));
      updateHeaderUI();
      saveAccountToLocalRegistry();
    }
    function saveFriendRequestsState() {
      localStorage.setItem('y40_friend_req_in', JSON.stringify(receivedFriendRequests));
      localStorage.setItem('y40_friend_req_out', JSON.stringify(sentFriendRequests));
      updateFriendNotificationBadge();
      saveAccountToLocalRegistry();
    }
    function updateFriendNotificationBadge() {
      const badge = document.getElementById('unread-dm-badge');
      if (!badge) return;
      const validInvites = Array.isArray(receivedRoomInvites)
        ? receivedRoomInvites.filter(inv => !isRoomInviteExpired(inv)).length
        : 0;
      const shouldShow = hasUnreadDm || receivedFriendRequests.length > 0 || validInvites > 0;
      badge.classList.toggle('hidden', !shouldShow);
    }

    // Supabase friend_requests 테이블과 동기화 (테이블 미생성 시에도 오류 없이 실시간 브로드캐스트로 정상 작동)
    async function syncFriendRequestsFromSupabase() {
      if (!sb || !currentMember.nickname || currentMember.nickname === '게스트') return;
      const myNick = currentMember.nickname;
      try {
        // 1) 나에게 온 대기 중(pending) 요청 조회
        const { data: incoming, error: inErr } = await sb
          .from('friend_requests')
          .select('*')
          .eq('to_nickname', myNick)
          .eq('status', 'pending')
          .order('created_at', { ascending: false });

        if (!inErr && Array.isArray(incoming)) {
          incoming.forEach(row => {
            if (!isFriend(row.from_nickname) && !hasIncomingFriendRequest(row.from_nickname)) {
              receivedFriendRequests.unshift({
                id: row.id,
                nickname: row.from_nickname,
                avatar: row.from_avatar || '🙋🏻‍♂️',
                bio: row.from_bio || '',
                requestedAt: row.created_at || new Date().toISOString()
              });
            }
          });
        }

        // 2) 내가 보낸 요청 상태(pending / accepted / rejected) 조회
        const { data: outgoing, error: outErr } = await sb
          .from('friend_requests')
          .select('*')
          .eq('from_nickname', myNick)
          .order('created_at', { ascending: false });

        if (!outErr && Array.isArray(outgoing)) {
          let friendsChanged = false;
          outgoing.forEach(row => {
            if (row.status === 'accepted') {
              sentFriendRequests = sentFriendRequests.filter(r => r.nickname !== row.to_nickname);
              if (!isFriend(row.to_nickname)) {
                friendsList.push({
                  nickname: row.to_nickname,
                  avatar: row.to_avatar || '🙋🏻‍♂️',
                  bio: '',
                  addedAt: new Date().toISOString()
                });
                friendsChanged = true;
              }
            } else if (row.status === 'rejected') {
              sentFriendRequests = sentFriendRequests.filter(r => r.nickname !== row.to_nickname);
            } else if (row.status === 'pending') {
              if (!isFriend(row.to_nickname) && !hasSentFriendRequest(row.to_nickname)) {
                sentFriendRequests.unshift({
                  id: row.id,
                  nickname: row.to_nickname,
                  avatar: row.to_avatar || '🙋🏻‍♂️',
                  bio: '',
                  requestedAt: row.created_at || new Date().toISOString()
                });
              }
            }
          });
          if (friendsChanged) saveFriendsList();
        }
        saveFriendRequestsState();
        renderFriendsListModal();
        renderGroupMembers();
      } catch (e) {
        // friend_requests 테이블이 아직 없는 경우 실시간 브로드캐스트 모드로 조용히 폴백
      }
    }

    function sendRealtimeSocialSignal(targetNick, eventName, payloadObj) {
      if (!sb || !targetNick) return;
      try {
        const targetCh = sb.channel(`y40_dm_${targetNick}`);
        targetCh.subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            await targetCh.send({
              type: 'broadcast',
              event: eventName,
              payload: payloadObj
            });
            sb.removeChannel(targetCh);
          }
        });
      } catch (e) {}
    }

    async function fetchAndRenderPeerRoutines(target) {
      const listEl = document.getElementById('peer-modal-routines-list');
      const countEl = document.getElementById('peer-modal-routines-count');
      if (!listEl) return;

      let items = null;

      // 1) 그룹 고정 스케줄 방인 경우: 방 공통 루틴 + 피드 완료 기록으로 즉시 구성
      if (isViewingFixedGroupRoom() && Array.isArray(currentGroup.fixedRoutines) && currentGroup.fixedRoutines.length > 0) {
        const peerFeeds = liveFeeds.filter(f => f.author === target.nickname && !f.isPrivate);
        items = sortRoutinesByTime(currentGroup.fixedRoutines.filter(isRoutineActiveToday)).map(fr => {
          const matchedFeed = peerFeeds.find(f => f.text && f.text.includes(fr.title));
          return {
            title: fr.title,
            time: fr.time || '',
            completed: Boolean(matchedFeed) || Number(target.progress) === 100,
            verifyMethod: matchedFeed?.photoUrl ? 'photo' : (matchedFeed ? 'check' : null)
          };
        });
      }

      // 2) 실시간 캐시 또는 member 객체의 routines_snapshot 확인
      if (!items || items.length === 0) {
        if (Array.isArray(target.routines_snapshot) && target.routines_snapshot.length > 0) {
          items = target.routines_snapshot;
        } else if (window.memberRoutinesCache && Array.isArray(window.memberRoutinesCache[target.nickname])) {
          items = window.memberRoutinesCache[target.nickname];
        }
      }

      // 3) Supabase DB(group_members 또는 dc_users)에서 상대방 루틴 조회
      if ((!items || items.length === 0) && sb) {
        try {
          if (target.id && target.id !== 'local-me') {
            const { data: gmRow } = await sb
              .from('group_members')
              .select('routines_snapshot')
              .eq('id', target.id)
              .maybeSingle();
            if (gmRow && Array.isArray(gmRow.routines_snapshot) && gmRow.routines_snapshot.length > 0) {
              items = gmRow.routines_snapshot;
            }
          }
          if (!items || items.length === 0) {
            const { data: dcRow } = await sb
              .from('dc_users')
              .select('routines')
              .eq('nickname', target.nickname)
              .maybeSingle();
            if (dcRow && Array.isArray(dcRow.routines) && dcRow.routines.length > 0) {
              const today = getTodayStr();
              items = sortRoutinesByTime(dcRow.routines.filter(isRoutineActiveToday)).map(r => ({
                title: r.title,
                time: r.time || '',
                completed: (r.completed === true && r.completedDate === today) || (r.restProtected === true && r.completedDate === today),
                restProtected: r.restProtected === true && r.completedDate === today,
                verifyMethod: r.verifyMethod || null
              }));
            }
          }
        } catch (e) {}
      }

      // 4) 피드 기록에서 추론 가능한 루틴이 있다면 보완
      if (!items || items.length === 0) {
        const peerFeeds = liveFeeds.filter(f => f.author === target.nickname && !f.isPrivate && f.text && f.text.startsWith('['));
        if (peerFeeds.length > 0) {
          const seen = new Set();
          items = [];
          peerFeeds.forEach(f => {
            const m = f.text.match(/^\[(.+?)\]/);
            if (m && !seen.has(m[1])) {
              seen.add(m[1]);
              items.push({
                title: m[1],
                time: f.time || '',
                completed: true,
                verifyMethod: f.photoUrl ? 'photo' : 'check'
              });
            }
          });
        }
      }

      if (items && items.length > 0) {
        if (!window.memberRoutinesCache) window.memberRoutinesCache = {};
        window.memberRoutinesCache[target.nickname] = items;
      }

      renderPeerRoutineDetails(target, items);
    }

    function renderPeerRoutineDetails(target, overrideItems = null) {
      const listEl = document.getElementById('peer-modal-routines-list');
      const countEl = document.getElementById('peer-modal-routines-count');
      if (!listEl) return;

      const items = overrideItems
        || (window.memberRoutinesCache && window.memberRoutinesCache[target.nickname])
        || target.routines_snapshot
        || [];

      if (!items || items.length === 0) {
        if (countEl) countEl.textContent = target.status_text ? '' : '0개';
        listEl.innerHTML = `
          <div class="bg-white rounded-xl p-2.5 border border-black/[0.06] text-[11px] text-[#5F5C58] text-center">
            상대방이 아직 세부 루틴을 동기화하지 않았습니다.<br/>
            <span class="text-[10px] text-[#94908A]">(${escapeHtml(target.status_text || '목표 루틴 대기 중')})</span>
          </div>
        `;
        return;
      }

      const sorted = sortRoutinesByTime(items);
      const doneCnt = sorted.filter(r => r.completed).length;
      if (countEl) countEl.textContent = `${doneCnt}/${sorted.length}개 달성`;

      listEl.innerHTML = sorted.map(r => {
        const isDone = Boolean(r.completed);
        const statusBadge = r.restProtected
          ? '<span class="text-[9px] font-extrabold bg-[#0F3D38] text-white px-1.5 py-0.5 rounded-md shrink-0">🌴 휴식</span>'
          : isDone
            ? `<span class="text-[9px] font-extrabold bg-[#10B981]/15 text-[#059669] px-1.5 py-0.5 rounded-md shrink-0">${r.verifyMethod === 'photo' ? '📸 사진완료' : '✅ 완료'}</span>`
            : `<button type="button" onclick="pokeSpecificPeerRoutine('${escapeHtml(target.id)}', '${escapeHtml(target.nickname)}', '${escapeHtml(r.title)}')" class="text-[9px] font-extrabold bg-white hover:bg-[#0F3D38] hover:text-white text-[#0F3D38] border border-black/[0.12] px-1.5 py-0.5 rounded-md shrink-0 transition">👉 콕 찌르기</button>`;

        return `
          <div class="bg-white rounded-xl px-2.5 py-2 border border-black/[0.06] flex items-center justify-between gap-2 ${isDone ? 'opacity-75' : ''}">
            <div class="flex items-center gap-2 min-w-0 flex-1">
              <span class="w-4 h-4 rounded-full flex items-center justify-center text-[10px] shrink-0 ${isDone ? 'bg-[#10B981] text-white font-bold' : 'border border-neutral-300 text-transparent'}">✓</span>
              <div class="min-w-0 flex-1">
                <p class="text-[11px] font-extrabold truncate ${isDone ? 'line-through text-[#94908A]' : 'text-[#0F3D38]'}">${escapeHtml(r.title)}</p>
                ${r.time ? `<span class="text-[9px] font-mono font-bold text-[#5F5C58] block">${escapeHtml(r.time)}</span>` : ''}
              </div>
            </div>
            ${statusBadge}
          </div>
        `;
      }).join('');
    }

    async function pokeSpecificPeerRoutine(memberId, nickname, routineTitle) {
      closePeerProfileModal();
      const card = document.getElementById(`peer-card-${memberId}`);
      if (card) {
        card.classList.remove('animate-poke');
        void card.offsetWidth;
        card.classList.add('animate-poke');
      }
      await pushFeedToBackend({
        author: currentMember.nickname,
        text: `👉 ${nickname}님의 [${routineTitle}] 루틴 도전을 콕 찔러 응원합니다!`,
        isPrivate: false
      });
      showToast(`👉 ${nickname}님의 '${routineTitle}' 루틴을 콕 찔렀습니다!`);
    }

    function openPeerProfileModal(memberIdOrNick) {
      const target = membersList.find(m => String(m.id) === String(memberIdOrNick) || m.nickname === memberIdOrNick);
      if (!target) return;
      const isMe = target.id === currentMember.id || target.nickname === currentMember.nickname;
      if (isMe) {
        openProfileModal();
        return;
      }
      selectedPeerMember = target;
      const parsed = parseAvatarDisplay(target.avatar);
      const avatarBox = document.getElementById('peer-modal-avatar-box');
      const zoomHint = document.getElementById('peer-modal-zoom-hint');
      if (parsed.isImage) {
        avatarBox.innerHTML = `<img src="${escapeHtml(parsed.src)}" alt="${escapeHtml(target.nickname)}" class="w-full h-full object-cover" />`;
        zoomHint.classList.remove('hidden');
      } else {
        avatarBox.textContent = parsed.emoji;
        zoomHint.classList.add('hidden');
      }
      document.getElementById('peer-modal-nickname').textContent = target.nickname;
      const cleanBio = (target.status_text || '').replace(/^💬\s*/, '');
      document.getElementById('peer-modal-bio').textContent = cleanBio || '함께 루틴 실천 중! 🔥';
      const pct = Number(target.progress) || 0;
      document.getElementById('peer-modal-progress-text').textContent = `${pct}%`;
      document.getElementById('peer-modal-progress-bar').style.width = `${pct}%`;

      if (activeRoomChannel) {
        try {
          activeRoomChannel.send({ type: 'broadcast', event: 'request_routines_sync', payload: { from: currentMember.nickname } });
        } catch (e) {}
      }
      fetchAndRenderPeerRoutines(target);

      const recentFeed = liveFeeds.find(f => f.author === target.nickname && !f.isPrivate);
      document.getElementById('peer-modal-recent-feed').textContent = recentFeed
        ? `최근 활동: ${recentFeed.text} (${recentFeed.time})`
        : '오늘 공유된 완료 기록이 아직 없습니다.';
      refreshPeerFriendButton();
      document.getElementById('peer-profile-modal').classList.remove('hidden');
      lucide.createIcons();
    }

    function closePeerProfileModal() {
      selectedPeerMember = null;
      document.getElementById('peer-profile-modal').classList.add('hidden');
    }

    function refreshPeerFriendButton() {
      if (!selectedPeerMember) return;
      const btn = document.getElementById('peer-friend-toggle-btn');
      const nick = selectedPeerMember.nickname;
      if (isFriend(nick)) {
        btn.textContent = '✅ 친구 (해제)';
        btn.className = 'py-2.5 bg-neutral-200 hover:bg-rose-100 text-[#0F3D38] hover:text-rose-700 font-extrabold text-[11px] rounded-xl transition';
      } else if (hasIncomingFriendRequest(nick)) {
        btn.textContent = '📩 요청 수락';
        btn.className = 'py-2.5 bg-[#10B981] hover:bg-[#059669] text-white font-extrabold text-[11px] rounded-xl transition';
      } else if (hasSentFriendRequest(nick)) {
        btn.textContent = '⏳ 요청 취소';
        btn.className = 'py-2.5 bg-amber-100 hover:bg-rose-100 text-amber-800 hover:text-rose-700 font-extrabold text-[11px] rounded-xl transition';
      } else {
        btn.textContent = '➕ 친구 요청';
        btn.className = 'py-2.5 bg-[#E2F4F0] hover:bg-neutral-200 text-[#0F3D38] font-extrabold text-[11px] rounded-xl transition';
      }
    }

    async function sendFriendRequest(targetNick, targetAvatar = '🙋🏻‍♂️', targetBio = '') {
      const myNick = (currentMember.nickname || '').trim();
      if (!myNick || myNick === '게스트') {
        showToast('닉네임을 설정한 뒤 친구 요청을 보낼 수 있어요!');
        return;
      }
      if (!targetNick || targetNick === myNick) {
        showToast('본인에게는 친구 요청을 보낼 수 없습니다.');
        return;
      }
      if (isFriend(targetNick)) {
        showToast('이미 친구로 등록된 사용자입니다.');
        return;
      }
      if (hasIncomingFriendRequest(targetNick)) {
        await acceptFriendRequest(targetNick);
        return;
      }
      if (hasSentFriendRequest(targetNick)) {
        showToast('이미 친구 요청을 보냈습니다. 상대방의 수락을 기다려 주세요!');
        return;
      }

      const myAvatar = getEncodedAvatarValue();
      const myBio = currentMember.bio || '';
      const nowIso = new Date().toISOString();

      sentFriendRequests.unshift({
        nickname: targetNick,
        avatar: targetAvatar || '🙋🏻‍♂️',
        bio: targetBio || '',
        requestedAt: nowIso
      });
      saveFriendRequestsState();

      if (sb) {
        try {
          await sb.from('friend_requests').insert([{
            from_nickname: myNick,
            to_nickname: targetNick,
            from_avatar: myAvatar,
            to_avatar: targetAvatar || '🙋🏻‍♂️',
            from_bio: myBio,
            status: 'pending'
          }]);
        } catch (e) {}
      }

      sendRealtimeSocialSignal(targetNick, 'friend_request', {
        from: myNick,
        to: targetNick,
        avatar: myAvatar,
        bio: myBio,
        requestedAt: nowIso
      });

      refreshPeerFriendButton();
      renderFriendsListModal();
      renderGroupMembers();
      showToast(`📩 '${targetNick}'님에게 친구 요청을 보냈습니다!`);
    }

    async function acceptFriendRequest(fromNick) {
      const myNick = (currentMember.nickname || '').trim();
      const reqObj = receivedFriendRequests.find(r => r.nickname === fromNick);
      const fromAvatar = reqObj?.avatar || '🙋🏻‍♂️';
      const fromBio = reqObj?.bio || '';

      receivedFriendRequests = receivedFriendRequests.filter(r => r.nickname !== fromNick);
      sentFriendRequests = sentFriendRequests.filter(r => r.nickname !== fromNick);

      if (!isFriend(fromNick)) {
        friendsList.unshift({
          nickname: fromNick,
          avatar: fromAvatar,
          bio: fromBio,
          addedAt: new Date().toISOString()
        });
      }

      saveFriendsList();
      saveFriendRequestsState();

      if (sb) {
        try {
          await sb.from('friend_requests')
            .update({ status: 'accepted' })
            .eq('from_nickname', fromNick)
            .eq('to_nickname', myNick)
            .eq('status', 'pending');
        } catch (e) {}
      }

      sendRealtimeSocialSignal(fromNick, 'friend_request_accept', {
        from: myNick,
        to: fromNick,
        avatar: getEncodedAvatarValue(),
        bio: currentMember.bio || ''
      });

      refreshPeerFriendButton();
      renderFriendsListModal();
      renderGroupMembers();
      showToast(`🤝 '${fromNick}'님의 친구 요청을 수락했습니다! 이제 1:1 대화가 가능해요.`);
    }

    async function rejectFriendRequest(fromNick) {
      const myNick = (currentMember.nickname || '').trim();
      receivedFriendRequests = receivedFriendRequests.filter(r => r.nickname !== fromNick);
      saveFriendRequestsState();

      if (sb) {
        try {
          await sb.from('friend_requests')
            .update({ status: 'rejected' })
            .eq('from_nickname', fromNick)
            .eq('to_nickname', myNick)
            .eq('status', 'pending');
        } catch (e) {}
      }

      sendRealtimeSocialSignal(fromNick, 'friend_request_reject', {
        from: myNick,
        to: fromNick
      });

      refreshPeerFriendButton();
      renderFriendsListModal();
      showToast(`🙅🏻 '${fromNick}'님의 친구 요청을 거절했습니다.`);
    }

    async function cancelSentFriendRequest(toNick) {
      const myNick = (currentMember.nickname || '').trim();
      sentFriendRequests = sentFriendRequests.filter(r => r.nickname !== toNick);
      saveFriendRequestsState();

      if (sb) {
        try {
          await sb.from('friend_requests')
            .delete()
            .eq('from_nickname', myNick)
            .eq('to_nickname', toNick)
            .eq('status', 'pending');
        } catch (e) {}
      }

      sendRealtimeSocialSignal(toNick, 'friend_request_cancel', {
        from: myNick,
        to: toNick
      });

      refreshPeerFriendButton();
      renderFriendsListModal();
      showToast(`↩️ '${toNick}'님에게 보낸 친구 요청을 취소했습니다.`);
    }

    async function toggleFriendFromModal() {
      if (!selectedPeerMember) return;
      const nick = selectedPeerMember.nickname;
      if (isFriend(nick)) {
        await removeFriendByNickname(nick);
        refreshPeerFriendButton();
      } else if (hasIncomingFriendRequest(nick)) {
        await acceptFriendRequest(nick);
      } else if (hasSentFriendRequest(nick)) {
        await cancelSentFriendRequest(nick);
      } else {
        await sendFriendRequest(nick, selectedPeerMember.avatar || '🙋🏻‍♂️', selectedPeerMember.status_text || '');
      }
    }

    function openDmFromPeerModal() {
      if (!selectedPeerMember) return;
      const nick = selectedPeerMember.nickname;
      if (!isFriend(nick)) {
        if (hasIncomingFriendRequest(nick)) {
          showToast(`📩 '${nick}'님의 친구 요청을 먼저 수락하면 1:1 메시지를 보낼 수 있어요!`);
        } else if (hasSentFriendRequest(nick)) {
          showToast(`⏳ '${nick}'님이 친구 요청을 수락하면 1:1 메시지를 보낼 수 있어요!`);
        } else {
          showToast(`🤝 먼저 '친구 요청'을 보내고 상대방이 수락하면 1:1 메시지를 보낼 수 있어요!`);
        }
        return;
      }
      closePeerProfileModal();
      openFriendsListModal();
      openDmChatWithFriend(nick);
    }

    async function sendCheerFromPeerModal() {
      if (!selectedPeerMember) return;
      const peer = selectedPeerMember;
      closePeerProfileModal();
      const type = (Number(peer.progress) || 0) >= 67 ? 'cheer' : 'poke';
      await triggerPeerAction(peer.id, peer.nickname, type);
    }

    function openFullImageViewer() {
      if (!selectedPeerMember) return;
      const parsed = parseAvatarDisplay(selectedPeerMember.avatar);
      if (!parsed.isImage) return;
      document.getElementById('full-image-target').src = parsed.src;
      document.getElementById('full-image-viewer').classList.remove('hidden');
    }

    function closeFullImageViewer() {
      document.getElementById('full-image-viewer').classList.add('hidden');
    }

    function openFriendsListModal() {
      hasUnreadDm = false;
      updateFriendNotificationBadge();
      const displayCode = (!isInLobbyHome && currentGroup.code) ? currentGroup.code : (savedRooms[0]?.code || '앱 링크');
      document.getElementById('friends-modal-code').textContent = displayCode;
      backToFriendsDirectory();
      document.getElementById('friends-list-modal').classList.remove('hidden');
      syncFriendRequestsFromSupabase();
      lucide.createIcons();
    }

    function closeFriendsListModal() {
      activeDmPartner = null;
      document.getElementById('friends-list-modal').classList.add('hidden');
    }

    function backToFriendsDirectory() {
      activeDmPartner = null;
      document.getElementById('friends-dm-view').classList.add('hidden');
      document.getElementById('friends-directory-view').classList.remove('hidden');
      renderFriendsListModal();
    }

    function renderFriendsListModal() {
      // 0) 받은 실시간 현황 그룹 초대 렌더링
      const rInvBox = document.getElementById('friends-modal-room-invites-box');
      const rInvList = document.getElementById('friends-modal-room-invites-list');
      const rInvCount = document.getElementById('friends-modal-room-invites-count');
      if (rInvBox && rInvList) {
        if (!Array.isArray(receivedRoomInvites) || receivedRoomInvites.length === 0) {
          rInvBox.classList.add('hidden');
        } else {
          rInvBox.classList.remove('hidden');
          if (rInvCount) rInvCount.textContent = String(receivedRoomInvites.length);
          rInvList.innerHTML = receivedRoomInvites.map(inv => {
            const expired = isRoomInviteExpired(inv);
            return `
              <div class="p-2.5 rounded-xl bg-white border border-rose-500/20 flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0 flex-1">
                  ${renderAvatarBadgeHtml(inv.fromAvatar, 'w-8 h-8 text-sm')}
                  <div class="min-w-0">
                    <p class="text-[11px] font-extrabold text-[#0F3D38] truncate"><b>${escapeHtml(inv.from)}</b>님이 <b>[${escapeHtml(inv.roomName)}]</b>에 초대</p>
                    <p class="text-[10px] text-[#5F5C58] truncate">${expired ? '⏰ 만료된 초대입니다' : `코드 ${escapeHtml(inv.roomCode)} · 지금 바로 참여 가능`}</p>
                  </div>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  ${expired
                    ? `<button onclick="declineRoomInvite('${escapeHtml(inv.id)}', true)" class="px-2 py-1 bg-neutral-200 text-[#5F5C58] text-[10px] font-bold rounded-lg">삭제</button>`
                    : `<button onclick="acceptRoomInvite('${escapeHtml(inv.id)}')" class="accent-btn px-2.5 py-1 text-[10px] font-extrabold rounded-lg">수락</button>
                       <button onclick="declineRoomInvite('${escapeHtml(inv.id)}')" class="px-2 py-1 bg-[#E2F4F0] hover:bg-rose-100 text-[#5F5C58] hover:text-rose-600 text-[10px] font-bold rounded-lg transition">거절</button>`
                  }
                </div>
              </div>
            `;
          }).join('');
        }
      }

      // 1) 받은 친구 요청 렌더링
      const inBox = document.getElementById('incoming-friend-requests-box');
      const inList = document.getElementById('incoming-friend-requests-list');
      const inCount = document.getElementById('incoming-requests-count');
      if (inBox && inList) {
        if (receivedFriendRequests.length === 0) {
          inBox.classList.add('hidden');
        } else {
          inBox.classList.remove('hidden');
          if (inCount) inCount.textContent = String(receivedFriendRequests.length);
          inList.innerHTML = receivedFriendRequests.map(req => `
            <div class="p-2 rounded-xl bg-white border border-[#10B981]/25 flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0 flex-1">
                ${renderAvatarBadgeHtml(req.avatar, 'w-8 h-8 text-sm')}
                <div class="min-w-0">
                  <p class="text-xs font-extrabold text-[#0F3D38] truncate">${escapeHtml(req.nickname)}</p>
                  <p class="text-[10px] text-[#5F5C58] truncate">${escapeHtml(req.bio || '친구 요청을 보냈습니다')}</p>
                </div>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <button onclick="acceptFriendRequest('${escapeHtml(req.nickname)}')" class="accent-btn px-2.5 py-1 text-[10px] font-extrabold rounded-lg">수락</button>
                <button onclick="rejectFriendRequest('${escapeHtml(req.nickname)}')" class="px-2 py-1 bg-[#E2F4F0] hover:bg-rose-100 text-[#5F5C58] hover:text-rose-600 text-[10px] font-bold rounded-lg transition">거절</button>
              </div>
            </div>
          `).join('');
        }
      }

      // 2) 보낸 친구 요청 렌더링
      const outBox = document.getElementById('sent-friend-requests-box');
      const outList = document.getElementById('sent-friend-requests-list');
      const outCount = document.getElementById('sent-requests-count');
      if (outBox && outList) {
        if (sentFriendRequests.length === 0) {
          outBox.classList.add('hidden');
        } else {
          outBox.classList.remove('hidden');
          if (outCount) outCount.textContent = String(sentFriendRequests.length);
          outList.innerHTML = sentFriendRequests.map(req => `
            <div class="p-2 rounded-xl bg-white border border-black/[0.06] flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0 flex-1">
                ${renderAvatarBadgeHtml(req.avatar, 'w-7 h-7 text-xs')}
                <span class="text-xs font-bold text-[#0F3D38] truncate">${escapeHtml(req.nickname)}</span>
              </div>
              <button onclick="cancelSentFriendRequest('${escapeHtml(req.nickname)}')" class="px-2 py-1 bg-[#E2F4F0] hover:bg-rose-100 text-[#5F5C58] hover:text-rose-600 text-[10px] font-bold rounded-lg shrink-0 transition">요청 취소</button>
            </div>
          `).join('');
        }
      }

      // 3) 확정된 친구 목록 렌더링
      const container = document.getElementById('friends-list-container');
      const modalCount = document.getElementById('friends-modal-count');
      if (modalCount) modalCount.textContent = `${friendsList.length}명`;
      if (!container) return;
      if (friendsList.length === 0) {
        container.innerHTML = `
          <div class="text-center py-6 text-xs text-[#94908A] space-y-1">
            <p class="font-bold text-[#5F5C58]">아직 등록된 친구가 없습니다</p>
            <p>팀원 프로필을 누르거나 위 입력창에 닉네임을 입력해 친구 요청을 보내보세요!</p>
          </div>
        `;
        return;
      }
      container.innerHTML = friendsList.map(f => {
        const activeMember = membersList.find(m => m.nickname === f.nickname);
        const liveAvatar = activeMember ? activeMember.avatar : f.avatar;
        const msgs = dmMessages[f.nickname] || [];
        const lastMsgText = msgs.length > 0
          ? `💬 ${msgs[msgs.length - 1].text}`
          : (activeMember ? `🟢 방 참여중 · ${activeMember.progress}%` : (f.bio || '1:1 메시지 가능'));
        return `
          <div class="p-2.5 rounded-2xl bg-[#F2FBF9] border border-black/[0.06] flex items-center justify-between gap-2">
            <div class="flex items-center gap-2.5 min-w-0 flex-1">
              ${renderAvatarBadgeHtml(liveAvatar, 'w-9 h-9 text-base')}
              <div class="min-w-0">
                <p class="text-xs font-extrabold text-[#0F3D38] truncate">${escapeHtml(f.nickname)}</p>
                <p class="text-[10px] text-[#5F5C58] truncate">${escapeHtml(lastMsgText)}</p>
              </div>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <button onclick="openDmChatWithFriend('${escapeHtml(f.nickname)}')" class="primary-dark-btn px-2.5 py-1.5 text-[10px] font-extrabold rounded-lg">💬 메시지</button>
              <button onclick="removeFriendByNickname('${escapeHtml(f.nickname)}')" class="p-1.5 text-[#94908A] hover:text-rose-500 rounded-lg" title="친구 삭제">
                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          </div>
        `;
      }).join('');
      lucide.createIcons();
    }

    function openDmChatWithFriend(partnerNick) {
      activeDmPartner = partnerNick;
      document.getElementById('dm-chat-partner-name').textContent = partnerNick;
      document.getElementById('friends-directory-view').classList.add('hidden');
      document.getElementById('friends-dm-view').classList.remove('hidden');
      renderDmChatMessages();
      lucide.createIcons();
    }

    function renderDmChatMessages() {
      if (!activeDmPartner) return;
      const box = document.getElementById('dm-chat-messages');
      const msgs = dmMessages[activeDmPartner] || [];
      const myNick = currentMember.nickname || '게스트';
      if (msgs.length === 0) {
        box.innerHTML = `<p class="text-center text-[11px] text-[#94908A] py-12">첫 응원 메시지를 보내보세요! 👋</p>`;
        return;
      }
      box.innerHTML = msgs.map(m => {
        const isMe = m.sender === myNick;
        return `
          <div class="flex flex-col ${isMe ? 'items-end' : 'items-start'}">
            <div class="max-w-[80%] px-3 py-2 rounded-2xl text-xs leading-snug ${isMe ? 'bg-[#0F3D38] text-white rounded-br-xs' : 'bg-white border border-black/[0.08] text-[#0F3D38] rounded-bl-xs'}">
              ${escapeHtml(m.text)}
            </div>
            <span class="text-[9px] text-[#94908A] mt-0.5 px-1">${escapeHtml(m.time)}</span>
          </div>
        `;
      }).join('');
      box.scrollTop = box.scrollHeight;
    }

    function initRealtimeDmChannel() {
      updateFriendNotificationBadge();
      if (!sb || !currentMember.nickname || currentMember.nickname === '게스트') return;
      if (dmChannel) sb.removeChannel(dmChannel);
      dmChannel = sb.channel(`y40_dm_${currentMember.nickname}`);
      dmChannel
        .on('broadcast', { event: 'direct_msg' }, ({ payload }) => {
          if (!payload || payload.to !== currentMember.nickname) return;
          const sender = payload.from;
          if (!isFriend(sender)) return;
          if (!dmMessages[sender]) dmMessages[sender] = [];
          dmMessages[sender].push({
            sender,
            text: payload.text,
            time: payload.time
          });
          localStorage.setItem('y40_dm_messages', JSON.stringify(dmMessages));
          if (activeDmPartner === sender) {
            renderDmChatMessages();
          } else {
            hasUnreadDm = true;
            updateFriendNotificationBadge();
            showToast(`💬 ${sender}: ${payload.text}`);
          }
        })
        .on('broadcast', { event: 'friend_request' }, ({ payload }) => {
          if (!payload || payload.to !== currentMember.nickname) return;
          const fromNick = payload.from;
          if (isFriend(fromNick) || hasIncomingFriendRequest(fromNick)) return;
          receivedFriendRequests.unshift({
            nickname: fromNick,
            avatar: payload.avatar || '🙋🏻‍♂️',
            bio: payload.bio || '',
            requestedAt: payload.requestedAt || new Date().toISOString()
          });
          saveFriendRequestsState();
          refreshPeerFriendButton();
          renderFriendsListModal();
          showToast(`📩 '${fromNick}'님이 친구 요청을 보냈습니다! 상단 ★ 버튼에서 수락/거절할 수 있어요.`);
        })
        .on('broadcast', { event: 'friend_request_accept' }, ({ payload }) => {
          if (!payload || payload.to !== currentMember.nickname) return;
          const accepter = payload.from;
          sentFriendRequests = sentFriendRequests.filter(r => r.nickname !== accepter);
          if (!isFriend(accepter)) {
            friendsList.unshift({
              nickname: accepter,
              avatar: payload.avatar || '🙋🏻‍♂️',
              bio: payload.bio || '',
              addedAt: new Date().toISOString()
            });
          }
          saveFriendsList();
          saveFriendRequestsState();
          refreshPeerFriendButton();
          renderFriendsListModal();
          renderGroupMembers();
          showToast(`🎉 '${accepter}'님이 친구 요청을 수락했습니다!`);
        })
        .on('broadcast', { event: 'friend_request_reject' }, ({ payload }) => {
          if (!payload || payload.to !== currentMember.nickname) return;
          const rejecter = payload.from;
          sentFriendRequests = sentFriendRequests.filter(r => r.nickname !== rejecter);
          saveFriendRequestsState();
          refreshPeerFriendButton();
          renderFriendsListModal();
        })
        .on('broadcast', { event: 'friend_request_cancel' }, ({ payload }) => {
          if (!payload || payload.to !== currentMember.nickname) return;
          const canceler = payload.from;
          receivedFriendRequests = receivedFriendRequests.filter(r => r.nickname !== canceler);
          saveFriendRequestsState();
          refreshPeerFriendButton();
          renderFriendsListModal();
        })
        .on('broadcast', { event: 'friend_remove' }, ({ payload }) => {
          if (!payload || payload.to !== currentMember.nickname) return;
          const remover = payload.from;
          friendsList = friendsList.filter(f => f.nickname !== remover);
          saveFriendsList();
          refreshPeerFriendButton();
          renderFriendsListModal();
          renderGroupMembers();
        })
        .on('broadcast', { event: 'room_invite' }, ({ payload }) => {
          handleIncomingRoomInvite(payload);
        })
        .on('broadcast', { event: 'room_invite_accepted' }, ({ payload }) => {
          if (!payload || !payload.roomCode || !payload.accepter) return;
          sentRoomInvites = sentRoomInvites.filter(
            i => !(i.roomCode === payload.roomCode && i.to === payload.accepter)
          );
          saveRoomInvitesState();
          const sheet = document.getElementById('room-invite-bottom-sheet');
          if (sheet && !sheet.classList.contains('hidden')) {
            renderRoomInviteFriendsList();
          }
        })
        .subscribe();

      // 로그인/초기화 시 DB 대기 요청도 자동 동기화
      syncFriendRequestsFromSupabase();
    }

    async function sendDirectMessage(event) {
      event.preventDefault();
      if (!activeDmPartner) return;
      const input = document.getElementById('dm-message-input');
      const text = input.value.trim();
      if (!text) return;
      const myNick = currentMember.nickname || '게스트';
      const timeStr = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
      if (!dmMessages[activeDmPartner]) dmMessages[activeDmPartner] = [];
      dmMessages[activeDmPartner].push({
        sender: myNick,
        text,
        time: timeStr
      });
      localStorage.setItem('y40_dm_messages', JSON.stringify(dmMessages));
      input.value = '';
      renderDmChatMessages();
      sendRealtimeSocialSignal(activeDmPartner, 'direct_msg', {
        from: myNick,
        to: activeDmPartner,
        avatar: getEncodedAvatarValue(),
        text,
        time: timeStr
      });
    }

    async function addFriendByNicknameInput() {
      const input = document.getElementById('direct-add-friend-input');
      const nick = input.value.trim();
      if (!nick) { showToast('친구 요청을 보낼 닉네임을 입력해 주세요!'); return; }
      if (nick === currentMember.nickname) { showToast('본인에게는 친구 요청을 보낼 수 없습니다.'); return; }
      if (isFriend(nick)) { showToast('이미 친구 목록에 등록된 사용자입니다.'); return; }
      let foundAvatar = '🙋🏻‍♂️';
      let foundBio = '';
      const inRoom = membersList.find(m => m.nickname === nick);
      if (inRoom) {
        foundAvatar = inRoom.avatar || '🙋🏻‍♂️';
        foundBio = inRoom.status_text || '';
      } else if (sb) {
        const { data: dcUser } = await sb.from('dc_users').select('*').eq('nickname', nick).maybeSingle();
        if (dcUser) {
          foundAvatar = dcUser.photo_url ? `IMG:${dcUser.photo_url}` : (dcUser.avatar || '🙋🏻‍♂️');
          foundBio = dcUser.bio || '';
        }
      }
      input.value = '';
      await sendFriendRequest(nick, foundAvatar, foundBio);
    }

    async function removeFriendByNickname(nick) {
      friendsList = friendsList.filter(f => f.nickname !== nick);
      saveFriendsList();
      sendRealtimeSocialSignal(nick, 'friend_remove', {
        from: currentMember.nickname,
        to: nick
      });
      renderFriendsListModal();
      renderGroupMembers();
      showToast(`🗑️ '${nick}'님을 친구 목록에서 삭제했습니다.`);
    }


    // ================= F. 실시간 현황 그룹 초대 UX (보내는 사람 / 받는 사람 / 예외 처리) =================
    let inviteSheetFilterMode = 'all';

    function openRoomInviteBottomSheet() {
      if (isInLobbyHome || !currentGroup?.code) {
        openInviteJoinModal();
        return;
      }
      selectedInviteFriendNicks.clear();
      inviteSheetFilterMode = 'all';
      document.querySelectorAll('.invite-filter-btn').forEach((el, idx) => {
        el.className = idx === 0
          ? 'invite-filter-btn px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-[#0F3D38] text-white transition'
          : 'invite-filter-btn px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#E2F4F0] text-[#5F5C58] hover:text-[#0F3D38] transition';
      });
      const codeEl = document.getElementById('invite-sheet-room-code');
      if (codeEl) codeEl.textContent = currentGroup.code;
      renderRoomInviteFriendsList();
      document.getElementById('room-invite-bottom-sheet').classList.remove('hidden');
      lucide.createIcons();
    }

    function closeRoomInviteBottomSheet() {
      document.getElementById('room-invite-bottom-sheet').classList.add('hidden');
    }

    function setInviteSheetFilter(mode, btn) {
      inviteSheetFilterMode = mode;
      document.querySelectorAll('.invite-filter-btn').forEach(el => {
        el.className = 'invite-filter-btn px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#E2F4F0] text-[#5F5C58] hover:text-[#0F3D38] transition';
      });
      if (btn) {
        btn.className = 'invite-filter-btn px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-[#0F3D38] text-white transition';
      }
      renderRoomInviteFriendsList();
    }

    function getInviteFriendStatusItems() {
      const maxCap = currentGroup.isPlus ? 6 : 3;
      const roomFull = membersList.length >= maxCap;
      return friendsList.map(f => {
        const cleanNick = (f.nickname || '').trim();
        const alreadyMember = membersList.some(m => (m.nickname || '').trim() === cleanNick);
        const pendingInvite = sentRoomInvites.find(
          inv => inv.roomCode === currentGroup.code && inv.to === cleanNick && inv.status === 'pending' && !isRoomInviteExpired(inv)
        );
        const cooldownMs = getInviteCooldownRemainingMs(currentGroup.code, cleanNick);
        const isDisabled = alreadyMember || Boolean(pendingInvite) || cooldownMs > 0 || roomFull;
        return { friend: f, alreadyMember, pendingInvite, cooldownMs, roomFull, isDisabled };
      });
    }

    function selectAllAvailableInviteFriends() {
      const items = getInviteFriendStatusItems().filter(i => !i.isDisabled);
      if (items.length === 0) {
        showToast('현재 초대 가능한 친구가 없습니다.');
        return;
      }
      items.forEach(i => selectedInviteFriendNicks.add(i.friend.nickname));
      renderRoomInviteFriendsList();
    }

    function renderRoomInviteFriendsList() {
      const container = document.getElementById('invite-sheet-friends-list');
      const sendBtn = document.getElementById('send-batch-invite-btn');
      const capInfo = document.getElementById('invite-sheet-capacity-info');
      if (!container) return;

      const maxCap = currentGroup.isPlus ? 6 : 3;
      if (capInfo) {
        capInfo.textContent = `현재 인원 ${membersList.length}/${maxCap}명 · 여러 명을 선택해 한 번에 초대하세요`;
      }

      if (friendsList.length === 0) {
        container.innerHTML = `
          <div class="text-center py-8 bg-[#F2FBF9] rounded-2xl border border-dashed border-black/15 space-y-1.5">
            <p class="text-xs font-extrabold text-[#5F5C58]">초대할 수 있는 친구가 아직 없습니다</p>
            <p class="text-[11px] text-[#94908A]">상단 ★ 친구 목록에서 먼저 친구를 추가해 보세요!</p>
          </div>
        `;
        if (sendBtn) {
          sendBtn.disabled = true;
          sendBtn.textContent = '선택한 친구 초대 보내기 (0명)';
        }
        return;
      }

      const allItems = getInviteFriendStatusItems();
      const visibleItems = inviteSheetFilterMode === 'available'
        ? allItems.filter(i => !i.isDisabled)
        : allItems;

      if (visibleItems.length === 0) {
        container.innerHTML = `
          <div class="text-center py-7 bg-[#F2FBF9] rounded-2xl border border-dashed border-black/15 space-y-1">
            <p class="text-xs font-extrabold text-[#5F5C58]">현재 바로 초대 가능한 친구가 없습니다</p>
            <p class="text-[11px] text-[#94908A]">이미 참여 중이거나 수락 대기 중인 친구만 있습니다.</p>
          </div>
        `;
      } else {
        container.innerHTML = visibleItems.map(({ friend, alreadyMember, pendingInvite, cooldownMs, roomFull, isDisabled }) => {
          const nick = friend.nickname;
          const checked = selectedInviteFriendNicks.has(nick);
          let statusControlHtml = '';

          if (alreadyMember) {
            statusControlHtml = `<span class="text-[10px] font-extrabold bg-[#E2F4F0] text-[#0F3D38] px-2.5 py-1 rounded-full">참여 중</span>`;
          } else if (pendingInvite) {
            statusControlHtml = `<span class="text-[10px] font-extrabold bg-amber-100 text-amber-800 px-2.5 py-1 rounded-full">수락 대기 중</span>`;
          } else if (cooldownMs > 0) {
            const remainMin = Math.ceil(cooldownMs / 60000);
            statusControlHtml = `<span class="text-[10px] font-bold bg-neutral-200 text-[#5F5C58] px-2.5 py-1 rounded-full">${remainMin}분 후 재전송</span>`;
          } else if (roomFull) {
            statusControlHtml = `<span class="text-[10px] font-bold bg-rose-100 text-rose-700 px-2.5 py-1 rounded-full">정원 마감</span>`;
          } else {
            statusControlHtml = `<input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleInviteFriendSelection('${escapeHtml(nick)}')" class="w-4 h-4 rounded accent-[#10B981] cursor-pointer" />`;
          }

          return `
            <label class="p-3 rounded-2xl border ${isDisabled ? 'bg-neutral-50 border-black/[0.05] opacity-65 cursor-not-allowed' : (checked ? 'bg-[#10B981]/[0.08] border-[#10B981]/40 cursor-pointer' : 'bg-[#F2FBF9] hover:bg-[#E2F4F0] border-black/[0.08] cursor-pointer')} flex items-center justify-between gap-2.5 transition">
              <div class="flex items-center gap-2.5 min-w-0 flex-1">
                ${renderAvatarBadgeHtml(friend.avatar, 'w-9 h-9 text-base')}
                <div class="min-w-0">
                  <p class="text-xs font-extrabold text-[#0F3D38] truncate">${escapeHtml(nick)}</p>
                  <p class="text-[10px] text-[#5F5C58] truncate">${escapeHtml(friend.bio || '함께 실시간 루틴 도전하기')}</p>
                </div>
              </div>
              <div class="shrink-0">${statusControlHtml}</div>
            </label>
          `;
        }).join('');
      }

      if (sendBtn) {
        sendBtn.disabled = selectedInviteFriendNicks.size === 0;
        sendBtn.textContent = `선택한 친구 초대 보내기 (${selectedInviteFriendNicks.size}명)`;
      }
    }

    function toggleInviteFriendSelection(nick) {
      if (selectedInviteFriendNicks.has(nick)) {
        selectedInviteFriendNicks.delete(nick);
      } else {
        selectedInviteFriendNicks.add(nick);
      }
      renderRoomInviteFriendsList();
    }

    async function sendBatchRoomInvites() {
      const myNick = (currentMember.nickname || '').trim();
      if (!myNick || myNick === '게스트') {
        showToast('닉네임을 설정한 뒤 친구에게 초대를 보낼 수 있어요!');
        return;
      }
      if (selectedInviteFriendNicks.size === 0) return;

      const targets = Array.from(selectedInviteFriendNicks);
      const now = Date.now();
      const expiresAt = new Date(now + ROOM_INVITE_TTL_MS).toISOString();
      let sentCount = 0;

      for (const targetNick of targets) {
        if (membersList.some(m => (m.nickname || '').trim() === targetNick)) continue;
        if (getInviteCooldownRemainingMs(currentGroup.code, targetNick) > 0) continue;

        const invitePayload = {
          id: `inv_${now}_${Math.random().toString(36).slice(2, 7)}`,
          from: myNick,
          fromAvatar: getEncodedAvatarValue(),
          to: targetNick,
          roomCode: currentGroup.code,
          roomName: currentGroup.name,
          routineMode: currentGroup.routineMode || 'PERSONAL_SHARE',
          status: 'pending',
          createdAt: new Date(now).toISOString(),
          expiresAt
        };

        sentRoomInvites = sentRoomInvites.filter(
          i => !(i.roomCode === currentGroup.code && i.to === targetNick)
        );
        sentRoomInvites.unshift(invitePayload);
        roomInviteCooldowns[`${currentGroup.code}:${targetNick}`] = now;

        sendRealtimeSocialSignal(targetNick, 'room_invite', invitePayload);
        sentCount++;
      }

      selectedInviteFriendNicks.clear();
      saveRoomInvitesState();
      closeRoomInviteBottomSheet();

      if (sentCount > 0) {
        showToast(`📩 ${sentCount}명의 친구에게 [${currentGroup.name}] 실시간 초대를 보냈습니다!`);
      } else {
        showToast('재전송 제한 시간(5분) 이내이거나 이미 참여 중인 친구입니다.');
      }
    }

    function handleIncomingRoomInvite(payload) {
      if (!payload || payload.to !== currentMember.nickname) return;
      if (isRoomInviteExpired(payload)) return;

      receivedRoomInvites = receivedRoomInvites.filter(i => i.id !== payload.id);
      receivedRoomInvites.unshift({ ...payload, status: 'pending' });
      saveRoomInvitesState();

      const modeLabel = payload.routineMode === 'FIXED_GROUP' ? '고정 루틴방' : '실시간 루틴방';
      const contextMsg = `📩 ${payload.from}님이 [${payload.roomName}](${modeLabel})에 초대했습니다!`;

      if (document.hidden && 'Notification' in window) {
        if (Notification.permission === 'granted') {
          try {
            new Notification('영포티루틴 실시간 현황 초대', { body: contextMsg });
          } catch (e) {}
        } else if (Notification.permission !== 'denied') {
          Notification.requestPermission().catch(() => {});
        }
      } else {
        showToast(contextMsg);
      }

      renderReceivedRoomInvitesList();
      renderFriendsListModal();
    }

    function openReceivedRoomInvitesModal() {
      renderReceivedRoomInvitesList();
      document.getElementById('received-room-invites-modal').classList.remove('hidden');
      lucide.createIcons();
    }

    function closeReceivedRoomInvitesModal() {
      document.getElementById('received-room-invites-modal').classList.add('hidden');
    }

    function renderReceivedRoomInvitesList() {
      const container = document.getElementById('received-room-invites-list');
      const countEl = document.getElementById('received-invites-modal-count');
      if (countEl) countEl.textContent = `${receivedRoomInvites.length}건`;
      if (!container) return;

      if (receivedRoomInvites.length === 0) {
        container.innerHTML = `
          <div class="text-center py-10 bg-[#F2FBF9] rounded-2xl border border-dashed border-black/15 space-y-1">
            <p class="text-xs font-extrabold text-[#5F5C58]">받은 실시간 현황 초대가 없습니다</p>
            <p class="text-[11px] text-[#94908A]">친구가 그룹 방으로 초대하면 이곳에 바로 표시됩니다.</p>
          </div>
        `;
        return;
      }

      container.innerHTML = receivedRoomInvites.map(inv => {
        const expired = isRoomInviteExpired(inv);
        const modeText = inv.routineMode === 'FIXED_GROUP' ? '🔒 그룹 고정 스케줄' : '👤 개인 스케줄 공유';
        const timeText = inv.createdAt
          ? new Date(inv.createdAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })
          : '';

        return `
          <div class="p-3.5 rounded-2xl border ${expired ? 'bg-neutral-50 border-black/[0.06] opacity-70' : 'bg-[#F2FBF9] border-black/[0.08]'} space-y-2.5">
            <div class="flex items-start gap-2.5">
              ${renderAvatarBadgeHtml(inv.fromAvatar, 'w-10 h-10 text-base')}
              <div class="min-w-0 flex-1">
                <p class="text-xs font-extrabold text-[#0F3D38] leading-snug">
                  <span class="text-[#10B981]">${escapeHtml(inv.from)}</span>님이 <span class="underline">[${escapeHtml(inv.roomName)}]</span> 실시간 현황에 초대했습니다
                </p>
                <p class="text-[10px] text-[#5F5C58] mt-0.5">
                  ${modeText} · 코드 <span class="font-mono font-bold">${escapeHtml(inv.roomCode)}</span> ${timeText ? `· ${escapeHtml(timeText)}` : ''}
                </p>
              </div>
            </div>
            ${expired
              ? `<div class="flex items-center justify-between pt-1 border-t border-black/[0.06]">
                   <span class="text-[11px] font-extrabold text-rose-600">⏰ 이미 종료되었거나 만료된 현황입니다</span>
                   <button type="button" onclick="declineRoomInvite('${escapeHtml(inv.id)}', true)" class="px-2.5 py-1 bg-neutral-200 text-[#5F5C58] text-[10px] font-bold rounded-lg">목록에서 지우기</button>
                 </div>`
              : `<div class="grid grid-cols-2 gap-2 pt-0.5">
                   <button type="button" onclick="declineRoomInvite('${escapeHtml(inv.id)}')" class="py-2 bg-white hover:bg-neutral-100 border border-black/[0.1] text-[#5F5C58] font-bold text-xs rounded-xl transition">
                     거절
                   </button>
                   <button type="button" onclick="acceptRoomInvite('${escapeHtml(inv.id)}')" class="accent-btn py-2 font-extrabold text-xs rounded-xl">
                     수락하고 입장 🚀
                   </button>
                 </div>`
            }
          </div>
        `;
      }).join('');
    }

    async function acceptRoomInvite(inviteId) {
      const inv = receivedRoomInvites.find(i => i.id === inviteId);
      if (!inv) return;

      // 예외 1: 초대 유효시간(24시간) 만료 검증
      if (isRoomInviteExpired(inv)) {
        receivedRoomInvites = receivedRoomInvites.filter(i => i.id !== inviteId);
        saveRoomInvitesState();
        renderReceivedRoomInvitesList();
        renderFriendsListModal();
        showToast('⏰ 이미 종료된 현황입니다. (초대 유효시간 만료)');
        return;
      }

      // 예외 2: 수락 시점 기준 방 유효성 및 최대 정원 초과 실시간 검증
      if (sb) {
        const { data: targetGroup } = await sb.from('groups').select('*').eq('invite_code', inv.roomCode).maybeSingle();
        if (!targetGroup) {
          receivedRoomInvites = receivedRoomInvites.filter(i => i.id !== inviteId);
          saveRoomInvitesState();
          renderReceivedRoomInvitesList();
          renderFriendsListModal();
          showToast('🚫 이미 종료된 현황입니다. (존재하지 않는 그룹 방)');
          return;
        }
        const capCheck = await checkRoomCapacityAvailable(targetGroup, currentMember.nickname);
        if (!capCheck.allowed) {
          showToast(capCheck.reason);
          return;
        }
      }

      receivedRoomInvites = receivedRoomInvites.filter(i => i.id !== inviteId);
      saveRoomInvitesState();
      closeReceivedRoomInvitesModal();
      closeFriendsListModal();

      sendRealtimeSocialSignal(inv.from, 'room_invite_accepted', {
        roomCode: inv.roomCode,
        accepter: currentMember.nickname
      });

      await joinGroupWithCode(inv.roomCode);
    }

    function declineRoomInvite(inviteId, silent = false) {
      receivedRoomInvites = receivedRoomInvites.filter(i => i.id !== inviteId);
      saveRoomInvitesState();
      renderReceivedRoomInvitesList();
      renderFriendsListModal();
      if (!silent) {
        showToast('초대를 거절했습니다. (상대방에게 별도 알림이 가지 않습니다)');
      }
    }

    if (typeof updateRoomInviteBadges === 'function') {
      updateRoomInviteBadges();
    }
