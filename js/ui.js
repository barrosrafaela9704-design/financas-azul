(function () {
  const FinApp = (window.FinApp = window.FinApp || {});
  const esc = FinApp.escapeHtml;
  const toAmt = (v) => (FinApp.toAmount ? FinApp.toAmount(v) : (Number(v) || 0));

  function calcMonthTotals(transactions, monthKey) {
    let income = 0;
    let receivedIncome = 0;
    let pendingIncome = 0;
    let salary = 0;
    let pendingSalary = 0;
    let extras = 0;
    let expense = 0;
    let paidExpense = 0;
    let pendingExpense = 0;
    let count = 0;
    for (const tx of transactions) {
      if (!tx.date || !tx.date.startsWith(monthKey)) continue;
      count++;
      const val = toAmt(tx.amount);
      if (tx.type === 'income') {
        income += val;
        if (tx.paid) receivedIncome += val;
        else pendingIncome += val;
        if (tx.categoryId === 'cat-salario') {
          salary += val;
          if (!tx.paid) pendingSalary += val;
        } else {
          extras += val;
        }
      } else {
        expense += val;
        if (tx.paid) paidExpense += val;
        else pendingExpense += val;
      }
    }
    const r = (n) => Math.round(n * 100) / 100;
    income = r(income);
    receivedIncome = r(receivedIncome);
    pendingIncome = r(pendingIncome);
    salary = r(salary);
    pendingSalary = r(pendingSalary);
    extras = r(extras);
    expense = r(expense);
    paidExpense = r(paidExpense);
    pendingExpense = r(pendingExpense);
    const availableBalance = r(receivedIncome - paidExpense);
    const projectedBalance = r(income - expense);
    return {
      income,
      receivedIncome,
      pendingIncome,
      salary,
      pendingSalary,
      extras,
      expense,
      paidExpense,
      pendingExpense,
      availableBalance,
      projectedBalance,
      balance: availableBalance,
      count
    };
  }

  function calcAccountOpenDebt(transactions, acc) {
    if (!acc || (acc.kind !== 'credit' && acc.kind !== 'loan')) return 0;
    let total = 0;
    for (const t of (transactions || [])) {
      if (t.accountId !== acc.id || t.paid) continue;
      const amt = toAmt(t.amount);
      if (t.type === 'expense') total += amt;
      else if (acc.kind === 'credit' && t.type === 'income') total -= amt;
    }
    return Math.max(0, Math.round(total * 100) / 100);
  }

  function calcAccountMonthInvoice(transactions, acc, monthKey) {
    let total = 0;
    let count = 0;
    for (const t of (transactions || [])) {
      if (t.accountId !== acc.id || !t.date || !t.date.startsWith(monthKey)) continue;
      const amt = toAmt(t.amount);
      if (t.type === 'expense') {
        total += amt;
        count++;
      } else if (acc.kind === 'credit' && t.type === 'income') {
        total -= amt;
        count++;
      }
    }
    return { total: Math.round(total * 100) / 100, count };
  }

  function findCat(state, id) {
    return state.categories.find((c) => c.id === id) || {
      id: 'unknown',
      name: 'Sem categoria',
      color: '#64748B',
      icon: '📌',
      type: 'expense'
    };
  }

  function findAcc(state, id) {
    return state.accounts.find((a) => a.id === id) || {
      id: 'unknown',
      name: 'Conta removida',
      color: '#64748B',
      role: 'Removida',
      initial: '—',
      isRemoved: true
    };
  }

  const SUM_PLUS_SVG = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
  const CHECK_SVG = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m3.5 8.5 3 3 6-6.5"/></svg>';
  const GRIP_SVG = '<svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="3.5" r="1.2"/><circle cx="10.5" cy="3.5" r="1.2"/><circle cx="5.5" cy="8" r="1.2"/><circle cx="10.5" cy="8" r="1.2"/><circle cx="5.5" cy="12.5" r="1.2"/><circle cx="10.5" cy="12.5" r="1.2"/></svg>';

  function sortTransactions(list, categories) {
    const catNameById = new Map((categories || []).map((c) => [c.id, String(c.name || '').toLowerCase()]));
    return list.slice().sort((a, b) => {
      const ha = typeof a.sortOrder === 'number';
      const hb = typeof b.sortOrder === 'number';
      if (ha && hb) return a.sortOrder - b.sortOrder;
      if (ha) return -1;
      if (hb) return 1;
      // Smart default: group by type (income first), then keep same categories together
      if (a.type !== b.type) return a.type === 'income' ? -1 : 1;
      const ca = catNameById.get(a.categoryId) || '';
      const cb = catNameById.get(b.categoryId) || '';
      if (ca !== cb) return ca.localeCompare(cb, 'pt-BR');
      // Same category: sort by description slightly closer together, then newest date
      return (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0);
    });
  }

  function renderTxItem(state, tx, opts) {
    const cat = findCat(state, tx.categoryId);
    const acc = findAcc(state, tx.accountId);
    const pm = tx.paymentMethod ? FinApp.getPaymentMethod(tx.paymentMethod) : null;
    const isIncome = tx.type === 'income';
    const isPaid = Boolean(tx.paid);
    const isSumMode = Boolean(opts && opts.selectMode);
    const isSumChecked = isSumMode && Boolean(opts.selectedSet && opts.selectedSet.has(tx.id));
    const instBadge = tx.installmentTotal > 1
      ? `<span class="installment-tag">${tx.installmentNumber}/${tx.installmentTotal}</span>`
      : '';
    const payLabel = pm
      ? (tx.paymentMethod === 'credit' ? `Crédito · ${acc.name}` : pm.short)
      : acc.name;
    const statusBadge = isPaid
      ? `<span class="tx-badge paid">${isIncome ? 'Recebido' : 'Pago'}</span>`
      : `<span class="tx-badge pending">${isIncome ? 'A receber' : 'Pendente'}</span>`;

    if (isSumMode) {
      // Apenas saídas em aberto viram caixinha para somar; itens já pagos e entradas permanecem fora da soma.
      if (isPaid || isIncome) {
        return `
          <div class="tx-item sum-paid-row">
            <span class="paid-check ${isPaid ? 'checked' : ''}" aria-label="${isPaid ? (isIncome ? 'Recebido' : 'Pago') : 'A receber'}">${isPaid ? CHECK_SVG : ''}</span>
            <span class="tx-icon" style="background:${isIncome ? '#EAF4F0' : '#EEF2F7'};color:${isIncome ? '#0D4F3E' : '#0B2A4A'}">
              ${FinApp.renderCategoryIcon(cat, 18)}
            </span>
            <span class="tx-info">
              <span class="tx-desc" style="display:block">${esc(tx.description || cat.name)}${instBadge}</span>
              <span class="tx-meta">
                <span>${esc(cat.name)}</span>
                <span class="tx-badge pay">${esc(payLabel)}</span>
                ${statusBadge}
              </span>
            </span>
            <span class="tx-right">
              <span class="tx-amount ${isIncome ? 'income' : 'expense'}" style="display:block">
                ${isIncome ? '+' : '-'} ${FinApp.formatBRL(tx.amount)}
              </span>
              <span class="tx-date" style="display:block">${FinApp.formatDayMonth(tx.date)}</span>
            </span>
          </div>
        `;
      }
      return `
        <button
          type="button"
          class="tx-item sum-selectable ${isSumChecked ? 'selected' : ''}"
          data-action="toggle-sum-select"
          data-id="${esc(tx.id)}"
        >
          <span class="sum-check-circle ${isSumChecked ? 'checked' : ''}">${isSumChecked ? SUM_PLUS_SVG : ''}</span>
          <span class="tx-icon" style="background:${isIncome ? '#EAF4F0' : '#EEF2F7'};color:${isIncome ? '#0D4F3E' : '#0B2A4A'}">
            ${FinApp.renderCategoryIcon(cat, 18)}
          </span>
          <span class="tx-info">
            <span class="tx-desc" style="display:block">${esc(tx.description || cat.name)}${instBadge}</span>
            <span class="tx-meta">
              <span>${esc(cat.name)}</span>
              <span class="tx-badge pay">${esc(payLabel)}</span>
              ${statusBadge}
            </span>
          </span>
          <span class="tx-right">
            <span class="tx-amount ${isIncome ? 'income' : 'expense'}" style="display:block">
              ${isIncome ? '+' : '-'} ${FinApp.formatBRL(tx.amount)}
            </span>
            <span class="tx-date" style="display:block">${FinApp.formatDayMonth(tx.date)}</span>
          </span>
        </button>
      `;
    }

    return `
      <div class="tx-swipe-wrap" data-swipe-id="${esc(tx.id)}">
        <button
          type="button"
          class="tx-swipe-delete"
          data-action="delete-tx-inline"
          data-id="${esc(tx.id)}"
          aria-label="Apagar lançamento"
        >
          ${FinApp.UI_ICONS.trash}
          <span>Apagar</span>
        </button>
        <div class="tx-item">
          <button
            type="button"
            class="paid-check ${isPaid ? 'checked' : ''}"
            data-action="toggle-paid"
            data-id="${esc(tx.id)}"
            aria-label="${isPaid ? 'Marcar como pendente' : 'Marcar como pago'}"
            title="${isPaid ? (isIncome ? 'Recebido — clique para desfazer' : 'Pago — clique para desfazer') : (isIncome ? 'Marcar como recebido' : 'Marcar como pago')}"
          >${CHECK_SVG}</button>
          <button type="button" class="tx-main-btn" data-action="edit-tx" data-id="${esc(tx.id)}">
            <span class="tx-icon" style="background:${isIncome ? '#EAF4F0' : '#EEF2F7'};color:${isIncome ? '#0D4F3E' : '#0B2A4A'}">
              ${FinApp.renderCategoryIcon(cat, 18)}
            </span>
            <span class="tx-info">
              <span class="tx-desc" style="display:block">${esc(tx.description || cat.name)}${instBadge}</span>
              <span class="tx-meta">
                <span>${esc(cat.name)}</span>
                <span class="tx-badge pay">${esc(payLabel)}</span>
                ${statusBadge}
              </span>
            </span>
          <span class="tx-right">
            <span class="tx-amount ${isIncome ? 'income' : 'expense'}" style="display:block">
              ${isIncome ? '+' : '-'} ${FinApp.formatBRL(tx.amount)}
            </span>
            <span class="tx-date" style="display:block">${FinApp.formatDayMonth(tx.date)}</span>
          </span>
        </button>
        <span class="tx-drag-handle" data-drag-id="${esc(tx.id)}" title="Arraste para reordenar" aria-label="Reordenar">${GRIP_SVG}</span>
        </div>
      </div>
    `;
  }

  function renderDemoBanner(state) {
    const demoTxs = (state.transactions || []).filter((t) => t.isDemo);
    const demoRecs = (state.recurring || []).filter((r) => r.isDemo);
    const demoInvs = (state.investments || []).filter((i) => i.isDemo);
    const hasAnyDemo = demoTxs.length > 0 || demoRecs.length > 0 || demoInvs.length > 0;
    if (!hasAnyDemo) return '';
    const hasInternet = demoTxs.some((t) => t.categoryId === 'cat-internet');
    return `
      <div class="demo-banner">
        <span>Modo exemplo ativo.</span>
        <div class="demo-banner-actions">
          ${demoTxs.length > 0 && !hasInternet ? `<button data-action="reload-demo">Atualizar</button>` : ''}
          <button data-action="clear-demo">Limpar</button>
        </div>
      </div>
    `;
  }

  function renderRecurringCard(state, monthTxs) {
    const rules = (state.recurring || []).filter((r) => r.active !== false);
    const launchedSet = new Set(
      monthTxs.filter((t) => t.recurringId).map((t) => t.recurringId)
    );
    const pendingRules = rules.filter((r) => !launchedSet.has(r.id));

    if (!rules.length) {
      return `
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">${FinApp.renderUiIcon('repeat', 16)} Contas fixas e salário</h2>
            <button class="card-link" data-action="manage-recurring">Configurar</button>
          </div>
          <p class="small-note">Cadastre salário, aluguel, energia, internet, plano de celular e serviços gerais para lançar todo mês com 1 toque.</p>
        </div>
      `;
    }

    const previewHtml = rules.slice(0, 6).map((r) => {
      const done = launchedSet.has(r.id);
      const isInc = r.type === 'income';
      const pm = FinApp.getPaymentMethod(r.paymentMethod || (isInc ? 'transfer' : 'pix'));
      return `
        <div class="rec-row ${done ? 'launched' : ''}">
          <div class="rec-info">
            <div class="rec-name">${esc(r.description)}</div>
            <div class="rec-meta">Dia ${String(r.dayOfMonth || 1).padStart(2, '0')} · ${esc(pm.short)} · <span class="rec-amount ${isInc ? 'text-green' : 'text-red'}" style="font-weight:700">${isInc ? '+' : '-'} ${FinApp.formatBRL(r.amount)}</span></div>
          </div>
          <div class="rec-right">
            ${done
              ? `<span class="rec-badge-done">✓ Lançada</span>`
              : `<button class="btn-launch-rec" data-action="launch-recurring-one" data-id="${esc(r.id)}">Lançar</button>`
            }
          </div>
        </div>
      `;
    }).join('');

    return `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">${FinApp.renderUiIcon('repeat', 16)} Contas fixas e salário</h2>
          <button class="card-link" data-action="manage-recurring">Gerenciar (${rules.length})</button>
        </div>
        <div class="recurring-summary-list">${previewHtml}</div>
        ${pendingRules.length > 0 ? `
          <div class="rec-footer-actions">
            <button class="btn btn-primary btn-sm btn-block" data-action="launch-recurring-all">
              Lançar ${pendingRules.length} pendente${pendingRules.length === 1 ? '' : 's'} neste mês
            </button>
          </div>
        ` : ''}
      </div>
    `;
  }

  function renderMigrationBanner(state) {
    if (!state.pendingLocalMigration) return '';
    const count = state.pendingLocalMigration.transactions.length;
    return `
      <div class="sync-banner">
        <span>Encontramos <strong>${count} lançamentos</strong> salvos só neste aparelho. Quer enviar para a sua conta na nuvem (${esc(state.user ? state.user.email : '')})?</span>
        <div class="sync-banner-actions">
          <button class="btn btn-primary btn-sm" data-action="migrate-local-to-cloud">Enviar para nuvem</button>
          <button class="btn btn-secondary btn-sm" data-action="dismiss-migration">Agora não</button>
        </div>
      </div>
    `;
  }

  function getGreetingInfo(state) {
    const prof = state.userProfile || {};
    let name = (prof.name || '').trim();
    if (!name && state.user && state.user.full_name) {
      name = state.user.full_name.trim();
    }
    const merged = { ...prof, sex: prof.sex || (state.user && state.user.sex) || '' };
    const greeting = FinApp.resolveGreeting ? FinApp.resolveGreeting(merged, name) : (prof.greeting || 'Olá');
    return { greeting, name: name || 'Seu nome' };
  }

  /* ======================================================================
     Tab 1: Resumo (Azul-Marinho Sóbreo)
     ====================================================================== */
  function renderResumo(state) {
    const totals = calcMonthTotals(state.transactions, state.currentMonth);
    const monthTxs = sortTransactions(
      state.transactions.filter((t) => t.date && t.date.startsWith(state.currentMonth)),
      state.categories
    );

    const { greeting, name } = getGreetingInfo(state);

    // Category breakdown (expenses only)
    const expByCat = new Map();
    for (const tx of monthTxs) {
      if (tx.type !== 'expense') continue;
      expByCat.set(tx.categoryId, (expByCat.get(tx.categoryId) || 0) + toAmt(tx.amount));
    }
    const sortedCats = Array.from(expByCat.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    const breakdownHtml = sortedCats.length
      ? `
        <div class="breakdown-list">
          ${sortedCats.map(([catId, val]) => {
            const cat = findCat(state, catId);
            const pct = totals.expense > 0 ? Math.round((val / totals.expense) * 100) : 0;
            return `
              <div class="breakdown-item">
                <div class="breakdown-row">
                  <span class="breakdown-name">
                    <span class="cat-dot" style="background:${esc(cat.color)}"></span>
                    <span style="display:inline-flex;align-items:center;gap:5px">${FinApp.renderCategoryIcon(cat, 14)} ${esc(cat.name)}</span>
                  </span>
                  <span class="breakdown-val">
                    ${FinApp.formatBRL(val)}
                    <span class="breakdown-pct">${pct}%</span>
                  </span>
                </div>
                <div class="progress-track">
                  <div class="progress-fill" style="width:${pct}%;background:${esc(cat.color)}"></div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `
      : `<p class="small-note">Nenhuma saída registrada em ${esc(FinApp.formatMonthLabel(state.currentMonth))}.</p>`;

    // Quick summary of reserva category
    const reservaTotal = (state.investments || [])
      .reduce((acc, inv) => acc + toAmt(inv.currentAmount), 0);

    const recentHtml = monthTxs.length
      ? `<div class="tx-list">${monthTxs.slice(0, 6).map((t) => renderTxItem(state, t)).join('')}</div>`
      : `
        <div class="empty-state">
          <div class="empty-icon">
            <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 5v14"/><path d="M5 12h14"/>
            </svg>
          </div>
          <h3>Comece seu mês por aqui</h3>
          <p>Lance seu salário, gastos do dia a dia, faturas de cartão ou parcelas de empréstimo.</p>
          <div class="empty-actions">
            <button class="btn btn-primary" data-action="new-tx">1º lançamento</button>
            ${state.transactions.length === 0 ? `<button class="btn btn-secondary" data-action="load-demo">Carregar exemplo</button>` : ''}
          </div>
        </div>
      `;

    return `
      <div class="tab-section">
        ${renderMigrationBanner(state)}
        ${renderDemoBanner(state)}

        <div class="welcome-row">
          <button type="button" class="welcome-user-btn" data-action="edit-profile" title="Editar perfil e foto">
            ${(state.userProfile && state.userProfile.photo)
              ? `<img src="${esc(state.userProfile.photo)}" alt="" class="user-avatar-sm" />`
              : `<span class="user-avatar-sm initials">${esc((name || 'JR').slice(0, 1).toUpperCase())}</span>`}
            <p class="welcome-text"><span>${esc(greeting)},</span> ${esc(name)}</p>
          </button>
          <button type="button" class="welcome-edit-btn" data-action="edit-profile" title="Alterar nome, foto e saudação" aria-label="Alterar nome, foto e saudação">
            ${FinApp.UI_ICONS.edit}
          </button>
        </div>

        <div class="hero-card status-navy">
          <div class="hero-top">
            <span class="hero-label">Saldo na conta</span>
            <button
              type="button"
              class="eye-toggle-btn"
              data-action="toggle-privacy"
              aria-pressed="${state.hideValues ? 'true' : 'false'}"
              aria-label="${state.hideValues ? 'Mostrar valores' : 'Ocultar valores'}"
              title="${state.hideValues ? 'Mostrar valores' : 'Ocultar valores'}"
            >${state.hideValues ? FinApp.UI_ICONS.eyeOff : FinApp.UI_ICONS.eye}</button>
          </div>
          <div class="hero-amount">${FinApp.formatBRL(totals.availableBalance)}</div>
          <div class="hero-stats" style="grid-template-columns:repeat(3,1fr);gap:8px">
            <div class="hero-stat" style="padding:9px 10px">
              <div class="hero-stat-label">Entradas</div>
              <div class="hero-stat-value" style="font-size:0.9rem">${FinApp.formatBRL(totals.income)}</div>
            </div>
            <div class="hero-stat" style="padding:9px 10px">
              <div class="hero-stat-label">Pago</div>
              <div class="hero-stat-value" style="font-size:0.9rem">${FinApp.formatBRL(totals.paidExpense)}</div>
            </div>
            <div class="hero-stat" style="padding:9px 10px">
              <div class="hero-stat-label">Total mês</div>
              <div class="hero-stat-value" style="font-size:0.9rem">${FinApp.formatBRL(totals.expense)}</div>
            </div>
          </div>
          <div class="hero-subline">
            ${totals.pendingIncome > 0 ? `<span>A receber: <strong>${FinApp.formatBRL(totals.pendingIncome)}</strong></span>` : ''}
            <span>Em aberto: <strong>${FinApp.formatBRL(totals.pendingExpense)}</strong></span>
            <span>Previsão: <strong>${FinApp.formatBRL(totals.projectedBalance)}</strong></span>
          </div>
        </div>

        <div class="split-income-grid">
          <button type="button" class="split-income-card" data-action="new-tx-cat" data-type="income" data-cat="cat-salario">
            <div class="split-income-top">
              <span class="split-income-label">Salário</span>
              <span class="split-income-dot" style="background:#059669"></span>
            </div>
            <div class="split-income-val">${FinApp.formatBRL(totals.salary)}</div>
            <div class="split-income-sub">${totals.pendingSalary > 0 ? `A receber: <span class="money-mask">${FinApp.formatBRL(totals.pendingSalary)}</span>` : 'Recebido · toque p/ lançar'}</div>
          </button>

          <button type="button" class="split-income-card" data-action="new-tx-cat" data-type="income" data-cat="cat-extra">
            <div class="split-income-top">
              <span class="split-income-label">Renda extra</span>
              <span class="split-income-dot" style="background:#0284C7"></span>
            </div>
            <div class="split-income-val">${FinApp.formatBRL(totals.extras)}</div>
            <div class="split-income-sub">Toque p/ lançar</div>
          </button>
        </div>

        <div class="quick-actions">
          <button class="btn-quick income" data-action="new-tx" data-type="income">
            <span>＋</span> Nova entrada
          </button>
          <button class="btn-quick expense" data-action="new-tx" data-type="expense">
            <span>－</span> Nova saída
          </button>
        </div>

        <div class="metrics-row">
          <div class="metric-box">
            <div class="metric-label">Contas pendentes</div>
            <div class="metric-value ${totals.pendingExpense > 0 ? 'text-red' : 'text-muted'}">
              ${FinApp.formatBRL(totals.pendingExpense)}
            </div>
            <div class="metric-sub">neste mês</div>
          </div>
          <div class="metric-box">
            <div class="metric-label">Investimentos e reserva</div>
            <div class="metric-value text-green">${FinApp.formatBRL(reservaTotal)}</div>
            <div class="metric-sub">total guardado</div>
          </div>
        </div>

        ${renderRecurringCard(state, monthTxs)}

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Maiores gastos do mês</h2>
            <button class="card-link" data-action="go-tab" data-tab="lancamentos">Ver extrato</button>
          </div>
          ${breakdownHtml}
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Últimos lançamentos</h2>
            ${monthTxs.length > 6 ? `<button class="card-link" data-action="go-tab" data-tab="lancamentos">Ver todos (${monthTxs.length})</button>` : ''}
          </div>
          ${recentHtml}
        </div>
      </div>
    `;
  }

  /* ======================================================================
     Tab 2: Extrato / Lançamentos (Verde-água / Teal)
     ====================================================================== */
  function renderLancamentos(state) {
    const f = state.filters;
    const monthTxs = sortTransactions(
      state.transactions.filter((t) => t.date && t.date.startsWith(state.currentMonth)),
      state.categories
    );

    const q = (f.search || '').trim().toLowerCase();
    const matchesOtherFilters = (tx) => {
      if (f.accountId !== 'all' && tx.accountId !== f.accountId) return false;
      if (f.categoryId !== 'all' && tx.categoryId !== f.categoryId) return false;
      if (f.paymentMethod && f.paymentMethod !== 'all' && (tx.paymentMethod || '') !== f.paymentMethod) return false;
      if (q) {
        const cat = findCat(state, tx.categoryId);
        const acc = findAcc(state, tx.accountId);
        const pm = tx.paymentMethod ? FinApp.getPaymentMethod(tx.paymentMethod).label : '';
        const hay = `${tx.description || ''} ${tx.notes || ''} ${cat.name} ${acc.name} ${pm}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    };

    const monthByFilters = monthTxs.filter(matchesOtherFilters);
    const filtered = monthByFilters.filter((tx) => {
      if (f.type === 'income' && tx.type !== 'income') return false;
      // Aba "Saídas": lista somente saídas marcadas como Pago (pelo check ou dentro do lançamento)
      if (f.type === 'expense' && !(tx.type === 'expense' && tx.paid)) return false;
      if (f.type === 'open' && !(tx.type === 'expense' && !tx.paid)) return false;
      return true;
    });

    // Em "Saídas" e "Em aberto", o painel de resumo permanece alimentado com Entradas, Pago e Em aberto do mês
    // (mantendo a lista abaixo filtrada somente no tipo selecionado).
    const summarySource = (f.type === 'expense' || f.type === 'open') ? monthByFilters : filtered;
    const round2 = (n) => Math.round(n * 100) / 100;
    const filteredIn = round2(summarySource.filter((t) => t.type === 'income').reduce((s, t) => s + toAmt(t.amount), 0));
    const filteredPaid = round2(summarySource.filter((t) => t.type === 'expense' && t.paid).reduce((s, t) => s + toAmt(t.amount), 0));
    const filteredOpen = round2(summarySource.filter((t) => t.type === 'expense' && !t.paid).reduce((s, t) => s + toAmt(t.amount), 0));
    const filteredTotalMonth = round2(filteredPaid + filteredOpen);
    const filteredNet = round2(filteredIn - filteredTotalMonth);

    const isSumMode = Boolean(state.sumSelectMode);
    const sumSet = new Set(state.sumSelectedIds || []);
    const unpaidFiltered = filtered.filter((t) => !t.paid && t.type === 'expense');
    // Preserve click order so equation matches what the user tapped!
    const sumOrder = state.sumSelectedIds || [];
    const byId = new Map(unpaidFiltered.map((t) => [t.id, t]));
    const sumItems = isSumMode ? sumOrder.map((id) => byId.get(id)).filter(Boolean) : [];
    const hasUnpaidInstallments = unpaidFiltered.some((t) => t.installmentTotal > 1);
    const sumTotal = round2(sumItems.reduce((s, t) => s + toAmt(t.amount), 0));
    const fmtNum = (v) => FinApp.formatBRL(v).replace(/^R\$\s*/i, '');
    const equationParts = sumItems.map((it) => {
      const cat = findCat(state, it.categoryId);
      const rawName = (it.description || cat.name || 'Conta').trim();
      const shortName = rawName.length > 14 ? `${rawName.slice(0, 13)}…` : rawName;
      return `${esc(shortName)} <span class="eq-num">(${fmtNum(it.amount)})</span>`;
    });
    const equationHtml = sumItems.length
      ? equationParts.join(' <span class="eq-op">+</span> ') + ' <span class="eq-op">=</span>'
      : 'Toque nas contas em aberto para somar';

    const listHtml = filtered.length
      ? `<div class="tx-list">${filtered.map((t) => renderTxItem(state, t, { selectMode: isSumMode, selectedSet: sumSet })).join('')}</div>`
      : `
        <div class="empty-state">
          <div class="empty-icon">
            <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
          </div>
          <h3>Nada encontrado</h3>
          <p>Não há lançamentos neste mês com os filtros selecionados.</p>
          <button class="btn btn-primary btn-sm" data-action="new-tx">Adicionar lançamento</button>
        </div>
      `;

    return `
      <div class="tab-section">
        ${renderMigrationBanner(state)}
        ${renderDemoBanner(state)}

        <div class="filter-stack">
          <div class="search-box">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
            <input id="filter-search" type="search" placeholder="Buscar descrição, serviços gerais, internet..." value="${esc(f.search)}" />
          </div>

          <div class="chip-row">
            <button class="chip ${f.type === 'all' ? 'active' : ''}" data-action="filter-type" data-value="all">Tudo</button>
            <button class="chip ${f.type === 'income' ? 'active' : ''}" data-action="filter-type" data-value="income">Entradas</button>
            <button class="chip ${f.type === 'expense' ? 'active' : ''}" data-action="filter-type" data-value="expense">Saídas</button>
            <button class="chip ${f.type === 'open' ? 'active' : ''}" data-action="filter-type" data-value="open">Em aberto</button>
            <select class="filter-select" id="filter-payment" aria-label="Filtrar por forma de pagamento">
              <option value="all">Qualquer pagamento</option>
              ${FinApp.PAYMENT_METHODS.map((pm) => `<option value="${esc(pm.id)}" ${f.paymentMethod === pm.id ? 'selected' : ''}>${esc(pm.short)}</option>`).join('')}
            </select>
            <select class="filter-select" id="filter-account" aria-label="Filtrar por conta">
              <option value="all">Todas as contas</option>
              ${state.accounts.map((a) => `<option value="${esc(a.id)}" ${f.accountId === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}
            </select>
            <select class="filter-select" id="filter-category" aria-label="Filtrar por categoria">
              <option value="all">Todas categorias</option>
              ${state.categories.map((c) => `<option value="${esc(c.id)}" ${f.categoryId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="extrato-summary-card">
          <div class="extrato-sum-top">
            <div class="extrato-kpi in">
              <div class="extrato-kpi-label">Entradas</div>
              <div class="extrato-kpi-val">${FinApp.formatBRL(filteredIn)}</div>
            </div>
            <div class="extrato-kpi open">
              <div class="extrato-kpi-label">Em aberto</div>
              <div class="extrato-kpi-val">${FinApp.formatBRL(filteredOpen)}</div>
            </div>
          </div>
          <div class="extrato-sum-bottom">
            <div>
              <div class="extrato-mini-lbl">Pago</div>
              <div class="extrato-mini-val">${FinApp.formatBRL(filteredPaid)}</div>
            </div>
            <div>
              <div class="extrato-mini-lbl">Total do mês</div>
              <div class="extrato-mini-val">${FinApp.formatBRL(filteredTotalMonth)}</div>
            </div>
            <div>
              <div class="extrato-mini-lbl">Resultado</div>
              <div class="extrato-mini-val ${filteredNet > 0 ? 'text-green' : filteredNet < 0 ? 'text-red' : ''}">
                ${FinApp.formatBRL(filteredNet, true)}
              </div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="extrato-card-head">
            <div class="extrato-head-row">
              <h2 class="card-title">${filtered.length} ${filtered.length === 1 ? 'lançamento' : 'lançamentos'}</h2>
            </div>
            <div class="extrato-toolbar" role="toolbar" aria-label="Ações do extrato">
              <button type="button" class="etb-btn add" data-action="new-tx" title="Adicionar lançamento">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
                <span>Novo</span>
              </button>
              ${unpaidFiltered.length ? `
                <span class="etb-sep" aria-hidden="true"></span>
                <button type="button" class="etb-btn sum ${isSumMode ? 'active' : ''}" data-action="toggle-sum-mode" title="Somar contas e parcelas em aberto">
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/></svg>
                  <span>${isSumMode ? 'Concluir' : 'Somar'}</span>
                </button>
              ` : ''}
              <span class="etb-sep" aria-hidden="true"></span>
              <button type="button" class="etb-btn" data-action="smart-group-tx" title="Agrupar por categoria">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16M4 12h10M4 18h6"/></svg>
                <span>Agrupar</span>
              </button>
              <span class="etb-sep" aria-hidden="true"></span>
              <button type="button" class="etb-btn" data-action="open-import" title="Importar extrato">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3m0 12-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>
                <span>Importar</span>
              </button>
            </div>
          </div>
          ${listHtml}
        </div>
        ${isSumMode ? `
          <div class="sum-floating-bar" role="status" aria-live="polite">
            <div class="sum-bar-head">
              <div class="sum-bar-title">
                <span class="sum-gold-dot" aria-hidden="true"></span>
                <span>CALCULADORA${sumItems.length ? ` · ${sumItems.length} ${sumItems.length === 1 ? 'CONTA' : 'CONTAS'}` : ''}</span>
              </div>
              <button type="button" class="sum-close-btn" data-action="toggle-sum-mode" aria-label="Fechar soma">×</button>
            </div>
            <div class="sum-display-panel">
              <div class="sum-equation">${equationHtml}</div>
              <div class="sum-total-line">
                <span class="sum-total-cur">R$</span>
                <strong>${fmtNum(sumTotal)}</strong>
              </div>
            </div>
            <div class="sum-gold-divider" aria-hidden="true"></div>
            <div class="sum-filter-row">
              ${hasUnpaidInstallments ? `<button type="button" class="sum-chip" data-action="sum-select-installments">Parcelas</button>` : ''}
              <button type="button" class="sum-chip" data-action="sum-select-open">Em aberto</button>
              <button type="button" class="sum-chip" data-action="sum-select-all">${sumItems.length === unpaidFiltered.length && unpaidFiltered.length > 0 ? 'Desmarcar' : 'Todas'}</button>
            </div>
            <div class="sum-bottom-row">
              ${sumItems.length ? `<button type="button" class="sum-chip subtle" data-action="sum-clear">Limpar</button>` : '<span></span>'}
              ${sumItems.length ? `<button type="button" class="sum-pay-btn" data-action="sum-mark-paid">${CHECK_SVG}<span>${sumItems.length === 1 ? 'Quitar' : `Quitar (${sumItems.length})`}</span></button>` : ''}
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }

  /* ======================================================================
     Tab 3: Contas & Cartões (Roxo) — com Faturas / Parcelas Mês a Mês!
     ====================================================================== */
  function buildAccountMonths(transactions, accountId, baseMonth, pinnedMonth) {
    // Collect actual months with data for this card/loan so long histories (or 60x plans) never hide months
    const txMonths = new Set();
    let earliestMk = null;
    let latestMk = null;
    for (const tx of transactions) {
      if (tx.accountId === accountId && tx.date && /^\d{4}-\d{2}/.test(tx.date)) {
        const mk = tx.date.slice(0, 7);
        txMonths.add(mk);
        if (!earliestMk || mk < earliestMk) earliestMk = mk;
        if (!latestMk || mk > latestMk) latestMk = mk;
      }
    }

    const validPinned = pinnedMonth && /^\d{4}-\d{2}$/.test(pinnedMonth) ? pinnedMonth : null;
    const anchor = validPinned || baseMonth;

    let startMk = baseMonth;
    if (earliestMk && earliestMk < startMk) startMk = earliestMk;
    if (validPinned && validPinned < startMk) startMk = validPinned;

    let endMk = FinApp.shiftMonth(baseMonth, 5);
    if (latestMk && latestMk > endMk) endMk = latestMk;
    if (validPinned && validPinned > endMk) endMk = validPinned;

    // Build continuous range up to 72 months (covers 60x financing + 12 months history)
    const continuous = [];
    let cur = startMk;
    while (continuous.length < 72 && cur <= endMk) {
      continuous.push(cur);
      cur = FinApp.shiftMonth(cur, 1);
    }
    if (cur > endMk) return continuous;

    // For histories longer than 72 months, anchor a continuous window around currentMonth/pinnedMonth
    // (12 months back + 60 months forward) and include any actual data/base/pinned months outside it
    const merged = new Set(txMonths);
    merged.add(baseMonth);
    if (validPinned) merged.add(validPinned);
    const winStart = FinApp.shiftMonth(anchor, -12);
    const winEnd = FinApp.shiftMonth(anchor, 60);
    let w = winStart;
    for (let i = 0; i <= 72 && w <= winEnd; i++) {
      merged.add(w);
      w = FinApp.shiftMonth(w, 1);
    }
    return Array.from(merged).sort();
  }

  function renderContas(state) {
    const monthTxs = state.transactions.filter((t) => t.date && t.date.startsWith(state.currentMonth));

    const CHEV_DOWN = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
    const CHEV_UP = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>';

    const renderAccountCard = (acc) => {
      const txs = monthTxs.filter((t) => t.accountId === acc.id);
      const inc = Math.round(txs.filter((t) => t.type === 'income').reduce((s, t) => s + toAmt(t.amount), 0) * 100) / 100;
      const exp = Math.round(txs.filter((t) => t.type === 'expense').reduce((s, t) => s + toAmt(t.amount), 0) * 100) / 100;
      const bal = Math.round((inc - exp) * 100) / 100;

      // Recolhido (compact 1-line bar — keeps card there without taking space!)
      if (acc.collapsed) {
        const collapsedInvoice = acc.kind === 'credit'
          ? calcAccountMonthInvoice(state.transactions, acc, state.currentMonth)
          : null;
        const compactHtml = acc.kind === 'credit'
          ? (collapsedInvoice.count > 0 ? `Fatura: <span class="money-mask">${FinApp.formatBRL(collapsedInvoice.total)}</span>` : 'Sem gasto no mês')
          : `${txs.length} lanç. · <span class="money-mask">${FinApp.formatBRL(bal, true)}</span>`;
        return `
          <div class="account-card collapsed" data-acc-id="${esc(acc.id)}">
            <div class="account-top">
              <span class="acc-drag-handle" data-acc-drag-id="${esc(acc.id)}" title="Arraste para reordenar" aria-label="Reordenar">${GRIP_SVG}</span>
              ${FinApp.renderAccountAvatar(acc)}
              <div class="account-name-wrap">
                <h3 class="account-name" style="font-size:0.9rem">${esc(acc.name)}</h3>
                <div class="account-type">${compactHtml}</div>
              </div>
              <div class="acc-header-btns">
                <button type="button" class="btn-icon-soft" data-action="toggle-collapse-acc" data-id="${esc(acc.id)}" title="Expandir cartão" aria-label="Expandir cartão">
                  ${CHEV_DOWN}
                </button>
                <button type="button" class="btn-icon-soft del" data-action="delete-account" data-id="${esc(acc.id)}" title="Apagar cartão/conta" aria-label="Apagar cartão/conta">
                  ${FinApp.UI_ICONS.trash}
                </button>
              </div>
            </div>
          </div>
        `;
      }

      const isCardOrLoan = acc.kind === 'credit' || acc.kind === 'loan';
      let limitOrLoanHtml = '';
      let invoiceSectionHtml = '';
      let activeCardMonth = state.currentMonth;

      if (acc.kind === 'credit') {
        const cardLimit = toAmt(acc.limit);
        const openFuture = calcAccountOpenDebt(state.transactions, acc);
        const usedPct = cardLimit > 0 ? Math.min(100, Math.round((openFuture / cardLimit) * 100)) : 0;
        const available = Math.max(0, Math.round((cardLimit - openFuture) * 100) / 100);
        const barColor = usedPct >= 90 ? '#DC2626' : usedPct >= 70 ? '#D97706' : acc.color;
        const closeTxt = acc.closingDay ? `Fecha dia ${acc.closingDay}` : 'Fechamento não def.';
        const dueTxt = acc.dueDay ? `Vence dia ${acc.dueDay}` : 'Vencimento não def.';

        limitOrLoanHtml = `
          <div class="card-limit-box">
            ${cardLimit > 0 ? `
              <div class="card-limit-top">
                <span>Limite comprometido (${usedPct}%)</span>
                <span>Disp.: <strong class="text-green">${FinApp.formatBRL(available)}</strong></span>
              </div>
              <div class="progress-track">
                <div class="progress-fill" style="width:${usedPct}%;background:${esc(barColor)}"></div>
              </div>
            ` : ''}
            <div class="card-dates-row">
              <div style="display:flex;gap:5px;flex-wrap:wrap">
                <span class="date-pill">${esc(closeTxt)}</span>
                <span class="date-pill">${esc(dueTxt)}</span>
              </div>
              <button class="card-link" data-action="config-card" data-id="${esc(acc.id)}">Configurar</button>
            </div>
          </div>
        `;
      } else if (acc.kind === 'loan') {
        const loanItems = state.transactions.filter((t) => t.accountId === acc.id && t.type === 'expense');
        const paidItems = loanItems.filter((t) => t.paid);
        const remainingItems = loanItems.filter((t) => !t.paid);
        const remainingSum = Math.round(remainingItems.reduce((s, t) => s + toAmt(t.amount), 0) * 100) / 100;
        const totalSum = Math.round(loanItems.reduce((s, t) => s + toAmt(t.amount), 0) * 100) / 100;
        const loanPct = loanItems.length > 0 ? Math.round((paidItems.length / loanItems.length) * 100) : 0;

        limitOrLoanHtml = `
          <div class="loan-progress-box">
            <div class="loan-progress-top">
              <span>${paidItems.length} de ${loanItems.length} parcelas pagas (${loanPct}%)</span>
              <span>Falta: ${FinApp.formatBRL(remainingSum)}</span>
            </div>
            <div class="progress-track" style="background:#FFEDD5">
              <div class="progress-fill" style="width:${loanPct}%;background:#EA580C"></div>
            </div>
            <div class="card-dates-row" style="color:#9A3412">
              <span>Total do empréstimo: <span class="money-mask">${FinApp.formatBRL(totalSum)}</span></span>
              <span style="display:flex;align-items:center;gap:8px">
                ${acc.dueDay ? `<span class="date-pill">Vence dia ${acc.dueDay}</span>` : ''}
                <button class="card-link" data-action="config-card" data-id="${esc(acc.id)}">Configurar</button>
              </span>
            </div>
          </div>
        `;
      }

      if (isCardOrLoan) {
        const pinnedMk = state.selectedCardMonths && state.selectedCardMonths[acc.id];
        const months = buildAccountMonths(state.transactions, acc.id, state.currentMonth, pinnedMk);
        const selectedMonth = (pinnedMk && months.includes(pinnedMk))
          ? pinnedMk
          : state.currentMonth;
        activeCardMonth = selectedMonth;

        const pillsHtml = months.map((mk) => {
          const inv = calcAccountMonthInvoice(state.transactions, acc, mk);
          const mTotal = inv.total;
          const mCount = inv.count;
          const isActive = mk === selectedMonth;
          return `
            <button
              class="invoice-pill ${mCount > 0 ? 'has-value' : ''} ${isActive ? 'active' : ''}"
              style="--pill-color:${esc(acc.color)};--pill-soft:${esc(acc.color)}18"
              data-action="select-card-month"
              data-id="${esc(acc.id)}"
              data-month="${esc(mk)}"
            >
              <div class="invoice-pill-month">${esc(FinApp.formatMonthShortYear(mk))}</div>
              <div class="invoice-pill-val ${mTotal === 0 ? 'zero' : ''}">${FinApp.formatBRL(mTotal)}</div>
              <div class="invoice-pill-count">${mCount} ${mCount === 1 ? 'item' : 'itens'}</div>
            </button>
          `;
        }).join('');

        const selectedItems = state.transactions
          .filter((t) => t.accountId === acc.id && t.date && t.date.startsWith(selectedMonth))
          .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
        const selectedExpTotal = calcAccountMonthInvoice(selectedItems, acc, selectedMonth).total;

        const futureTotal = calcAccountOpenDebt(state.transactions, acc);

        const sectionLabel = acc.kind === 'loan' ? 'Parcelas por mês' : 'Faturas por mês';
        const isSelMode = Boolean(state.cardSelectMode && state.cardSelectMode[acc.id]);
        const selSet = new Set(state.selectedTxIds || []);
        const selectedInCard = selectedItems.filter((it) => selSet.has(it.id));
        const hasCardInstallments = selectedItems.some((it) => it.installmentTotal > 1);
        const selCardSum = Math.round(
          selectedInCard.reduce((s, it) => s + (it.type === 'income' ? -toAmt(it.amount) : toAmt(it.amount)), 0) * 100
        ) / 100;

        invoiceSectionHtml = `
          <div class="invoice-section">
            <div class="invoice-header">
              <span>${sectionLabel}</span>
              <span>Total a vencer: <strong>${FinApp.formatBRL(futureTotal)}</strong></span>
            </div>
            <div class="invoice-strip" data-acc-strip="${esc(acc.id)}">${pillsHtml}</div>
            <div class="invoice-detail-box">
              <div class="invoice-detail-top">
                <span>${acc.kind === 'loan' ? 'Parcelas' : 'Lançamentos'} de ${esc(FinApp.formatMonthLabel(selectedMonth))}</span>
                <span style="display:flex;align-items:center;gap:8px">
                  <span class="${selectedExpTotal < 0 ? 'text-green' : 'text-red'}">${FinApp.formatBRL(selectedExpTotal)}</span>
                  ${selectedItems.length ? `<button type="button" class="bulk-toggle-link ${isSelMode ? 'active' : ''}" data-action="toggle-card-select" data-id="${esc(acc.id)}">${isSelMode ? 'Concluir' : 'Selecionar'}</button>` : ''}
                  ${selectedItems.length && !isSelMode ? `<button type="button" class="clear-acc-link" data-action="clear-account-month" data-id="${esc(acc.id)}" data-month="${esc(selectedMonth)}" title="Limpar todos os lançamentos deste mês">Limpar</button>` : ''}
                </span>
              </div>
              ${isSelMode && selectedItems.length ? `
                <div class="bulk-bar">
                  <div style="display:flex;gap:5px;flex-wrap:wrap">
                    <button type="button" class="bulk-btn" data-action="select-all-card-tx" data-id="${esc(acc.id)}" data-month="${esc(selectedMonth)}">
                      ${selectedInCard.length === selectedItems.length ? 'Desmarcar' : 'Todos'} (${selectedInCard.length}/${selectedItems.length})
                    </button>
                    ${hasCardInstallments ? `<button type="button" class="bulk-btn" data-action="select-installments-card-tx" data-id="${esc(acc.id)}" data-month="${esc(selectedMonth)}">Parcelas</button>` : ''}
                  </div>
                  <div style="display:flex;gap:5px">
                    <button type="button" class="bulk-btn edit" data-action="bulk-edit-tx" data-id="${esc(acc.id)}" data-month="${esc(selectedMonth)}" ${selectedInCard.length === 0 ? 'disabled' : ''}>Editar</button>
                    <button type="button" class="bulk-btn del" data-action="bulk-delete-tx" data-id="${esc(acc.id)}" data-month="${esc(selectedMonth)}" ${selectedInCard.length === 0 ? 'disabled' : ''}>Excluir</button>
                  </div>
                </div>
                ${selectedInCard.length > 0 ? `
                  <div class="bulk-sum-strip">
                    <span class="bulk-sum-eq">${selectedInCard.map((it, idx) => `${it.type === 'income' ? (idx === 0 ? '-' : '- ') : (idx === 0 ? '' : '+ ')}${FinApp.formatBRL(it.amount).replace(/^R\$\s*/i, '')}`).join(' ')} =</span>
                    <strong>${FinApp.formatBRL(selCardSum)}</strong>
                  </div>
                ` : ''}
              ` : ''}
              ${selectedItems.length
                ? selectedItems.map((it) => {
                    const isInc = it.type === 'income';
                    const inst = it.installmentTotal > 1
                      ? `<span class="installment-tag">${it.installmentNumber}/${it.installmentTotal}</span>`
                      : '';
                    const incTag = isInc
                      ? `<span class="wrong-income-tag">Entrada</span>`
                      : '';
                    const isPaid = Boolean(it.paid);
                    const isChecked = selSet.has(it.id);
                    if (isSelMode) {
                      return `
                        <button type="button" class="invoice-detail-row selectable ${isChecked ? 'selected' : ''}" data-action="toggle-tx-select" data-id="${esc(it.id)}">
                          <span class="card-sel-check ${isChecked ? 'checked' : ''}">${isChecked ? CHECK_SVG : ''}</span>
                          <span class="invoice-detail-name">${esc(it.description || findCat(state, it.categoryId).name)}${inst}${incTag}</span>
                          <span class="tx-amount ${isInc ? 'income' : 'expense'}">${isInc ? '+' : ''}${FinApp.formatBRL(it.amount)}</span>
                        </button>
                      `;
                    }
                    return `
                      <div class="invoice-detail-row">
                        <button
                          type="button"
                          class="paid-check small ${isPaid ? 'checked' : ''}"
                          data-action="toggle-paid"
                          data-id="${esc(it.id)}"
                          aria-label="${isPaid ? 'Pago' : 'Marcar como pago'}"
                        >${CHECK_SVG}</button>
                        <button type="button" class="invoice-row-main" data-action="edit-tx" data-id="${esc(it.id)}" title="Toque para editar, parcelar ou trocar o cartão">
                          <span class="invoice-detail-name">${esc(it.description || findCat(state, it.categoryId).name)}${inst}${incTag}</span>
                          <span style="display:flex;align-items:center;gap:5px;flex-shrink:0">
                            ${isPaid && !isInc ? `<span class="tx-badge paid">Pago</span>` : ''}
                            <span class="tx-amount ${isInc ? 'income' : 'expense'}">${isInc ? '+' : ''}${FinApp.formatBRL(it.amount)}</span>
                          </span>
                        </button>
                        <button type="button" class="btn-icon-del" data-action="delete-tx-inline" data-id="${esc(it.id)}" aria-label="Excluir lançamento" title="Excluir diretamente">
                          ${FinApp.UI_ICONS.trash}
                        </button>
                      </div>
                    `;
                  }).join('')
                : `<span class="small-note">Nenhum lançamento neste mês.</span>`
              }
            </div>
          </div>
        `;
      } else {
        // Regular checking/cash accounts also list current month items with inline edit & delete
        const accMonthItems = txs.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        if (accMonthItems.length) {
          invoiceSectionHtml = `
            <div class="invoice-section">
              <div class="invoice-detail-box">
                <div class="invoice-detail-top">
                  <span>Lançamentos do mês (${accMonthItems.length})</span>
                  <button type="button" class="clear-acc-link" data-action="clear-account-month" data-id="${esc(acc.id)}" data-month="${esc(state.currentMonth)}" title="Limpar todos os lançamentos desta conta no mês">Limpar</button>
                </div>
                ${accMonthItems.slice(0, 6).map((it) => {
                  const isInc = it.type === 'income';
                  return `
                    <div class="invoice-detail-row">
                      <button type="button" class="invoice-row-main" data-action="edit-tx" data-id="${esc(it.id)}">
                        <span class="invoice-detail-name">${esc(it.description || findCat(state, it.categoryId).name)}</span>
                        <span class="tx-amount ${isInc ? 'income' : 'expense'}">${isInc ? '+' : '-'}${FinApp.formatBRL(it.amount)}</span>
                      </button>
                      <button type="button" class="btn-icon-del" data-action="delete-tx-inline" data-id="${esc(it.id)}" aria-label="Excluir lançamento" title="Excluir diretamente">
                        ${FinApp.UI_ICONS.trash}
                      </button>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          `;
        }
      }

      return `
        <div class="account-card" data-acc-id="${esc(acc.id)}">
          <div class="account-top">
            <span class="acc-drag-handle" data-acc-drag-id="${esc(acc.id)}" title="Arraste para reordenar" aria-label="Reordenar">${GRIP_SVG}</span>
            ${FinApp.renderAccountAvatar(acc)}
            <div class="account-name-wrap">
              <h3 class="account-name">${esc(acc.name)}</h3>
              <div class="account-type">${esc(acc.role || FinApp.ACCOUNT_ROLE_LABELS[acc.kind] || '')} · ${txs.length} lanç. em ${esc(FinApp.formatMonthShort(state.currentMonth))}</div>
            </div>
            <div class="acc-header-btns">
              <button class="btn btn-secondary btn-sm" style="padding:6px 9px" data-action="view-account-tx" data-id="${esc(acc.id)}">Extrato</button>
              ${!isCardOrLoan ? `<button type="button" class="btn-icon-soft" data-action="config-card" data-id="${esc(acc.id)}" title="Editar conta ou mudar tipo" aria-label="Editar conta">${FinApp.UI_ICONS.edit}</button>` : ''}
              <button type="button" class="btn-icon-soft" data-action="toggle-collapse-acc" data-id="${esc(acc.id)}" title="Recolher cartão" aria-label="Recolher cartão">
                ${CHEV_UP}
              </button>
              <button type="button" class="btn-icon-soft del" data-action="delete-account" data-id="${esc(acc.id)}" title="Apagar cartão/conta" aria-label="Apagar cartão/conta">
                ${FinApp.UI_ICONS.trash}
              </button>
            </div>
          </div>
          <div class="account-nums">
            <div>
              <div class="acc-stat-label">Entrou</div>
              <div class="acc-stat-val text-green">${FinApp.formatBRL(inc)}</div>
            </div>
            <div>
              <div class="acc-stat-label">Saiu</div>
              <div class="acc-stat-val text-red">${FinApp.formatBRL(exp)}</div>
            </div>
            <div>
              <div class="acc-stat-label">Saldo mês</div>
              <div class="acc-stat-val ${bal > 0 ? 'text-green' : bal < 0 ? 'text-red' : ''}">
                ${FinApp.formatBRL(bal, true)}
              </div>
            </div>
          </div>
          ${limitOrLoanHtml}
          ${invoiceSectionHtml}
          <div class="account-footer-actions">
            <button class="btn btn-secondary btn-sm btn-block" data-action="new-tx-account" data-id="${esc(acc.id)}" data-month="${esc(activeCardMonth)}" data-type="${acc.kind === 'checking' ? 'income' : 'expense'}" data-payment="${acc.kind === 'credit' ? 'credit' : acc.kind === 'cash' ? 'cash' : acc.kind === 'loan' ? 'boleto' : 'pix'}">
              ＋ ${acc.kind === 'credit' ? 'Nova compra / parcela' : acc.kind === 'loan' ? 'Nova parcela de empréstimo' : 'Novo lançamento'}
            </button>
          </div>
        </div>
      `;
    };

    const creditCards = state.accounts.filter((a) => a.kind === 'credit');
    const otherAccounts = state.accounts.filter((a) => a.kind !== 'credit');

    return `
      <div class="tab-section">
        ${renderMigrationBanner(state)}
        ${renderDemoBanner(state)}
        <div class="card" style="background:var(--tab-contas-soft);border-color:rgba(18,80,90,0.14)">
          <p class="small-note" style="color:var(--tab-contas-ink)">
            Toque em qualquer item para <strong>editar ou trocar o cartão</strong>, ou use o ícone de lixeira para <strong>apagar direto aqui</strong>.
          </p>
        </div>

        <h3 class="section-subhead">Cartões de crédito (${creditCards.length})</h3>
        <div class="acc-reorder-list" data-acc-group="credit">
          ${creditCards.map(renderAccountCard).join('')}
        </div>

        <h3 class="section-subhead">Contas, empréstimo e carteira (${otherAccounts.length})</h3>
        <div class="acc-reorder-list" data-acc-group="other">
          ${otherAccounts.map(renderAccountCard).join('')}
        </div>

        <button class="btn btn-primary btn-block" data-action="new-account">＋ Adicionar nova conta / cartão</button>
      </div>
    `;
  }

  /* ======================================================================
     Tab 4: Metas & Reserva (Dourado / Âmbar)
     ====================================================================== */
  function renderDonutSvg(items, total) {
    const size = 128;
    const stroke = 20;
    const radius = (size - stroke) / 2;
    const circ = 2 * Math.PI * radius;
    let offset = 0;

    if (!items.length || total <= 0) {
      return `
        <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" style="transform:rotate(-90deg)">
          <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="#E2E8F0" stroke-width="${stroke}" />
        </svg>
      `;
    }

    const slices = items.map((it) => {
      const frac = it.value / total;
      const dash = Math.max(0, frac * circ - 1.5);
      const seg = `<circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="${esc(it.color)}" stroke-width="${stroke}" stroke-dasharray="${dash} ${circ}" stroke-dashoffset="${-offset}" />`;
      offset += frac * circ;
      return seg;
    }).join('');

    return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" style="transform:rotate(-90deg)">${slices}</svg>`;
  }

  function renderMetas(state) {
    const investments = state.investments || [];
    const fixedMonthly = (state.recurring || [])
      .filter((r) => r.active !== false && r.type === 'expense')
      .reduce((s, r) => s + toAmt(r.amount), 0);
    const suggested6m = fixedMonthly > 0 ? fixedMonthly * 6 : 0;

    const totalSaved = investments.reduce((s, i) => s + toAmt(i.currentAmount), 0);
    const totalTarget = investments.reduce((s, i) => s + toAmt(i.targetAmount), 0);
    const totalPct = totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 100)) : 0;
    const totalMissing = Math.max(0, totalTarget - totalSaved);

    const rSize = 84;
    const rStroke = 8;
    const rRad = (rSize - rStroke) / 2;
    const rCirc = 2 * Math.PI * rRad;
    const rDash = (totalPct / 100) * rCirc;

    const investmentsHtml = investments.length
      ? investments.map((inv) => {
          const cur = toAmt(inv.currentAmount);
          const tgt = toAmt(inv.targetAmount);
          const pct = tgt > 0 ? Math.min(100, Math.round((cur / tgt) * 100)) : 0;
          const missing = Math.max(0, tgt - cur);
          const col = inv.color || '#047857';
      const iconKey = FinApp.UI_ICONS[inv.icon]
            ? inv.icon
            : (FinApp.INVESTMENT_KINDS.find((k) => k.id === inv.kind) || {}).icon || 'target';
          return `
            <div class="inv-card">
              <div class="inv-top">
                <div class="inv-icon" style="background:${esc(col)}14;color:${esc(col)}">${FinApp.renderUiIcon(iconKey, 20)}</div>
                <div class="inv-info">
                  <h3 class="inv-name">${esc(inv.name)}</h3>
                  <div class="inv-notes">${inv.notes ? esc(inv.notes) : (tgt > 0 ? (missing > 0 ? `Faltam <span class="money-mask">${FinApp.formatBRL(missing)}</span>` : 'Meta alcançada!') : 'Sem meta definida')}</div>
                </div>
                ${tgt > 0 ? `<span class="inv-pct-pill" style="background:${esc(col)}16;color:${esc(col)}">${pct}%</span>` : ''}
              </div>
              <div class="inv-nums">
                <strong>${FinApp.formatBRL(cur)}</strong>
                <span>${tgt > 0 ? `Meta: ${FinApp.formatBRL(tgt)}` : 'Valor livre'}</span>
              </div>
              ${tgt > 0 ? `
                <div class="progress-track">
                  <div class="progress-fill" style="width:${pct}%;background:${esc(col)}"></div>
                </div>
              ` : ''}
              <div class="inv-actions">
                <button class="btn-inv-add" data-action="inv-deposit" data-id="${esc(inv.id)}">＋ Guardar</button>
                <button class="btn-inv-soft" data-action="inv-withdraw" data-id="${esc(inv.id)}">－ Resgatar</button>
                <button class="btn-inv-soft" data-action="edit-inv" data-id="${esc(inv.id)}" title="Editar ou excluir">Editar</button>
              </div>
            </div>
          `;
        }).join('')
      : `
        <div class="card">
          <div class="empty-state" style="padding:18px 12px">
            <h3>Nenhum investimento ainda</h3>
            <p>Crie caixinhas para Reserva de emergência, Viagem, Compra planejada ou o que você quiser!</p>
            <button class="btn btn-primary btn-sm" data-action="new-inv">＋ Criar 1º objetivo</button>
          </div>
        </div>
      `;

    // Monthly Category Budgets
    const monthTxs = state.transactions.filter((t) => t.date && t.date.startsWith(state.currentMonth) && t.type === 'expense');
    const spentByCat = new Map();
    for (const tx of monthTxs) {
      spentByCat.set(tx.categoryId, (spentByCat.get(tx.categoryId) || 0) + toAmt(tx.amount));
    }

    const limits = state.budgets || {};
    const budgetEntries = Object.entries(limits)
      .filter(([, lim]) => toAmt(lim) > 0)
      .map(([catId, lim]) => ({
        cat: findCat(state, catId),
        limit: toAmt(lim),
        spent: spentByCat.get(catId) || 0
      }))
      .sort((a, b) => (b.spent / b.limit) - (a.spent / a.limit));

    const totalBudgeted = budgetEntries.reduce((s, b) => s + b.limit, 0);
    const totalBudgetSpent = budgetEntries.reduce((s, b) => s + b.spent, 0);

    const budgetsHtml = budgetEntries.length
      ? `
        <div class="breakdown-list">
          ${budgetEntries.map((b) => {
            const p = Math.round((b.spent / b.limit) * 100);
            const cls = p >= 100 ? 'over' : p >= 80 ? 'warn' : 'ok';
            const fillColor = p >= 100 ? '#DC2626' : p >= 80 ? '#D97706' : '#059669';
            const statusText = p >= 100 ? `Estourou (${p}%)` : p >= 80 ? `Atenção (${p}%)` : `${p}% usado`;
            return `
              <div class="budget-item ${cls === 'ok' ? '' : cls}">
                <div class="budget-top">
                  <span style="display:inline-flex;align-items:center;gap:6px">${FinApp.renderCategoryIcon(b.cat, 15)} ${esc(b.cat.name)}</span>
                  <span class="budget-status ${cls}">${statusText}</span>
                </div>
                <div class="progress-track">
                  <div class="progress-fill" style="width:${Math.min(100, p)}%;background:${fillColor}"></div>
                </div>
                <div class="card-dates-row">
                  <span>Gasto: <strong>${FinApp.formatBRL(b.spent)}</strong></span>
                  <span>Limite: <strong>${FinApp.formatBRL(b.limit)}</strong></span>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `
      : `<p class="small-note">Nenhum limite definido ainda. Toque em <strong>Configurar</strong> para definir quanto quer gastar em Mercado, Energia, Lazer, etc.</p>`;

    // Donut chart of month's expenses
    const totalExp = monthTxs.reduce((s, t) => s + toAmt(t.amount), 0);
    const sortedExp = Array.from(spentByCat.entries()).sort((a, b) => b[1] - a[1]);
    const topSlices = sortedExp.slice(0, 5).map(([cid, val]) => {
      const c = findCat(state, cid);
      return { name: c.name, color: c.color, value: val };
    });
    const restVal = sortedExp.slice(5).reduce((s, [, v]) => s + v, 0);
    if (restVal > 0) {
      topSlices.push({ name: 'Outras', color: '#94A3B8', value: restVal });
    }

    // AI Financial Health Score (0-100) + Flexible Saving Habit Planner
    const mt = calcMonthTotals(state.transactions, state.currentMonth);
    let score = 55;
    // Exclude reserve/savings transfers from consumption ratio so saving money never penalizes the score!
    const consumptionExp = monthTxs
      .filter((t) => t.categoryId !== 'cat-reserva')
      .reduce((s, t) => s + toAmt(t.amount), 0);
    if (mt.income > 0) {
      const ratio = consumptionExp / mt.income;
      if (ratio <= 0.6) score += 25;
      else if (ratio <= 0.8) score += 16;
      else if (ratio <= 1.0) score += 4;
      else score -= 18;
    } else if (mt.count > 0) {
      score -= 10;
    }
    const monthsCovered = fixedMonthly > 0 ? totalSaved / fixedMonthly : (totalSaved > 0 ? 3 : 0);
    if (monthsCovered >= 6) score += 20;
    else if (monthsCovered >= 3) score += 14;
    else if (monthsCovered >= 1) score += 8;
    else if (totalSaved > 0) score += 4;
    score = Math.max(12, Math.min(100, Math.round(score)));

    const healthLabel = score >= 80 ? 'Excelente' : score >= 62 ? 'Equilibrada' : score >= 42 ? 'Em atenção' : 'Prioridade';
    const healthColor = score >= 80 ? '#059669' : score >= 62 ? '#0D9488' : score >= 42 ? '#D97706' : '#DC2626';
    const healthTip = score >= 80
      ? 'Ótima disciplina! Continue protegendo sua reserva e investindo com consistência.'
      : score >= 62
        ? 'Você está no caminho certo. Pequenos aportes frequentes fortalecem sua segurança.'
        : 'Sem pressão: o segredo é criar o hábito agora, mesmo começando com R$ 10 ou R$ 20.';

    const habitAmount = Math.max(1, Number(state.habitAmount) || 20);
    const habitFreq = state.habitFreq || 'week';
    const monthlyEquiv = habitFreq === 'day' ? habitAmount * 30 : habitFreq === 'week' ? habitAmount * 4.33 : habitAmount;
    const proj3 = monthlyEquiv * 3;
    const proj6 = monthlyEquiv * 6;
    const proj12 = monthlyEquiv * 12;
    const freqLabel = habitFreq === 'day' ? 'por dia' : habitFreq === 'week' ? 'por semana' : 'por mês';

    const healthCollapsed = !state.collapsedSections || state.collapsedSections.health !== false;
    const healthCardHtml = `
      <div class="card card-compact health-card">
        <button type="button" class="cat-accordion-toggle" data-action="toggle-section" data-section="health" aria-expanded="${!healthCollapsed}">
          <h2 class="card-title">Saúde Financeira <span class="health-badge" style="background:${healthColor}18;color:${healthColor}">${score}/100 · ${healthLabel}</span></h2>
          <span class="cat-chev">${healthCollapsed ? '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>' : '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>'}</span>
        </button>
        ${!healthCollapsed ? `
          <div style="margin-top:12px">
            <div class="health-top">
              <div class="health-score-circle" style="border-color:${healthColor};color:${healthColor}">
                <strong>${score}</strong>
                <span>/100</span>
              </div>
              <p class="health-tip">${esc(healthTip)}</p>
            </div>
            <div class="habit-box">
              <div class="habit-title">Construa seu hábito no seu ritmo</div>
              <div class="habit-sub">Escolha quanto cabe no seu momento agora (comece até com R$ 10):</div>
              <div class="habit-presets">
                ${[10, 20, 50, 100].map((v) => `<button type="button" class="habit-pill ${habitAmount === v ? 'active' : ''}" data-action="set-habit-amount" data-value="${v}">R$ ${v}</button>`).join('')}
                <input id="habit-custom-input" type="number" min="1" step="1" class="habit-input" placeholder="Outro" value="${[10, 20, 50, 100].includes(habitAmount) ? '' : habitAmount}" aria-label="Outro valor" />
              </div>
              <div class="habit-freqs">
                <button type="button" class="habit-freq-btn ${habitFreq === 'day' ? 'active' : ''}" data-action="set-habit-freq" data-value="day">Por dia</button>
                <button type="button" class="habit-freq-btn ${habitFreq === 'week' ? 'active' : ''}" data-action="set-habit-freq" data-value="week">Por semana</button>
                <button type="button" class="habit-freq-btn ${habitFreq === 'month' ? 'active' : ''}" data-action="set-habit-freq" data-value="month">Por mês</button>
              </div>
              <div id="habit-proj-wrap">
                <div class="habit-proj-grid">
                  <div class="habit-proj-item"><span>3 meses</span><strong class="money-mask">${FinApp.formatBRL(proj3)}</strong></div>
                  <div class="habit-proj-item"><span>6 meses</span><strong class="money-mask">${FinApp.formatBRL(proj6)}</strong></div>
                  <div class="habit-proj-item highlight"><span>12 meses</span><strong class="money-mask">${FinApp.formatBRL(proj12)}</strong></div>
                </div>
                <div class="habit-foot">Guardando <strong class="money-mask">${FinApp.formatBRL(habitAmount)}</strong> ${freqLabel}, você transforma disciplina em patrimônio.</div>
              </div>
              <button type="button" class="btn btn-primary btn-sm btn-block" data-action="open-ai" style="margin-top:8px">Consultar seu assistente pessoal de finanças</button>
            </div>
          </div>
        ` : ''}
      </div>
    `;

    return `
      <div class="tab-section">
        ${renderMigrationBanner(state)}
        ${renderDemoBanner(state)}

        <div class="reserve-hero reserve-hero-compact">
          ${(() => {
            const rCollapsed = Boolean(state.collapsedSections && state.collapsedSections.reserveHero);
            const miniSize = 50, miniStroke = 5.5, miniRad = (miniSize - miniStroke) / 2, miniCirc = 2 * Math.PI * miniRad, miniDash = (totalPct / 100) * miniCirc;
            const chev = rCollapsed
              ? '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>'
              : '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>';
            return `
              <button type="button" class="reserve-compact-head" data-action="toggle-section" data-section="reserveHero" aria-expanded="${!rCollapsed}">
                <div class="ring-wrap ring-mini">
                  <svg viewBox="0 0 ${miniSize} ${miniSize}" width="${miniSize}" height="${miniSize}">
                    <circle cx="${miniSize / 2}" cy="${miniSize / 2}" r="${miniRad}" fill="none" stroke="#E2E8F0" stroke-width="${miniStroke}" />
                    <circle cx="${miniSize / 2}" cy="${miniSize / 2}" r="${miniRad}" fill="none" stroke="#9A7519" stroke-width="${miniStroke}" stroke-linecap="round" stroke-dasharray="${miniDash} ${miniCirc}" />
                  </svg>
                  <span class="ring-pct mini">${totalPct}%</span>
                </div>
                <div class="reserve-compact-info">
                  <div class="reserve-label">Total em investimentos e metas</div>
                  <div class="reserve-amount compact">${FinApp.formatBRL(totalSaved)}</div>
                </div>
                <span class="cat-chev">${chev}</span>
              </button>
              ${!rCollapsed ? `
                <div class="reserve-compact-body">
                  <div class="reserve-stats-strip">
                    <div class="reserve-stat-cell">
                      <span>Meta total</span>
                      <strong class="money-mask">${totalTarget > 0 ? FinApp.formatBRL(totalTarget) : 'Livre'}</strong>
                    </div>
                    <div class="reserve-stat-cell">
                      <span>Faltam</span>
                      <strong class="money-mask">${totalTarget > 0 ? (totalMissing > 0 ? FinApp.formatBRL(totalMissing) : 'Alcançada!') : '—'}</strong>
                    </div>
                    <div class="reserve-stat-cell">
                      <span>Progresso</span>
                      <strong>${totalPct}%</strong>
                    </div>
                  </div>
                  ${suggested6m > 0 ? `<div class="reserve-hint">Dica: pelos seus gastos fixos (<span class="money-mask">${FinApp.formatBRL(fixedMonthly)}/mês</span>), uma reserva de 6 meses equivale a <strong class="money-mask">${FinApp.formatBRL(suggested6m)}</strong>.</div>` : ''}
                  <button class="btn btn-primary btn-sm btn-block" data-action="new-inv">＋ Novo investimento ou meta</button>
                </div>
              ` : ''}
            `;
          })()}
        </div>

        <div class="card card-compact">
          <button type="button" class="cat-accordion-toggle" data-action="toggle-section" data-section="investments" aria-expanded="${!(state.collapsedSections && state.collapsedSections.investments)}">
            <h2 class="card-title">Meus investimentos e objetivos <span class="cat-count-pill">${investments.length}</span></h2>
            <span class="cat-chev">${(state.collapsedSections && state.collapsedSections.investments) ? '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>' : '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>'}</span>
          </button>
          ${!(state.collapsedSections && state.collapsedSections.investments) ? `
            <div style="display:flex;flex-direction:column;gap:10px;margin-top:10px">
              ${investmentsHtml}
            </div>
          ` : ''}
        </div>

        ${healthCardHtml}

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Orçamento de ${esc(FinApp.formatMonthLabel(state.currentMonth))}</h2>
            <button class="card-link" data-action="config-budgets">Configurar</button>
          </div>
          ${budgetEntries.length ? `
            <p class="small-note" style="margin-bottom:10px">
              Total orçado: <strong class="money-mask">${FinApp.formatBRL(totalBudgeted)}</strong> · Gasto: <strong class="money-mask ${totalBudgetSpent > totalBudgeted ? 'text-red' : 'text-green'}">${FinApp.formatBRL(totalBudgetSpent)}</strong>
            </p>
          ` : ''}
          ${budgetsHtml}
        </div>

        <div class="card card-compact">
          <button type="button" class="cat-accordion-toggle" data-action="toggle-section" data-section="donut" aria-expanded="${!(state.collapsedSections && state.collapsedSections.donut)}">
            <h2 class="card-title">Distribuição dos gastos</h2>
            <span class="cat-chev">${(state.collapsedSections && state.collapsedSections.donut) ? '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>' : '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>'}</span>
          </button>
          ${!(state.collapsedSections && state.collapsedSections.donut) ? `
            <div style="margin-top:12px">
              ${totalExp > 0 ? `
                <div class="donut-layout">
                  <div class="donut-svg-wrap">
                    ${renderDonutSvg(topSlices, totalExp)}
                    <div class="donut-center">
                      <div class="donut-center-lbl">Total</div>
                      <div class="donut-center-val">${FinApp.formatBRL(totalExp)}</div>
                    </div>
                  </div>
                  <div class="donut-legend">
                    ${topSlices.map((sl) => `
                      <div class="donut-leg-row">
                        <span class="donut-leg-left">
                          <span class="cat-dot" style="background:${esc(sl.color)}"></span>
                          <span>${esc(sl.name)}</span>
                        </span>
                        <strong>${Math.round((sl.value / totalExp) * 100)}%</strong>
                      </div>
                    `).join('')}
                  </div>
                </div>
              ` : `<p class="small-note">Lance despesas neste mês para ver o gráfico por categoria.</p>`}
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }

  /* ======================================================================
     Tab 5: Meses / Histórico (Índigo)
     ====================================================================== */
  function renderHistorico(state) {
    // Gather last 6 months ending at current real month or latest month with tx
    const monthSet = new Set();
    const base = FinApp.currentMonthKey();
    for (let i = 0; i < 6; i++) {
      monthSet.add(FinApp.shiftMonth(base, -i));
    }
    for (const tx of state.transactions) {
      if (tx.date && tx.date.length >= 7) {
        monthSet.add(tx.date.slice(0, 7));
      }
    }
    const allMonths = Array.from(monthSet).sort().reverse();
    const summaries = allMonths.map((mk) => ({
      monthKey: mk,
      ...calcMonthTotals(state.transactions, mk)
    }));

    const pastOrCurrent = summaries.filter((s) => s.monthKey <= base);
    const greenMonths = pastOrCurrent.filter((s) => s.count > 0 && s.projectedBalance > 0).length;
    const redMonths = pastOrCurrent.filter((s) => s.count > 0 && s.projectedBalance < 0).length;

    const chartMonths = pastOrCurrent.slice(0, 6).reverse();
    const maxVal = Math.max(
      1,
      ...chartMonths.flatMap((m) => [m.income, m.expense])
    );

    const chartHtml = chartMonths.map((m) => {
      const hIn = m.income > 0 ? Math.max(8, Math.round((m.income / maxVal) * 100)) : 4;
      const hOut = m.expense > 0 ? Math.max(8, Math.round((m.expense / maxVal) * 100)) : 4;
      const dotColor = m.count === 0 ? '#CBD5E1' : m.projectedBalance > 0 ? '#059669' : m.projectedBalance < 0 ? '#DC2626' : '#64748B';
      return `
        <div class="bar-col" data-action="open-month" data-month="${esc(m.monthKey)}" title="${esc(FinApp.formatMonthLabel(m.monthKey))}">
          <div class="bar-pair">
            <div class="bar in" style="height:${hIn}%"></div>
            <div class="bar out" style="height:${hOut}%"></div>
          </div>
          <span class="bar-status-dot" style="background:${dotColor}"></span>
          <span class="bar-label">${esc(FinApp.formatMonthShort(m.monthKey))}</span>
        </div>
      `;
    }).join('');

    const rowsHtml = summaries.map((m) => {
      let tagClass = 'neutral';
      let tagText = 'Sem lançamentos';
      const projected = m.projectedBalance;
      if (m.count > 0) {
        if (m.monthKey > base) {
          tagClass = 'neutral';
          tagText = 'Previsto';
        } else if (projected > 0) { tagClass = 'green'; tagText = 'Fechou no verde'; }
        else if (projected < 0) { tagClass = 'red'; tagText = 'Fechou no vermelho'; }
        else { tagClass = 'neutral'; tagText = 'Zerado'; }
      }
      return `
        <button class="history-row" data-action="open-month" data-month="${esc(m.monthKey)}">
          <div>
            <div class="history-month-name">${esc(FinApp.formatMonthLabel(m.monthKey, true))}</div>
            <div class="history-month-sub">
              ↗ ${FinApp.formatBRL(m.income)} · ↙ ${FinApp.formatBRL(m.expense)}
            </div>
          </div>
          <div style="text-align:right">
            <div class="tx-amount ${projected > 0 ? 'income' : projected < 0 ? 'expense' : ''}">
              ${FinApp.formatBRL(projected, true)}
            </div>
            <span class="status-tag ${tagClass}">${tagText}</span>
          </div>
        </button>
      `;
    }).join('');

    return `
      <div class="tab-section">
        <div class="history-summary-grid">
          <div class="history-pill-card green">
            <div class="history-pill-num">${greenMonths}</div>
            <div class="history-pill-label">${greenMonths === 1 ? 'mês no verde' : 'meses no verde'}</div>
          </div>
          <div class="history-pill-card red">
            <div class="history-pill-num">${redMonths}</div>
            <div class="history-pill-label">${redMonths === 1 ? 'mês no vermelho' : 'meses no vermelho'}</div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Entradas × Saídas (6 meses)</h2>
            <div style="display:flex;align-items:center;gap:10px">
              <div class="legend-row">
                <span><i class="legend-dot" style="background:var(--green)"></i>Entr.</span>
                <span><i class="legend-dot" style="background:var(--red)"></i>Saíd.</span>
              </div>
              <button class="card-link" data-action="export-pdf">PDF</button>
            </div>
          </div>
          <div class="bar-chart">${chartHtml}</div>
          <p class="small-note" style="margin-top:10px;text-align:center">Toque em um mês para abrir o resumo dele.</p>
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Todos os meses</h2>
          </div>
          ${rowsHtml}
        </div>
      </div>
    `;
  }

  /* ======================================================================
     Tab 5: Ajustes (Azul Escuro / Slate)
     ====================================================================== */
  function renderAjustes(state) {
    const expCats = state.categories.filter((c) => c.type === 'expense');
    const incCats = state.categories.filter((c) => c.type === 'income');
    const sec = state.collapsedSections || { expCats: true, incCats: true };
    const expCollapsed = sec.expCats !== false;
    const incCollapsed = sec.incCats !== false;

    const CHEV_DOWN = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
    const CHEV_UP = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>';

    const user = state.user;
    const isAdmin = Boolean(
      user && user.email && Array.isArray(FinApp.ADMIN_EMAILS) &&
      FinApp.ADMIN_EMAILS.includes(String(user.email).trim().toLowerCase())
    );

    return `
      <div class="tab-section">
        <div class="card card-compact">
          <div class="cat-accordion-head">
            <button type="button" class="cat-accordion-toggle" data-action="toggle-section" data-section="expCats" aria-expanded="${!expCollapsed}">
              <h2 class="card-title">Categorias de saída <span class="cat-count-pill">${expCats.length}</span></h2>
              <span class="cat-chev">${expCollapsed ? CHEV_DOWN : CHEV_UP}</span>
            </button>
            <button class="card-link" data-action="new-category" data-type="expense">+ Nova</button>
          </div>
          ${!expCollapsed ? `
            <div class="cat-grid cat-grid-compact">
              ${expCats.map((c) => `
                <button class="cat-chip-edit cat-chip-compact" data-action="edit-category" data-id="${esc(c.id)}">
                  ${FinApp.renderCategoryIcon(c, 13)}
                  <span>${esc(c.name)}</span>
                </button>
              `).join('')}
            </div>
          ` : ''}
        </div>

        <div class="card card-compact">
          <div class="cat-accordion-head">
            <button type="button" class="cat-accordion-toggle" data-action="toggle-section" data-section="incCats" aria-expanded="${!incCollapsed}">
              <h2 class="card-title">Categorias de entrada <span class="cat-count-pill">${incCats.length}</span></h2>
              <span class="cat-chev">${incCollapsed ? CHEV_DOWN : CHEV_UP}</span>
            </button>
            <button class="card-link" data-action="new-category" data-type="income">+ Nova</button>
          </div>
          ${!incCollapsed ? `
            <div class="cat-grid cat-grid-compact">
              ${incCats.map((c) => `
                <button class="cat-chip-edit cat-chip-compact" data-action="edit-category" data-id="${esc(c.id)}">
                  ${FinApp.renderCategoryIcon(c, 13)}
                  <span>${esc(c.name)}</span>
                </button>
              `).join('')}
            </div>
          ` : ''}
        </div>

        <div class="card card-compact">
          <div class="card-header" style="margin-bottom:8px">
            <h2 class="card-title">Importar extrato (CSV / OFX / PDF)</h2>
            <button class="card-link" data-action="open-import">Abrir</button>
          </div>
          <button class="btn btn-primary btn-block btn-sm" data-action="open-import" style="padding:10px 14px">Selecionar arquivo CSV, OFX ou PDF</button>
        </div>

        <div class="card card-compact">
          <button type="button" class="cat-accordion-toggle" data-action="toggle-section" data-section="backup" aria-expanded="${!(sec.backup !== false)}">
            <h2 class="card-title">Backup e dados</h2>
            <span class="cat-chev">${sec.backup !== false ? CHEV_DOWN : CHEV_UP}</span>
          </button>
          ${sec.backup === false ? `
            <div class="settings-group-list" style="margin-top:10px">
              <button class="setting-btn" data-action="export-pdf">
                <div>
                  Exportar relatório completo (PDF)
                  <small>Resumo, metas, patrimônio, orçamento e gráfico verde/vermelho</small>
                </div>
                <span>PDF</span>
              </button>
              <button class="setting-btn" data-action="export-backup">
                <div>
                  Exportar backup (JSON)
                  <small>Baixe uma cópia de segurança com todos os seus dados</small>
                </div>
                <span>↓</span>
              </button>
              <button class="setting-btn" data-action="import-backup">
                <div>
                  Importar backup (JSON)
                  <small>Restaure seus lançamentos, contas e configurações</small>
                </div>
                <span>↑</span>
              </button>
              <button class="setting-btn" data-action="load-demo">
                <div>
                  Carregar dados de exemplo
                  <small>Útil para testar gráficos e faturas</small>
                </div>
                <span>${FinApp.UI_ICONS.sparkles}</span>
              </button>
              <button class="setting-btn danger" data-action="reset-all">
                <div>
                  Apagar todos os lançamentos
                  <small>Mantém suas categorias e bancos padrão</small>
                </div>
                <span>${FinApp.UI_ICONS.trash}</span>
              </button>
            </div>
          ` : ''}
        </div>

        <div class="card card-compact account-compact-card">
          <div class="card-header" style="margin-bottom:6px">
            <h2 class="card-title">Conta e sincronização</h2>
            ${user ? `<span class="cloud-status-pill compact"><span class="cloud-status-dot"></span>Nuvem</span>` : `<span class="cloud-status-pill compact" style="color:var(--text-muted)"><span class="cloud-status-dot off"></span>Local</span>`}
          </div>
          ${user ? `
            <div class="account-compact-row">
              <button type="button" class="account-avatar-pick" data-action="edit-profile" title="Alterar foto de perfil">
                ${(state.userProfile && state.userProfile.photo)
                  ? `<img src="${esc(state.userProfile.photo)}" alt="" class="user-avatar-md" />`
                  : `<span class="user-avatar-md initials">${esc((getGreetingInfo(state).name || 'JR').slice(0, 1).toUpperCase())}</span>`}
              </button>
              <div class="account-compact-email" style="margin:0">${esc(user.email)}</div>
            </div>
            <div class="account-compact-actions" style="margin-top:8px">
              <button class="acc-mini-btn" data-action="edit-profile">${FinApp.UI_ICONS.edit} Perfil</button>
              <button class="acc-mini-btn" data-action="sync-now">↻ Sincronizar</button>
              ${FinApp.push && FinApp.push.isSupported && FinApp.push.isSupported() && FinApp.push.isConfigured && FinApp.push.isConfigured() ? `<button class="acc-mini-btn" data-action="toggle-push">${state.pushSubscribed ? 'Avisos: ON' : 'Ativar avisos'}</button>` : ''}
              ${state.pendingLocalMigration ? `<button class="acc-mini-btn primary" data-action="migrate-local-to-cloud">↑ Enviar local</button>` : ''}
              <button class="acc-mini-btn danger" data-action="logout">Sair</button>
            </div>
          ` : `
            <div class="account-compact-actions" style="margin-top:6px">
              <button class="btn btn-primary btn-sm btn-block" data-action="open-login">Entrar ou criar conta</button>
            </div>
          `}
        </div>

        ${isAdmin ? `
        <div class="card card-compact">
          <button type="button" class="cat-accordion-toggle" data-action="toggle-section" data-section="pushAdmin" aria-expanded="${!(sec.pushAdmin !== false)}">
            <h2 class="card-title">Enviar notificação (ADM)</h2>
            <span class="cat-chev">${sec.pushAdmin !== false ? CHEV_DOWN : CHEV_UP}</span>
          </button>
          ${sec.pushAdmin === false ? `
            <form class="form-stack" id="admin-push-form" style="margin-top:10px">
              <div class="field">
                <label for="push-target">Enviar para</label>
                <select id="push-target">
                  <option value="all">Todos os clientes</option>
                  ${(state.pushRecipients || []).map((u) => `
                    <option value="${esc(u.id)}">${esc(u.name || u.email)}${u.hasPush ? ' • Push ativo' : ' • só no sino'}</option>
                  `).join('')}
                </select>
              </div>
              <div class="push-var-row">
                <span class="push-var-label">Personalizar:</span>
                <button type="button" class="push-var-chip" data-action="insert-push-var" data-var="{nome}">+ {nome}</button>
                <button type="button" class="push-var-chip" data-action="insert-push-var" data-var="{saudacao}">+ {saudacao}</button>
                <button type="button" class="push-var-chip" data-action="insert-push-var" data-var="{mes}">+ {mes}</button>
              </div>
              <div class="field">
                <label for="push-title">Título</label>
                <input id="push-title" type="text" maxlength="100" placeholder="Ex.: {nome}, Feliz Natal! 🎄" required />
              </div>
              <div class="field">
                <label for="push-body">Mensagem</label>
                <textarea id="push-body" rows="2" maxlength="260" placeholder="Ex.: {saudacao}, {nome}! Que {mes} seja cheio de conquistas." required></textarea>
              </div>
              <div class="push-preview-box" id="push-preview-box">
                <span class="push-preview-kicker">Prévia personalizada</span>
                <strong id="push-preview-title">Janaína, Feliz Natal! 🎄</strong>
                <span id="push-preview-body">Olá, Janaína! Que sua carteira esteja cheia de conquistas.</span>
              </div>
              <button type="submit" class="btn btn-primary btn-sm btn-block" id="push-submit-btn">Enviar para todos os clientes</button>
              <p class="push-note">Dica: quem ainda não ativou avisos na tela bloqueada recebe no <strong>sino dentro do app</strong>.</p>
            </form>
          ` : ''}
        </div>
        <div class="card card-compact">
          <button type="button" class="cat-accordion-toggle" data-action="toggle-section" data-section="roadmap" aria-expanded="${!(sec.roadmap !== false)}">
            <h2 class="card-title">Evolução do JR Finance</h2>
            <span class="cat-chev">${sec.roadmap !== false ? CHEV_DOWN : CHEV_UP}</span>
          </button>
          ${sec.roadmap === false ? `
            <div style="margin-top:10px">
              <div class="roadmap-item">
                <span class="roadmap-badge done">Etapa 1</span>
                <span>Resumo verde/vermelho, extrato, categorias de casa, bancos, histórico e backup local (PWA).</span>
              </div>
              <div class="roadmap-item">
                <span class="roadmap-badge done">Etapa 2</span>
                <span>Contas fixas recorrentes (salário, casa), formas de pagamento, limites/datas dos cartões e empréstimo.</span>
              </div>
              <div class="roadmap-item">
                <span class="roadmap-badge done">Etapa 3</span>
                <span>Aba Metas com cofre de reserva de emergência, orçamento mensal por categoria e gráfico de rosca.</span>
              </div>
              <div class="roadmap-item">
                <span class="roadmap-badge done">Etapa 4</span>
                <span>Importação de extrato CSV, OFX e PDF com prévia, categorias automáticas e filtro de duplicados.</span>
              </div>
            </div>
          ` : ''}
        </div>
        ` : ''}
      </div>
    `;
  }

  FinApp.ui = {
    calcMonthTotals,
    calcAccountOpenDebt,
    calcAccountMonthInvoice,
    renderTab(state) {
      switch (state.tab) {
        case 'resumo': return renderResumo(state);
        case 'lancamentos': return renderLancamentos(state);
        case 'contas': return renderContas(state);
        case 'metas': return renderMetas(state);
        case 'historico': return renderHistorico(state);
        case 'ajustes': return renderAjustes(state);
        default: return renderResumo(state);
      }
    }
  };
})();
