(function () {
  const FinApp = (window.FinApp = window.FinApp || {});

  // Contas administradoras (únicas que veem notas internas / evolução do app)
  FinApp.ADMIN_EMAILS = ['barros.rafaela@outlook.com'];

  FinApp.inferGreetingFromName = function (rawName) {
    const clean = String(rawName || '').trim().replace(/\s+/g, ' ');
    if (!clean) return 'Olá';
    const first = clean.split(' ')[0]
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const maleNames = new Set([
      'lucas', 'matheus', 'mateus', 'nicolas', 'nikolas', 'marcos', 'jonas', 'elias',
      'tobias', 'isaias', 'messias', 'jose', 'joao', 'pedro', 'gabriel', 'rafael',
      'daniel', 'miguel', 'arthur', 'davi', 'heitor', 'bernardo', 'samuel', 'enzo',
      'thiago', 'tiago', 'bruno', 'felipe', 'filipe', 'guilherme', 'gustavo', 'henrique',
      'leonardo', 'rodrigo', 'eduardo', 'carlos', 'andre', 'marcelo', 'fernando',
      'ricardo', 'paulo', 'vinicius', 'vitor', 'victor', 'caio', 'igor', 'yuri',
      'alex', 'diego', 'douglas', 'fabio', 'junior', 'leandro', 'renan'
    ]);
    const femaleNames = new Set([
      'alice', 'beatriz', 'raquel', 'carol', 'caroline', 'karol', 'ingrid', 'ester',
      'esther', 'rute', 'ruth', 'noemi', 'iris', 'tais', 'thais', 'lilian', 'karen',
      'yasmin', 'iassmin', 'emily', 'nicole', 'isabel', 'isabelle', 'isabele', 'aline',
      'simone', 'denise', 'elaine', 'cristiane', 'viviane', 'regiane', 'rosane',
      'solange', 'luciane', 'tatiane', 'daiane', 'josiane', 'fabiane', 'mariane',
      'janaina', 'rafaela', 'maria', 'ana', 'julia', 'sofia', 'sophia', 'laura'
    ]);
    if (femaleNames.has(first)) return 'Bem-vinda';
    if (maleNames.has(first)) return 'Bem-vindo';
    if (first.endsWith('a')) return 'Bem-vinda';
    if (first.endsWith('o')) return 'Bem-vindo';
    return 'Olá';
  };

  FinApp.resolveGreeting = function (profile, fallbackName) {
    const p = profile || {};
    if (p.sex === 'F') return 'Bem-vinda';
    if (p.sex === 'M') return 'Bem-vindo';
    if (p.sex === 'O') return 'Olá';
    const name = String(p.name || fallbackName || '').trim();
    if (name) return FinApp.inferGreetingFromName(name);
    if (p.greeting === 'Bem-vinda' || p.greeting === 'Bem-vindo') return p.greeting;
    return 'Olá';
  };

  FinApp.TAB_META = {
    resumo: {
      title: 'JR Finance',
      subtitle: 'Resumo do mês',
      color: '#0B2A4A',
      showMonthNav: true
    },
    lancamentos: {
      title: 'Extrato',
      subtitle: 'Entradas e saídas detalhadas',
      color: '#0D4F3E',
      showMonthNav: true
    },
    contas: {
      title: 'Contas e Cartões',
      subtitle: 'Faturas, limites e empréstimo',
      color: '#12505A',
      showMonthNav: true
    },
    metas: {
      title: 'Metas e Investimentos',
      subtitle: 'Reserva, objetivos e patrimônio',
      color: '#7E5F14',
      showMonthNav: true
    },
    historico: {
      title: 'Meses',
      subtitle: 'Evolução mensal',
      color: '#1B4358',
      showMonthNav: false
    },
    ajustes: {
      title: 'Ajustes',
      subtitle: 'Categorias e conta',
      color: '#1F2F42',
      showMonthNav: false
    }
  };

  // Minimal Lucide-style monochrome SVG icons (uniform stroke, 100% offline)
  const SVG_ATTR = 'viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
  FinApp.UI_ICONS = {
    home: `<svg ${SVG_ATTR}><path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M9 22V12h6v10"/></svg>`,
    zap: `<svg ${SVG_ATTR}><path d="M13 2 3 14h8l-1 8 10-12h-8Z"/></svg>`,
    droplet: `<svg ${SVG_ATTR}><path d="M12 2.7s6 6.7 6 11a6 6 0 1 1-12 0c0-4.3 6-11 6-11Z"/></svg>`,
    wifi: `<svg ${SVG_ATTR}><path d="M5 12.6a10 10 0 0 1 14 0"/><path d="M8.5 16.1a5 5 0 0 1 7 0"/><path d="M2 9a15 15 0 0 1 20 0"/><circle cx="12" cy="19" r=".8" fill="currentColor" stroke="none"/></svg>`,
    phone: `<svg ${SVG_ATTR}><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/></svg>`,
    broom: `<svg ${SVG_ATTR}><path d="m14 4-4 8"/><path d="M6 14h12l-1.5 6h-9Z"/><path d="M8 20v2"/><path d="M12 20v2"/><path d="M16 20v2"/></svg>`,
    sofa: `<svg ${SVG_ATTR}><path d="M20 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v3"/><path d="M2 11a2 2 0 0 1 4 0v3h12v-3a2 2 0 0 1 4 0v5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z"/><path d="M4 18v2"/><path d="M20 18v2"/></svg>`,
    cart: `<svg ${SVG_ATTR}><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.6 11.2a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 2-1.5L21 7H6"/></svg>`,
    utensils: `<svg ${SVG_ATTR}><path d="M4 3v7a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2V3"/><path d="M6.5 12v9"/><path d="M17 3v18"/><path d="M17 3c2 0 3 2 3 5v3h-3"/></svg>`,
    file: `<svg ${SVG_ATTR}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/></svg>`,
    card: `<svg ${SVG_ATTR}><rect x="2" y="5" width="20" height="14" rx="2.5"/><path d="M2 10h20"/><path d="M6 15h4"/></svg>`,
    car: `<svg ${SVG_ATTR}><path d="M5 17H3v-5l2-5h14l2 5v5h-2"/><circle cx="7.5" cy="17.5" r="2"/><circle cx="16.5" cy="17.5" r="2"/><path d="M9.5 17.5h5"/></svg>`,
    health: `<svg ${SVG_ATTR}><path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10Z"/></svg>`,
    sparkles: `<svg ${SVG_ATTR}><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z"/><path d="M19 3v3"/><path d="M20.5 4.5h-3"/></svg>`,
    tv: `<svg ${SVG_ATTR}><rect x="2" y="7" width="20" height="14" rx="2"/><path d="m8 2 4 5 4-5"/></svg>`,
    shield: `<svg ${SVG_ATTR}><path d="M12 2 4 5v6c0 5 3.5 9.5 8 11 4.5-1.5 8-6 8-11V5Z"/><path d="m9 12 2 2 4-4"/></svg>`,
    box: `<svg ${SVG_ATTR}><path d="m21 8-9-5-9 5v8l9 5 9-5Z"/><path d="M3 8l9 5 9-5"/><path d="M12 13v8"/></svg>`,
    briefcase: `<svg ${SVG_ATTR}><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M3 13h18"/></svg>`,
    undo: `<svg ${SVG_ATTR}><path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-2"/></svg>`,
    bank: `<svg ${SVG_ATTR}><path d="m3 10 9-6 9 6Z"/><path d="M5 10v8"/><path d="M10 10v8"/><path d="M14 10v8"/><path d="M19 10v8"/><path d="M3 20h18"/></svg>`,
    plus: `<svg ${SVG_ATTR}><path d="M12 5v14"/><path d="M5 12h14"/></svg>`,
    dumbbell: `<svg ${SVG_ATTR}><path d="M6.5 6.5v11"/><path d="M17.5 6.5v11"/><path d="M3.5 9v6"/><path d="M20.5 9v6"/><path d="M6.5 12h11"/></svg>`,
    bag: `<svg ${SVG_ATTR}><path d="M6 8h12l1 12H5Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>`,
    flower: `<svg ${SVG_ATTR}><circle cx="12" cy="12" r="2.5"/><path d="M12 4a3 3 0 0 1 2.5 4.7A3 3 0 0 1 19 12a3 3 0 0 1-4.5 3.3A3 3 0 0 1 12 20a3 3 0 0 1-2.5-4.7A3 3 0 0 1 5 12a3 3 0 0 1 4.5-3.3A3 3 0 0 1 12 4Z"/></svg>`,
    scissors: `<svg ${SVG_ATTR}><circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><path d="M20 4 8.1 15.9"/><path d="M14.5 14.5 20 20"/><path d="M8.1 8.1 12 12"/></svg>`,
    plane: `<svg ${SVG_ATTR}><path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2l-1.3 1.3 6 3.5-3.5 3.5-2.5-.5-1 1 3 2 2 3 1-1-.5-2.5 3.5-3.5 3.5 6Z"/></svg>`,
    grad: `<svg ${SVG_ATTR}><path d="m22 10-10-5-10 5 10 5Z"/><path d="M6 12v5c0 2 3 3 6 3s6-1 6-3v-5"/></svg>`,
    trending: `<svg ${SVG_ATTR}><path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/></svg>`,
    target: `<svg ${SVG_ATTR}><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/></svg>`,
    repeat: `<svg ${SVG_ATTR}><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>`,
    cash: `<svg ${SVG_ATTR}><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/></svg>`,
    pix: `<svg ${SVG_ATTR}><path d="m12 3 5.5 5.5a2 2 0 0 1 0 2.8L12 16.8l-5.5-5.5a2 2 0 0 1 0-2.8Z"/><path d="m12 7.2 5.5 5.5a2 2 0 0 1 0 2.8L12 21l-5.5-5.5a2 2 0 0 1 0-2.8Z"/></svg>`,
    trash: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>`,
    edit: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
    eye: `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.1 12.3a1 1 0 0 1 0-.6C3.4 7.5 7.4 4.5 12 4.5s8.6 3 9.9 7.2a1 1 0 0 1 0 .6c-1.3 4.2-5.3 7.2-9.9 7.2s-8.6-3-9.9-7.2Z"/><circle cx="12" cy="12" r="3"/></svg>`,
    eyeOff: `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.7 5.1A10 10 0 0 1 12 5c4.6 0 8.6 3 9.9 7.2a1 1 0 0 1 0 .6 11 11 0 0 1-2.6 4.1"/><path d="M6.6 6.6A11.3 11.3 0 0 0 2.1 11.7a1 1 0 0 0 0 .6C3.4 16.5 7.4 19.5 12 19.5a9.9 9.9 0 0 0 4.8-1.2"/><path d="M14.1 14.1a3 3 0 0 1-4.2-4.2"/><path d="m2 2 20 20"/></svg>`,
    tag: `<svg ${SVG_ATTR}><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8Z"/><circle cx="7" cy="7" r="1.2" fill="currentColor" stroke="none"/></svg>`
  };

  FinApp.detectCategoryIconKey = function (cat) {
    const clean = String((cat && cat.name) || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const id = String((cat && cat.id) || '').toLowerCase();
    if (id === 'cat-salario' || /salario|holerite/.test(clean)) return 'briefcase';
    if (id === 'cat-extra' || /extra|freelance/.test(clean)) return 'trending';
    if (id === 'cat-cashback' || /cashback|estorno|reembolso/.test(clean)) return 'undo';
    if (id === 'cat-resgate' || /resgate/.test(clean)) return 'bank';
    if (id === 'cat-outros-in') return 'plus';
    if (id === 'cat-moradia' || /aluguel|moradia|condominio|iptu/.test(clean)) return 'home';
    if (id === 'cat-energia' || /energia|luz/.test(clean)) return 'zap';
    if (id === 'cat-agua' || /agua|gas/.test(clean)) return 'droplet';
    if (id === 'cat-internet' || /internet|wifi|fibra/.test(clean)) return 'wifi';
    if (id === 'cat-celular' || /celular|telefone|plano/.test(clean)) return 'phone';
    if (id === 'cat-faxineira' || /servico.*geral|faxina|limpeza/.test(clean)) return 'broom';
    if (id === 'cat-casa' || /casa|manutencao|reforma|movel/.test(clean)) return 'sofa';
    if (id === 'cat-mercado' || /mercado|alimentacao|feira/.test(clean)) return 'cart';
    if (id === 'cat-delivery' || /restaurante|delivery|ifood|lanche|padaria/.test(clean)) return 'utensils';
    if (id === 'cat-emprestimo' || /emprestimo|financiamento|divida/.test(clean)) return 'file';
    if (id === 'cat-cartao' || /cartao|fatura/.test(clean)) return 'card';
    if (id === 'cat-transporte' || /transporte|uber|gasolina|combustivel|carro/.test(clean)) return 'car';
    if (id === 'cat-saude' || /saude|farmacia|medico|consulta|dentista/.test(clean)) return 'health';
    if (id === 'cat-lazer' || /lazer|cinema|festa|show/.test(clean)) return 'sparkles';
    if (id === 'cat-assinaturas' || /assinatura|streaming|netflix|spotify/.test(clean)) return 'tv';
    if (id === 'cat-reserva' || /poupanca|reserva|investimento/.test(clean)) return 'shield';
    if (/academia|personal|crossfit|treino|pilates/.test(clean)) return 'dumbbell';
    if (/parcelada|compra|shopping|roupa/.test(clean)) return 'bag';
    if (/perfume|cosmetico|maquiagem|skincare/.test(clean)) return 'flower';
    if (/salao|beleza|cabelo|unha|estetica/.test(clean)) return 'scissors';
    if (/viagem|ferias|hotel/.test(clean)) return 'plane';
    if (/escola|faculdade|curso|estudo/.test(clean)) return 'grad';
    if (id === 'cat-outros-out' || /outro/.test(clean)) return 'box';
    return 'tag';
  };

  FinApp.renderCategoryIcon = function (cat, size) {
    const key = FinApp.detectCategoryIconKey(cat);
    const svg = FinApp.UI_ICONS[key] || FinApp.UI_ICONS.tag;
    if (!size) return svg;
    return svg.replace('width="18" height="18"', `width="${size}" height="${size}"`);
  };

  FinApp.renderUiIcon = function (key, size) {
    const svg = FinApp.UI_ICONS[key] || FinApp.UI_ICONS.tag;
    if (!size) return svg;
    return svg.replace('width="18" height="18"', `width="${size}" height="${size}"`);
  };

  FinApp.DEFAULT_ACCOUNTS = [
    { id: 'acc-bradesco', name: 'Bradesco', role: 'Conta / Salário', kind: 'checking', color: '#CC092F', initial: 'BR', logoKey: 'bradesco' },
    { id: 'acc-card-bradesco', name: 'Bradesco Crédito', role: 'Cartão de crédito', kind: 'credit', color: '#B00024', initial: 'BR', logoKey: 'bradesco', limit: 2500, closingDay: 18, dueDay: 25 },
    { id: 'acc-bb', name: 'Banco do Brasil', role: 'Cartão de crédito', kind: 'credit', color: '#F8D117', initial: 'BB', logoKey: 'bb', limit: 2000, closingDay: 15, dueDay: 22 },
    { id: 'acc-nubank', name: 'Nubank', role: 'Cartão de crédito', kind: 'credit', color: '#820AD1', initial: 'NU', logoKey: 'nubank', limit: 4500, closingDay: 5, dueDay: 12 },
    { id: 'acc-picpay', name: 'PicPay', role: 'Cartão de crédito', kind: 'credit', color: '#11C76F', initial: 'PP', logoKey: 'picpay', limit: 3000, closingDay: 10, dueDay: 17 },
    { id: 'acc-mp', name: 'Mercado Pago', role: 'Cartão de crédito', kind: 'credit', color: '#009EE3', initial: 'MP', logoKey: 'mercadopago', limit: 1800, closingDay: 8, dueDay: 15 },
    { id: 'acc-ml', name: 'Mercado Livre', role: 'Empréstimo', kind: 'loan', color: '#FFE600', initial: 'ML', logoKey: 'mercadolivre', dueDay: 15 },
    { id: 'acc-carteira', name: 'Dinheiro', role: 'Carteira física', kind: 'cash', color: '#334155', initial: 'R$', logoKey: 'cash' }
  ];

  // Ícones minimalistas estilo fintech (tipografia limpa + gradientes sóbrios, 100% offline)
  FinApp.BANK_LOGOS = {
    bradesco: `<svg viewBox="0 0 48 48" width="46" height="46" aria-hidden="true">
      <defs>
        <linearGradient id="lg-br" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#C8102E"/>
          <stop offset="100%" stop-color="#8B0A1F"/>
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="14" fill="url(#lg-br)"/>
      <rect x="0.75" y="0.75" width="46.5" height="46.5" rx="13.25" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="1.5"/>
      <text x="24" y="30.5" text-anchor="middle" fill="#FFFFFF" font-family="'Plus Jakarta Sans', system-ui, sans-serif" font-size="18.5" font-weight="800" letter-spacing="-0.8">Br</text>
      <rect x="16" y="35" width="16" height="2.2" rx="1.1" fill="rgba(255,255,255,0.55)"/>
    </svg>`,
    bb: `<svg viewBox="0 0 48 48" width="46" height="46" aria-hidden="true">
      <defs>
        <linearGradient id="lg-bb" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#0038A8"/>
          <stop offset="100%" stop-color="#001E5C"/>
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="14" fill="url(#lg-bb)"/>
      <rect x="0.75" y="0.75" width="46.5" height="46.5" rx="13.25" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="1.5"/>
      <text x="24" y="30.5" text-anchor="middle" fill="#F8D117" font-family="'Plus Jakarta Sans', system-ui, sans-serif" font-size="18" font-weight="800" letter-spacing="-0.6">BB</text>
      <rect x="16" y="35" width="16" height="2.2" rx="1.1" fill="#F8D117" fill-opacity="0.75"/>
    </svg>`,
    nubank: `<svg viewBox="0 0 48 48" width="46" height="46" aria-hidden="true">
      <defs>
        <linearGradient id="lg-nu" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#9A2EE6"/>
          <stop offset="100%" stop-color="#5E089E"/>
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="14" fill="url(#lg-nu)"/>
      <rect x="0.75" y="0.75" width="46.5" height="46.5" rx="13.25" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="1.5"/>
      <text x="24" y="31.5" text-anchor="middle" fill="#FFFFFF" font-family="'Plus Jakarta Sans', system-ui, sans-serif" font-size="22" font-weight="700" letter-spacing="-1.6">nu</text>
    </svg>`,
    picpay: `<svg viewBox="0 0 48 48" width="46" height="46" aria-hidden="true">
      <defs>
        <linearGradient id="lg-pp" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#14B86B"/>
          <stop offset="100%" stop-color="#0B7D48"/>
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="14" fill="url(#lg-pp)"/>
      <rect x="0.75" y="0.75" width="46.5" height="46.5" rx="13.25" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="1.5"/>
      <text x="24" y="30.5" text-anchor="middle" fill="#FFFFFF" font-family="'Plus Jakarta Sans', system-ui, sans-serif" font-size="18.5" font-weight="800" letter-spacing="-0.8">PP</text>
      <rect x="16" y="35" width="16" height="2.2" rx="1.1" fill="rgba(255,255,255,0.55)"/>
    </svg>`,
    mercadopago: `<svg viewBox="0 0 48 48" width="46" height="46" aria-hidden="true">
      <defs>
        <linearGradient id="lg-mp" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#009EE3"/>
          <stop offset="100%" stop-color="#006A99"/>
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="14" fill="url(#lg-mp)"/>
      <rect x="0.75" y="0.75" width="46.5" height="46.5" rx="13.25" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="1.5"/>
      <text x="24" y="30.5" text-anchor="middle" fill="#FFFFFF" font-family="'Plus Jakarta Sans', system-ui, sans-serif" font-size="17" font-weight="800" letter-spacing="-0.6">MP</text>
      <rect x="16" y="35" width="16" height="2.2" rx="1.1" fill="rgba(255,255,255,0.55)"/>
    </svg>`,
    mercadolivre: `<svg viewBox="0 0 48 48" width="46" height="46" aria-hidden="true">
      <defs>
        <linearGradient id="lg-ml" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#2D3277"/>
          <stop offset="100%" stop-color="#191C47"/>
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="14" fill="url(#lg-ml)"/>
      <rect x="0.75" y="0.75" width="46.5" height="46.5" rx="13.25" fill="none" stroke="rgba(255,230,0,0.35)" stroke-width="1.5"/>
      <text x="24" y="30.5" text-anchor="middle" fill="#FFE600" font-family="'Plus Jakarta Sans', system-ui, sans-serif" font-size="17.5" font-weight="800" letter-spacing="-0.6">ML</text>
      <rect x="16" y="35" width="16" height="2.2" rx="1.1" fill="#FFE600" fill-opacity="0.75"/>
    </svg>`,
    cash: `<svg viewBox="0 0 48 48" width="46" height="46" aria-hidden="true">
      <defs>
        <linearGradient id="lg-cash" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#334155"/>
          <stop offset="100%" stop-color="#0F172A"/>
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="14" fill="url(#lg-cash)"/>
      <rect x="0.75" y="0.75" width="46.5" height="46.5" rx="13.25" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="1.5"/>
      <text x="24" y="30.5" text-anchor="middle" fill="#FFFFFF" font-family="'Plus Jakarta Sans', system-ui, sans-serif" font-size="16.5" font-weight="800" letter-spacing="-0.4">R$</text>
    </svg>`
  };

  FinApp.detectLogoKey = function (acc) {
    if (acc && acc.logoKey && FinApp.BANK_LOGOS[acc.logoKey]) return acc.logoKey;
    const id = String((acc && acc.id) || '').toLowerCase();
    const name = String((acc && acc.name) || '').toLowerCase();
    if (id.includes('bradesco') || name.includes('bradesco')) return 'bradesco';
    if (id.includes('acc-bb') || name.includes('brasil') || name === 'bb') return 'bb';
    if (id.includes('nubank') || name.includes('nubank')) return 'nubank';
    if (id.includes('picpay') || name.includes('picpay') || name.includes('pickpay')) return 'picpay';
    if (id.includes('acc-mp') || name.includes('mercado pago')) return 'mercadopago';
    if (id.includes('acc-ml') || name.includes('mercado livre')) return 'mercadolivre';
    if (id.includes('carteira') || (acc && acc.kind === 'cash') || name.includes('dinheiro')) return 'cash';
    return null;
  };

  FinApp.renderAccountAvatar = function (acc) {
    const key = FinApp.detectLogoKey(acc);
    if (key && FinApp.BANK_LOGOS[key]) {
      return `<div class="account-avatar logo-svg">${FinApp.BANK_LOGOS[key]}</div>`;
    }
    const initials = FinApp.escapeHtml(acc.initial || (acc.name || '??').slice(0, 2).toUpperCase());
    return `<div class="account-avatar" style="background:${FinApp.escapeHtml(acc.color || '#1E3A8A')}">${initials}</div>`;
  };

  FinApp.PAYMENT_METHODS = [
    { id: 'pix', label: 'Via Pix', short: 'Via Pix', icon: '⚡', svgKey: 'pix' },
    { id: 'credit', label: 'Cartão de crédito', short: 'Crédito', icon: '💳', svgKey: 'card' },
    { id: 'debit', label: 'Cartão de débito', short: 'Débito', icon: '🏧', svgKey: 'card' },
    { id: 'cash', label: 'Dinheiro', short: 'Dinheiro', icon: '💵', svgKey: 'cash' },
    { id: 'boleto', label: 'Boleto', short: 'Boleto', icon: '🧾', svgKey: 'file' },
    { id: 'transfer', label: 'Transferência / Salário', short: 'Transf.', icon: '🏦', svgKey: 'bank' }
  ];

  FinApp.getPaymentMethod = function (id) {
    return FinApp.PAYMENT_METHODS.find((p) => p.id === id) || FinApp.PAYMENT_METHODS[0];
  };

  FinApp.DEFAULT_CATEGORIES = [
    // Receitas
    { id: 'cat-salario', name: 'Salário', type: 'income', color: '#059669', icon: '💼' },
    { id: 'cat-extra', name: 'Renda Extra', type: 'income', color: '#10B981', icon: '✨' },
    { id: 'cat-cashback', name: 'Cashback / Estorno', type: 'income', color: '#14B8A6', icon: '↩️' },
    { id: 'cat-resgate', name: 'Resgate da Reserva', type: 'income', color: '#0284C7', icon: '🏦' },
    { id: 'cat-outros-in', name: 'Outros (Entrada)', type: 'income', color: '#16A34A', icon: '➕' },

    // Despesas (focadas em casa, contas fixas e empréstimos)
    { id: 'cat-moradia', name: 'Moradia / Aluguel', type: 'expense', color: '#1E3A8A', icon: '🏠' },
    { id: 'cat-energia', name: 'Energia', type: 'expense', color: '#D97706', icon: '⚡' },
    { id: 'cat-agua', name: 'Água / Gás', type: 'expense', color: '#0284C7', icon: '💧' },
    { id: 'cat-internet', name: 'Internet', type: 'expense', color: '#2563EB', icon: '🌐' },
    { id: 'cat-celular', name: 'Plano de celular', type: 'expense', color: '#0891B2', icon: '📱' },
    { id: 'cat-faxineira', name: 'Serviços gerais', type: 'expense', color: '#0D9488', icon: '🧹' },
    { id: 'cat-casa', name: 'Casa / Manutenção', type: 'expense', color: '#4F46E5', icon: '🛋️' },
    { id: 'cat-mercado', name: 'Mercado / Alimentação', type: 'expense', color: '#EA580C', icon: '🛒' },
    { id: 'cat-delivery', name: 'Restaurantes / Delivery', type: 'expense', color: '#E11D48', icon: '🍽️' },
    { id: 'cat-emprestimo', name: 'Empréstimo', type: 'expense', color: '#B45309', icon: '📄' },
    { id: 'cat-cartao', name: 'Cartão / Fatura', type: 'expense', color: '#7C3AED', icon: '💳' },
    { id: 'cat-transporte', name: 'Transporte', type: 'expense', color: '#475569', icon: '🚗' },
    { id: 'cat-saude', name: 'Saúde / Farmácia', type: 'expense', color: '#DC2626', icon: '💊' },
    { id: 'cat-lazer', name: 'Lazer', type: 'expense', color: '#9333EA', icon: '🎉' },
    { id: 'cat-assinaturas', name: 'Assinaturas', type: 'expense', color: '#6366F1', icon: '📺' },
    { id: 'cat-reserva', name: 'Poupança / Reserva', type: 'expense', color: '#059669', icon: '🐷' },
    { id: 'cat-outros-out', name: 'Outros (Saída)', type: 'expense', color: '#64748B', icon: '📦' }
  ];

  FinApp.SWATCH_COLORS = [
    '#0F2544', '#1E3A5F', '#1A4B5C', '#1F5648', '#2B3354',
    '#26325C', '#334155', '#475569', '#5B4B8A', '#7C2D3C',
    '#8B4513', '#155E75', '#2F6F4E', '#64748B'
  ];

  FinApp.ACCOUNT_ROLE_LABELS = {
    checking: 'Conta corrente / Salário',
    credit: 'Cartão de crédito',
    loan: 'Empréstimo',
    savings: 'Poupança / Reserva',
    cash: 'Carteira / Dinheiro'
  };

  FinApp.MONTH_NAMES = [
    'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'
  ];

  FinApp.MONTH_SHORT = [
    'jan', 'fev', 'mar', 'abr', 'mai', 'jun',
    'jul', 'ago', 'set', 'out', 'nov', 'dez'
  ];

  FinApp.uid = function (prefix) {
    return `${prefix || 'id'}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  };

  FinApp.todayISO = function () {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  FinApp.currentMonthKey = function () {
    return FinApp.todayISO().slice(0, 7);
  };

  FinApp.shiftMonth = function (monthKey, delta) {
    const [y, m] = monthKey.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };

  FinApp.formatMonthLabel = function (monthKey, capFirst) {
    const [y, m] = monthKey.split('-').map(Number);
    const label = `${FinApp.MONTH_NAMES[m - 1]} de ${y}`;
    return capFirst ? (label.charAt(0).toUpperCase() + label.slice(1)) : label;
  };

  FinApp.formatMonthShort = function (monthKey) {
    const [, m] = monthKey.split('-').map(Number);
    return FinApp.MONTH_SHORT[m - 1];
  };

  FinApp.formatMonthShortYear = function (monthKey) {
    const [y, m] = monthKey.split('-').map(Number);
    return `${FinApp.MONTH_SHORT[m - 1]}/${String(y).slice(-2)}`;
  };

  FinApp.addMonthsToDate = function (isoDate, deltaMonths) {
    const [y, m, d] = (isoDate || FinApp.todayISO()).split('-').map(Number);
    const targetMonthDate = new Date(y, m - 1 + deltaMonths, 1);
    const lastDay = new Date(targetMonthDate.getFullYear(), targetMonthDate.getMonth() + 1, 0).getDate();
    const clampedDay = Math.min(d || 1, lastDay);
    const ry = targetMonthDate.getFullYear();
    const rm = String(targetMonthDate.getMonth() + 1).padStart(2, '0');
    const rd = String(clampedDay).padStart(2, '0');
    return `${ry}-${rm}-${rd}`;
  };

  FinApp.formatDateBR = function (isoDate) {
    if (!isoDate) return '';
    const [y, m, d] = isoDate.split('-');
    return `${d}/${m}/${y}`;
  };

  FinApp.formatDayMonth = function (isoDate) {
    if (!isoDate) return '';
    const [, m, d] = isoDate.split('-');
    return `${d}/${m}`;
  };

  FinApp.formatBRL = function (value, showSign) {
    const raw = FinApp.toAmount ? FinApp.toAmount(value) : (Number(value) || 0);
    const num = Math.abs(raw) < 0.005 ? 0 : raw;
    const abs = Math.abs(num);
    const formatted = abs.toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    });
    if (showSign) {
      if (num > 0) return `+ ${formatted}`;
      if (num < 0) return `- ${formatted}`;
      return formatted;
    }
    return num < 0 ? `-${formatted}` : formatted;
  };

  FinApp.parseMoneyInput = function (raw) {
    if (typeof raw === 'number') {
      return Number.isFinite(raw) ? Math.round(raw * 100) / 100 : NaN;
    }
    const str = String(raw || '').trim().replace(/R\$/gi, '').replace(/\s/g, '');
    if (!str) return NaN;
    let normalized = str;
    if (str.includes(',') && str.includes('.')) {
      if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
        normalized = str.replace(/\./g, '').replace(',', '.');
      } else {
        normalized = str.replace(/,/g, '');
      }
    } else if (str.includes(',')) {
      normalized = str.replace(',', '.');
    } else if (/^-?\d{1,3}(\.\d{3})+$/.test(str)) {
      normalized = str.replace(/\./g, '');
    }
    const val = Number(normalized);
    return Number.isFinite(val) ? Math.round(val * 100) / 100 : NaN;
  };

  FinApp.toAmount = function (raw) {
    const v = FinApp.parseMoneyInput(raw);
    return Number.isFinite(v) ? v : 0;
  };

  FinApp.formatMoneyInput = function (raw) {
    const v = FinApp.toAmount(raw);
    if (!Number.isFinite(v) || v === 0) return '';
    return v.toFixed(2).replace('.', ',');
  };

  FinApp.escapeHtml = function (str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };

  FinApp.CATEGORY_EMOJI_PICKER = [
    '🏠', '⚡', '💧', '🌐', '📱', '🧹', '🛋️', '🛒', '🍽️', '📄',
    '💳', '🚗', '⛽', '💊', '🎉', '📺', '🐷', '📦', '🏋️', '💪',
    '🌸', '💇‍♀️', '🛍️', '✈️', '🎓', '🐾', '👗', '💄', '🎁', '🛡️',
    '💼', '✨', '↩️', '🏦', '➕', '📈', '🎯', '💻', '🏥', '👶'
  ];

  FinApp.suggestCategoryIcon = function (name, currentIcon) {
    const clean = String(name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const rules = [
      [/academia|crossfit|treino|gym/, '🏋️'],
      [/personal|coach|pilates|yoga/, '💪'],
      [/perfume|cosmetico|maquiagem|skincare/, '🌸'],
      [/salao|beleza|cabelo|unha|manicure|estetica|sobrancelha/, '💇‍♀️'],
      [/parcelada|compra|shopping|roupa|loja/, '🛍️'],
      [/viagem|ferias|hotel|passagem/, '✈️'],
      [/pet|racao|veterinario|cachorro|gato/, '🐾'],
      [/escola|faculdade|curso|livro|estudo/, '🎓'],
      [/uber|combustivel|gasolina|estacionamento|carro|moto/, '🚗'],
      [/internet|wifi|fibra/, '🌐'],
      [/celular|telefone|plano/, '📱'],
      [/energia|luz/, '⚡'],
      [/agua|gas/, '💧'],
      [/servico.*geral|faxina|limpeza|diarista/, '🧹'],
      [/aluguel|moradia|condominio|iptu/, '🏠'],
      [/casa|manutencao|reforma|movel/, '🛋️'],
      [/mercado|supermercado|alimentacao|feira/, '🛒'],
      [/restaurante|delivery|ifood|lanche|padaria|cafe/, '🍽️'],
      [/saude|farmacia|medico|consulta|dentista|exame/, '💊'],
      [/emprestimo|financiamento|divida/, '📄'],
      [/cartao|fatura/, '💳'],
      [/assinatura|streaming|netflix|spotify/, '📺'],
      [/lazer|cinema|festa|bar|show/, '🎉'],
      [/poupanca|reserva|investimento|cdb|tesouro/, '🐷'],
      [/salario|pagamento|holerite/, '💼'],
      [/extra|freelance|bico|venda/, '✨'],
      [/cashback|estorno|reembolso/, '↩️'],
      [/resgate/, '🏦']
    ];
    for (const [re, ico] of rules) {
      if (re.test(clean)) return ico;
    }
    return currentIcon || '📌';
  };

  FinApp.INVESTMENT_KINDS = [
    { id: 'reserva', label: 'Reserva de emergência', icon: 'shield', color: '#1F5648' },
    { id: 'viagem', label: 'Viagem', icon: 'plane', color: '#1A4B5C' },
    { id: 'compra', label: 'Compra planejada', icon: 'bag', color: '#2B3354' },
    { id: 'casa', label: 'Casa / Reforma', icon: 'home', color: '#0F2544' },
    { id: 'investimento', label: 'Investimento / CDB', icon: 'trending', color: '#1F5648' },
    { id: 'educacao', label: 'Estudos / Cursos', icon: 'grad', color: '#26325C' },
    { id: 'outro', label: 'Outro objetivo', icon: 'target', color: '#334155' }
  ];

  FinApp.buildDemoInvestments = function () {
    return [
      { id: 'demo-inv-reserva', name: 'Reserva de emergência (ex.)', kind: 'reserva', icon: 'shield', color: '#1F5648', currentAmount: 3500, targetAmount: 15000, notes: 'Segurança de 6 meses', isDemo: true },
      { id: 'demo-inv-viagem', name: 'Viagem de férias (ex.)', kind: 'viagem', icon: 'plane', color: '#1A4B5C', currentAmount: 850, targetAmount: 4000, notes: 'Próxima viagem planejada', isDemo: true },
      { id: 'demo-inv-compra', name: 'Compra planejada (ex.)', kind: 'compra', icon: 'bag', color: '#2B3354', currentAmount: 400, targetAmount: 2000, notes: 'Comprar à vista sem parcelas', isDemo: true }
    ];
  };

  FinApp.buildDemoBudgets = function () {
    return {
      'cat-moradia': 1500,
      'cat-mercado': 700,
      'cat-energia': 280,
      'cat-internet': 120,
      'cat-celular': 80,
      'cat-faxineira': 350,
      'cat-lazer': 250,
      'cat-saude': 200
    };
  };

  FinApp.buildDemoReserveConfig = function () {
    return { targetAmount: 15000, autoMonths: 6, initialBalance: 3500 };
  };

  FinApp.buildDemoRecurring = function () {
    return [
      { id: 'demo-rec-salario', type: 'income', description: 'Salário mensal', amount: 4600, categoryId: 'cat-salario', accountId: 'acc-bradesco', paymentMethod: 'transfer', dayOfMonth: 5, active: true, isDemo: true },
      { id: 'demo-rec-aluguel', type: 'expense', description: 'Aluguel e condomínio', amount: 1450, categoryId: 'cat-moradia', accountId: 'acc-bradesco', paymentMethod: 'boleto', dayOfMonth: 6, active: true, isDemo: true },
      { id: 'demo-rec-energia', type: 'expense', description: 'Conta de energia', amount: 245, categoryId: 'cat-energia', accountId: 'acc-bradesco', paymentMethod: 'pix', dayOfMonth: 10, active: true, isDemo: true },
      { id: 'demo-rec-internet', type: 'expense', description: 'Internet residencial', amount: 99.9, categoryId: 'cat-internet', accountId: 'acc-bradesco', paymentMethod: 'pix', dayOfMonth: 10, active: true, isDemo: true },
      { id: 'demo-rec-celular', type: 'expense', description: 'Plano de celular', amount: 59.9, categoryId: 'cat-celular', accountId: 'acc-bradesco', paymentMethod: 'pix', dayOfMonth: 11, active: true, isDemo: true },
      { id: 'demo-rec-faxineira', type: 'expense', description: 'Serviços gerais', amount: 320, categoryId: 'cat-faxineira', accountId: 'acc-bradesco', paymentMethod: 'pix', dayOfMonth: 12, active: true, isDemo: true }
    ];
  };

  FinApp.buildDemoTransactions = function () {
    const m0 = FinApp.currentMonthKey();
    const m1 = FinApp.shiftMonth(m0, -1);
    const m2 = FinApp.shiftMonth(m0, -2);
    const list = [];

    const mk = (month, day, type, amount, desc, categoryId, accountId, paid = true, paymentMethod = 'pix', recurringId = undefined) => {
      list.push({
        id: FinApp.uid('demo'),
        type,
        amount,
        description: desc,
        categoryId,
        accountId,
        paymentMethod,
        recurringId,
        date: `${month}-${String(day).padStart(2, '0')}`,
        paid,
        notes: '',
        isDemo: true,
        createdAt: Date.now()
      });
    };

    const mkInstallments = (startMonth, day, count, perInstallment, baseDesc, categoryId, accountId, paymentMethod = 'credit') => {
      const groupId = FinApp.uid('grp');
      for (let i = 0; i < count; i++) {
        const mkMonth = FinApp.shiftMonth(startMonth, i);
        list.push({
          id: FinApp.uid('demo'),
          type: 'expense',
          amount: perInstallment,
          description: baseDesc,
          categoryId,
          accountId,
          paymentMethod,
          date: FinApp.addMonthsToDate(`${startMonth}-${String(day).padStart(2, '0')}`, i),
          paid: mkMonth < m0,
          notes: '',
          installmentGroupId: groupId,
          installmentNumber: i + 1,
          installmentTotal: count,
          isDemo: true,
          createdAt: Date.now() + i
        });
      }
    };

    // Entradas (Salário + Extras)
    mk(m0, 5, 'income', 4600, 'Salário mensal', 'cat-salario', 'acc-bradesco', true, 'transfer', 'demo-rec-salario');
    mk(m0, 12, 'income', 380, 'Freelance / Extra', 'cat-extra', 'acc-bradesco', true, 'pix');
    mk(m1, 5, 'income', 4600, 'Salário mensal', 'cat-salario', 'acc-bradesco', true, 'transfer', 'demo-rec-salario');
    mk(m2, 5, 'income', 4600, 'Salário mensal', 'cat-salario', 'acc-bradesco', true, 'transfer', 'demo-rec-salario');

    // Contas fixas da casa (Bradesco)
    [m0, m1, m2].forEach((m) => {
      mk(m, 6, 'expense', 1450, 'Aluguel e condomínio', 'cat-moradia', 'acc-bradesco', true, 'boleto', 'demo-rec-aluguel');
      mk(m, 10, 'expense', 99.9, 'Internet residencial', 'cat-internet', 'acc-bradesco', true, 'pix', 'demo-rec-internet');
      mk(m, 11, 'expense', 59.9, 'Plano de celular', 'cat-celular', 'acc-bradesco', m < m0, 'pix', 'demo-rec-celular');
      mk(m, 12, 'expense', 320, 'Serviços gerais', 'cat-faxineira', 'acc-bradesco', true, 'pix', 'demo-rec-faxineira');
    });
    mk(m0, 10, 'expense', 245.8, 'Conta de energia', 'cat-energia', 'acc-bradesco', true, 'pix', 'demo-rec-energia');
    mk(m1, 10, 'expense', 310.4, 'Conta de energia', 'cat-energia', 'acc-bradesco', true, 'pix', 'demo-rec-energia');
    mk(m2, 10, 'expense', 228.1, 'Conta de energia', 'cat-energia', 'acc-bradesco', true, 'pix', 'demo-rec-energia');

    // Gastos variáveis do mês atual e anteriores
    mk(m0, 14, 'expense', 420.5, 'Supermercado do mês', 'cat-mercado', 'acc-nubank', true, 'credit');
    mk(m0, 20, 'expense', 145, 'Jantar e lazer', 'cat-lazer', 'acc-nubank', true, 'credit');
    mk(m0, 22, 'expense', 500, 'Reserva de emergência', 'cat-reserva', 'acc-bradesco', false, 'pix');
    mk(m0, 19, 'expense', 45, 'Padaria / lanche', 'cat-delivery', 'acc-carteira', true, 'cash');

    mk(m1, 16, 'expense', 890, 'Mercado e farmácia', 'cat-mercado', 'acc-nubank', true, 'credit');
    mk(m1, 19, 'expense', 780, 'Manutenção da casa', 'cat-casa', 'acc-picpay', true, 'credit');
    mk(m1, 23, 'expense', 620, 'Lazer / viagem curta', 'cat-lazer', 'acc-nubank', true, 'credit');

    mk(m2, 18, 'expense', 710.2, 'Supermercado', 'cat-mercado', 'acc-nubank', true, 'credit');
    mk(m2, 22, 'expense', 240, 'Lazer', 'cat-lazer', 'acc-picpay', true, 'credit');

    // Compras parceladas em todos os cartões!
    mkInstallments(m1, 15, 6, 219.9, 'Eletrodoméstico casa', 'cat-casa', 'acc-picpay', 'credit');
    mkInstallments(m0, 10, 3, 110, 'Roupas / compras', 'cat-cartao', 'acc-picpay', 'credit');

    mkInstallments(m2, 8, 8, 250, 'Celular novo', 'cat-celular', 'acc-nubank', 'credit');
    mkInstallments(m0, 18, 4, 165.5, 'Óculos / saúde', 'cat-saude', 'acc-nubank', 'credit');

    mkInstallments(m0, 12, 3, 129.9, 'Compra Mercado Pago', 'cat-casa', 'acc-mp', 'credit');
    mkInstallments(m0, 14, 2, 149.5, 'Farmácia / mercado', 'cat-saude', 'acc-bb', 'credit');
    mkInstallments(m1, 20, 4, 99.9, 'Assinaturas / casa', 'cat-casa', 'acc-card-bradesco', 'credit');

    // Empréstimo (Mercado Livre) -> parcelas mensais futuras
    mkInstallments(m2, 15, 10, 380, 'Empréstimo Mercado Livre', 'cat-emprestimo', 'acc-ml', 'boleto');

    return list;
  };
})();
