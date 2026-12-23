(function () {
  const FinApp = (window.FinApp = window.FinApp || {});
  const esc = FinApp.escapeHtml;

  function buildBarChartSvg(chartMonths) {
    const W = 620;
    const H = 190;
    const padL = 12;
    const padR = 12;
    const padT = 18;
    const padB = 42;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxVal = Math.max(1, ...chartMonths.flatMap((m) => [m.income, m.expense]));
    const slotW = plotW / Math.max(1, chartMonths.length);
    const barW = Math.min(24, slotW * 0.28);

    const bars = chartMonths.map((m, i) => {
      const cx = padL + slotW * i + slotW / 2;
      const hIn = m.income > 0 ? Math.max(4, Math.round((m.income / maxVal) * plotH)) : 2;
      const hOut = m.expense > 0 ? Math.max(4, Math.round((m.expense / maxVal) * plotH)) : 2;
      const yIn = padT + plotH - hIn;
      const yOut = padT + plotH - hOut;
      const statusCol = m.count === 0 ? '#CBD5E1' : (m.projectedBalance > 0 ? '#059669' : m.projectedBalance < 0 ? '#DC2626' : '#64748B');
      const statusTxt = m.count === 0 ? '—' : (m.projectedBalance > 0 ? 'Verde' : m.projectedBalance < 0 ? 'Vermelho' : 'Zerado');
      return `
        <rect x="${cx - barW - 2}" y="${yIn}" width="${barW}" height="${hIn}" rx="3" fill="#059669"/>
        <rect x="${cx + 2}" y="${yOut}" width="${barW}" height="${hOut}" rx="3" fill="#DC2626"/>
        <circle cx="${cx}" cy="${H - 25}" r="3.5" fill="${statusCol}"/>
        <text x="${cx}" y="${H - 11}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#0F2544">${esc(FinApp.formatMonthShortYear(m.monthKey))}</text>
        <text x="${cx}" y="${H - 1}" text-anchor="middle" font-size="8.5" font-weight="600" fill="${statusCol}">${statusTxt}</text>
      `;
    }).join('');

    return `
      <svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:620px;display:block;margin:0 auto">
        <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#CBD5E1" stroke-width="1"/>
        ${bars}
      </svg>
    `;
  }

  function buildReportHtml(state) {
    const totals = FinApp.ui.calcMonthTotals(state.transactions, state.currentMonth);
    const monthLabel = FinApp.formatMonthLabel(state.currentMonth);
    const today = FinApp.formatDateBR(FinApp.todayISO());
    const prof = state.userProfile || {};
    const userName = (prof.name || (state.user && state.user.full_name) || '').trim();
    const userEmail = (state.user && state.user.email) || '';

    const findCat = (id) => state.categories.find((c) => c.id === id) || { name: 'Sem categoria', color: '#64748B' };
    const findAcc = (id) => state.accounts.find((a) => a.id === id) || { name: 'Conta' };

    const monthTxs = state.transactions
      .filter((t) => t.date && t.date.startsWith(state.currentMonth))
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    // Category breakdown
    const expByCat = new Map();
    for (const tx of monthTxs) {
      if (tx.type !== 'expense') continue;
      expByCat.set(tx.categoryId, (expByCat.get(tx.categoryId) || 0) + (Number(tx.amount) || 0));
    }
    const sortedCats = Array.from(expByCat.entries()).sort((a, b) => b[1] - a[1]);

    // Budgets
    const limits = state.budgets || {};
    const budgetEntries = Object.entries(limits)
      .filter(([, lim]) => Number(lim) > 0)
      .map(([catId, lim]) => ({
        cat: findCat(catId),
        limit: Number(lim),
        spent: expByCat.get(catId) || 0
      }))
      .sort((a, b) => (b.spent / b.limit) - (a.spent / a.limit));

    // Investments / Goals
    const investments = state.investments || [];
    const totalSaved = investments.reduce((s, i) => s + (Number(i.currentAmount) || 0), 0);
    const totalTarget = investments.reduce((s, i) => s + (Number(i.targetAmount) || 0), 0);

    // History (last 6 months + all months with data)
    const monthSet = new Set();
    const base = FinApp.currentMonthKey();
    for (let i = 0; i < 6; i++) monthSet.add(FinApp.shiftMonth(base, -i));
    for (const tx of state.transactions) {
      if (tx.date && tx.date.length >= 7) monthSet.add(tx.date.slice(0, 7));
    }
    const allMonths = Array.from(monthSet).sort().reverse();
    const summaries = allMonths.map((mk) => ({
      monthKey: mk,
      ...FinApp.ui.calcMonthTotals(state.transactions, mk)
    }));
    const greenMonths = summaries.filter((s) => s.count > 0 && s.projectedBalance > 0).length;
    const redMonths = summaries.filter((s) => s.count > 0 && s.projectedBalance < 0).length;
    const chartMonths = summaries.slice(0, 6).reverse();

    // Accounts summary for selected month
    const accRows = state.accounts.map((acc) => {
      const txs = monthTxs.filter((t) => t.accountId === acc.id);
      const inc = txs.filter((t) => t.type === 'income').reduce((s, t) => s + (Number(t.amount) || 0), 0);
      const exp = txs.filter((t) => t.type === 'expense').reduce((s, t) => s + (Number(t.amount) || 0), 0);
      const future = (acc.kind === 'credit' || acc.kind === 'loan')
        ? state.transactions.filter((t) => t.accountId === acc.id && t.type === 'expense' && t.date && t.date.slice(0, 7) >= state.currentMonth).reduce((s, t) => s + (Number(t.amount) || 0), 0)
        : 0;
      return `
        <tr>
          <td><strong>${esc(acc.name)}</strong><br><span class="pr-muted">${esc(acc.role || '')}</span></td>
          <td class="pr-num pr-green">${FinApp.formatBRL(inc)}</td>
          <td class="pr-num pr-red">${FinApp.formatBRL(exp)}</td>
          <td class="pr-num">${future > 0 ? FinApp.formatBRL(future) : '—'}</td>
        </tr>
      `;
    }).join('');

    const txRows = monthTxs.length
      ? monthTxs.map((tx) => {
          const cat = findCat(tx.categoryId);
          const acc = findAcc(tx.accountId);
          const pm = tx.paymentMethod ? FinApp.getPaymentMethod(tx.paymentMethod).short : '—';
          const isInc = tx.type === 'income';
          const status = tx.paid ? (isInc ? 'Recebido' : 'Pago') : (isInc ? 'A receber' : 'Em aberto');
          const inst = tx.installmentTotal > 1 ? ` (${tx.installmentNumber}/${tx.installmentTotal})` : '';
          return `
            <tr>
              <td>${FinApp.formatDateBR(tx.date)}</td>
              <td>${esc((tx.description || cat.name) + inst)}</td>
              <td>${esc(cat.name)}</td>
              <td>${esc(pm)} · ${esc(acc.name)}</td>
              <td><span class="pr-pill ${tx.paid ? 'ok' : 'open'}">${status}</span></td>
              <td class="pr-num ${isInc ? 'pr-green' : 'pr-red'}">${isInc ? '+' : '-'}${FinApp.formatBRL(tx.amount)}</td>
            </tr>
          `;
        }).join('')
      : `<tr><td colspan="6" class="pr-muted">Nenhum lançamento neste mês.</td></tr>`;

    return `
      <div class="pr-page">
        <header class="pr-header">
          <div class="pr-brand">
            <img src="./icons/logo-banner.png" alt="JR Finance" class="pr-logo" />
            <div>
              <div class="pr-title">Relatório Financeiro</div>
              <div class="pr-sub">Referência: <strong style="text-transform:capitalize">${esc(monthLabel)}</strong></div>
            </div>
          </div>
          <div class="pr-meta">
            ${userName ? `<div><strong>${esc(userName)}</strong></div>` : ''}
            ${userEmail ? `<div class="pr-muted">${esc(userEmail)}</div>` : ''}
            <div class="pr-muted">Emitido em ${today}</div>
          </div>
        </header>

        <section class="pr-section">
          <h2>1. Resumo de ${esc(monthLabel)}</h2>
          <div class="pr-kpi-grid">
            <div class="pr-kpi navy"><span>Saldo na conta agora</span><strong>${FinApp.formatBRL(totals.availableBalance)}</strong></div>
            <div class="pr-kpi"><span>Entradas</span><strong class="pr-green">${FinApp.formatBRL(totals.income)}</strong></div>
            <div class="pr-kpi"><span>Pago</span><strong class="pr-red">${FinApp.formatBRL(totals.paidExpense)}</strong></div>
            <div class="pr-kpi"><span>Em aberto</span><strong>${FinApp.formatBRL(totals.pendingExpense)}</strong></div>
            <div class="pr-kpi"><span>Total do mês</span><strong>${FinApp.formatBRL(totals.expense)}</strong></div>
            <div class="pr-kpi"><span>Previsão final</span><strong class="${totals.projectedBalance >= 0 ? 'pr-green' : 'pr-red'}">${FinApp.formatBRL(totals.projectedBalance, true)}</strong></div>
          </div>
          <p class="pr-note">
            Salário: <strong>${FinApp.formatBRL(totals.salary)}</strong> · Renda extra: <strong>${FinApp.formatBRL(totals.extras)}</strong> · Total em investimentos e reserva: <strong>${FinApp.formatBRL(totalSaved)}</strong>
          </p>
        </section>

        <section class="pr-section">
          <h2>2. Reserva, objetivos e patrimônio</h2>
          <p class="pr-note">Total acumulado: <strong>${FinApp.formatBRL(totalSaved)}</strong>${totalTarget > 0 ? ` · Meta total: <strong>${FinApp.formatBRL(totalTarget)}</strong>` : ''}</p>
          ${investments.length ? `
            <table class="pr-table">
              <thead><tr><th>Objetivo / Investimento</th><th class="pr-num">Atual</th><th class="pr-num">Meta</th><th class="pr-num">Progresso</th></tr></thead>
              <tbody>
                ${investments.map((inv) => {
                  const cur = Number(inv.currentAmount) || 0;
                  const tgt = Number(inv.targetAmount) || 0;
                  const pct = tgt > 0 ? Math.min(100, Math.round((cur / tgt) * 100)) : 0;
                  return `<tr><td><strong>${esc(inv.name)}</strong>${inv.notes ? `<br><span class="pr-muted">${esc(inv.notes)}</span>` : ''}</td><td class="pr-num">${FinApp.formatBRL(cur)}</td><td class="pr-num">${tgt > 0 ? FinApp.formatBRL(tgt) : 'Livre'}</td><td class="pr-num">${tgt > 0 ? `${pct}%` : '—'}</td></tr>`;
                }).join('')}
              </tbody>
            </table>
          ` : `<p class="pr-muted">Nenhum objetivo cadastrado.</p>`}
        </section>

        ${budgetEntries.length ? `
          <section class="pr-section">
            <h2>3. Orçamento mensal por categoria</h2>
            <table class="pr-table">
              <thead><tr><th>Categoria</th><th class="pr-num">Gasto</th><th class="pr-num">Limite</th><th class="pr-num">% usado</th></tr></thead>
              <tbody>
                ${budgetEntries.map((b) => {
                  const pct = Math.round((b.spent / b.limit) * 100);
                  return `<tr><td>${esc(b.cat.name)}</td><td class="pr-num">${FinApp.formatBRL(b.spent)}</td><td class="pr-num">${FinApp.formatBRL(b.limit)}</td><td class="pr-num ${pct >= 100 ? 'pr-red' : pct >= 80 ? 'pr-amber' : 'pr-green'}">${pct}%</td></tr>`;
                }).join('')}
              </tbody>
            </table>
          </section>
        ` : ''}

        <section class="pr-section">
          <h2>${budgetEntries.length ? '4' : '3'}. Contas, cartões e empréstimo</h2>
          <table class="pr-table">
            <thead><tr><th>Entidade</th><th class="pr-num">Entrou</th><th class="pr-num">Saiu (mês)</th><th class="pr-num">Total a vencer</th></tr></thead>
            <tbody>${accRows}</tbody>
          </table>
        </section>

        <section class="pr-section">
          <h2>${budgetEntries.length ? '5' : '4'}. Evolução mensal e gráfico (Verde × Vermelho)</h2>
          <p class="pr-note">
            <span class="pr-pill ok">${greenMonths} ${greenMonths === 1 ? 'mês no verde' : 'meses no verde'}</span>
            &nbsp;
            <span class="pr-pill red">${redMonths} ${redMonths === 1 ? 'mês no vermelho' : 'meses no vermelho'}</span>
          </p>
          <div class="pr-chart-box">
            ${buildBarChartSvg(chartMonths)}
            <div class="pr-legend">
              <span><i style="background:#059669"></i> Entradas</span>
              <span><i style="background:#DC2626"></i> Saídas</span>
            </div>
          </div>
          <table class="pr-table">
            <thead><tr><th>Mês</th><th class="pr-num">Entradas</th><th class="pr-num">Saídas</th><th class="pr-num">Resultado</th><th>Situação</th></tr></thead>
            <tbody>
              ${summaries.map((m) => {
                const st = m.count === 0 ? 'Sem mov.' : m.projectedBalance > 0 ? 'No verde' : m.projectedBalance < 0 ? 'No vermelho' : 'Zerado';
                const cls = m.count === 0 ? 'muted' : m.projectedBalance > 0 ? 'ok' : m.projectedBalance < 0 ? 'red' : 'muted';
                return `<tr><td style="text-transform:capitalize">${esc(FinApp.formatMonthLabel(m.monthKey))}</td><td class="pr-num">${FinApp.formatBRL(m.income)}</td><td class="pr-num">${FinApp.formatBRL(m.expense)}</td><td class="pr-num ${m.projectedBalance > 0 ? 'pr-green' : m.projectedBalance < 0 ? 'pr-red' : ''}">${FinApp.formatBRL(m.projectedBalance, true)}</td><td><span class="pr-pill ${cls}">${st}</span></td></tr>`;
              }).join('')}
            </tbody>
          </table>
        </section>

        ${sortedCats.length ? `
          <section class="pr-section">
            <h2>${budgetEntries.length ? '6' : '5'}. Gastos por categoria (${esc(monthLabel)})</h2>
            <table class="pr-table">
              <thead><tr><th>Categoria</th><th class="pr-num">Valor</th><th class="pr-num">%</th></tr></thead>
              <tbody>
                ${sortedCats.map(([cid, val]) => {
                  const pct = totals.expense > 0 ? Math.round((val / totals.expense) * 100) : 0;
                  return `<tr><td>${esc(findCat(cid).name)}</td><td class="pr-num">${FinApp.formatBRL(val)}</td><td class="pr-num">${pct}%</td></tr>`;
                }).join('')}
              </tbody>
            </table>
          </section>
        ` : ''}

        <section class="pr-section">
          <h2>${budgetEntries.length ? '7' : '6'}. Extrato completo de ${esc(monthLabel)} (${monthTxs.length} itens)</h2>
          <table class="pr-table pr-table-sm">
            <thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Pagamento / Conta</th><th>Status</th><th class="pr-num">Valor</th></tr></thead>
            <tbody>${txRows}</tbody>
          </table>
        </section>

        <footer class="pr-footer">
          JR Finance · Relatório gerado em ${today}
        </footer>
      </div>
    `;
  }

  function exportPDF(state) {
    const root = document.getElementById('print-report-root');
    if (!root) return;
    root.innerHTML = buildReportHtml(state);
    const prevTitle = document.title;
    document.title = `JR-Finance-Relatorio-${state.currentMonth}`;
    document.body.classList.add('printing-report');

    // Allow logo image to decode briefly before invoking print dialog
    setTimeout(() => {
      try {
        window.print();
      } finally {
        setTimeout(() => {
          document.body.classList.remove('printing-report');
          document.title = prevTitle;
        }, 400);
      }
    }, 180);
  }

  FinApp.report = { exportPDF, buildReportHtml };
})();
