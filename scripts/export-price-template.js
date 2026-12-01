/**
 * Export blank price template CSV from data/ingredient_prices.json.
 * Usage: node scripts/export-price-template.js
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PRICES_PATH = path.join(ROOT, 'data/ingredient_prices.json');
const TEMPLATE_PATH = path.join(ROOT, 'data/ingredient_prices.template.csv');

function csvEscape(value) {
  const s = String(value ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function main() {
  const entries = JSON.parse(fs.readFileSync(PRICES_PATH, 'utf8'));
  const rows = ['ingredient,baseUnit,pricePerUnit'];

  for (const entry of entries) {
    rows.push(
      `${csvEscape(entry.canonicalName)},${csvEscape(entry.baseUnit)},`
    );
  }

  fs.writeFileSync(TEMPLATE_PATH, rows.join('\n') + '\n', 'utf8');
  console.log(`Wrote ${TEMPLATE_PATH} (${entries.length} ingredients, pricePerUnit blank).`);
}

main();
