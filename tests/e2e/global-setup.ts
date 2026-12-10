import pg from 'pg';
import { resetDatabase } from '../../scripts/local-db.mjs';

export default async function globalSetup() {
  await resetDatabase({ name: 'smartfood_e2e', demo: true });
  const c = new pg.Client({ connectionString: 'postgres://postgres@127.0.0.1:54322/smartfood_e2e' });
  await c.connect();
  await c.query(`update settings set pix_key = '+5585999998888', pix_receiver_name = 'SMARTFOOD JEPP', pix_city = 'FORTALEZA', public_base_url = 'https://smartfood.pages.dev' where id = 1`);
  await c.end();
}
