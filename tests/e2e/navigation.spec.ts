import { test, expect } from '@playwright/test';
import { login } from './helpers';
test('menu da equipe navega entre telas (celular e computador)', async ({ page }) => {
  await login(page, 'admin');
  for (const [label, path] of [['Eventos', '/equipe/eventos'], ['Estoque', '/equipe/estoque'], ['Produtos e categorias', '/equipe/produtos'], ['Relatórios', '/equipe/relatorios']]) {
    await page.getByRole('navigation', { name: 'Menu da equipe' }).first().getByRole('link', { name: label }).click();
    await expect(page).toHaveURL(new RegExp(path + '$'));
    await expect(page.getByText('Você não tem acesso a esta área.')).toHaveCount(0);
  }
  await page.getByRole('link', { name: 'Relatório final do JEPP' }).click();
  await expect(page).toHaveURL(/\/equipe\/relatorio-jepp$/);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('link', { name: 'Eventos' }).last().click();
  await expect(page).toHaveURL(/\/equipe\/eventos$/);
  await expect(page.getByText('Você não tem acesso a esta área.')).toHaveCount(0);
});
