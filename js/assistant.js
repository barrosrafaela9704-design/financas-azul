(function () {
  const FinApp = (window.FinApp = window.FinApp || {});
  const esc = FinApp.escapeHtml;

  const SUPABASE_URL = 'https://jiqtxmlkfaqsnjfevmzm.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_I4mzLK_uaPBFptk0zQJsAA_tOLDEHpL';

  const SPARKLE_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 1.9 5.3L19.2 10l-5.3 1.8L12 17l-1.9-5.2L4.8 10l5.3-1.7Z"/><path d="M19 3v3"/><path d="M20.5 4.5h-3"/></svg>';
  const SEND_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2 11 13"/><path d="m22 2-7 20-4-9-9-4Z"/></svg>';

  const DEFAULT_SUGGESTIONS = [
    'Analise minhas finanças',
    'Onde cortar gastos?',
    'Fechei no vermelho?',
    'Comparar com mês passado',
    'Minhas faturas e parcelas',
    'Como montar minha reserva'
  ];

  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  function brl(v) {
    return FinApp.formatBRL(v);
  }

  function buildFinancialSnapshot(state) {
    const mk = state.currentMonth;
    const prevMk = FinApp.shiftMonth(mk, -1);
    const t = FinApp.ui.calcMonthTotals(state.transactions, mk);
    const prev = FinApp.ui.calcMonthTotals(state.transactions, prevMk);
    const monthName = FinApp.formatMonthLabel(mk);
    const prevMonthName = FinApp.formatMonthLabel(prevMk);

    const findCat = (id) => state.categories.find((c) => c.id === id) || { id: 'other', name: 'Outros', type: 'expense' };
    const monthTxs = state.transactions.filter((tx) => tx.date && tx.date.startsWith(mk));
    const prevTxs = state.transactions.filter((tx) => tx.date && tx.date.startsWith(prevMk));

    const expByCat = new Map();
    for (const tx of monthTxs) {
      if (tx.type !== 'expense') continue;
      expByCat.set(tx.categoryId, (expByCat.get(tx.categoryId) || 0) + (Number(tx.amount) || 0));
    }
    const prevExpByCat = new Map();
    for (const tx of prevTxs) {
      if (tx.type !== 'expense') continue;
      prevExpByCat.set(tx.categoryId, (prevExpByCat.get(tx.categoryId) || 0) + (Number(tx.amount) || 0));
    }

    const sortedCats = Array.from(expByCat.entries())
      .map(([id, val]) => ({
        id,
        cat: findCat(id),
        val,
        prevVal: prevExpByCat.get(id) || 0,
        limit: Number((state.budgets || {})[id]) || 0
      }))
      .sort((a, b) => b.val - a.val);

    const biggestExpenses = monthTxs
      .filter((tx) => tx.type === 'expense')
      .sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0))
      .slice(0, 5);

    const overBudgets = sortedCats.filter((c) => c.limit > 0 && c.val > c.limit);
    const warnBudgets = sortedCats.filter((c) => c.limit > 0 && c.val >= c.limit * 0.8 && c.val <= c.limit);

    const investments = state.investments || [];
    const totalSaved = investments.reduce((s, i) => s + (Number(i.currentAmount) || 0), 0);
    const totalTarget = investments.reduce((s, i) => s + (Number(i.targetAmount) || 0), 0);
    const fixedMonthly = (state.recurring || [])
      .filter((r) => r.active !== false && r.type === 'expense')
      .reduce((s, r) => s + (Number(r.amount) || 0), 0);

    const cardsSummary = state.accounts
      .filter((a) => a.kind === 'credit' || a.kind === 'loan')
      .map((acc) => {
        const monthSum = monthTxs
          .filter((tx) => tx.accountId === acc.id && tx.type === 'expense')
          .reduce((s, tx) => s + (Number(tx.amount) || 0), 0);
        const futSum = state.transactions
          .filter((tx) => tx.accountId === acc.id && tx.type === 'expense' && !tx.paid && tx.date && tx.date.slice(0, 7) >= mk)
          .reduce((s, tx) => s + (FinApp.toAmount ? FinApp.toAmount(tx.amount) : (Number(tx.amount) || 0)), 0);
        const limit = Number(acc.limit) || 0;
        return { acc, monthSum, futSum, limit, usedPct: limit > 0 ? Math.round((futSum / limit) * 100) : 0 };
      })
      .filter((c) => c.monthSum > 0 || c.futSum > 0);

    // Essential vs variable heuristic for smarter cut recommendations
    const essentialRe = /aluguel|moradia|energia|luz|agua|gas|internet|celular|saude|farmacia|emprestimo|educacao|escola|condominio|servicos gerais/;
    const variableCats = sortedCats.filter((c) => !essentialRe.test(norm(c.cat.name)) && !/reserva|poupanca|investimento/.test(norm(c.cat.name)));

    return {
      mk, prevMk, monthName, prevMonthName, t, prev,
      monthTxs, sortedCats, variableCats, biggestExpenses,
      overBudgets, warnBudgets, investments, totalSaved, totalTarget,
      fixedMonthly, cardsSummary, findCat
    };
  }

  function buildProactiveGreeting(snap, firstName) {
    const hello = firstName ? `Olá, **${firstName}**!` : 'Olá!';
    if (snap.t.count === 0) {
      return {
        text: `${hello} Sou o **JR Consultor**, sua consultoria financeira personalizada. Ainda não encontrei lançamentos em **${snap.monthName}** — assim que você registrar suas contas, faço uma análise completa para você.`,
        chips: ['Regra 50-30-20', 'Como montar minha reserva', 'Dica para economizar']
      };
    }

    const alerts = [];
    if (snap.t.projectedBalance < 0) {
      alerts.push(`⚠️ Em **${snap.monthName}**, sua previsão está no **vermelho** em **${brl(snap.t.projectedBalance)}**.`);
    } else if (snap.t.income > 0 && snap.t.projectedBalance > 0) {
      alerts.push(`✅ Sua previsão de **${snap.monthName}** está no **verde** com **${brl(snap.t.projectedBalance)}** livres.`);
    }
    if (snap.overBudgets.length) {
      alerts.push(`🚨 **${snap.overBudgets.length}** categoria(s) passaram do limite: **${snap.overBudgets.map((b) => b.cat.name).join(', ')}**.`);
    } else if (snap.t.pendingExpense > 0) {
      alerts.push(`📌 Há **${brl(snap.t.pendingExpense)}** em contas em aberto.`);
    }

    const chips = snap.t.projectedBalance < 0
      ? ['Onde cortar gastos?', 'Analise minhas finanças', 'Minhas faturas e parcelas', 'Plano com R$ 10/semana']
      : DEFAULT_SUGGESTIONS;

    return {
      text: `${hello} Analisei seu mês agora:\n${alerts.join('\n')}\n\nComo posso te ajudar hoje?`,
      chips
    };
  }

  function buildContextForLLM(snap) {
    const lines = [
      `Mês analisado: ${snap.monthName} (${snap.mk})`,
      `Entradas: ${brl(snap.t.income)} (Salário: ${brl(snap.t.salary)}, Renda extra: ${brl(snap.t.extras)})`,
      `Saídas pagas: ${brl(snap.t.paidExpense)} | Em aberto: ${brl(snap.t.pendingExpense)} | Total saídas: ${brl(snap.t.expense)}`,
      `Saldo na conta: ${brl(snap.t.availableBalance)} | Previsão de fechamento: ${brl(snap.t.projectedBalance)}`,
      `Mês anterior (${snap.prevMonthName}): entradas ${brl(snap.prev.income)}, saídas ${brl(snap.prev.expense)}, saldo ${brl(snap.prev.projectedBalance)}`,
      `Total guardado em reserva/metas: ${brl(snap.totalSaved)} (meta total: ${brl(snap.totalTarget)})`,
      `Gastos fixos mensais cadastrados: ${brl(snap.fixedMonthly)}`
    ];
    if (snap.sortedCats.length) {
      lines.push('Categorias de saída no mês: ' + snap.sortedCats.slice(0, 10).map((c) => `${c.cat.name}: ${brl(c.val)}${c.limit ? ` (limite ${brl(c.limit)})` : ''}`).join(' | '));
    }
    if (snap.biggestExpenses.length) {
      lines.push('Maiores gastos individuais: ' + snap.biggestExpenses.map((tx) => `${tx.description || snap.findCat(tx.categoryId).name} (${brl(tx.amount)})`).join(' | '));
    }
    if (snap.cardsSummary.length) {
      lines.push('Cartões/empréstimos: ' + snap.cardsSummary.map((c) => `${c.acc.name}: mês ${brl(c.monthSum)}, a vencer ${brl(c.futSum)}${c.limit ? `, limite usado ${c.usedPct}%` : ''}`).join(' | '));
    }
    return lines.join('\n');
  }

  function buildLocalReply(question, state, ctx) {
    const q = norm(question);
    const snap = buildFinancialSnapshot(state);
    const { t, prev, monthName, prevMonthName } = snap;

    // 1. Specific description / merchant / category search ("quanto gastei na farmácia / uber / ifood / salão")
    if (/quanto|gast|gastei|paguei|total|valor|foi|dei/.test(q) && !/onde cortar|analise|resumo|meu mes|fatura|reserva|salario/.test(q)) {
      const stopWords = new Set(['quanto', 'gastei', 'gasto', 'gastos', 'paguei', 'pago', 'total', 'valor', 'com', 'para', 'por', 'uma', 'uns', 'que', 'meu', 'minha', 'esse', 'este', 'neste', 'mes', 'foi', 'nos', 'nas', 'dos', 'das', 'tem', 'tenho', 'aqui', 'app']);
      const words = q.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !stopWords.has(w));
      if (words.length) {
        const matchedCat = state.categories.find((c) => {
          const cn = norm(c.name);
          return words.some((w) => cn.includes(w));
        });
        const isSpendingQuery = /gast|paguei|dei/.test(q);
        const matchedTxs = snap.monthTxs.filter((tx) => {
          if (isSpendingQuery && tx.type !== 'expense') return false;
          const desc = norm(tx.description || '');
          const cn = norm(snap.findCat(tx.categoryId).name);
          return words.some((w) => desc.includes(w) || cn.includes(w));
        });
        if (matchedTxs.length) {
          const sum = matchedTxs.reduce((s, tx) => s + (Number(tx.amount) || 0), 0);
          const list = matchedTxs.slice(0, 5).map((tx) => `• ${tx.description || snap.findCat(tx.categoryId).name}: **${brl(tx.amount)}** (${FinApp.formatDayMonth(tx.date)})`).join('\n');
          ctx.lastTopic = 'category';
          return {
            text: `Encontrei **${matchedTxs.length} ${matchedTxs.length === 1 ? 'lançamento' : 'lançamentos'}** somando **${brl(sum)}** em **${monthName}**:\n${list}${matchedTxs.length > 5 ? `\n...e mais ${matchedTxs.length - 5}.` : ''}`,
            chips: ['Onde cortar gastos?', 'Analise minhas finanças', 'Comparar com mês passado']
          };
        }
        if (matchedCat) {
          return {
            text: `Não encontrei gastos registrados em **${matchedCat.name}** em **${monthName}**.`,
            chips: ['Onde cortar gastos?', 'Analise minhas finanças']
          };
        }
      }
    }

    // 2. Full financial diagnosis / Cut plan ("fechei no vermelho", "fecho no vermelho", "onde cortar", "resolver a falta")
    if (/vermel+ho|fech[aeo]|fechamento|resultado|debito|deficit|falta|como fiquei|como estou|resumo|saldo|cortar|corte|analis|diagnostic|como poupar|sobrou|salvar|resolver|plano|me ajuda|ajude|detalha/.test(q) || (ctx.lastTopic === 'diagnosis' && /^(sim|claro|pode|quero|detalha)/.test(q))) {
      ctx.lastTopic = 'diagnosis';
      if (t.count === 0) {
        return {
          text: `Ainda não há lançamentos em **${monthName}** para analisar. Cadastre seu salário e suas contas para eu mapear exatamente onde economizar.`,
          chips: ['Regra 50-30-20', 'Como montar minha reserva']
        };
      }

      const parts = [];
      const pctUsed = t.income > 0 ? Math.round((t.expense / t.income) * 100) : 0;
      if (t.projectedBalance < 0) {
        const gap = Math.abs(t.projectedBalance);
        parts.push(`**1. Diagnóstico de ${monthName}**\nVocê está fechando no **vermelho em ${brl(gap)}** (${t.income > 0 ? `saídas em **${pctUsed}%** das entradas` : 'sem entradas registradas neste mês'}).`);
      } else {
        parts.push(`**1. Diagnóstico de ${monthName}**\nSeu mês está no **verde** com previsão de **+${brl(t.projectedBalance)}** (${t.income > 0 ? `saídas em **${pctUsed}%** das entradas` : ''}).`);
      }

      if (snap.sortedCats.length) {
        const top3 = snap.sortedCats.slice(0, 3).map((c, i) => {
          const pct = t.expense > 0 ? Math.round((c.val / t.expense) * 100) : 0;
          const diff = c.prevVal > 0 ? ` (${c.val > c.prevVal ? `↑ ${brl(c.val - c.prevVal)} vs mês ant.` : `↓ ${brl(c.prevVal - c.val)}`})` : '';
          return `${i + 1}. **${c.cat.name}**: ${brl(c.val)} (${pct}%)${diff}`;
        }).join('\n');
        parts.push(`**2. Maiores pesos do mês**\n${top3}`);
      }

      if (snap.overBudgets.length || snap.warnBudgets.length) {
        const bl = [];
        snap.overBudgets.forEach((b) => bl.push(`• 🚨 **${b.cat.name}**: gastou ${brl(b.val)} de ${brl(b.limit)}`));
        snap.warnBudgets.forEach((b) => bl.push(`• ⚠️ **${b.cat.name}**: ${Math.round((b.val / b.limit) * 100)}% do limite`));
        parts.push(`**3. Alertas de orçamento**\n${bl.join('\n')}`);
      }

      // Actionable concrete cut plan
      const cutSource = snap.variableCats.length ? snap.variableCats : snap.sortedCats;
      const topVar = cutSource.slice(0, 3);
      if (topVar.length) {
        const cutPct = t.projectedBalance < 0 ? 0.25 : 0.15;
        let totalPotential = 0;
        const cutLines = topVar.map((c) => {
          const saving = Math.round(c.val * cutPct * 100) / 100;
          totalPotential += saving;
          return `• **${c.cat.name}**: reduzir ${Math.round(cutPct * 100)}% economiza **${brl(saving)}**`;
        }).join('\n');
        parts.push(`**Plano prático de economia**\n${cutLines}\n➡️ Economia estimada: **${brl(totalPotential)}/mês**${t.projectedBalance < 0 ? (totalPotential >= Math.abs(t.projectedBalance) ? ' — **já zera o vermelho!**' : ` (cobre ${Math.round((totalPotential / Math.abs(t.projectedBalance)) * 100)}% do déficit; combine com renda extra ou pausa no cartão).`) : ' — ideal para reforçar sua reserva!'}`);
      }

      return {
        text: parts.join('\n\n'),
        chips: ['Comparar com mês passado', 'Minhas faturas e parcelas', 'Plano com R$ 10/semana', 'Como quitar dívidas?']
      };
    }

    // 3. Month-over-month comparison
    if (/compar|mes passado|anterior|subiu|aumentou|caiu|diminuiu|evolu/.test(q)) {
      if (prev.count === 0) {
        return {
          text: `Ainda não há lançamentos em **${prevMonthName}** para comparar com **${monthName}**.`,
          chips: ['Analise minhas finanças', 'Minhas faturas e parcelas']
        };
      }
      const diffExp = t.expense - prev.expense;
      const diffInc = t.income - prev.income;
      const pctExp = prev.expense > 0 ? Math.round((diffExp / prev.expense) * 100) : 0;
      const rises = snap.sortedCats
        .filter((c) => c.prevVal > 0 && c.val > c.prevVal)
        .sort((a, b) => (b.val - b.prevVal) - (a.val - a.prevVal))
        .slice(0, 3);
      return {
        text: `**${prevMonthName} × ${monthName}**\n• Entradas: ${brl(prev.income)} → **${brl(t.income)}** (${diffInc >= 0 ? `+${brl(diffInc)}` : brl(diffInc)})\n• Saídas: ${brl(prev.expense)} → **${brl(t.expense)}** (${diffExp >= 0 ? `+${brl(diffExp)} / +${pctExp}%` : `${brl(diffExp)} / ${pctExp}%`})\n• Resultado: ${brl(prev.projectedBalance, true)} → **${brl(t.projectedBalance, true)}**${rises.length ? `\n\n**Onde mais subiu:**\n${rises.map((c) => `• ${c.cat.name}: +${brl(c.val - c.prevVal)}`).join('\n')}` : ''}`,
        chips: ['Onde cortar gastos?', 'Analise minhas finanças']
      };
    }

    // 4. Cards, invoices, loans & debt payoff
    if (/fatura|cartao|credito|parcela|emprestimo|divida|juros|rotativo|quitar/.test(q)) {
      const lines = snap.cardsSummary.map((c) => `• **${c.acc.name}**: ${brl(c.monthSum)} neste mês | a vencer: **${brl(c.futSum)}**${c.limit ? ` (${c.usedPct}% do limite)` : ''}`);
      if (/quitar|sair|rotativo|divida/.test(q)) {
        return {
          text: `**Estratégia para sair das dívidas:**\n1. Congele gastos novos no crédito até voltar ao verde.\n2. **Nunca pague só o mínimo** (o rotativo dobra rápido).\n3. Ataque primeiro a dívida com maior taxa de juros.\n4. Direcione qualquer renda extra ou corte para abater parcelas.\n${lines.length ? `\n**Seus cartões/empréstimo ativos:**\n${lines.join('\n')}` : ''}`,
          chips: ['Onde cortar gastos?', 'Analise minhas finanças']
        };
      }
      if (!lines.length) {
        return {
          text: `Você não tem faturas ou parcelas registradas a partir de **${monthName}**.`,
          chips: ['Analise minhas finanças', 'Como montar minha reserva']
        };
      }
      return {
        text: `**Cartões e empréstimo (${monthName}):**\n${lines.join('\n')}\n\nNa aba **Contas**, você pode selecionar vários itens para editar, parcelar ou apagar de uma vez.`,
        chips: ['Como quitar dívidas?', 'Onde cortar gastos?']
      };
    }

    // 5. 50-30-20 Rule (checked BEFORE reserve/savings so "50-30-20" isn't shadowed by loose numbers!)
    if (/50.?30.?20|regra|dividir salario|dividir renda/.test(q)) {
      const base = t.income > 0 ? t.income : 0;
      const calc = base > 0
        ? `\n\n**Com sua entrada de ${brl(base)}:**\n• **50% Essenciais**: ${brl(base * 0.5)}\n• **30% Estilo de vida**: ${brl(base * 0.3)}\n• **20% Reserva / metas**: ${brl(base * 0.2)}`
        : '';
      return {
        text: `A **regra 50-30-20** organiza sua renda líquida em três blocos:\n• **50%** contas essenciais\n• **30%** lazer e compras pessoais\n• **20%** reserva, investimentos ou quitar dívidas.${calc}`,
        chips: ['Analise minhas finanças', 'Onde cortar gastos?']
      };
    }

    // 6. Micro-saving / Reserve / Investments ("como faço para juntar dinheiro", "economizar", "poupar", "guardar")
    if (/juntar|acumul|separar|economiz|poupar|guardar|reserva|emergencia|investi|cdb|tesouro|selic|cdi|\b10\b|\b20\b|\b50\b|meta|habito|enriquecer|sobrar dinheiro|dinheiro/.test(q)) {
      const ideal6m = snap.fixedMonthly > 0 ? snap.fixedMonthly * 6 : 0;
      const missing = ideal6m > 0 ? Math.max(0, ideal6m - snap.totalSaved) : 0;
      const topVar = (snap.variableCats.length ? snap.variableCats : snap.sortedCats).slice(0, 2);
      const cutSuggestion = topVar.length
        ? `\n\n**Onde liberar dinheiro agora:**\n` + topVar.map((c) => `• **${c.cat.name}** (${brl(c.val)}): cortar 20% libera **${brl(c.val * 0.2)}/mês**`).join('\n')
        : '';
      const microLine = t.projectedBalance < 0
        ? `Como **${monthName}** está no vermelho (**${brl(t.projectedBalance)}**), o primeiro passo é **estancar os gastos variáveis** antes de investir pesado. Mesmo assim, separar **R$ 10/semana** já cria o hábito (**R$ 520 em 1 ano**!).`
        : `Com sua previsão positiva (**${brl(t.projectedBalance)}**), separe um valor fixo no **mesmo dia em que o salário cair** (ex.: **R$ 50, R$ 100** ou o que couber).`;
      return {
        text: `**Plano para juntar dinheiro (${monthName}):**\n• Guardado hoje: **${brl(snap.totalSaved)}**${snap.totalTarget > 0 ? ` de ${brl(snap.totalTarget)}` : ''}\n${ideal6m > 0 ? `• Reserva ideal (6 meses dos gastos fixos): **${brl(ideal6m)}**${missing > 0 ? ` (faltam ${brl(missing)})` : ' — alcançada!'}\n` : ''}\n${microLine}${cutSuggestion}\n\n💡 **Onde deixar:** prefira **liquidez diária** (**Tesouro Selic** ou **CDB 100% do CDI**).`,
        chips: ['Onde cortar gastos?', 'Como fechei o mês?', 'Regra 50-30-20', 'Comparar com mês passado']
      };
    }

    // 7. Open bills
    if (/em aberto|pendente|a pagar/.test(q)) {
      const openList = snap.monthTxs
        .filter((tx) => tx.type === 'expense' && !tx.paid)
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
      if (!openList.length) {
        return {
          text: `Tudo em dia em **${monthName}**! Nenhuma conta em aberto (pago: **${brl(t.paidExpense)}**).`,
          chips: ['Analise minhas finanças', 'Como montar minha reserva']
        };
      }
      return {
        text: `Você tem **${openList.length} ${openList.length === 1 ? 'conta' : 'contas'} em aberto** somando **${brl(t.pendingExpense)}**:\n${openList.slice(0, 6).map((tx) => `• ${tx.description || snap.findCat(tx.categoryId).name} — **${brl(tx.amount)}** (${FinApp.formatDayMonth(tx.date)})`).join('\n')}${openList.length > 6 ? `\n...e mais ${openList.length - 6}.` : ''}`,
        chips: ['Onde cortar gastos?', 'Analise minhas finanças']
      };
    }

    // 8. Can I buy?
    if (/posso comprar|da pra comprar|vale a pena/.test(q)) {
      return {
        text: t.projectedBalance > 0
          ? `Sua previsão está positiva em **${brl(t.projectedBalance)}**. Pergunte-se: *cabe sem mexer na reserva?* e *se parcelar, as próximas faturas seguem confortáveis?* Se sim, vá com tranquilidade!`
          : `Recomendo esperar! Sua previsão em **${monthName}** está em **${brl(t.projectedBalance)}**. Primeiro vamos equilibrar o mês no verde.`,
        chips: ['Onde cortar gastos?', 'Minhas faturas e parcelas']
      };
    }

    // Casual greetings
    if (/^(oi|ola|hello|hi|hey|bom dia|boa tarde|boa noite|e ai|eai|tudo bem|opa)\b/.test(q)) {
      return {
        text: `Olá! Tudo ótimo por aqui. Em **${monthName}** sua previsão está em **${brl(t.projectedBalance, true)}**. Me conta: o que você quer analisar ou planejar hoje?`,
        chips: ['Analise minhas finanças', 'Onde cortar gastos?', 'Como juntar dinheiro?']
      };
    }

    // Default smart reply with live snapshot
    return {
      text: `Sobre *"${question}"*: olhando **${monthName}**, você tem **${brl(t.income)}** de entradas, **${brl(t.expense)}** de saídas (previsão: **${brl(t.projectedBalance, true)}**) e **${brl(snap.totalSaved)}** guardados.\n\nQuer que eu faça um **diagnóstico completo** ou aponte **onde cortar gastos** agora?`,
      chips: ['Analise minhas finanças', 'Onde cortar gastos?', 'Comparar com mês passado', 'Minhas faturas e parcelas']
    };
  }

  async function tryRemoteAI(question, state, history) {
    if (!FinApp.cloud) return { error: 'Sem módulo de nuvem.' };
    try {
      const session = await FinApp.cloud.ensureValidSession();
      if (!session || !session.access_token) return { error: 'Entre na sua conta para usar a IA ao vivo.' };
      const snap = buildFinancialSnapshot(state);
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 26000);
      try {
        const res = await fetch(`${SUPABASE_URL}/functions/v1/jr-ai`, {
          method: 'POST',
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${session.access_token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            question,
            context: buildContextForLLM(snap),
            history: history.slice(0, -1).slice(-10).filter((m, idx, arr) => {
              const firstUser = arr.findIndex((x) => x.role === 'user');
              return firstUser !== -1 && idx >= firstUser;
            }).map((m) => ({ role: m.role, text: m.text }))
          }),
          signal: ctrl.signal
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          const msg = (data && (data.error || data.message)) || `Erro HTTP ${res.status}`;
          console.warn('JR Consultor (Gemini):', res.status, msg);
          return { error: msg };
        }
        if (data && data.reply) return { text: data.reply, model: data.model || 'Gemini', chips: [], live: true };
        return { error: 'Resposta vazia do servidor.' };
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      const msg = err && err.name === 'AbortError' ? 'Tempo esgotado.' : String((err && err.message) || err);
      console.warn('JR Consultor (Gemini):', msg);
      return { error: msg };
    }
  }

  function formatMsgHtml(text) {
    return esc(text)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/\n/g, '<br>');
  }

  function open(state, ui) {
    const openModal = ui && ui.openModal;
    if (!openModal) return;

    const prof = state.userProfile || {};
    const firstName = (prof.name || '').trim().split(/\s+/)[0] || '';
    const snap = buildFinancialSnapshot(state);
    const intro = buildProactiveGreeting(snap, firstName);
    const ctx = { lastTopic: null };

    const history = [{ role: 'ai', text: intro.text }];
    let activeChips = intro.chips || DEFAULT_SUGGESTIONS;

    const html = `
      <div class="ai-chat-wrap">
        <p class="ai-disclaimer" id="ai-status-line">JR Consultor · Análise inteligente em tempo real dos seus dados</p>
        <div class="ai-chips" id="ai-chips"></div>
        <div class="ai-messages" id="ai-messages"></div>
        <form class="ai-input-bar" id="ai-form">
          <input id="ai-input" type="text" placeholder="Ex.: fechei no vermelho, onde cortar gastos?" autocomplete="off" />
          <button type="submit" class="ai-send-btn" aria-label="Enviar pergunta">${SEND_SVG}</button>
        </form>
      </div>
    `;

    openModal('JR Consultor · IA', html);

    const box = document.getElementById('ai-messages');
    const chipsBox = document.getElementById('ai-chips');
    const form = document.getElementById('ai-form');
    const input = document.getElementById('ai-input');
    const sendBtn = form ? form.querySelector('.ai-send-btn') : null;
    let isSending = false;

    function setBusy(busy) {
      isSending = busy;
      if (sendBtn) sendBtn.disabled = busy;
      if (chipsBox) {
        chipsBox.querySelectorAll('button').forEach((b) => { b.disabled = busy; });
      }
    }

    function renderChips() {
      if (!chipsBox) return;
      chipsBox.innerHTML = activeChips.map((s) => `<button type="button" class="ai-chip" data-ai-q="${esc(s)}" ${isSending ? 'disabled' : ''}>${esc(s)}</button>`).join('');
      chipsBox.querySelectorAll('[data-ai-q]').forEach((btn) => {
        btn.addEventListener('click', () => ask(btn.dataset.aiQ));
      });
    }

    function renderMsgs(typing) {
      if (!box) return;
      const jrAvatar = '<span class="ai-avatar"><img src="./icons/logo-badge.png" alt="JR" class="ai-avatar-img" /></span>';
      box.innerHTML = history.map((m) => `
        <div class="ai-msg ${m.role}">
          ${m.role === 'ai' ? jrAvatar : ''}
          <div class="ai-bubble">${formatMsgHtml(m.text)}</div>
        </div>
      `).join('') + (typing ? `
        <div class="ai-msg ai">
          ${jrAvatar}
          <div class="ai-bubble ai-typing"><span></span><span></span><span></span></div>
        </div>
      ` : '');
      box.scrollTop = box.scrollHeight;
    }

    async function ask(q) {
      if (isSending) return;
      const clean = String(q || '').trim();
      if (!clean) return;
      setBusy(true);
      history.push({ role: 'user', text: clean });
      if (input) input.value = '';
      renderMsgs(true);

      try {
        // Prefer live Gemini AI for natural, human conversation; fallback locally only if unavailable
        const remote = await tryRemoteAI(clean, state, history);
        const statusEl = document.getElementById('ai-status-line');
        if (remote && remote.live) {
          if (statusEl) statusEl.textContent = 'JR Consultor · Online';
          history.push({ role: 'ai', text: remote.text });
          activeChips = [];
          renderChips();
        } else {
          const local = buildLocalReply(clean, state, ctx);
          if (statusEl) {
            const reason = remote && remote.error ? ` (${remote.error.slice(0, 120)})` : '';
            statusEl.textContent = `Modo offline${reason}`;
          }
          history.push({ role: 'ai', text: local.text });
          if (local.chips && local.chips.length) {
            activeChips = local.chips;
            renderChips();
          }
        }
      } finally {
        setBusy(false);
        renderMsgs(false);
      }
    }

    renderChips();
    renderMsgs(false);

    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        ask(input ? input.value : '');
      });
    }
  }

  FinApp.assistant = { open, SPARKLE_SVG };
})();
