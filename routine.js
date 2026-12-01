// ================= 0. 나만의 루틴 직접 추가 / 수정 / 삭제 (무료 5개 vs PLUS 무제한) =================
    async function syncFixedRoutinesToSupabase() {
      persistFixedGroupState();
      upsertSavedRoom({
        code: currentGroup.code,
        name: currentGroup.name,
        id: currentGroup.id,
        routineMode: currentGroup.routineMode,
        hostNickname: currentGroup.hostNickname,
        fixedRoutines: currentGroup.fixedRoutines
      });
      if (sb && currentGroup.id) {
        await sb.from('groups').update({
          fixed_routines: currentGroup.fixedRoutines,
          routine_mode: currentGroup.routineMode,
          host_nickname: currentGroup.hostNickname
        }).eq('id', currentGroup.id);
      }
    }

    let selectedRoutineDays = [...ALL_WEEKDAYS];

    function renderRoutineDayButtons() {
      document.querySelectorAll('.routine-day-btn').forEach(btn => {
        const d = Number(btn.dataset.day);
        const active = selectedRoutineDays.includes(d);
        btn.className = active
          ? 'routine-day-btn py-1.5 rounded-lg text-[11px] font-extrabold bg-[#0F3D38] text-white transition'
          : 'routine-day-btn py-1.5 rounded-lg text-[11px] font-bold bg-[#F2FBF9] text-[#5F5C58] border border-black/[0.08] transition';
      });
    }

    function toggleRoutineDayBtn(btn) {
      const d = Number(btn.dataset.day);
      if (selectedRoutineDays.includes(d)) {
        if (selectedRoutineDays.length <= 1) {
          showToast('최소 1개 이상의 요일을 선택해야 합니다.');
          return;
        }
        selectedRoutineDays = selectedRoutineDays.filter(x => x !== d);
      } else {
        selectedRoutineDays.push(d);
      }
      renderRoutineDayButtons();
    }

    function setRoutineDaysPreset(preset) {
      if (preset === 'weekday') selectedRoutineDays = [1, 2, 3, 4, 5];
      else if (preset === 'weekend') selectedRoutineDays = [6, 0];
      else selectedRoutineDays = [...ALL_WEEKDAYS];
      renderRoutineDayButtons();
    }

    function openRoutineFormModal(editId = null) {
      const isFixedMode = isViewingFixedGroupRoom();
      if (isFixedMode && !isCurrentRoomHost()) {
        showToast('🔒 그룹 고정 방에서는 방장만 루틴을 추가·수정할 수 있습니다.');
        return;
      }
      const rawSourceList = isFixedMode ? (currentGroup.fixedRoutines || []) : routines;
      const maxLimit = getMaxRoutinesLimit();
      if (!editId && rawSourceList.length >= maxLimit) {
        openPlusUpsellModal(
          '무료 플랜은 하루 최대 5개까지 등록할 수 있어요',
          '영포티루틴 PLUS(월 1,900원)로 업그레이드하면 개수 제한 없이 무제한으로 루틴을 구성할 수 있습니다!'
        );
        return;
      }
      editingRoutineId = editId;
      const badge = document.getElementById('routine-form-badge');
      const titleInput = document.getElementById('routine-title-input');
      const timeInput = document.getElementById('routine-time-input');
      const emojiInput = document.getElementById('routine-emoji-input');
      if (editId) {
        const target = rawSourceList.find(r => String(r.id) === String(editId));
        if (!target) return;
        badge.textContent = isFixedMode ? '🔒 우리 방 고정 루틴 수정' : '✏️ 내 루틴 수정하기';
        const firstSpace = target.title.indexOf(' ');
        const possibleEmoji = firstSpace > 0 ? target.title.slice(0, firstSpace) : '';
        const hasOption = Array.from(emojiInput.options).some(opt => opt.value === possibleEmoji);
        if (hasOption) {
          emojiInput.value = possibleEmoji;
          titleInput.value = target.title.slice(firstSpace + 1);
        } else {
          emojiInput.value = '📚';
          titleInput.value = target.title;
        }
        timeInput.value = target.time || '09:00';
        selectedRoutineDays = Array.isArray(target.days) && target.days.length > 0 ? [...target.days] : [...ALL_WEEKDAYS];
      } else {
        badge.textContent = isFixedMode ? '🔒 우리 방 고정 루틴 추가' : '✨ 나만의 루틴 만들기';
        emojiInput.value = '📚';
        titleInput.value = '';
        timeInput.value = '09:00';
        selectedRoutineDays = [...ALL_WEEKDAYS];
      }
      renderRoutineDayButtons();
      document.getElementById('routine-form-modal').classList.remove('hidden');
      setTimeout(() => titleInput.focus(), 50);
    }

    function closeRoutineFormModal() {
      editingRoutineId = null;
      document.getElementById('routine-form-modal').classList.add('hidden');
    }

    async function saveCustomRoutine() {
      const emoji = document.getElementById('routine-emoji-input').value;
      const rawTitle = document.getElementById('routine-title-input').value.trim();
      const time = document.getElementById('routine-time-input').value || '09:00';
      const days = [...selectedRoutineDays];
      if (!rawTitle) {
        showToast('루틴 이름을 입력해 주세요!');
        return;
      }
      const fullTitle = `${emoji} ${rawTitle}`;
      const isFixedMode = isViewingFixedGroupRoom();
      if (isFixedMode) {
        if (!isCurrentRoomHost()) return;
        if (editingRoutineId) {
          const idx = currentGroup.fixedRoutines.findIndex(r => String(r.id) === String(editingRoutineId));
          if (idx !== -1) {
            currentGroup.fixedRoutines[idx] = { ...currentGroup.fixedRoutines[idx], title: fullTitle, time, days, type: 'check' };
          }
          showToast('🔒 고정 루틴이 수정되어 전 멤버에게 동기화됩니다.');
        } else {
          currentGroup.fixedRoutines.push({
            id: 'gr_' + Date.now(),
            title: fullTitle,
            time,
            days,
            type: 'check',
            streak: 1
          });
          showToast(`🔒 '${rawTitle}' 고정 루틴이 방 전체에 추가되었습니다!`);
        }
        closeRoutineFormModal();
        await syncFixedRoutinesToSupabase();
        renderTodayRoutines();
        return;
      }
      if (editingRoutineId) {
        const idx = routines.findIndex(r => String(r.id) === String(editingRoutineId));
        if (idx !== -1) {
          routines[idx] = { ...routines[idx], title: fullTitle, time, days, type: 'check' };
        }
        showToast('✏️ 루틴이 수정되었습니다.');
      } else {
        routines.push({
          id: Date.now() + Math.floor(Math.random() * 1000),
          title: fullTitle,
          time,
          days,
          type: 'check',
          completed: false,
          restProtected: false,
          completedDate: null,
          streak: 1
        });
        showToast(`✅ '${rawTitle}' (${formatRoutineDaysBadge(days)}) 루틴이 추가되었습니다!`);
      }
      localStorage.setItem('y40_routines', JSON.stringify(routines));
      if (typeof saveAccountToLocalRegistry === 'function') {
        saveAccountToLocalRegistry();
      }
      closeRoutineFormModal();
      renderTodayRoutines();
    }

    async function deleteCustomRoutine(id, fallbackIndex = -1) {
  if (isViewingFixedGroupRoom()) {
    if (!isCurrentRoomHost()) {
      showToast('🔒 방장만 고정 루틴을 삭제할 수 있습니다.');
      return;
    }
    currentGroup.fixedRoutines = (currentGroup.fixedRoutines || []).filter(
      (r, idx) => String(r.id) !== String(id) && idx !== fallbackIndex
    );
    await syncFixedRoutinesToSupabase();
    renderTodayRoutines();
    showToast('🗑️ 고정 루틴이 삭제되었습니다.');
    return;
  }

  const targetIdStr = String(id ?? '').trim();
  const beforeLen = routines.length;

  // 1차: ID 일치 항목 제거
  let filtered = routines.filter(r => String(r.id ?? '').trim() !== targetIdStr);

  // 2차: ID로 지워지지 않았을 경우 화면상의 인덱스(fallbackIndex)로 강제 제거
  if (filtered.length === beforeLen && fallbackIndex >= 0) {
    const activeList = getActiveRoutinesList();
    const targetObj = activeList[fallbackIndex];
    if (targetObj) {
      filtered = routines.filter(r => r !== targetObj);
    }
  }

  routines = filtered;
  localStorage.setItem('y40_routines', JSON.stringify(routines));

  // 로그인 상태라면 Supabase dc_users 테이블에도 삭제된 배열 즉시 반영
  if (typeof saveAccountToLocalRegistry === 'function') {
    saveAccountToLocalRegistry();
  }
  if (typeof sb !== 'undefined' && sb && currentMember?.nickname && currentMember?.password) {
    await sb.from('dc_users')
      .update({ routines: routines, updated_at: new Date().toISOString() })
      .eq('nickname', currentMember.nickname);
  }

  renderTodayRoutines();
  showToast('🗑️ 루틴이 삭제되었습니다.');
}

    // ================= 3. 루틴 & 멤버 렌더링 =================
    function calcMyProgress() {
      const activeList = getActiveRoutinesList();
      const total = activeList.length;
      const done = activeList.filter(r => r.completed).length;
      const pct = total === 0 ? 0 : Math.round((done / total) * 100);
      return { pct, done, total };
    }

    function updateGroupSplitDashboard(myPct, myDone, myTotal) {
      const splitMyCount = document.getElementById('split-my-count');
      const splitMyPct = document.getElementById('split-my-pct');
      const splitMyStatus = document.getElementById('split-my-status');
      const splitMyBar = document.getElementById('split-my-bar');
      if (splitMyCount) splitMyCount.textContent = `${myDone}/${myTotal}개`;
      if (splitMyPct) splitMyPct.textContent = `${myPct}%`;
      if (splitMyStatus) {
        splitMyStatus.textContent = myTotal === 0 ? '루틴 없음' : myPct === 100 ? '🎯 100% 완주' : myPct > 0 ? '실천 중' : '시작 전';
      }
      if (splitMyBar) splitMyBar.style.width = `${myPct}%`;
      const effectiveMembers = membersList.length > 0
        ? membersList.map(m => {
            const isMe = m.id === currentMember.id || m.nickname === currentMember.nickname;
            return isMe ? { ...m, progress: myPct } : { ...m, progress: Number(m.progress) || 0 };
          })
        : [{ nickname: currentMember.nickname || '나', progress: myPct }];
      const memberCount = effectiveMembers.length;
      const finishers = effectiveMembers.filter(m => (Number(m.progress) || 0) >= 100).length;
      const groupAvgPct = memberCount === 0
        ? myPct
        : Math.round(effectiveMembers.reduce((acc, m) => acc + (Number(m.progress) || 0), 0) / memberCount);
      const splitGroupFinishers = document.getElementById('split-group-finishers');
      const splitGroupPct = document.getElementById('split-group-pct');
      const splitGroupStatus = document.getElementById('split-group-status');
      const splitGroupBar = document.getElementById('split-group-bar');
      if (splitGroupFinishers) splitGroupFinishers.textContent = `완주 ${finishers}/${memberCount}명`;
      if (splitGroupPct) splitGroupPct.textContent = `${groupAvgPct}%`;
      if (splitGroupStatus) {
        splitGroupStatus.textContent = groupAvgPct === 100 ? '🔥 전원 완주' : `${memberCount}명 참여`;
      }
      if (splitGroupBar) splitGroupBar.style.width = `${groupAvgPct}%`;
      const groupAvgLabel = document.getElementById('group-avg-label');
      const groupAvgBar = document.getElementById('group-avg-bar');
      if (groupAvgLabel) groupAvgLabel.textContent = `${groupAvgPct}% (완주 ${finishers}/${memberCount}명)`;
      if (groupAvgBar) groupAvgBar.style.width = `${groupAvgPct}%`;
      if (!isInLobbyHome && currentGroup.code) {
        const today = getTodayStr();
        groupDailyHistory[today] = {
          pct: groupAvgPct,
          finishers,
          memberCount,
          roomCode: currentGroup.code
        };
        localStorage.setItem('y40_group_daily_history', JSON.stringify(groupDailyHistory));
      }
    }

    function recordTodayProgressSnapshot() {
      const today = getTodayStr();
      const todayRoutines = Array.isArray(routines) ? routines.filter(isRoutineActiveToday) : [];
      const personalTotal = todayRoutines.length;
      const personalDone = todayRoutines.filter(r => r.completed && r.completedDate === today).length;
      if (personalTotal === 0) {
        delete dailyHistory[today];
      } else {
        const personalPct = Math.min(100, Math.round((personalDone / personalTotal) * 100));
        dailyHistory[today] = {
          done: personalDone,
          total: personalTotal,
          pct: personalPct
        };
      }
      localStorage.setItem('y40_daily_history', JSON.stringify(dailyHistory));
      if (!isInLobbyHome && currentGroup.code) {
        const { pct: myActivePct } = calcMyProgress();
        const effectiveMembers = membersList.length > 0
          ? membersList.map(m => (m.id === currentMember.id || m.nickname === currentMember.nickname) ? { ...m, progress: myActivePct } : m)
          : [{ nickname: currentMember.nickname || '나', progress: myActivePct }];
        const memberCount = effectiveMembers.length;
        const finishers = effectiveMembers.filter(m => (Number(m.progress) || 0) >= 100).length;
        const groupAvgPct = memberCount === 0
          ? myActivePct
          : Math.round(effectiveMembers.reduce((acc, m) => acc + (Number(m.progress) || 0), 0) / memberCount);
        groupDailyHistory[today] = {
          pct: groupAvgPct,
          finishers,
          memberCount,
          roomCode: currentGroup.code
        };
        localStorage.setItem('y40_group_daily_history', JSON.stringify(groupDailyHistory));
      }
      updateBullseyeStreakBadge();
      if (typeof saveAccountToLocalRegistry === 'function') {
        saveAccountToLocalRegistry();
      }
    }

    function renderTodayRoutines() {
      const container = document.getElementById('my-routines-list');
      container.innerHTML = '';

      // id가 누락되거나 중복된 루틴이 있으면 고유 id 자동 부여
      let hasFixedIds = false;
      const seenIds = new Set();
      if (Array.isArray(routines)) {
        routines.forEach((item, i) => {
          if (item.id === undefined || item.id === null || item.id === '' || seenIds.has(String(item.id))) {
            item.id = Date.now() + i + Math.floor(Math.random() * 1000);
            hasFixedIds = true;
          }
          seenIds.add(String(item.id));
        });
        if (hasFixedIds) {
          localStorage.setItem('y40_routines', JSON.stringify(routines));
        }
      }

      const activeList = getActiveRoutinesList();
      const isFixedMode = isViewingFixedGroupRoom();
      const canEditItem = !isFixedMode || isCurrentRoomHost();
      document.getElementById('coupon-count-text').textContent = restCoupons;
      document.getElementById('routine-count-pill').textContent = isPlusMember
        ? `${activeList.length}개 · 무제한`
        : `${activeList.length}/5개`;
      if (activeList.length === 0) {
        container.innerHTML = `
          <div class="text-center py-7 bg-white rounded-2xl border border-dashed border-black/15 space-y-1">
            <p class="text-xs font-extrabold text-[#5F5C58]">${isFixedMode && !canEditItem ? '방장이 아직 고정 루틴을 등록하지 않았습니다' : '등록된 루틴이 없습니다'}</p>
            <p class="text-[11px] text-[#94908A]">${isFixedMode && !canEditItem ? '방장이 공통 루틴을 추가하면 자동으로 화면에 나타납니다.' : '우측 상단 "+ 루틴 추가" 버튼을 눌러 시작해 보세요!'}</p>
          </div>
        `;
      }
      activeList.forEach((r, idx) => {
        const resolvedId = (r.id !== undefined && r.id !== null && r.id !== '') ? String(r.id) : `idx_${idx}`;
        const safeIdArg = `'${escapeHtml(resolvedId)}'`;
        const card = document.createElement('div');
        card.className = `p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-2 ${
          r.completed ? 'bg-[#E2F4F0]/80 border-black/[0.05] opacity-75' : 'surface-card'
        }`;
        let actionHtml = '';
        if (r.restProtected) {
          actionHtml = `<span class="text-[11px] font-extrabold bg-[#0F3D38] text-white px-2.5 py-1.5 rounded-xl">🌴 오늘 휴식 완료</span>`;
        } else if (r.completed) {
          const doneLabel = r.verifyMethod === 'photo' ? '📸 사진인증됨' : '☑️ 인증완료';
          actionHtml = `<button onclick="toggleCheckRoutine(${safeIdArg})" class="flex items-center gap-1 bg-[#0F3D38] text-white text-xs font-bold px-3 py-1.5 rounded-xl active:scale-95 transition">${doneLabel}</button>`;
        } else {
          actionHtml = `<button onclick="toggleCheckRoutine(${safeIdArg})" class="flex items-center gap-1 bg-[#F2FBF9] hover:bg-[#0F3D38] hover:text-white text-[#0F3D38] border border-black/[0.12] text-xs font-extrabold px-3.5 py-1.5 rounded-xl active:scale-95 transition">인증</button>`;
        }
        const editDeleteBtns = canEditItem
  ? `<button type="button" onclick="event.stopPropagation(); openRoutineFormModal(${safeIdArg})" class="text-[#94908A] hover:text-[#0F3D38] ml-1 p-1.5 [&>svg]:pointer-events-none" title="수정"><i data-lucide="pencil" class="w-3.5 h-3.5"></i></button>
     <button type="button" onclick="event.stopPropagation(); deleteCustomRoutine(${safeIdArg}, ${idx})" class="text-[#94908A] hover:text-rose-500 p-1.5 [&>svg]:pointer-events-none" title="삭제"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>`
  : `<span class="text-[10px] font-bold text-[#94908A]">· 방장고정</span>`;
        card.innerHTML = `
          <div class="flex items-center gap-3 min-w-0 flex-1">
            <button onclick="toggleCheckRoutine(${safeIdArg})" class="w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition ${r.completed ? 'bg-[#10B981] text-white' : 'border-2 border-neutral-300 hover:border-[#0F3D38]'}">
              ${r.completed ? '<i data-lucide="check" class="w-3.5 h-3.5 stroke-[2.5]"></i>' : ''}
            </button>
            <div class="min-w-0 flex-1">
              <p class="text-[13px] font-extrabold truncate ${r.completed ? 'line-through text-[#94908A]' : 'text-[#0F3D38]'}">${escapeHtml(r.title)}</p>
              <div class="flex items-center gap-1.5 mt-1 text-[11px] text-[#94908A] tabular-nums flex-wrap">
                <span>${escapeHtml(r.time)}</span>
                <span>·</span>
                <span class="text-[#0F3D38] font-bold bg-[#E2F4F0] px-1.5 py-0.2 rounded text-[10px]">${formatRoutineDaysBadge(r.days)}</span>
                <span>·</span>
                <span class="text-[#10B981] font-bold">🔥 ${r.streak || 1}일</span>
                ${editDeleteBtns}
              </div>
            </div>
          </div>
          <div class="shrink-0">${actionHtml}</div>
        `;
        container.appendChild(card);
      });
      const { pct, done, total } = calcMyProgress();
      const prevPct = Number(document.getElementById('my-progress-bar')?.dataset.prevPct || 0);
      document.getElementById('my-progress-label').textContent = `${pct}% (${done}/${total})`;
      const barEl = document.getElementById('my-progress-bar');
      barEl.style.width = `${pct}%`;
      barEl.dataset.prevPct = String(pct);
      const cheerEl = document.getElementById('my-progress-cheer-msg');
      if (cheerEl) {
        if (total === 0) cheerEl.textContent = '🎯 첫 루틴을 등록해 과녁을 세워보세요!';
        else if (pct === 0) cheerEl.textContent = '🏹 첫 화살을 쏠 준비 완료!';
        else if (pct < 50) cheerEl.textContent = '🌱 산뜻한 출발! 리듬을 탔어요';
        else if (pct < 100) cheerEl.textContent = '🔥 과녁 정중앙까지 얼마 안 남았어요!';
        else cheerEl.textContent = '🎯 BULLSEYE! 오늘 목표 100% 명중!';
      }
      if (pct > prevPct && pct > 0) {
        triggerTargetCelebration(pct === 100);
      }
      if (!isInLobbyHome) {
        const myIdx = membersList.findIndex(m => m.id === currentMember.id || m.nickname === currentMember.nickname);
        const bioPrefix = currentMember.bio ? `💬 ${currentMember.bio} · ` : '';
        const statusText = `${bioPrefix}${done}/${total} 루틴 완료`;
        if (myIdx >= 0) {
          membersList[myIdx].progress = pct;
          membersList[myIdx].status_text = statusText;
        } else {
          membersList.unshift({
            id: currentMember.id || 'local-me',
            nickname: currentMember.nickname || '게스트',
            avatar: getEncodedAvatarValue(),
            progress: pct,
            status_text: statusText
          });
        }
        updateGroupSplitDashboard(pct, done, total);
        renderGroupMembers();
      }
      recordTodayProgressSnapshot();
      renderReportAndDiary();
      if (!isInLobbyHome) {
        syncMyMemberRecord();
      }
      lucide.createIcons();
    }

    function renderGroupMembers() {
      const container = document.getElementById('group-members-list');
      const maxCap = getMaxRoomCapacity();
      const capBadge = document.getElementById('group-member-count-badge');
      if (capBadge) {
        capBadge.textContent = (isPlusMember || currentGroup?.isPlus)
          ? `${membersList.length}/${maxCap}명 (PLUS)`
          : `${membersList.length}/${maxCap}명`;
      }
      container.innerHTML = '';
      const { pct: myCurPct, done: myCurDone, total: myCurTotal } = calcMyProgress();
      const syncedMembers = membersList.map(m => {
        const isMe = m.id === currentMember.id || m.nickname === currentMember.nickname;
        return isMe ? { ...m, progress: myCurPct } : { ...m, progress: Number(m.progress) || 0 };
      });
      const finishersCount = syncedMembers.filter(m => m.progress >= 100).length;
      const avgPct = syncedMembers.length === 0
        ? 0
        : Math.round(syncedMembers.reduce((acc, m) => acc + m.progress, 0) / syncedMembers.length);
      document.getElementById('group-avg-label').textContent = `${avgPct}% (완주 ${finishersCount}/${syncedMembers.length}명)`;
      document.getElementById('group-avg-bar').style.width = `${avgPct}%`;
      if (!isInLobbyHome) {
        updateGroupSplitDashboard(myCurPct, myCurDone, myCurTotal);
      }
      const amIHost = isCurrentRoomHost();
      const hostNick = (currentGroup.hostNickname || '').trim();
      syncedMembers.forEach(m => {
        const isMe = m.id === currentMember.id || m.nickname === currentMember.nickname;
        const isMemberHost = hostNick && (m.nickname || '').trim() === hostNick;
        const isHigh = m.progress >= 67;
        const hostBadge = isMemberHost ? '<span class="text-[9px] font-extrabold bg-[#0F3D38] text-[#10B981] px-1.5 py-0.2 rounded shrink-0">👑 방장</span>' : '';
        const friendMark = !isMe && isFriend(m.nickname) ? '<span class="text-[10px] font-extrabold text-[#10B981]">★친구</span>' : '';
        const kickBtnHtml = (amIHost && !isMe)
          ? `<button onclick="kickMemberFromRoom('${escapeHtml(m.id)}', '${escapeHtml(m.nickname)}')" class="w-7 h-7 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-xs font-extrabold rounded-xl flex items-center justify-center transition" title="방장 권한으로 내보내기 및 재입장 차단">✕</button>`
          : '';
        const card = document.createElement('div');
        card.id = `peer-card-${m.id}`;
        card.className = `p-3 rounded-xl border space-y-2 transition ${isMe ? 'bg-white border-[#0F3D38]/20 shadow-2xs' : 'bg-[#F2FBF9] border-black/[0.05]'}`;
        card.innerHTML = `
          <div class="flex items-center justify-between gap-2">
            <div onclick="openPeerProfileModal('${escapeHtml(m.id)}')" class="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer group">
              ${renderAvatarBadgeHtml(m.avatar, 'w-8 h-8 text-base')}
              <div class="min-w-0">
                <div class="flex items-center gap-1 flex-wrap">
                  <span class="text-xs font-extrabold text-[#0F3D38] group-hover:text-[#10B981] truncate transition">${escapeHtml(m.nickname)} ${isMe ? '(나)' : ''}</span>
                  ${hostBadge}
                  ${friendMark}
                  <span class="text-[10px] font-bold px-1.5 py-0.2 rounded shrink-0 tabular-nums ${isMe ? 'bg-[#0F3D38] text-white' : 'bg-black/[0.06] text-[#5F5C58]'}">${m.progress}%</span>
                </div>
                <p class="text-[11px] text-[#5F5C58] truncate">${escapeHtml(m.status_text || '')}</p>
              </div>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              ${isMe
                ? `<button onclick="openProfileModal()" class="text-[11px] font-bold text-[#0F3D38] hover:bg-neutral-100 bg-white px-2.5 py-1 rounded-lg border border-black/[0.1] transition">프로필 수정</button>`
                : (isHigh
                  ? `<button onclick="triggerPeerAction('${m.id}', '${escapeHtml(m.nickname)}', 'cheer')" class="px-2.5 py-1.5 accent-soft-bg text-[11px] font-extrabold rounded-xl transition">👏 응원</button>`
                  : `<button onclick="triggerPeerAction('${m.id}', '${escapeHtml(m.nickname)}', 'poke')" class="px-2.5 py-1.5 bg-white border border-black/[0.1] text-[#0F3D38] text-[11px] font-extrabold rounded-xl transition">👉 찌르기</button>`) + kickBtnHtml
              }
            </div>
          </div>
          <div class="w-full h-1.5 bg-black/[0.07] rounded-full overflow-hidden">
            <div class="h-full ${m.progress === 100 ? 'bg-[#10B981]' : 'bg-[#0F3D38]'} rounded-full transition-all duration-500" style="width: ${m.progress}%;"></div>
          </div>
        `;
        container.appendChild(card);
      });
      if (!isPlusMember && !currentGroup?.isPlus && membersList.length >= 3) {
        const upsellBox = document.createElement('div');
        upsellBox.className = 'p-3 rounded-xl bg-[#10B981]/[0.08] border border-[#10B981]/25 flex items-center justify-between gap-2';
        upsellBox.innerHTML = `
          <div class="min-w-0">
            <p class="text-[11px] font-extrabold text-[#10B981]">무료 방 정원(3명)이 모두 찼습니다</p>
            <p class="text-[10px] text-[#5F5C58]">PLUS 업그레이드 시 최대 6명까지 함께할 수 있어요!</p>
          </div>
          <button onclick="openPlusUpsellModal('소그룹 방 정원 3명 → 6명 확장', '월 1,900원 PLUS 멤버십으로 업그레이드하면 소그룹 방 인원 제한이 6명으로 즉시 확장됩니다.')" class="accent-btn px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold shrink-0">6명 확장</button>
        `;
        container.appendChild(upsellBox);
      }
    }

    function renderLiveFeeds() {
      const list = document.getElementById('live-feed-list');
      list.innerHTML = '';
      liveFeeds.filter(isFeedVisibleToMe).forEach(f => {
        const item = document.createElement('div');
        item.className = `p-2.5 rounded-xl text-xs space-y-1.5 ${f.isPrivate ? 'bg-[#0F3D38] text-white' : 'bg-[#F2FBF9] border border-black/[0.05] text-[#0F3D38]'}`;
        item.innerHTML = `
          <div class="flex items-start justify-between gap-2">
            <div class="leading-snug">
              ${f.isPrivate ? '<span class="inline-block text-[10px] font-extrabold bg-[#10B981] text-white px-1.5 py-0.2 rounded mr-1">🔒 나만 보기</span>' : ''}
              <strong onclick="openPeerProfileModal('${escapeHtml(f.author)}')" class="font-extrabold hover:text-[#10B981] cursor-pointer">${escapeHtml(f.author)}</strong> · ${escapeHtml(f.text)}
            </div>
            <span class="text-[10px] ${f.isPrivate ? 'text-neutral-400' : 'text-[#94908A]'} shrink-0 tabular-nums">${escapeHtml(f.time)}</span>
          </div>
          ${f.photoUrl ? `<img src="${escapeHtml(f.photoUrl)}" class="w-full h-36 object-cover rounded-lg border border-black/[0.08]" />` : ''}
        `;
        list.appendChild(item);
      });
    }

    async function pushFeedToBackend(feedObj) {
      if (isInLobbyHome) return;
      const isPriv = Boolean(feedObj.isPrivate);
      const newFeedItem = {
        ...feedObj,
        isPrivate: isPriv,
        id: Date.now(),
        time: new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })
      };
      liveFeeds.unshift(newFeedItem);
      renderLiveFeeds();

      if (sb && currentGroup.id) {
        const { error } = await sb.from('feeds').insert([{
          group_id: currentGroup.id,
          author_name: feedObj.author,
          content: feedObj.text,
          photo_url: feedObj.photoUrl || null,
          is_private: isPriv
        }]);
        if (error) {
          console.error('피드 저장 오류:', error);
          showToast('⚠️ DB 저장 오류: ' + error.message);
        }
      }
    }

    // ================= 4. 루틴 인증(사진 / 체크) & 상호작용 =================
    let verifyingRoutineId = null;
    let verifyingPhotoFile = null;
    let verifyingPhotoPreviewUrl = '';

    function setFixedGroupRoutineStatus(routineId, statusObj) {
      const today = getTodayStr();
      if (!groupMemberChecks[currentGroup.code]) groupMemberChecks[currentGroup.code] = {};
      if (!groupMemberChecks[currentGroup.code][today]) groupMemberChecks[currentGroup.code][today] = {};
      groupMemberChecks[currentGroup.code][today][String(routineId)] = statusObj;
      persistFixedGroupState();
    }

    function toggleCheckRoutine(id) {
      const activeList = getActiveRoutinesList();
      const target = activeList.find(r => String(r.id) === String(id));
      if (!target) return;
      if (target.restProtected) { showToast('🎫 쉬는 날 쿠폰이 적용된 루틴입니다.'); return; }
      if (target.completed) {
        if (isViewingFixedGroupRoom()) {
          setFixedGroupRoutineStatus(id, {
            completed: false,
            restProtected: false,
            verifyMethod: null,
            streak: Math.max(1, (target.streak || 1) - 1)
          });
        } else {
          const realTarget = routines.find(r => String(r.id) === String(id));
          if (realTarget) {
            realTarget.completed = false;
            realTarget.completedDate = null;
            realTarget.verifyMethod = null;
            if (realTarget.streak > 1) realTarget.streak -= 1;
            localStorage.setItem('y40_routines', JSON.stringify(routines));
          }
        }
        renderTodayRoutines();
        showToast(`↩️ '${target.title}' 인증이 취소되었습니다.`);
        return;
      }
      openRoutineVerifyModal(target);
    }

    function openRoutineVerifyModal(routineObj) {
      verifyingRoutineId = routineObj.id;
      verifyingPhotoFile = null;
      verifyingPhotoPreviewUrl = '';
      document.getElementById('verify-modal-routine-title').textContent = routineObj.title;
      document.getElementById('verify-photo-memo-input').value = '';
      document.getElementById('routine-verify-photo-input').value = '';
      document.getElementById('verify-choice-buttons').classList.remove('hidden');
      document.getElementById('verify-photo-preview-box').classList.add('hidden');
      document.getElementById('routine-verify-modal').classList.remove('hidden');
      lucide.createIcons();
    }

    function closeRoutineVerifyModal() {
      verifyingRoutineId = null;
      verifyingPhotoFile = null;
      verifyingPhotoPreviewUrl = '';
      document.getElementById('routine-verify-modal').classList.add('hidden');
    }

    function triggerRoutinePhotoPicker() {
      document.getElementById('routine-verify-photo-input').click();
    }

    function resetRoutineVerifyPhotoStep() {
      verifyingPhotoFile = null;
      verifyingPhotoPreviewUrl = '';
      document.getElementById('routine-verify-photo-input').value = '';
      document.getElementById('verify-photo-preview-box').classList.add('hidden');
      document.getElementById('verify-choice-buttons').classList.remove('hidden');
    }

    function handleRoutineVerifyPhotoSelect(event) {
      const file = event.target.files[0];
      if (!file) return;
      verifyingPhotoFile = file;
      verifyingPhotoPreviewUrl = URL.createObjectURL(file);
      document.getElementById('verify-photo-preview-img').src = verifyingPhotoPreviewUrl;
      document.getElementById('verify-choice-buttons').classList.add('hidden');
      document.getElementById('verify-photo-preview-box').classList.remove('hidden');
    }

    async function confirmCheckOnlyVerification() {
      const activeList = getActiveRoutinesList();
      const target = activeList.find(r => String(r.id) === String(verifyingRoutineId));
      if (!target) return;
      if (isViewingFixedGroupRoom()) {
        setFixedGroupRoutineStatus(target.id, {
          completed: true,
          restProtected: false,
          verifyMethod: 'check',
          streak: (target.streak || 1) + 1
        });
      } else {
        const realTarget = routines.find(r => String(r.id) === String(verifyingRoutineId));
        if (realTarget) {
          realTarget.completed = true;
          realTarget.completedDate = getTodayStr();
          realTarget.verifyMethod = 'check';
          realTarget.streak += 1;
          localStorage.setItem('y40_routines', JSON.stringify(routines));
        }
      }
      if (navigator.vibrate) navigator.vibrate(12);
      closeRoutineVerifyModal();
      renderTodayRoutines();
      await pushFeedToBackend({ author: currentMember.nickname, text: `[${target.title}] 체크 인증 완료! ☑️`, isPrivate: false });
      showToast(`☑️ '${target.title}' 체크 인증 완료!`);
    }

    async function submitPhotoVerification() {
      const activeList = getActiveRoutinesList();
      const target = activeList.find(r => String(r.id) === String(verifyingRoutineId));
      if (!target || !verifyingPhotoFile) return;
      const btn = document.getElementById('submit-photo-verify-btn');
      btn.textContent = '사진 압축 및 업로드 중...';
      btn.disabled = true;
      let finalPhotoUrl = null;
      try {
        if (typeof compressImageFile === 'function') {
          const { blob, dataUrl } = await compress