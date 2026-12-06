    // ================= 5. 탐색·설계 탭 (무료 / 전문가 개별 유료 루틴 마켓) =================
    function renderMarketList(cat = 'all') {
      currentMarketCat = cat;
      const container = document.getElementById('market-list-container');
      if (!container) return;
      let items = marketItems;
      if (cat === 'free') items = marketItems.filter(m => !m.isPaid);
      else if (cat === 'paid') items = marketItems.filter(m => m.isPaid);
      else if (cat !== 'all') items = marketItems.filter(m => m.category === cat);
      container.innerHTML = items.map(item => {
        const purchased = !item.isPaid || isMarketItemPurchased(item.id);
        const priceInfo = getMarketItemFinalPrice(item);
        const badgeStyle = item.isPaid
          ? 'bg-[#0F3D38] text-[#10B981]'
          : 'bg-[#E2F4F0] text-[#0F3D38]';

        let priceTagHtml = '';
        if (!item.isPaid) {
          priceTagHtml = `<span class="text-[11px] font-extrabold text-[#0F3D38] bg-[#E2F4F0] px-2 py-0.5 rounded-md">무료</span>`;
        } else if (purchased) {
          priceTagHtml = `<span class="text-[11px] font-extrabold text-[#10B981] bg-[#10B981]/10 px-2 py-0.5 rounded-md">✅ 구매완료</span>`;
        } else if (priceInfo.discounted) {
          priceTagHtml = `
            <div class="flex items-center gap-1.5">
              <span class="text-[10px] font-extrabold bg-[#10B981] text-white px-1.5 py-0.5 rounded">PLUS ${priceInfo.discountPct}% 할인</span>
              <span class="text-[11px] text-[#94908A] line-through tabular-nums">${formatKrw(priceInfo.original)}</span>
              <span class="text-xs font-extrabold text-[#0F3D38] tabular-nums">${formatKrw(priceInfo.final)}</span>
            </div>
          `;
        } else {
          priceTagHtml = `
            <div class="flex items-center gap-1.5">
              <span class="text-xs font-extrabold text-[#0F3D38] tabular-nums">${formatKrw(priceInfo.original)}</span>
              <span class="text-[10px] font-bold text-[#10B981]">(PLUS시 ${formatKrw(Math.round((priceInfo.original * 0.7) / 10) * 10)})</span>
            </div>
          `;
        }

        let btnHtml = '';
        if (!item.isPaid) {
          btnHtml = `<button onclick="importRoutineToToday('${item.id}')" class="primary-dark-btn w-full py-2.5 text-xs font-extrabold rounded-xl">내 루틴에 무료로 추가하기</button>`;
        } else if (purchased) {
          btnHtml = `<button onclick="importRoutineToToday('${item.id}')" class="primary-dark-btn w-full py-2.5 text-xs font-extrabold rounded-xl">📥 구매한 루틴 내 일정에 가져오기</button>`;
        } else if (priceInfo.discounted) {
          btnHtml = `<button onclick="openExpertRoutinePurchaseModal('${item.id}')" class="accent-btn w-full py-2.5 text-xs font-extrabold rounded-xl flex items-center justify-center gap-1.5">👑 PLUS 할인가 ${formatKrw(priceInfo.final)}에 구매하고 가져오기</button>`;
        } else {
          btnHtml = `<button onclick="openExpertRoutinePurchaseModal('${item.id}')" class="accent-btn w-full py-2.5 text-xs font-extrabold rounded-xl flex items-center justify-center gap-1.5">💳 ${formatKrw(priceInfo.original)}에 구매하고 가져오기</button>`;
        }

        const creatorInfo = item.creatorName ? `<span class="text-[11px] font-bold text-[#5F5C58]">by ${escapeHtml(item.creatorName)}</span>` : '';
        return `
          <div class="surface-card rounded-2xl p-4 space-y-2.5 ${item.isPaid ? 'border-[#0F3D38]/20' : ''}">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] font-extrabold ${badgeStyle} px-2.5 py-0.5 rounded-full">${item.badge}</span>
              <span class="text-xs font-extrabold text-[#10B981] tabular-nums">평균 달성률 ${item.rate}</span>
            </div>
            <div class="flex items-start justify-between gap-2">
              <div>
                <h3 class="text-sm font-extrabold text-[#0F3D38]">${item.title}</h3>
                ${creatorInfo}
              </div>
              <div class="shrink-0 text-right">${priceTagHtml}</div>
            </div>
            <div class="bg-[#F2FBF9] rounded-xl p-2.5 space-y-1 border border-black/[0.05]">${item.preview.map(p => `<p class="text-xs text-[#5F5C58]">• ${p}</p>`).join('')}</div>
            ${btnHtml}
          </div>
        `;
      }).join('');
    }
    function filterMarket(cat) {
      document.querySelectorAll('.market-cat-btn').forEach(btn => {
        const isSelected = btn.dataset.cat === cat;
        if (isSelected) {
          btn.className = 'market-cat-btn px-3 py-1.5 rounded-full text-xs font-extrabold bg-[#0F3D38] text-white shrink-0 transition';
        } else if (btn.dataset.cat === 'paid') {
          btn.className = 'market-cat-btn px-3 py-1.5 rounded-full text-xs font-bold bg-white text-[#10B981] border border-[#10B981]/30 shrink-0 transition';
        } else {
          btn.className = 'market-cat-btn px-3 py-1.5 rounded-full text-xs font-bold bg-white text-[#5F5C58] border border-black/[0.08] shrink-0 transition';
        }
      });
      renderMarketList(cat);
    }
    function openImportModeModal(sourceTitle, tasks) {
      if (!Array.isArray(tasks) || tasks.length === 0) return;
      pendingImportPayload = { sourceTitle, tasks };
      document.getElementById('import-modal-title').textContent = `'${sourceTitle}' (${tasks.length}개 루틴)`;
      document.getElementById('import-modal-desc').textContent = `현재 ${routines.length}개의 루틴을 사용 중입니다. 기존 목록 뒤에 추가할까요, 비우고 새로 교체할까요?`;
      document.getElementById('import-append-subdesc').textContent = isPlusMember
        ? 'PLUS 무제한 혜택으로 기존 루틴 뒤에 제한 없이 추가'
        : '기존 루틴과 연속 기록을 유지한 채 빈 슬롯(최대 5개)에 추가';
      document.getElementById('import-mode-modal').classList.remove('hidden');
    }
    function closeImportModeModal() {
      pendingImportPayload = null;
      document.getElementById('import-mode-modal').classList.add('hidden');
    }
    function executePendingImport(mode) {
      if (!pendingImportPayload) return;
      const { sourceTitle, tasks } = pendingImportPayload;
      const maxLimit = getMaxRoutinesLimit();
      if (mode === 'replace') {
        routines = sortRoutinesByTime(tasks.slice(0, maxLimit).map((t, idx) => ({
          id: Date.now() + idx,
          title: t.title,
          time: t.time || '09:00',
          type: 'check',
          completed: false,
          restProtected: false,
          completedDate: null,
          streak: 1
        })));
        localStorage.setItem('y40_routines', JSON.stringify(routines));
        saveAccountToLocalRegistry();
        closeImportModeModal();
        renderTodayRoutines();
        switchTab('today');
        showToast(`🔄 기존 루틴을 비우고 '${sourceTitle}' 세트로 시간순 교체했습니다!`);
      } else {
        const remainingSlots = maxLimit - routines.length;
        if (remainingSlots <= 0) {
          closeImportModeModal();
          openPlusUpsellModal(
            '무료 플랜 루틴 한도(5개)에 도달했습니다',
            'PLUS 멤버십(월 7,900원 · 6명 함께 구독)을 이용하면 기존 루틴을 지우지 않고 무제한으로 추가할 수 있습니다!'
          );
          return;
        }
        const toAdd = tasks.slice(0, remainingSlots).map((t, idx) => ({
          id: Date.now() + idx,
          title: t.title,
          time: t.time || '09:00',
          type: 'check',
          completed: false,
          restProtected: false,
          completedDate: null,
          streak: 1
        }));
        routines = sortRoutinesByTime([...routines, ...toAdd]);
        localStorage.setItem('y40_routines', JSON.stringify(routines));
        saveAccountToLocalRegistry();
        closeImportModeModal();
        renderTodayRoutines();
        switchTab('today');
        const skipped = tasks.length - toAdd.length;
        showToast(skipped > 0
          ? `➕ 무료 한도(5개)로 ${toAdd.length}개만 추가되었습니다. (PLUS 시 무제한)`
          : `➕ '${sourceTitle}' 루틴 ${toAdd.length}개가 시간순으로 추가되었습니다!`);
      }
    }
    let pendingPurchaseMarketId = null;

    function openExpertRoutinePurchaseModal(id) {
      const item = marketItems.find(m => m.id === id);
      if (!item) return;
      pendingPurchaseMarketId = id;
      const priceInfo = getMarketItemFinalPrice(item);
      document.getElementById('expert-buy-title').textContent = item.title;
      document.getElementById('expert-buy-creator').textContent = `전문가 크리에이터: ${item.creatorName || '인증 전문가'} · 전문가 직접 책정가`;
      document.getElementById('expert-buy-original-price').textContent = formatKrw(priceInfo.original);
      document.getElementById('expert-buy-final-price').textContent = formatKrw(priceInfo.final);

      const discountRow = document.getElementById('expert-buy-discount-row');
      const upsellHint = document.getElementById('expert-buy-plus-upsell-box');
      if (priceInfo.discounted) {
        discountRow.classList.remove('hidden');
        document.getElementById('expert-buy-discount-amount').textContent = `-${formatKrw(priceInfo.original - priceInfo.final)} (PLUS 30%)`;
        upsellHint.classList.add('hidden');
      } else {
        discountRow.classList.add('hidden');
        upsellHint.classList.remove('hidden');
        const discountedPreview = Math.round((priceInfo.original * 0.7) / 10) * 10;
        document.getElementById('expert-buy-upsell-price-text').textContent = `${formatKrw(priceInfo.original)} → ${formatKrw(discountedPreview)}`;
      }
      document.getElementById('expert-buy-confirm-btn').textContent = `${formatKrw(priceInfo.final)} 결제하고 루틴 가져오기 🚀`;
      document.getElementById('expert-routine-purchase-modal').classList.remove('hidden');
      if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    function closeExpertRoutinePurchaseModal() {
      pendingPurchaseMarketId = null;
      document.getElementById('expert-routine-purchase-modal').classList.add('hidden');
    }

    function confirmExpertRoutinePurchase() {
      if (!pendingPurchaseMarketId) return;
      const item = marketItems.find(m => m.id === pendingPurchaseMarketId);
      if (!item) return;
      const priceInfo = getMarketItemFinalPrice(item);
      markMarketItemPurchased(item.id);
      closeExpertRoutinePurchaseModal();
      renderMarketList(currentMarketCat);
      showToast(`💳 '${item.title}' (${formatKrw(priceInfo.final)}) 구매 완료! 내 루틴에 적용해 보세요.`);
      openImportModeModal(item.title, item.importTasks);
    }

    function importRoutineToToday(id) {
      const item = marketItems.find(m => m.id === id);
      if (!item) return;
      if (item.isPaid && !isMarketItemPurchased(item.id)) {
        openExpertRoutinePurchaseModal(item.id);
        return;
      }
      openImportModeModal(item.title, item.importTasks);
    }
    let customSelection = { goal: '학업/자격증', level: '입문', pattern: '아침형' }, generatedDrafts = [];
    function selectDesignOption(key, value, btn) {
      customSelection[key] = value;
      const cls = key === 'goal' ? '.design-goal-btn' : key === 'level' ? '.design-level-btn' : '.design-pattern-btn';
      document.querySelectorAll(cls).forEach(b => b.className = b.className.replace('border-2 border-[#0F3D38] bg-[#0F3D38] text-white', 'border border-black/[0.08] bg-white text-[#5F5C58]'));
      btn.className = btn.className.replace('border border-black/[0.08] bg-white text-[#5F5C58]', 'border-2 border-[#0F3D38] bg-[#0F3D38] text-white');
    }
    function generateCustomDrafts() {
      const { goal, level, pattern } = customSelection;
      const baseTime = pattern === '아침형' ? '07:30 ~ 08:00' : pattern === '올빼미형' ? '22:00 ~ 22:30' : '15:00 ~ 15:30';
      const duration = level === '입문' ? '15분' : level === '보통' ? '30분' : '50분';
      generatedDrafts = [
        { title: `🎯 ${pattern} ${goal} 핵심 ${duration} 집중`, time: baseTime, type: 'check' },
        { title: '📝 오늘 실천 한 줄 기록 남기기', time: '21:30 ~ 21:45', type: 'check' }
      ];
      document.getElementById('draft-summary-tag').textContent = `${goal} · ${level} · ${pattern}`;
      document.getElementById('generated-draft-items').innerHTML = generatedDrafts.map((d, i) => `<div class="bg-white p-2.5 rounded-xl border border-black/[0.08] font-bold text-[#0F3D38]">${i + 1}. ${d.title} (${d.time})</div>`).join('');
      document.getElementById('custom-draft-result').classList.remove('hidden');
    }
    function confirmCustomDrafts() {
      if (!generatedDrafts || generatedDrafts.length === 0) return;
      const tag = document.getElementById('draft-summary-tag').textContent || '맞춤 설계 루틴';
      openImportModeModal(tag, generatedDrafts);
    }

    // ================= 6. 리포트·일기 탭 =================
    let selectedWeeklyMood = '🥳 뿌듯함';
    function selectReportMood(mood, btn) {
      selectedWeeklyMood = mood;
      document.querySelectorAll('.report-mood-btn').forEach(b => b.className = 'report-mood-btn px-2.5 py-1 rounded-lg bg-[#E2F4F0] text-[#5F5C58] text-xs font-bold');
      btn.className = 'report-mood-btn px-2.5 py-1 rounded-lg bg-[#0F3D38] text-white text-xs font-bold';
    }
    function saveWeeklyDiary() {
      const titleInput = document.getElementById('weekly-diary-title');
      const textArea = document.getElementById('weekly-diary-textarea');
      const title = titleInput.value.trim();
      const text = textArea.value.trim();
      if (!text) {
        showToast('회고 일기 내용을 입력해 주세요!');
        return;
      }
      const today = getTodayStr();
      const { pct } = calcMyProgress();
      const newEntry = {
        id: Date.now(),
        date: today,
        weekLabel: getWeekLabel(today),
        mood: selectedWeeklyMood,
        title: title || `${getWeekLabel(today)} 회고 기록`,
        content: text,
        rate: pct
      };
      weeklyDiaries.unshift(newEntry);
      localStorage.setItem('y40_weekly_diaries', JSON.stringify(weeklyDiaries));
      saveAccountToLocalRegistry();
      titleInput.value = '';
      textArea.value = '';
      renderReportAndDiary();
      showToast('📔 주간 디지털 다이어리가 누적 저장되었습니다!');
    }
    function deleteWeeklyDiary(id) {
      weeklyDiaries = weeklyDiaries.filter(d => d.id !== id);
      localStorage.setItem('y40_weekly_diaries', JSON.stringify(weeklyDiaries));
      saveAccountToLocalRegistry();
      renderReportAndDiary();
      showToast('🗑️ 다이어리 기록이 삭제되었습니다.');
    }
    function renderReportAndDiary() {
      const today = getTodayStr();
      const weekBadge = document.getElementById('diary-week-badge');
      if (weekBadge) weekBadge.textContent = `${getWeekLabel(today)} · ${today}`;
      const recordedDates = Object.keys(dailyHistory).sort();
      let overallAvg = 0;
      if (recordedDates.length > 0) {
        const sum = recordedDates.reduce((acc, k) => acc + (Number(dailyHistory[k].pct) || 0), 0);
        overallAvg = Math.round(sum / recordedDates.length);
      }
      let streakDays = 0;
      const cursor = new Date();
      for (let i = 0; i < 365; i++) {
        const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
        if (dailyHistory[key] && dailyHistory[key].pct > 0) {
          streakDays++;
          cursor.setDate(cursor.getDate() - 1);
        } else if (i === 0) {
          cursor.setDate(cursor.getDate() - 1);
        } else {
          break;
        }
      }
      const avgEl = document.getElementById('report-avg-rate');
      const streakEl = document.getElementById('report-streak-days');
      const countEl = document.getElementById('report-diary-count');
      if (avgEl) avgEl.textContent = `${overallAvg}%`;
      if (streakEl) streakEl.textContent = `${streakDays}일`;
      if (countEl) countEl.textContent = `${weeklyDiaries.length}편`;
      const bullseyeStreak = calcBullseyeStreakDays();
      const bLabel = document.getElementById('report-bullseye-streak-label');
      if (bLabel) bLabel.textContent = `현재 ${bullseyeStreak}일 연속`;
      [
        { id: 'badge-card-1d', req: 1 },
        { id: 'badge-card-3d', req: 3 },
        { id: 'badge-card-7d', req: 7 }
      ].forEach(item => {
        const el = document.getElementById(item.id);
        if (!el) return;
        if (bullseyeStreak >= item.req) {
          el.className = 'p-2 rounded-xl border-2 border-[#10B981] bg-[#CCFBF1]/60 opacity-100 shadow-2xs transition';
        } else {
          el.className = 'p-2 rounded-xl border border-black/[0.06] bg-[#F2FBF9] opacity-45 transition';
        }
      });
      const weeklyGrid = document.getElementById('weekly-bars-grid');
      if (weeklyGrid) {
        const now = new Date();
        const dayOfWeek = now.getDay();
        const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
        const monday = new Date(now);
        monday.setDate(now.getDate() + mondayOffset);
        const dayNames = ['월', '화', '수', '목', '금', '토', '일'];
        let weekSum = 0;
        let activeDays = 0;
        const barsHtml = [];
        for (let i = 0; i < 7; i++) {
          const d = new Date(monday);
          d.setDate(monday.getDate() + i);
          const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
          const rec = dailyHistory[key];
          const pct = rec ? Number(rec.pct) || 0 : 0;
          const isToday = key === today;
          if (rec) {
            weekSum += pct;
            activeDays++;
          }
          const barHeight = pct > 0 ? Math.max(14, Math.round(pct * 0.85)) : 8;
          const barColor = pct === 0
            ? 'bg-[#E2F4F0]'
            : isToday
              ? 'bg-[#10B981]'
              : pct >= 80
                ? 'bg-[#0F3D38]'
                : 'bg-neutral-400';
          barsHtml.push(`
            <div class="flex flex-col items-center gap-1 h-full justify-end">
              <span class="text-[10px] font-bold tabular-nums ${isToday ? 'text-[#10B981]' : 'text-[#5F5C58]'}">${pct}%</span>
              <div class="w-full ${barColor} rounded-t-lg transition-all duration-300" style="height: ${barHeight}%;"></div>
              <span class="text-xs ${isToday ? 'font-extrabold text-[#10B981]' : 'font-bold text-[#5F5C58]'}">${dayNames[i]}</span>
            </div>
          `);
        }
        weeklyGrid.innerHTML = barsHtml.join('');
        const weeklyAvg = activeDays > 0 ? Math.round(weekSum / activeDays) : 0;
        document.getElementById('weekly-avg-badge').textContent = `주간 평균 ${weeklyAvg}%`;
      }
      const hm = document.getElementById('monthly-heatmap');
      if (hm) {
        const sourceMap = reportGrassMode === 'group' ? groupDailyHistory : dailyHistory;
        const captionEl = document.getElementById('grass-mode-caption');
        if (captionEl) {
          captionEl.textContent = reportGrassMode === 'group'
            ? '그룹 멤버 전체 평균 달성률(최근 35일) 기록입니다.'
            : '나의 개인 루틴 일별 달성률(최근 35일) 기록입니다.';
        }
        const cells = [];
        for (let i = 34; i >= 0; i--) {
          const d = new Date();
          d.setDate(d.getDate() - i);
          const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
          const pct = sourceMap[key] ? Number(sourceMap[key].pct) || 0 : 0;
          const isToday = key === today;
          let bgCls = 'bg-[#E2F4F0] text-[#94908A]';
          if (pct >= 90) bgCls = 'bg-[#0F3D38] text-white';
          else if (pct >= 50) bgCls = 'bg-[#10B981] text-white';
          else if (pct > 0) bgCls = 'bg-[#6EE7B7] text-[#0F3D38]';
          const labelPrefix = reportGrassMode === 'group' ? '그룹 평균 달성률' : '개인 달성률';
          cells.push(`
            <div title="${key}: ${labelPrefix} ${pct}%" class="h-6 rounded-md ${bgCls} ${isToday ? 'ring-2 ring-[#0F3D38]' : ''} flex items-center justify-center text-[9px] font-bold tabular-nums">
              ${d.getDate()}
            </div>
          `);
        }
        hm.innerHTML = cells.join('');
      }
      const listEl = document.getElementById('saved-diaries-list');
      if (listEl) {
        if (weeklyDiaries.length === 0) {
          listEl.innerHTML = `
            <div class="text-center py-6 bg-[#F2FBF9] rounded-xl border border-dashed border-black/15 text-[11px] text-[#94908A]">
              아직 기록된 다이어리가 없습니다.<br/>위 입력창에서 첫 회고를 남기면 날짜와 달성률이 함께 누적됩니다.
            </div>
          `;
        } else {
          listEl.innerHTML = weeklyDiaries.map(item => `
            <div class="bg-[#F2FBF9] rounded-xl p-3 border border-black/[0.06] text-xs space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="text-[10px] font-extrabold bg-[#0F3D38] text-white px-2 py-0.5 rounded-full">${escapeHtml(item.weekLabel)}</span>
                  <span class="text-[10px] text-[#94908A] tabular-nums">${escapeHtml(item.date)}</span>
                  <span class="text-[10px] font-extrabold accent-soft-bg px-1.5 py-0.5 rounded tabular-nums">달성률 ${item.rate}%</span>
                </div>
                <button onclick="deleteWeeklyDiary(${item.id})" class="text-[10px] text-[#94908A] hover:text-rose-500 shrink-0">삭제</button>
              </div>
              <div class="flex items-center gap-1.5">
                <span class="font-extrabold text-[#0F3D38] shrink-0">${escapeHtml(item.mood)}</span>
                <strong class="font-extrabold text-[#0F3D38] truncate">${escapeHtml(item.title)}</strong>
              </div>
              <p class="text-[#5F5C58] leading-relaxed whitespace-pre-line">${escapeHtml(item.content)}</p>
            </div>
          `).join('');
        }
      }
    }

    // ================= 7. 탭 전환 & 토스트 =================
    function switchTab(tabName) {
      ['today', 'explore', 'report', 'plus'].forEach(t => document.getElementById(`tab-${t}`).classList.add('hidden'));
      document.getElementById(`tab-${tabName}`).classList.remove('hidden');
      if (navigator.vibrate) navigator.vibrate(8);
      document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.className = btn.dataset.tab === tabName
          ? 'nav-btn py-2 rounded-full flex flex-col items-center gap-0.5 bg-[#0F3D38] text-white font-extrabold transition'
          : 'nav-btn py-2 rounded-full flex flex-col items-center gap-0.5 text-[#5F5C58] hover:text-[#0F3D38] font-semibold transition';
      });
      if (tabName === 'report') renderReportAndDiary();
      if (tabName === 'explore') renderMarketList(currentMarketCat);
    }
    function switchExploreSubtab(sub) {
      document.getElementById('explore-market-view').classList.toggle('hidden', sub !== 'market');
      document.getElementById('explore-custom-view').classList.toggle('hidden', sub === 'market');
      document.getElementById('subtab-market-btn').className = sub === 'market'
        ? 'py-2 text-xs font-extrabold rounded-xl bg-white text-[#0F3D38] shadow-2xs transition'
        : 'py-2 text-xs font-bold rounded-xl text-[#5F5C58] hover:text-[#0F3D38] transition';
      document.getElementById('subtab-custom-btn').className = sub !== 'market'
        ? 'py-2 text-xs font-extrabold rounded-xl bg-white text-[#0F3D38] shadow-2xs transition'
        : 'py-2 text-xs font-bold rounded-xl text-[#5F5C58] hover:text-[#0F3D38] transition';
    }

    // ================= 8. 효과음(Web Audio API) & 연속 명중 뱃지 =================
    let isSoundEnabled = localStorage.getItem('y40_sound_enabled') !== 'false';
    function playTargetHitSound(isBullseye100 = false) {
      if (!isSoundEnabled) return;
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        if (isBullseye100) {
          // 100% BULLSEYE: 상쾌한 4화음 팡파르 차임 (C5 - E5 - G5 - C6)
          const notes = [523.25, 659.25, 783.99, 1046.50];
          notes.forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, now + idx * 0.085);
            gain.gain.setValueAtTime(0.001, now + idx * 0.085);
            gain.gain.exponentialRampToValueAtTime(0.16, now + idx * 0.085 + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.085 + 0.55);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + idx * 0.085);
            osc.stop(now + idx * 0.085 + 0.58);
          });
        } else {
          // 일반 달성: 맑은 벨 딩동 (G5 -> C6)
          [783.99, 1046.50].forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now + idx * 0.07);
            gain.gain.setValueAtTime(0.001, now + idx * 0.07);
            gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.07 + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.07 + 0.35);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + idx * 0.07);
            osc.stop(now + idx * 0.07 + 0.38);
          });
        }
      } catch (e) {}
    }
    function toggleSoundSetting() {
      isSoundEnabled = !isSoundEnabled;
      localStorage.setItem('y40_sound_enabled', String(isSoundEnabled));
      updateSoundToggleBtn();
      if (isSoundEnabled) {
        playTargetHitSound(false);
        showToast('🔔 명중 효과음이 켜졌습니다!');
      } else {
        showToast('🔕 효과음이 음소거되었습니다.');
      }
    }
    function updateSoundToggleBtn() {
      const btn = document.getElementById('sound-toggle-btn');
      if (!btn) return;
      btn.textContent = isSoundEnabled ? '🔔' : '🔕';
      btn.title = isSoundEnabled ? '효과음 켜짐 (터치 시 음소거)' : '효과음 꺼짐 (터치 시 켜기)';
    }
    function calcBullseyeStreakDays() {
      let streak = 0;
      const cursor = new Date();
      for (let i = 0; i < 365; i++) {
        const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
        const pct = dailyHistory[key] ? Number(dailyHistory[key].pct) || 0 : 0;
        if (pct === 100) {
          streak++;
          cursor.setDate(cursor.getDate() - 1);
        } else if (i === 0) {
          cursor.setDate(cursor.getDate() - 1);
        } else {
          break;
        }
      }
      return streak;
    }
    function updateBullseyeStreakBadge() {
      const badge = document.getElementById('bullseye-streak-badge');
      if (!badge) return;
      const s = calcBullseyeStreakDays();
      if (s >= 7) {
        badge.textContent = `🏆 ${s}일 연속 퍼펙트 명중`;
        badge.className = 'inline-flex items-center gap-1 bg-amber-400/25 text-amber-200 border border-amber-300/30 text-[10px] font-extrabold px-2 py-0.5 rounded-full tabular-nums';
      } else if (s >= 3) {
        badge.textContent = `🔥 ${s}일 연속 명중 뱃지`;
        badge.className = 'inline-flex items-center gap-1 bg-[#5EEAD4]/20 text-[#99F6E4] border border-[#5EEAD4]/30 text-[10px] font-extrabold px-2 py-0.5 rounded-full tabular-nums';
      } else if (s >= 1) {
        badge.textContent = `🎯 ${s}일 연속 명중`;
        badge.className = 'inline-flex items-center gap-1 bg-white/12 text-teal-100 text-[10px] font-bold px-2 py-0.5 rounded-full tabular-nums';
      } else {
        badge.textContent = `🎯 0일 연속 명중`;
        badge.className = 'inline-flex items-center gap-1 bg-white/10 text-teal-200/80 text-[10px] font-bold px-2 py-0.5 rounded-full tabular-nums';
      }
    }
    function triggerTargetCelebration(isBullseye100 = false) {
      playTargetHitSound(isBullseye100);
      const badge = document.getElementById('dashboard-target-badge');
      const layer = document.getElementById('confetti-layer');
      if (badge) {
        badge.classList.remove('animate-bullseye');
        void badge.offsetWidth;
        badge.classList.add('animate-bullseye');
      }
      if (!layer) return;
      const colors = ['#5EEAD4', '#FFFFFF', '#FDE047', '#FB7185', '#38BDF8', '#34D399'];
      const count = isBullseye100 ? 28 : 12;
      for (let i = 0; i < count; i++) {
        const piece = document.createElement('span');
        piece.className = 'confetti-piece';
        piece.style.left = `${10 + Math.random() * 80}%`;
        piece.style.top = `${Math.random() * 20}%`;
        piece.style.backgroundColor = colors[i % colors.length];
        piece.style.animationDelay = `${Math.random() * 0.25}s`;
        layer.appendChild(piece);
        setTimeout(() => piece.remove(), 1450);
      }
    }
    function showToast(msg) {
      const container = document.getElementById('toast-container');
      const toast = document.createElement('div');
      toast.className = 'bg-[#0F3D38]/95 text-white text-xs font-bold px-4 py-2.5 rounded-full shadow-lg animate-pop text-center max-w-[340px]';
      toast.textContent = msg;
      container.appendChild(toast);
      setTimeout(() => { toast.style.opacity = '0'; setTimeout(() => toast.remove(), 250); }, 2500);
    }
    function updateTodayDateBadge() {
      const now = new Date();
      const days = ['일', '월', '화', '수', '목', '금', '토'];
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');
      document.getElementById('today-date-badge').textContent = `${yyyy}.${mm}.${dd} (${days[now.getDay()]})`;
    }
    function hideAppSplashScreen() {
      document.documentElement.classList.add('app-ready');
      const splash = document.getElementById('app-splash-screen');
      const themeMeta = document.getElementById('meta-theme-color');
      if (themeMeta) themeMeta.setAttribute('content', '#F2FBF9');
      if (!splash) return;
      splash.style.opacity = '0';
      splash.style.pointerEvents = 'none';
      setTimeout(() => {
        splash.remove();
      }, 500);
    }
    window.addEventListener('DOMContentLoaded', () => {
      updateTodayDateBadge();
      setTimeout(() => {
        const statusEl = document.getElementById('splash-status-text');
        if (statusEl) statusEl.textContent = '준비 완료! 시작합니다 ✨';
      }, 350);
      setTimeout(() => {
        hideAppSplashScreen();
        handleInviteUrlAndClipboard();
      }, 600);
      if (!currentMember.nickname) {
        currentMember.nickname = '게스트';
        updatePlusUI();
        applyLobbyOrRoomView();
        renderSavedRoomsLobby();
        renderReportAndDiary();
        openDcLoginModal(true);
      } else {
        updatePlusUI();
        applyLobbyOrRoomView();
        renderSavedRoomsLobby();
        renderReportAndDiary();
        initRealtimeDmChannel();
        if (!isInLobbyHome) {
          initRealtimeGroup();
        }
      }
      lucide.createIcons();
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
          checkAndResetDailyRoutines(true);
        }
      });
      setInterval(() => checkAndResetDailyRoutines(true), 60000);
    });
