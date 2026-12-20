# Changelog LOTEX

## 1.1.0 — Parte 2
- Edição de lotes existentes.
- Validação de quantidade prevista contra unidades já cadastradas.
- Rateio provisório por quantidade enquanto houver itens previstos sem cadastro.
- Exibição de custo ainda pendente de rateio.
- Rateio proporcional por valor somente após cadastro completo com referências preenchidas.
- Prévia de custo unitário em tempo real no formulário de produtos.
- Ações de reserva e liberação de estoque.
- Histórico de reservas/liberações no produto.
- Importação CSV de produtos e modelo para download.
- Correção do filtro de vendidos para não incluir itens apenas reservados.
- Margem estimada fica vazia quando não existe custo conhecido.
- Cache do Service Worker atualizado para V2.

## 1.0.0 — Fundação inicial
- Dashboard, lotes, produtos, precificador, vendas, estatísticas, busca e backup.


## 1.2.0 — Parte 3
- Precificador avançado com despesas fixas unitárias, embalagem, frete subsidiado, tarifa fixa, taxas, impostos e publicidade.
- Preço mínimo, recomendado, lucro, margem, ROI e markup.
- Arredondamento comercial com garantia de não reduzir o preço-alvo.
- Simulações comparativas para metas de margem.
- Histórico local de simulações.
- Aplicação do preço recomendado com snapshot dos parâmetros no produto.
- Vendas com publicidade e tarifa fixa por transação incluídas no cálculo de lucro.
- Estatísticas mensais de faturamento e lucro.


## 1.3.0 — Parte 4: Inteligência Comercial
- Pesquisa aprimorada no catálogo e normalização de acentos.
- Atalhos de pesquisa externa em sites de varejo e comparadores.
- Registro manual e histórico de referências de preço por produto.
- Comparação de preço próprio com mínimo, média, mediana e máximo observados.
- Oportunidades comerciais locais baseadas em referências e idade do estoque.
- IndexedDB migrado incrementalmente para versão 2, preservando stores anteriores.
- Backup/restauração ampliados para referências de mercado.


## 1.4.0 — Parte 5: Robô LOTEX
- Copiloto analítico local com histórico persistente de conversa.
- Respostas locais para resumo da operação, lotes, produtos rentáveis, margens, estoque antigo e referências de mercado.
- Alertas explicáveis com prioridades e ações sugeridas.
- Ranking de lucro estimado por unidade disponível.
- Simulador hipotético de compra de lote com perdas, taxas, impostos, tarifa fixa, ponto de equilíbrio, lucro e ROI.
- IndexedDB migrado incrementalmente para versão 3 com store `assistantMessages`; dados anteriores preservados.
- Backup/restauração passam a incluir histórico do copiloto.
- Service Worker atualizado para cache v5.

## [1.4.0-visual-redesign] - 2026-12-20
- Redesign visual completo em `styles.css` com identidade Obsidian/Carbon/Dourado LOTEX (`#101010`, `#161616`, `#1E1E1E`, `#D6B15E`, `#28B879`, `#E05252`).
- Adição de tipografia tabular (`tabular-nums`), foco visível, suporte a `prefers-reduced-motion` e safe areas de iPhone.
- Adição do asset `assets/lotex-grid-accent.svg` para acabamento geométrico discreto.
- Preservação integral de `db.js`, `finance.js`, `market.js`, `assistant.js` e schema IndexedDB.

## [1.9.1-auditoria] — Correções P0/P1
- Restauração de backup agora grava todas as stores em uma única transação (`replaceStores`): falha no meio não deixa dados pela metade.
- Markup passou a ser lucro sobre custo total; ROI continua sobre o investimento fixo (antes as duas fórmulas eram idênticas).
- Service Worker: cache `lotex-release-v10` e limpeza de caches antigos corrigida (prefixo `lotex-shell-` nunca batia com o cache atual).
- Testes de regressão em `tests/audit-fixes.test.mjs`. Schema do IndexedDB inalterado.

## [1.10.0] - 2026-12-20 — Acabamento visual e de experiência
**Interface**
- Ícones: conjunto único de SVG inline (`icons.js`, traço 1,5, `currentColor`) na navegação, tab bar, KPIs, estados vazios, toasts e modais; glifos de texto removidos.
- Um CTA primário por tela: a topbar passou a ter apenas um botão de ícone "Novo lote" (oculto no iPhone, onde a tab bar tem o "+"); o botão dourado fica no cabeçalho da página. Rótulos "+ X" viraram ícone + texto.
- Tipografia: valores em R$ e KPIs em Plus Jakarta Sans com `tabular-nums` (KPI principal 32px); Inter no corpo; JetBrains Mono só para teclas/códigos. Escala mínima de 11px (antes havia textos de 8–9px) e campos com 16px no iPhone (evita zoom do Safari).
- Contraste: cinzas de texto `#666/#777/#888` trocados por `--muted` (`#8E8E93`, AA verificado por teste).
- Gráfico "Evolução financeira" refeito: eixo Y com ticks em R$, rótulos de 11px de tamanho fixo, linha de lucro, estado vazio com ação "Registrar venda" quando não há vendas nos 6 meses. Distribuição do estoque também tem estado vazio com orientação.
- Estados vazios com ícone e próximo passo real. Tabelas: números e cabeçalhos numéricos à direita, cabeçalho fixo, linha de total em Vendas.
- Diálogo de confirmação próprio (acessível, foco preso, Esc cancela) no lugar dos 7 `confirm()` nativos, com texto claro do que será perdido; toasts estilizados (antes sem CSS), com ícone e `role` adequado.
- Botões: hover, foco visível dourado, ativo, desabilitado e carregando (`aria-busy`) no salvar dos formulários.
- Responsivo: sidebar recolhe para 72px abaixo de 1024px (nome acessível via `aria-label`), corrigida a rolagem horizontal em 768px/1440px (`.main` com `min-width:0`); iPhone com tab bar de 52px, KPIs em carrossel com snap e margens de página corretas.
- Textos PT-BR: "Dashboard" → "Painel", "Robô inteligente/Robô LOTEX" unificado como "Robô LOTEX", "Precificador avançado" → "Precificador", "LOTEX ANALYST" → "ANALISTA LOTEX"; percentuais com vírgula decimal (`format.js`).
**Engenharia**
- Versão única em `version.js` (sidebar, Configurações e backup); `package.json` e service worker alinhados.
- Fontes locais em `assets/fonts` (Inter, Plus Jakarta Sans, JetBrains Mono, licenças OFL) no lugar do `@import` do Google; incluídas no cache do service worker (`lotex-release-v11`). O app não faz mais requisições a terceiros para estilo.
- CSS: removidas 39 regras mortas (classes que o app não usa) e os blocos responsivos antigos que apontavam para elas; `!important` caiu de 9 para 4 (apenas `prefers-reduced-motion`); utilitários de cor sem prioridade forçada.
- Não alterados: `finance.js`, `db.js`, `market.js`, `assistant.js`, schema do IndexedDB e chaves de dados.
- Testes novos em `tests/ui-polish.test.mjs`.

