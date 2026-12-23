# Finanças Azul (PWA)

Aplicativo pessoal de finanças e reserva de emergência, feito em **HTML, CSS e JavaScript puros** (sem precisar de Node.js), com dados salvos **100% no seu celular/navegador** via `IndexedDB`.

## O que já tem na Etapa 1
- Visual **azul e branco** com **uma cor própria para cada aba**:
  - **Resumo** (Azul) — entradas, saídas, saldo do mês e aviso claro se fechou no **verde** ou no **vermelho**
  - **Extrato** (Verde-água) — busca e filtros por tipo, conta e categoria
  - **Contas** (Roxo) — já configuradas com **Bradesco** (salário), **PicPay** (crédito), **Nubank** (crédito), **Mercado Livre** (empréstimo) e **Dinheiro**
  - **Meses** (Índigo) — comparativo Entradas × Saídas e lista de meses no verde e no vermelho
  - **Ajustes** (Azul escuro) — categorias personalizáveis (casa, energia, celular/internet, faxineira, alimentação, empréstimo, lazer, reserva...) e **backup Exportar/Importar JSON**
- Configurado como **PWA** (`manifest.webmanifest`, ícones e `sw.js` offline).

## Como testar agora no computador
Você pode abrir o arquivo `index.html` direto no navegador (Chrome/Edge) dando duplo clique nele.
> Dica: na primeira tela existe o botão **Carregar exemplo** para já ver lançamentos e meses no verde e no vermelho, e depois remover com 1 toque.

## Como instalar no celular (PWA)
Para o Android/iPhone permitir **Instalar / Adicionar à tela inicial**, o app precisa estar em um endereço `https://`:
1. Crie uma conta gratuita no **Netlify**, **Vercel** ou **GitHub Pages**.
2. No **Netlify Drop** (`app.netlify.com/drop`), basta arrastar a pasta `financas-pwa` inteira.
3. Abra o link gerado no celular:
   - **Android (Chrome):** toque no botão **Instalar** no topo do app (ou menu `⋮` → *Instalar aplicativo*).
   - **iPhone (Safari):** toque em **Compartilhar** → *Adicionar à Tela de Início*.

## Próximas etapas planejadas
- **Etapa 2:** Contas fixas recorrentes, faturas PicPay/Nubank com parcelas e controle do empréstimo Mercado Livre
- **Etapa 3:** Cofre da reserva de emergência, orçamento mensal por categoria e mais gráficos
- **Etapa 4:** Importação de extrato **CSV / OFX / PDF**
