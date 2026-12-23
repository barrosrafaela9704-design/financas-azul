(function () {
  const FinApp = (window.FinApp = window.FinApp || {});
  const esc = FinApp.escapeHtml;

  const SPARKLE_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 1.9 5.3L19.2 10l-5.3 1.8L12 17l-1.9-5.2L4.8 10l5.3-1.7Z"/><path d="M19 3v3"/><path d="M20.5 4.5h-3"/></svg>';
  const SEND_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2 11 13"/><path d="m22 2-7 20-4-9-9-4Z"/></svg>';

  const SUGGESTIONS = [
    'Como está meu mês?',
    'Onde gasto mais?',
    'Minhas faturas',
    'Minha reserva',
    'Dica para economizar',
    'Regra 50-30-20'
  ];

  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  function buildReply(question, state) {
    const q = norm(question);
    const t = FinApp.ui.calcMonthTotals(state.transactions, state.currentMonth);
    const monthName = FinApp.formatMonthLabel(state.currentMonth);
    const brl = (v) => FinApp.formatBRL(v);

    const monthTxs = state.transactions.filter((tx) => tx.date && tx.date.startsWith(state.currentMonth));
    const expByCat = new Map();
    for (const tx of monthTxs) {
      if (tx.type !== 'expense') continue;
      expByCat.set(tx.categoryId, (expByCat.get(tx.categoryId) || 0) + (Number(tx.amount) || 0));
    }
    const sortedCats = Array.from(expByCat.entries())
      .map(([id, val]) => ({
        cat: state.categories.find((c) => c.id === id) || { name: 'Outros' },
        val
      }))
      .sort((a, b) => b.val - a.val);

    const investments = state.investments || [];
    const totalSaved = investments.reduce((s, i) => s + (Number(i.currentAmount) || 0), 0);
    const totalTarget = investments.reduce((s, i) => s + (Number(i.targetAmount) || 0), 0);
    const fixedMonthly = (state.recurring || [])
      .filter((r) => r.active !== false && r.type === 'expense')
      .reduce((s, r) => s + (Number(r.amount) || 0), 0);

    // 1. Specific category lookup ("quanto gastei com mercado / energia / internet...")
    const matchedCat = state.categories.find((c) => {
      const cname = norm(c.name);
      const tokens = cname.split(/[\s/]+/).filter((w) => w.length >= 4);
      return q.includes(cname) || tokens.some((tok) => q.includes(tok));
    });
    if (matchedCat && /quanto|gast|gastei|valor|total|categoria|paguei/.test(q)) {
      const catTxs = monthTxs.filter((tx) => tx.categoryId === matchedCat.id);
      const catTotal = catTxs.reduce((s, tx) => s + (Number(tx.amount) || 0), 0);
      const lim = Number((state.budgets || {})[matchedCat.id]) || 0;
      if (!catTxs.length) {
        return `Não encontrei lançamentos em **${matchedCat.name}** neste mês (${monthName}).`;
      }
      let extra = '';
      if (lim > 0) {
        const pct = Math.round((catTotal / lim) * 100);
        extra = `\nOrçamento definido: ${brl(lim)} (${pct}% usado${pct > 100 ? ' — acima do limite!' : ''}).`;
      }
      return `Em **${matchedCat.name}** (${monthName}), você registrou **${catTxs.length} ${catTxs.length === 1 ? 'lançamento' : 'lançamentos'}** somando **${brl(catTotal)}**.${extra}`;
    }

    // 2. Month overview
    if (/como esta|resumo|meu mes|situacao|fechamento|saldo|sobrou|falta/.test(q)) {
      if (t.count === 0) {
        return `Ainda não há lançamentos em **${monthName}**. Comece registrando seu salário e contas fixas para eu analisar seu mês com precisão.`;
      }
      const status = t.projectedBalance >= 0
        ? `A previsão é fechar no **verde** com **${brl(t.projectedBalance)}**.`
        : `Atenção: a previsão atual fecha no **vermelho** em **${brl(t.projectedBalance)}**. Priorize reduzir gastos variáveis ou revisar pendências.`;
      return `Resumo de **${monthName}**:\n• Entradas: **${brl(t.income)}** (Salário: ${brl(t.salary)} | Extra: ${brl(t.extras)})\n• Pago: **${brl(t.paidExpense)}**\n• Em aberto: **${brl(t.pendingExpense)}**\n• Saldo na conta: **${brl(t.availableBalance)}**\n\n${status}`;
    }

    // 3. Biggest spending categories
    if (/onde gasto|mais gast|maiores gast|vilao|categoria/.test(q)) {
      if (!sortedCats.length) {
        return `Não há saídas lançadas em **${monthName}** ainda.`;
      }
      const top = sortedCats.slice(0, 4).map((x, i) => {
        const pct = t.expense > 0 ? Math.round((x.val / t.expense) * 100) : 0;
        return `${i + 1}. **${x.cat.name}**: ${brl(x.val)} (${pct}%)`;
      }).join('\n');
      return `Seus maiores gastos em **${monthName}** são:\n${top}\n\nDica: definir um teto mensal na aba **Metas** para os 2 primeiros itens costuma gerar a maior economia.`;
    }

    // 4. Credit cards / invoices / installments / loans
    if (/fatura|cartao|credito|parcela|emprestimo|divida/.test(q)) {
      const cards = state.accounts.filter((a) => a.kind === 'credit' || a.kind === 'loan');
      const lines = cards.map((acc) => {
        const monthSum = monthTxs
          .filter((tx) => tx.accountId === acc.id && tx.type === 'expense')
          .reduce((s, tx) => s + (Number(tx.amount) || 0), 0);
        const futSum = state.transactions
          .filter((tx) => tx.accountId === acc.id && tx.type === 'expense' && tx.date && tx.date.slice(0, 7) >= state.currentMonth)
          .reduce((s, tx) => s + (Number(tx.amount) || 0), 0);
        if (monthSum <= 0 && futSum <= 0) return null;
        return `• **${acc.name}**: ${brl(monthSum)} neste mês (total a vencer: ${brl(futSum)})`;
      }).filter(Boolean);

      if (/sair|quitar|rotativo|pagar divida/.test(q)) {
        return `Para sair das dívidas com menos juros:\n1. **Pare de usar o crédito** para gastos do dia a dia até equilibrar o mês.\n2. **Nunca pague só o mínimo** da fatura (juros rotativos são altíssimos).\n3. **Método avalanche**: ataque primeiro a dívida com maior taxa de juros.\n4. Use qualquer renda extra para amortizar parcelas.\n${lines.length ? `\nSuas faturas/empréstimo ativos:\n${lines.join('\n')}` : ''}`;
      }
      if (!lines.length) {
        return `Você não tem faturas ou parcelas em aberto registradas a partir de **${monthName}**.`;
      }
      return `Situação de cartões e empréstimos em **${monthName}**:\n${lines.join('\n')}\n\nPara editar ou excluir parcelas diretamente, abra a aba **Contas**.`;
    }

    // 5. Emergency fund / investments / goals
    if (/reserva|emergencia|meta|objetivo|investi|cdb|tesouro|selic|cdi|guardar/.test(q)) {
      const rec6m = fixedMonthly > 0 ? fixedMonthly * 6 : 0;
      let personal = `Você já acumulou **${brl(totalSaved)}**${totalTarget > 0 ? ` de uma meta total de **${brl(totalTarget)}**` : ''}.`;
      if (rec6m > 0) {
        personal += `\nPelos seus gastos fixos (${brl(fixedMonthly)}/mês), uma reserva ideal de 6 meses fica em torno de **${brl(rec6m)}**.`;
      }
      if (/cdb|tesouro|selic|cdi|onde aplicar|melhor investimento/.test(q)) {
        return `${personal}\n\nPara **reserva de emergência**, priorize segurança e liquidez diária:\n• **Tesouro Selic** (risco soberano)\n• **CDB 100% do CDI com liquidez diária** (protegido pelo FGC)\n• Evite bolsa ou prazos longos para esse dinheiro.`;
      }
      return `${personal}\n\nDica: tente automatizar uma transferência no mesmo dia em que cair seu salário — trate a reserva como uma conta fixa!`;
    }

    // 6. Open bills / paid bills
    if (/em aberto|pendente|a pagar|ja paguei|pago/.test(q)) {
      const openList = monthTxs
        .filter((tx) => tx.type === 'expense' && !tx.paid)
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
      if (!openList.length) {
        return `Excelente! Não há contas pendentes em **${monthName}**. Total pago no mês: **${brl(t.paidExpense)}**.`;
      }
      const preview = openList.slice(0, 5).map((tx) =>
        `• ${tx.description || 'Despesa'} — **${brl(tx.amount)}** (${FinApp.formatDayMonth(tx.date)})`
      ).join('\n');
      return `Você tem **${openList.length} ${openList.length === 1 ? 'conta em aberto' : 'contas em aberto'}** totalizando **${brl(t.pendingExpense)}** (já pagos: ${brl(t.paidExpense)}):\n${preview}${openList.length > 5 ? `\n...e mais ${openList.length - 5}.` : ''}`;
    }

    // 7. Budget rule 50-30-20
    if (/50.?30.?20|regra|dividir salario|dividir renda/.test(q)) {
      const base = t.income > 0 ? t.income : 0;
      const calc = base > 0
        ? `\n\nAplicando na sua entrada atual (**${brl(base)}**):\n• **50% Essenciais**: ${brl(base * 0.5)} (moradia, contas, mercado)\n• **30% Estilo de vida**: ${brl(base * 0.3)} (lazer, delivery, compras)\n• **20% Futuro / Reserva**: ${brl(base * 0.2)}`
        : `\n\nLance sua entrada do mês para eu calcular os valores exatos em R$ para você.`;
      return `A **regra 50-30-20** divide sua renda líquida em três baldes:\n• **50%** necessidades essenciais\n• **30%** desejos e lazer\n• **20%** reserva, investimentos ou quitar dívidas.${calc}`;
    }

    // 8. Saving tips
    if (/economiz|poupar|cortar|sobrar dinheiro|gastar menos/.test(q)) {
      const biggest = sortedCats[0];
      const tipCat = biggest
        ? `Seu maior gasto este mês é **${biggest.cat.name}** (${brl(biggest.val)}). Reduzir só 15% aí já libera **${brl(biggest.val * 0.15)}**.`
        : 'Registre seus gastos por uma semana para identificar pequenos vazamentos.';
      return `5 passos práticos para economizar:\n1. **Pague-se primeiro**: guarde uma parte assim que o salário cair.\n2. **Revisão de assinaturas**: cancele serviços que pouco usa.\n3. **Regra das 48h**: espere dois dias antes de compras não planejadas.\n4. **Teto semanal** para delivery e mercado.\n5. ${tipCat}`;
    }

    // 9. Compound interest / inflation
    if (/juros compostos|inflacao|rendimento|render/.test(q)) {
      if (/inflacao/.test(q)) {
        return `**Inflação** é a perda do poder de compra do dinheiro ao longo do tempo. Dinheiro parado na conta corrente rende zero e vale menos a cada mês — por isso deixar a reserva em um **CDB liquidez diária** ou **Tesouro Selic** ajuda a proteger seu patrimônio.`;
      }
      return `**Juros compostos** são os “juros sobre juros”: seu rendimento também passa a render todo mês. Quanto mais cedo você começar (mesmo com valores pequenos e constantes), maior o efeito bola de neve a seu favor!`;
    }

    // 10. Can I buy / affordability check
    if (/posso comprar|da pra comprar|vale a pena comprar/.test(q)) {
      if (t.projectedBalance > 0) {
        return `Sua previsão de fechamento em **${monthName}** está positiva em **${brl(t.projectedBalance)}**. Antes de comprar:\n• Cabe à vista sem mexer na reserva?\n• É necessidade ou impulso?\n• Se parcelar, as próximas faturas continuam confortáveis?\n\nSe todas forem “sim”, vá em frente!`;
      }
      return `Cuidado: sua previsão atual em **${monthName}** está em **${brl(t.projectedBalance)}**. O ideal agora é esperar o mês voltar ao verde antes de assumir uma nova compra ou parcela.`;
    }

    // 11. Months green vs red
    if (/meses|historico|verde|vermelho/.test(q)) {
      const mSet = new Set();
      for (const tx of state.transactions) {
        if (tx.date && tx.date.length >= 7) mSet.add(tx.date.slice(0, 7));
      }
      const list = Array.from(mSet).sort();
      let g = 0, r = 0;
      for (const mk of list) {
        const mt = FinApp.ui.calcMonthTotals(state.transactions, mk);
        if (mt.count === 0) continue;
        if (mt.projectedBalance > 0) g++;
        else if (mt.projectedBalance < 0) r++;
      }
      return `No histórico lançado até aqui:\n• **${g} ${g === 1 ? 'mês' : 'meses'} no verde**\n• **${r} ${r === 1 ? 'mês' : 'meses'} no vermelho**\n\nAbra a aba **Meses** para ver o gráfico completo ou exportar em PDF.`;
    }

    // 12. Salary
    if (/salario|renda extra|quanto ganho|quanto entrou/.test(q)) {
      return `Em **${monthName}**, suas entradas somam **${brl(t.income)}**:\n• Salário: **${brl(t.salary)}**\n• Renda extra: **${brl(t.extras)}**`;
    }

    // 13. Export PDF / Help
    if (/pdf|relatorio|exportar|ajuda|o que voce faz/.test(q)) {
      return `Posso analisar seus dados do mês e responder dúvidas de finanças! Experimente perguntar:\n• *"Como está meu mês?"*\n• *"Onde gasto mais?"*\n• *"Minhas faturas"*\n• *"Quanto gastei em mercado?"*\n• *"Minha reserva"* ou *"Regra 50-30-20"*\n\nPara gerar o **relatório completo em PDF**, abra **Ajustes → Backup e dados → Exportar relatório completo (PDF)**.`;
    }

    // Friendly fallback with live context
    return `Entendi sua dúvida sobre *"${question}"*. Com base em **${monthName}**, seu saldo na conta é **${brl(t.availableBalance)}**, com **${brl(t.pendingExpense)}** em aberto e **${brl(totalSaved)}** guardados em metas.\n\nTente perguntar algo como *"como está meu mês"*, *"onde gasto mais"*, *"minhas faturas"*, *"como economizar"* ou *"quanto gastei com [categoria]"*!`;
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
    const hello = firstName ? `Olá, **${firstName}**!` : 'Olá!';

    const history = [
      {
        role: 'ai',
        text: `${hello} Sou o **JR Consultor**, sua consultoria financeira personalizada para decisões mais inteligentes. Posso analisar seu mês, faturas, saúde financeira e tirar dúvidas sobre metas e investimentos.`
      }
    ];

    const html = `
      <div class="ai-chat-wrap">
        <p class="ai-disclaimer">JR Consultor · Consultoria inteligente baseada nos seus dados</p>
        <div class="ai-chips">
          ${SUGGESTIONS.map((s) => `<button type="button" class="ai-chip" data-ai-q="${esc(s)}">${esc(s)}</button>`).join('')}
        </div>
        <div class="ai-messages" id="ai-messages"></div>
        <form class="ai-input-bar" id="ai-form">
          <input id="ai-input" type="text" placeholder="Pergunte sobre seus gastos, metas, dívidas..." autocomplete="off" />
          <button type="submit" class="ai-send-btn" aria-label="Enviar pergunta">${SEND_SVG}</button>
        </form>
      </div>
    `;

    openModal('JR Consultor · IA', html);

    const box = document.getElementById('ai-messages');
    const form = document.getElementById('ai-form');
    const input = document.getElementById('ai-input');

    function renderMsgs() {
      if (!box) return;
      box.innerHTML = history.map((m) => `
        <div class="ai-msg ${m.role}">
          ${m.role === 'ai' ? `<span class="ai-avatar">${SPARKLE_SVG}</span>` : ''}
          <div class="ai-bubble">${formatMsgHtml(m.text)}</div>
        </div>
      `).join('');
      box.scrollTop = box.scrollHeight;
    }

    function ask(q) {
      const clean = String(q || '').trim();
      if (!clean) return;
      history.push({ role: 'user', text: clean });
      const answer = buildReply(clean, state);
      history.push({ role: 'ai', text: answer });
      renderMsgs();
      if (input) input.value = '';
    }

    renderMsgs();

    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        ask(input ? input.value : '');
      });
    }

    document.querySelectorAll('[data-ai-q]').forEach((btn) => {
      btn.addEventListener('click', () => ask(btn.dataset.aiQ));
    });
  }

  FinApp.assistant = { open, SPARKLE_SVG };
})();
