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

let isTimeSelectsInitialized = false;
function init24HourTimeSelects() {
  if (isTimeSelectsInitialized) return;
  const sH = document.getElementById('routine-start-hour');
  const sM = document.getElementById('routine-start-min');
  const eH = document.getElementById('routine-end-hour');
  const eM = document.getElementById('routine-end-min');
  if (!sH || !sM || !eH || !eM) return;

  const hourOpts = Array.from({ length: 24 }, (_, i) => {
    const v = String(i).padStart(2, '0');
    return `<option value="${v}">${v}시</option>`;
  }).join('');
  const minOpts = Array.from({ length: 12 }, (_, i) => {
    const v = String(i * 5).padStart(2, '0');
    return `<option value="${v}">${v}분</option>`;
  }).join('');

  sH.innerHTML = hourOpts;
  sM.innerHTML = minOpts;
  eH.innerHTML = `<option value="">--</option>` + hourOpts;
  eM.innerHTML = `<option value="">--</option>` + minOpts;

  sH.addEventListener('change', () => {
    if (eH.value !== '' && eM.value === '') eM.value = sM.value;
  });
  eH.addEventListener('change', () => {
    if (eH.value === '') eM.value = '';
    else if (eM.value === '') eM.value = '00';
  });
  eM.addEventListener('change', () => {
    if (eM.value === '') eH.value = '';
    else if (eH.value === '') eH.value = sH.value;
  });

  isTimeSelectsInitialized = true;
}

function ensureOptionValue(selectEl, val) {
  if (!selectEl || !val) return;
  const exists = Array.from(selectEl.options).some(o => o.value === val);
  if (!exists) {
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = val;
    selectEl.appendChild(opt);
  }
  selectEl.value = val;
}

function openRoutineFormModal(editId = null) {
  init24HourTimeSelects();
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
      '영포티루틴 PLUS(월 7,900원 · 6명이 함께 내면 1인 월 1,317원)로 업그레이드하면 개수 제한 없이 무제한으로 루틴을 구성할 수 있습니다!'
    );
    return;
  }
  editingRoutineId = editId;
  const badge = document.getElementById('routine-form-badge');
  const titleInput = document.getElementById('routine-title-input');
  const emojiInput = document.getElementById('routine-emoji-input');
  const sH = document.getElementById('routine-start-hour');
  const sM = document.getElementById('routine-start-min');
  const eH = document.getElementById('routine-end-hour');
  const eM = document.getElementById('routine-end-min');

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
    const parsed = parseRoutineTimeRange(target.time || '09:00');
    ensureOptionValue(sH, parsed.startHour);
    ensureOptionValue(sM, parsed.startMin);
    if (parsed.endHour && parsed.endMin) {
      ensureOptionValue(eH, parsed.endHour);
      ensureOptionValue(eM, parsed.endMin);
    } else {
      eH.value = '';
      eM.value = '';
    }
    selectedRoutineDays = Array.isArray(target.days) && target.days.length > 0 ? [...target.days] : [...ALL_WEEKDAYS];
  } else {
    badge.textContent = isFixedMode ? '🔒 우리 방 고정 루틴 추가' : '✨ 나만의 루틴 만들기';
    emojiInput.value = '📚';
    titleInput.value = '';
    sH.value = '09';
    sM.value = '00';
    eH.value = '10';
    eM.value = '00';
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
  const sH = document.getElementById('routine-start-hour').value || '09';
  const sM = document.getElementById('routine-start-min').value || '00';
  const eH = document.getElementById('routine-end-hour').value;
  const eM = document.getElementById('routine-end-min').value;
  const startStr = `${sH}:${sM}`;
  const time = (eH !== '' && eM !== '') ? `${startStr} ~ ${eH}:${eM}` : startStr;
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
      showToast('🔒 고정 루틴이 수정되어 시간순으로 정렬되었습니다.');
    } else {
      currentGroup.fixedRoutines.push({
        id: 'gr_' + Date.now(),
        title: fullTitle,
        time,
        days,
        type: 'check',
        streak: 1
      });
      showToast(`🔒 '${rawTitle}' (${time}) 루틴이 시간순으로 추가되었습니다!`);
    }
    currentGroup.fixedRoutines = sortRoutinesByTime(currentGroup.fixedRoutines);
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
    showToast('✏️ 루틴이 수정되어 시간순으로 정렬되었습니다.');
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
    showToast(`✅ '${rawTitle}' (${time} · ${formatRoutineDaysBadge(days)}) 시간순으로 추가되었습니다!`);
  }
  routines = sortRoutinesByTime(routines);
  localStorage.setItem('y40_routines', JSON.stringify(routines));
  if (typeof saveAccountToLocalRegistry === 'function') {
    saveAccountToLocalRegistry();
  }
  closeRoutineFormModal();
  renderTodayRoutines();
}

let pendingDeleteRoutineTarget = null;

function openDeleteRoutineConfirmModal(id, fallbackIndex = -1, event = null) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  if (isViewingFixedGroupRoom() && !isCurrentRoomHost()) {
    showToast('🔒 방장만 고정 루틴을 삭제할 수 있습니다.');
    return;
  }
  const activeList = getActiveRoutinesList();
  const targetObj = activeList.find(r => String(r.id) === String(id)) || (fallbackIndex >= 0 ? activeList[fallbackIndex] : null);
  pendingDeleteRoutineTarget = { id, fallbackIndex };
  const nameEl = document.getElementById('delete-routine-target-name');
  if (nameEl) {
    nameEl.textContent = targetObj ? targetObj.title : '선택한 루틴';
  }
  const modal = document.getElementById('delete-routine-confirm-modal');
  if (modal) {
    modal.classList.remove('hidden');
  }
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function closeDeleteRoutineConfirmModal() {
  pendingDeleteRoutineTarget = null;
  const modal = document.getElementById('delete-routine-confirm-modal');
  if (modal) {
    modal.classList.add('hidden');
  }
}

async function confirmDeleteRoutineAction() {
  if (!pendingDeleteRoutineTarget) return;
  const { id, fallbackIndex } = pendingDeleteRoutineTarget;
  closeDeleteRoutineConfirmModal();
  await deleteCustomRoutine(id, fallbackIndex);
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

  let filtered = routines.filter(r => String(r.id ?? '').trim() !== targetIdStr);

  if (filtered.length === beforeLen && fallbackIndex >= 0) {
    const activeList = getActiveRoutinesList();
    const targetObj = activeList[fallbackIndex];
    if (targetObj) {
      filtered = routines.filter(r => r !== targetObj);
    }
  }

  routines = filtered;
  localStorage.setItem('y40_routines', JSON.stringify(routines));

  if (typeof saveAccountToLocalRegistry === 'function') {
    saveAccountToLocalRegistry();
  }
  if (typeof sb !== 'undefined' && sb && currentMember?.nickname && currentMember?.password) {
    try {
      await sb.from('dc_users')
        .update({ routines: routines, updated_at: new Date().toISOString() })
        .eq('nickname', currentMember.nickname);
    } catch (e) {}
  }

  renderTodayRoutines();
  showToast('🗑️ 루틴이 삭제되었습니다.');
}

// ================= 3. 루틴 & 멤버 렌더링 =================
window.memberRoutinesCache = window.memberRoutinesCache || {};

function toLocalDateStr(isoOrDateStr) {
  if (!isoOrDateStr) return '';
  const str = String(isoOrDateStr).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return str.slice(0, 10);
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getMemberTodayState(m, myCurPct) {
  const isMe = (m.id && m.id === currentMember.id) || (m.nickname && m.nickname === currentMember.nickname);
  if (isMe) {
    const { pct, done, total } = calcMyProgress();
    const bioPrefix = currentMember.bio ? `💬 ${currentMember.bio} · ` : '';
    return {
      progress: Math.min(100, Math.max(0, Number(myCurPct ?? pct) || 0)),
      statusText: `${bioPrefix}${done}/${total} 루틴 완료`
    };
  }

  const today = getTodayStr();
  const rawDate = m.updated_date || m.updated_at;
  const isStaleDay = rawDate ? (toLocalDateStr(rawDate) !== today) : false;

  if (isStaleDay) {
    const cleanStatus = String(m.status_text || '').replace(/(\d+)\s*\/\s*(\d+)/, '0/$2');
    return {
      progress: 0,
      statusText: cleanStatus || '0/0 루틴 완료'
    };
  }

  const cachedSnap = (window.memberRoutinesCache && window.memberRoutinesCache[m.nickname]) || m.routines_snapshot;
  if (Array.isArray(cachedSnap) && cachedSnap.length > 0) {
    const doneCnt = cachedSnap.filter(r => Boolean(r.completed)).length;
    const pct = Math.round((doneCnt / cachedSnap.length) * 100);
    const bioPart = String(m.status_text || '').includes('·') ? String(m.status_text).split('·')[0].trim() + ' · ' : '';
    return {
      progress: pct,
      statusText: `${bioPart}${doneCnt}/${cachedSnap.length} 루틴 완료`
    };
  }

  const numProg = Number(m.progress);
  const match = String(m.status_text || '').match(/(\d+)\s*\/\s*(\d+)/);
  let parsedPct = 0;
  if (Number(m.total_count) > 0) {
    parsedPct = Math.round(((Number(m.completed_count) || 0) / Number(m.total_count)) * 100);
  } else if (match) {
    const done = Number(match[1]);
    const total = Number(match[2]);
    if (total > 0) parsedPct = Math.round((done / total) * 100);
  }

  const bestPct = Math.min(100, Math.max(0, Math.max(Number.isFinite(numProg) ? numProg : 0, parsedPct)));
  return {
    progress: bestPct,
    statusText: m.status_text || ''
  };
}

function getEffectiveMemberTodayProgress(m, myCurPct) {
  return getMemberTodayState(m, myCurPct).progress;
}

function calcMyProgress() {
  const activeList = getActiveRoutinesList();
  const total = activeList.length;
  const done = activeList.filter(r => r.completed).length;
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  return { pct, done, total };
}

function calcGroupAverageStats(myCurPct) {
  const effectiveMembers = membersList.length > 0
    ? membersList.map(m => {
        const state = getMemberTodayState(m, myCurPct);
        return {
          ...m,
          progress: state.progress,
          status_text: state.statusText
        };
      })
    : [{ nickname: currentMember.nickname || '나', progress: myCurPct }];

  const memberCount = effectiveMembers.length;
  const finishers = effectiveMembers.filter(m => (Number(m.progress) || 0) >= 100).length;
  const groupAvgPct = memberCount === 0
    ? myCurPct
    : Math.round(effectiveMembers.reduce((acc, m) => acc + (Number(m.progress) || 0), 0) / memberCount);

  return { effectiveMembers, memberCount, finishers, groupAvgPct };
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

  const { memberCount, finishers, groupAvgPct } = calcGroupAverageStats(myPct);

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
    const { memberCount, finishers, groupAvgPct } = calcGroupAverageStats(myActivePct);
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
  if (!container) return;
  container.innerHTML = '';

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

  refreshRestCouponsState(false);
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
    card.className = `relative p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
      r.completed ? 'bg-[#E2F4F0]/80 border-black/[0.05] opacity-75' : 'surface-card'
    }`;
    const deleteBtnHtml = canEditItem
      ? `<button type="button" onclick="event.stopPropagation(); openDeleteRoutineConfirmModal(${safeIdArg}, ${idx}, event)" class="w-7 h-7 rounded-full flex items-center justify-center text-[#94908A] hover:text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition shrink-0 [&>svg]:pointer-events-none" title="루틴 삭제"><i data-lucide="x" class="w-3.5 h-3.5"></i></button>`
      : '';
    let actionHtml = '';
    if (r.restProtected) {
      actionHtml = `<span class="text-[11px] font-extrabold bg-[#0F3D38] text-white px-2.5 py-1.5 rounded-xl">🌴 오늘 휴식 완료</span>`;
    } else if (r.completed) {
      const doneLabel = r.verifyMethod === 'photo' ? '📸 사진인증됨' : '☑️ 인증완료';
      actionHtml = `<button type="button" onclick="event.stopPropagation(); toggleCheckRoutine(${safeIdArg})" class="flex items-center gap-1 bg-[#0F3D38] text-white text-xs font-bold px-3 py-1.5 rounded-xl active:scale-95 transition">${doneLabel}</button>`;
    } else {
      actionHtml = `<button type="button" onclick="event.stopPropagation(); toggleCheckRoutine(${safeIdArg})" class="flex items-center gap-1 bg-[#F2FBF9] hover:bg-[#0F3D38] hover:text-white text-[#0F3D38] border border-black/[0.12] text-xs font-extrabold px-3.5 py-1.5 rounded-xl active:scale-95 transition">인증</button>`;
    }
    const editDeleteBtns = canEditItem
      ? `<button type="button" onclick="event.stopPropagation(); openRoutineFormModal(${safeIdArg})" class="text-[#94908A] hover:text-[#0F3D38] ml-1 p-1.5 [&>svg]:pointer-events-none" title="수정"><i data-lucide="pencil" class="w-3.5 h-3.5"></i></button>`
      : `<span class="text-[10px] font-bold text-[#94908A]">· 방장고정</span>`;
    card.innerHTML = `
      <div class="flex items-center gap-3 min-w-0 flex-1">
        <button type="button" onclick="event.stopPropagation(); toggleCheckRoutine(${safeIdArg})" class="w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition ${r.completed ? 'bg-[#10B981] text-white' : 'border-2 border-neutral-300 hover:border-[#0F3D38]'}">
          ${r.completed ? '<i data-lucide="check" class="w-3.5 h-3.5 stroke-[2.5]"></i>' : ''}
        </button>
        <div class="min-w-0 flex-1">
          <p class="text-[13px] font-extrabold truncate ${r.completed ? 'line-through text-[#94908A]' : 'text-[#0F3D38]'}">${escapeHtml(r.title)}</p>
          <div class="flex items-center gap-1.5 mt-1 text-[11px] text-[#94908A] tabular-nums flex-wrap">
            <span class="font-mono font-bold text-[#0F3D38]">${escapeHtml(r.time)}</span>
            <span>·</span>
            <span class="text-[#0F3D38] font-bold bg-[#E2F4F0] px-1.5 py-0.2 rounded text-[10px]">${formatRoutineDaysBadge(r.days)}</span>
            <span>·</span>
            <span class="text-[#10B981] font-bold">🔥 ${r.streak || 1}일</span>
            ${editDeleteBtns}
          </div>
        </div>
      </div>
      <div class="flex items-center gap-2.5 shrink-0">
        ${actionHtml}
        ${deleteBtnHtml}
      </div>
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
  if (!container) return;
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
    const state = getMemberTodayState(m, myCurPct);
    return {
      ...m,
      progress: state.progress,
      status_text: state.statusText
    };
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
      <button onclick="openPlusUpsellModal('그룹 방 정원 3명 → 6명 확장', '월 7,900원(6명 함께 내는 가격 · 1인당 월 1,317원) PLUS 멤버십으로 업그레이드하면 그룹 방 인원 제한이 6명으로 즉시 확장됩니다.')" class="accent-btn px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold shrink-0">6명 확장</button>
    `;
    container.appendChild(upsellBox);
  }
}

function renderLiveFeeds() {
  const list = document.getElementById('live-feed-list');
  if (!list) return;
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
      const { blob, dataUrl } = await compressImageFile(verifyingPhotoFile, 720, 0.75);
      if (sb) {
        const fileName = `verify_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.jpg`;
        const { error } = await sb.storage.from('routine-photos').upload(fileName, blob, { contentType: 'image/jpeg' });
        if (!error) {
          const { data } = sb.storage.from('routine-photos').getPublicUrl(fileName);
          finalPhotoUrl = data?.publicUrl || null;
        }
      }
      if (!finalPhotoUrl) finalPhotoUrl = dataUrl;
    } else {
      finalPhotoUrl = await fileToCompressedDataUrl(verifyingPhotoFile, 480);
    }
  } catch (e) {
    finalPhotoUrl = verifyingPhotoPreviewUrl;
  }

  const memo = document.getElementById('verify-photo-memo-input').value.trim();
  if (isViewingFixedGroupRoom()) {
    setFixedGroupRoutineStatus(target.id, {
      completed: true,
      restProtected: false,
      verifyMethod: 'photo',
      streak: (target.streak || 1) + 1
    });
  } else {
    const realTarget = routines.find(r => String(r.id) === String(verifyingRoutineId));
    if (realTarget) {
      realTarget.completed = true;
      realTarget.completedDate = getTodayStr();
      realTarget.verifyMethod = 'photo';
      realTarget.streak += 1;
      localStorage.setItem('y40_routines', JSON.stringify(routines));
    }
  }

  btn.textContent = '사진 인증 완료 📸';
  btn.disabled = false;
  closeRoutineVerifyModal();
  renderTodayRoutines();
  const feedMsg = memo ? `[${target.title}] 사진 인증! 📸 "${memo}"` : `[${target.title}] 사진 인증 완료! 📸`;
  await pushFeedToBackend({ author: currentMember.nickname, text: feedMsg, photoUrl: finalPhotoUrl, isPrivate: false });
  showToast(`📸 '${target.title}' 사진 인증이 완료되었습니다!`);
}

// ================= 5. 쿠폰(하루 전체 휴식), 다이어리 한 줄 기록, 응원/찌르기, 방 관리 =================
function openRestCouponModal() {
  const { limit, used, remaining } = refreshRestCouponsState(false);
  const after = Math.max(0, remaining - 1);
  document.getElementById('modal-coupon-remain').textContent = String(remaining);
  document.getElementById('modal-coupon-after').textContent = String(after);
  const limitInfoEl = document.getElementById('modal-coupon-limit-info');
  if (limitInfoEl) {
    limitInfoEl.textContent = `주간 한도 ${limit}장 · 이번 주 ${used}회 사용`;
  }
  const confirmBtn = document.getElementById('confirm-full-day-rest-btn');
  if (confirmBtn) confirmBtn.disabled = remaining <= 0;
  document.getElementById('coupon-modal').classList.remove('hidden');
  lucide.createIcons();
}

function closeRestCouponModal() {
  document.getElementById('coupon-modal').classList.add('hidden');
}

async function applyFullDayRestCoupon() {
  const { remaining } = refreshRestCouponsState(false);
  if (remaining <= 0) {
    showToast('이번 주에 사용할 수 있는 쉬는 날 쿠폰이 모두 소진되었습니다. (매주 월요일 00:00 KST 리셋)');
    return;
  }
  const activeList = getActiveRoutinesList();
  if (activeList.length === 0) {
    showToast('적용할 오늘의 루틴이 없습니다.');
    return;
  }
  incrementWeeklyCouponUsedCount();
  refreshRestCouponsState(false);
  const today = getTodayStr();

  if (isViewingFixedGroupRoom()) {
    activeList.forEach(r => {
      setFixedGroupRoutineStatus(r.id, {
        completed: true,
        restProtected: true,
        verifyMethod: 'rest',
        streak: (r.streak || 1) + 1
      });
    });
  } else {
    routines.forEach(r => {
      if (isRoutineActiveToday(r)) {
        r.completed = true;
        r.restProtected = true;
        r.completedDate = today;
        r.verifyMethod = 'rest';
        r.streak = (r.streak || 1) + 1;
      }
    });
    localStorage.setItem('y40_routines', JSON.stringify(routines));
  }

  closeRestCouponModal();
  renderTodayRoutines();
  await pushFeedToBackend({
    author: currentMember.nickname,
    text: '🎫 쉬는 날 쿠폰을 사용하여 오늘 하루 공식 재충전 휴식을 가집니다! 🌴',
    isPrivate: false
  });
  showToast('🌴 쉬는 날 쿠폰 적용 완료! 오늘 모든 루틴이 보호되었습니다.');
}

function toggleDiaryPrivacy() {
  isDiaryPrivate = !isDiaryPrivate;
  const btn = document.getElementById('diary-privacy-toggle');
  const txt = document.getElementById('diary-privacy-text');
  if (isDiaryPrivate) {
    btn.className = 'text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#0F3D38] text-white transition flex items-center gap-1';
    txt.textContent = '나만 보기';
  } else {
    btn.className = 'text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#E2F4F0] text-[#5F5C58] hover:text-[#0F3D38] transition flex items-center gap-1';
    txt.textContent = '그룹 공유';
  }
}

function selectQuickMood(emoji, btn) {
  selectedQuickMood = emoji;
  document.querySelectorAll('.quick-mood-btn').forEach(b => {
    b.className = 'quick-mood-btn p-1 rounded-lg opacity-50 hover:opacity-100';
  });
  btn.className = 'quick-mood-btn p-1 rounded-lg bg-white border border-black/15';
}

async function submitQuickDiary() {
  const input = document.getElementById('today-diary-input');
  const text = input.value.trim();
  if (!text) {
    showToast('한 줄 회고 내용을 입력해 주세요!');
    return;
  }
  input.value = '';
  await pushFeedToBackend({
    author: currentMember.nickname,
    text: `${selectedQuickMood} ${text}`,
    isPrivate: isDiaryPrivate
  });
  showToast(isDiaryPrivate ? '🔒 나만 보기 회고가 기록되었습니다.' : '📝 실시간 피드에 회고가 공유되었습니다!');
}

async function triggerPeerAction(memberId, nickname, type) {
  const card = document.getElementById(`peer-card-${memberId}`);
  if (card) {
    card.classList.remove('animate-poke');
    void card.offsetWidth;
    card.classList.add('animate-poke');
  }
  const msg = type === 'cheer'
    ? `👏 ${nickname}님의 꾸준한 루틴 달성을 힘차게 응원합니다!`
    : `👉 ${nickname}님, 오늘의 루틴도 함께 완료해 봐요!`;
  await pushFeedToBackend({
    author: currentMember.nickname,
    text: msg,
    isPrivate: false
  });
  showToast(type === 'cheer' ? `👏 ${nickname}님에게 응원을 보냈습니다!` : `👉 ${nickname}님을 콕 찔렀습니다!`);
}

let pendingKickTarget = null;
function kickMemberFromRoom(memberId, nickname) {
  if (!isCurrentRoomHost()) return;
  pendingKickTarget = { memberId, nickname };
  document.getElementById('kick-confirm-title').textContent = `'${nickname}'님을 내보낼까요?`;
  document.getElementById('kick-confirm-modal').classList.remove('hidden');
}

function closeKickConfirmModal() {
  pendingKickTarget = null;
  document.getElementById('kick-confirm-modal').classList.add('hidden');
}

async function confirmKickMemberAction() {
  if (!pendingKickTarget) return;
  const { memberId, nickname } = pendingKickTarget;
  closeKickConfirmModal();
  const kicked = Array.from(new Set([...(currentGroup.kickedUsers || []), nickname]));
  currentGroup.kickedUsers = kicked;
  localStorage.setItem('y40_group_kicked_users', JSON.stringify(kicked));
  membersList = membersList.filter(m => String(m.id) !== String(memberId) && m.nickname !== nickname);
  renderGroupMembers();
  if (sb && currentGroup.id) {
    await sb.from('group_members').delete().eq('id', memberId);
    await sb.from('groups').update({ kicked_users: kicked }).eq('id', currentGroup.id);
  }
  showToast(`🚫 '${nickname}'님을 내보내고 재입장을 차단했습니다.`);
}

let tempManageRoomAvatar = '🎯';
let tempManageRoomPhotoFile = null;

function openRoomManageModal() {
  if (isInLobbyHome) return;
  const amIHost = isCurrentRoomHost();
  tempManageRoomAvatar = currentGroup.avatar || '🎯';
  tempManageRoomPhotoFile = null;
  document.getElementById('room-manage-role-badge').textContent = amIHost ? '👑 방장 권한' : '👤 일반 멤버';
  document.getElementById('room-manage-title').textContent = currentGroup.name;
  document.getElementById('room-manage-code').textContent = `CODE: ${currentGroup.code}`;
  document.getElementById('manage-room-name-input').value = currentGroup.name;
  document.getElementById('manage-room-avatar-preview').innerHTML = renderRoomAvatarInnerHtml(tempManageRoomAvatar);
  document.getElementById('manage-room-edit-controls').classList.toggle('hidden', !amIHost);
  document.getElementById('manage-room-name-edit-row').classList.toggle('hidden', !amIHost);
  const couponSel = document.getElementById('manage-room-weekly-coupon-select');
  const couponHint = document.getElementById('manage-room-coupon-hint');
  const curLimit = sanitizeWeeklyCouponLimit(currentGroup.weeklyCouponLimit, 2);
  const curUsed = getWeeklyCouponUsedCount();
  const curRemain = Math.max(0, curLimit - curUsed);
  if (couponSel) {
    couponSel.value = String(curLimit);
    couponSel.disabled = !amIHost;
  }
  if (couponHint) {
    couponHint.textContent = `이번 주 잔여 ${curRemain}장 (설정 주 ${curLimit}회 - 사용 ${curUsed}회) · 매주 월요일 00:00 (KST) 리셋`;
  }
  document.getElementById('room-manage-member-count').textContent = String(membersList.length);

  const listEl = document.getElementById('room-manage-members-list');
  listEl.innerHTML = membersList.map(m => {
    const isMe = m.id === currentMember.id || m.nickname === currentMember.nickname;
    return `
      <div class="flex items-center justify-between bg-[#F2FBF9] px-3 py-2 rounded-xl border border-black/[0.06]">
        <div class="flex items-center gap-2 min-w-0">
          ${renderAvatarBadgeHtml(m.avatar, 'w-7 h-7 text-xs')}
          <span class="text-xs font-extrabold text-[#0F3D38] truncate">${escapeHtml(m.nickname)} ${isMe ? '(나)' : ''}</span>
        </div>
        ${(amIHost && !isMe) ? `<button onclick="closeRoomManageModal(); kickMemberFromRoom('${escapeHtml(m.id)}', '${escapeHtml(m.nickname)}')" class="text-[11px] font-extrabold text-rose-600 bg-rose-50 px-2 py-1 rounded-lg">내보내기</button>` : ''}
      </div>
    `;
  }).join('');

  document.getElementById('room-manage-modal').classList.remove('hidden');
  lucide.createIcons();
}

function closeRoomManageModal() {
  document.getElementById('room-manage-modal').classList.add('hidden');
}

function triggerManageRoomPhoto() {
  if (!isCurrentRoomHost()) return;
  document.getElementById('manage-room-photo-input').click();
}

function selectManageRoomEmoji(emoji) {
  if (!isCurrentRoomHost()) return;
  tempManageRoomAvatar = emoji;
  tempManageRoomPhotoFile = null;
  document.getElementById('manage-room-avatar-preview').innerHTML = escapeHtml(emoji);
}

function handleManageRoomPhotoSelect(event) {
  const file = event.target.files[0];
  if (!file) return;
  tempManageRoomPhotoFile = file;
  const url = URL.createObjectURL(file);
  document.getElementById('manage-room-avatar-preview').innerHTML = `<img src="${escapeHtml(url)}" class="w-full h-full object-cover" />`;
}

async function saveRoomProfileChanges() {
  if (!isCurrentRoomHost()) {
    showToast('🔒 방장만 그룹 정보를 수정할 수 있습니다.');
    return;
  }
  const nameInput = document.getElementById('manage-room-name-input');
  const newName = nameInput ? nameInput.value.trim() : '';
  if (!newName) { showToast('그룹 이름을 입력해 주세요!'); return; }
  let finalAvatar = tempManageRoomAvatar || currentGroup.avatar || '🎯';
  if (tempManageRoomPhotoFile) {
    if (typeof uploadOrCompressRoomPhoto === 'function') {
      const uploaded = await uploadOrCompressRoomPhoto(tempManageRoomPhotoFile);
      if (uploaded) finalAvatar = uploaded;
    } else {
      finalAvatar = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (e) => {
          const img = new Image();
          img.onload = () => {
            const canvas = document.createElement('canvas');
            const max = 240;
            const scale = Math.min(1, max / Math.max(img.width, img.height));
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/jpeg', 0.8));
          };
          img.src = e.target.result;
        };
        reader.readAsDataURL(tempManageRoomPhotoFile);
      });
    }
  }
  const couponSel = document.getElementById('manage-room-weekly-coupon-select');
  const newWeeklyCouponLimit = sanitizeWeeklyCouponLimit(couponSel ? couponSel.value : currentGroup.weeklyCouponLimit, 2);
  currentGroup.name = newName;
  currentGroup.avatar = finalAvatar;
  currentGroup.weeklyCouponLimit = newWeeklyCouponLimit;
  localStorage.setItem('y40_group_name', newName);
  localStorage.setItem('y40_group_avatar', finalAvatar);
  localStorage.setItem('y40_group_weekly_coupon_limit', String(newWeeklyCouponLimit));
  saveRoomAvatarToMap(currentGroup.code, finalAvatar);
  upsertSavedRoom({
    code: currentGroup.code,
    name: newName,
    avatar: finalAvatar,
    id: currentGroup.id,
    routineMode: currentGroup.routineMode,
    hostNickname: currentGroup.hostNickname,
    fixedRoutines: currentGroup.fixedRoutines,
    weeklyCouponLimit: newWeeklyCouponLimit
  });
  if (typeof sb !== 'undefined' && sb && currentGroup.id) {
    const { error } = await sb.from('groups').update({
      name: newName,
      avatar_url: finalAvatar,
      weekly_coupon_limit: newWeeklyCouponLimit
    }).eq('id', currentGroup.id);
    if (error) {
      await sb.from('groups').update({ name: newName }).eq('id', currentGroup.id);
    }
  }
  refreshRestCouponsState(false);
  applyLobbyOrRoomView();
  renderTodayRoutines();
  if (typeof updateHeaderUI === 'function') updateHeaderUI();
  if (typeof renderSavedRoomsLobby === 'function') renderSavedRoomsLobby();
  closeRoomManageModal();
  showToast(`✅ 그룹 설정(주간 쿠폰 ${newWeeklyCouponLimit}회)이 저장되었습니다.`);
}

function switchReportGrassTab(mode) {
  reportGrassMode = mode;
  const pBtn = document.getElementById('grass-tab-personal');
  const gBtn = document.getElementById('grass-tab-group');
  if (pBtn && gBtn) {
    pBtn.className = mode === 'personal'
      ? 'px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-[#0F3D38] text-white transition'
      : 'px-2.5 py-1 rounded-lg text-[11px] font-bold text-[#5F5C58] hover:text-[#0F3D38] transition';
    gBtn.className = mode === 'group'
      ? 'px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-[#0F3D38] text-white transition'
      : 'px-2.5 py-1 rounded-lg text-[11px] font-bold text-[#5F5C58] hover:text-[#0F3D38] transition';
  }
  renderReportAndDiary();
}
