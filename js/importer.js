(function () {
  const FinApp = (window.FinApp = window.FinApp || {});

  const PDFJS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  const PDFJS_INTEGRITY = 'sha512-q+4liFwdPC/bNdhUpZx6aXDx/h77yEQtn4I1slHydcbZK34nLaR3cAeYSJshoxIOq3mjEf7xJE8YWIUHMn+oCQ==';
  const PDFJS_WORKER_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  let pdfJsPromise = null;

  function normalizeText(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  function isValidYMD(y, m, d) {
    const yy = Number(y), mm = Number(m), dd = Number(d);
    if (!Number.isInteger(yy) || !Number.isInteger(mm) || !Number.isInteger(dd)) return false;
    if (yy < 1990 || yy > 2100 || mm < 1 || mm > 12 || dd < 1 || dd > 31) return false;
    const dt = new Date(yy, mm - 1, dd);
    return dt.getFullYear() === yy && dt.getMonth() === mm - 1 && dt.getDate() === dd;
  }

  const PT_MONTH_MAP = {
    jan: 1, janeiro: 1,
    fev: 2, fevereiro: 2,
    mar: 3, marco: 3,
    abr: 4, abril: 4,
    mai: 5, maio: 5,
    jun: 6, junho: 6,
    jul: 7, julho: 7,
    ago: 8, agosto: 8,
    set: 9, setembro: 9,
    out: 10, outubro: 10,
    nov: 11, novembro: 11,
    dez: 12, dezembro: 12
  };

  function inferYearForMonthDay(mm, dd, refYear, refMonth) {
    const mNum = Number(mm);
    const dNum = Number(dd);
    if (refYear) {
      let y = Number(refYear);
      const rm = Number(refMonth);
      if (Number.isInteger(rm) && rm >= 1 && rm <= 12) {
        if (mNum - rm > 1) y -= 1;
        else if (rm - mNum > 10) y += 1;
      }
      if (isValidYMD(y, mNum, dNum)) return y;
      if (isValidYMD(y - 1, mNum, dNum)) return y - 1;
      return y;
    }
    const now = new Date();
    let y = now.getFullYear();
    if (!isValidYMD(y, mNum, dNum)) {
      if (isValidYMD(y - 1, mNum, dNum)) return y - 1;
      return y;
    }
    const candidate = new Date(y, mNum - 1, dNum);
    const limitFuture = new Date(now.getFullYear(), now.getMonth() + 1, now.getDate());
    if (candidate > limitFuture && isValidYMD(y - 1, mNum, dNum)) {
      y -= 1;
    }
    return y;
  }

  function extractStructuredRefFromLine(rawLine) {
    const norm = normalizeText(rawLine);
    if (!norm) return null;

    // 1) Full BR date(s) DD/MM/YYYY or DD-MM-YYYY (pick last date on line so ranges like 05/12/2025 a 04/01/2026 use the closing month)
    const fullDates = Array.from(norm.matchAll(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](20\d{2})\b/g));
    for (let i = fullDates.length - 1; i >= 0; i--) {
      const m = fullDates[i];
      const dd = Number(m[1]), mm = Number(m[2]), yy = Number(m[3]);
      if (isValidYMD(yy, mm, dd)) return { refYear: yy, refMonth: mm };
    }

    // 2) Portuguese month name/abbr + year (e.g., "JANEIRO/2026", "10 DE JAN DE 2026", "DEZ 2025")
    const monthNameRe = /\b(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\b(?:\s+de|\s*[\/\-])?\s*(20\d{2})\b/g;
    const namedMatches = Array.from(norm.matchAll(monthNameRe));
    if (namedMatches.length) {
      const last = namedMatches[namedMatches.length - 1];
      const mm = PT_MONTH_MAP[last[1]];
      const yy = Number(last[2]);
      if (mm && yy >= 2000 && yy <= 2099) return { refYear: yy, refMonth: mm };
    }

    // 3) Numeric MM/YYYY or MM-YYYY (not part of DD/MM/YYYY)
    const mmYyyyRe = /(?:^|[^0-9\/\-])(\d{1,2})[\/\-](20\d{2})\b/g;
    const myMatches = Array.from(norm.matchAll(mmYyyyRe));
    for (let i = myMatches.length - 1; i >= 0; i--) {
      const m = myMatches[i];
      const mm = Number(m[1]), yy = Number(m[2]);
      if (mm >= 1 && mm <= 12 && yy >= 2000 && yy <= 2099) return { refYear: yy, refMonth: mm };
    }

    return null;
  }

  function detectPdfReferenceDate(headerLines) {
    const keywordRe = /\b(vencimento|fatura|fechamento|emissao|periodo|extrato|referencia|competencia|mes|data)\b/;
    let fallbackYearOnly = null;

    // Pass 1: prioritize lines with explicit invoice/statement date keywords
    for (const line of headerLines) {
      const norm = normalizeText(line);
      if (!keywordRe.test(norm)) continue;
      const found = extractStructuredRefFromLine(line);
      if (found) return found;
      if (!fallbackYearOnly) {
        const ym = norm.match(/\b(20\d{2})\b/);
        if (ym) fallbackYearOnly = Number(ym[1]);
      }
    }

    // Pass 2: accept structured date/month+year on any header line (avoids street numbers like "Av. Paulista, 2026")
    for (const line of headerLines) {
      const found = extractStructuredRefFromLine(line);
      if (found) return found;
    }

    return { refYear: fallbackYearOnly, refMonth: null };
  }

  function parseDateAny(raw, refYear, refMonth) {
    const s = String(raw || '').trim();
    if (!s) return null;
    // OFX YYYYMMDD...
    let m = s.match(/^(\d{4})(\d{2})(\d{2})/);
    if (m && isValidYMD(m[1], m[2], m[3])) return `${m[1]}-${m[2]}-${m[3]}`;
    // ISO YYYY-MM-DD
    m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m && isValidYMD(m[1], m[2], m[3])) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    // BR DD/MM/YYYY or DD/MM/YY or DD-MM-YYYY
    m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
    if (m) {
      let y = m[3];
      if (y.length === 2) y = (Number(y) > 50 ? '19' : '20') + y;
      if (isValidYMD(y, m[2], m[1])) return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    }
    // DD/MM (infer reference year cleanly so Dec invoice in Jan doesn't jump +11 months!)
    m = s.match(/^(\d{1,2})[\/\-](\d{1,2})$/);
    if (m) {
      const y = inferYearForMonthDay(m[2], m[1], refYear, refMonth);
      if (isValidYMD(y, m[2], m[1])) return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    }
    // Portuguese month abbr e.g. "12 DEZ" (Nubank PDF)
    const months = { jan: '01', fev: '02', mar: '03', abr: '04', mai: '05', jun: '06', jul: '07', ago: '08', set: '09', out: '10', nov: '11', dez: '12' };
    m = normalizeText(s).match(/^(\d{1,2})\s+(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)/);
    if (m) {
      const y = inferYearForMonthDay(months[m[2]], m[1], refYear, refMonth);
      if (isValidYMD(y, months[m[2]], m[1])) return `${y}-${months[m[2]]}-${m[1].padStart(2, '0')}`;
    }
    return null;
  }

  function parseSignedAmount(raw) {
    let s = String(raw || '').replace(/[\u2212\u2013\u2014]/g, '-').trim();
    if (!s) return NaN;
    let negative = false;
    if (s.includes('(') && s.includes(')')) {
      negative = true;
      s = s.replace(/[()]/g, '');
    }
    // Strip currency prefix & whitespace BEFORE checking leading/trailing sign or D/C debit suffix
    let clean = s.replace(/R\$/gi, '').replace(/\s+/g, '');
    if (/^-/.test(clean) || /-$/.test(clean) || /D$/i.test(clean)) negative = true;
    else if (/^\+/.test(clean) || /C$/i.test(clean)) negative = false;
    clean = clean.replace(/[DCdc]$/g, '').replace(/[+\-]/g, '');
    if (!clean) return NaN;

    if (clean.includes(',') && clean.includes('.')) {
      if (clean.lastIndexOf(',') > clean.lastIndexOf('.')) {
        clean = clean.replace(/\./g, '').replace(',', '.');
      } else {
        clean = clean.replace(/,/g, '');
      }
    } else if (clean.includes(',')) {
      clean = clean.replace(',', '.');
    } else if (/^\d{1,3}(\.\d{3})+$/.test(clean)) {
      clean = clean.replace(/\./g, '');
    }

    const num = Number(clean);
    if (!Number.isFinite(num)) return NaN;
    return Math.round((negative ? -Math.abs(num) : num) * 100) / 100;
  }

  function suggestCategoryId(desc, type, categories) {
    const clean = normalizeText(desc);
    const byId = (id) => categories.find((c) => c.id === id);
    const findName = (re) => categories.find((c) => c.type === type && re.test(normalizeText(c.name)));

    if (type === 'income') {
      if (/salario|folha|holerite|remuneracao|provent/.test(clean) && byId('cat-salario')) return 'cat-salario';
      if (/cashback|estorno|reembolso/.test(clean) && byId('cat-cashback')) return 'cat-cashback';
      if (/resgate/.test(clean) && byId('cat-resgate')) return 'cat-resgate';
      if (byId('cat-extra')) return 'cat-extra';
      return (categories.find((c) => c.type === 'income') || {}).id || '';
    }

    const pairs = [
      [/supermercado|mercado|carrefour|assai|atacadao|pao de acucar|extra|hortifruti|sacolao/, 'cat-mercado'],
      [/ifood|restaurante|lanchonete|padaria|pizzaria|burger|mcdonald|starbucks|cafe|delivery|rappi|aiqfome/, 'cat-delivery'],
      [/uber|99app|99\*|99pop|cabify|estacionamento|pedagio|combustivel|posto|shell|ipiranga|gasolina/, 'cat-transporte'],
      [/enel|cpfl|light|cemig|copel|celesc|coelba|equatorial|energia|eletropaulo/, 'cat-energia'],
      [/sabesp|sanepar|copasa|embasa|cedae|comgas|naturgy|agua|saneamento/, 'cat-agua'],
      [/internet|fibra|banda larga|claro net|oi fibra|vivo fibra/, 'cat-internet'],
      [/vivo|claro|tim|oi |celular|recarga|plano/, 'cat-celular'],
      [/aluguel|condominio|iptu|imobiliaria|moradia/, 'cat-moradia'],
      [/faxin|diarista|servico.*geral|limpeza/, 'cat-faxineira'],
      [/farmacia|drogaria|droga|raia|pague menos|drogasil|medico|clinica|hospital|dentista|laboratorio|consulta/, 'cat-saude'],
      [/netflix|spotify|disney|hbo|globoplay|amazon prime|apple\.com|youtube|google|assinatura/, 'cat-assinaturas'],
      [/emprestimo|mercado credito|financiamento|parcela.*ml/, 'cat-emprestimo'],
      [/academia|smartfit|smart fit|bio ritmo|bluefit|crossfit|pilates/, 'cat-academia'],
      [/perfume|boticario|natura|sephora/, 'cat-perfume'],
      [/salao|beleza|cabelo|manicure|esmalte|estetica/, 'cat-salao'],
      [/cinema|ingresso|teatro|show|lazer|viagem|hotel|airbnb|booking/, 'cat-lazer'],
      [/fatura|pagamento.*cartao/, 'cat-cartao'],
      [/poupanca|reserva|tesouro|cdb|invest/, 'cat-reserva']
    ];
    for (const [re, targetId] of pairs) {
      if (re.test(clean)) {
        if (byId(targetId)) return targetId;
        const matched = findName(re);
        if (matched) return matched.id;
      }
    }
    if (byId('cat-outros-out')) return 'cat-outros-out';
    return (categories.find((c) => c.type === 'expense') || {}).id || '';
  }

  function detectPaymentMethod(desc, account) {
    const clean = normalizeText(desc);
    if (account && account.kind === 'credit') return 'credit';
    if (account && account.kind === 'loan') return 'boleto';
    if (/pix/.test(clean)) return 'pix';
    if (/boleto|titulo/.test(clean)) return 'boleto';
    if (/debito|compra cartao/.test(clean)) return 'debit';
    if (/salario|ted|doc|transf/.test(clean)) return 'transfer';
    return 'pix';
  }

  function splitCsvLine(line, delim) {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delim && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  function parseCSV(text, isCreditInvoice) {
    const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter((l) => l.trim().length > 0);
    if (lines.length < 2) return [];

    // Choose delimiter from first 5 lines
    const sample = lines.slice(0, 5).join('\n');
    const cSemi = (sample.match(/;/g) || []).length;
    const cComma = (sample.match(/,/g) || []).length;
    const cTab = (sample.match(/\t/g) || []).length;
    const delim = cTab > cSemi && cTab > cComma ? '\t' : (cSemi >= cComma ? ';' : ',');

    // Locate header row (some banks like Bradesco have metadata rows before header)
    let headerIdx = -1;
    let dateCol = -1;
    let descCol = -1;
    let valCol = -1;
    let creditCol = -1;
    let debitCol = -1;

    for (let i = 0; i < Math.min(20, lines.length); i++) {
      const cols = splitCsvLine(lines[i], delim).map(normalizeText);
      const dIdx = cols.findIndex((c) => /\b(data|date|dt)\b/.test(c));
      const tIdx = cols.findIndex((c) => /(descri|title|lancamento|historico|estabelec|detalhe|memo|nome)/.test(c));
      const vIdx = cols.findIndex((c) => /(valor|amount|total|quantia|vlr)/.test(c));
      const crIdx = cols.findIndex((c) => /credito/.test(c));
      const dbIdx = cols.findIndex((c) => /debito/.test(c));
      if (dIdx >= 0 && (vIdx >= 0 || (crIdx >= 0 && dbIdx >= 0))) {
        headerIdx = i;
        dateCol = dIdx;
        descCol = tIdx >= 0 ? tIdx : (dIdx === 0 ? 1 : 0);
        valCol = vIdx;
        creditCol = crIdx;
        debitCol = dbIdx;
        break;
      }
    }

    const items = [];
    const startRow = headerIdx >= 0 ? headerIdx + 1 : 0;

    for (let i = startRow; i < lines.length; i++) {
      const cols = splitCsvLine(lines[i], delim);
      if (cols.length < 2) continue;

      let date = dateCol >= 0 ? parseDateAny(cols[dateCol]) : null;
      let desc = '';
      let amount = NaN;

      if (headerIdx >= 0) {
        desc = (cols[descCol] || '').replace(/^["']|["']$/g, '').trim();
        if (valCol >= 0) {
          amount = parseSignedAmount(cols[valCol]);
        } else {
          const cr = parseSignedAmount(cols[creditCol]);
          const db = parseSignedAmount(cols[debitCol]);
          if (Number.isFinite(cr) && Math.abs(cr) > 0) amount = Math.abs(cr);
          else if (Number.isFinite(db) && Math.abs(db) > 0) amount = -Math.abs(db);
        }
      } else {
        // Fallback positional parsing
        date = parseDateAny(cols[0]);
        desc = cols[1] || '';
        amount = parseSignedAmount(cols[cols.length - 1]);
      }

      if (!date || !Number.isFinite(amount) || amount === 0) continue;
      if (/^(saldo anterior|saldo final|total|pagamento recebido)/i.test(normalizeText(desc))) continue;

      const type = isCreditInvoice
        ? (amount < 0 ? 'income' : 'expense')
        : (amount < 0 ? 'expense' : 'income');

      items.push({
        date,
        description: desc || 'Lançamento importado',
        amount: Math.abs(amount),
        type
      });
    }
    return items;
  }

  function parseOFX(text, isCreditInvoice) {
    const items = [];
    const blocks = text.split(/<STMTTRN>/i).slice(1);
    for (const raw of blocks) {
      const block = raw.split(/<\/STMTTRN>/i)[0];
      const getTag = (tag) => {
        const re = new RegExp(`<${tag}>\\s*([^<\\r\\n]+)`, 'i');
        const m = block.match(re);
        return m ? m[1].trim() : '';
      };
      const dt = parseDateAny(getTag('DTPOSTED'));
      const trnAmt = parseSignedAmount(getTag('TRNAMT'));
      const memo = getTag('MEMO') || getTag('NAME') || 'Lançamento OFX';
      if (!dt || !Number.isFinite(trnAmt) || trnAmt === 0) continue;

      let type;
      if (isCreditInvoice) {
        type = trnAmt > 0 ? 'income' : 'expense';
      } else {
        type = trnAmt < 0 ? 'expense' : 'income';
      }
      items.push({
        date: dt,
        description: memo.replace(/\s+/g, ' ').trim(),
        amount: Math.abs(trnAmt),
        type
      });
    }
    return items;
  }

  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (pdfJsPromise) return pdfJsPromise;
    pdfJsPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = PDFJS_URL;
      s.integrity = PDFJS_INTEGRITY;
      s.crossOrigin = 'anonymous';
      s.referrerPolicy = 'no-referrer';
      s.async = true;
      s.onload = () => {
        if (window.pdfjsLib) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
          resolve(window.pdfjsLib);
        } else {
          s.remove();
          pdfJsPromise = null;
          reject(new Error('Não foi possível inicializar o leitor de PDF.'));
        }
      };
      s.onerror = () => {
        s.remove();
        pdfJsPromise = null;
        reject(new Error('Não foi possível carregar o leitor de PDF com segurança. Verifique sua internet ou tente importar em CSV/OFX.'));
      };
      document.head.appendChild(s);
    });
    return pdfJsPromise;
  }

  async function parsePDF(arrayBuffer, isCreditInvoice) {
    const pdfjsLib = await loadPdfJs();
    const doc = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const allLines = [];

    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      // Group text items by approximate Y position to reconstruct rows cleanly
      const rows = new Map();
      for (const it of tc.items) {
        const y = Math.round(it.transform[5] / 3) * 3;
        if (!rows.has(y)) rows.set(y, []);
        rows.get(y).push({ x: it.transform[4], str: it.str });
      }
      const sortedYs = Array.from(rows.keys()).sort((a, b) => b - a);
      for (const y of sortedYs) {
        const line = rows.get(y)
          .sort((a, b) => a.x - b.x)
          .map((o) => o.str)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (line) allLines.push(line);
      }
    }

    // Detect reference month & year from PDF header lines (ignoring standalone numbers like street addresses)
    const { refYear, refMonth } = detectPdfReferenceDate(allLines.slice(0, 35));

    const items = [];
    const moneyRe = /(?:[-+\u2212\u2013\u2014]\s*)?(?:R\$\s*)?(?:[-+\u2212\u2013\u2014]\s*)?(?:\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})(?:\s*(?:[-+\u2212\u2013\u2014]|[DC]\b))?/gi;
    const dateStartRe = /^(\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?|\d{1,2}\s+(?:JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ))/i;

    for (const line of allLines) {
      const dm = line.match(dateStartRe);
      if (!dm) continue;
      const date = parseDateAny(dm[1], refYear, refMonth);
      if (!date) continue;

      const moneys = line.match(moneyRe);
      if (!moneys || !moneys.length) continue;

      // Bank checking PDFs often have [Transaction Amount] [Running Balance] on the same line:
      // pick the penultimate money token instead of the running balance!
      const rawVal = (!isCreditInvoice && moneys.length >= 2)
        ? moneys[moneys.length - 2]
        : moneys[moneys.length - 1];
      const val = parseSignedAmount(rawVal);
      if (!Number.isFinite(val) || val === 0) continue;

      const valPos = line.indexOf(rawVal, dm[0].length);
      let desc = line
        .slice(dm[0].length, valPos >= 0 ? valPos : line.lastIndexOf(rawVal))
        .replace(/R\$/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (!desc) desc = 'Lançamento PDF';
      if (/saldo anterior|saldo final|saldo do dia|total da fatura|pagamento minimo/i.test(normalizeText(desc))) continue;

      const type = isCreditInvoice
        ? (val < 0 ? 'income' : 'expense')
        : (val < 0 ? 'expense' : 'income');

      items.push({
        date,
        description: desc.slice(0, 80),
        amount: Math.abs(val),
        type
      });
    }

    return items;
  }

  async function readTextSmart(file) {
    const buf = await file.arrayBuffer();
    const utf8 = new TextDecoder('utf-8').decode(buf);
    if (utf8.includes('\uFFFD')) {
      try {
        return new TextDecoder('windows-1252').decode(buf);
      } catch (_) {}
    }
    return utf8;
  }

  async function parseStatementFile(file, account, existingTxs) {
    const name = String(file.name || '').toLowerCase();
    const isCreditInvoice = Boolean(account && account.kind === 'credit');
    let rawItems = [];

    if (name.endsWith('.ofx') || name.endsWith('.qfx')) {
      const text = await readTextSmart(file);
      rawItems = parseOFX(text, isCreditInvoice);
    } else if (name.endsWith('.pdf')) {
      const buf = await file.arrayBuffer();
      rawItems = await parsePDF(buf, isCreditInvoice);
    } else {
      const text = await readTextSmart(file);
      rawItems = parseCSV(text, isCreditInvoice);
    }

    // Deduplicate using date + exact amount + type + normalized description prefix
    const sig = (t) => `${t.date}|${(FinApp.toAmount ? FinApp.toAmount(t.amount) : (Number(t.amount) || 0)).toFixed(2)}|${t.type}|${normalizeText(t.description).slice(0, 14)}`;
    const existingSigs = new Set((existingTxs || []).map(sig));

    return { rawItems, existingSigs, sig, isCreditInvoice };
  }

  FinApp.importer = {
    parseStatementFile,
    parseCSV,
    parseOFX,
    parsePDF,
    suggestCategoryId,
    detectPaymentMethod
  };
})();
