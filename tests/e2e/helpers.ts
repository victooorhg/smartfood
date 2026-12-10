import { expect, type Page, type Browser } from '@playwright/test';
import pg from 'pg';

export const USERS = {
  admin: ['admin@smartfood.local', 'admin-local-123'],
  financeiro: ['financeiro@smartfood.local', 'fin-local-123'],
  preparo: ['preparo@smartfood.local', 'prep-local-123'],
  atendimento: ['atendimento@smartfood.local', 'atend-local-123'],
} as const;

export async function login(page: Page, who: keyof typeof USERS) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(USERS[who][0]);
  await page.getByLabel('Senha').fill(USERS[who][1]);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/equipe\//);
}

export async function staffPage(browser: Browser, who: keyof typeof USERS) {
  const ctx = await browser.newContext({ locale: 'pt-BR', timezoneId: 'America/Fortaleza' });
  const page = await ctx.newPage();
  await login(page, who);
  return page;
}

export async function db<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  const c = new pg.Client({ connectionString: 'postgres://postgres@127.0.0.1:54322/smartfood_e2e' });
  await c.connect();
  try { return (await c.query(sql, params)).rows as T[]; } finally { await c.end(); }
}

export async function addToCart(page: Page, product: string, times = 1) {
  const card = page.locator(`[data-testid="product-card"][data-product="${product}"]`);
  await card.getByRole('button', { name: `Adicionar ${product}` }).click();
  for (let i = 1; i < times; i++) await card.getByRole('button', { name: `Aumentar ${product}` }).click();
}

/** Coleta erros do console (ignora falhas esperadas de Realtime/WebSocket no ambiente local). */
export function watchConsole(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (/websocket|realtime|ERR_CONNECTION_REFUSED.*realtime|status of 4\d\d/i.test(t)) return;
    errors.push(t);
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}
