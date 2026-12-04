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
      const shouldShow = hasUnreadDm || receivedFriendRequests.length > 0;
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
