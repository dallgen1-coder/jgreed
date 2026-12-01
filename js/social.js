    // ================= C & D & E. 상대방 프로필 상세 보기, 친구 목록 & 실시간 1:1 메시지 =================
    function isFriend(nickname) {
      return friendsList.some(f => f.nickname === nickname);
    }
    function saveFriendsList() {
      localStorage.setItem('y40_friends', JSON.stringify(friendsList));
      updateHeaderUI();
      saveAccountToLocalRegistry();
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
      if (isFriend(selectedPeerMember.nickname)) {
        btn.textContent = '✅ 친구 (해제)';
        btn.className = 'py-2.5 bg-neutral-200 hover:bg-rose-100 text-[#0F3D38] hover:text-rose-700 font-extrabold text-[11px] rounded-xl transition';
      } else {
        btn.textContent = '★ 친구 추가';
        btn.className = 'py-2.5 bg-[#E2F4F0] hover:bg-neutral-200 text-[#0F3D38] font-extrabold text-[11px] rounded-xl transition';
      }
    }
    function toggleFriendFromModal() {
      if (!selectedPeerMember) return;
      const nick = selectedPeerMember.nickname;
      if (isFriend(nick)) {
        friendsList = friendsList.filter(f => f.nickname !== nick);
        showToast(`🗑️ '${nick}'님을 친구 목록에서 해제했습니다.`);
      } else {
        friendsList.push({
          nickname: nick,
          avatar: selectedPeerMember.avatar || '🙋🏻‍♂️',
          bio: selectedPeerMember.status_text || '',
          addedAt: new Date().toISOString()
        });
        showToast(`★ '${nick}'님을 내 친구 목록에 추가했습니다!`);
      }
      saveFriendsList();
      refreshPeerFriendButton();
      renderGroupMembers();
    }
    function openDmFromPeerModal() {
      if (!selectedPeerMember) return;
      const nick = selectedPeerMember.nickname;
      if (!isFriend(nick)) {
        friendsList.push({
          nickname: nick,
          avatar: selectedPeerMember.avatar || '🙋🏻‍♂️',
          bio: selectedPeerMember.status_text || '',
          addedAt: new Date().toISOString()
        });
        saveFriendsList();
        renderGroupMembers();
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
      document.getElementById('unread-dm-badge').classList.add('hidden');
      const displayCode = (!isInLobbyHome && currentGroup.code) ? currentGroup.code : (savedRooms[0]?.code || '앱 링크');
      document.getElementById('friends-modal-code').textContent = displayCode;
      backToFriendsDirectory();
      document.getElementById('friends-list-modal').classList.remove('hidden');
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
      const container = document.getElementById('friends-list-container');
      document.getElementById('friends-modal-count').textContent = `${friendsList.length}명`;
      if (friendsList.length === 0) {
        container.innerHTML = `
          <div class="text-center py-8 text-xs text-[#94908A] space-y-1">
            <p class="font-bold text-[#5F5C58]">아직 등록된 친구가 없습니다</p>
            <p>팀원 프로필을 누르거나 위 입력창에 닉네임을 입력해 친구를 추가하고 1:1 메시지를 보내보세요!</p>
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
      if (!sb || !currentMember.nickname || currentMember.nickname === '게스트') return;
      if (dmChannel) sb.removeChannel(dmChannel);
      dmChannel = sb.channel(`y40_dm_${currentMember.nickname}`);
      dmChannel
        .on('broadcast', { event: 'direct_msg' }, ({ payload }) => {
          if (!payload || payload.to !== currentMember.nickname) return;
          const sender = payload.from;
          if (!isFriend(sender)) {
            friendsList.push({
              nickname: sender,
              avatar: payload.avatar || '🙋🏻‍♂️',
              bio: '',
              addedAt: new Date().toISOString()
            });
            saveFriendsList();
          }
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
            document.getElementById('unread-dm-badge').classList.remove('hidden');
            showToast(`💬 ${sender}: ${payload.text}`);
          }
        })
        .subscribe();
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
      if (sb) {
        const targetCh = sb.channel(`y40_dm_${activeDmPartner}`);
        targetCh.subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            await targetCh.send({
              type: 'broadcast',
              event: 'direct_msg',
              payload: {
                from: myNick,
                to: activeDmPartner,
                avatar: getEncodedAvatarValue(),
                text,
                time: timeStr
              }
            });
            sb.removeChannel(targetCh);
          }
        });
      }
    }
    async function addFriendByNicknameInput() {
      const input = document.getElementById('direct-add-friend-input');
      const nick = input.value.trim();
      if (!nick) { showToast('추가할 친구 닉네임을 입력해 주세요!'); return; }
      if (nick === currentMember.nickname) { showToast('본인은 친구로 추가할 수 없습니다.'); return; }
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
      friendsList.push({
        nickname: nick,
        avatar: foundAvatar,
        bio: foundBio,
        addedAt: new Date().toISOString()
      });
      input.value = '';
      saveFriendsList();
      renderFriendsListModal();
      renderGroupMembers();
      showToast(`★ '${nick}'님이 친구 목록에 추가되었습니다!`);
    }
    function removeFriendByNickname(nick) {
      friendsList = friendsList.filter(f => f.nickname !== nick);
      saveFriendsList();
      renderFriendsListModal();
      renderGroupMembers();
      showToast(`🗑️ '${nick}'님을 친구 목록에서 삭제했습니다.`);
    }
