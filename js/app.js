(function () {
  const FinApp = (window.FinApp = window.FinApp || {});
  const esc = FinApp.escapeHtml;
  const toAmt = (v) => (FinApp.toAmount ? FinApp.toAmount(v) : (Number(v) || 0));
  const fmtInputAmt = (v) => (FinApp.formatMoneyInput ? FinApp.formatMoneyInput(v) : (v ? String(v).replace('.', ',') : ''));

  const state = {
    tab: 'resumo',
    currentMonth: FinApp.currentMonthKey(),
    transactions: [],
    categories: [],
    accounts: [],
    recurring: [],
    reserveConfig: { targetAmount: 0, autoMonths: 6, initialBalance: 0 },
    investments: [],
    budgets: {},
    user: null,
    userProfile: { name: '', greeting: 'Bem-vinda' },
    notifications: [],
    pushRecipients: [],
    hideValues: false,
    offlineMode: false,
    pendingLocalMigration: null,
    filters: {
      search: '',
      type: 'all',
      accountId: 'all',
      categoryId: 'all',
      paymentMethod: 'all'
    },
    selectedCardMonths: {},
    collapsedSections: { expCats: true, incCats: true, backup: true, roadmap: true, health: true, pushAdmin: true, reserveHero: false, investments: false, donut: false },
    pushSubscribed: false,
    cardSelectMode: {},
    selectedTxIds: [],
    sumSelectMode: false,
    sumSelectedIds: [],
    habitAmount: 20,
    habitFreq: 'week'
  };

  let deferredInstallPrompt = null;
  let toastTimer = null;
  let sessionRefreshTimer = null;
  let swUpdateTimer = null;
  let activeSwReg = null;
  let isReordering = false;

  const els = {};

  function cacheElements() {
    els.headerTitle = document.getElementById('header-title');
    els.headerSubtitle = document.getElementById('header-subtitle');
    els.themeColor = document.getElementById('meta-theme-color');
    els.monthNav = document.getElementById('month-nav');
    els.monthLabel = document.getElementById('month-label');
    els.monthStatusPill = document.getElementById('month-status-pill');
    els.main = document.getElementById('app-main');
    els.navItems = Array.from(document.querySelectorAll('.nav-item'));
    els.modalBackdrop = document.getElementById('modal-backdrop');
    els.modalTitle = document.getElementById('modal-title');
    els.modalBody = document.getElementById('modal-body');
    els.toast = document.getElementById('toast');
    els.installBtn = document.getElementById('btn-install-pwa');
    els.importInput = document.getElementById('import-json-input');
    els.statementInput = document.getElementById('import-statement-input');
    els.authScreen = document.getElementById('auth-screen');
  }

  function showToast(msg) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 2600);
  }

  async function reloadData() {
    const [transactions, categories, accounts, recurring, reserveConfig, investmentsRaw, budgets, userProfile] = await Promise.all([
      FinApp.db.getAll('transactions'),
      FinApp.db.getAll('categories'),
      FinApp.db.getAll('accounts'),
      FinApp.db.getAll('recurring'),
      FinApp.db.getSetting('reserve-config', { targetAmount: 0, autoMonths: 6, initialBalance: 0 }),
      FinApp.db.getSetting('investments-config', null),
      FinApp.db.getSetting('budgets-config', {}),
      FinApp.db.getSetting('user-profile', { name: '', greeting: 'Bem-vinda' })
    ]);
    state.transactions = transactions;
    state.categories = categories.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'));
    state.accounts = accounts.slice().sort((a, b) => {
      const oa = typeof a.sortOrder === 'number' ? a.sortOrder : 9999;
      const ob = typeof b.sortOrder === 'number' ? b.sortOrder : 9999;
      return oa - ob;
    });
    state.recurring = recurring.sort((a, b) => (a.dayOfMonth || 1) - (b.dayOfMonth || 1));
    state.reserveConfig = reserveConfig || { targetAmount: 0, autoMonths: 6, initialBalance: 0 };
    state.budgets = budgets || {};
    state.userProfile = userProfile || { name: '', greeting: 'Bem-vinda' };

    // Non-destructive one-time migration of the user's existing reserve balance into Investments list
    if (!Array.isArray(investmentsRaw)) {
      const deposited = transactions
        .filter((t) => t.categoryId === 'cat-reserva' && t.type === 'expense')
        .reduce((s, t) => s + toAmt(t.amount), 0);
      const withdrawn = transactions
        .filter((t) => t.categoryId === 'cat-resgate' && t.type === 'income')
        .reduce((s, t) => s + toAmt(t.amount), 0);
      const carried = Math.max(0, toAmt(state.reserveConfig.initialBalance) + deposited - withdrawn);
      const fixedMonthly = state.recurring
        .filter((r) => r.active !== false && r.type === 'expense')
        .reduce((s, r) => s + toAmt(r.amount), 0);
      const autoTarget = fixedMonthly > 0 ? Math.round(fixedMonthly * (Number(state.reserveConfig.autoMonths) || 6) * 100) / 100 : 0;
      const initialTarget = toAmt(state.reserveConfig.targetAmount) > 0
        ? toAmt(state.reserveConfig.targetAmount)
        : (autoTarget || 6000);
      const seeded = [
        {
          id: 'inv-reserva',
          name: 'Reserva de emergência',
          kind: 'reserva',
          icon: 'shield',
          color: '#1F5648',
          currentAmount: Math.round(carried * 100) / 100,
          targetAmount: initialTarget,
          notes: 'Segurança financeira'
        }
      ];
      state.investments = seeded;
      // Save locally only inside an active session/offline mode so the unauthenticated login screen
      // never pollutes IndexedDB and triggers false local-data migration prompts on first login!
      if (state.user || state.offlineMode) {
        await FinApp.db.putLocal('settings', { id: 'investments-config', value: seeded });
      }
    } else {
      state.investments = investmentsRaw;
    }
  }

  function renderHeader() {
    const meta = FinApp.TAB_META[state.tab] || FinApp.TAB_META.resumo;
    document.body.setAttribute('data-tab', state.tab);
    els.headerTitle.textContent = meta.title;
    els.headerSubtitle.textContent = meta.subtitle;
    if (els.themeColor) els.themeColor.setAttribute('content', meta.color);

    els.monthNav.hidden = !meta.showMonthNav;
    els.monthLabel.textContent = FinApp.formatMonthLabel(state.currentMonth, true);
    // Keep top month bar ultra-clean — month-end red/green status lives strictly on the Meses tab
    if (els.monthStatusPill) els.monthStatusPill.hidden = true;

    els.navItems.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.target === state.tab);
    });
  }

  function render(preserveSearchFocus) {
    // Preserve horizontal scroll position of every card's month strip across re-renders!
    const stripScrolls = {};
    if (els.main) {
      els.main.querySelectorAll('.invoice-strip[data-acc-strip]').forEach((el) => {
        stripScrolls[el.dataset.accStrip] = el.scrollLeft;
      });
    }
    renderHeader();
    els.main.innerHTML = FinApp.ui.renderTab(state);
    bindTabInputs();
    if (els.main) {
      els.main.querySelectorAll('.invoice-strip[data-acc-strip]').forEach((el) => {
        const saved = stripScrolls[el.dataset.accStrip];
        if (typeof saved === 'number' && saved > 0) {
          el.scrollLeft = saved;
        }
      });
    }
    if (preserveSearchFocus) {
      const inp = document.getElementById('filter-search');
      if (inp) {
        inp.focus();
        const len = inp.value.length;
        inp.setSelectionRange(len, len);
      }
    }
  }

  function bindTabInputs() {
    const search = document.getElementById('filter-search');
    if (search) {
      search.addEventListener('input', (e) => {
        state.filters.search = e.target.value;
        render(true);
      });
    }
    const habitInput = document.getElementById('habit-custom-input');
    if (habitInput) {
      habitInput.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        if (!Number.isFinite(val) || val <= 0) return;
        state.habitAmount = val;
        const habitFreq = state.habitFreq || 'week';
        const monthlyEquiv = habitFreq === 'day' ? val * 30 : habitFreq === 'week' ? val * 4.33 : val;
        const freqLabel = habitFreq === 'day' ? 'por dia' : habitFreq === 'week' ? 'por semana' : 'por mês';
        const projWrap = document.getElementById('habit-proj-wrap');
        if (projWrap) {
          projWrap.innerHTML = `
            <div class="habit-proj-grid">
              <div class="habit-proj-item"><span>3 meses</span><strong class="money-mask">${FinApp.formatBRL(monthlyEquiv * 3)}</strong></div>
              <div class="habit-proj-item"><span>6 meses</span><strong class="money-mask">${FinApp.formatBRL(monthlyEquiv * 6)}</strong></div>
              <div class="habit-proj-item highlight"><span>12 meses</span><strong class="money-mask">${FinApp.formatBRL(monthlyEquiv * 12)}</strong></div>
            </div>
            <div class="habit-foot">Guardando <strong class="money-mask">${FinApp.formatBRL(val)}</strong> ${freqLabel}, você transforma disciplina em patrimônio.</div>
          `;
        }
        document.querySelectorAll('.habit-pill[data-action="set-habit-amount"]').forEach((btn) => {
          btn.classList.toggle('active', Number(btn.dataset.value) === val);
        });
      });
    }
    const pushForm = document.getElementById('admin-push-form');
    if (pushForm) {
      const titleInput = document.getElementById('push-title');
      const bodyInput = document.getElementById('push-body');
      const targetSel = document.getElementById('push-target');
      const submitBtn = document.getElementById('push-submit-btn');
      const prevTitle = document.getElementById('push-preview-title');
      const prevBody = document.getElementById('push-preview-body');
      let lastFocusedField = titleInput;

      [titleInput, bodyInput].forEach((el) => {
        if (!el) return;
        el.addEventListener('focus', () => { lastFocusedField = el; });
      });

      const refreshPreview = () => {
        if (!FinApp.push || !prevTitle || !prevBody) return;
        const selectedId = targetSel ? targetSel.value : 'all';
        const chosen = selectedId !== 'all'
          ? (state.pushRecipients || []).find((u) => u.id === selectedId)
          : null;
        const sampleName = chosen
          ? (chosen.name || chosen.firstName || 'Janaína')
          : ((state.userProfile && state.userProfile.name) || 'Janaína');
        const sampleProfile = chosen
          ? { sex: chosen.sex || '', greeting: chosen.greeting || '' }
          : state.userProfile;
        const sampleGreeting = FinApp.resolveGreeting
          ? FinApp.resolveGreeting(sampleProfile, sampleName)
          : ((sampleProfile && sampleProfile.greeting) || 'Olá');
        const rawT = (titleInput && titleInput.value.trim()) || '{nome}, Feliz Natal! 🎄';
        const rawB = (bodyInput && bodyInput.value.trim()) || 'Que sua carteira esteja cheia de conquistas!';
        prevTitle.textContent = FinApp.push.personalizeText(rawT, sampleName, sampleGreeting) || 'Novo aviso';
        prevBody.textContent = FinApp.push.personalizeText(rawB, sampleName, sampleGreeting);
        if (submitBtn) {
          submitBtn.textContent = selectedId !== 'all' && chosen
            ? `Enviar para ${FinApp.push.extractFirstName(chosen.name || chosen.email) || 'cliente'}`
            : 'Enviar para todos os clientes';
        }
      };

      if (titleInput) titleInput.addEventListener('input', refreshPreview);
      if (bodyInput) bodyInput.addEventListener('input', refreshPreview);
      if (targetSel) targetSel.addEventListener('change', refreshPreview);
      refreshPreview();

      pushForm.querySelectorAll('[data-action="insert-push-var"]').forEach((chip) => {
        chip.addEventListener('click', () => {
          const token = chip.dataset.var || '';
          const field = lastFocusedField || bodyInput || titleInput;
          if (!field || !token) return;
          const start = typeof field.selectionStart === 'number' ? field.selectionStart : field.value.length;
          const end = typeof field.selectionEnd === 'number' ? field.selectionEnd : field.value.length;
          field.value = field.value.slice(0, start) + token + field.value.slice(end);
          field.focus();
          try { field.setSelectionRange(start + token.length, start + token.length); } catch (_) {}
          refreshPreview();
        });
      });

      pushForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const title = titleInput.value.trim() || 'Novo aviso';
        const body = bodyInput.value.trim();
        const targetUserId = targetSel ? targetSel.value : 'all';
        if (!body) return;
        const btn = pushForm.querySelector('button[type="submit"]');
        const prevBtnText = btn ? btn.textContent : 'Enviar';
        if (btn) { btn.disabled = true; btn.textContent = 'Enviando...'; }
        try {
          const res = await FinApp.push.sendBroadcast(title, body, targetUserId);
          const inAppMsg = res.savedInApp ? ' e salvo no sino do app' : '';
          if (res.total === 0) {
            showToast(res.savedInApp
              ? 'Salvo no sino do app! (Nenhum aparelho com push ativo para este destino.)'
              : 'Nenhum aparelho inscrito ainda no Supabase.');
          } else if (res.sent === 0 && res.lastError) {
            showToast(`Falha no envio: ${res.lastError}`);
          } else {
            showToast(`Enviado para ${res.sent || 0} de ${res.total || 0} aparelhos${inAppMsg}!`);
          }
          bodyInput.value = '';
          refreshPreview();
          loadNotifications();
        } catch (err) {
          showToast((err && err.message) || 'Erro ao enviar notificação.');
        } finally {
          if (btn) { btn.disabled = false; btn.textContent = prevBtnText; }
        }
      });
    }
    const accSel = document.getElementById('filter-account');
    if (accSel) {
      accSel.addEventListener('change', (e) => {
        state.filters.accountId = e.target.value;
        render();
      });
    }
    const catSel = document.getElementById('filter-category');
    if (catSel) {
      catSel.addEventListener('change', (e) => {
        state.filters.categoryId = e.target.value;
        render();
      });
    }
    const paySel = document.getElementById('filter-payment');
    if (paySel) {
      paySel.addEventListener('change', (e) => {
        state.filters.paymentMethod = e.target.value;
        render();
      });
    }
  }

  function openModal(title, html) {
    els.modalTitle.textContent = title;
    els.modalBody.innerHTML = html;
    const sheet = document.getElementById('modal-sheet');
    if (sheet) sheet.scrollTop = 0;
    els.modalBackdrop.hidden = false;
  }

  function closeModal() {
    els.modalBackdrop.hidden = true;
    els.modalBody.innerHTML = '';
  }

  /* ======================================================================
     Modal: Transaction (Create / Edit + Payment Method + Installments!)
     ====================================================================== */
  function openTxModal(existing, presetType, presetAccountId, presetPayment, presetCategoryId, presetMonth) {
    const isEdit = Boolean(existing);
    let currentType = isEdit ? existing.type : (presetType || 'expense');
    let currentPayment = isEdit
      ? (existing.paymentMethod || (existing.type === 'income' ? 'transfer' : 'pix'))
      : (presetPayment || (currentType === 'income' ? 'transfer' : 'pix'));
    const initialCategoryId = isEdit ? existing.categoryId : (presetCategoryId || null);
    const initialAccountId = isEdit ? existing.accountId : (presetAccountId || (state.accounts[0] && state.accounts[0].id));
    const targetMonth = (presetMonth && /^\d{4}-\d{2}$/.test(presetMonth)) ? presetMonth : state.currentMonth;
    const defaultDate = isEdit
      ? existing.date
      : (targetMonth === FinApp.currentMonthKey()
          ? FinApp.todayISO()
          : `${targetMonth}-01`);
    const isInstallmentItem = isEdit && existing.installmentTotal > 1;
    const groupSiblings = isInstallmentItem
      ? state.transactions.filter((t) => t.installmentGroupId && t.installmentGroupId === existing.installmentGroupId)
      : [];

    function buildCategoryOptions(type, selectedId) {
      const list = state.categories.filter((c) => c.type === type);
      const placeholder = !selectedId
        ? '<option value="" disabled selected>Selecione uma categoria...</option>'
        : '';
      return placeholder + list.map((c) => `<option value="${esc(c.id)}" ${c.id === selectedId ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
    }

    function buildAccountOptions(payMethod, selectedId) {
      const credits = state.accounts.filter((a) => a.kind === 'credit');
      const others = state.accounts.filter((a) => a.kind !== 'credit');
      if (payMethod === 'credit' && credits.length) {
        const list = [...credits, ...others];
        return list.map((a) => `<option value="${esc(a.id)}" ${a.id === selectedId ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
      }
      return state.accounts.map((a) => `<option value="${esc(a.id)}" ${a.id === selectedId ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
    }

    const html = `
      <form class="form-stack" id="tx-form">
        <div class="type-toggle">
          <button type="button" class="type-btn expense ${currentType === 'expense' ? 'active' : ''}" data-tx-type="expense">↙ Saída</button>
          <button type="button" class="type-btn income ${currentType === 'income' ? 'active' : ''}" data-tx-type="income">↗ Entrada</button>
        </div>

        ${isInstallmentItem ? `
          <div class="installment-preview">
            Parcela <strong>${existing.installmentNumber}/${existing.installmentTotal}</strong> deste parcelamento (${groupSiblings.length} parcelas registradas).
          </div>
        ` : ''}

        <div class="field-row">
          <div class="field">
            <label for="tx-amount" id="tx-amount-label">Valor (R$)</label>
            <input id="tx-amount" inputmode="decimal" placeholder="0,00" required value="${isEdit ? fmtInputAmt(existing.amount) : ''}" />
          </div>
          <div class="field">
            <label for="tx-date">${!isEdit ? 'Data / 1ª parcela' : 'Data'}</label>
            <input id="tx-date" type="date" required value="${esc(defaultDate)}" />
          </div>
        </div>

        <div class="field">
          <label>Forma de pagamento</label>
          <div class="pay-method-grid" id="pay-method-grid">
            ${FinApp.PAYMENT_METHODS.map((pm) => `
              <button type="button" class="pay-chip ${pm.id === currentPayment ? 'active' : ''}" data-pay="${esc(pm.id)}">
                <span class="pay-ico">${FinApp.renderUiIcon(pm.svgKey, 16)}</span>
                <span>${esc(pm.short)}</span>
              </button>
            `).join('')}
          </div>
        </div>

        <div class="field-row">
          <div class="field">
            <label for="tx-account" id="tx-account-label">${currentPayment === 'credit' ? 'Qual cartão?' : 'Conta / Banco'}</label>
            <select id="tx-account" required>
              ${buildAccountOptions(currentPayment, initialAccountId)}
            </select>
          </div>
          <div class="field">
            <label for="tx-category">Categoria</label>
            <select id="tx-category" required>
              ${buildCategoryOptions(currentType, initialCategoryId)}
            </select>
          </div>
        </div>

        <div class="field">
          <label for="tx-desc">Descrição</label>
          <input id="tx-desc" type="text" placeholder="Ex: Internet, Plano de celular, Serviços gerais..." value="${isEdit ? esc(existing.description || '') : ''}" />
        </div>

        ${!isInstallmentItem ? `
          <div class="installment-box" id="installment-box" ${currentType === 'income' ? 'hidden' : ''}>
            <div class="field-row">
              <div class="field">
                <label for="tx-installments">${isEdit ? 'Parcelar este valor (1x a 60x)' : 'Parcelas (1x a 60x)'}</label>
                <input id="tx-installments" type="number" min="1" max="60" value="1" />
              </div>
              <div class="field">
                <label for="tx-inst-mode">Valor informado é:</label>
                <select id="tx-inst-mode">
                  <option value="installment">Da parcela</option>
                  <option value="total">Total da compra</option>
                </select>
              </div>
            </div>
            <div class="installment-preview" id="tx-inst-preview" hidden></div>
          </div>
        ` : ''}

        <div class="field">
          <label for="tx-notes">Observação (opcional)</label>
          <textarea id="tx-notes" rows="2" placeholder="Algum detalhe para lembrar depois...">${isEdit ? esc(existing.notes || '') : ''}</textarea>
        </div>

        <label class="checkbox-row">
          <input id="tx-paid" type="checkbox" ${(isEdit ? Boolean(existing.paid) : (currentPayment !== 'credit' && defaultDate <= FinApp.todayISO())) ? 'checked' : ''} />
          <span id="tx-paid-label">${currentType === 'income' ? 'Recebido' : 'Pago'}</span>
        </label>

        <div class="modal-actions">
          ${isEdit ? `<button type="button" class="btn btn-danger" id="btn-delete-tx">Excluir</button>` : ''}
          ${isInstallmentItem && groupSiblings.length > 1 ? `<button type="button" class="btn btn-danger btn-sm" id="btn-delete-group">Excluir todas (${groupSiblings.length})</button>` : ''}
          <button type="submit" class="btn btn-primary" style="flex:1">${isEdit ? 'Salvar alterações' : 'Salvar lançamento'}</button>
        </div>
      </form>
    `;

    openModal(isEdit ? 'Editar lançamento' : 'Novo lançamento', html);

    const form = document.getElementById('tx-form');
    const catSelect = document.getElementById('tx-category');
    const accSelect = document.getElementById('tx-account');
    const accLabel = document.getElementById('tx-account-label');
    const paidLabel = document.getElementById('tx-paid-label');
    const instBox = document.getElementById('installment-box');
    const instInput = document.getElementById('tx-installments');
    const instMode = document.getElementById('tx-inst-mode');
    const instPreview = document.getElementById('tx-inst-preview');
    const amountInput = document.getElementById('tx-amount');
    const dateInput = document.getElementById('tx-date');
    const paidInput = document.getElementById('tx-paid');
    let userTouchedPaid = isEdit;
    if (paidInput) {
      paidInput.addEventListener('change', () => { userTouchedPaid = true; });
    }
    function syncDefaultPaid() {
      if (userTouchedPaid || !paidInput) return;
      const d = (dateInput && dateInput.value) || defaultDate;
      paidInput.checked = currentPayment !== 'credit' && d <= FinApp.todayISO();
    }
    if (dateInput) {
      dateInput.addEventListener('change', syncDefaultPaid);
    }

    function syncPaymentUI() {
      form.querySelectorAll('[data-pay]').forEach((b) => {
        b.classList.toggle('active', b.dataset.pay === currentPayment);
      });
      accLabel.textContent = currentPayment === 'credit' ? 'Qual cartão?' : 'Conta / Banco';
      const prevAcc = accSelect.value;
      let nextAcc = prevAcc;
      if (currentPayment === 'credit') {
        const chosen = state.accounts.find((a) => a.id === prevAcc);
        if (!chosen || chosen.kind !== 'credit') {
          const firstCard = state.accounts.find((a) => a.kind === 'credit');
          if (firstCard) nextAcc = firstCard.id;
        }
      } else if (currentPayment === 'cash' && !isEdit) {
        const cashAcc = state.accounts.find((a) => a.kind === 'cash');
        if (cashAcc) nextAcc = cashAcc.id;
      }
      accSelect.innerHTML = buildAccountOptions(currentPayment, nextAcc);
      syncDefaultPaid();
    }

    form.querySelectorAll('[data-pay]').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentPayment = btn.dataset.pay;
        syncPaymentUI();
      });
    });

    function updateInstallmentPreview() {
      if (!instPreview || !instInput || !instMode) return;
      const n = Math.max(1, Math.min(60, parseInt(instInput.value, 10) || 1));
      if (currentType !== 'expense' || n <= 1) {
        instPreview.hidden = true;
        return;
      }
      const rawVal = FinApp.parseMoneyInput(amountInput.value);
      const baseDate = dateInput.value || defaultDate;
      const firstMk = baseDate.slice(0, 7);
      const lastMk = FinApp.shiftMonth(firstMk, n - 1);
      if (!Number.isFinite(rawVal) || rawVal <= 0) {
        instPreview.textContent = `Será dividido em ${n} parcelas: de ${FinApp.formatMonthShortYear(firstMk)} até ${FinApp.formatMonthShortYear(lastMk)}.`;
      } else {
        const perMonth = instMode.value === 'total' ? Math.round((rawVal / n) * 100) / 100 : rawVal;
        const total = instMode.value === 'total' ? rawVal : Math.round(rawVal * n * 100) / 100;
        instPreview.textContent = `${n}x de ${FinApp.formatBRL(perMonth)} = ${FinApp.formatBRL(total)} • faturas de ${FinApp.formatMonthShortYear(firstMk)} até ${FinApp.formatMonthShortYear(lastMk)}.`;
      }
      instPreview.hidden = false;
    }

    if (instInput) {
      instInput.addEventListener('input', updateInstallmentPreview);
      instMode.addEventListener('change', updateInstallmentPreview);
      amountInput.addEventListener('input', updateInstallmentPreview);
      dateInput.addEventListener('change', updateInstallmentPreview);
    }

    form.querySelectorAll('[data-tx-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentType = btn.dataset.txType;
        form.querySelectorAll('[data-tx-type]').forEach((b) => {
          b.classList.toggle('active', b.dataset.txType === currentType);
        });
        catSelect.innerHTML = buildCategoryOptions(currentType, null);
        paidLabel.textContent = currentType === 'income' ? 'Recebido' : 'Pago';
        if (instBox) instBox.hidden = currentType !== 'expense';
        if (!isEdit) {
          currentPayment = currentType === 'income' ? 'transfer' : 'pix';
          syncPaymentUI();
        }
        updateInstallmentPreview();
      });
    });

    if (isEdit) {
      document.getElementById('btn-delete-tx').addEventListener('click', async () => {
        if (!confirm(isInstallmentItem ? 'Excluir SOMENTE esta parcela?' : 'Excluir este lançamento?')) return;
        await FinApp.db.remove('transactions', existing.id);
        await reloadData();
        closeModal();
        render();
        showToast(isInstallmentItem ? 'Parcela excluída.' : 'Lançamento excluído.');
      });
      const delGrp = document.getElementById('btn-delete-group');
      if (delGrp) {
        delGrp.addEventListener('click', async () => {
          if (!confirm(`Excluir TODAS as ${groupSiblings.length} parcelas deste parcelamento?`)) return;
          for (const sib of groupSiblings) {
            await FinApp.db.remove('transactions', sib.id);
          }
          await reloadData();
          closeModal();
          render();
          showToast('Todas as parcelas foram excluídas.');
        });
      }
    }

    let txSaving = false;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (txSaving) return;
      const amount = FinApp.parseMoneyInput(amountInput.value);
      if (!Number.isFinite(amount) || amount <= 0) {
        showToast('Informe um valor válido maior que zero.');
        return;
      }
      const submitBtn = form.querySelector('button[type="submit"]');
      txSaving = true;
      if (submitBtn) submitBtn.disabled = true;
      try {
        const date = dateInput.value || FinApp.todayISO();
        const description = document.getElementById('tx-desc').value.trim();
        const categoryId = catSelect.value;
        const accountId = accSelect.value;
        const notes = document.getElementById('tx-notes').value.trim();
        const paid = document.getElementById('tx-paid').checked;

        const nInstallments = (!isInstallmentItem && currentType === 'expense' && instInput)
          ? Math.max(1, Math.min(60, parseInt(instInput.value, 10) || 1))
          : 1;

        if (nInstallments > 1) {
          if (isEdit) {
            await FinApp.db.remove('transactions', existing.id);
          }
          const mode = instMode ? instMode.value : 'installment';
          const perInstallment = mode === 'total'
            ? Math.round((amount / nInstallments) * 100) / 100
            : amount;
          const remainder = mode === 'total'
            ? Math.round((amount - perInstallment * nInstallments) * 100) / 100
            : 0;
          const groupId = FinApp.uid('grp');
          const records = [];
          for (let i = 0; i < nInstallments; i++) {
            const instDate = FinApp.addMonthsToDate(date, i);
            records.push({
              id: FinApp.uid('tx'),
              type: 'expense',
              amount: i === 0 ? Math.round((perInstallment + remainder) * 100) / 100 : perInstallment,
              date: instDate,
              description,
              categoryId,
              accountId,
              paymentMethod: currentPayment,
              notes,
              paid: i === 0 ? paid : false,
              installmentGroupId: groupId,
              installmentNumber: i + 1,
              installmentTotal: nInstallments,
              isDemo: false,
              createdAt: Date.now() + i
            });
          }
          await FinApp.db.putMany('transactions', records);
          state.currentMonth = date.slice(0, 7);
          state.selectedCardMonths[accountId] = date.slice(0, 7);
          await reloadData();
          closeModal();
          render();
          showToast(`${nInstallments} parcelas criadas!`);
        } else {
          const record = {
            id: isEdit ? existing.id : FinApp.uid('tx'),
            type: currentType,
            amount,
            date,
            description,
            categoryId,
            accountId,
            paymentMethod: currentPayment,
            recurringId: isEdit ? existing.recurringId : undefined,
            notes,
            paid,
            installmentGroupId: isEdit ? existing.installmentGroupId : undefined,
            installmentNumber: isEdit ? existing.installmentNumber : undefined,
            installmentTotal: isEdit ? existing.installmentTotal : undefined,
            isDemo: isEdit ? Boolean(existing.isDemo) : false,
            createdAt: isEdit ? (existing.createdAt || Date.now()) : Date.now()
          };
          await FinApp.db.put('transactions', record);
          state.currentMonth = date.slice(0, 7);
          await reloadData();
          closeModal();
          render();
          showToast(isEdit ? 'Lançamento atualizado!' : 'Lançamento salvo!');
        }
      } finally {
        txSaving = false;
        if (submitBtn) submitBtn.disabled = false;
      }
    });

    setTimeout(() => {
      if (amountInput && !isEdit) amountInput.focus();
    }, 80);
  }

  /* ======================================================================
     Modal: Recurring / Fixed Bills & Salary
     ====================================================================== */
  function openRecurringManagerModal() {
    const listHtml = state.recurring.length
      ? state.recurring.map((r) => {
          const isInc = r.type === 'income';
          const pm = FinApp.getPaymentMethod(r.paymentMethod || (isInc ? 'transfer' : 'pix'));
          return `
            <div class="rec-row">
              <div class="rec-info">
                <div class="rec-name">${esc(r.description)}</div>
                <div class="rec-meta">Dia ${String(r.dayOfMonth || 1).padStart(2, '0')} · ${esc(pm.short)} · <span class="${isInc ? 'text-green' : 'text-red'}" style="font-weight:700">${isInc ? '+' : '-'} ${FinApp.formatBRL(r.amount)}</span></div>
              </div>
              <div class="rec-right">
                <button type="button" class="btn btn-secondary btn-sm" data-rec-edit="${esc(r.id)}">Editar</button>
              </div>
            </div>
          `;
        }).join('')
      : `<p class="small-note">Nenhuma conta fixa ou salário recorrente cadastrado ainda.</p>`;

    openModal('Contas fixas e salário', `
      <div class="form-stack">
        <p class="small-note">Cadastre o que entra ou sai todo mês (Salário, Aluguel, Energia, Internet, Plano de celular, Serviços gerais). Depois é só tocar em <strong>Lançar</strong> no Resumo.</p>
        <div class="recurring-summary-list">${listHtml}</div>
        <button type="button" class="btn btn-primary btn-block" id="btn-new-recurring">＋ Nova conta fixa / salário</button>
      </div>
    `);

    document.getElementById('btn-new-recurring').addEventListener('click', () => openRecurringFormModal(null));
    els.modalBody.querySelectorAll('[data-rec-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rule = state.recurring.find((x) => x.id === btn.dataset.recEdit);
        if (rule) openRecurringFormModal(rule);
      });
    });
  }

  function openRecurringFormModal(existing) {
    const isEdit = Boolean(existing);
    let type = isEdit ? existing.type : 'expense';
    const buildCatOpts = (t, sel) => state.categories
      .filter((c) => c.type === t)
      .map((c) => `<option value="${esc(c.id)}" ${c.id === sel ? 'selected' : ''}>${esc(c.name)}</option>`)
      .join('');

    openModal(isEdit ? 'Editar fixa' : 'Nova fixa / salário', `
      <form class="form-stack" id="rec-form">
        <div class="type-toggle">
          <button type="button" class="type-btn expense ${type === 'expense' ? 'active' : ''}" data-rec-type="expense">Saída fixa</button>
          <button type="button" class="type-btn income ${type === 'income' ? 'active' : ''}" data-rec-type="income">Entrada (Salário)</button>
        </div>

        <div class="field">
          <label for="rec-desc">Descrição</label>
          <input id="rec-desc" required placeholder="Ex: Salário, Internet, Plano de celular, Serviços gerais..." value="${isEdit ? esc(existing.description) : ''}" />
        </div>

        <div class="field-row">
          <div class="field">
            <label for="rec-amount">Valor (R$)</label>
            <input id="rec-amount" inputmode="decimal" required placeholder="0,00" value="${isEdit ? fmtInputAmt(existing.amount) : ''}" />
          </div>
          <div class="field">
            <label for="rec-day">Dia do mês</label>
            <input id="rec-day" type="number" min="1" max="31" required value="${isEdit ? (existing.dayOfMonth || 5) : 10}" />
          </div>
        </div>

        <div class="field-row">
          <div class="field">
            <label for="rec-cat">Categoria</label>
            <select id="rec-cat">${buildCatOpts(type, isEdit ? existing.categoryId : null)}</select>
          </div>
          <div class="field">
            <label for="rec-pay">Forma de pagto.</label>
            <select id="rec-pay">
              ${FinApp.PAYMENT_METHODS.map((pm) => `<option value="${esc(pm.id)}" ${isEdit && existing.paymentMethod === pm.id ? 'selected' : ''}>${esc(pm.label)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="field">
          <label for="rec-acc">Conta / Banco / Cartão</label>
          <select id="rec-acc">
            ${state.accounts.map((a) => `<option value="${esc(a.id)}" ${isEdit && existing.accountId === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}
          </select>
        </div>

        <div class="modal-actions">
          ${isEdit ? `<button type="button" class="btn btn-danger" id="btn-del-rec">Excluir</button>` : ''}
          <button type="submit" class="btn btn-primary" style="flex:1">Salvar fixa</button>
        </div>
      </form>
    `);

    const form = document.getElementById('rec-form');
    const catSel = document.getElementById('rec-cat');
    form.querySelectorAll('[data-rec-type]').forEach((b) => {
      b.addEventListener('click', () => {
        type = b.dataset.recType;
        form.querySelectorAll('[data-rec-type]').forEach((x) => x.classList.toggle('active', x.dataset.recType === type));
        catSel.innerHTML = buildCatOpts(type, type === 'income' ? 'cat-salario' : null);
      });
    });

    if (isEdit) {
      document.getElementById('btn-del-rec').addEventListener('click', async () => {
        if (!confirm(`Excluir "${existing.description}" das contas fixas?`)) return;
        await FinApp.db.remove('recurring', existing.id);
        await reloadData();
        render();
        openRecurringManagerModal();
        showToast('Conta fixa removida.');
      });
    }

    let recSaving = false;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (recSaving) return;
      const amount = FinApp.parseMoneyInput(document.getElementById('rec-amount').value);
      if (!Number.isFinite(amount) || amount <= 0) {
        showToast('Informe um valor válido.');
        return;
      }
      const submitBtn = form.querySelector('button[type="submit"]');
      recSaving = true;
      if (submitBtn) submitBtn.disabled = true;
      try {
        const day = Math.max(1, Math.min(31, parseInt(document.getElementById('rec-day').value, 10) || 1));
        await FinApp.db.put('recurring', {
          id: isEdit ? existing.id : FinApp.uid('rec'),
          type,
          description: document.getElementById('rec-desc').value.trim(),
          amount,
          dayOfMonth: day,
          categoryId: catSel.value,
          paymentMethod: document.getElementById('rec-pay').value,
          accountId: document.getElementById('rec-acc').value,
          active: true,
          isDemo: isEdit ? Boolean(existing.isDemo) : false
        });
        await reloadData();
        render();
        openRecurringManagerModal();
        showToast('Conta fixa salva!');
      } finally {
        recSaving = false;
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  let recurringLaunching = false;
  async function launchRecurringForMonth(rulesToLaunch, monthKey) {
    if (recurringLaunching) return;
    recurringLaunching = true;
    try {
      const existingIds = new Set(
        state.transactions
          .filter((t) => t.date && t.date.startsWith(monthKey) && t.recurringId)
          .map((t) => t.recurringId)
      );
      const [y, m] = monthKey.split('-').map(Number);
      const lastDay = new Date(y, m, 0).getDate();
      const todayIso = FinApp.todayISO();
      const toInsert = [];

      for (const r of rulesToLaunch) {
        if (existingIds.has(r.id)) continue;
        const day = Math.min(r.dayOfMonth || 1, lastDay);
        const txDate = `${monthKey}-${String(day).padStart(2, '0')}`;
        toInsert.push({
          id: FinApp.uid('tx'),
          type: r.type,
          amount: toAmt(r.amount),
          description: r.description,
          categoryId: r.categoryId,
          accountId: r.accountId,
          paymentMethod: r.paymentMethod || (r.type === 'income' ? 'transfer' : 'pix'),
          recurringId: r.id,
          date: txDate,
          paid: r.type === 'income' ? (txDate <= todayIso) : false,
          notes: 'Lançado pelas contas fixas',
          isDemo: false,
          createdAt: Date.now()
        });
      }

      if (!toInsert.length) {
        showToast('Todas já estão lançadas neste mês.');
        return;
      }
      await FinApp.db.putMany('transactions', toInsert);
      await reloadData();
      render();
      showToast(`${toInsert.length} ${toInsert.length === 1 ? 'conta lançada' : 'contas lançadas'} em ${FinApp.formatMonthShortYear(monthKey)}!`);
    } finally {
      recurringLaunching = false;
    }
  }

  /* ======================================================================
     Modal: Category (Create / Edit + Clickable Emoji Picker)
     ====================================================================== */
  function openCategoryModal(existing, presetType) {
    const isEdit = Boolean(existing);
    let selectedColor = isEdit ? existing.color : '#1F5648';
    let selectedIcon = isEdit ? (existing.icon || FinApp.suggestCategoryIcon(existing.name, '📌')) : '🏷️';
    const type = isEdit ? existing.type : (presetType || 'expense');

    const html = `
      <form class="form-stack" id="cat-form">
        <div class="field-row">
          <div class="field">
            <label for="cat-icon">Emoji</label>
            <input id="cat-icon" maxlength="4" value="${esc(selectedIcon)}" />
          </div>
          <div class="field">
            <label for="cat-type">Tipo</label>
            <select id="cat-type">
              <option value="expense" ${type === 'expense' ? 'selected' : ''}>Saída</option>
              <option value="income" ${type === 'income' ? 'selected' : ''}>Entrada</option>
            </select>
          </div>
        </div>
        <div class="field">
          <label for="cat-name">Nome da categoria</label>
          <input id="cat-name" required placeholder="Ex: Academia, Perfume, Pet, Viagem..." value="${isEdit ? esc(existing.name) : ''}" />
        </div>
        <div class="field">
          <label>Escolha um emoji rápido</label>
          <div class="emoji-picker" id="cat-emoji-picker">
            ${FinApp.CATEGORY_EMOJI_PICKER.map((em) => `
              <button type="button" class="emoji-opt ${em === selectedIcon ? 'selected' : ''}" data-emoji="${em}">${em}</button>
            `).join('')}
          </div>
        </div>
        <div class="field">
          <label>Cor</label>
          <div class="color-swatches">
            ${FinApp.SWATCH_COLORS.map((col) => `
              <button type="button" class="swatch ${col === selectedColor ? 'selected' : ''}" data-color="${col}" style="background:${col}" aria-label="${col}"></button>
            `).join('')}
          </div>
        </div>
        <div class="modal-actions">
          ${isEdit ? `<button type="button" class="btn btn-danger" id="btn-del-cat">Excluir</button>` : ''}
          <button type="submit" class="btn btn-primary" style="flex:1">Salvar categoria</button>
        </div>
      </form>
    `;

    openModal(isEdit ? 'Editar categoria' : 'Nova categoria', html);

    const form = document.getElementById('cat-form');
    const iconInp = document.getElementById('cat-icon');
    const nameInp = document.getElementById('cat-name');

    function syncEmojiHighlight(val) {
      form.querySelectorAll('[data-emoji]').forEach((b) => {
        b.classList.toggle('selected', b.dataset.emoji === val);
      });
    }

    form.querySelectorAll('[data-emoji]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedIcon = btn.dataset.emoji;
        iconInp.value = selectedIcon;
        syncEmojiHighlight(selectedIcon);
      });
    });

    nameInp.addEventListener('input', () => {
      if (!isEdit) {
        const auto = FinApp.suggestCategoryIcon(nameInp.value, '');
        if (auto) {
          selectedIcon = auto;
          iconInp.value = auto;
          syncEmojiHighlight(auto);
        }
      }
    });

    form.querySelectorAll('[data-color]').forEach((sw) => {
      sw.addEventListener('click', () => {
        selectedColor = sw.dataset.color;
        form.querySelectorAll('[data-color]').forEach((s) => s.classList.toggle('selected', s.dataset.color === selectedColor));
      });
    });

    if (isEdit) {
      document.getElementById('btn-del-cat').addEventListener('click', async () => {
        if (existing.id === 'cat-reserva' || existing.id === 'cat-resgate') {
          showToast('Essa categoria é usada pelas Metas e não pode ser removida.');
          return;
        }
        if (!confirm(`Excluir a categoria "${existing.name}"?`)) return;
        await FinApp.db.remove('categories', existing.id);
        if (state.budgets && Object.prototype.hasOwnProperty.call(state.budgets, existing.id)) {
          const nextBudgets = { ...state.budgets };
          delete nextBudgets[existing.id];
          await FinApp.db.putSetting('budgets-config', nextBudgets);
        }
        if (state.filters.categoryId === existing.id) state.filters.categoryId = 'all';
        await reloadData();
        closeModal();
        render();
        showToast('Categoria excluída.');
      });
    }

    let catSaving = false;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (catSaving) return;
      const name = nameInp.value.trim();
      if (!name) return;
      const submitBtn = form.querySelector('button[type="submit"]');
      catSaving = true;
      if (submitBtn) submitBtn.disabled = true;
      try {
        const finalIcon = iconInp.value.trim() || FinApp.suggestCategoryIcon(name, '📌');
        await FinApp.db.put('categories', {
          id: isEdit ? existing.id : FinApp.uid('cat'),
          name,
          type: document.getElementById('cat-type').value,
          icon: finalIcon,
          color: selectedColor
        });
        await reloadData();
        closeModal();
        render();
        showToast('Categoria salva!');
      } finally {
        catSaving = false;
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  /* ======================================================================
     Modal: Card Config (Limit, Closing Day, Due Day)
     ====================================================================== */
  function openCardConfigModal(acc) {
    const curKind = acc.kind || 'credit';
    openModal(`Configurar ${acc.name}`, `
      <form class="form-stack" id="card-cfg-form">
        <div class="field">
          <label for="cc-name">Nome</label>
          <input id="cc-name" type="text" required value="${esc(acc.name || '')}" />
        </div>
        <div class="field">
          <label for="cc-kind">Categoria / Tipo</label>
          <select id="cc-kind">
            <option value="credit" ${curKind === 'credit' ? 'selected' : ''}>Cartão de crédito</option>
            <option value="loan" ${curKind === 'loan' ? 'selected' : ''}>Empréstimo / Financiamento</option>
            <option value="checking" ${curKind === 'checking' ? 'selected' : ''}>Conta / Salário</option>
            <option value="savings" ${curKind === 'savings' ? 'selected' : ''}>Poupança / Reserva</option>
            <option value="cash" ${curKind === 'cash' ? 'selected' : ''}>Dinheiro / Carteira</option>
          </select>
        </div>
        <div class="field" id="cc-limit-field" ${curKind === 'credit' ? '' : 'hidden'}>
          <label for="cc-limit">Limite total do cartão (R$)</label>
          <input id="cc-limit" inputmode="decimal" placeholder="Ex: 3000,00" value="${fmtInputAmt(acc.limit)}" />
        </div>
        <div class="field-row" id="cc-dates-row" ${(curKind === 'credit' || curKind === 'loan') ? '' : 'hidden'}>
          <div class="field" id="cc-close-field" ${curKind === 'credit' ? '' : 'hidden'}>
            <label for="cc-close">Dia de fechamento</label>
            <input id="cc-close" type="number" min="1" max="31" placeholder="Ex: 10" value="${acc.closingDay || ''}" />
          </div>
          <div class="field">
            <label for="cc-due">Dia de vencimento</label>
            <input id="cc-due" type="number" min="1" max="31" placeholder="Ex: 17" value="${acc.dueDay || ''}" />
          </div>
        </div>
        <button type="submit" class="btn btn-primary btn-block">Salvar configuração</button>
      </form>
    `);

    const kindSel = document.getElementById('cc-kind');
    const limField = document.getElementById('cc-limit-field');
    const datesRow = document.getElementById('cc-dates-row');
    const closeField = document.getElementById('cc-close-field');
    const syncKindFields = () => {
      const k = kindSel.value;
      limField.hidden = k !== 'credit';
      datesRow.hidden = k !== 'credit' && k !== 'loan';
      closeField.hidden = k !== 'credit';
    };
    kindSel.addEventListener('change', syncKindFields);

    const cardCfgForm = document.getElementById('card-cfg-form');
    let cardCfgSaving = false;
    cardCfgForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (cardCfgSaving) return;
      const submitBtn = cardCfgForm.querySelector('button[type="submit"]');
      cardCfgSaving = true;
      if (submitBtn) submitBtn.disabled = true;
      try {
        const nextName = (document.getElementById('cc-name').value || '').trim() || acc.name;
        const nextKind = kindSel.value || curKind;
        const lim = FinApp.parseMoneyInput(document.getElementById('cc-limit').value);
        const closingDay = parseInt(document.getElementById('cc-close').value, 10) || null;
        const dueDay = parseInt(document.getElementById('cc-due').value, 10) || null;
        const nextRole = (FinApp.ACCOUNT_ROLE_LABELS && FinApp.ACCOUNT_ROLE_LABELS[nextKind]) || acc.role || '';
        await FinApp.db.put('accounts', {
          ...acc,
          name: nextName,
          kind: nextKind,
          role: nextRole,
          limit: nextKind === 'credit' && Number.isFinite(lim) && lim > 0 ? lim : 0,
          closingDay: nextKind === 'credit' && closingDay ? Math.max(1, Math.min(31, closingDay)) : null,
          dueDay: (nextKind === 'credit' || nextKind === 'loan') && dueDay ? Math.max(1, Math.min(31, dueDay)) : null
        });
        await reloadData();
        closeModal();
        render();
        showToast(nextKind !== curKind ? `${nextName} alterado para ${nextRole}!` : 'Conta atualizada!');
      } finally {
        cardCfgSaving = false;
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  /* ======================================================================
     Modal: Custom Investments / Goals (Create, Edit, Delete, Deposit/Withdraw)
     ====================================================================== */
  function openInvestmentFormModal(existing) {
    const isEdit = Boolean(existing);
    let selectedKind = isEdit ? (existing.kind || 'outro') : 'viagem';
    let selectedIcon = isEdit ? (FinApp.UI_ICONS[existing.icon] ? existing.icon : 'target') : 'plane';
    let selectedColor = isEdit ? (existing.color || '#1F5648') : '#1A4B5C';

    openModal(isEdit ? 'Editar objetivo' : 'Novo investimento ou meta', `
      <form class="form-stack" id="inv-form">
        <div class="field">
          <label for="inv-kind">Tipo</label>
          <select id="inv-kind">
            ${FinApp.INVESTMENT_KINDS.map((k) => `<option value="${esc(k.id)}" ${k.id === selectedKind ? 'selected' : ''}>${esc(k.label)}</option>`).join('')}
          </select>
        </div>

        <div class="field">
          <label for="inv-name">Nome</label>
          <input id="inv-name" required placeholder="Ex: Viagem, Notebook, Reserva..." value="${isEdit ? esc(existing.name) : ''}" />
        </div>

        <div class="field-row">
          <div class="field">
            <label for="inv-current">Valor atual (R$)</label>
            <input id="inv-current" inputmode="decimal" placeholder="0,00" value="${isEdit ? fmtInputAmt(existing.currentAmount) : ''}" />
          </div>
          <div class="field">
            <label for="inv-target">Meta (R$ opcional)</label>
            <input id="inv-target" inputmode="decimal" placeholder="Ex: 5000,00" value="${isEdit ? fmtInputAmt(existing.targetAmount) : ''}" />
          </div>
        </div>

        <div class="field">
          <label for="inv-notes">Observação (opcional)</label>
          <input id="inv-notes" placeholder="Ex: Para Dezembro, CDB liquidez diária..." value="${isEdit ? esc(existing.notes || '') : ''}" />
        </div>

        <div class="field">
          <label>Cor</label>
          <div class="color-swatches">
            ${FinApp.SWATCH_COLORS.map((col) => `
              <button type="button" class="swatch ${col === selectedColor ? 'selected' : ''}" data-color="${col}" style="background:${col}" aria-label="${col}"></button>
            `).join('')}
          </div>
        </div>

        <div class="modal-actions">
          ${isEdit ? `<button type="button" class="btn btn-danger" id="btn-del-inv">Remover</button>` : ''}
          <button type="submit" class="btn btn-primary" style="flex:1">${isEdit ? 'Salvar alterações' : 'Criar objetivo'}</button>
        </div>
      </form>
    `);

    const form = document.getElementById('inv-form');
    const kindSel = document.getElementById('inv-kind');

    kindSel.addEventListener('change', () => {
      selectedKind = kindSel.value;
      const preset = FinApp.INVESTMENT_KINDS.find((k) => k.id === selectedKind);
      if (preset) {
        selectedIcon = preset.icon;
        if (!isEdit) {
          selectedColor = preset.color;
          form.querySelectorAll('[data-color]').forEach((s) => s.classList.toggle('selected', s.dataset.color === selectedColor));
        }
      }
    });

    form.querySelectorAll('[data-color]').forEach((sw) => {
      sw.addEventListener('click', () => {
        selectedColor = sw.dataset.color;
        form.querySelectorAll('[data-color]').forEach((s) => s.classList.toggle('selected', s.dataset.color === selectedColor));
      });
    });

    if (isEdit) {
      document.getElementById('btn-del-inv').addEventListener('click', async () => {
        if (!confirm(`Remover "${existing.name}" da aba de Metas e Investimentos?`)) return;
        const next = (state.investments || []).filter((x) => x.id !== existing.id);
        await FinApp.db.putSetting('investments-config', next);
        await reloadData();
        closeModal();
        render();
        showToast('Objetivo removido.');
      });
    }

    let invSaving = false;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (invSaving) return;
      const name = document.getElementById('inv-name').value.trim();
      if (!name) return;
      const submitBtn = form.querySelector('button[type="submit"]');
      invSaving = true;
      if (submitBtn) submitBtn.disabled = true;
      try {
        const curRaw = FinApp.parseMoneyInput(document.getElementById('inv-current').value);
        const tgtRaw = FinApp.parseMoneyInput(document.getElementById('inv-target').value);
        const record = {
          id: isEdit ? existing.id : FinApp.uid('inv'),
          name,
          kind: selectedKind,
          icon: selectedIcon || 'target',
          color: selectedColor,
          currentAmount: Number.isFinite(curRaw) && curRaw >= 0 ? curRaw : 0,
          targetAmount: Number.isFinite(tgtRaw) && tgtRaw > 0 ? tgtRaw : 0,
          notes: document.getElementById('inv-notes').value.trim()
        };
        const list = [...(state.investments || [])];
        if (isEdit) {
          const idx = list.findIndex((x) => x.id === existing.id);
          if (idx >= 0) list[idx] = record;
        } else {
          list.push(record);
        }
        await FinApp.db.putSetting('investments-config', list);
        await reloadData();
        closeModal();
        render();
        showToast(isEdit ? 'Objetivo atualizado!' : 'Novo objetivo criado!');
      } finally {
        invSaving = false;
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  function openInvestmentMoveModal(inv, kind) {
    const isDeposit = kind === 'deposit';
    const currentAvail = toAmt(inv.currentAmount);
    openModal(isDeposit ? `Guardar em ${inv.name}` : `Resgatar de ${inv.name}`, `
      <form class="form-stack" id="inv-move-form">
        ${!isDeposit ? `<p class="small-note">Saldo disponível neste objetivo: <strong>${FinApp.formatBRL(currentAvail)}</strong></p>` : ''}
        <div class="field-row">
          <div class="field">
            <label for="im-amount">Valor (R$)</label>
            <input id="im-amount" inputmode="decimal" required placeholder="0,00" />
          </div>
          <div class="field">
            <label for="im-date">Data</label>
            <input id="im-date" type="date" required value="${FinApp.todayISO()}" />
          </div>
        </div>
        <div class="field">
          <label for="im-acc">Conta</label>
          <select id="im-acc">
            ${state.accounts.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('')}
          </select>
        </div>
        <label class="checkbox-row">
          <input id="im-sync-tx" type="checkbox" checked />
          <span>${isDeposit ? 'Descontar do meu saldo do mês (lançar saída)' : 'Somar no meu saldo do mês (lançar entrada)'}</span>
        </label>
        <button type="submit" class="btn btn-primary btn-block">${isDeposit ? 'Confirmar depósito' : 'Confirmar resgate'}</button>
      </form>
    `);

    let moveSaving = false;
    const moveForm = document.getElementById('inv-move-form');
    moveForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (moveSaving) return;
      const amount = FinApp.parseMoneyInput(document.getElementById('im-amount').value);
      if (!Number.isFinite(amount) || amount <= 0) {
        showToast('Informe um valor válido.');
        return;
      }
      const liveInv = (state.investments || []).find((x) => x.id === inv.id) || inv;
      const liveAvail = toAmt(liveInv.currentAmount);
      if (!isDeposit && amount > liveAvail) {
        showToast(`Valor maior que o saldo disponível (${FinApp.formatBRL(liveAvail)}).`);
        return;
      }
      const submitBtn = moveForm.querySelector('button[type="submit"]');
      moveSaving = true;
      if (submitBtn) submitBtn.disabled = true;
      try {
        const nextList = (state.investments || []).map((x) => {
          if (x.id !== inv.id) return x;
          const nextAmt = isDeposit
            ? Math.round((toAmt(x.currentAmount) + amount) * 100) / 100
            : Math.max(0, Math.round((toAmt(x.currentAmount) - amount) * 100) / 100);
          return { ...x, currentAmount: nextAmt };
        });
        await FinApp.db.putSetting('investments-config', nextList);

        if (document.getElementById('im-sync-tx').checked) {
          const date = document.getElementById('im-date').value || FinApp.todayISO();
          await FinApp.db.put('transactions', {
            id: FinApp.uid('tx'),
            type: isDeposit ? 'expense' : 'income',
            amount,
            date,
            description: `${isDeposit ? 'Depósito' : 'Resgate'}: ${inv.name}`,
            categoryId: isDeposit ? 'cat-reserva' : 'cat-resgate',
            accountId: document.getElementById('im-acc').value,
            paymentMethod: 'pix',
            paid: true,
            notes: '',
            isDemo: false,
            createdAt: Date.now()
          });
        }

        await reloadData();
        closeModal();
        render();
        showToast(isDeposit ? `Guardado em ${inv.name}!` : `Resgate registrado de ${inv.name}!`);
      } finally {
        moveSaving = false;
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  /* ======================================================================
     Modal: Monthly Budgets by Category
     ====================================================================== */
  function openBudgetsModal() {
    const expCats = state.categories.filter((c) => c.type === 'expense' && c.id !== 'cat-reserva');
    const limits = state.budgets || {};

    openModal('Orçamento mensal por categoria', `
      <form class="form-stack" id="budgets-form">
        <p class="small-note">Defina um teto mensal para as categorias que quiser acompanhar (deixe em branco para não limitar).</p>
        ${expCats.map((c) => `
          <div class="field-row" style="align-items:center">
            <label for="b-${esc(c.id)}" style="font-size:0.84rem;font-weight:600;color:var(--text);display:inline-flex;align-items:center;gap:6px">${FinApp.renderCategoryIcon(c, 15)} ${esc(c.name)}</label>
            <input id="b-${esc(c.id)}" data-budget-cat="${esc(c.id)}" inputmode="decimal" placeholder="Sem limite" value="${fmtInputAmt(limits[c.id])}" />
          </div>
        `).join('')}
        <button type="submit" class="btn btn-primary btn-block">Salvar orçamentos</button>
      </form>
    `);

    const budgetsForm = document.getElementById('budgets-form');
    let budgetsSaving = false;
    budgetsForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (budgetsSaving) return;
      const submitBtn = budgetsForm.querySelector('button[type="submit"]');
      budgetsSaving = true;
      if (submitBtn) submitBtn.disabled = true;
      try {
        const next = {};
        els.modalBody.querySelectorAll('[data-budget-cat]').forEach((inp) => {
          const val = FinApp.parseMoneyInput(inp.value);
          if (Number.isFinite(val) && val > 0) {
            next[inp.dataset.budgetCat] = val;
          }
        });
        await FinApp.db.putSetting('budgets-config', next);
        await reloadData();
        closeModal();
        render();
        showToast('Orçamentos salvos!');
      } finally {
        budgetsSaving = false;
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  /* ======================================================================
     Modal: Account / Bank
     ====================================================================== */
  function openAccountModal() {
    let selectedColor = '#2B3354';
    const html = `
      <form class="form-stack" id="acc-form">
        <div class="field">
          <label for="acc-name">Nome da conta ou cartão</label>
          <input id="acc-name" required placeholder="Ex: Inter, Caixa, C6..." />
        </div>
        <div class="field">
          <label for="acc-kind">Tipo</label>
          <select id="acc-kind">
            <option value="checking">Conta corrente / Salário</option>
            <option value="credit">Cartão de crédito</option>
            <option value="loan">Empréstimo</option>
            <option value="savings">Poupança / Reserva</option>
            <option value="cash">Dinheiro</option>
          </select>
        </div>
        <div class="field">
          <label>Cor</label>
          <div class="color-swatches">
            ${FinApp.SWATCH_COLORS.map((col) => `
              <button type="button" class="swatch ${col === selectedColor ? 'selected' : ''}" data-color="${col}" style="background:${col}" aria-label="${col}"></button>
            `).join('')}
          </div>
        </div>
        <button type="submit" class="btn btn-primary btn-block">Adicionar conta</button>
      </form>
    `;
    openModal('Nova conta / cartão', html);

    const form = document.getElementById('acc-form');
    form.querySelectorAll('[data-color]').forEach((sw) => {
      sw.addEventListener('click', () => {
        selectedColor = sw.dataset.color;
        form.querySelectorAll('[data-color]').forEach((s) => s.classList.toggle('selected', s.dataset.color === selectedColor));
      });
    });

    let accSaving = false;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (accSaving) return;
      const name = document.getElementById('acc-name').value.trim();
      if (!name) return;
      const submitBtn = form.querySelector('button[type="submit"]');
      accSaving = true;
      if (submitBtn) submitBtn.disabled = true;
      try {
        const kind = document.getElementById('acc-kind').value;
        await FinApp.db.put('accounts', {
          id: FinApp.uid('acc'),
          name,
          kind,
          role: FinApp.ACCOUNT_ROLE_LABELS[kind] || '',
          color: selectedColor,
          initial: name.slice(0, 2).toUpperCase()
        });
        await reloadData();
        closeModal();
        render();
        showToast('Conta adicionada!');
      } finally {
        accSaving = false;
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  /* ======================================================================
     Modal: Statement Import (CSV / OFX / PDF)
     ====================================================================== */
  let pendingImportAccountId = null;

  function openImportSetupModal() {
    const defaultAccId = pendingImportAccountId || (state.accounts[0] && state.accounts[0].id);
    openModal('Importar extrato', `
      <div class="form-stack">
        <p class="small-note">Escolha o banco ou cartão do arquivo. Você poderá revisar e desmarcar itens antes de salvar tudo.</p>
        <div class="field">
          <label for="imp-account">Conta ou cartão de destino</label>
          <select id="imp-account">
            ${state.accounts.map((a) => `<option value="${esc(a.id)}" ${a.id === defaultAccId ? 'selected' : ''}>${esc(a.name)} (${esc(a.role || '')})</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Formatos aceitos</label>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <span class="tx-badge pay">CSV (Excel / Bancos)</span>
            <span class="tx-badge pay">OFX / QFX</span>
            <span class="tx-badge pay">PDF (com texto)</span>
          </div>
        </div>
        <button type="button" class="btn btn-primary btn-block" id="btn-pick-statement">Escolher arquivo no aparelho</button>
        <p class="small-note" style="text-align:center">Se o PDF for imagem escaneada, exporte o extrato em <strong>CSV</strong> ou <strong>OFX</strong> pelo app do banco.</p>
      </div>
    `);

    document.getElementById('btn-pick-statement').addEventListener('click', () => {
      pendingImportAccountId = document.getElementById('imp-account').value;
      if (els.statementInput) els.statementInput.click();
    });
  }

  async function handleStatementFile(file) {
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      showToast('Arquivo muito grande (máx. 15 MB).');
      if (els.statementInput) els.statementInput.value = '';
      return;
    }
    const acc = state.accounts.find((a) => a.id === pendingImportAccountId) || state.accounts[0];
    if (!acc) return;

    openModal('Lendo arquivo...', `<p class="small-note" style="padding:18px 0;text-align:center">Analisando <strong>${esc(file.name)}</strong>, aguarde...</p>`);

    try {
      const result = await FinApp.importer.parseStatementFile(file, acc, state.transactions);
      const { rawItems, existingSigs, sig, isCreditInvoice } = result;
      if (!rawItems.length) {
        openModal('Nenhum lançamento encontrado', `
          <div class="form-stack">
            <p class="small-note">Não consegui identificar datas e valores nesse arquivo (${esc(file.name)}).</p>
            <p class="small-note">Dica: para maior precisão, exporte o extrato em formato <strong>OFX</strong> ou <strong>CSV</strong> direto do app do seu banco (Bradesco, Nubank, PicPay, Banco do Brasil ou Mercado Pago).</p>
            <button type="button" class="btn btn-primary btn-block" id="btn-imp-retry">Tentar outro arquivo</button>
          </div>
        `);
        document.getElementById('btn-imp-retry').addEventListener('click', openImportSetupModal);
        return;
      }

      const rows = rawItems.map((it, idx) => {
        const isDup = existingSigs.has(sig(it));
        const suggestedCat = FinApp.importer.suggestCategoryId(it.description, it.type, state.categories);
        const payMethod = FinApp.importer.detectPaymentMethod(it.description, acc);
        return { idx, ...it, isDup, checked: !isDup, categoryId: suggestedCat, paymentMethod: payMethod };
      });

      const dupCount = rows.filter((r) => r.isDup).length;
      const buildCatOpts = (type, selId) => state.categories
        .filter((c) => c.type === type)
        .map((c) => `<option value="${esc(c.id)}" ${c.id === selId ? 'selected' : ''}>${esc(c.name)}</option>`)
        .join('');

      openModal(`Revisar ${rows.length} itens`, `
        <form class="form-stack" id="imp-review-form">
          <p class="small-note">
            Destino: <strong>${esc(acc.name)}</strong> (${isCreditInvoice ? 'Fatura de cartão' : 'Extrato de conta'}).
            <span id="imp-dup-note">${dupCount > 0 ? `<br><strong>${dupCount}</strong> ${dupCount === 1 ? 'item já existe e foi desmarcado.' : 'itens já existem e foram desmarcados.'}` : ''}</span>
          </p>

          <label class="checkbox-row">
            <input id="imp-mark-paid" type="checkbox" ${isCreditInvoice ? '' : 'checked'} />
            <span>${isCreditInvoice ? 'Marcar itens como já pagos (fatura já quitada)' : 'Marcar lançamentos até hoje como pagos/recebidos'}</span>
          </label>

          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-imp-toggle-all">Marcar / Desmarcar todos</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-imp-flip">Inverter entradas/saídas</button>
          </div>

          <div class="import-preview-list" id="imp-preview-list">
            ${rows.map((r) => `
              <div class="import-row ${r.isDup ? 'dup' : ''}" data-imp-row="${r.idx}">
                <div class="import-row-top">
                  <input type="checkbox" data-imp-chk="${r.idx}" ${r.checked ? 'checked' : ''} />
                  <span class="import-row-desc" title="${esc(r.description)}">${esc(r.description)}</span>
                  <span class="dup-pill" data-imp-dup="${r.idx}" ${r.isDup ? '' : 'hidden'}>Já existe</span>
                </div>
                <div class="import-row-bottom">
                  <span class="text-muted">${FinApp.formatDateBR(r.date)}</span>
                  <select data-imp-cat="${r.idx}">
                    ${buildCatOpts(r.type, r.categoryId)}
                  </select>
                  <strong data-imp-amt="${r.idx}" class="${r.type === 'income' ? 'text-green' : 'text-red'}">${r.type === 'income' ? '+' : '-'}${FinApp.formatBRL(r.amount)}</strong>
                </div>
              </div>
            `).join('')}
          </div>

          <div class="modal-actions">
            <button type="button" class="btn btn-secondary" id="btn-imp-cancel">Cancelar</button>
            <button type="submit" class="btn btn-primary" style="flex:1" id="btn-imp-save">Importar selecionados</button>
          </div>
        </form>
      `);

      const form = document.getElementById('imp-review-form');
      const saveBtn = document.getElementById('btn-imp-save');
      const dupNote = document.getElementById('imp-dup-note');
      const updateBtnCount = () => {
        const count = form.querySelectorAll('[data-imp-chk]:checked').length;
        saveBtn.textContent = count > 0 ? `Importar ${count} ${count === 1 ? 'item' : 'itens'}` : 'Nenhum selecionado';
        saveBtn.disabled = count === 0;
      };
      updateBtnCount();
      form.querySelectorAll('[data-imp-chk]').forEach((chk) => chk.addEventListener('change', updateBtnCount));
      document.getElementById('btn-imp-cancel').addEventListener('click', closeModal);
      document.getElementById('btn-imp-toggle-all').addEventListener('click', () => {
        const chks = Array.from(form.querySelectorAll('[data-imp-chk]'));
        const shouldCheck = chks.some((c) => !c.checked);
        chks.forEach((c) => { c.checked = shouldCheck; });
        updateBtnCount();
      });
      document.getElementById('btn-imp-flip').addEventListener('click', () => {
        let nextDupCount = 0;
        rows.forEach((r) => {
          r.type = r.type === 'income' ? 'expense' : 'income';
          r.categoryId = FinApp.importer.suggestCategoryId(r.description, r.type, state.categories);
          r.isDup = existingSigs.has(sig(r));
          if (r.isDup) nextDupCount++;
          const rowEl = form.querySelector(`[data-imp-row="${r.idx}"]`);
          if (rowEl) rowEl.classList.toggle('dup', r.isDup);
          const dupEl = form.querySelector(`[data-imp-dup="${r.idx}"]`);
          if (dupEl) dupEl.hidden = !r.isDup;
          const chk = form.querySelector(`[data-imp-chk="${r.idx}"]`);
          if (chk) chk.checked = !r.isDup;
          const sel = form.querySelector(`[data-imp-cat="${r.idx}"]`);
          if (sel) sel.innerHTML = buildCatOpts(r.type, r.categoryId);
          const amt = form.querySelector(`[data-imp-amt="${r.idx}"]`);
          if (amt) {
            amt.className = r.type === 'income' ? 'text-green' : 'text-red';
            amt.textContent = `${r.type === 'income' ? '+' : '-'}${FinApp.formatBRL(r.amount)}`;
          }
        });
        if (dupNote) {
          dupNote.innerHTML = nextDupCount > 0
            ? `<br><strong>${nextDupCount}</strong> ${nextDupCount === 1 ? 'item já existe e foi desmarcado.' : 'itens já existem e foram desmarcados.'}`
            : '';
        }
        updateBtnCount();
        showToast('Sinais invertidos (entradas ↔ saídas).');
      });

      let impSaving = false;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (impSaving) return;
        const todayIso = FinApp.todayISO();
        const markPaid = Boolean(document.getElementById('imp-mark-paid') && document.getElementById('imp-mark-paid').checked);
        const toInsert = [];
        rows.forEach((r) => {
          const chk = form.querySelector(`[data-imp-chk="${r.idx}"]`);
          if (!chk || !chk.checked) return;
          const catSel = form.querySelector(`[data-imp-cat="${r.idx}"]`);
          toInsert.push({
            id: FinApp.uid('imp'),
            type: r.type,
            amount: r.amount,
            date: r.date,
            description: r.description,
            categoryId: catSel ? catSel.value : r.categoryId,
            accountId: acc.id,
            paymentMethod: r.paymentMethod,
            paid: markPaid && (!r.date || r.date <= todayIso),
            notes: `Importado de ${file.name}`,
            isDemo: false,
            createdAt: Date.now() + r.idx
          });
        });

        if (!toInsert.length) return;
        const submitBtn = form.querySelector('button[type="submit"]');
        impSaving = true;
        if (submitBtn) submitBtn.disabled = true;
        try {
          await FinApp.db.putMany('transactions', toInsert);
          state.currentMonth = toInsert[0].date.slice(0, 7);
          await reloadData();
          closeModal();
          render();
          showToast(`${toInsert.length} ${toInsert.length === 1 ? 'lançamento importado' : 'lançamentos importados'}!`);
        } finally {
          impSaving = false;
          if (submitBtn) submitBtn.disabled = false;
        }
      });
    } catch (err) {
      openModal('Erro ao ler extrato', `
        <div class="form-stack">
          <p class="small-note">${esc((err && err.message) || 'Não foi possível ler este arquivo.')}</p>
          <button type="button" class="btn btn-primary btn-block" id="btn-imp-retry2">Voltar</button>
        </div>
      `);
      document.getElementById('btn-imp-retry2').addEventListener('click', openImportSetupModal);
    } finally {
      if (els.statementInput) els.statementInput.value = '';
    }
  }

  /* ======================================================================
     Backup Export / Import
     ====================================================================== */
  async function handleExport() {
    try {
      const payload = await FinApp.db.exportBackup();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `jr-finance-backup-${FinApp.todayISO()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Backup exportado!');
    } catch (_) {
      showToast('Não foi possível exportar o backup.');
    }
  }

  async function handleImportFile(file) {
    if (!file) return;
    let parsed = null;
    try {
      const text = await file.text();
      parsed = JSON.parse(text);
    } catch (_) {
      showToast('Arquivo inválido. Use um backup JSON do JR Finance.');
      els.importInput.value = '';
      return;
    }
    try {
      if (!confirm('Importar este backup vai substituir os dados atuais. Deseja continuar?')) return;
      await FinApp.db.importBackup(parsed);
      await reloadData();
      render();
      showToast('Backup restaurado com sucesso!');
    } catch (err) {
      await reloadData().catch(() => {});
      render();
      showToast((err && err.message) || 'Backup salvo localmente, mas não foi possível enviar à nuvem agora.');
    } finally {
      els.importInput.value = '';
    }
  }

  /* ======================================================================
     Global Event Wiring
     ====================================================================== */
  const OFFLINE_PREF_KEY = 'financas_azul_offline_mode_v1';
  let authMode = 'login';
  let pendingRecoveryToken = null;

  function showAuthScreen(mode) {
    authMode = mode || 'login';
    const screen = document.getElementById('auth-screen');
    if (!screen) return;
    screen.hidden = false;
    updateAuthUI();
  }

  function hideAuthScreen() {
    const screen = document.getElementById('auth-screen');
    if (screen) screen.hidden = true;
  }

  function openProfileModal() {
    const prof = state.userProfile || { name: '', greeting: 'Bem-vinda', photo: '' };
    let pendingPhoto = prof.photo || '';
    const renderPreview = () => {
      const box = document.getElementById('prof-photo-preview');
      const rmBtn = document.getElementById('prof-photo-remove');
      if (box) {
        box.innerHTML = pendingPhoto
          ? `<img src="${esc(pendingPhoto)}" alt="Foto" class="user-avatar-lg" />`
          : `<span class="user-avatar-lg initials">${esc(((prof.name || 'J').trim().slice(0, 1) || 'J').toUpperCase())}</span>`;
      }
      if (rmBtn) rmBtn.hidden = !pendingPhoto;
    };

    openModal('Seu perfil e foto', `
      <form class="form-stack" id="profile-form">
        <div class="prof-photo-row">
          <div id="prof-photo-preview"></div>
          <div style="display:flex;flex-direction:column;gap:6px;flex:1">
            <label class="btn btn-secondary btn-sm" for="prof-photo-input" style="cursor:pointer;text-align:center">Escolher foto</label>
            <input id="prof-photo-input" type="file" accept="image/*" hidden />
            <button type="button" class="btn btn-danger btn-sm" id="prof-photo-remove" ${!pendingPhoto ? 'hidden' : ''}>Remover foto</button>
          </div>
        </div>
        <div class="field">
          <label for="prof-sex">Sexo</label>
          <select id="prof-sex">
            <option value="F" ${(prof.sex === 'F' || (!prof.sex && prof.greeting === 'Bem-vinda')) ? 'selected' : ''}>Feminino</option>
            <option value="M" ${(prof.sex === 'M' || (!prof.sex && prof.greeting === 'Bem-vindo')) ? 'selected' : ''}>Masculino</option>
            <option value="O" ${(prof.sex === 'O' || (!prof.sex && prof.greeting === 'Olá')) ? 'selected' : ''}>Prefiro não informar</option>
          </select>
        </div>
        <div class="field">
          <label for="prof-name">Nome exibido na tela inicial</label>
          <input id="prof-name" required placeholder="Seu nome" value="${esc(prof.name || (state.user && state.user.full_name) || '')}" />
        </div>
        <button type="submit" class="btn btn-primary btn-block">Salvar perfil</button>
      </form>
    `);

    renderPreview();

    const fileInp = document.getElementById('prof-photo-input');
    if (fileInp) {
      fileInp.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            const size = 160;
            const canvas = document.createElement('canvas');
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext('2d');
            const minSide = Math.min(img.width, img.height);
            const sx = (img.width - minSide) / 2;
            const sy = (img.height - minSide) / 2;
            ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
            pendingPhoto = canvas.toDataURL('image/jpeg', 0.8);
            renderPreview();
          };
          img.src = String(reader.result || '');
        };
        reader.readAsDataURL(file);
      });
    }

    const rmBtn = document.getElementById('prof-photo-remove');
    if (rmBtn) {
      rmBtn.addEventListener('click', () => {
        pendingPhoto = '';
        renderPreview();
      });
    }

    const profileForm = document.getElementById('profile-form');
    let profileSaving = false;
    profileForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (profileSaving) return;
      const submitBtn = profileForm.querySelector('button[type="submit"]');
      profileSaving = true;
      if (submitBtn) submitBtn.disabled = true;
      try {
        const sexVal = document.getElementById('prof-sex').value;
        const nameVal = document.getElementById('prof-name').value.trim();
        const autoGreeting = FinApp.resolveGreeting ? FinApp.resolveGreeting({ sex: sexVal }, nameVal) : 'Olá';
        const next = {
          sex: sexVal,
          greeting: autoGreeting,
          name: nameVal,
          photo: pendingPhoto
        };
        await FinApp.db.putSetting('user-profile', next);
        state.userProfile = next;
        try {
          localStorage.setItem('jr_finance_cached_profile_v1', JSON.stringify({ sex: next.sex, greeting: next.greeting, name: next.name }));
        } catch (_) {}
        closeModal();
        render();
        showToast('Perfil atualizado!');
      } finally {
        profileSaving = false;
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  function updateAuthUI() {
    document.querySelectorAll('.auth-tab').forEach((t) => {
      t.classList.toggle('active', t.dataset.authMode === authMode);
    });
    const nameField = document.getElementById('auth-name-field');
    const emailField = document.getElementById('auth-email-field');
    const passField = document.getElementById('auth-password-field');
    const passLabel = document.getElementById('auth-password-label');
    const passInp = document.getElementById('auth-password');
    const passConfirmField = document.getElementById('auth-password-confirm-field');
    const passConfirmInp = document.getElementById('auth-password-confirm');
    const emailInp = document.getElementById('auth-email');
    const submitBtn = document.getElementById('auth-submit-btn');
    const forgotBtn = document.getElementById('auth-forgot-btn');
    const errEl = document.getElementById('auth-error');
    const okEl = document.getElementById('auth-success');
    if (errEl) errEl.hidden = true;
    if (okEl) okEl.hidden = true;
    if (emailInp && !emailInp.value && FinApp.cloud && FinApp.cloud.getLastEmail) {
      emailInp.value = FinApp.cloud.getLastEmail();
    }

    if (authMode === 'login') {
      if (nameField) nameField.hidden = true;
      if (emailField) emailField.hidden = false;
      if (emailInp) emailInp.required = true;
      if (passField) passField.hidden = false;
      if (passLabel) passLabel.textContent = 'Senha';
      if (passInp) { passInp.required = true; passInp.autocomplete = 'current-password'; }
      if (passConfirmField) passConfirmField.hidden = true;
      if (passConfirmInp) { passConfirmInp.required = false; passConfirmInp.value = ''; }
      if (submitBtn) submitBtn.textContent = 'Entrar';
      if (forgotBtn) forgotBtn.hidden = false;
    } else if (authMode === 'signup') {
      if (nameField) nameField.hidden = false;
      if (emailField) emailField.hidden = false;
      if (emailInp) emailInp.required = true;
      if (passField) passField.hidden = false;
      if (passLabel) passLabel.textContent = 'Senha';
      if (passInp) { passInp.required = true; passInp.autocomplete = 'new-password'; }
      if (passConfirmField) passConfirmField.hidden = true;
      if (passConfirmInp) { passConfirmInp.required = false; passConfirmInp.value = ''; }
      if (submitBtn) submitBtn.textContent = 'Criar minha conta';
      if (forgotBtn) forgotBtn.hidden = true;
    } else if (authMode === 'update-password') {
      if (nameField) nameField.hidden = true;
      if (emailField) emailField.hidden = true;
      if (emailInp) emailInp.required = false;
      if (passField) passField.hidden = false;
      if (passLabel) passLabel.textContent = 'Nova senha';
      if (passInp) { passInp.required = true; passInp.autocomplete = 'new-password'; passInp.value = ''; }
      if (passConfirmField) passConfirmField.hidden = false;
      if (passConfirmInp) { passConfirmInp.required = true; passConfirmInp.value = ''; }
      if (submitBtn) submitBtn.textContent = 'Salvar nova senha';
      if (forgotBtn) forgotBtn.hidden = true;
    } else {
      if (nameField) nameField.hidden = true;
      if (emailField) emailField.hidden = false;
      if (emailInp) emailInp.required = true;
      if (passField) passField.hidden = true;
      if (passLabel) passLabel.textContent = 'Senha';
      if (passInp) passInp.required = false;
      if (passConfirmField) passConfirmField.hidden = true;
      if (passConfirmInp) { passConfirmInp.required = false; passConfirmInp.value = ''; }
      if (submitBtn) submitBtn.textContent = 'Enviar link de recuperação';
      if (forgotBtn) forgotBtn.hidden = true;
    }
  }

  function showAuthMsg(type, msg) {
    const errEl = document.getElementById('auth-error');
    const okEl = document.getElementById('auth-success');
    if (type === 'error') {
      if (okEl) okEl.hidden = true;
      if (errEl) { errEl.textContent = msg; errEl.hidden = false; }
    } else {
      if (errEl) errEl.hidden = true;
      if (okEl) { okEl.textContent = msg; okEl.hidden = false; }
    }
  }

  const PENDING_MIGRATION_KEY = 'jr_finance_pending_migration_v1';
  const NOTIF_READ_AT_KEY = 'jr_finance_notif_read_at_v1';

  function hasPendingMigrationFlag() {
    try { return localStorage.getItem(PENDING_MIGRATION_KEY) === '1'; } catch (_) { return false; }
  }

  function setPendingMigrationFlag(on) {
    try {
      if (on) localStorage.setItem(PENDING_MIGRATION_KEY, '1');
      else localStorage.removeItem(PENDING_MIGRATION_KEY);
    } catch (_) {}
  }

  function clearUserResidues(opts) {
    const keepEmail = String((opts && opts.keepMatchingPendingEmail) || '').trim().toLowerCase();
    const clearLastEmail = Boolean(opts && opts.clearLastEmail);
    setPendingMigrationFlag(false);
    try { localStorage.removeItem(NOTIF_READ_AT_KEY); } catch (_) {}
    try { localStorage.removeItem('jr_finance_cached_profile_v1'); } catch (_) {}
    try { localStorage.removeItem('jr_finance_push_prompted_v1'); } catch (_) {}
    try {
      if (keepEmail) {
        const rawPending = localStorage.getItem('jr_finance_pending_profile');
        if (rawPending) {
          let matches = false;
          try {
            const parsed = JSON.parse(rawPending);
            matches = Boolean(parsed && parsed.email && String(parsed.email).trim().toLowerCase() === keepEmail);
          } catch (_) {}
          if (!matches) localStorage.removeItem('jr_finance_pending_profile');
        }
      } else {
        localStorage.removeItem('jr_finance_pending_profile');
      }
    } catch (_) {}
    if (FinApp.push && FinApp.push.clearCachedNotifications) {
      FinApp.push.clearCachedNotifications();
    }
    if (clearLastEmail) {
      if (FinApp.cloud && FinApp.cloud.setLastEmail) FinApp.cloud.setLastEmail('');
      const emailEl = document.getElementById('auth-email');
      if (emailEl) emailEl.value = '';
    }
    const passEl = document.getElementById('auth-password');
    if (passEl) passEl.value = '';
    state.userProfile = { name: '', greeting: 'Bem-vinda' };
    state.pendingLocalMigration = null;
    state.notifications = [];
    state.pushRecipients = [];
    state.pushSubscribed = false;
    state.filters = { search: '', type: 'all', accountId: 'all', categoryId: 'all', paymentMethod: 'all' };
    state.selectedCardMonths = {};
    state.cardSelectMode = {};
    state.selectedTxIds = [];
    state.sumSelectMode = false;
    state.sumSelectedIds = [];
    updateNotifBadge();
  }

  function isUntouchedDefaultInvestmentSeed(list) {
    if (!Array.isArray(list) || list.length === 0) return true;
    if (list.length !== 1) return false;
    const inv = list[0];
    if (!inv || typeof inv !== 'object') return true;
    return (
      inv.id === 'inv-reserva' &&
      inv.name === 'Reserva de emergência' &&
      toAmt(inv.currentAmount) === 0 &&
      toAmt(inv.targetAmount) === 6000
    );
  }

  function snapshotHasMeaningfulLocalData(snap) {
    if (!snap) return false;
    if ((snap.transactions || []).length > 0) return true;
    if ((snap.recurring || []).length > 0) return true;
    const defaultAccIds = new Set((FinApp.DEFAULT_ACCOUNTS || []).map((a) => a.id));
    if ((snap.accounts || []).some((a) => a && !defaultAccIds.has(a.id))) return true;
    for (const s of (snap.settings || [])) {
      if (!s || !s.value) continue;
      if (s.id === 'budgets-config' && typeof s.value === 'object') {
        if (Object.values(s.value).some((v) => toAmt(v) > 0)) return true;
      } else if (s.id === 'reserve-config' && typeof s.value === 'object') {
        if (toAmt(s.value.initialBalance) > 0 || toAmt(s.value.targetAmount) > 0) return true;
      } else if (s.id === 'investments-config' && Array.isArray(s.value)) {
        if (!isUntouchedDefaultInvestmentSeed(s.value)) return true;
      }
    }
    return false;
  }

  async function applyPulledCloudData(cloudData) {
    const cloudHasTx = (cloudData.transactions || []).length > 0;
    const cloudHasCats = (cloudData.categories || []).length > 0;
    const cloudHasAccs = (cloudData.accounts || []).length > 0;
    const cloudHasRec = (cloudData.recurring || []).length > 0;
    const cloudDefaultsSeeded = (cloudData.settings || []).some(
      (s) => s && s.id === 'defaults-seeded' && s.value === true
    );
    if (!cloudHasTx && !cloudHasCats && !cloudHasAccs && !cloudHasRec && !cloudDefaultsSeeded) {
      const seededFlag = { id: 'defaults-seeded', value: true };
      const mergedSettings = [...(cloudData.settings || []), seededFlag];
      await FinApp.db.replaceLocalAll({
        transactions: [],
        categories: FinApp.DEFAULT_CATEGORIES,
        accounts: FinApp.DEFAULT_ACCOUNTS,
        recurring: [],
        settings: mergedSettings
      });
      await Promise.all([
        FinApp.cloud.upsertRecords('categories', FinApp.DEFAULT_CATEGORIES),
        FinApp.cloud.upsertRecords('accounts', FinApp.DEFAULT_ACCOUNTS),
        FinApp.cloud.upsertRecords('settings', [seededFlag])
      ]).catch(() => {});
      return;
    }
    await FinApp.db.replaceLocalAll(cloudData);
    if (!cloudDefaultsSeeded && (cloudHasTx || cloudHasAccs || cloudHasCats)) {
      await FinApp.db.putLocal('settings', { id: 'defaults-seeded', value: true });
    }
  }

  async function syncCloudForSession(session, opts) {
    const isBg = Boolean(opts && opts.background);
    const writeStart = FinApp.db.getLocalWriteCounter ? FinApp.db.getLocalWriteCounter() : 0;
    const prevUid = FinApp.cloud.getLastUserId();
    const localSnap = await FinApp.db.snapshotLocal();
    const isSameUser = prevUid === session.user.id;
    const hasLocalData = snapshotHasMeaningfulLocalData(localSnap);
    const cameFromLocalOnly = (!prevUid && hasLocalData) || hasPendingMigrationFlag();

    // Switching accounts: clear previous user's local data & pending queue BEFORE fetching cloud!
    if (!isSameUser && prevUid) {
      if (FinApp.db.clearPendingSync) FinApp.db.clearPendingSync();
      clearUserResidues({
        keepMatchingPendingEmail: (session.user && session.user.email) || '',
        clearLastEmail: false
      });
      await FinApp.db.clearAllLocal();
    }

    // Never overwrite local data while the user hasn't decided on a pending offline->cloud migration
    if (hasPendingMigrationFlag()) {
      state.pendingLocalMigration = localSnap;
      return false;
    }

    // Flush any unsynced local edits BEFORE pulling cloud state so updates/reloads never lose data!
    if (isSameUser && FinApp.db.flushPendingSync) {
      await FinApp.db.flushPendingSync();
      if (FinApp.db.hasPendingSync && FinApp.db.hasPendingSync()) {
        return false;
      }
    }

    try {
      const cloudData = await FinApp.cloud.fetchAllRecords();
      // Never overwrite fresh edits the user made while sync was in flight
      if (
        (FinApp.db.getLocalWriteCounter && FinApp.db.getLocalWriteCounter() !== writeStart) ||
        (isSameUser && FinApp.db.hasPendingSync && FinApp.db.hasPendingSync())
      ) {
        return false;
      }
      const cloudHasTx = cloudData.transactions.length > 0;
      const cloudDefaultsSeeded = (cloudData.settings || []).some(
        (s) => s && s.id === 'defaults-seeded' && s.value === true
      );

      if (cameFromLocalOnly && !cloudHasTx) {
        state.pendingLocalMigration = localSnap;
        setPendingMigrationFlag(true);
      } else if (cameFromLocalOnly && cloudHasTx) {
        const keepLocal = confirm(
          'Você tem dados salvos apenas neste aparelho e esta conta já possui lançamentos na nuvem.\n\nClique em OK para manter os dados da nuvem, ou Cancelar para manter os dados deste aparelho para enviar depois.'
        );
        if (!keepLocal) {
          state.pendingLocalMigration = localSnap;
          setPendingMigrationFlag(true);
          return false;
        }
        setPendingMigrationFlag(false);
        await FinApp.db.replaceLocalAll(cloudData);
        if (!cloudDefaultsSeeded && (cloudHasTx || cloudData.accounts.length > 0 || cloudData.categories.length > 0)) {
          await FinApp.db.putLocal('settings', { id: 'defaults-seeded', value: true });
        }
        state.pendingLocalMigration = null;
        FinApp.cloud.setLastUserId(session.user.id);
      } else if (!cloudHasTx && !cloudData.categories.length && !cloudData.accounts.length && !cloudDefaultsSeeded) {
        const seededFlag = { id: 'defaults-seeded', value: true };
        await FinApp.db.replaceLocalAll({
          transactions: [],
          categories: FinApp.DEFAULT_CATEGORIES,
          accounts: FinApp.DEFAULT_ACCOUNTS,
          recurring: [],
          settings: [seededFlag]
        });
        await Promise.all([
          FinApp.cloud.upsertRecords('categories', FinApp.DEFAULT_CATEGORIES),
          FinApp.cloud.upsertRecords('accounts', FinApp.DEFAULT_ACCOUNTS),
          FinApp.cloud.upsertRecords('settings', [seededFlag])
        ]);
        state.pendingLocalMigration = null;
        FinApp.cloud.setLastUserId(session.user.id);
      } else {
        await FinApp.db.replaceLocalAll(cloudData);
        // Preserve user's exact bank/card & category setup — never resurrect deleted defaults!
        if (!cloudDefaultsSeeded && (cloudHasTx || cloudData.accounts.length > 0 || cloudData.categories.length > 0)) {
          await FinApp.db.putLocal('settings', { id: 'defaults-seeded', value: true });
        }
        state.pendingLocalMigration = null;
        FinApp.cloud.setLastUserId(session.user.id);
      }
      return true;
    } catch (err) {
      if (!isBg) {
        showToast((err && err.message) || 'Modo offline: usando dados salvos neste aparelho.');
      }
      return false;
    }
  }

  function stopSessionRefreshTimer() {
    if (sessionRefreshTimer) {
      clearInterval(sessionRefreshTimer);
      sessionRefreshTimer = null;
    }
  }

  async function enterCloudSession(session, opts) {
    const instantLocal = Boolean(opts && opts.instantLocal);
    state.user = session.user;
    state.offlineMode = false;
    try { localStorage.removeItem(OFFLINE_PREF_KEY); } catch (_) {}

    FinApp.db.setCloudSync(true, () => {
      showToast('Sem conexão: alteração salva só neste aparelho por enquanto.');
    });

    const finalizeSessionUI = async () => {
      hideAuthScreen();
      stopSessionRefreshTimer();
      sessionRefreshTimer = setInterval(() => {
        if (state.user && FinApp.cloud) {
          FinApp.cloud.ensureValidSession()
            .then((fresh) => {
              if (!fresh && state.user) {
                stopSessionRefreshTimer();
                state.user = null;
                FinApp.db.setCloudSync(false);
                showAuthScreen('login');
                showToast('Sua sessão expirou. Entre novamente.');
              }
            })
            .catch(() => {});
        }
      }, 20 * 60 * 1000);
      await reloadData();
      try {
        const pendingProfRaw = localStorage.getItem('jr_finance_pending_profile');
        if (pendingProfRaw) {
          const pendingProf = JSON.parse(pendingProfRaw);
          localStorage.removeItem('jr_finance_pending_profile');
          const sessionEmail = String((session.user && session.user.email) || '').trim().toLowerCase();
          const pendingEmail = String((pendingProf && pendingProf.email) || '').trim().toLowerCase();
          if (pendingProf && (!pendingEmail || pendingEmail === sessionEmail) && (pendingProf.name || pendingProf.greeting)) {
            const cleanProf = {
              sex: pendingProf.sex || '',
              greeting: pendingProf.greeting || '',
              name: pendingProf.name || ''
            };
            await FinApp.db.putSetting('user-profile', cleanProf);
            state.userProfile = cleanProf;
          }
        }
      } catch (_) {}
      updateWelcomeSplashName();
      render();
      loadNotifications();
    };

    const prevUid = FinApp.cloud.getLastUserId();
    if (instantLocal && prevUid === session.user.id) {
      // Paint cached local data IMMEDIATELY (~20ms), then sync cloud silently in background!
      await finalizeSessionUI();
      FinApp.cloud.ensureValidSession()
        .then((freshSession) => {
          if (!freshSession) {
            stopSessionRefreshTimer();
            state.user = null;
            FinApp.db.setCloudSync(false);
            showAuthScreen('login');
            showToast('Sua sessão expirou. Entre novamente.');
            return false;
          }
          return syncCloudForSession(freshSession, { background: true });
        })
        .then(async (updated) => {
          if (updated) {
            await reloadData();
            updateWelcomeSplashName();
            render();
          }
        })
        .catch(() => {});
      return true;
    }

    const ok = await syncCloudForSession(session, { background: false });
    if (!ok && prevUid && prevUid !== session.user.id) {
      stopSessionRefreshTimer();
      if (FinApp.cloud && FinApp.cloud.clearLocalSession) FinApp.cloud.clearLocalSession();
      state.user = null;
      FinApp.db.setCloudSync(false);
      showAuthScreen('login');
      showToast('Não foi possível carregar sua conta agora. Verifique a internet e tente novamente.');
      return false;
    }
    await finalizeSessionUI();
    return true;
  }

  function bindAuthEvents() {
    const form = document.getElementById('auth-form');
    if (!form) return;

    document.querySelectorAll('.auth-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        pendingRecoveryToken = null;
        authMode = tab.dataset.authMode;
        updateAuthUI();
      });
    });

    const sexSeg = document.getElementById('auth-sex-seg');
    const sexInput = document.getElementById('auth-sex');
    if (sexSeg && sexInput) {
      sexSeg.querySelectorAll('.auth-sex-opt').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = btn.dataset.sex || 'F';
          sexInput.value = val;
          sexSeg.querySelectorAll('.auth-sex-opt').forEach((b) => {
            const on = b === btn;
            b.classList.toggle('active', on);
            b.setAttribute('aria-checked', on ? 'true' : 'false');
          });
        });
      });
    }

    document.getElementById('auth-forgot-btn').addEventListener('click', () => {
      authMode = 'reset';
      updateAuthUI();
    });

    document.getElementById('auth-offline-btn').addEventListener('click', async () => {
      if (sessionRefreshTimer) {
        clearInterval(sessionRefreshTimer);
        sessionRefreshTimer = null;
      }
      const prevUid = FinApp.cloud && FinApp.cloud.getLastUserId ? FinApp.cloud.getLastUserId() : '';
      const hadSession = Boolean(FinApp.cloud && FinApp.cloud.getSession && FinApp.cloud.getSession());
      if (FinApp.cloud && FinApp.cloud.clearLocalSession) FinApp.cloud.clearLocalSession();
      state.user = null;
      state.offlineMode = true;
      FinApp.db.setCloudSync(false);
      if (prevUid || hadSession) {
        if (FinApp.db.clearPendingSync) FinApp.db.clearPendingSync();
        clearUserResidues({ clearLastEmail: true });
        if (FinApp.cloud && FinApp.cloud.setLastUserId) FinApp.cloud.setLastUserId('');
        await FinApp.db.clearAllLocal();
        await FinApp.db.init();
      } else {
        if (FinApp.push && FinApp.push.clearCachedNotifications) FinApp.push.clearCachedNotifications();
        state.notifications = [];
        state.pushRecipients = [];
        updateNotifBadge();
      }
      try { localStorage.setItem(OFFLINE_PREF_KEY, '1'); } catch (_) {}
      hideAuthScreen();
      await reloadData();
      render();
      showToast('Usando apenas neste aparelho.');
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('auth-email').value.trim();
      const password = document.getElementById('auth-password').value;
      const submitBtn = document.getElementById('auth-submit-btn');
      const prevTxt = submitBtn.textContent;
      const modeAtSubmit = authMode;
      submitBtn.disabled = true;
      submitBtn.textContent = 'Aguarde...';

      try {
        if (authMode === 'login') {
          const session = await FinApp.cloud.signIn(email, password);
          const entered = await enterCloudSession(session);
          if (!entered) {
            showAuthMsg('error', 'Não foi possível carregar sua conta agora. Verifique a internet e tente novamente.');
            return;
          }
          setupAutoPushSubscription();
          showWelcomeSplash();
          showToast('Bem-vindo(a)!');
        } else if (authMode === 'signup') {
          const fullName = (document.getElementById('auth-name').value || '').trim();
          const sexVal = (document.getElementById('auth-sex') && document.getElementById('auth-sex').value) || '';
          const autoGreeting = FinApp.resolveGreeting ? FinApp.resolveGreeting({ sex: sexVal }, fullName) : 'Olá';
          const result = await FinApp.cloud.signUp(email, password, fullName, sexVal);
          if (result.needsConfirmation) {
            try { localStorage.setItem('jr_finance_pending_profile', JSON.stringify({ email: email.toLowerCase(), sex: sexVal, greeting: autoGreeting, name: fullName })); } catch (_) {}
            showAuthMsg('success', 'Conta criada! Verifique seu e-mail para confirmar o cadastro e depois clique em Entrar.');
          } else {
            const entered = await enterCloudSession(result.session);
            if (!entered) {
              showAuthMsg('error', 'Conta criada, mas não foi possível sincronizar agora. Verifique a internet e entre novamente.');
              return;
            }
            setupAutoPushSubscription();
            if (fullName || sexVal) {
              const prof = { sex: sexVal, greeting: autoGreeting, name: fullName };
              await FinApp.db.putSetting('user-profile', prof);
              state.userProfile = prof;
              render();
            }
            showWelcomeSplash();
            showToast('Conta criada e conectada!');
          }
        } else if (authMode === 'update-password') {
          const confirmPass = (document.getElementById('auth-password-confirm') && document.getElementById('auth-password-confirm').value) || '';
          if (password.length < 6) {
            throw new Error('A senha precisa ter pelo menos 6 caracteres.');
          }
          if (password !== confirmPass) {
            throw new Error('As duas senhas não coincidem.');
          }
          const updated = await FinApp.cloud.updatePassword(password, pendingRecoveryToken);
          pendingRecoveryToken = null;
          const passEl = document.getElementById('auth-password');
          const confEl = document.getElementById('auth-password-confirm');
          const emailEl = document.getElementById('auth-email');
          if (passEl) passEl.value = '';
          if (confEl) confEl.value = '';
          if (emailEl && updated && updated.email) emailEl.value = updated.email;
          authMode = 'login';
          updateAuthUI();
          showAuthMsg('success', 'Senha redefinida com sucesso! Agora entre com sua nova senha.');
        } else {
          await FinApp.cloud.resetPassword(email);
          showAuthMsg('success', 'Se este e-mail tiver cadastro, enviamos um link para redefinir sua senha.');
        }
      } catch (err) {
        showAuthMsg('error', (err && err.message) || 'Erro ao autenticar.');
      } finally {
        submitBtn.disabled = false;
        if (authMode === modeAtSubmit) submitBtn.textContent = prevTxt;
      }
    });
  }

  function bindGlobalEvents() {
    els.navItems.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.tab = btn.dataset.target;
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    document.getElementById('btn-prev-month').addEventListener('click', () => {
      state.currentMonth = FinApp.shiftMonth(state.currentMonth, -1);
      render();
    });
    document.getElementById('btn-next-month').addEventListener('click', () => {
      state.currentMonth = FinApp.shiftMonth(state.currentMonth, 1);
      render();
    });
    document.getElementById('btn-current-month').addEventListener('click', () => {
      state.currentMonth = FinApp.currentMonthKey();
      render();
      showToast('Voltou para o mês atual.');
    });

    document.getElementById('btn-new-tx').addEventListener('click', () => openTxModal(null, 'expense'));
    const notifBtn = document.getElementById('btn-open-notifications');
    if (notifBtn) {
      notifBtn.addEventListener('click', () => openNotificationsModal());
    }
    const sidebarToggle = document.getElementById('btn-toggle-sidebar');
    if (sidebarToggle) {
      try {
        if (localStorage.getItem('jr_finance_sidebar_collapsed_v1') === '1') {
          document.body.classList.add('sidebar-collapsed');
        }
      } catch (_) {}
      sidebarToggle.addEventListener('click', () => {
        const collapsed = document.body.classList.toggle('sidebar-collapsed');
        try { localStorage.setItem('jr_finance_sidebar_collapsed_v1', collapsed ? '1' : '0'); } catch (_) {}
      });
    }
    const aiBtn = document.getElementById('btn-open-ai');
    if (aiBtn) {
      let aiMoved = false;
      let aiDragging = false;
      let aiStartX = 0, aiStartY = 0, aiOrigL = 0, aiOrigT = 0;

      const applyPos = (left, top) => {
        const w = aiBtn.offsetWidth || 48;
        const h = aiBtn.offsetHeight || 48;
        const maxL = Math.max(8, window.innerWidth - w - 8);
        const maxT = Math.max(8, window.innerHeight - h - 8);
        const cl = Math.max(8, Math.min(maxL, left));
        const ct = Math.max(8, Math.min(maxT, top));
        aiBtn.style.left = `${cl}px`;
        aiBtn.style.top = `${ct}px`;
        aiBtn.style.right = 'auto';
        aiBtn.style.bottom = 'auto';
        return { left: cl, top: ct };
      };

      // Restore saved floating position
      try {
        const saved = JSON.parse(localStorage.getItem('jr_finance_ai_fab_pos_v1') || 'null');
        if (saved && typeof saved.left === 'number' && typeof saved.top === 'number') {
          applyPos(saved.left, saved.top);
        }
      } catch (_) {}

      const startDrag = (cx, cy) => {
        const r = aiBtn.getBoundingClientRect();
        aiDragging = true;
        aiMoved = false;
        aiStartX = cx;
        aiStartY = cy;
        aiOrigL = r.left;
        aiOrigT = r.top;
        aiBtn.classList.add('dragging');
      };
      const moveDrag = (cx, cy, e) => {
        if (!aiDragging) return;
        const dx = cx - aiStartX;
        const dy = cy - aiStartY;
        if (!aiMoved && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) aiMoved = true;
        if (aiMoved) {
          if (e && e.cancelable) e.preventDefault();
          applyPos(aiOrigL + dx, aiOrigT + dy);
        }
      };
      const endDrag = () => {
        if (!aiDragging) return;
        aiDragging = false;
        aiBtn.classList.remove('dragging');
        if (aiMoved) {
          const r = aiBtn.getBoundingClientRect();
          try {
            localStorage.setItem('jr_finance_ai_fab_pos_v1', JSON.stringify({ left: r.left, top: r.top }));
          } catch (_) {}
        }
      };

      aiBtn.addEventListener('touchstart', (e) => {
        if (e.touches.length === 1) startDrag(e.touches[0].clientX, e.touches[0].clientY);
      }, { passive: true });
      aiBtn.addEventListener('touchmove', (e) => {
        if (e.touches.length === 1) moveDrag(e.touches[0].clientX, e.touches[0].clientY, e);
      }, { passive: false });
      aiBtn.addEventListener('touchend', endDrag);

      aiBtn.addEventListener('mousedown', (e) => {
        if (e.button === 0) startDrag(e.clientX, e.clientY);
      });
      window.addEventListener('mousemove', (e) => {
        if (aiDragging) moveDrag(e.clientX, e.clientY, e);
      });
      window.addEventListener('mouseup', endDrag);

      window.addEventListener('resize', () => {
        if (aiBtn.style.left) {
          const r = aiBtn.getBoundingClientRect();
          applyPos(r.left, r.top);
        }
      });

      aiBtn.addEventListener('click', (e) => {
        if (aiMoved) {
          e.preventDefault();
          e.stopPropagation();
          aiMoved = false;
          return;
        }
        if (FinApp.assistant && FinApp.assistant.open) {
          FinApp.assistant.open(state, { openModal });
        } else {
          showToast('Assistente indisponível. Atualize o app.');
        }
      });
    }
    document.getElementById('modal-close').addEventListener('click', closeModal);
    els.modalBackdrop.addEventListener('click', (e) => {
      if (e.target === els.modalBackdrop) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !els.modalBackdrop.hidden) closeModal();
    });

    els.importInput.addEventListener('change', (e) => handleImportFile(e.target.files[0]));
    if (els.statementInput) {
      els.statementInput.addEventListener('change', (e) => handleStatementFile(e.target.files[0]));
    }

    // Delegated clicks inside main content (with re-entrancy locks for critical async actions)
    const activeActionLocks = new Set();
    const runLockedAction = async (lockKey, btn, fn) => {
      if (activeActionLocks.has(lockKey)) return;
      activeActionLocks.add(lockKey);
      const isBtn = Boolean(btn && btn.tagName === 'BUTTON');
      if (isBtn) btn.disabled = true;
      try {
        await fn();
      } finally {
        activeActionLocks.delete(lockKey);
        if (isBtn && btn.isConnected) btn.disabled = false;
      }
    };

    els.main.addEventListener('click', async (e) => {
      const target = e.target.closest('[data-action]');
      if (!target) return;
      const action = target.dataset.action;

      if (action === 'new-tx') {
        openTxModal(null, target.dataset.type || 'expense');
      } else if (action === 'new-tx-cat') {
        openTxModal(null, target.dataset.type || 'income', null, null, target.dataset.cat || null);
      } else if (action === 'new-tx-account') {
        openTxModal(null, target.dataset.type || 'expense', target.dataset.id, target.dataset.payment || null, null, target.dataset.month || null);
      } else if (action === 'clear-account-month') {
        const accId = target.dataset.id;
        const mk = target.dataset.month || state.currentMonth;
        await runLockedAction(`clear-account-month:${accId}:${mk}`, target, async () => {
          const acc = state.accounts.find((a) => a.id === accId);
          const items = state.transactions.filter((t) => t.accountId === accId && t.date && t.date.startsWith(mk));
          if (!items.length) return;
          const accName = acc ? acc.name : 'esta conta';
          const mLabel = FinApp.formatMonthLabel(mk);
          if (!confirm(`Limpar todos os ${items.length} lançamentos de ${accName} em ${mLabel}?`)) return;
          for (const it of items) {
            await FinApp.db.remove('transactions', it.id);
          }
          state.selectedCardMonths = state.selectedCardMonths || {};
          state.selectedCardMonths[accId] = mk;
          await reloadData();
          render();
          showToast(`${items.length} ${items.length === 1 ? 'lançamento removido' : 'lançamentos removidos'} de ${accName}.`);
        });
      } else if (action === 'toggle-paid') {
        const txId = target.dataset.id;
        await runLockedAction(`toggle-paid:${txId}`, target, async () => {
          const tx = state.transactions.find((t) => t.id === txId);
          if (tx) {
            const nextPaid = !tx.paid;
            await FinApp.db.put('transactions', { ...tx, paid: nextPaid });
            await reloadData();
            render();
            showToast(nextPaid ? (tx.type === 'income' ? 'Marcado como recebido!' : 'Marcado como pago!') : 'Marcado como pendente.');
          }
        });
      } else if (action === 'edit-tx') {
        const tx = state.transactions.find((t) => t.id === target.dataset.id);
        if (tx) openTxModal(tx);
      } else if (action === 'delete-tx-inline') {
        const txId = target.dataset.id;
        await runLockedAction(`delete-tx-inline:${txId}`, target, async () => {
          const tx = state.transactions.find((t) => t.id === txId);
          if (tx) {
            const isInst = tx.installmentTotal > 1 && tx.installmentGroupId;
            const desc = tx.description || 'este lançamento';
            if (isInst) {
              const sibs = state.transactions.filter((t) => t.installmentGroupId === tx.installmentGroupId);
              if (confirm(`Excluir TODAS as ${sibs.length} parcelas de "${desc}"?\n\n(Clique em OK para excluir todas, ou Cancelar para apagar só esta parcela.)`)) {
                for (const s of sibs) await FinApp.db.remove('transactions', s.id);
                showToast('Todas as parcelas foram excluídas.');
              } else if (confirm(`Excluir SOMENTE esta parcela (${tx.installmentNumber}/${tx.installmentTotal})?`)) {
                await FinApp.db.remove('transactions', tx.id);
                showToast('Parcela excluída.');
              } else {
                return;
              }
            } else {
              if (!confirm(`Excluir "${desc}" (${FinApp.formatBRL(tx.amount)})?`)) return;
              await FinApp.db.remove('transactions', tx.id);
              showToast('Lançamento excluído.');
            }
            await reloadData();
            render();
          }
        });
      } else if (action === 'manage-recurring') {
        openRecurringManagerModal();
      } else if (action === 'launch-recurring-one') {
        const rule = state.recurring.find((r) => r.id === target.dataset.id);
        if (rule) await launchRecurringForMonth([rule], state.currentMonth);
      } else if (action === 'launch-recurring-all') {
        const rules = state.recurring.filter((r) => r.active !== false);
        await launchRecurringForMonth(rules, state.currentMonth);
      } else if (action === 'select-card-month') {
        const accId = target.dataset.id;
        state.selectedCardMonths[accId] = target.dataset.month;
        // Clear any bulk selection belonging to this card so hidden-month items are never bulk-edited/deleted
        const accTxIds = new Set(state.transactions.filter((t) => t.accountId === accId).map((t) => t.id));
        state.selectedTxIds = (state.selectedTxIds || []).filter((id) => !accTxIds.has(id));
        render();
      } else if (action === 'config-card') {
        const acc = state.accounts.find((a) => a.id === target.dataset.id);
        if (acc) openCardConfigModal(acc);
      } else if (action === 'toggle-collapse-acc') {
        const acc = state.accounts.find((a) => a.id === target.dataset.id);
        if (acc) {
          const nextCollapsed = !acc.collapsed;
          await FinApp.db.put('accounts', { ...acc, collapsed: nextCollapsed });
          await reloadData();
          render();
          showToast(nextCollapsed ? `${acc.name} recolhido.` : `${acc.name} expandido.`);
        }
      } else if (action === 'delete-account') {
        const acc = state.accounts.find((a) => a.id === target.dataset.id);
        if (acc) {
          const linkedTxs = state.transactions.filter((t) => t.accountId === acc.id);
          const finalizeDelete = async (removeLinked) => {
            if (removeLinked && linkedTxs.length) {
              for (const lt of linkedTxs) {
                await FinApp.db.remove('transactions', lt.id);
              }
            }
            await FinApp.db.remove('accounts', acc.id);
            await FinApp.db.putSetting('defaults-seeded', true);
            if (state.filters.accountId === acc.id) state.filters.accountId = 'all';
            delete state.selectedCardMonths[acc.id];
            closeModal();
            await reloadData();
            render();
            showToast(
              removeLinked && linkedTxs.length
                ? `${acc.name} e ${linkedTxs.length} ${linkedTxs.length === 1 ? 'lançamento removido' : 'lançamentos removidos'}.`
                : `${acc.name} removido.`
            );
          };

          if (linkedTxs.length === 0) {
            if (!confirm(`Remover "${acc.name}" da lista de contas e cartões?`)) return;
            await finalizeDelete(false);
            return;
          }

          openModal(`Remover "${acc.name}"`, `
            <div class="form-stack">
              <p class="small-note" style="margin:0;line-height:1.5">
                Existem <strong>${linkedTxs.length} ${linkedTxs.length === 1 ? 'lançamento vinculado' : 'lançamentos vinculados'}</strong> a esta conta. O que você deseja fazer?
              </p>
              <button type="button" class="btn btn-danger btn-block" id="del-acc-with-tx">
                Apagar conta e os ${linkedTxs.length} ${linkedTxs.length === 1 ? 'lançamento' : 'lançamentos'}
              </button>
              <button type="button" class="btn btn-secondary btn-block" id="del-acc-keep-tx">
                Apagar só a conta (manter no Extrato)
              </button>
              <button type="button" class="btn btn-block" id="del-acc-cancel" style="background:transparent;color:var(--text-muted,#64748B);box-shadow:none">Cancelar</button>
            </div>
          `);
          const bWith = document.getElementById('del-acc-with-tx');
          const bKeep = document.getElementById('del-acc-keep-tx');
          const bCancel = document.getElementById('del-acc-cancel');
          if (bWith) bWith.addEventListener('click', () => finalizeDelete(true));
          if (bKeep) bKeep.addEventListener('click', () => finalizeDelete(false));
          if (bCancel) bCancel.addEventListener('click', closeModal);
        }
      } else if (action === 'new-inv') {
        openInvestmentFormModal(null);
      } else if (action === 'edit-inv') {
        const inv = (state.investments || []).find((i) => i.id === target.dataset.id);
        if (inv) openInvestmentFormModal(inv);
      } else if (action === 'inv-deposit') {
        const inv = (state.investments || []).find((i) => i.id === target.dataset.id);
        if (inv) openInvestmentMoveModal(inv, 'deposit');
      } else if (action === 'inv-withdraw') {
        const inv = (state.investments || []).find((i) => i.id === target.dataset.id);
        if (inv) openInvestmentMoveModal(inv, 'withdraw');
      } else if (action === 'config-budgets') {
        openBudgetsModal();
      } else if (action === 'go-tab') {
        state.tab = target.dataset.tab;
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (action === 'filter-type') {
        state.filters.type = target.dataset.value;
        render();
      } else if (action === 'view-account-tx') {
        state.filters.accountId = target.dataset.id;
        state.filters.type = 'all';
        state.tab = 'lancamentos';
        render();
      } else if (action === 'open-month') {
        state.currentMonth = target.dataset.month;
        state.tab = 'resumo';
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (action === 'new-account') {
        openAccountModal();
      } else if (action === 'new-category') {
        openCategoryModal(null, target.dataset.type || 'expense');
      } else if (action === 'edit-category') {
        const cat = state.categories.find((c) => c.id === target.dataset.id);
        if (cat) openCategoryModal(cat);
      } else if (action === 'load-demo' || action === 'reload-demo') {
        await runLockedAction('demo-mode', target, async () => {
          const hasRealTx = state.transactions.some((t) => !t.isDemo);
          if (action === 'load-demo' && hasRealTx) {
            if (!confirm('Você já possui lançamentos reais. Carregar o modo exemplo vai adicionar dados fictícios (que podem ser removidos depois) e guardar seus orçamentos/reserva reais para restaurar ao limpar. Continuar?')) return;
          }
          // Always clean existing demo transactions & recurring rules first to prevent duplicates on repeated clicks
          const oldDemos = state.transactions.filter((t) => t.isDemo);
          for (const d of oldDemos) await FinApp.db.remove('transactions', d.id);
          const oldRecs = state.recurring.filter((r) => r.isDemo);
          for (const r of oldRecs) await FinApp.db.remove('recurring', r.id);

          // Preserve user's real budgets & reserve config once before entering demo mode
          const existingBackup = await FinApp.db.getSetting('demo-backup-config', null);
          if (!existingBackup) {
            await FinApp.db.putSetting('demo-backup-config', {
              budgets: { ...(state.budgets || {}) },
              reserveConfig: { ...(state.reserveConfig || { targetAmount: 0, autoMonths: 6, initialBalance: 0 }) }
            });
          }

          const demo = FinApp.buildDemoTransactions();
          const demoRec = FinApp.buildDemoRecurring();
          const demoBudgets = FinApp.buildDemoBudgets();

          // Ensure all default accounts & categories referenced by demo data exist (marked isDemo so clear-demo can clean them if unused)
          const existingAccIds = new Set((state.accounts || []).map((a) => a.id));
          const existingCatIds = new Set((state.categories || []).map((c) => c.id));
          const neededAccIds = new Set([...demo, ...demoRec].map((x) => x.accountId).filter(Boolean));
          const neededCatIds = new Set([
            ...demo.map((x) => x.categoryId),
            ...demoRec.map((x) => x.categoryId),
            ...Object.keys(demoBudgets)
          ].filter(Boolean));
          const missingAccs = (FinApp.DEFAULT_ACCOUNTS || [])
            .filter((a) => neededAccIds.has(a.id) && !existingAccIds.has(a.id))
            .map((a) => ({ ...a, isDemo: true }));
          const missingCats = (FinApp.DEFAULT_CATEGORIES || [])
            .filter((c) => neededCatIds.has(c.id) && !existingCatIds.has(c.id))
            .map((c) => ({ ...c, isDemo: true }));

          const realInvs = (state.investments || []).filter((i) => !i.isDemo);
          const writes = [
            FinApp.db.putMany('transactions', demo),
            FinApp.db.putMany('recurring', demoRec),
            FinApp.db.putSetting('budgets-config', demoBudgets),
            FinApp.db.putSetting('reserve-config', FinApp.buildDemoReserveConfig()),
            FinApp.db.putSetting('investments-config', [...realInvs, ...FinApp.buildDemoInvestments()])
          ];
          if (missingAccs.length) writes.push(FinApp.db.putMany('accounts', missingAccs));
          if (missingCats.length) writes.push(FinApp.db.putMany('categories', missingCats));
          await Promise.all(writes);
          await reloadData();
          render();
          showToast('Exemplo atualizado com metas, orçamentos e todos os cartões!');
        });
      } else if (action === 'clear-demo') {
        await runLockedAction('demo-mode', target, async () => {
          const demos = state.transactions.filter((t) => t.isDemo);
          for (const d of demos) await FinApp.db.remove('transactions', d.id);
          const demoRecs = state.recurring.filter((r) => r.isDemo);
          for (const r of demoRecs) await FinApp.db.remove('recurring', r.id);

          // Remove accounts/categories that were temporarily restored for demo, if no real record references them
          const realTxs = state.transactions.filter((t) => !t.isDemo);
          const realRecs = state.recurring.filter((r) => !r.isDemo);
          const usedAccIds = new Set([...realTxs, ...realRecs].map((x) => x.accountId).filter(Boolean));
          const usedCatIds = new Set([...realTxs, ...realRecs].map((x) => x.categoryId).filter(Boolean));
          for (const a of (state.accounts || []).filter((x) => x.isDemo && !usedAccIds.has(x.id))) {
            await FinApp.db.remove('accounts', a.id);
          }
          for (const c of (state.categories || []).filter((x) => x.isDemo && !usedCatIds.has(x.id))) {
            await FinApp.db.remove('categories', c.id);
          }

          const remainingInvs = (state.investments || []).filter((i) => !i.isDemo);
          await FinApp.db.putSetting('investments-config', remainingInvs);

          // Restore real budgets & reserve config if backed up before demo mode
          const backup = await FinApp.db.getSetting('demo-backup-config', null);
          if (backup && typeof backup === 'object') {
            await Promise.all([
              FinApp.db.putSetting('budgets-config', backup.budgets || {}),
              FinApp.db.putSetting('reserve-config', backup.reserveConfig || { targetAmount: 0, autoMonths: 6, initialBalance: 0 }),
              FinApp.db.remove('settings', 'demo-backup-config')
            ]);
          } else {
            // Legacy fallback: clear demo defaults only if they still match untouched demo presets
            const demoBudgetsJson = JSON.stringify(FinApp.buildDemoBudgets());
            const demoReserveJson = JSON.stringify(FinApp.buildDemoReserveConfig());
            if (JSON.stringify(state.budgets || {}) === demoBudgetsJson) {
              await FinApp.db.putSetting('budgets-config', {});
            }
            if (JSON.stringify(state.reserveConfig || {}) === demoReserveJson) {
              await FinApp.db.putSetting('reserve-config', { targetAmount: 0, autoMonths: 6, initialBalance: 0 });
            }
          }

          await reloadData();
          render();
          showToast('Dados de exemplo removidos e configurações restauradas.');
        });
      } else if (action === 'migrate-local-to-cloud') {
        if (!state.pendingLocalMigration || !state.user) return;
        await runLockedAction('migrate-local-to-cloud', target, async () => {
          try {
            showToast('Enviando seus dados para a nuvem...');
            const freshSnap = await FinApp.db.snapshotLocal();
            await FinApp.db.pushSnapshotToCloud(freshSnap);
            setPendingMigrationFlag(false);
            FinApp.cloud.setLastUserId(state.user.id);
            state.pendingLocalMigration = null;
            render();
            showToast('Todos os seus dados já estão salvos na nuvem!');
          } catch (err) {
            showToast((err && err.message) || 'Erro ao enviar dados.');
          }
        });
      } else if (action === 'dismiss-migration') {
        setPendingMigrationFlag(false);
        state.pendingLocalMigration = null;
        if (state.user) {
          FinApp.cloud.setLastUserId(state.user.id);
          await syncCloudForSession({ user: state.user }, { background: false });
          await reloadData();
        }
        render();
      } else if (action === 'sync-now') {
        if (!state.user) return;
        if (hasPendingMigrationFlag()) {
          showToast('Toque primeiro em "Enviar para a nuvem" ou descarte a migração pendente.');
          return;
        }
        await runLockedAction('sync-now', target, async () => {
          try {
            const writeStart = FinApp.db.getLocalWriteCounter ? FinApp.db.getLocalWriteCounter() : 0;
            if (FinApp.db.flushPendingSync) await FinApp.db.flushPendingSync();
            if (FinApp.db.hasPendingSync && FinApp.db.hasPendingSync()) {
              showToast('Algumas alterações ainda aguardam conexão. Mantendo seus dados locais seguros.');
              return;
            }
            const cloudData = await FinApp.cloud.fetchAllRecords();
            if (
              (FinApp.db.getLocalWriteCounter && FinApp.db.getLocalWriteCounter() !== writeStart) ||
              (FinApp.db.hasPendingSync && FinApp.db.hasPendingSync())
            ) {
              showToast('Você fez uma alteração agora — sincronização adiada para não perdê-la.');
              return;
            }
            await applyPulledCloudData(cloudData);
            await reloadData();
            render();
            showToast('Dados sincronizados com a nuvem!');
          } catch (err) {
            showToast((err && err.message) || 'Erro ao sincronizar.');
          }
        });
      } else if (action === 'toggle-privacy') {
        state.hideValues = !state.hideValues;
        document.body.classList.toggle('values-hidden', state.hideValues);
        try { localStorage.setItem('jr_finance_hide_values_v1', state.hideValues ? '1' : '0'); } catch (_) {}
        render();
        showToast(state.hideValues ? 'Valores ocultados.' : 'Valores visíveis.');
      } else if (action === 'edit-profile') {
        openProfileModal();
      } else if (action === 'open-import') {
        openImportSetupModal();
      } else if (action === 'open-login') {
        showAuthScreen('login');
      } else if (action === 'logout') {
        await runLockedAction('logout', target, async () => {
          if (FinApp.db.hasPendingSync && FinApp.db.hasPendingSync()) {
            if (FinApp.db.flushPendingSync) await FinApp.db.flushPendingSync().catch(() => {});
            if (FinApp.db.hasPendingSync()) {
              if (!confirm('Existem alterações feitas offline que ainda não foram enviadas para a nuvem.\n\nSair agora vai descartá-las. Deseja sair mesmo assim?')) return;
            }
          } else {
            if (!confirm('Sair da sua conta neste aparelho?')) return;
          }
          if (sessionRefreshTimer) {
            clearInterval(sessionRefreshTimer);
            sessionRefreshTimer = null;
          }
          // Unsubscribe Push BEFORE signOut so the next user on this device never receives old alerts or hits RLS errors!
          if (FinApp.push && FinApp.push.unsubscribe) {
            await FinApp.push.unsubscribe().catch(() => {});
          }
          await FinApp.cloud.signOut();
          FinApp.db.setCloudSync(false);
          state.user = null;
          clearUserResidues({ clearLastEmail: true });
          state.tab = 'resumo';
          FinApp.cloud.setLastUserId('');
          if (FinApp.db.clearPendingSync) FinApp.db.clearPendingSync();
          await FinApp.db.clearAllLocal();
          await FinApp.db.init();
          await reloadData();
          render();
          showAuthScreen('login');
          showToast('Você saiu da conta.');
        });
      } else if (action === 'toggle-section') {
        const sec = target.dataset.section;
        if (sec) {
          state.collapsedSections = state.collapsedSections || { expCats: true, incCats: true };
          state.collapsedSections[sec] = !(state.collapsedSections[sec] !== false);
          render();
          if (sec === 'pushAdmin' && state.collapsedSections[sec] === false && FinApp.push && FinApp.push.listRecipients) {
            FinApp.push.listRecipients().then((users) => {
              if (users && users.length) {
                state.pushRecipients = users;
                if (state.tab === 'ajustes' && state.collapsedSections.pushAdmin === false) render();
              }
            }).catch(() => {});
          }
        }
      } else if (action === 'toggle-sum-mode') {
        state.sumSelectMode = !state.sumSelectMode;
        if (!state.sumSelectMode) state.sumSelectedIds = [];
        render();
      } else if (action === 'toggle-sum-select') {
        const tid = target.dataset.id;
        const tx = state.transactions.find((t) => t.id === tid);
        if (!tx || tx.paid || tx.type !== 'expense') return;
        const cur = new Set(state.sumSelectedIds || []);
        if (cur.has(tid)) cur.delete(tid);
        else cur.add(tid);
        state.sumSelectedIds = Array.from(cur);
        render();
      } else if (action === 'sum-clear') {
        state.sumSelectedIds = [];
        render();
      } else if (action === 'sum-mark-paid') {
        await runLockedAction('sum-mark-paid', target, async () => {
          const f = state.filters;
          const q = (f.search || '').trim().toLowerCase();
          const visibleIds = new Set(
            state.transactions.filter((tx) => {
              if (tx.paid || tx.type !== 'expense') return false;
              if (!tx.date || !tx.date.startsWith(state.currentMonth)) return false;
              if (f.accountId !== 'all' && tx.accountId !== f.accountId) return false;
              if (f.categoryId !== 'all' && tx.categoryId !== f.categoryId) return false;
              if (f.paymentMethod && f.paymentMethod !== 'all' && (tx.paymentMethod || '') !== f.paymentMethod) return false;
              if (f.type === 'income' || f.type === 'expense') return false;
              if (q) {
                const cat = state.categories.find((c) => c.id === tx.categoryId) || { name: '' };
                const acc = state.accounts.find((a) => a.id === tx.accountId) || { name: '' };
                const pm = tx.paymentMethod ? FinApp.getPaymentMethod(tx.paymentMethod).label : '';
                const hay = `${tx.description || ''} ${tx.notes || ''} ${cat.name} ${acc.name} ${pm}`.toLowerCase();
                if (!hay.includes(q)) return false;
              }
              return true;
            }).map((tx) => tx.id)
          );
          const ids = (state.sumSelectedIds || []).filter((id) => visibleIds.has(id));
          if (!ids.length) return;
          const nowIso = new Date().toISOString();
          const updated = state.transactions
            .filter((t) => ids.includes(t.id) && !t.paid && t.type === 'expense')
            .map((t) => ({ ...t, paid: true, updatedAt: nowIso }));
          if (!updated.length) return;
          await FinApp.db.putMany('transactions', updated);
          state.sumSelectedIds = [];
          await reloadData();
          const hasRemainingUnpaid = state.transactions.some(
            (t) => t.type === 'expense' && !t.paid && t.date && t.date.startsWith(state.currentMonth)
          );
          if (!hasRemainingUnpaid) state.sumSelectMode = false;
          render();
          showToast(
            updated.length === 1
              ? '1 conta quitada com sucesso!'
              : `${updated.length} contas quitadas com sucesso!`
          );
        });
      } else if (action === 'sum-select-all' || action === 'sum-select-installments' || action === 'sum-select-open') {
        const f = state.filters;
        const q = (f.search || '').trim().toLowerCase();
        const visible = state.transactions.filter((tx) => {
          if (tx.paid || tx.type !== 'expense') return false;
          if (!tx.date || !tx.date.startsWith(state.currentMonth)) return false;
          if (f.accountId !== 'all' && tx.accountId !== f.accountId) return false;
          if (f.categoryId !== 'all' && tx.categoryId !== f.categoryId) return false;
          if (f.paymentMethod && f.paymentMethod !== 'all' && (tx.paymentMethod || '') !== f.paymentMethod) return false;
          if (f.type === 'income' || f.type === 'expense') return false;
          if (q) {
            const cat = state.categories.find((c) => c.id === tx.categoryId) || { name: '' };
            const acc = state.accounts.find((a) => a.id === tx.accountId) || { name: '' };
            const pm = tx.paymentMethod ? FinApp.getPaymentMethod(tx.paymentMethod).label : '';
            const hay = `${tx.description || ''} ${tx.notes || ''} ${cat.name} ${acc.name} ${pm}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });
        if (action === 'sum-select-installments') {
          state.sumSelectedIds = visible.filter((t) => t.installmentTotal > 1).map((t) => t.id);
        } else if (action === 'sum-select-open') {
          state.sumSelectedIds = visible.map((t) => t.id);
        } else {
          const cur = new Set(state.sumSelectedIds || []);
          const allSelected = visible.length > 0 && visible.every((t) => cur.has(t.id));
          state.sumSelectedIds = allSelected ? [] : visible.map((t) => t.id);
        }
        render();
      } else if (action === 'select-installments-card-tx') {
        const accId = target.dataset.id;
        const mk = target.dataset.month;
        const instItems = state.transactions.filter(
          (t) => t.accountId === accId && t.date && t.date.startsWith(mk) && t.installmentTotal > 1
        );
        const cur = new Set(state.selectedTxIds || []);
        const allSelected = instItems.length > 0 && instItems.every((it) => cur.has(it.id));
        if (allSelected) {
          instItems.forEach((it) => cur.delete(it.id));
        } else {
          instItems.forEach((it) => cur.add(it.id));
        }
        state.selectedTxIds = Array.from(cur);
        render();
      } else if (action === 'toggle-card-select') {
        const accId = target.dataset.id;
        state.cardSelectMode = state.cardSelectMode || {};
        const next = !state.cardSelectMode[accId];
        state.cardSelectMode[accId] = next;
        if (!next) {
          const accTxIds = new Set(state.transactions.filter((t) => t.accountId === accId).map((t) => t.id));
          state.selectedTxIds = (state.selectedTxIds || []).filter((id) => !accTxIds.has(id));
        }
        render();
      } else if (action === 'toggle-tx-select') {
        const tid = target.dataset.id;
        const cur = new Set(state.selectedTxIds || []);
        if (cur.has(tid)) cur.delete(tid);
        else cur.add(tid);
        state.selectedTxIds = Array.from(cur);
        render();
      } else if (action === 'select-all-card-tx') {
        const accId = target.dataset.id;
        const mk = target.dataset.month;
        const items = state.transactions.filter((t) => t.accountId === accId && t.date && t.date.startsWith(mk));
        const cur = new Set(state.selectedTxIds || []);
        const allSelected = items.length > 0 && items.every((it) => cur.has(it.id));
        if (allSelected) {
          items.forEach((it) => cur.delete(it.id));
        } else {
          items.forEach((it) => cur.add(it.id));
        }
        state.selectedTxIds = Array.from(cur);
        render();
      } else if (action === 'bulk-delete-tx') {
        await runLockedAction('bulk-delete-tx', target, async () => {
          const scopeAccId = target.dataset.id || '';
          const scopeMonth = target.dataset.month || '';
          const scopedSet = new Set(
            state.transactions
              .filter((t) => (!scopeAccId || t.accountId === scopeAccId) && (!scopeMonth || (t.date && t.date.startsWith(scopeMonth))))
              .map((t) => t.id)
          );
          const ids = (state.selectedTxIds || []).filter((id) => scopedSet.has(id));
          if (!ids.length) return;
          if (!confirm(`Excluir ${ids.length} ${ids.length === 1 ? 'lançamento selecionado' : 'lançamentos selecionados'}?`)) return;
          for (const id of ids) {
            await FinApp.db.remove('transactions', id);
          }
          const delSet = new Set(ids);
          state.selectedTxIds = (state.selectedTxIds || []).filter((id) => !delSet.has(id));
          if (scopeAccId) state.cardSelectMode[scopeAccId] = false;
          else state.cardSelectMode = {};
          await reloadData();
          render();
          showToast(`${ids.length} ${ids.length === 1 ? 'lançamento excluído' : 'lançamentos excluídos'}.`);
        });
      } else if (action === 'bulk-edit-tx') {
        const scopeAccId = target.dataset.id || '';
        const scopeMonth = target.dataset.month || '';
        const scopedSet = new Set(
          state.transactions
            .filter((t) => (!scopeAccId || t.accountId === scopeAccId) && (!scopeMonth || (t.date && t.date.startsWith(scopeMonth))))
            .map((t) => t.id)
        );
        const ids = (state.selectedTxIds || []).filter((id) => scopedSet.has(id));
        if (!ids.length) return;
        const selectedTxs = state.transactions.filter((t) => ids.includes(t.id));
        const hasExp = selectedTxs.some((t) => t.type !== 'income');
        const hasInc = selectedTxs.some((t) => t.type === 'income');
        const expCats = state.categories.filter((c) => c.type !== 'income');
        const incCats = state.categories.filter((c) => c.type === 'income');
        let catOptionsHtml = '';
        if (hasExp && hasInc) {
          catOptionsHtml = `
            <optgroup label="Saídas">
              ${expCats.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
            </optgroup>
            <optgroup label="Entradas">
              ${incCats.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
            </optgroup>
          `;
        } else if (hasInc) {
          catOptionsHtml = incCats.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
        } else {
          catOptionsHtml = expCats.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
        }
        const paidLabel = hasExp && hasInc ? 'Marcar como Pago/Recebido' : (hasInc ? 'Marcar como Recebido' : 'Marcar como Pago');
        const html = `
          <form class="form-stack" id="bulk-edit-form">
            <p class="small-note" style="margin:0">Editando <strong>${ids.length}</strong> ${ids.length === 1 ? 'item selecionado' : 'itens selecionados'}. Preencha apenas o que deseja alterar:</p>
            <div class="field">
              <label for="bulk-account">Mover para cartão / conta</label>
              <select id="bulk-account">
                <option value="">(Manter atual)</option>
                ${state.accounts.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="bulk-category">Alterar categoria${hasExp && hasInc ? ' (aplicada apenas aos itens do mesmo tipo)' : ''}</label>
              <select id="bulk-category">
                <option value="">(Manter atual)</option>
                ${catOptionsHtml}
              </select>
            </div>
            <div class="field">
              <label for="bulk-paid">Alterar status</label>
              <select id="bulk-paid">
                <option value="">(Manter atual)</option>
                <option value="true">${paidLabel}</option>
                <option value="false">Marcar como Pendente</option>
              </select>
            </div>
            <div class="field">
              <label for="bulk-date">Alterar data (opcional)</label>
              <input id="bulk-date" type="date" />
            </div>
            <div class="modal-actions">
              <button type="button" class="btn btn-secondary" id="bulk-cancel-btn">Cancelar</button>
              <button type="submit" class="btn btn-primary" style="flex:1">Aplicar alterações</button>
            </div>
          </form>
        `;
        openModal(`Editar ${ids.length} ${ids.length === 1 ? 'item' : 'itens'}`, html);
        const clearScopedSelection = () => {
          const idSet = new Set(ids);
          state.selectedTxIds = (state.selectedTxIds || []).filter((id) => !idSet.has(id));
          if (scopeAccId && state.cardSelectMode) {
            state.cardSelectMode[scopeAccId] = false;
          }
        };
        const cancelBtn = document.getElementById('bulk-cancel-btn');
        if (cancelBtn) {
          cancelBtn.addEventListener('click', () => {
            clearScopedSelection();
            closeModal();
            render();
          });
        }
        const bulkEditForm = document.getElementById('bulk-edit-form');
        let bulkEditSaving = false;
        bulkEditForm.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          if (bulkEditSaving) return;
          const newAcc = document.getElementById('bulk-account').value;
          const newCat = document.getElementById('bulk-category').value;
          const newPaid = document.getElementById('bulk-paid').value;
          const newDate = document.getElementById('bulk-date').value;
          if (!newAcc && !newCat && !newPaid && !newDate) {
            showToast('Escolha ao menos um campo para alterar.');
            return;
          }
          const destAcc = newAcc ? state.accounts.find((a) => a.id === newAcc) : null;
          const destCat = newCat ? state.categories.find((c) => c.id === newCat) : null;
          const submitBtn = bulkEditForm.querySelector('button[type="submit"]');
          bulkEditSaving = true;
          if (submitBtn) submitBtn.disabled = true;
          try {
            const toUpdate = [];
            let skippedCatCount = 0;
            for (const id of ids) {
              const tx = state.transactions.find((t) => t.id === id);
              if (!tx) continue;
              const copy = { ...tx };
              let changed = false;
              if (newAcc) {
                copy.accountId = newAcc;
                if (destAcc) {
                  if (destAcc.kind === 'credit' && copy.type !== 'income') {
                    copy.paymentMethod = 'credit';
                  } else if (destAcc.kind === 'loan' && copy.type !== 'income') {
                    copy.paymentMethod = 'boleto';
                  } else if (copy.paymentMethod === 'credit') {
                    copy.paymentMethod = copy.type === 'income' ? 'transfer' : 'pix';
                  }
                }
                changed = true;
              }
              if (newCat && destCat) {
                const txIsInc = copy.type === 'income';
                const catIsInc = destCat.type === 'income';
                if (txIsInc === catIsInc) {
                  copy.categoryId = newCat;
                  changed = true;
                } else {
                  skippedCatCount++;
                }
              }
              if (newPaid === 'true') {
                copy.paid = true;
                changed = true;
              } else if (newPaid === 'false') {
                copy.paid = false;
                changed = true;
              }
              if (newDate) {
                copy.date = newDate;
                changed = true;
              }
              if (changed) toUpdate.push(copy);
            }
            if (toUpdate.length) await FinApp.db.putMany('transactions', toUpdate);
            clearScopedSelection();
            await reloadData();
            closeModal();
            render();
            if (skippedCatCount > 0 && toUpdate.length > 0) {
              showToast(`${toUpdate.length} atualizado(s). Categoria ignorada em ${skippedCatCount} item(ns) de tipo diferente.`);
            } else if (skippedCatCount > 0) {
              showToast('Nenhum item alterado: a categoria escolhida não é compatível com o tipo selecionado.');
            } else {
              showToast(`${toUpdate.length} ${toUpdate.length === 1 ? 'item atualizado' : 'itens atualizados'}!`);
            }
          } finally {
            bulkEditSaving = false;
            if (submitBtn) submitBtn.disabled = false;
          }
        });
      } else if (action === 'set-habit-amount') {
        state.habitAmount = Math.max(1, Number(target.dataset.value) || 20);
        render();
      } else if (action === 'set-habit-freq') {
        state.habitFreq = target.dataset.value || 'week';
        render();
      } else if (action === 'open-ai') {
        if (FinApp.assistant && FinApp.assistant.open) {
          FinApp.assistant.open(state, { openModal });
        } else {
          showToast('Assistente indisponível. Atualize o app.');
        }
      } else if (action === 'smart-group-tx') {
        const monthTxs = state.transactions.filter((t) => t.date && t.date.startsWith(state.currentMonth) && typeof t.sortOrder === 'number');
        if (monthTxs.length) {
          const cleared = monthTxs.map((t) => {
            const copy = { ...t };
            delete copy.sortOrder;
            return copy;
          });
          await FinApp.db.putMany('transactions', cleared);
          await reloadData();
        }
        render();
        showToast('Agrupado por categoria!');
      } else if (action === 'toggle-push') {
        try {
          if (state.pushSubscribed) {
            await FinApp.push.unsubscribe();
            state.pushSubscribed = false;
            showToast('Notificações desativadas neste aparelho.');
          } else {
            await FinApp.push.subscribe();
            state.pushSubscribed = true;
            showToast('Notificações ativadas!');
          }
          render();
        } catch (err) {
          showToast((err && err.message) || 'Não foi possível alterar notificações.');
        }
      } else if (action === 'export-pdf') {
        if (FinApp.report && FinApp.report.exportPDF) {
          FinApp.report.exportPDF(state, { openModal, closeModal, showToast });
        } else {
          showToast('Módulo de PDF não carregado. Atualize o app e tente novamente.');
        }
      } else if (action === 'export-backup') {
        await handleExport();
      } else if (action === 'import-backup') {
        els.importInput.click();
      } else if (action === 'reset-all') {
        if (!confirm('Apagar TODOS os lançamentos salvos? (Faça um backup antes se precisar.)')) return;
        await FinApp.db.clear('transactions');
        await reloadData();
        render();
        showToast('Todos os lançamentos foram apagados.');
      }
    });

    // PWA Install Prompt
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (els.installBtn) els.installBtn.hidden = false;
    });
    if (els.installBtn) {
      els.installBtn.addEventListener('click', async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        els.installBtn.hidden = true;
      });
    }
  }

  const APP_VERSION = '88';
  const SEEN_VERSION_KEY = 'jr_finance_seen_version';
  let splashStartedAt = 0;
  let splashTimer = null;
  let splashDone = false;

  function showUpdateBanner(title, sub, btnText, onClick) {
    const banner = document.getElementById('update-banner');
    const titleEl = document.getElementById('update-banner-title');
    const subEl = document.getElementById('update-banner-sub');
    const btnEl = document.getElementById('update-banner-btn');
    if (!banner || !titleEl || !subEl || !btnEl) {
      showToast(title);
      return;
    }
    titleEl.textContent = title;
    subEl.textContent = sub;
    btnEl.textContent = btnText;
    banner.hidden = false;
    btnEl.onclick = () => {
      if (onClick) onClick(banner);
      else banner.hidden = true;
    };
  }

  function updateWelcomeSplashName() {
    const greetEl = document.getElementById('welcome-splash-greeting');
    if (!greetEl) return;
    const prof = state.userProfile || {};
    let name = (prof.name || '').trim();
    if (!name && state.user && state.user.full_name) {
      name = state.user.full_name.trim();
    }
    const merged = { ...prof, sex: prof.sex || (state.user && state.user.sex) || '' };
    const greeting = FinApp.resolveGreeting ? FinApp.resolveGreeting(merged, name) : (prof.greeting || 'Olá');
    greetEl.textContent = name ? `${greeting}, ${name}` : greeting;
    try {
      if (name || greeting) {
        localStorage.setItem('jr_finance_cached_profile_v1', JSON.stringify({ sex: merged.sex, greeting, name }));
      }
    } catch (_) {}
  }

  function hideWelcomeSplashImmediate() {
    const splash = document.getElementById('welcome-splash');
    if (splashTimer) {
      clearTimeout(splashTimer);
      splashTimer = null;
    }
    splashDone = true;
    if (splash) {
      splash.classList.remove('fade-out');
      splash.hidden = true;
    }
  }

  function startWelcomeSplash(reuseStart) {
    const splash = document.getElementById('welcome-splash');
    if (!splash) return;
    if (splashTimer) {
      clearTimeout(splashTimer);
      splashTimer = null;
    }
    splashDone = false;
    if (reuseStart && typeof window.__jrSplashStart === 'number') {
      splashStartedAt = window.__jrSplashStart;
    } else if (!splashStartedAt || splash.hidden) {
      splashStartedAt = Date.now();
    }
    updateWelcomeSplashName();
    splash.classList.remove('fade-out');
    splash.hidden = false;
    splash.onclick = () => finishWelcomeSplash(0);
  }

  function finishWelcomeSplash(minDurationMs) {
    const splash = document.getElementById('welcome-splash');
    if (!splash || splashDone) return;
    const targetMs = typeof minDurationMs === 'number' ? minDurationMs : 4600;
    const elapsed = Date.now() - (splashStartedAt || Date.now());
    const wait = Math.max(0, targetMs - elapsed);
    if (splashTimer) clearTimeout(splashTimer);
    splashTimer = setTimeout(() => {
      if (splashDone) return;
      splashDone = true;
      splash.classList.add('fade-out');
      setTimeout(() => {
        splash.hidden = true;
      }, 450);
    }, wait);
  }

  function showWelcomeSplash() {
    startWelcomeSplash();
    finishWelcomeSplash(4600);
  }

  function bindDragReorderEvents() {
    if (!els.main) return;
    let dragWrap = null;
    let dragList = null;
    let startX = 0;
    let startY = 0;
    let dragging = false;
    let suppressClick = false;
    let pressTimer = null;
    let activeListIds = [];

    function cancelPress() {
      if (pressTimer) {
        clearTimeout(pressTimer);
        pressTimer = null;
      }
    }

    function beginDrag(wrap, clientY) {
      const list = wrap && wrap.closest('.tx-list');
      if (!wrap || !list) return false;
      dragWrap = wrap;
      dragList = list;
      startY = clientY;
      dragging = true;
      isReordering = true;
      activeListIds = Array.from(list.querySelectorAll('.tx-swipe-wrap')).map((w) => w.dataset.swipeId);
      wrap.classList.add('reordering');
      if (navigator.vibrate) {
        try { navigator.vibrate(18); } catch (_) {}
      }
      return true;
    }

    function onStart(clientX, clientY, target) {
      if (target.closest('.paid-check') || target.closest('.tx-swipe-delete')) return false;
      const wrap = target.closest('.tx-swipe-wrap');
      if (!wrap || wrap.classList.contains('open')) return false;
      startX = clientX;
      startY = clientY;
      if (target.closest('.tx-drag-handle')) {
        return beginDrag(wrap, clientY);
      }
      cancelPress();
      pressTimer = setTimeout(() => {
        pressTimer = null;
        beginDrag(wrap, startY);
      }, 300);
      return false;
    }

    function onMove(clientX, clientY, e) {
      if (pressTimer && (Math.abs(clientY - startY) > 8 || Math.abs(clientX - startX) > 8)) {
        cancelPress();
        return;
      }
      if (!dragging || !dragWrap || !dragList) return;
      if (e && e.cancelable) e.preventDefault();
      const dy = clientY - startY;
      dragWrap.style.transform = `translateY(${dy}px)`;
      dragWrap.style.zIndex = '10';

      const siblings = Array.from(dragList.querySelectorAll('.tx-swipe-wrap')).filter((w) => w !== dragWrap);
      for (const sib of siblings) {
        const r = sib.getBoundingClientRect();
        const mid = r.top + r.height / 2;
        if (clientY < mid && (dragWrap.compareDocumentPosition(sib) & Node.DOCUMENT_POSITION_PRECEDING)) {
          dragList.insertBefore(dragWrap, sib);
          startY = clientY;
          dragWrap.style.transform = '';
          break;
        } else if (clientY > mid && (dragWrap.compareDocumentPosition(sib) & Node.DOCUMENT_POSITION_FOLLOWING)) {
          dragList.insertBefore(dragWrap, sib.nextSibling);
          startY = clientY;
          dragWrap.style.transform = '';
          break;
        }
      }
    }

    async function onEnd() {
      cancelPress();
      isReordering = false;
      if (!dragging || !dragWrap || !dragList) return;
      dragging = false;
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 160);
      dragWrap.classList.remove('reordering');
      dragWrap.style.transform = '';
      dragWrap.style.zIndex = '';

      const newOrderIds = Array.from(dragList.querySelectorAll('.tx-swipe-wrap')).map((w) => w.dataset.swipeId);
      const changed = newOrderIds.some((id, idx) => id !== activeListIds[idx]);
      dragWrap = null;
      dragList = null;

      if (changed) {
        const updates = [];
        newOrderIds.forEach((id, idx) => {
          const tx = state.transactions.find((t) => t.id === id);
          if (tx && tx.sortOrder !== idx) {
            updates.push({ ...tx, sortOrder: idx });
          }
        });
        if (updates.length) {
          await FinApp.db.putMany('transactions', updates);
          await reloadData();
          showToast('Ordem salva!');
        }
      }
    }

    els.main.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1 && onStart(e.touches[0].clientX, e.touches[0].clientY, e.target)) {
        e.stopPropagation();
      }
    }, { passive: true });
    els.main.addEventListener('touchmove', (e) => {
      if (e.touches.length === 1) onMove(e.touches[0].clientX, e.touches[0].clientY, e);
    }, { passive: false });
    els.main.addEventListener('touchend', onEnd);
    els.main.addEventListener('touchcancel', onEnd);

    els.main.addEventListener('mousedown', (e) => {
      if (e.button === 0 && onStart(e.clientX, e.clientY, e.target)) {
        e.preventDefault();
        e.stopPropagation();
      }
    });
    window.addEventListener('mousemove', (e) => {
      if (pressTimer || dragging) onMove(e.clientX, e.clientY, e);
    });
    window.addEventListener('mouseup', onEnd);

    els.main.addEventListener('click', (e) => {
      if (suppressClick) {
        e.stopPropagation();
        e.preventDefault();
        suppressClick = false;
      }
    }, true);
  }

  function bindAccountReorderEvents() {
    if (!els.main) return;
    let dragCard = null;
    let dragList = null;
    let startX = 0;
    let startY = 0;
    let dragging = false;
    let suppressClick = false;
    let pressTimer = null;
    let activeOrderIds = [];

    function cancelPress() {
      if (pressTimer) {
        clearTimeout(pressTimer);
        pressTimer = null;
      }
    }

    function beginDrag(card, clientX, clientY) {
      const list = card && card.closest('.acc-reorder-list');
      if (!card || !list) return false;
      dragCard = card;
      dragList = list;
      startX = clientX;
      startY = clientY;
      dragging = true;
      isReordering = true;
      activeOrderIds = Array.from(list.querySelectorAll('.account-card')).map((el) => el.dataset.accId);
      card.classList.add('reordering');
      if (navigator.vibrate) {
        try { navigator.vibrate(18); } catch (_) {}
      }
      return true;
    }

    function onStart(clientX, clientY, target) {
      // Immediate drag when grabbing the ⋮⋮ handle
      if (target.closest('.acc-drag-handle')) {
        const card = target.closest('.account-card');
        return beginDrag(card, clientX, clientY);
      }
      // Long-press (~280ms) anywhere on the card header (ignoring action buttons!)
      if (target.closest('button') || target.closest('input') || target.closest('select')) return false;
      const top = target.closest('.account-top');
      if (!top) return false;
      const card = top.closest('.account-card');
      if (!card) return false;
      startX = clientX;
      startY = clientY;
      cancelPress();
      pressTimer = setTimeout(() => {
        pressTimer = null;
        beginDrag(card, startX, startY);
      }, 280);
      return false;
    }

    function onMove(clientX, clientY, e) {
      if (pressTimer && (Math.abs(clientY - startY) > 8 || Math.abs(clientX - startX) > 8)) {
        cancelPress();
        return;
      }
      if (!dragging || !dragCard || !dragList) return;
      if (e && e.cancelable) e.preventDefault();
      const dx = clientX - startX;
      const dy = clientY - startY;
      dragCard.style.transform = `translate(${dx}px, ${dy}px)`;
      dragCard.style.zIndex = '12';
      const siblings = Array.from(dragList.querySelectorAll('.account-card')).filter((el) => el !== dragCard);
      const isMultiCol = getComputedStyle(dragList).display === 'grid' &&
        siblings.some((sib) => Math.abs(sib.getBoundingClientRect().top - dragCard.getBoundingClientRect().top) < 20);
      for (const sib of siblings) {
        const r = sib.getBoundingClientRect();
        if (isMultiCol) {
          if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
            const pos = dragCard.compareDocumentPosition(sib);
            if (pos & Node.DOCUMENT_POSITION_PRECEDING) {
              dragList.insertBefore(dragCard, sib);
            } else if (pos & Node.DOCUMENT_POSITION_FOLLOWING) {
              dragList.insertBefore(dragCard, sib.nextSibling);
            }
            startX = clientX;
            startY = clientY;
            dragCard.style.transform = '';
            break;
          }
        } else {
          const mid = r.top + r.height / 2;
          if (clientY < mid && (dragCard.compareDocumentPosition(sib) & Node.DOCUMENT_POSITION_PRECEDING)) {
            dragList.insertBefore(dragCard, sib);
            startX = clientX;
            startY = clientY;
            dragCard.style.transform = '';
            break;
          } else if (clientY > mid && (dragCard.compareDocumentPosition(sib) & Node.DOCUMENT_POSITION_FOLLOWING)) {
            dragList.insertBefore(dragCard, sib.nextSibling);
            startX = clientX;
            startY = clientY;
            dragCard.style.transform = '';
            break;
          }
        }
      }
    }

    async function onEnd() {
      cancelPress();
      isReordering = false;
      if (!dragging || !dragCard || !dragList) return;
      dragging = false;
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 160);
      dragCard.classList.remove('reordering');
      dragCard.style.transform = '';
      dragCard.style.zIndex = '';
      const newIds = Array.from(dragList.querySelectorAll('.account-card')).map((el) => el.dataset.accId);
      const changed = newIds.some((id, idx) => id !== activeOrderIds[idx]);
      dragCard = null;
      dragList = null;

      if (changed) {
        const groupOffset = activeOrderIds.length && state.accounts.find((a) => a.id === activeOrderIds[0])?.kind === 'credit' ? 0 : 1000;
        const updates = [];
        newIds.forEach((id, idx) => {
          const acc = state.accounts.find((a) => a.id === id);
          if (acc) {
            const nextOrder = groupOffset + idx;
            if (acc.sortOrder !== nextOrder) updates.push({ ...acc, sortOrder: nextOrder });
          }
        });
        if (updates.length) {
          await FinApp.db.putMany('accounts', updates);
          await reloadData();
          render();
          showToast('Ordem dos cartões salva!');
        }
      }
    }

    els.main.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1 && onStart(e.touches[0].clientX, e.touches[0].clientY, e.target)) {
        e.stopPropagation();
      }
    }, { passive: true });
    els.main.addEventListener('touchmove', (e) => {
      if (e.touches.length === 1) onMove(e.touches[0].clientX, e.touches[0].clientY, e);
    }, { passive: false });
    els.main.addEventListener('touchend', onEnd);
    els.main.addEventListener('touchcancel', onEnd);

    els.main.addEventListener('mousedown', (e) => {
      if (e.button === 0 && onStart(e.clientX, e.clientY, e.target)) {
        e.preventDefault();
        e.stopPropagation();
      }
    });
    window.addEventListener('mousemove', (e) => {
      if (pressTimer || dragging) onMove(e.clientX, e.clientY, e);
    });
    window.addEventListener('mouseup', onEnd);

    els.main.addEventListener('click', (e) => {
      if (suppressClick) {
        e.stopPropagation();
        e.preventDefault();
        suppressClick = false;
      }
    }, true);
  }

  function bindSwipeEvents() {
    if (!els.main) return;
    const MAX_SWIPE = 74;
    const SNAP_AT = 34;
    let activeWrap = null;
    let activeItem = null;
    let startX = 0;
    let startY = 0;
    let baseOffset = 0;
    let currentOffset = 0;
    let dragging = false;
    let locked = null; // 'x' | 'y' | null
    let suppressClick = false;

    function closeAll(except) {
      els.main.querySelectorAll('.tx-swipe-wrap.open').forEach((w) => {
        if (w !== except) {
          w.classList.remove('open');
          const it = w.querySelector('.tx-item');
          if (it) {
            it.style.transition = '';
            it.style.transform = '';
          }
        }
      });
    }

    function onStart(clientX, clientY, target) {
      const wrap = target.closest('.tx-swipe-wrap');
      if (!wrap) {
        closeAll(null);
        return;
      }
      if (target.closest('.tx-swipe-delete') || target.closest('.paid-check') || target.closest('.tx-drag-handle')) return;
      closeAll(wrap);
      activeWrap = wrap;
      activeItem = wrap.querySelector('.tx-item');
      if (!activeItem) return;
      startX = clientX;
      startY = clientY;
      baseOffset = wrap.classList.contains('open') ? -MAX_SWIPE : 0;
      currentOffset = baseOffset;
      dragging = true;
      locked = null;
      activeItem.style.transition = 'none';
    }

    function onMove(clientX, clientY, e) {
      if (isReordering) { dragging = false; return; }
      if (!dragging || !activeItem) return;
      const dx = clientX - startX;
      const dy = clientY - startY;
      if (!locked) {
        if (Math.abs(dy) > 9 && Math.abs(dy) > Math.abs(dx)) {
          locked = 'y';
          dragging = false;
          activeItem.style.transition = '';
          return;
        }
        if (Math.abs(dx) > 8) {
          locked = 'x';
        } else {
          return;
        }
      }
      if (locked === 'x') {
        if (e && e.cancelable) e.preventDefault();
        const next = Math.max(-MAX_SWIPE, Math.min(0, baseOffset + dx));
        currentOffset = next;
        activeItem.style.transform = `translateX(${next}px)`;
      }
    }

    function onEnd() {
      if (!dragging || !activeItem || !activeWrap) return;
      dragging = false;
      activeItem.style.transition = '';
      if (locked === 'x') {
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 120);
        if (currentOffset <= -SNAP_AT) {
          activeWrap.classList.add('open');
          activeItem.style.transform = `translateX(-${MAX_SWIPE}px)`;
        } else {
          activeWrap.classList.remove('open');
          activeItem.style.transform = '';
        }
      } else {
        activeItem.style.transform = activeWrap.classList.contains('open') ? `translateX(-${MAX_SWIPE}px)` : '';
      }
      activeWrap = null;
      activeItem = null;
      locked = null;
    }

    els.main.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1) onStart(e.touches[0].clientX, e.touches[0].clientY, e.target);
    }, { passive: true });
    els.main.addEventListener('touchmove', (e) => {
      if (e.touches.length === 1) onMove(e.touches[0].clientX, e.touches[0].clientY, e);
    }, { passive: false });
    els.main.addEventListener('touchend', onEnd);
    els.main.addEventListener('touchcancel', onEnd);

    // Desktop mouse drag support
    els.main.addEventListener('mousedown', (e) => {
      if (e.button === 0) onStart(e.clientX, e.clientY, e.target);
    });
    window.addEventListener('mousemove', (e) => {
      if (dragging) onMove(e.clientX, e.clientY, e);
    });
    window.addEventListener('mouseup', onEnd);

    // Suppress accidental edit-modal open right after swiping
    els.main.addEventListener('click', (e) => {
      if (suppressClick) {
        e.stopPropagation();
        e.preventDefault();
        suppressClick = false;
        return;
      }
      const openWrap = e.target.closest('.tx-swipe-wrap.open');
      if (openWrap && !e.target.closest('.tx-swipe-delete')) {
        e.stopPropagation();
        e.preventDefault();
        closeAll(null);
      }
    }, true);
  }

  function bindPullToRefresh() {
    const ptr = document.getElementById('ptr-indicator');
    const icon = document.getElementById('ptr-icon');
    const label = document.getElementById('ptr-label');
    if (!ptr || !icon || !label) return;

    const TRIGGER_PX = 66;
    const MAX_PX = 96;
    let startY = 0;
    let startX = 0;
    let pullDist = 0;
    let pulling = false;
    let refreshing = false;

    function canStartPull() {
      if (refreshing || isReordering) return false;
      if (window.scrollY > 1) return false;
      if (els.modalBackdrop && !els.modalBackdrop.hidden) return false;
      if (els.authScreen && !els.authScreen.hidden) return false;
      const splash = document.getElementById('welcome-splash');
      if (splash && !splash.hidden) return false;
      return true;
    }

    function resetPtr() {
      ptr.classList.remove('visible', 'ready', 'spinning');
      ptr.style.height = '';
      icon.textContent = '↓';
      label.textContent = 'Puxe para atualizar';
      pullDist = 0;
      pulling = false;
    }

    document.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1 || !canStartPull()) return;
      startY = e.touches[0].clientY;
      startX = e.touches[0].clientX;
      pullDist = 0;
      pulling = true;
    }, { passive: true });

    document.addEventListener('touchmove', (e) => {
      if (!pulling || refreshing || e.touches.length !== 1) return;
      if (isReordering) {
        resetPtr();
        return;
      }
      const dy = e.touches[0].clientY - startY;
      const dx = Math.abs(e.touches[0].clientX - startX);
      if (dy <= 0 || dx > dy) {
        if (pullDist > 0) resetPtr();
        return;
      }
      if (window.scrollY > 1) {
        resetPtr();
        return;
      }
      pullDist = Math.min(MAX_PX, dy * 0.52);
      if (pullDist > 8) {
        ptr.classList.add('visible');
        ptr.style.height = `${Math.round(pullDist)}px`;
        const ready = pullDist >= TRIGGER_PX;
        ptr.classList.toggle('ready', ready);
        icon.textContent = ready ? '↻' : '↓';
        label.textContent = ready ? 'Solte para atualizar' : 'Puxe para atualizar';
      }
    }, { passive: true });

    document.addEventListener('touchend', async () => {
      if (!pulling || refreshing) return;
      const shouldRefresh = pullDist >= TRIGGER_PX;
      pulling = false;
      if (!shouldRefresh) {
        resetPtr();
        return;
      }
      refreshing = true;
      ptr.classList.add('visible', 'spinning');
      ptr.classList.remove('ready');
      ptr.style.height = '52px';
      icon.textContent = '↻';
      label.textContent = 'Atualizando...';
      try {
        if (activeSwReg && activeSwReg.update) {
          await activeSwReg.update().catch(() => {});
        }
        if (state.user && FinApp.cloud && !hasPendingMigrationFlag()) {
          await FinApp.cloud.ensureValidSession().catch(() => {});
          const writeStart = FinApp.db.getLocalWriteCounter ? FinApp.db.getLocalWriteCounter() : 0;
          if (FinApp.db.flushPendingSync) await FinApp.db.flushPendingSync();
          if (!FinApp.db.hasPendingSync || !FinApp.db.hasPendingSync()) {
            const cloudData = await FinApp.cloud.fetchAllRecords();
            if (
              (!FinApp.db.getLocalWriteCounter || FinApp.db.getLocalWriteCounter() === writeStart) &&
              (!FinApp.db.hasPendingSync || !FinApp.db.hasPendingSync())
            ) {
              await applyPulledCloudData(cloudData);
            }
          }
          loadNotifications();
        }
        await reloadData();
        render();
        showToast('App atualizado!');
      } catch (_) {
        showToast('Não foi possível atualizar agora.');
      } finally {
        refreshing = false;
        setTimeout(resetPtr, 250);
      }
    });
  }

  function bindFabScrollHide() {
    const fab = document.getElementById('btn-new-tx');
    if (!fab) return;
    let lastY = window.scrollY || 0;
    let idleTimer = null;

    window.addEventListener('scroll', () => {
      if (window.innerWidth >= 1080) {
        fab.classList.remove('fab-scroll-hidden');
        return;
      }
      const curY = window.scrollY || 0;
      const dy = curY - lastY;
      if (curY < 48 || dy < -6) {
        fab.classList.remove('fab-scroll-hidden');
      } else if (dy > 8) {
        fab.classList.add('fab-scroll-hidden');
      }
      lastY = curY;
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        fab.classList.remove('fab-scroll-hidden');
      }, 650);
    }, { passive: true });
  }

  function registerSW() {
    if (!('serviceWorker' in navigator) || (location.protocol !== 'https:' && location.protocol !== 'http:')) return;

    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      reloading = true;
      try { localStorage.setItem('jr_finance_just_updated', '1'); } catch (_) {}
      showUpdateBanner(
        'Nova atualização pronta!',
        'Toque em Atualizar para aplicar as novidades.',
        'Atualizar',
        () => window.location.reload()
      );
    });

    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data && event.data.type === 'SW_UPDATED' && hadController) {
        showUpdateBanner(
          'Nova atualização disponível',
          'Toque em Atualizar para conferir as novidades.',
          'Atualizar',
          () => window.location.reload()
        );
      } else if (event.data && event.data.type === 'PUSH_RECEIVED') {
        loadNotifications();
      } else if (event.data && event.data.type === 'OPEN_NOTIFICATIONS') {
        if (state.user && (!els.authScreen || els.authScreen.hidden)) {
          openNotificationsModal();
        }
      }
    });

    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
      activeSwReg = reg;
      // Detect waiting or installing new version right away
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            showUpdateBanner(
              'Nova atualização disponível!',
              'Uma nova versão do JR Finance está pronta para uso.',
              'Atualizar',
              () => window.location.reload()
            );
          }
        });
      });

      const checkUpdate = () => reg.update().catch(() => {});
      checkUpdate();
      if (swUpdateTimer) clearInterval(swUpdateTimer);
      swUpdateTimer = setInterval(checkUpdate, 10 * 60 * 1000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          checkUpdate();
          if (state.user && FinApp.cloud) {
            FinApp.cloud.ensureValidSession().catch(() => {});
            if (FinApp.db.flushPendingSync) FinApp.db.flushPendingSync().catch(() => {});
            loadNotifications();
          }
        }
      });
      window.addEventListener('online', () => {
        if (state.user && FinApp.db.flushPendingSync) {
          FinApp.db.flushPendingSync().catch(() => {});
        }
      });
    }).catch(() => {});
  }

  function notifyIfUpdated() {
    try {
      const justUpdated = localStorage.getItem('jr_finance_just_updated') === '1';
      const seen = localStorage.getItem(SEEN_VERSION_KEY);
      if (justUpdated || (seen && seen !== APP_VERSION)) {
        localStorage.removeItem('jr_finance_just_updated');
        showUpdateBanner(
          'JR Finance atualizado!',
          'Você já está usando a versão mais recente.',
          'OK',
          (b) => { b.hidden = true; }
        );
      }
      localStorage.setItem(SEEN_VERSION_KEY, APP_VERSION);
    } catch (_) {}
  }

  function getNotifReadAt() {
    try { return Number(localStorage.getItem(NOTIF_READ_AT_KEY) || 0) || 0; } catch (_) { return 0; }
  }

  function setNotifReadAt(ts) {
    try { localStorage.setItem(NOTIF_READ_AT_KEY, String(ts || Date.now())); } catch (_) {}
  }

  function formatNotifTime(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
    if (diffMin < 1) return 'Agora';
    if (diffMin < 60) return `Há ${diffMin} min`;
    const now = new Date();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    if (d.toDateString() === now.toDateString()) return `Hoje, ${hh}:${mm}`;
    const yest = new Date(now);
    yest.setDate(now.getDate() - 1);
    if (d.toDateString() === yest.toDateString()) return `Ontem, ${hh}:${mm}`;
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} • ${hh}:${mm}`;
  }

  function updateNotifBadge() {
    const badge = document.getElementById('notif-badge');
    const btn = document.getElementById('btn-open-notifications');
    if (!badge || !btn) return;
    const readAt = getNotifReadAt();
    const unread = (state.notifications || []).filter((n) => {
      const t = new Date(n.created_at).getTime();
      return Number.isFinite(t) && t > readAt;
    }).length;
    if (unread > 0) {
      badge.textContent = unread > 9 ? '9+' : String(unread);
      badge.hidden = false;
      btn.classList.add('has-unread');
    } else {
      badge.hidden = true;
      btn.classList.remove('has-unread');
    }
  }

  async function loadNotifications() {
    if (!FinApp.push || !FinApp.push.fetchNotifications) return;
    if (!state.user) {
      state.notifications = [];
      updateNotifBadge();
      return;
    }
    if (state.notifications.length === 0 && FinApp.push.loadCachedNotifications) {
      state.notifications = FinApp.push.loadCachedNotifications();
      updateNotifBadge();
    }
    const list = await FinApp.push.fetchNotifications();
    state.notifications = Array.isArray(list) ? list : [];
    updateNotifBadge();
  }

  async function openNotificationsModal() {
    const readAtBefore = getNotifReadAt();
    const prof = state.userProfile || {};
    const myName = prof.name || (state.user && state.user.full_name) || '';
    const myGreet = FinApp.resolveGreeting
      ? FinApp.resolveGreeting({ ...prof, sex: prof.sex || (state.user && state.user.sex) || '' }, myName)
      : (prof.greeting || 'Olá');

    const canAskPush = Boolean(
      state.user &&
      FinApp.push &&
      FinApp.push.isSupported() &&
      FinApp.push.isConfigured() &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'default'
    );

    const renderList = (items) => {
      const listHtml = items.length ? items.map((n) => {
        const title = FinApp.push ? FinApp.push.personalizeText(n.title, myName, myGreet, n.created_at) : (n.title || 'Aviso');
        const body = FinApp.push ? FinApp.push.personalizeText(n.body, myName, myGreet, n.created_at) : (n.body || '');
        const createdMs = new Date(n.created_at).getTime();
        const isUnread = Number.isFinite(createdMs) && createdMs > readAtBefore;
        return `
          <div class="notif-item ${isUnread ? 'unread' : ''}">
            <div class="notif-item-avatar">
              <img src="./icons/logo-badge.png" alt="JR" />
            </div>
            <div class="notif-item-content">
              <div class="notif-item-top">
                <strong>${esc(title || 'Novo aviso')}</strong>
                <span class="notif-item-time">${esc(formatNotifTime(n.created_at))}</span>
              </div>
              <p>${esc(body)}</p>
            </div>
            ${isUnread ? '<span class="notif-unread-dot" aria-label="Não lida"></span>' : ''}
          </div>
        `;
      }).join('') : `
        <div class="notif-empty">
          <div class="notif-empty-icon">🔔</div>
          <strong>Tudo tranquilo por aqui</strong>
          <span>Quando houver novidades ou avisos importantes, eles aparecem neste sininho.</span>
        </div>
      `;

      const html = `
        <div class="notif-sheet">
          ${canAskPush ? `
            <div class="notif-prompt-bar">
              <span>Quer receber avisos também na tela bloqueada?</span>
              <button type="button" class="btn btn-primary btn-sm" id="btn-enable-push-modal">Ativar</button>
            </div>
          ` : ''}
          <div class="notif-list">${listHtml}</div>
        </div>
      `;
      openModal('Notificações', html);

      const enableBtn = document.getElementById('btn-enable-push-modal');
      if (enableBtn) {
        enableBtn.addEventListener('click', async () => {
          enableBtn.disabled = true;
          enableBtn.textContent = 'Ativando...';
          try {
            await FinApp.push.subscribe();
            state.pushSubscribed = true;
            const bar = enableBtn.closest('.notif-prompt-bar');
            if (bar) bar.remove();
            showToast('Notificações ativadas no celular!');
          } catch (err) {
            showToast((err && err.message) || 'Não foi possível ativar agora.');
            enableBtn.disabled = false;
            enableBtn.textContent = 'Ativar';
          }
        });
      }
    };

    // Paint cached immediately, then refresh from Supabase
    renderList(state.notifications || []);
    if (state.user) {
      await loadNotifications();
      if (els.modalTitle && els.modalTitle.textContent === 'Notificações' && !els.modalBackdrop.hidden) {
        renderList(state.notifications || []);
      }
    }
    // Mark all current notifications as read
    const newest = (state.notifications || []).reduce((max, n) => {
      const t = new Date(n.created_at).getTime();
      return Number.isFinite(t) && t > max ? t : max;
    }, Date.now());
    setNotifReadAt(newest);
    updateNotifBadge();
  }

  function setupAutoPushSubscription() {
    if (!state.user || !FinApp.push || !FinApp.push.isSupported() || !FinApp.push.isConfigured()) return;

    const trySubscribe = async () => {
      try {
        await FinApp.push.subscribe();
        state.pushSubscribed = true;
      } catch (err) {
        console.warn('JR Finance push subscribe:', err);
      }
    };

    // If user already granted permission previously, silently ensure subscription is saved
    if (Notification.permission === 'granted') {
      trySubscribe();
      return;
    }

    // If not asked yet, trigger the native browser prompt once on first user tap
    // (Safari/iOS strictly requires a user gesture before showing the permission prompt)
    if (Notification.permission === 'default') {
      let asked = false;
      try { asked = localStorage.getItem('jr_finance_push_prompted_v1') === '1'; } catch (_) {}
      if (asked) return;

      const onFirstTap = () => {
        document.removeEventListener('click', onFirstTap, true);
        try { localStorage.setItem('jr_finance_push_prompted_v1', '1'); } catch (_) {}
        trySubscribe();
      };
      document.addEventListener('click', onFirstTap, true);
    }
  }

  async function boot() {
    // Request persistent storage so mobile browsers never wipe saved login/data
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(() => {});
    }

    // Restore privacy eye preference before first render
    try {
      state.hideValues = localStorage.getItem('jr_finance_hide_values_v1') === '1';
      document.body.classList.toggle('values-hidden', state.hideValues);
    } catch (_) {}

    cacheElements();
    startWelcomeSplash(true);
    await FinApp.db.init();
    bindAuthEvents();
    bindGlobalEvents();
    bindSwipeEvents();
    bindDragReorderEvents();
    bindAccountReorderEvents();
    bindPullToRefresh();
    bindFabScrollHide();
    registerSW();

    // Handle Supabase email links (#access_token=...&type=recovery / signup / error) BEFORE auto-login
    const authRedirect = FinApp.cloud && FinApp.cloud.consumeAuthHash
      ? FinApp.cloud.consumeAuthHash()
      : null;

    if (authRedirect && authRedirect.type === 'recovery') {
      pendingRecoveryToken = authRedirect.access_token;
      await reloadData();
      render();
      hideWelcomeSplashImmediate();
      showAuthScreen('update-password');
      showAuthMsg('success', 'Link validado! Defina sua nova senha abaixo.');
      notifyIfUpdated();
      return;
    }

    if (authRedirect && authRedirect.type === 'error') {
      await reloadData();
      render();
      hideWelcomeSplashImmediate();
      showAuthScreen('reset');
      showAuthMsg('error', authRedirect.error);
      notifyIfUpdated();
      return;
    }

    let offlinePref = false;
    try { offlinePref = localStorage.getItem(OFFLINE_PREF_KEY) === '1'; } catch (_) {}

    // Read cached session synchronously (ZERO network wait on splash!)
    let storedSession = null;
    try {
      const raw = localStorage.getItem('financas_azul_auth_session_v1');
      if (raw) storedSession = JSON.parse(raw);
    } catch (_) {}

    if (storedSession && storedSession.user && storedSession.access_token) {
      const entered = await enterCloudSession(storedSession, { instantLocal: true });
      if (entered) {
        setupAutoPushSubscription();
        updateWelcomeSplashName();
        finishWelcomeSplash(4600);
        try {
          const qs = new URLSearchParams(window.location.search);
          if (qs.get('openNotifications') === '1') {
            qs.delete('openNotifications');
            const cleanSearch = qs.toString();
            window.history.replaceState(null, '', window.location.pathname + (cleanSearch ? `?${cleanSearch}` : '') + window.location.hash);
            hideWelcomeSplashImmediate();
            openNotificationsModal();
          }
        } catch (_) {}
      } else {
        hideWelcomeSplashImmediate();
      }
    } else if (offlinePref && !(authRedirect && authRedirect.type === 'signup')) {
      state.offlineMode = true;
      await reloadData();
      render();
      updateWelcomeSplashName();
      finishWelcomeSplash(4600);
    } else {
      await reloadData();
      render();
      hideWelcomeSplashImmediate();
      showAuthScreen('login');
      if (authRedirect && authRedirect.type === 'signup') {
        showAuthMsg('success', 'E-mail confirmado com sucesso! Agora entre na sua conta.');
      }
    }

    notifyIfUpdated();
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
