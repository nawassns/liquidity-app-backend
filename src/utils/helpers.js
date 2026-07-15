// Misc. helpers for the Liquidity App backend.
const crypto = require('crypto');
const mongoose = require('mongoose');

// ---------- Password (PHP md5 compat) ----------
// Original PHP API stores passwords as md5(plain). Mirror that exactly so users
// already present in MySQL → MongoDB sync can still log in.
function md5(s) {
  return crypto.createHash('md5').update(String(s)).digest('hex');
}

// ---------- Date helpers (mirrors PHP date("Y-m-d G:i:s") / date("Y-m-d")) ----------
function pad(n) { return n < 10 ? '0' + n : '' + n; }

function ymd(d = new Date()) {
  return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
}

// PHP G:i:s = 24h hours WITHOUT leading zero, mins/sec WITH leading zeros.
function gis(d = new Date()) {
  return d.getUTCHours() + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds());
}

function ymdGis(d = new Date()) {
  return ymd(d) + ' ' + gis(d);
}

// ---------- Response helpers ----------
// Match the PHP response shape exactly: { status:"1"|"0", message:"...", ...payload }
function ok(res, message, extra = {}) {
  return res.json({ status: '1', message, ...extra });
}
function fail(res, message, extra = {}) {
  return res.json({ status: '0', message, ...extra });
}

// ---------- sqlId auto-increment ----------
// `sql_*` collections were originally indexed by an INT auto-increment `id`
// from MySQL (stored as `sqlId`). Newly-inserted rows must continue that
// numeric series so the existing mobile app, which references rows by their
// numeric id, keeps working.
const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true }, // e.g. "users", "orders"
  seq: { type: Number, default: 0 }
}, { collection: 'sql_counters' });
const Counter = mongoose.models.SqlCounter || mongoose.model('SqlCounter', counterSchema);

async function nextSqlId(table, Model) {
  // First-time bootstrap: seed counter with current MAX(sqlId) of the collection.
  const existing = await Counter.findById(table);
  if (!existing) {
    let maxRow = null;
    if (Model && Model.findOne) {
      maxRow = await Model.findOne({ sqlId: { $type: 'number' } }).sort({ sqlId: -1 }).select('sqlId').lean();
    }
    const start = (maxRow && typeof maxRow.sqlId === 'number') ? maxRow.sqlId : 0;
    await Counter.create({ _id: table, seq: start });
  }
  const updated = await Counter.findByIdAndUpdate(
    table,
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return updated.seq;
}

// ---------- Image URL helper ----------
function asset(folder, filename) {
  if (!filename) return '';
  const base = (process.env.ASSET_BASE_URL || '').replace(/\/+$/, '');
  return `${base}/${folder}/${filename}`;
}

// Convert a Mongo doc (plain or hydrated) → PHP-style row with `id` instead of
// `sqlId`/`_id`. Strips Mongo internal fields so the JSON looks identical to
// what the original PHP API returned.
function toPhpRow(docOrPlain) {
  if (!docOrPlain) return docOrPlain;
  const d = typeof docOrPlain.toObject === 'function' ? docOrPlain.toObject() : { ...docOrPlain };
  if (d.sqlId != null) d.id = d.sqlId;
  delete d.sqlId;
  delete d._id;
  delete d.__v;
  delete d.createdAt;
  delete d.updatedAt;
  return d;
}

function toPhpRows(arr) {
  return (arr || []).map(toPhpRow);
}

module.exports = {
  md5,
  ymd,
  gis,
  ymdGis,
  ok,
  fail,
  nextSqlId,
  asset,
  toPhpRow,
  toPhpRows
};
