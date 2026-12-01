/**
 * Validate and import user-filled ingredient prices CSV into data/ingredient_prices.json.
 * Usage: node scripts/import-prices.js [path/to/prices.csv]
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PRICES_PATH = path.join(ROOT, 'data/ingredient_prices.json');
const DEFAULT_CSV = path.join(ROOT, 'data/ingredient_prices.template.csv');

const VALID_BASE_UNITS = new Set(['kg', 'litre', 'piece', 'dozen', 'bunch']);

function parseCsvLine(line) {
  const out = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  out.push(current.trim());
  return out;
}

export function importPricesFromCsv(csvText, entries, today = new Date().toISOString().slice(0, 10)) {
  const lines = String(csvText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);

  if (lines.length < 2) {
    throw new Error('CSV must include a header row and at least one data row.');
  }

  const header = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const nameIdx = header.indexOf('ingredient');
  const unitIdx = header.indexOf('baseunit');
  const priceIdx = header.indexOf('priceperunit');
  const asOfIdx = header.indexOf('asof');
  const sourceIdx = header.indexOf('source');

  if (nameIdx === -1 || unitIdx === -1 || priceIdx === -1) {
    throw new Error('CSV header must contain: ingredient,baseUnit,pricePerUnit');
  }

  const byName = new Map();
  for (const entry of entries) {
    byName.set(entry.canonicalName.trim().toLowerCase(), entry);
    for (const a of entry.aliases || []) {
      byName.set(String(a).trim().toLowerCase(), entry);
    }
  }

  const errors = [];
  let updated = 0;
  let skippedBlank = 0;

  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i]);
    const rowNum = i + 1;
    const ingName = cols[nameIdx] || '';
    const baseUnit = (cols[unitIdx] || '').toLowerCase();
    const rawPrice = cols[priceIdx] || '';

    if (!ingName) {
      errors.push(`Row ${rowNum}: missing ingredient name`);
      continue;
    }

    const entry = byName.get(ingName.toLowerCase());
    if (!entry) {
      errors.push(`Row ${rowNum}: unknown ingredient "${ingName}"`);
      continue;
    }

    if (baseUnit && !VALID_BASE_UNITS.has(baseUnit)) {
      errors.push(`Row ${rowNum} (${ingName}): invalid baseUnit "${baseUnit}"`);
      continue;
    }

    if (!rawPrice || rawPrice.toLowerCase() === 'null') {
      skippedBlank += 1;
      continue;
    }

    const numPrice = Number(rawPrice);
    if (!Number.isFinite(numPrice) || numPrice <= 0) {
      errors.push(`Row ${rowNum} (${ingName}): invalid pricePerUnit "${rawPrice}"`);
      continue;
    }

    if (baseUnit) entry.baseUnit = baseUnit;
    entry.pricePerUnit = numPrice;
    entry.priceRs = numPrice;
    entry.asOf = (asOfIdx !== -1 && cols[asOfIdx]) || today;
    entry.source = (sourceIdx !== -1 && cols[sourceIdx]) || 'user_csv';
    updated += 1;
  }

  if (errors.length > 0) {
    throw new Error(`CSV validation failed:\n - ${errors.join('\n - ')}`);
  }

  return { entries, updated, skippedBlank };
}

function main() {
  const csvPath = process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_CSV;
  if (!fs.existsSync(csvPath)) {
    throw new Error(`CSV file not found: ${csvPath}`);
  }
  const csvText = fs.readFileSync(csvPath, 'utf8');
  const entries = JSON.parse(fs.readFileSync(PRICES_PATH, 'utf8'));
  const { updated, skippedBlank } = importPricesFromCsv(csvText, entries);
  fs.writeFileSync(PRICES_PATH, JSON.stringify(entries, null, 2) + '\n', 'utf8');
  console.log(`Imported ${updated} prices (${skippedBlank} blank rows left null) -> ${PRICES_PATH}`);
}

if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === path.resolve(fileURLToPath(import.meta.url)).toLowerCase()) {
  try {
    main();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
