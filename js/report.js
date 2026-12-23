(function () {
  const FinApp = (window.FinApp = window.FinApp || {});
  const esc = FinApp.escapeHtml;

  /* ======================================================================
     1. Minimal Pure-JS PDF-1.4 Vector Engine (Zero Dependencies, Offline!)
        Produces a genuine multi-page A4 .pdf Blob with WinAnsi Portuguese
        accents, vector KPI cards, tables, and a green/red bar chart.
     ====================================================================== */
  function toWinAnsiHex(str) {
    const clean = String(str == null ? '' : str)
      .replace(/[\u00A0\u202F]/g, ' ')
      .replace(/[\u2013]/g, '-')
      .replace(/[\u2014]/g, '-')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2022]/g, '-')
      .replace(/\u00D7/g, 'x')
      .replace(/\u00B7/g, '-')
      .replace(/[\u2197]/g, '+')
      .replace(/[\u2199]/g, '-')
      .replace(/\r?\n/g, ' ');
    let out = '';
    for (let i = 0; i < clean.length; i++) {
      let code = clean.charCodeAt(i);
      if (code === 0x20AC) code = 0x80; // €
      else if (code < 0x20 || (code > 0x7E && code < 0xA0) || code > 0xFF) code = 0x20;
      const ch = String.fromCharCode(code);
      if (ch === '\\' || ch === '(' || ch === ')') out += '\\' + ch;
      else if (code >= 0xA0) out += '\\' + code.toString(8).padStart(3, '0');
      else out += ch;
    }
    return out;
  }

  function approxWidth(text, size, bold) {
    const avg = bold ? 0.545 : 0.51;
    let w = 0;
    const s = String(text || '');
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if ('ilIj!.,:;| '.includes(c)) w += 0.27;
      else if ('mwMW'.includes(c)) w += 0.80;
      else w += avg;
    }
    return w * size;
  }

  function truncateToWidth(text, maxW, size, bold) {
    const s = String(text || '').replace(/[\u00A0\u202F]/g, ' ');
    if (approxWidth(s, size, bold) <= maxW) return s;
    let out = s;
    while (out.length > 2 && approxWidth(out + '...', size, bold) > maxW) {
      out = out.slice(0, -1);
    }
    return out.trimEnd() + '...';
  }

  function hexRgb(hex) {
    const h = String(hex || '#000000').replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
      .map((v) => v.toFixed(3))
      .join(' ');
  }

  function createPdfDoc() {
    const W = 595.28;
    const H = 841.89;
    const ML = 34;
    const MR = 34;
    const CW = W - ML - MR;
    const pages = [];
    let cmds = [];
    let y = 36;

    function newPage() {
      if (cmds.length) pages.push(cmds.join('\n'));
      cmds = [];
      y = 36;
    }

    function ensureSpace(need) {
      if (y + need > H - 44) {
        newPage();
        return true;
      }
      return false;
    }

    function rect(x, topY, w, h, fillHex, strokeHex, lineW) {
      const by = H - topY - h;
      cmds.push('q');
      if (fillHex) cmds.push(`${hexRgb(fillHex)} rg`);
      if (strokeHex) {
        cmds.push(`${hexRgb(strokeHex)} RG`);
        cmds.push(`${(lineW || 0.6).toFixed(2)} w`);
      }
      cmds.push(`${x.toFixed(2)} ${by.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re`);
      if (fillHex && strokeHex) cmds.push('B');
      else if (fillHex) cmds.push('f');
      else if (strokeHex) cmds.push('S');
      cmds.push('Q');
    }

    function line(x1, y1, x2, y2, strokeHex, lineW) {
      cmds.push('q');
      cmds.push(`${hexRgb(strokeHex || '#CBD5E1')} RG`);
      cmds.push(`${(lineW || 0.6).toFixed(2)} w`);
      cmds.push(`${x1.toFixed(2)} ${(H - y1).toFixed(2)} m ${x2.toFixed(2)} ${(H - y2).toFixed(2)} l S`);
      cmds.push('Q');
    }

    function text(str, x, topY, size, colorHex, bold, align, maxW) {
      const font = bold ? 'F2' : 'F1';
      let drawStr = String(str == null ? '' : str);
      if (maxW) drawStr = truncateToWidth(drawStr, maxW, size, bold);
      const tw = approxWidth(drawStr, size, bold);
      let dx = x;
      if (align === 'right') dx = x - tw;
      else if (align === 'center') dx = x - tw / 2;
      const by = H - topY;
      cmds.push(`BT /${font} ${size.toFixed(1)} Tf ${hexRgb(colorHex || '#0B1930')} rg 1 0 0 1 ${dx.toFixed(2)} ${by.toFixed(2)} Tm (${toWinAnsiHex(drawStr)}) Tj ET`);
    }

    function sectionTitle(title) {
      ensureSpace(34);
      y += 8;
      rect(ML, y, 3, 13, '#C99700', null);
      text(title.toUpperCase(), ML + 9, y + 10.2, 9.8, '#0B2A4A', true, 'left', CW - 10);
      y += 20;
    }

    function drawTable(cols, rows, rowH, fontSize) {
      const fs = fontSize || 8.0;
      const rh = rowH || 17;
      const headerH = 18;

      const drawHeader = () => {
        rect(ML, y, CW, headerH, '#F1F5F9', null);
        line(ML, y + headerH, ML + CW, y + headerH, '#CBD5E1', 0.7);
        let cx = ML;
        for (const col of cols) {
          const tx = col.align === 'right' ? cx + col.w - 5 : col.align === 'center' ? cx + col.w / 2 : cx + 5;
          text(col.label.toUpperCase(), tx, y + 12, Math.max(6.8, fs - 0.8), '#334155', true, col.align || 'left', col.w - 8);
          cx += col.w;
        }
        y += headerH;
      };

      ensureSpace(headerH + rh + 4);
      drawHeader();

      for (let i = 0; i < rows.length; i++) {
        if (ensureSpace(rh + 2)) {
          drawHeader();
        }
        const row = rows[i];
        if (i % 2 === 1) rect(ML, y, CW, rh, '#FAFBFD', null);
        let cx = ML;
        for (let j = 0; j < cols.length; j++) {
          const col = cols[j];
          const cell = row[j];
          const val = (cell && typeof cell === 'object') ? cell.text : cell;
          const color = (cell && typeof cell === 'object' && cell.color) ? cell.color : '#0B1930';
          const bold = Boolean(cell && typeof cell === 'object' && cell.bold);
          const tx = col.align === 'right' ? cx + col.w - 5 : col.align === 'center' ? cx + col.w / 2 : cx + 5;
          text(val, tx, y + rh * 0.68, fs, color, bold, col.align || 'left', col.w - 8);
          cx += col.w;
        }
        line(ML, y + rh, ML + CW, y + rh, '#E2E8F0', 0.4);
        y += rh;
      }
      y += 6;
    }

    function finalize(footerLabel) {
      if (cmds.length) pages.push(cmds.join('\n'));
      const total = pages.length;
      const rendered = pages.map((content, idx) => {
        const foot = [
          'q',
          `${hexRgb('#CBD5E1')} RG 0.5 w`,
          `${ML.toFixed(2)} 28 m ${(ML + CW).toFixed(2)} 28 l S`,
          'Q',
          `BT /F1 7.5 Tf ${hexRgb('#64748B')} rg 1 0 0 1 ${ML.toFixed(2)} 17 Tm (${toWinAnsiHex(footerLabel)}) Tj ET`,
          `BT /F1 7.5 Tf ${hexRgb('#64748B')} rg 1 0 0 1 ${(W - MR - 54).toFixed(2)} 17 Tm (${toWinAnsiHex(`Página ${idx + 1} de ${total}`)}) Tj ET`
        ].join('\n');
        return content + '\n' + foot;
      });

      // Assemble PDF-1.4 objects with exact byte offsets
      const objects = [];
      const addObj = (body) => {
        objects.push(body);
        return objects.length;
      };

      const fontRegular = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
      const fontBold = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
      const pagesId = objects.length + 1;
      objects.push(''); // placeholder for /Pages

      const pageIds = [];
      for (const streamStr of rendered) {
        const contentId = addObj(`<< /Length ${streamStr.length} >>\nstream\n${streamStr}\nendstream`);
        const pageId = addObj(
          `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${W.toFixed(2)} ${H.toFixed(2)}] ` +
          `/Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R >> >> /Contents ${contentId} 0 R >>`
        );
        pageIds.push(pageId);
      }

      objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
      const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

      let pdf = '%PDF-1.4\n';
      const offsets = [0];
      for (let i = 0; i < objects.length; i++) {
        offsets.push(pdf.length);
        pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
      }
      const xrefPos = pdf.length;
      pdf += `xref\n0 ${objects.length + 1}\n`;
      pdf += '0000000000 65535 f \n';
      for (let i = 1; i <= objects.length; i++) {
        pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
      }
      pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

      // Write as single-byte binary (WinAnsi safe, never UTF-8 corrupted)
      const bytes = new Uint8Array(pdf.length);
      for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xFF;
      return new Blob([bytes], { type: 'application/pdf' });
    }

    return {
      W, H, ML, MR, CW,
      getY: () => y,
      setY: (v) => { y = v; },
      addY: (d) => { y += d; },
      ensureSpace,
      rect,
      line,
      text,
      sectionTitle,
      drawTable,
      finalize
    };
  }

  /* ======================================================================
     2. Collect Report Data (Shared between PDF-1.4 and HTML Print)
     ====================================================================== */
  function collectReportData(state) {
    const totals = FinApp.ui.calcMonthTotals(state.transactions, state.currentMonth);
    const monthLabel = FinApp.formatMonthLabel(state.currentMonth);
    const monthLabelCap = monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1);
    const today = FinApp.formatDateBR(FinApp.todayISO());
    const prof = state.userProfile || {};
    const userName = (prof.name || (state.user && state.user.full_name) || '').trim();
    const userEmail = (state.user && state.user.email) || '';

    const findCat = (id) => state.categories.find((c) => c.id === id) || { name: 'Sem categoria', color: '#64748B' };
    const findAcc = (id) => state.accounts.find((a) => a.id === id) || { name: 'Conta' };

    const monthTxs = state.transactions
      .filter((t) => t.date && t.date.startsWith(state.currentMonth))
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    const expByCat = new Map();
    for (const tx of monthTxs) {
      if (tx.type !== 'expense') continue;
      expByCat.set(tx.categoryId, (expByCat.get(tx.categoryId) || 0) + (Number(tx.amount) || 0));
    }
    const sortedCats = Array.from(expByCat.entries()).sort((a, b) => b[1] - a[1]);

    const limits = state.budgets || {};
    const budgetEntries = Object.entries(limits)
      .filter(([, lim]) => Number(lim) > 0)
      .map(([catId, lim]) => ({
        cat: findCat(catId),
        limit: Number(lim),
        spent: expByCat.get(catId) || 0
      }))
      .sort((a, b) => (b.spent / b.limit) - (a.spent / a.limit));

    const investments = state.investments || [];
    const totalSaved = investments.reduce((s, i) => s + (Number(i.currentAmount) || 0), 0);
    const totalTarget = investments.reduce((s, i) => s + (Number(i.targetAmount) || 0), 0);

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

    const accountsData = state.accounts.map((acc) => {
      const txs = monthTxs.filter((t) => t.accountId === acc.id);
      const inc = txs.filter((t) => t.type === 'income').reduce((s, t) => s + (Number(t.amount) || 0), 0);
      const exp = txs.filter((t) => t.type === 'expense').reduce((s, t) => s + (Number(t.amount) || 0), 0);
      const future = (acc.kind === 'credit' || acc.kind === 'loan')
        ? state.transactions.filter((t) => t.accountId === acc.id && t.type === 'expense' && t.date && t.date.slice(0, 7) >= state.currentMonth).reduce((s, t) => s + (Number(t.amount) || 0), 0)
        : 0;
      return { acc, inc, exp, future };
    });

    return {
      totals, monthLabel, monthLabelCap, today, userName, userEmail,
      findCat, findAcc, monthTxs, sortedCats, budgetEntries,
      investments, totalSaved, totalTarget, summaries,
      greenMonths, redMonths, chartMonths, accountsData
    };
  }

  /* ======================================================================
     3. Build Genuine Vector PDF Blob
     ====================================================================== */
  function buildPdfBlob(state) {
    const d = collectReportData(state);
    const doc = createPdfDoc();
    const { ML, CW } = doc;

    // Executive Navy Header Banner
    doc.rect(ML, 30, CW, 62, '#0B2A4A', null);
    doc.rect(ML, 90, CW, 2.8, '#C99700', null);
    doc.text('JR FINANCE', ML + 16, 56, 17, '#FFFFFF', true, 'left');
    doc.text(`Relatório Financeiro - ${d.monthLabelCap}`, ML + 16, 74, 10, '#E2E8F0', false, 'left');

    if (d.userName) doc.text(d.userName, ML + CW - 16, 52, 9.5, '#FFFFFF', true, 'right', 200);
    if (d.userEmail) doc.text(d.userEmail, ML + CW - 16, 65, 8.0, '#CBD5E1', false, 'right', 200);
    doc.text(`Emitido em ${d.today}`, ML + CW - 16, 78, 8.0, '#CBD5E1', false, 'right', 200);

    doc.setY(104);

    // 1. Resumo KPI Grid (3x2)
    doc.sectionTitle(`1. Resumo de ${d.monthLabelCap}`);
    const gap = 8;
    const kw = (CW - gap * 2) / 3;
    const kh = 38;
    const kpis = [
      { label: 'SALDO NA CONTA AGORA', val: FinApp.formatBRL(d.totals.availableBalance), bg: '#0B2A4A', border: '#0B2A4A', lc: '#CBD5E1', vc: '#FFFFFF' },
      { label: 'ENTRADAS', val: FinApp.formatBRL(d.totals.income), bg: '#F8FAFD', border: '#DCE4F0', lc: '#64748B', vc: '#047857' },
      { label: 'PAGO', val: FinApp.formatBRL(d.totals.paidExpense), bg: '#F8FAFD', border: '#DCE4F0', lc: '#64748B', vc: '#B91C1C' },
      { label: 'EM ABERTO', val: FinApp.formatBRL(d.totals.pendingExpense), bg: '#F8FAFD', border: '#DCE4F0', lc: '#64748B', vc: '#B45309' },
      { label: 'TOTAL DO MÊS', val: FinApp.formatBRL(d.totals.expense), bg: '#F8FAFD', border: '#DCE4F0', lc: '#64748B', vc: '#0B2A4A' },
      { label: 'PREVISÃO FINAL', val: FinApp.formatBRL(d.totals.projectedBalance, true), bg: '#F8FAFD', border: '#DCE4F0', lc: '#64748B', vc: d.totals.projectedBalance >= 0 ? '#047857' : '#B91C1C' }
    ];
    for (let i = 0; i < kpis.length; i++) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = ML + col * (kw + gap);
      const ty = doc.getY() + row * (kh + gap);
      const k = kpis[i];
      doc.rect(x, ty, kw, kh, k.bg, k.border, 0.7);
      doc.text(k.label, x + 9, ty + 14, 6.8, k.lc, true, 'left', kw - 18);
      doc.text(k.val, x + 9, ty + 29, 11.5, k.vc, true, 'left', kw - 18);
    }
    doc.addY((kh + gap) * 2 + 4);
    doc.text(
      `Salário: ${FinApp.formatBRL(d.totals.salary)}   |   Renda extra: ${FinApp.formatBRL(d.totals.extras)}   |   Total em investimentos e reserva: ${FinApp.formatBRL(d.totalSaved)}`,
      ML, doc.getY() + 6, 8.2, '#334155', false, 'left', CW
    );
    doc.addY(18);

    // 2. Reserva, objetivos e patrimônio
    let secNum = 2;
    doc.sectionTitle(`${secNum++}. Reserva, objetivos e patrimônio`);
    doc.text(
      `Total acumulado: ${FinApp.formatBRL(d.totalSaved)}${d.totalTarget > 0 ? `   |   Meta total: ${FinApp.formatBRL(d.totalTarget)}` : ''}`,
      ML, doc.getY() + 4, 8.2, '#334155', false, 'left', CW
    );
    doc.addY(11);
    if (d.investments.length) {
      doc.drawTable(
        [
          { label: 'Objetivo / Investimento', w: 257, align: 'left' },
          { label: 'Atual', w: 95, align: 'right' },
          { label: 'Meta', w: 95, align: 'right' },
          { label: 'Progresso', w: CW - 447, align: 'right' }
        ],
        d.investments.map((inv) => {
          const cur = Number(inv.currentAmount) || 0;
          const tgt = Number(inv.targetAmount) || 0;
          const pct = tgt > 0 ? Math.min(100, Math.round((cur / tgt) * 100)) : 0;
          return [
            { text: inv.name, bold: true },
            { text: FinApp.formatBRL(cur), color: '#047857', bold: true },
            tgt > 0 ? FinApp.formatBRL(tgt) : 'Livre',
            tgt > 0 ? `${pct}%` : '-'
          ];
        }),
        17, 8.0
      );
    } else {
      doc.text('Nenhum objetivo cadastrado.', ML, doc.getY() + 6, 8.0, '#64748B', false, 'left');
      doc.addY(14);
    }

    // 3. Orçamento mensal (se houver)
    if (d.budgetEntries.length) {
      doc.sectionTitle(`${secNum++}. Orçamento mensal por categoria`);
      doc.drawTable(
        [
          { label: 'Categoria', w: 257, align: 'left' },
          { label: 'Gasto', w: 95, align: 'right' },
          { label: 'Limite', w: 95, align: 'right' },
          { label: '% usado', w: CW - 447, align: 'right' }
        ],
        d.budgetEntries.map((b) => {
          const pct = Math.round((b.spent / b.limit) * 100);
          return [
            b.cat.name,
            FinApp.formatBRL(b.spent),
            FinApp.formatBRL(b.limit),
            { text: `${pct}%`, bold: true, color: pct >= 100 ? '#B91C1C' : pct >= 80 ? '#B45309' : '#047857' }
          ];
        }),
        17, 8.0
      );
    }

    // 4. Contas, cartões e empréstimo
    doc.sectionTitle(`${secNum++}. Contas, cartões e empréstimo`);
    doc.drawTable(
      [
        { label: 'Entidade', w: 237, align: 'left' },
        { label: 'Entrou', w: 95, align: 'right' },
        { label: 'Saiu (mês)', w: 95, align: 'right' },
        { label: 'Total a vencer', w: CW - 427, align: 'right' }
      ],
      d.accountsData.map((a) => [
        { text: a.acc.name, bold: true },
        { text: FinApp.formatBRL(a.inc), color: '#047857' },
        { text: FinApp.formatBRL(a.exp), color: '#B91C1C' },
        a.future > 0 ? FinApp.formatBRL(a.future) : '-'
      ]),
      17, 8.0
    );

    // 5. Evolução mensal + gráfico vetorial (Verde x Vermelho)
    doc.sectionTitle(`${secNum++}. Evolução mensal e gráfico (Verde x Vermelho)`);
    doc.text(
      `Resumo: ${d.greenMonths} ${d.greenMonths === 1 ? 'mês no verde' : 'meses no verde'}   |   ${d.redMonths} ${d.redMonths === 1 ? 'mês no vermelho' : 'meses no vermelho'}`,
      ML, doc.getY() + 4, 8.4, '#0B2A4A', true, 'left', CW
    );
    doc.addY(12);

    // Vector bar chart box
    const chartH = 112;
    doc.ensureSpace(chartH + 28);
    const chartY = doc.getY();
    doc.rect(ML, chartY, CW, chartH, '#FFFFFF', '#DCE4F0', 0.7);
    const padX = 20;
    const plotTop = chartY + 14;
    const plotH = 62;
    const baseY = plotTop + plotH;
    doc.line(ML + padX, baseY, ML + CW - padX, baseY, '#CBD5E1', 0.7);

    const maxVal = Math.max(1, ...d.chartMonths.flatMap((m) => [m.income, m.expense]));
    const slotW = (CW - padX * 2) / Math.max(1, d.chartMonths.length);
    const barW = Math.min(20, slotW * 0.28);

    d.chartMonths.forEach((m, i) => {
      const cx = ML + padX + slotW * i + slotW / 2;
      const hIn = m.income > 0 ? Math.max(3, (m.income / maxVal) * plotH) : 1.5;
      const hOut = m.expense > 0 ? Math.max(3, (m.expense / maxVal) * plotH) : 1.5;
      doc.rect(cx - barW - 2, baseY - hIn, barW, hIn, '#059669', null);
      doc.rect(cx + 2, baseY - hOut, barW, hOut, '#DC2626', null);
      const stCol = m.count === 0 ? '#94A3B8' : m.projectedBalance > 0 ? '#059669' : m.projectedBalance < 0 ? '#DC2626' : '#64748B';
      const stTxt = m.count === 0 ? '-' : m.projectedBalance > 0 ? 'Verde' : m.projectedBalance < 0 ? 'Vermelho' : 'Zerado';
      doc.text(FinApp.formatMonthShortYear(m.monthKey), cx, baseY + 12, 7.6, '#0B2A4A', true, 'center');
      doc.text(stTxt, cx, baseY + 21, 6.7, stCol, true, 'center');
    });

    // Legend inside chart box
    doc.rect(ML + CW / 2 - 64, chartY + chartH - 12, 7, 7, '#059669', null);
    doc.text('Entradas', ML + CW / 2 - 53, chartY + chartH - 6, 7.2, '#475569', true, 'left');
    doc.rect(ML + CW / 2 + 12, chartY + chartH - 12, 7, 7, '#DC2626', null);
    doc.text('Saídas', ML + CW / 2 + 23, chartY + chartH - 6, 7.2, '#475569', true, 'left');
    doc.addY(chartH + 10);

    doc.drawTable(
      [
        { label: 'Mês', w: 162, align: 'left' },
        { label: 'Entradas', w: 92, align: 'right' },
        { label: 'Saídas', w: 92, align: 'right' },
        { label: 'Resultado', w: 95, align: 'right' },
        { label: 'Situação', w: CW - 441, align: 'center' }
      ],
      d.summaries.map((m) => {
        const st = m.count === 0 ? 'Sem mov.' : m.projectedBalance > 0 ? 'No verde' : m.projectedBalance < 0 ? 'No vermelho' : 'Zerado';
        const stCol = m.count === 0 ? '#64748B' : m.projectedBalance > 0 ? '#047857' : m.projectedBalance < 0 ? '#B91C1C' : '#64748B';
        const ml = FinApp.formatMonthLabel(m.monthKey);
        return [
          ml.charAt(0).toUpperCase() + ml.slice(1),
          FinApp.formatBRL(m.income),
          FinApp.formatBRL(m.expense),
          { text: FinApp.formatBRL(m.projectedBalance, true), bold: true, color: stCol },
          { text: st, bold: true, color: stCol }
        ];
      }),
      16, 7.8
    );

    // 6. Gastos por categoria
    if (d.sortedCats.length) {
      doc.sectionTitle(`${secNum++}. Gastos por categoria (${d.monthLabelCap})`);
      doc.drawTable(
        [
          { label: 'Categoria', w: 332, align: 'left' },
          { label: 'Valor', w: 115, align: 'right' },
          { label: '%', w: CW - 447, align: 'right' }
        ],
        d.sortedCats.map(([cid, val]) => {
          const pct = d.totals.expense > 0 ? Math.round((val / d.totals.expense) * 100) : 0;
          return [d.findCat(cid).name, FinApp.formatBRL(val), `${pct}%`];
        }),
        16, 7.9
      );
    }

    // 7. Extrato completo do mês
    doc.sectionTitle(`${secNum++}. Extrato completo de ${d.monthLabelCap} (${d.monthTxs.length} itens)`);
    if (d.monthTxs.length) {
      doc.drawTable(
        [
          { label: 'Data', w: 54, align: 'left' },
          { label: 'Descrição', w: 148, align: 'left' },
          { label: 'Categoria', w: 84, align: 'left' },
          { label: 'Pagto / Conta', w: 108, align: 'left' },
          { label: 'Status', w: 56, align: 'center' },
          { label: 'Valor', w: CW - 450, align: 'right' }
        ],
        d.monthTxs.map((tx) => {
          const cat = d.findCat(tx.categoryId);
          const acc = d.findAcc(tx.accountId);
          const pm = tx.paymentMethod ? FinApp.getPaymentMethod(tx.paymentMethod).short : '-';
          const isInc = tx.type === 'income';
          const status = tx.paid ? (isInc ? 'Recebido' : 'Pago') : (isInc ? 'A receber' : 'Em aberto');
          const inst = tx.installmentTotal > 1 ? ` (${tx.installmentNumber}/${tx.installmentTotal})` : '';
          return [
            FinApp.formatDateBR(tx.date),
            (tx.description || cat.name) + inst,
            cat.name,
            `${pm} - ${acc.name}`,
            { text: status, bold: true, color: tx.paid ? '#047857' : '#B45309' },
            { text: `${isInc ? '+' : '-'}${FinApp.formatBRL(tx.amount)}`, bold: true, color: isInc ? '#047857' : '#B91C1C' }
          ];
        }),
        15, 7.1
      );
    } else {
      doc.text('Nenhum lançamento registrado neste mês.', ML, doc.getY() + 6, 8.0, '#64748B', false, 'left');
    }

    return doc.finalize(`JR Finance - Relatório gerado em ${d.today}`);
  }

  /* ======================================================================
     4. HTML Print Fallback (also used if user clicks "Imprimir")
     ====================================================================== */
  function buildBarChartSvg(chartMonths) {
    const W = 620, H = 190, padL = 12, padR = 12, padT = 18, padB = 42;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const maxVal = Math.max(1, ...chartMonths.flatMap((m) => [m.income, m.expense]));
    const slotW = plotW / Math.max(1, chartMonths.length);
    const barW = Math.min(24, slotW * 0.28);
    const bars = chartMonths.map((m, i) => {
      const cx = padL + slotW * i + slotW / 2;
      const hIn = m.income > 0 ? Math.max(4, Math.round((m.income / maxVal) * plotH)) : 2;
      const hOut = m.expense > 0 ? Math.max(4, Math.round((m.expense / maxVal) * plotH)) : 2;
      const statusCol = m.count === 0 ? '#CBD5E1' : (m.projectedBalance > 0 ? '#059669' : m.projectedBalance < 0 ? '#DC2626' : '#64748B');
      const statusTxt = m.count === 0 ? '—' : (m.projectedBalance > 0 ? 'Verde' : m.projectedBalance < 0 ? 'Vermelho' : 'Zerado');
      return `
        <rect x="${cx - barW - 2}" y="${padT + plotH - hIn}" width="${barW}" height="${hIn}" rx="3" fill="#059669"/>
        <rect x="${cx + 2}" y="${padT + plotH - hOut}" width="${barW}" height="${hOut}" rx="3" fill="#DC2626"/>
        <circle cx="${cx}" cy="${H - 25}" r="3.5" fill="${statusCol}"/>
        <text x="${cx}" y="${H - 11}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#0B2A4A">${esc(FinApp.formatMonthShortYear(m.monthKey))}</text>
        <text x="${cx}" y="${H - 1}" text-anchor="middle" font-size="8.5" font-weight="600" fill="${statusCol}">${statusTxt}</text>
      `;
    }).join('');
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:620px;display:block;margin:0 auto"><line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#CBD5E1" stroke-width="1"/>${bars}</svg>`;
  }

  function buildReportHtml(state) {
    const d = collectReportData(state);
    const txRows = d.monthTxs.length
      ? d.monthTxs.map((tx) => {
          const cat = d.findCat(tx.categoryId);
          const acc = d.findAcc(tx.accountId);
          const pm = tx.paymentMethod ? FinApp.getPaymentMethod(tx.paymentMethod).short : '—';
          const isInc = tx.type === 'income';
          const status = tx.paid ? (isInc ? 'Recebido' : 'Pago') : (isInc ? 'A receber' : 'Em aberto');
          const inst = tx.installmentTotal > 1 ? ` (${tx.installmentNumber}/${tx.installmentTotal})` : '';
          return `<tr><td>${FinApp.formatDateBR(tx.date)}</td><td>${esc((tx.description || cat.name) + inst)}</td><td>${esc(cat.name)}</td><td>${esc(pm)} · ${esc(acc.name)}</td><td><span class="pr-pill ${tx.paid ? 'ok' : 'open'}">${status}</span></td><td class="pr-num ${isInc ? 'pr-green' : 'pr-red'}">${isInc ? '+' : '-'}${FinApp.formatBRL(tx.amount)}</td></tr>`;
        }).join('')
      : `<tr><td colspan="6" class="pr-muted">Nenhum lançamento neste mês.</td></tr>`;

    return `
      <div class="pr-page">
        <header class="pr-header">
          <div class="pr-brand">
            <img src="./icons/logo-banner.png" alt="JR Finance" class="pr-logo" />
            <div><div class="pr-title">Relatório Financeiro</div><div class="pr-sub">Referência: <strong style="text-transform:capitalize">${esc(d.monthLabel)}</strong></div></div>
          </div>
          <div class="pr-meta">${d.userName ? `<div><strong>${esc(d.userName)}</strong></div>` : ''}${d.userEmail ? `<div class="pr-muted">${esc(d.userEmail)}</div>` : ''}<div class="pr-muted">Emitido em ${d.today}</div></div>
        </header>
        <section class="pr-section">
          <h2>1. Resumo de ${esc(d.monthLabel)}</h2>
          <div class="pr-kpi-grid">
            <div class="pr-kpi navy"><span>Saldo na conta agora</span><strong>${FinApp.formatBRL(d.totals.availableBalance)}</strong></div>
            <div class="pr-kpi"><span>Entradas</span><strong class="pr-green">${FinApp.formatBRL(d.totals.income)}</strong></div>
            <div class="pr-kpi"><span>Pago</span><strong class="pr-red">${FinApp.formatBRL(d.totals.paidExpense)}</strong></div>
            <div class="pr-kpi"><span>Em aberto</span><strong>${FinApp.formatBRL(d.totals.pendingExpense)}</strong></div>
            <div class="pr-kpi"><span>Total do mês</span><strong>${FinApp.formatBRL(d.totals.expense)}</strong></div>
            <div class="pr-kpi"><span>Previsão final</span><strong class="${d.totals.projectedBalance >= 0 ? 'pr-green' : 'pr-red'}">${FinApp.formatBRL(d.totals.projectedBalance, true)}</strong></div>
          </div>
        </section>
        <section class="pr-section">
          <h2>2. Evolução mensal e gráfico (Verde × Vermelho)</h2>
          <p class="pr-note"><span class="pr-pill ok">${d.greenMonths} ${d.greenMonths === 1 ? 'mês no verde' : 'meses no verde'}</span> &nbsp; <span class="pr-pill red">${d.redMonths} ${d.redMonths === 1 ? 'mês no vermelho' : 'meses no vermelho'}</span></p>
          <div class="pr-chart-box">${buildBarChartSvg(d.chartMonths)}</div>
        </section>
        <section class="pr-section">
          <h2>3. Extrato completo de ${esc(d.monthLabel)} (${d.monthTxs.length} itens)</h2>
          <table class="pr-table pr-table-sm"><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Pagamento / Conta</th><th>Status</th><th class="pr-num">Valor</th></tr></thead><tbody>${txRows}</tbody></table>
        </section>
        <footer class="pr-footer">JR Finance · Relatório gerado em ${d.today}</footer>
      </div>
    `;
  }

  /* ======================================================================
     5. Public exportPDF(state, uiHelpers)
        Generates real PDF immediately + opens download/share/print modal
        so it works reliably on iPhone, Android PWA, and Desktop.
     ====================================================================== */
  let activePdfUrl = null;

  function exportPDF(state, ui) {
    const showToast = (ui && ui.showToast) || (() => {});
    const openModal = ui && ui.openModal;

    try {
      if (activePdfUrl) {
        try { URL.revokeObjectURL(activePdfUrl); } catch (_) {}
        activePdfUrl = null;
      }

      const blob = buildPdfBlob(state);
      const filename = `JR-Finance-Relatorio-${state.currentMonth}.pdf`;
      const url = URL.createObjectURL(blob);
      activePdfUrl = url;
      const sizeKb = Math.max(1, Math.round(blob.size / 1024));

      // Attempt instant download right inside user click gesture
      try {
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        a.remove();
      } catch (_) {}

      const canShareFile = (() => {
        try {
          if (typeof File === 'undefined' || !navigator.canShare) return false;
          const testFile = new File([blob], filename, { type: 'application/pdf' });
          return navigator.canShare({ files: [testFile] });
        } catch (_) {
          return false;
        }
      })();

      // Prepare HTML fallback container too
      const printRoot = document.getElementById('print-report-root');
      if (printRoot) printRoot.innerHTML = buildReportHtml(state);

      if (openModal) {
        const html = `
          <div class="form-stack">
            <div style="text-align:center;padding:8px 0 4px">
              <div style="display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;border-radius:14px;background:#ECFDF5;color:#047857;margin-bottom:8px;font-weight:800;font-size:0.85rem">PDF</div>
              <h3 style="margin:0 0 4px;font-size:1rem;color:#0B2A4A">Relatório completo gerado!</h3>
              <p class="small-note" style="margin:0">
                Arquivo <strong>${esc(filename)}</strong> (${sizeKb} KB)<br>
                Inclui Resumo, Reserva/Metas, Orçamento, Contas/Cartões, Gráfico Verde×Vermelho e Extrato completo.
              </p>
            </div>
            <a class="btn btn-primary btn-block" href="${url}" download="${esc(filename)}" style="text-decoration:none">
              Baixar PDF novamente
            </a>
            ${canShareFile ? `
              <button type="button" class="btn btn-secondary btn-block" id="btn-share-pdf">
                Compartilhar / Salvar no celular
              </button>
            ` : ''}
            <button type="button" class="btn btn-secondary btn-block" id="btn-print-pdf">
              Abrir visualização de impressão
            </button>
          </div>
        `;
        openModal('Exportar relatório (PDF)', html);

        const shareBtn = document.getElementById('btn-share-pdf');
        if (shareBtn) {
          shareBtn.addEventListener('click', async () => {
            try {
              const file = new File([blob], filename, { type: 'application/pdf' });
              await navigator.share({ files: [file], title: `JR Finance - ${state.currentMonth}` });
            } catch (_) {}
          });
        }

        const printBtn = document.getElementById('btn-print-pdf');
        if (printBtn) {
          printBtn.addEventListener('click', () => {
            const prevTitle = document.title;
            document.title = `JR-Finance-Relatorio-${state.currentMonth}`;
            document.body.classList.add('printing-report');
            try {
              window.print();
            } finally {
              setTimeout(() => {
                document.body.classList.remove('printing-report');
                document.title = prevTitle;
              }, 300);
            }
          });
        }
      } else {
        showToast(`PDF gerado (${sizeKb} KB)!`);
      }

      showToast(`Relatório PDF pronto (${sizeKb} KB)!`);
    } catch (err) {
      console.error('Erro ao gerar PDF:', err);
      showToast('Não foi possível gerar o PDF. Tente novamente.');
    }
  }

  FinApp.report = { exportPDF, buildPdfBlob, buildReportHtml };
})();
