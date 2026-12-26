(function () {
  const FinApp = (window.FinApp = window.FinApp || {});
  const esc = FinApp.escapeHtml;
  const toAmt = (v) => (FinApp.toAmount ? FinApp.toAmount(v) : (Number(v) || 0));

  // Official JR Finance monograms embedded directly as JPEG XObjects (100% offline, pixel-exact!)
  const PDF_HDR_JPEG_B64 = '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';
  const PDF_HDR_W = 260, PDF_HDR_H = 192;
  const PDF_FTR_JPEG_B64 = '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';
  const PDF_FTR_W = 220, PDF_FTR_H = 160;

  /* ======================================================================
     1. Pure-JS PDF-1.4 Vector Engine (Offline, Multi-page A4, WinAnsi)
        Executive Private-Bank aesthetic: airy margins, fine hairlines,
        vector JR monogram, running headers, progress bars & charts.
     ====================================================================== */
  function toWinAnsi(str) {
    const clean = String(str == null ? '' : str)
      .normalize('NFC')
      .replace(/[\u00A0\u202F]/g, ' ')
      .replace(/[\u2013\u2014]/g, '-')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2022\u00B7]/g, '-')
      .replace(/\u00D7/g, 'x')
      .replace(/[\u2197\u2191]/g, '+')
      .replace(/[\u2199\u2193]/g, '-')
      .replace(/\u2026/g, '...')
      .replace(/\r?\n/g, ' ')
      .replace(/[\uD800-\uDFFF]/g, '');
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

    // Place official JR monogram image in the PDF header
    function drawJRMark(x, topY, w, h) {
      const iw = w || 34;
      const ih = h || (iw * (PDF_HDR_H / PDF_HDR_W));
      const by = H - topY - ih;
      cmds.push(`q ${iw.toFixed(2)} 0 0 ${ih.toFixed(2)} ${x.toFixed(2)} ${by.toFixed(2)} cm /ImHdr Do Q`);
    }

    function drawFullHeader() {
      const h = headerInfo || {};
      rect(ML, 28, CW, 64, '#0B2A4A', null);
      rect(ML, 90, CW, 2.2, '#D4A843', null);
      drawJRMark(ML + 14, 46, 36, 26.6);
      text('JR FINANCE', ML + 60, 56, 14.5, '#FFFFFF', true, 'left');
      text(h.subtitle || 'Relatório Executivo', ML + 60, 72, 8.6, '#DCE6F2', false, 'left');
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
        const fw = 22;
        const fh = fw * (PDF_FTR_H / PDF_FTR_W);
        const fx = (W - fw) / 2;
        const fy = 12;
        const foot = [
          'q',
          `${hexRgb('#E6ECF2')} RG 0.5 w`,
          `${ML.toFixed(2)} 34 m ${(ML + CW).toFixed(2)} 34 l S`,
          'Q',
          `q ${fw.toFixed(2)} 0 0 ${fh.toFixed(2)} ${fx.toFixed(2)} ${fy.toFixed(2)} cm /ImFtr Do Q`
        ].join('\n');
        return content + '\n' + foot;
      });

      const objects = [];
      const addObj = (body) => {
        objects.push(body);
        return objects.length;
      };

      const hdrBytes = atob(PDF_HDR_JPEG_B64);
      const ftrBytes = atob(PDF_FTR_JPEG_B64);
      const imHdrId = addObj(
        `<< /Type /XObject /Subtype /Image /Width ${PDF_HDR_W} /Height ${PDF_HDR_H} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${hdrBytes.length} >>\nstream\n${hdrBytes}\nendstream`
      );
      const imFtrId = addObj(
        `<< /Type /XObject /Subtype /Image /Width ${PDF_FTR_W} /Height ${PDF_FTR_H} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${ftrBytes.length} >>\nstream\n${ftrBytes}\nendstream`
      );

      const fontRegular = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
      const fontBold = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
      const pagesId = objects.length + 1;
      objects.push('');

      const pageIds = [];
      for (const streamStr of rendered) {
        const contentId = addObj(`<< /Length ${streamStr.length} >>\nstream\n${streamStr}\nendstream`);
        const pageId = addObj(
          `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${W.toFixed(2)} ${H.toFixed(2)}] ` +
          `/Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R >> /XObject << /ImHdr ${imHdrId} 0 R /ImFtr ${imFtrId} 0 R >> >> /Contents ${contentId} 0 R >>`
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

    // Active installments in current month + real remaining total from unpaid items in each group
    const groupSibs = new Map();
    for (const tx of state.transactions) {
      if (tx.type !== 'expense' || !tx.installmentGroupId) continue;
      if (!groupSibs.has(tx.installmentGroupId)) groupSibs.set(tx.installmentGroupId, []);
      groupSibs.get(tx.installmentGroupId).push(tx);
    }

    const installmentItems = monthTxs
      .filter((t) => t.type === 'expense' && Number(t.installmentTotal) > 1)
      .map((t) => {
        const cur = Number(t.installmentNumber) || 1;
        const tot = Number(t.installmentTotal) || 1;
        const amt = toAmt(t.amount);
        const sibs = t.installmentGroupId ? groupSibs.get(t.installmentGroupId) : null;
        let remainingCount;
        let remainingAmt;
        if (sibs && sibs.length) {
          const unpaidSibs = sibs.filter((s) => !s.paid);
          remainingCount = unpaidSibs.length;
          remainingAmt = Math.round(unpaidSibs.reduce((sum, s) => sum + toAmt(s.amount), 0) * 100) / 100;
        } else {
          remainingCount = Math.max(0, tot - cur + (t.paid ? 0 : 1));
          remainingAmt = Math.round(remainingCount * amt * 100) / 100;
        }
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
      expByCat.set(tx.categoryId, (expByCat.get(tx.categoryId) || 0) + toAmt(tx.amount));
    }
    const sortedCats = Array.from(expByCat.entries()).sort((a, b) => b[1] - a[1]);

    const limits = state.budgets || {};
    const budgetEntries = Object.entries(limits)
      .filter(([, lim]) => toAmt(lim) > 0)
      .map(([catId, lim]) => ({
        cat: findCat(catId),
        limit: toAmt(lim),
        spent: expByCat.get(catId) || 0
      }))
      .sort((a, b) => (b.spent / b.limit) - (a.spent / a.limit));

    const investments = state.investments || [];
    const totalSaved = investments.reduce((s, i) => s + toAmt(i.currentAmount), 0);
    const totalTarget = investments.reduce((s, i) => s + toAmt(i.targetAmount), 0);

    const fixedMonthly = (state.recurring || [])
      .filter((r) => r.active !== false && r.type === 'expense')
      .reduce((s, r) => s + toAmt(r.amount), 0);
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
    const pastOrCurrent = summaries.filter((s) => s.monthKey <= base);
    const greenMonths = pastOrCurrent.filter((s) => s.count > 0 && s.projectedBalance > 0).length;
    const redMonths = pastOrCurrent.filter((s) => s.count > 0 && s.projectedBalance < 0).length;
    const chartMonths = pastOrCurrent.slice(0, 6).reverse();

    const accountsData = state.accounts.map((acc) => {
      const txs = monthTxs.filter((t) => t.accountId === acc.id);
      const inc = txs.filter((t) => t.type === 'income').reduce((s, t) => s + toAmt(t.amount), 0);
      const exp = txs.filter((t) => t.type === 'expense').reduce((s, t) => s + toAmt(t.amount), 0);
      const open = txs.filter((t) => t.type === 'expense' && !t.paid).reduce((s, t) => s + toAmt(t.amount), 0);
      const future = (acc.kind === 'credit' || acc.kind === 'loan')
        ? FinApp.ui.calcAccountOpenDebt(state.transactions, acc)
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
          const cur = toAmt(inv.currentAmount);
          const tgt = toAmt(inv.targetAmount);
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
            <div><div class="pr-title">Relatório Executivo</div><div class="pr-sub">Referência: <strong>${esc(d.monthLabelCap)}</strong></div></div>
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
