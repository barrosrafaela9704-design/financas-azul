(function () {
  const FinApp = (window.FinApp = window.FinApp || {});
  const esc = FinApp.escapeHtml;

  /* ======================================================================
     1. Pure-JS PDF-1.4 Vector Engine (Offline, Multi-page A4, WinAnsi)
        Executive Private-Bank aesthetic: airy margins, fine hairlines,
        vector JR monogram, running headers, progress bars & charts.
     ====================================================================== */
  function toWinAnsi(str) {
    const clean = String(str == null ? '' : str)
      .replace(/[\u00A0\u202F]/g, ' ')
      .replace(/[\u2013\u2014]/g, '-')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2022\u00B7]/g, '-')
      .replace(/\u00D7/g, 'x')
      .replace(/[\u2197\u2191]/g, '+')
      .replace(/[\u2199\u2193]/g, '-')
      .replace(/\u2026/g, '...')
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
    const avg = bold ? 0.545 : 0.505;
    let w = 0;
    const s = String(text || '');
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if ('ilIj!.,:;| '.includes(c)) w += 0.265;
      else if ('mwMW'.includes(c)) w += 0.79;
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

  function createPdfDoc(headerInfo) {
    const W = 595.28;
    const H = 841.89;
    const ML = 38;
    const MR = 38;
    const CW = W - ML - MR;
    const pages = [];
    let cmds = [];
    let y = 36;

    // Draw crisp vector JR monogram emblem (scalable!)
    function drawJRMark(cx, topY, scale, colorHex, accentHex) {
      const s = scale || 1.0;
      const by = (py) => H - (topY + py * s);
      const bx = (px) => cx + px * s;
      cmds.push('q');
      cmds.push('1 J 1 j');
      // "J"
      cmds.push(`${hexRgb(colorHex || '#FFFFFF')} RG ${(2.1 * s).toFixed(2)} w`);
      cmds.push(`${bx(9).toFixed(2)} ${by(4).toFixed(2)} m ${bx(9).toFixed(2)} ${by(21).toFixed(2)} l ${bx(6.5).toFixed(2)} ${by(25.5).toFixed(2)} ${bx(2.2).toFixed(2)} ${by(25.5).toFixed(2)} ${bx(1.5).toFixed(2)} ${by(21.5).toFixed(2)} c S`);
      // "R"
      cmds.push(`${bx(14.5).toFixed(2)} ${by(25).toFixed(2)} m ${bx(14.5).toFixed(2)} ${by(4).toFixed(2)} l ${bx(21.5).toFixed(2)} ${by(4).toFixed(2)} l ${bx(26.5).toFixed(2)} ${by(4).toFixed(2)} ${bx(26.5).toFixed(2)} ${by(14.2).toFixed(2)} ${bx(21.0).toFixed(2)} ${by(14.2).toFixed(2)} c ${bx(14.5).toFixed(2)} ${by(14.2).toFixed(2)} l S`);
      cmds.push(`${bx(19.5).toFixed(2)} ${by(14.2).toFixed(2)} m ${bx(26.5).toFixed(2)} ${by(25).toFixed(2)} l S`);
      // Gold accent slash on R leg & dot
      cmds.push(`${hexRgb(accentHex || '#E2B857')} RG ${(1.35 * s).toFixed(2)} w`);
      cmds.push(`${bx(22.2).toFixed(2)} ${by(14.8).toFixed(2)} m ${bx(28.6).toFixed(2)} ${by(25).toFixed(2)} l S`);
      cmds.push(`${hexRgb(accentHex || '#E2B857')} rg`);
      cmds.push(`${bx(11.4).toFixed(2)} ${by(24.7).toFixed(2)} ${(1.9 * s).toFixed(2)} ${(1.9 * s).toFixed(2)} re f`);
      cmds.push('Q');
    }

    function drawFullHeader() {
      const h = headerInfo || {};
      rect(ML, 28, CW, 64, '#0B2A4A', null);
      rect(ML, 90, CW, 2.2, '#D4A843', null);
      drawJRMark(ML + 15, 45, 1.0, '#FFFFFF', '#E2B857');
      text('JR FINANCE', ML + 53, 55, 14.5, '#FFFFFF', true, 'left');
      text(h.subtitle || 'Relatório Executivo', ML + 53, 71, 8.8, '#DCE6F2', false, 'left');
      if (h.userName) text(h.userName, ML + CW - 16, 49, 9.2, '#FFFFFF', true, 'right', 200);
      if (h.userEmail) text(h.userEmail, ML + CW - 16, 62, 7.6, '#BFD0E2', false, 'right', 200);
      if (h.today) text(`Emitido em ${h.today}`, ML + CW - 16, 75, 7.4, '#E2B857', false, 'right', 200);
      y = 104;
    }

    function newPage() {
      if (cmds.length) pages.push(cmds.join('\n'));
      cmds = [];
      drawFullHeader();
    }

    function ensureSpace(need) {
      if (y + need > H - 48) {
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

    function line(x1, y1, x2, y2, strokeHex, lineW, dashed) {
      cmds.push('q');
      cmds.push(`${hexRgb(strokeHex || '#E2E8F0')} RG`);
      cmds.push(`${(lineW || 0.5).toFixed(2)} w`);
      if (dashed) cmds.push('[2.5 2.5] 0 d');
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
      cmds.push(`BT /${font} ${size.toFixed(1)} Tf ${hexRgb(colorHex || '#0B1930')} rg 1 0 0 1 ${dx.toFixed(2)} ${by.toFixed(2)} Tm (${toWinAnsi(drawStr)}) Tj ET`);
    }

    function progressBar(x, topY, w, h, pct, fillHex) {
      const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
      rect(x, topY, w, h, '#E9EEF5', null);
      if (clamped > 0) {
        rect(x, topY, Math.max(2, (w * clamped) / 100), h, fillHex || '#0B2A4A', null);
      }
    }

    function sectionTitle(title, rightHint, minAfter) {
      ensureSpace(minAfter || 72);
      y += 10;
      rect(ML, y + 1, 2.5, 11, '#C99700', null);
      text(title.toUpperCase(), ML + 8, y + 10, 8.8, '#0B2A4A', true, 'left', CW - 140);
      if (rightHint) {
        text(rightHint, ML + CW, y + 9.5, 7.2, '#64748B', false, 'right', 160);
      }
      line(ML, y + 15.5, ML + CW, y + 15.5, '#E5EAF2', 0.6);
      y += 22;
    }

    // Minimalist Swiss-style table (no heavy header slabs!)
    function drawTable(cols, rows, opts) {
      const o = opts || {};
      const fs = o.fontSize || 7.9;
      const rh = o.rowH || 18;
      const headerH = 16;

      // Keep small tables (<= 5 rows) intact on one page instead of splitting awkwardly
      const totalH = headerH + rh * rows.length + (o.footerRow ? rh + 2 : 0) + 6;
      if (rows.length <= 5 && y + totalH > H - 48) {
        newPage();
      } else {
        ensureSpace(headerH + rh + 6);
      }

      const drawHeader = () => {
        let cx = ML;
        for (const col of cols) {
          const tx = col.align === 'right' ? cx + col.w - 4 : col.align === 'center' ? cx + col.w / 2 : cx + 4;
          text(col.label.toUpperCase(), tx, y + 10, Math.max(6.3, fs - 1.1), '#64748B', true, col.align || 'left', col.w - 6);
          cx += col.w;
        }
        line(ML, y + headerH - 1, ML + CW, y + headerH - 1, '#CBD5E1', 0.7);
        y += headerH;
      };

      drawHeader();

      for (let i = 0; i < rows.length; i++) {
        if (ensureSpace(rh + 4)) {
          drawHeader();
        }
        const row = rows[i];
        if (o.zebra !== false && i % 2 === 1) rect(ML, y, CW, rh, '#F9FBFD', null);
        let cx = ML;
        for (let j = 0; j < cols.length; j++) {
          const col = cols[j];
          const cell = row[j];
          if (cell && typeof cell === 'object' && cell.type === 'bar') {
            const barW = Math.max(24, col.w - 14);
            progressBar(cx + 6, y + rh / 2 - 2.3, barW, 4.6, cell.pct, cell.color);
          } else {
            const val = (cell && typeof cell === 'object') ? cell.text : cell;
            const color = (cell && typeof cell === 'object' && cell.color) ? cell.color : '#0B1930';
            const bold = Boolean(cell && typeof cell === 'object' && cell.bold);
            const tx = col.align === 'right' ? cx + col.w - 4 : col.align === 'center' ? cx + col.w / 2 : cx + 4;
            text(val, tx, y + rh * 0.67, fs, color, bold, col.align || 'left', col.w - 6);
          }
          cx += col.w;
        }
        line(ML, y + rh, ML + CW, y + rh, '#EDF1F6', 0.45);
        y += rh;
      }

      if (o.footerRow) {
        ensureSpace(rh + 4);
        rect(ML, y, CW, rh + 2, '#F3F6FB', null);
        line(ML, y, ML + CW, y, '#0B2A4A', 0.65);
        let cx = ML;
        for (let j = 0; j < cols.length; j++) {
          const col = cols[j];
          const cell = o.footerRow[j];
          const val = (cell && typeof cell === 'object') ? cell.text : cell;
          const color = (cell && typeof cell === 'object' && cell.color) ? cell.color : '#0B2A4A';
          const tx = col.align === 'right' ? cx + col.w - 4 : col.align === 'center' ? cx + col.w / 2 : cx + 4;
          text(val || '', tx, y + (rh + 2) * 0.67, fs, color, true, col.align || 'left', col.w - 6);
          cx += col.w;
        }
        y += rh + 2;
      }
      y += 6;
    }

    function finalize() {
      if (cmds.length) pages.push(cmds.join('\n'));
      const rendered = pages.map((content) => {
        const s = 0.56;
        const cx = W / 2 - (15 * s);
        const topY = H - 27;
        const by = (py) => H - (topY + py * s);
        const bx = (px) => cx + px * s;
        const foot = [
          'q',
          `${hexRgb('#E6ECF2')} RG 0.5 w`,
          `${ML.toFixed(2)} 34 m ${(ML + CW).toFixed(2)} 34 l S`,
          '1 J 1 j',
          `${hexRgb('#94A3B8')} RG ${(2.0 * s).toFixed(2)} w`,
          `${bx(9).toFixed(2)} ${by(4).toFixed(2)} m ${bx(9).toFixed(2)} ${by(21).toFixed(2)} l ${bx(6.5).toFixed(2)} ${by(25.5).toFixed(2)} ${bx(2.2).toFixed(2)} ${by(25.5).toFixed(2)} ${bx(1.5).toFixed(2)} ${by(21.5).toFixed(2)} c S`,
          `${bx(14.5).toFixed(2)} ${by(25).toFixed(2)} m ${bx(14.5).toFixed(2)} ${by(4).toFixed(2)} l ${bx(21.5).toFixed(2)} ${by(4).toFixed(2)} l ${bx(26.5).toFixed(2)} ${by(4).toFixed(2)} ${bx(26.5).toFixed(2)} ${by(14.2).toFixed(2)} ${bx(21.0).toFixed(2)} ${by(14.2).toFixed(2)} c ${bx(14.5).toFixed(2)} ${by(14.2).toFixed(2)} l S`,
          `${bx(19.5).toFixed(2)} ${by(14.2).toFixed(2)} m ${bx(26.5).toFixed(2)} ${by(25).toFixed(2)} l S`,
          `${hexRgb('#D4A843')} RG ${(1.3 * s).toFixed(2)} w`,
          `${bx(22.2).toFixed(2)} ${by(14.8).toFixed(2)} m ${bx(28.6).toFixed(2)} ${by(25).toFixed(2)} l S`,
          `${hexRgb('#D4A843')} rg`,
          `${bx(11.4).toFixed(2)} ${by(24.7).toFixed(2)} ${(1.8 * s).toFixed(2)} ${(1.8 * s).toFixed(2)} re f`,
          'Q'
        ].join('\n');
        return content + '\n' + foot;
      });

      const objects = [];
      const addObj = (body) => {
        objects.push(body);
        return objects.length;
      };

      const fontRegular = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
      const fontBold = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
      const pagesId = objects.length + 1;
      objects.push('');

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
      drawJRMark,
      drawFullHeader,
      progressBar,
      sectionTitle,
      drawTable,
      finalize
    };
  }

  /* ======================================================================
     2. Collect Rich Executive Report Data (Shared between PDF & Print)
     ====================================================================== */
  function fmtCompactVal(n) {
    const abs = Math.abs(Number(n) || 0);
    if (abs >= 1000) return `${(abs / 1000).toFixed(1).replace('.', ',')}k`;
    return Math.round(abs).toString();
  }

  function collectReportData(state) {
    const totals = FinApp.ui.calcMonthTotals(state.transactions, state.currentMonth);
    const prevMonthKey = FinApp.shiftMonth(state.currentMonth, -1);
    const prevTotals = FinApp.ui.calcMonthTotals(state.transactions, prevMonthKey);
    const monthLabel = FinApp.formatMonthLabel(state.currentMonth);
    const monthLabelCap = monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1);
    const prevMonthShort = FinApp.formatMonthShortYear(prevMonthKey);
    const today = FinApp.formatDateBR(FinApp.todayISO());
    const prof = state.userProfile || {};
    const userName = (prof.name || (state.user && state.user.full_name) || '').trim();
    const userEmail = (state.user && state.user.email) || '';

    const findCat = (id) => state.categories.find((c) => c.id === id) || { name: 'Sem categoria', color: '#64748B' };
    const findAcc = (id) => state.accounts.find((a) => a.id === id) || { name: 'Conta' };

    const monthTxs = state.transactions
      .filter((t) => t.date && t.date.startsWith(state.currentMonth))
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    // Open / pending expenses in current month
    const pendingExpenses = monthTxs
      .filter((t) => t.type === 'expense' && !t.paid)
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    // Active installments in current month + remaining total from series
    const installmentItems = monthTxs
      .filter((t) => t.type === 'expense' && Number(t.installmentTotal) > 1)
      .map((t) => {
        const cur = Number(t.installmentNumber) || 1;
        const tot = Number(t.installmentTotal) || 1;
        const amt = Number(t.amount) || 0;
        const remainingCount = Math.max(0, tot - cur + (t.paid ? 0 : 1));
        const remainingAmt = Math.round(remainingCount * amt * 100) / 100;
        return {
          tx: t,
          name: t.description || findCat(t.categoryId).name,
          acc: findAcc(t.accountId).name,
          label: `${cur}/${tot}`,
          amt,
          remainingCount,
          remainingAmt
        };
      })
      .sort((a, b) => b.remainingAmt - a.remainingAmt);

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

    const fixedMonthly = (state.recurring || [])
      .filter((r) => r.active !== false && r.type === 'expense')
      .reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const monthsCovered = fixedMonthly > 0 ? (totalSaved / fixedMonthly) : 0;

    // Key health indicators
    const commitPct = totals.income > 0 ? Math.round((totals.expense / totals.income) * 100) : (totals.expense > 0 ? 100 : 0);
    const savingsRate = totals.income > 0 ? Math.round(((totals.income - totals.expense) / totals.income) * 100) : 0;
    const expDiff = Math.round((totals.expense - prevTotals.expense) * 100) / 100;
    const balDiff = Math.round((totals.projectedBalance - prevTotals.projectedBalance) * 100) / 100;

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
      const open = txs.filter((t) => t.type === 'expense' && !t.paid).reduce((s, t) => s + (Number(t.amount) || 0), 0);
      const future = (acc.kind === 'credit' || acc.kind === 'loan')
        ? state.transactions.filter((t) => t.accountId === acc.id && t.type === 'expense' && t.date && t.date.slice(0, 7) >= state.currentMonth).reduce((s, t) => s + (Number(t.amount) || 0), 0)
        : 0;
      return { acc, inc, exp, open, future };
    });

    return {
      totals, prevTotals, prevMonthShort, monthLabel, monthLabelCap, today, userName, userEmail,
      findCat, findAcc, monthTxs, pendingExpenses, installmentItems, sortedCats, budgetEntries,
      investments, totalSaved, totalTarget, fixedMonthly, monthsCovered,
      commitPct, savingsRate, expDiff, balDiff,
      summaries, greenMonths, redMonths, chartMonths, accountsData
    };
  }

  /* ======================================================================
     3. Build Executive Private-Bank Vector PDF Blob
     ====================================================================== */
  function buildPdfBlob(state) {
    const d = collectReportData(state);
    const doc = createPdfDoc({
      subtitle: `Relatório Executivo  -  ${d.monthLabelCap}`,
      userName: d.userName,
      userEmail: d.userEmail,
      today: d.today
    });
    const { ML, CW } = doc;

    // Full Executive Navy Header on Page 1 (and automatically on every subsequent page!)
    doc.drawFullHeader();
    doc.setY(104);

    // 1. Clean Executive Summary Band (Saldo Hero + 5 hairline columns)
    doc.sectionTitle(`1. Visão Geral de ${d.monthLabelCap}`);
    const sumY = doc.getY();
    doc.rect(ML, sumY, CW, 42, '#0B2A4A', null);
    doc.rect(ML, sumY, 3, 42, '#D4A843', null);
    doc.text('SALDO NA CONTA', ML + 14, sumY + 15, 6.8, '#E2B857', true, 'left');
    doc.text(FinApp.formatBRL(d.totals.availableBalance), ML + 14, sumY + 32, 16, '#FFFFFF', true, 'left');
    doc.text(
      `Salário ${FinApp.formatBRL(d.totals.salary)}   |   Extra ${FinApp.formatBRL(d.totals.extras)}   |   Patrimônio ${FinApp.formatBRL(d.totalSaved)}`,
      ML + CW - 14, sumY + 25, 7.6, '#CBD5E1', false, 'right', 290
    );

    const kpiY = sumY + 46;
    const cols5 = [
      { label: 'ENTRADAS', val: FinApp.formatBRL(d.totals.income), color: '#047857' },
      { label: 'PAGO', val: FinApp.formatBRL(d.totals.paidExpense), color: '#B91C1C' },
      { label: 'EM ABERTO', val: FinApp.formatBRL(d.totals.pendingExpense), color: '#B45309' },
      { label: 'TOTAL DO MÊS', val: FinApp.formatBRL(d.totals.expense), color: '#0B2A4A' },
      { label: 'PREVISÃO FINAL', val: FinApp.formatBRL(d.totals.projectedBalance, true), color: d.totals.projectedBalance >= 0 ? '#047857' : '#B91C1C' }
    ];
    const cw5 = CW / 5;
    doc.rect(ML, kpiY, CW, 36, '#FAFBFD', '#E5EAF2', 0.6);
    cols5.forEach((k, idx) => {
      const x = ML + idx * cw5;
      if (idx > 0) doc.line(x, kpiY + 8, x, kpiY + 28, '#E2E8F0', 0.6);
      doc.text(k.label, x + 9, kpiY + 13, 6.1, '#64748B', true, 'left', cw5 - 16);
      doc.text(k.val, x + 9, kpiY + 27, 9.8, k.color, true, 'left', cw5 - 14);
    });
    doc.setY(kpiY + 46);

    // 2. Indicadores-Chave & Comparativo com mês anterior
    let secNum = 2;
    doc.sectionTitle(`${secNum++}. Indicadores e Comparativo`, `Base: ${d.prevMonthShort}`);
    const indY = doc.getY();
    const indW = (CW - 18) / 4;
    const indH = 42;
    const indItems = [
      {
        label: 'COMPROMETIMENTO',
        val: `${d.commitPct}%`,
        sub: d.commitPct <= 70 ? 'Saudável' : d.commitPct <= 95 ? 'Atenção' : 'Acima da renda',
        vc: d.commitPct <= 70 ? '#047857' : d.commitPct <= 95 ? '#B45309' : '#B91C1C'
      },
      {
        label: 'RESULTADO / RENDA',
        val: `${d.savingsRate >= 0 ? '+' : ''}${d.savingsRate}%`,
        sub: d.savingsRate >= 20 ? 'Excelente sobra' : d.savingsRate >= 0 ? 'No azul' : 'Déficit mensal',
        vc: d.savingsRate >= 0 ? '#047857' : '#B91C1C'
      },
      {
        label: 'COBERTURA RESERVA',
        val: d.fixedMonthly > 0 ? `${d.monthsCovered.toFixed(1).replace('.', ',')} meses` : '-',
        sub: d.fixedMonthly > 0 ? `Fixos ${FinApp.formatBRL(d.fixedMonthly)}/mês` : 'Cadastre gastos fixos',
        vc: '#0B2A4A'
      },
      {
        label: `GASTOS VS ${d.prevMonthShort.toUpperCase()}`,
        val: d.prevTotals.count > 0 ? `${d.expDiff > 0 ? '+' : ''}${FinApp.formatBRL(d.expDiff)}` : '-',
        sub: d.prevTotals.count > 0 ? (d.expDiff <= 0 ? 'Reduziu gastos' : 'Aumentou gastos') : 'Sem histórico anterior',
        vc: d.prevTotals.count === 0 ? '#64748B' : (d.expDiff <= 0 ? '#047857' : '#B91C1C')
      }
    ];
    indItems.forEach((it, i) => {
      const x = ML + i * (indW + 6);
      doc.rect(x, indY, indW, indH, '#FFFFFF', '#E5EAF2', 0.6);
      doc.text(it.label, x + 8, indY + 12, 5.9, '#64748B', true, 'left', indW - 14);
      doc.text(it.val, x + 8, indY + 26, 10.6, it.vc, true, 'left', indW - 14);
      doc.text(it.sub, x + 8, indY + 36, 6.4, '#64748B', false, 'left', indW - 14);
    });
    doc.addY(indH + 10);

    // 3. Contas em aberto (a pagar)
    if (d.pendingExpenses.length) {
      doc.sectionTitle(`${secNum++}. Contas em Aberto (A Pagar)`, `${d.pendingExpenses.length} ${d.pendingExpenses.length === 1 ? 'pendente' : 'pendentes'}`);
      doc.drawTable(
        [
          { label: 'Data', w: 58, align: 'left' },
          { label: 'Descrição', w: 190, align: 'left' },
          { label: 'Categoria', w: 100, align: 'left' },
          { label: 'Conta / Pagto', w: 94, align: 'left' },
          { label: 'Valor', w: CW - 442, align: 'right' }
        ],
        d.pendingExpenses.map((tx) => {
          const cat = d.findCat(tx.categoryId);
          const acc = d.findAcc(tx.accountId);
          const inst = tx.installmentTotal > 1 ? ` (${tx.installmentNumber}/${tx.installmentTotal})` : '';
          return [
            FinApp.formatDateBR(tx.date),
            { text: (tx.description || cat.name) + inst, bold: true },
            cat.name,
            acc.name,
            { text: FinApp.formatBRL(tx.amount), bold: true, color: '#B45309' }
          ];
        }),
        {
          rowH: 16.5,
          fontSize: 7.5,
          footerRow: ['', 'TOTAL EM ABERTO', '', '', { text: FinApp.formatBRL(d.totals.pendingExpense), color: '#B45309' }]
        }
      );
    }

    // 4. Compras parceladas ativas
    if (d.installmentItems.length) {
      const totalRem = d.installmentItems.reduce((s, x) => s + x.remainingAmt, 0);
      const totalMon = d.installmentItems.reduce((s, x) => s + x.amt, 0);
      doc.sectionTitle(`${secNum++}. Parcelamentos Ativos`, `${d.installmentItems.length} ${d.installmentItems.length === 1 ? 'compra' : 'compras'}`);
      doc.drawTable(
        [
          { label: 'Compra', w: 185, align: 'left' },
          { label: 'Cartão / Conta', w: 105, align: 'left' },
          { label: 'Parcela', w: 54, align: 'center' },
          { label: 'Valor/mês', w: 84, align: 'right' },
          { label: 'Restante', w: CW - 428, align: 'right' }
        ],
        d.installmentItems.map((it) => [
          { text: it.name, bold: true },
          it.acc,
          { text: it.label, bold: true, color: '#0B2A4A' },
          FinApp.formatBRL(it.amt),
          { text: FinApp.formatBRL(it.remainingAmt), bold: true, color: '#B91C1C' }
        ]),
        {
          rowH: 16.5,
          fontSize: 7.5,
          footerRow: ['TOTAL PARCELADO', '', '', FinApp.formatBRL(totalMon), { text: FinApp.formatBRL(totalRem), color: '#B91C1C' }]
        }
      );
    }

    // 5. Reserva, objetivos e patrimônio (com barras de progresso!)
    doc.sectionTitle(`${secNum++}. Reserva, Objetivos e Patrimônio`, `Acumulado: ${FinApp.formatBRL(d.totalSaved)}`);
    if (d.investments.length) {
      doc.drawTable(
        [
          { label: 'Objetivo / Investimento', w: 170, align: 'left' },
          { label: 'Progresso', w: 106, align: 'center' },
          { label: 'Atual', w: 82, align: 'right' },
          { label: 'Meta', w: 82, align: 'right' },
          { label: '%', w: CW - 440, align: 'right' }
        ],
        d.investments.map((inv) => {
          const cur = Number(inv.currentAmount) || 0;
          const tgt = Number(inv.targetAmount) || 0;
          const pct = tgt > 0 ? Math.min(100, Math.round((cur / tgt) * 100)) : 100;
          return [
            { text: inv.name, bold: true },
            { type: 'bar', pct, color: pct >= 100 ? '#059669' : '#C99700' },
            { text: FinApp.formatBRL(cur), color: '#047857', bold: true },
            tgt > 0 ? FinApp.formatBRL(tgt) : 'Livre',
            tgt > 0 ? { text: `${pct}%`, bold: true, color: '#0B2A4A' } : '-'
          ];
        }),
        {
          rowH: 18,
          fontSize: 7.8,
          footerRow: [
            'TOTAL PATRIMÔNIO', '',
            { text: FinApp.formatBRL(d.totalSaved), color: '#047857' },
            d.totalTarget > 0 ? FinApp.formatBRL(d.totalTarget) : '-',
            d.totalTarget > 0 ? `${Math.min(100, Math.round((d.totalSaved / d.totalTarget) * 100))}%` : '-'
          ]
        }
      );
    } else {
      doc.text('Nenhum objetivo cadastrado.', ML + 4, doc.getY() + 6, 7.8, '#64748B', false, 'left');
      doc.addY(16);
    }

    // 6. Orçamento mensal (com barras de progresso!)
    if (d.budgetEntries.length) {
      doc.sectionTitle(`${secNum++}. Orçamento Mensal`);
      doc.drawTable(
        [
          { label: 'Categoria', w: 170, align: 'left' },
          { label: 'Uso', w: 106, align: 'center' },
          { label: 'Gasto', w: 82, align: 'right' },
          { label: 'Limite', w: 82, align: 'right' },
          { label: '%', w: CW - 440, align: 'right' }
        ],
        d.budgetEntries.map((b) => {
          const pct = Math.round((b.spent / b.limit) * 100);
          const col = pct >= 100 ? '#B91C1C' : pct >= 80 ? '#B45309' : '#059669';
          return [
            { text: b.cat.name, bold: true },
            { type: 'bar', pct: Math.min(100, pct), color: col },
            FinApp.formatBRL(b.spent),
            FinApp.formatBRL(b.limit),
            { text: `${pct}%`, bold: true, color: col }
          ];
        }),
        { rowH: 17.5, fontSize: 7.7 }
      );
    }

    // 7. Contas, cartões e empréstimos
    doc.sectionTitle(`${secNum++}. Contas, Cartões e Empréstimos`, null, d.accountsData.length <= 5 ? (76 + d.accountsData.length * 18) : 84);
    doc.drawTable(
      [
        { label: 'Instituição / Conta', w: 179, align: 'left' },
        { label: 'Entrou', w: 84, align: 'right' },
        { label: 'Saiu (mês)', w: 84, align: 'right' },
        { label: 'Em aberto', w: 84, align: 'right' },
        { label: 'Total a vencer', w: CW - 431, align: 'right' }
      ],
      d.accountsData.map((a) => [
        { text: a.acc.name, bold: true },
        { text: FinApp.formatBRL(a.inc), color: '#047857' },
        { text: FinApp.formatBRL(a.exp), color: '#B91C1C' },
        a.open > 0 ? { text: FinApp.formatBRL(a.open), color: '#B45309' } : '-',
        a.future > 0 ? { text: FinApp.formatBRL(a.future), bold: true } : '-'
      ]),
      { rowH: 17.5, fontSize: 7.7 }
    );

    // 8. Evolução mensal + gráfico vetorial com grade limpa
    doc.sectionTitle(
      `${secNum++}. Evolução Mensal (Verde x Vermelho)`,
      `${d.greenMonths} no verde  |  ${d.redMonths} no vermelho`
    );
    const chartH = 128;
    doc.ensureSpace(chartH + 24);
    const chartY = doc.getY();
    doc.rect(ML, chartY, CW, chartH, '#FFFFFF', '#E5EAF2', 0.6);

    const padL = 42;
    const padR = 18;
    const plotTop = chartY + 18;
    const plotH = 68;
    const baseY = plotTop + plotH;
    const maxVal = Math.max(100, ...d.chartMonths.flatMap((m) => [m.income, m.expense]));

    // Subtle horizontal gridlines + Y labels
    [0, 0.5, 1].forEach((f) => {
      const gy = baseY - f * plotH;
      doc.line(ML + padL, gy, ML + CW - padR, gy, f === 0 ? '#CBD5E1' : '#EDF1F6', f === 0 ? 0.8 : 0.5, f > 0);
      doc.text(fmtCompactVal(maxVal * f), ML + padL - 6, gy + 2.5, 6.4, '#94A3B8', false, 'right');
    });

    const slotW = (CW - padL - padR) / Math.max(1, d.chartMonths.length);
    const barW = Math.min(18, slotW * 0.25);

    d.chartMonths.forEach((m, i) => {
      const cx = ML + padL + slotW * i + slotW / 2;
      const hIn = m.income > 0 ? Math.max(3, (m.income / maxVal) * plotH) : 1.5;
      const hOut = m.expense > 0 ? Math.max(3, (m.expense / maxVal) * plotH) : 1.5;
      doc.rect(cx - barW - 2, baseY - hIn, barW, hIn, '#0D7A5B', null);
      doc.rect(cx + 2, baseY - hOut, barW, hOut, '#C93A3A', null);
      const stCol = m.count === 0 ? '#94A3B8' : m.projectedBalance > 0 ? '#047857' : m.projectedBalance < 0 ? '#B91C1C' : '#64748B';
      const stTxt = m.count === 0 ? '-' : m.projectedBalance > 0 ? 'Verde' : m.projectedBalance < 0 ? 'Vermelho' : 'Zerado';
      doc.text(FinApp.formatMonthShortYear(m.monthKey), cx, baseY + 12, 7.2, '#0B2A4A', true, 'center');
      doc.text(stTxt, cx, baseY + 21, 6.3, stCol, true, 'center');
    });

    doc.rect(ML + CW / 2 - 60, chartY + chartH - 13, 6.5, 6.5, '#0D7A5B', null);
    doc.text('Entradas', ML + CW / 2 - 50, chartY + chartH - 7, 6.9, '#475569', true, 'left');
    doc.rect(ML + CW / 2 + 10, chartY + chartH - 13, 6.5, 6.5, '#C93A3A', null);
    doc.text('Saídas', ML + CW / 2 + 20, chartY + chartH - 7, 6.9, '#475569', true, 'left');
    doc.addY(chartH + 10);

    doc.drawTable(
      [
        { label: 'Mês', w: 158, align: 'left' },
        { label: 'Entradas', w: 90, align: 'right' },
        { label: 'Saídas', w: 90, align: 'right' },
        { label: 'Resultado', w: 96, align: 'right' },
        { label: 'Situação', w: CW - 434, align: 'center' }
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
      { rowH: 16, fontSize: 7.5 }
    );

    // 9. Gastos por categoria (com barras horizontais!)
    if (d.sortedCats.length) {
      doc.sectionTitle(`${secNum++}. Gastos por Categoria`, `Total: ${FinApp.formatBRL(d.totals.expense)}`);
      doc.drawTable(
        [
          { label: 'Categoria', w: 190, align: 'left' },
          { label: 'Participação', w: 160, align: 'center' },
          { label: 'Valor', w: 105, align: 'right' },
          { label: '%', w: CW - 455, align: 'right' }
        ],
        d.sortedCats.map(([cid, val]) => {
          const pct = d.totals.expense > 0 ? Math.round((val / d.totals.expense) * 100) : 0;
          return [
            { text: d.findCat(cid).name, bold: true },
            { type: 'bar', pct, color: '#0B2A4A' },
            FinApp.formatBRL(val),
            { text: `${pct}%`, bold: true, color: '#0B2A4A' }
          ];
        }),
        { rowH: 16.5, fontSize: 7.6 }
      );
    }

    // 10. Extrato completo do mês (com linha de fechamento!)
    doc.sectionTitle(`${secNum++}. Extrato Completo de ${d.monthLabelCap}`, `${d.monthTxs.length} ${d.monthTxs.length === 1 ? 'lançamento' : 'lançamentos'}`);
    if (d.monthTxs.length) {
      doc.drawTable(
        [
          { label: 'Data', w: 52, align: 'left' },
          { label: 'Descrição', w: 150, align: 'left' },
          { label: 'Categoria', w: 80, align: 'left' },
          { label: 'Pagto / Conta', w: 104, align: 'left' },
          { label: 'Status', w: 56, align: 'center' },
          { label: 'Valor', w: CW - 442, align: 'right' }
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
        {
          rowH: 15.5,
          fontSize: 6.9,
          footerRow: [
            '', 'RESULTADO DO PERÍODO', '', '',
            { text: d.totals.projectedBalance >= 0 ? 'Verde' : 'Vermelho', color: d.totals.projectedBalance >= 0 ? '#047857' : '#B91C1C' },
            { text: FinApp.formatBRL(d.totals.projectedBalance, true), color: d.totals.projectedBalance >= 0 ? '#047857' : '#B91C1C' }
          ]
        }
      );
    } else {
      doc.text('Nenhum lançamento registrado neste mês.', ML + 4, doc.getY() + 6, 7.8, '#64748B', false, 'left');
    }

    return doc.finalize(`JR Finance  -  Relatório Executivo emitido em ${d.today}  -  Documento confidencial`);
  }

  /* ======================================================================
     4. Upgraded HTML Print View (clean private-bank dossier)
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
      const statusCol = m.count === 0 ? '#CBD5E1' : (m.projectedBalance > 0 ? '#0D7A5B' : m.projectedBalance < 0 ? '#C93A3A' : '#64748B');
      const statusTxt = m.count === 0 ? '—' : (m.projectedBalance > 0 ? 'Verde' : m.projectedBalance < 0 ? 'Vermelho' : 'Zerado');
      return `
        <rect x="${cx - barW - 2}" y="${padT + plotH - hIn}" width="${barW}" height="${hIn}" rx="3" fill="#0D7A5B"/>
        <rect x="${cx + 2}" y="${padT + plotH - hOut}" width="${barW}" height="${hOut}" rx="3" fill="#C93A3A"/>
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
            <div><div class="pr-title">Relatório Executivo</div><div class="pr-sub">Referência: <strong style="text-transform:capitalize">${esc(d.monthLabel)}</strong></div></div>
          </div>
          <div class="pr-meta">${d.userName ? `<div><strong>${esc(d.userName)}</strong></div>` : ''}${d.userEmail ? `<div class="pr-muted">${esc(d.userEmail)}</div>` : ''}<div class="pr-muted">Emitido em ${d.today}</div></div>
        </header>
        <section class="pr-section">
          <h2>1. Visão Geral de ${esc(d.monthLabel)}</h2>
          <div class="pr-kpi-grid">
            <div class="pr-kpi navy"><span>Saldo na conta</span><strong>${FinApp.formatBRL(d.totals.availableBalance)}</strong></div>
            <div class="pr-kpi"><span>Entradas</span><strong class="pr-green">${FinApp.formatBRL(d.totals.income)}</strong></div>
            <div class="pr-kpi"><span>Pago</span><strong class="pr-red">${FinApp.formatBRL(d.totals.paidExpense)}</strong></div>
            <div class="pr-kpi"><span>Em aberto</span><strong>${FinApp.formatBRL(d.totals.pendingExpense)}</strong></div>
            <div class="pr-kpi"><span>Total do mês</span><strong>${FinApp.formatBRL(d.totals.expense)}</strong></div>
            <div class="pr-kpi"><span>Previsão final</span><strong class="${d.totals.projectedBalance >= 0 ? 'pr-green' : 'pr-red'}">${FinApp.formatBRL(d.totals.projectedBalance, true)}</strong></div>
          </div>
        </section>
        <section class="pr-section">
          <h2>2. Evolução Mensal (Verde × Vermelho)</h2>
          <p class="pr-note"><span class="pr-pill ok">${d.greenMonths} ${d.greenMonths === 1 ? 'mês no verde' : 'meses no verde'}</span> &nbsp; <span class="pr-pill red">${d.redMonths} ${d.redMonths === 1 ? 'mês no vermelho' : 'meses no vermelho'}</span></p>
          <div class="pr-chart-box">${buildBarChartSvg(d.chartMonths)}</div>
        </section>
        <section class="pr-section">
          <h2>3. Extrato Completo de ${esc(d.monthLabel)} (${d.monthTxs.length} lançamentos)</h2>
          <table class="pr-table pr-table-sm"><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Pagamento / Conta</th><th>Status</th><th class="pr-num">Valor</th></tr></thead><tbody>${txRows}</tbody></table>
        </section>
        <footer class="pr-footer">JR Finance · Relatório Executivo emitido em ${d.today}</footer>
      </div>
    `;
  }

  /* ======================================================================
     5. Public exportPDF(state, uiHelpers)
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

      const printRoot = document.getElementById('print-report-root');
      if (printRoot) printRoot.innerHTML = buildReportHtml(state);

      if (openModal) {
        const html = `
          <div class="form-stack">
            <div style="text-align:center;padding:8px 0 4px">
              <div style="display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;border-radius:14px;background:#0B2A4A;color:#F2D680;border:1px solid rgba(226,184,87,0.45);margin-bottom:8px;font-weight:800;font-size:0.82rem;letter-spacing:0.06em">PDF</div>
              <h3 style="margin:0 0 4px;font-size:1rem;color:#0B2A4A">Relatório Executivo gerado!</h3>
              <p class="small-note" style="margin:0">
                <strong>${esc(filename)}</strong> (${sizeKb} KB)<br>
                Visão Geral, Indicadores, Contas em Aberto, Parcelamentos, Reserva com barras, Gráfico Verde×Vermelho e Extrato completo.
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

      showToast(`Relatório Executivo PDF pronto (${sizeKb} KB)!`);
    } catch (err) {
      console.error('Erro ao gerar PDF:', err);
      showToast('Não foi possível gerar o PDF. Tente novamente.');
    }
  }

  FinApp.report = { exportPDF, buildPdfBlob, buildReportHtml };
})();
