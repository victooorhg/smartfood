/**
 * Testes de ponta a ponta (navegador real + banco PostgreSQL real via gateway local).
 * Executados em série: simulam o dia da feira.
 */
import { expect, test, type Page } from '@playwright/test';
import { addToCart, db, login, staffPage, watchConsole } from './helpers';

test.describe.configure({ mode: 'serial' });

const SLUG = 'demonstracao';
let orderCode = '';
let orderNumber = 0;

async function readNumber(page: Page) {
  return Number(await page.getByTestId('order-number').innerText());
}

test('1–4, 6, 21: cardápio no celular, carrinho, quantidades, totais e persistência', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'pt-BR' });
  const page = await ctx.newPage();
  const errors = watchConsole(page);
  await page.goto('/');
  await expect(page).toHaveURL(new RegExp(`/e/${SLUG}$`));
  await expect(page.getByText('MODO DEMONSTRAÇÃO')).toBeVisible();
  await expect(page.getByTestId('product-card')).toHaveCount(8);
  // sem rolagem horizontal no celular
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);

  await addToCart(page, 'Coxinha', 3);          // 3 x 3,00
  await addToCart(page, 'Suco natural', 1);     // 1 x 2,50
  await expect(page.getByTestId('cart-count')).toHaveText('4');
  await expect(page.getByTestId('cart-total')).toHaveText('R$ 11,50');
  // diminuir
  await page.locator('[data-product="Coxinha"]').getByRole('button', { name: 'Diminuir Coxinha' }).click();
  await expect(page.getByTestId('cart-total')).toHaveText('R$ 8,50');

  // busca e categoria
  await page.getByLabel('Buscar produto').fill('brig');
  await expect(page.getByTestId('product-card')).toHaveCount(1);
  await page.getByLabel('Buscar produto').fill('');

  // persiste após recarregar
  await page.reload();
  await expect(page.getByTestId('cart-total')).toHaveText('R$ 8,50');
  await page.getByTestId('open-cart').click();
  await expect(page.getByTestId('cart-sheet-total')).toHaveText('R$ 8,50');
  await page.getByRole('button', { name: 'Remover Suco natural' }).click();
  await expect(page.getByTestId('cart-sheet-total')).toHaveText('R$ 6,00');
  expect(errors).toEqual([]);
  await ctx.close();
});

test('5, 8, 9, 10, 11, 18: pedido Pix → financeiro confirma em outro aparelho → preparo → painel → entrega → avaliação', async ({ browser, page }) => {
  const errors = watchConsole(page);
  // equipe já está com o Kanban aberto (outro "aparelho")
  const fin = await staffPage(browser, 'financeiro');
  await fin.goto('/equipe/pedidos');
  await expect(fin.getByTestId('kanban')).toBeVisible();

  await page.goto(`/e/${SLUG}`);
  await addToCart(page, 'Mini-hambúrguer', 2);
  await addToCart(page, 'Combo hambúrguer e suco', 1);
  await page.getByTestId('open-cart').click();
  await page.getByTestId('go-checkout').click();
  await expect(page.getByTestId('checkout-total')).toHaveText('R$ 17,00');
  await page.getByLabel('Seu nome ou apelido (opcional)').fill('Maria');
  await page.getByRole('radio', { name: /Pix/ }).click();
  await page.getByTestId('submit-order').click();
  await expect(page).toHaveURL(/\/pedido\/[A-Za-z0-9_-]{24}\?novo=1/);
  await expect(page.getByText('Seu pedido foi recebido!')).toBeVisible();
  orderCode = page.url().split('/pedido/')[1].split('?')[0];
  orderNumber = await readNumber(page);
  // Pix copia e cola com o valor do pedido
  const payload = await page.getByTestId('pix-payload').inputValue();
  expect(payload).toContain('br.gov.bcb.pix');
  expect(payload).toContain('540517.00');
  // persistido no banco
  const [row] = await db(`select total_cents, status from orders where tracking_code = $1`, [orderCode]);
  expect(row).toEqual({ total_cents: 1700, status: 'aguardando_pagamento' });

  // aparece no outro aparelho sem recarregar a página
  const card = fin.locator(`[data-testid="kanban"] [data-order="${orderNumber}"]`);
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.getByRole('button', { name: 'Confirmar pagamento' }).click();
  await fin.getByTestId('confirm-payment').click();
  await expect(fin.locator(`[data-testid="kanban"] [data-order="${orderNumber}"]`)).toHaveAttribute('data-status', 'confirmado');

  // cliente vê a mudança sozinho
  await expect(page.getByTestId('order-status')).toHaveText('Pedido confirmado', { timeout: 15_000 });

  // preparação
  const prep = await staffPage(browser, 'preparo');
  await prep.goto('/equipe/preparo');
  const pc = prep.locator(`[data-testid="prep-card"][data-order="${orderNumber}"]`);
  await pc.getByRole('button', { name: 'Iniciar preparação' }).click();
  await expect(prep.locator(`[data-testid="prep-card"][data-order="${orderNumber}"]`).getByRole('button', { name: 'Iniciar preparação' })).toHaveCount(0);
  // preparo não vê valores
  await expect(prep.getByText('R$ 17,00')).toHaveCount(0);

  // painel público mostra "em preparação"
  const board = await browser.newPage();
  await board.goto(`/painel/${SLUG}`);
  const num = String(orderNumber).padStart(3, '0');
  await expect(board.getByTestId('board-preparing')).toContainText(num);
  await expect(board.getByText('Maria')).toHaveCount(0);

  await prep.locator(`[data-testid="prep-card"][data-order="${orderNumber}"]`).getByRole('button', { name: 'Pedido pronto' }).click();
  await expect(board.getByTestId('board-ready')).toContainText(num, { timeout: 10_000 });
  await expect(page.getByText('Seu pedido está PRONTO! Retire no balcão.', { exact: true })).toBeVisible({ timeout: 15_000 });

  // atendimento entrega
  const at = await staffPage(browser, 'atendimento');
  await at.goto('/equipe/pedidos');
  await at.locator(`[data-testid="kanban"] [data-order="${orderNumber}"]`).getByRole('button', { name: 'Entregar' }).click();
  await expect(at.locator(`[data-testid="kanban"] [data-order="${orderNumber}"]`)).toHaveAttribute('data-status', 'entregue');

  // avaliação
  await expect(page.getByTestId('review-form')).toBeVisible({ timeout: 15_000 });
  for (const label of ['Qualidade do produto', 'Atendimento', 'Rapidez', 'Experiência com o sistema digital', 'Satisfação geral']) {
    await page.getByRole('radiogroup', { name: label }).getByRole('radio', { name: '5 estrelas' }).click();
  }
  await page.getByPlaceholder('Comentário (opcional)').fill('Muito rápido!');
  await page.getByTestId('send-review').click();
  await expect(page.getByText('Obrigado pela avaliação!')).toBeVisible();
  expect((await db(`select count(*)::int n from customer_reviews r join orders o on o.id = r.order_id where o.tracking_code = $1`, [orderCode]))[0].n).toBe(1);
  expect(errors).toEqual([]);
  await Promise.all([fin.context().close(), prep.context().close(), at.context().close(), board.close()]);
});

test('24: número do pedido na URL não dá acesso a pedidos de terceiros', async ({ page }) => {
  await page.goto(`/pedido/${orderNumber}`);
  await expect(page.getByText('Pedido não encontrado')).toBeVisible();
  await page.goto(`/pedido/${orderCode.slice(0, 23)}X`);
  await expect(page.getByText('Pedido não encontrado')).toBeVisible();
});

test('28, 26: internet cai no envio → reenvio não duplica o pedido', async ({ page, context }) => {
  await page.goto(`/e/${SLUG}`);
  await addToCart(page, 'Brigadeiro', 2);
  await page.getByTestId('open-cart').click();
  await page.getByTestId('go-checkout').click();
  await page.getByRole('radio', { name: /Dinheiro/ }).click();
  const before = (await db(`select count(*)::int n from orders`))[0].n;

  // a resposta do servidor "se perde": o pedido é criado, mas o navegador não recebe a resposta
  let dropped = 0;
  await context.route('**/rest/v1/rpc/create_order', async (route) => {
    if (dropped < 4) { dropped++; const r = await route.fetch(); void r; return route.abort('internetdisconnected'); }
    return route.continue();
  });
  await page.getByTestId('submit-order').click();
  await expect(page.getByText('Conexão instável')).toBeVisible({ timeout: 20_000 });
  expect((await db(`select count(*)::int n from orders`))[0].n).toBe(before + 1);

  await context.unroute('**/rest/v1/rpc/create_order');
  await context.setOffline(true);
  await expect(page.getByText('Você está sem internet.')).toBeVisible();
  await context.setOffline(false);
  await page.getByTestId('submit-order').click();
  await expect(page).toHaveURL(/\/pedido\//);
  expect((await db(`select count(*)::int n from orders`))[0].n).toBe(before + 1);
});

test('20, 12, 13: venda no balcão e cancelamento com devolução ao estoque', async ({ page }) => {
  await login(page, 'atendimento');
  await page.goto('/equipe/balcao');
  const stockBefore = (await db(`select stock_available from event_products ep join products p on p.id = ep.product_id join events e on e.id = ep.event_id where e.slug = $1 and p.name = 'Brownie'`, [SLUG]))[0].stock_available;
  await page.locator('[data-testid="counter-product"][data-product="Brownie"]').click();
  await page.locator('[data-testid="counter-product"][data-product="Brownie"]').click();
  await expect(page.getByTestId('counter-total')).toHaveText('R$ 7,00');
  await page.getByTestId('counter-received').fill('10');
  await expect(page.getByText('Troco: R$ 3,00').first()).toBeVisible();
  await page.getByTestId('counter-submit').click();
  await expect(page.getByTestId('counter-done')).toContainText('Pago');
  const stockAfter = (await db(`select stock_available from event_products ep join products p on p.id = ep.product_id join events e on e.id = ep.event_id where e.slug = $1 and p.name = 'Brownie'`, [SLUG]))[0].stock_available;
  expect(stockAfter).toBe(stockBefore - 2);

  // cancela um pedido pendente (o de brigadeiro do teste anterior)
  const [pend] = await db(`select order_number from orders where status = 'aguardando_pagamento' order by created_at desc limit 1`);
  const brigBefore = (await db(`select stock_available from event_products ep join products p on p.id = ep.product_id join events e on e.id = ep.event_id where e.slug = $1 and p.name = 'Brigadeiro'`, [SLUG]))[0].stock_available;
  await page.goto('/equipe/pedidos');
  const card = page.locator(`[data-testid="kanban"] [data-order="${pend.order_number}"]`);
  await card.getByRole('button', { name: 'Cancelar' }).click();
  await page.getByLabel('Motivo (obrigatório)').fill('Cliente desistiu');
  await page.getByRole('button', { name: 'Cancelar pedido' }).click();
  await expect(page.locator(`[data-testid="kanban"] [data-order="${pend.order_number}"]`)).toHaveAttribute('data-status', 'cancelado');
  const brigAfter = (await db(`select stock_available from event_products ep join products p on p.id = ep.product_id join events e on e.id = ep.event_id where e.slug = $1 and p.name = 'Brigadeiro'`, [SLUG]))[0].stock_available;
  expect(brigAfter).toBe(brigBefore + 2);
});

test('15, 16, 25: autenticação e permissões na interface', async ({ page, browser }) => {
  await page.goto('/equipe/produtos');
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel('E-mail').fill('admin@smartfood.local');
  await page.getByLabel('Senha').fill('senha-errada');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText('E-mail ou senha incorretos.')).toBeVisible();

  const prep = await staffPage(browser, 'preparo');
  await prep.goto('/equipe/produtos');
  await expect(prep.getByText('Você não tem acesso a esta área.')).toBeVisible();
  await expect(prep.getByRole('link', { name: 'Financeiro e caixa' })).toHaveCount(0);
  await prep.context().close();
});

test('14, 19, 22, 17: admin cria evento real, cadastra produto, estoque, QR Code, encerra e exporta relatório', async ({ page }) => {
  await login(page, 'admin');
  // produto novo no catálogo
  await page.goto('/equipe/produtos');
  await page.getByTestId('new-product').click();
  await page.getByTestId('product-name').fill('Pipoca doce');
  await page.getByTestId('product-price').fill('2,50');
  await page.getByTestId('save-product').click();
  await expect(page.locator('[data-testid="catalog-product"]', { hasText: 'Pipoca doce' })).toBeVisible();
  // editar preço
  await page.locator('[data-testid="catalog-product"]', { hasText: 'Pipoca doce' }).getByRole('button', { name: 'Editar' }).click();
  await page.getByTestId('product-price').fill('3,00');
  await page.getByTestId('save-product').click();
  await expect(page.locator('[data-testid="catalog-product"]', { hasText: 'Pipoca doce' })).toContainText('R$ 3,00');

  // evento real
  await page.goto('/equipe/eventos');
  await page.getByTestId('new-event').click();
  await page.getByTestId('event-name').fill('Feira JEPP Teste');
  await expect(page.getByTestId('event-slug')).toHaveValue('feira-jepp-teste');
  await page.getByTestId('save-event').click();
  await expect(page.locator('[data-testid="event-card"][data-slug="feira-jepp-teste"]')).toBeVisible();

  // adiciona produto com estoque ao evento selecionado
  await page.goto('/equipe/estoque');
  await page.getByTestId('add-event-product').click();
  await page.getByTestId('pick-product').selectOption({ label: 'Pipoca doce' });
  await page.getByTestId('initial-stock').fill('15');
  await page.getByTestId('save-event-product').click();
  await expect(page.locator('[data-testid="stock-row"][data-product="Pipoca doce"] [data-testid="stock-available"]')).toHaveText('15');
  await page.locator('[data-testid="stock-row"][data-product="Pipoca doce"]').getByTestId('adjust-stock').click();
  await page.getByTestId('adjust-qty').fill('5');
  await page.getByTestId('save-adjust').click();
  await expect(page.locator('[data-testid="stock-row"][data-product="Pipoca doce"] [data-testid="stock-available"]')).toHaveText('20');

  // abre o evento
  await page.goto('/equipe/eventos');
  const ev = page.locator('[data-testid="event-card"][data-slug="feira-jepp-teste"]');
  await ev.getByTestId('open-event').click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(ev).toContainText('Aberto');

  // QR Code usa o endereço público configurado
  await page.goto('/equipe/qrcodes');
  await expect(page.getByTestId('qr-url').first()).toHaveText('https://smartfood.pages.dev/e/feira-jepp-teste');
  await expect(page.getByTestId('qr-image').first()).toBeVisible();
  await page.getByTestId('open-poster').click();
  await expect(page.getByTestId('poster')).toContainText('Escaneie o QR Code.');
  await expect(page.getByTestId('poster')).toContainText('JEPP — Escola Henrique Gonçalves da Justa');

  // cliente vê o novo evento
  const pub = await page.context().newPage();
  await pub.goto('/e/feira-jepp-teste');
  await expect(pub.locator('[data-product="Pipoca doce"]')).toContainText('R$ 3,00');
  await expect(pub.getByText('MODO DEMONSTRAÇÃO')).toHaveCount(0);
  await pub.close();

  // encerra
  await page.goto('/equipe/eventos');
  await ev.getByTestId('close-event').click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(ev).toContainText('Encerrado');

  // exporta CSV do evento de demonstração
  await page.getByTestId('event-select').selectOption({ label: '[DEMO] Demonstração SmartFood — Aberto' });
  await page.goto('/equipe/relatorios');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('csv-vendas').click()]);
  const path = await dl.path();
  const text = (await import('node:fs')).readFileSync(path!, 'utf8');
  expect(text.charCodeAt(0)).toBe(0xfeff);
  expect(text).toContain('Pedido;Data/hora');
  expect(text).toContain('Maria');
});

test('Painel do administrador mostra indicadores reais', async ({ page }) => {
  await login(page, 'admin');
  await page.getByTestId('event-select').selectOption({ label: '[DEMO] Demonstração SmartFood — Aberto' });
  await page.goto('/equipe/painel');
  await expect(page.getByTestId('kpis')).toBeVisible();
  // pedido Pix 17,00 + balcão 7,00 confirmados
  await expect(page.getByTestId('kpi-net')).toHaveText('R$ 24,00');
  await page.goto('/equipe/relatorio-jepp');
  await expect(page.getByText('Relatório final')).toBeVisible();
});
