const fs = require('fs');
const path = require('path');
const os = require('os');

const LOCAL_DB_FILE = path.join(__dirname, '..', '..', 'data', 'db.json');
const TMP_DB_FILE = path.join(os.tmpdir(), 'ubm_db.json');

let inMemoryDB = null;

function getDbFilePath() {
  if (process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    if (fs.existsSync(TMP_DB_FILE)) return TMP_DB_FILE;
    if (fs.existsSync(LOCAL_DB_FILE)) {
      try {
        fs.copyFileSync(LOCAL_DB_FILE, TMP_DB_FILE);
        return TMP_DB_FILE;
      } catch (e) {
        return LOCAL_DB_FILE;
      }
    }
    return TMP_DB_FILE;
  }
  return LOCAL_DB_FILE;
}

const DEFAULT_SCHEMA = {
  orders: [],
  po: [],
  invoices: [],
  purchasing: [],
  purchasing_process: [],
  master_items: [],
  bom: [],
  delivery: [],
  projects: [],
  quotations: [],
  bast: [],
  project_reports: [],
  maintenance: [],
  service_tickets: [],
  warranty_claims: [],
  activity_logs: [],
  roles: [],
  users: [],
  partnerships: [],
  service_expenses: [],
  project_finances: [],
  project_tasks: [],
  settings: {}
};

function readDB() {
  if (inMemoryDB && (process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME)) {
    return inMemoryDB;
  }
  try {
    const fileToRead = getDbFilePath();
    if (!fs.existsSync(fileToRead)) {
      if (fs.existsSync(LOCAL_DB_FILE)) {
        const raw = fs.readFileSync(LOCAL_DB_FILE, 'utf8');
        inMemoryDB = { ...DEFAULT_SCHEMA, ...JSON.parse(raw) };
        return inMemoryDB;
      }
      return { ...DEFAULT_SCHEMA };
    }
    const data = fs.readFileSync(fileToRead, 'utf8');
    const parsed = JSON.parse(data);
    inMemoryDB = { ...DEFAULT_SCHEMA, ...parsed };
    return inMemoryDB;
  } catch (err) {
    console.error('Error reading DB:', err.message);
    if (inMemoryDB) return inMemoryDB;
    return { ...DEFAULT_SCHEMA };
  }
}

function writeDB(data) {
  inMemoryDB = { ...DEFAULT_SCHEMA, ...data };
  const jsonContent = JSON.stringify(inMemoryDB, null, 2);
  try {
    const targetFile = getDbFilePath();
    const tempFile = `${targetFile}.tmp.${Date.now()}`;
    fs.writeFileSync(tempFile, jsonContent);
    try {
      fs.renameSync(tempFile, targetFile);
    } catch (renameErr) {
      fs.writeFileSync(targetFile, jsonContent);
      try { fs.unlinkSync(tempFile); } catch (e) {}
    }
  } catch (err) {
    try {
      fs.writeFileSync(TMP_DB_FILE, jsonContent);
    } catch (e2) {
      // Kept in memory
    }
  }
}

// ---------------- CAMELCASE <-> SNAKE_CASE UTILITIES ----------------
function camelToSnake(str) {
  return str.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);
}

function snakeToCamel(str) {
  return str.replace(/_([a-z0-9])/g, (_, letter) => letter.toUpperCase());
}

function mapToSnakeCase(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    if (key.startsWith('_') || value === undefined) continue;
    result[camelToSnake(key)] = value;
  }
  return result;
}

function mapToCamelCase(data) {
  if (Array.isArray(data)) {
    return data.map(item => mapToCamelCase(item));
  }
  if (!data || typeof data !== 'object') return data;

  const result = {};
  for (const [key, value] of Object.entries(data)) {
    result[snakeToCamel(key)] = value;
  }
  return result;
}

// ---------------- SUPABASE CLOUD STORE & NATIVE TABLE HELPERS ----------------
const supabase = require('../config/supabase');

const CLOUD_SYNC_PREFIX = '__SYS_SYNC_';
const CLOUD_SYNC_SUFFIX = '__';

const missingSupabaseTables = new Set();
const missingTableTimestamps = {};
const missingTableColumns = {};

function isTableTemporarilyMissing(resourceName) {
  if (!missingSupabaseTables.has(resourceName)) return false;
  const ts = missingTableTimestamps[resourceName] || 0;
  if (Date.now() - ts > 5000) {
    missingSupabaseTables.delete(resourceName);
    delete missingTableTimestamps[resourceName];
    return false;
  }
  return true;
}

function markTableTemporarilyMissing(resourceName) {
  missingSupabaseTables.add(resourceName);
  missingTableTimestamps[resourceName] = Date.now();
}

function getCloudSyncKey(resource) {
  return `${CLOUD_SYNC_PREFIX}${resource}${CLOUD_SYNC_SUFFIX}`;
}

async function getCloudSync(resource) {
  if (!supabase) return null;
  try {
    const syncKey = getCloudSyncKey(resource);
    const { data, error } = await supabase
      .from('delivery')
      .select('items, updated_at')
      .eq('id', syncKey)
      .single();

    if (!error && data && data.items !== undefined && data.items !== null) {
      if (resource === 'settings') {
        return Array.isArray(data.items) ? (data.items[0] || {}) : data.items;
      }
      return Array.isArray(data.items) ? data.items : [];
    }
  } catch (err) {
    console.warn(`[Cloud Sync] Error fetching sync for ${resource}:`, err.message);
  }
  return null;
}

async function setCloudSync(resource, data) {
  if (!supabase) return false;
  try {
    const syncKey = getCloudSyncKey(resource);
    const itemsPayload = Array.isArray(data) ? data : [data];
    const { error } = await supabase
      .from('delivery')
      .upsert({
        id: syncKey,
        customer_name: '__UBM_SYS_STORE__',
        items: itemsPayload,
        notes: `Cloud store synchronization for ${resource}`,
        updated_at: new Date().toISOString()
      });

    if (error) {
      console.warn(`[Cloud Sync] Error saving sync for ${resource}:`, error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn(`[Cloud Sync] Exception saving sync for ${resource}:`, err.message);
    return false;
  }
}

function isValidDateString(val) {
  if (!val || typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed || trimmed === '-') return false;
  return /^\d{4}-\d{2}-\d{2}/.test(trimmed);
}

function toSqlDateOrNull(val, fallbackToday = false) {
  if (isValidDateString(val)) {
    return val.trim().slice(0, 10);
  }
  return fallbackToday ? new Date().toISOString().split('T')[0] : null;
}

function toSqlTimestampOrNull(val, fallbackNow = false) {
  if (val && typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed && trimmed !== '-' && !Number.isNaN(Date.parse(trimmed))) {
      return new Date(trimmed).toISOString();
    }
  } else if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString();
  }
  return fallbackNow ? new Date().toISOString() : null;
}

const TIMESTAMP_COLS = new Set([
  'approval_ketua_ubm_date',
  'approval_direktur_date',
  'approval_wadir1_date',
  'approval_ppic_date',
  'approval_keuangan_date',
  'published_at',
  'created_at',
  'updated_at'
]);

const NOT_NULL_DATE_COLS = new Set([
  'quotation_date',
  'order_date',
  'po_date',
  'invoice_date',
  'request_date',
  'created_date',
  'delivery_date',
  'start_date',
  'bast_date',
  'report_date',
  'schedule_date',
  'ticket_date',
  'claim_date'
]);

const NULLABLE_DATE_COLS = new Set([
  'due_date',
  'expected_date',
  'valid_until',
  'end_date',
  'handed_over_date',
  'disbursement_date',
  'date'
]);

// ==================== PO DOCUMENT CARRIER HELPERS ====================
function embedPOInNotes(notes, poDoc) {
  const cleanNotes = (notes || '').replace(/<!--UBM_PO_DATA:[\s\S]*?-->/g, '').trim();
  if (!poDoc || (!poDoc.url && !poDoc.name)) return cleanNotes;
  const payload = JSON.stringify({
    name: poDoc.name || 'PO-Pelanggan.pdf',
    url: poDoc.url || '',
    uploadedAt: poDoc.uploadedAt || new Date().toISOString()
  });
  return cleanNotes ? `${cleanNotes}\n<!--UBM_PO_DATA:${payload}-->` : `<!--UBM_PO_DATA:${payload}-->`;
}

function extractPOFromNotes(notes) {
  if (!notes || typeof notes !== 'string') return null;
  const match = notes.match(/<!--UBM_PO_DATA:([\s\S]*?)-->/);
  if (match && match[1]) {
    try {
      const parsed = JSON.parse(match[1]);
      if (parsed && (parsed.url || parsed.name)) {
        return parsed;
      }
    } catch (e) {}
  }
  return null;
}

function cleanDisplayNotes(notes) {
  if (!notes || typeof notes !== 'string') return '';
  return notes
    .replace(/<!--UBM_PO_DATA:[\s\S]*?-->/g, '')
    .replace(/<!--UBM_BOM_META:[\s\S]*?-->/g, '')
    .replace(/<!--UBM_APPROVAL_DATA:[\s\S]*?-->/g, '')
    .replace(/<!--UBM_QUO_APPROVAL:[\s\S]*?-->/g, '')
    .replace(/<!--UBM_PR_APPROVAL:[\s\S]*?-->/g, '')
    .trim();
}

// ==================== PURCHASING (PR) DUAL APPROVAL CARRIER HELPERS ====================
function embedPurchasingApprovalInNotes(notes, approvalData) {
  const cleanNotes = (notes || '').replace(/<!--UBM_PR_APPROVAL:[\s\S]*?-->/g, '').trim();
  if (!approvalData || (
    approvalData.approvalPpic === undefined &&
    approvalData.approvalKeuangan === undefined &&
    !approvalData.approvalPpicBy &&
    !approvalData.approvalKeuanganBy &&
    !approvalData.rejectionNotes
  )) {
    return cleanNotes;
  }
  const payload = JSON.stringify({
    approvalPpic: Boolean(approvalData.approvalPpic),
    approvalPpicBy: approvalData.approvalPpicBy || '',
    approvalPpicDate: approvalData.approvalPpicDate || '',
    approvalKeuangan: Boolean(approvalData.approvalKeuangan),
    approvalKeuanganBy: approvalData.approvalKeuanganBy || '',
    approvalKeuanganDate: approvalData.approvalKeuanganDate || '',
    rejectionNotes: approvalData.rejectionNotes || ''
  });
  return cleanNotes ? `${cleanNotes}\n<!--UBM_PR_APPROVAL:${payload}-->` : `<!--UBM_PR_APPROVAL:${payload}-->`;
}

function extractPurchasingApprovalFromNotes(notes) {
  if (!notes || typeof notes !== 'string') return null;
  const match = notes.match(/<!--UBM_PR_APPROVAL:([\s\S]*?)-->/);
  if (match && match[1]) {
    try {
      const parsed = JSON.parse(match[1]);
      if (parsed && typeof parsed === 'object') {
        return parsed;
      }
    } catch (e) {}
  }
  return null;
}

function ensurePurchasingApprovalData(pr) {
  if (!pr || typeof pr !== 'object') return pr;

  // 1. Ekstrak metadata approval dari notes jika properti belum tersedia
  const meta = extractPurchasingApprovalFromNotes(pr.notes) || extractPurchasingApprovalFromNotes(pr._rawNotes);
  if (meta) {
    if (pr.approvalPpic === undefined && meta.approvalPpic !== undefined) {
      pr.approvalPpic = Boolean(meta.approvalPpic);
    } else if (meta.approvalPpic === true && pr.approvalPpic !== true && pr.status !== 'Ditolak' && pr.status !== 'Rejected') {
      pr.approvalPpic = true;
    }
    if (!pr.approvalPpicBy && meta.approvalPpicBy) pr.approvalPpicBy = meta.approvalPpicBy;
    if (!pr.approvalPpicDate && meta.approvalPpicDate) pr.approvalPpicDate = meta.approvalPpicDate;

    if (pr.approvalKeuangan === undefined && meta.approvalKeuangan !== undefined) {
      pr.approvalKeuangan = Boolean(meta.approvalKeuangan);
    } else if (meta.approvalKeuangan === true && pr.approvalKeuangan !== true && pr.status !== 'Ditolak' && pr.status !== 'Rejected') {
      pr.approvalKeuangan = true;
    }
    if (!pr.approvalKeuanganBy && meta.approvalKeuanganBy) pr.approvalKeuanganBy = meta.approvalKeuanganBy;
    if (!pr.approvalKeuanganDate && meta.approvalKeuanganDate) pr.approvalKeuanganDate = meta.approvalKeuanganDate;

    if (!pr.rejectionNotes && meta.rejectionNotes) pr.rejectionNotes = meta.rejectionNotes;
  }

  const isLegacyApproved = (pr.status === 'Disetujui' || pr.status === 'Stock' || pr.status === 'Approved');
  const isRejected = (pr.status === 'Ditolak' || pr.status === 'Rejected');

  if (isRejected) {
    pr.approvalPpic = Boolean(pr.approvalPpic);
    pr.approvalKeuangan = Boolean(pr.approvalKeuangan);
  } else if (isLegacyApproved) {
    // Pertahankan backward compatibility untuk PR yang sudah berstatus Disetujui/Stock sebelum fitur dual approval
    if (pr.approvalPpic !== true) {
      pr.approvalPpic = true;
      pr.approvalPpicBy = pr.approvalPpicBy || (pr.approvedBy && pr.approvedBy !== '-' ? pr.approvedBy : 'PPIC (Auto-Approved)');
      pr.approvalPpicDate = pr.approvalPpicDate || pr.updatedAt || pr.requestDate || new Date().toISOString();
    }
    if (pr.approvalKeuangan !== true) {
      pr.approvalKeuangan = true;
      pr.approvalKeuanganBy = pr.approvalKeuanganBy || (pr.approvedBy && pr.approvedBy !== '-' ? pr.approvedBy : 'Keuangan (Auto-Approved)');
      pr.approvalKeuanganDate = pr.approvalKeuanganDate || pr.updatedAt || pr.requestDate || new Date().toISOString();
    }
  } else {
    pr.approvalPpic = Boolean(pr.approvalPpic);
    pr.approvalKeuangan = Boolean(pr.approvalKeuangan);
    if (pr.approvalPpic && pr.approvalKeuangan) {
      pr.status = 'Disetujui';
    } else if (!pr.status || pr.status === 'Pending' || pr.status === 'In Review') {
      pr.status = 'Pengajuan';
    }
  }

  if (pr.approvalPpic || pr.approvalKeuangan || pr.approvalPpicBy || pr.approvalKeuanganBy || pr.rejectionNotes) {
    pr.notes = embedPurchasingApprovalInNotes(pr.notes, pr);
  }

  return pr;
}

function isPurchasingDualApproved(pr) {
  if (!pr || typeof pr !== 'object') return false;
  if (pr.status === 'Ditolak' || pr.status === 'Rejected') return false;
  return Boolean(
    pr.approvalPpic === true &&
    pr.approvalKeuangan === true &&
    (pr.status === 'Disetujui' || pr.status === 'Stock' || pr.status === 'Approved')
  );
}

// ==================== QUOTATION DUAL APPROVAL CARRIER HELPERS ====================
function embedQuotationApprovalInNotes(notes, approvalData) {
  const cleanNotes = (notes || '').replace(/<!--UBM_QUO_APPROVAL:[\s\S]*?-->/g, '').trim();
  if (!approvalData || (approvalData.approvalKetuaUbm === undefined && approvalData.approvalDirektur === undefined)) {
    return cleanNotes;
  }
  const payload = JSON.stringify({
    approvalKetuaUbm: Boolean(approvalData.approvalKetuaUbm),
    approvalKetuaUbmBy: approvalData.approvalKetuaUbmBy || '',
    approvalKetuaUbmDate: approvalData.approvalKetuaUbmDate || '',
    approvalDirektur: Boolean(approvalData.approvalDirektur),
    approvalDirekturBy: approvalData.approvalDirekturBy || '',
    approvalDirekturDate: approvalData.approvalDirekturDate || ''
  });
  return cleanNotes ? `${cleanNotes}\n<!--UBM_QUO_APPROVAL:${payload}-->` : `<!--UBM_QUO_APPROVAL:${payload}-->`;
}

function extractQuotationApprovalFromNotes(notes) {
  if (!notes || typeof notes !== 'string') return null;
  const match = notes.match(/<!--UBM_QUO_APPROVAL:([\s\S]*?)-->/);
  if (match && match[1]) {
    try {
      const parsed = JSON.parse(match[1]);
      if (parsed && typeof parsed === 'object') {
        return parsed;
      }
    } catch (e) {}
  }
  return null;
}

function ensureQuotationApprovalData(quo, db = null) {
  if (!quo || typeof quo !== 'object') return quo;

  // 0. Guard ketat: Hanya Quotation berstatus Draft murni yang tidak memiliki status approval
  if (quo.status && quo.status !== 'Draft') {
    quo.isDraft = false;
  }
  const isDraftQuo = quo.status === 'Draft' || (Boolean(quo.isDraft) && (!quo.status || quo.status === 'Draft'));
  if (isDraftQuo && quo.status !== 'Sent' && quo.status !== 'Accepted' && quo.status !== 'Pengajuan' && quo.status !== 'Rejected') {
    quo.status = 'Draft';
    quo.isDraft = true;
    quo.approvalKetuaUbm = false;
    quo.approvalKetuaUbmBy = null;
    quo.approvalKetuaUbmDate = null;
    quo.approvalDirektur = false;
    quo.approvalDirekturBy = null;
    quo.approvalDirekturDate = null;
    if (typeof quo.notes === 'string' && quo.notes.includes('<!--UBM_QUO_APPROVAL:')) {
      quo.notes = quo.notes.replace(/<!--UBM_QUO_APPROVAL:[\s\S]*?-->/g, '').trim();
    }
    if (typeof quo._rawNotes === 'string' && quo._rawNotes.includes('<!--UBM_QUO_APPROVAL:')) {
      quo._rawNotes = quo._rawNotes.replace(/<!--UBM_QUO_APPROVAL:[\s\S]*?-->/g, '').trim();
    }
    return quo;
  }

  quo.isDraft = false;

  // 1. Ekstrak dari notes atau _rawNotes jika ada
  const meta = extractQuotationApprovalFromNotes(quo.notes) || extractQuotationApprovalFromNotes(quo._rawNotes);
  if (meta) {
    if ((quo.approvalKetuaUbm === undefined || quo.approvalKetuaUbm === null || (quo.approvalKetuaUbm === false && meta.approvalKetuaUbm === true)) && meta.approvalKetuaUbm !== undefined) {
      quo.approvalKetuaUbm = Boolean(meta.approvalKetuaUbm);
    }
    if (!quo.approvalKetuaUbmBy && meta.approvalKetuaUbmBy) {
      quo.approvalKetuaUbmBy = meta.approvalKetuaUbmBy;
    }
    if (!quo.approvalKetuaUbmDate && meta.approvalKetuaUbmDate) {
      quo.approvalKetuaUbmDate = meta.approvalKetuaUbmDate;
    }
    if ((quo.approvalDirektur === undefined || quo.approvalDirektur === null || (quo.approvalDirektur === false && meta.approvalDirektur === true)) && meta.approvalDirektur !== undefined) {
      quo.approvalDirektur = Boolean(meta.approvalDirektur);
    }
    if (!quo.approvalDirekturBy && meta.approvalDirekturBy) {
      quo.approvalDirekturBy = meta.approvalDirekturBy;
    }
    if (!quo.approvalDirekturDate && meta.approvalDirekturDate) {
      quo.approvalDirekturDate = meta.approvalDirekturDate;
    }
  }

  // 2. Jika ada nama penyetuju dan bukan berstatus ditolak, maka flag approval HARUS TRUE
  if (quo.approvalKetuaUbmBy && !String(quo.approvalKetuaUbmBy).startsWith('Ditolak') && quo.status !== 'Rejected') {
    quo.approvalKetuaUbm = true;
  }
  if (quo.approvalDirekturBy && !String(quo.approvalDirekturBy).startsWith('Ditolak') && quo.status !== 'Rejected') {
    quo.approvalDirektur = true;
  }

  // 3. Kriteria Auto-Approval untuk Quotation legacy/lama yang sudah dikonversi atau Accepted
  const currentDb = db || (typeof readDB === 'function' ? readDB() : null);
  const ordersList = currentDb?.orders || [];
  const isConverted = Boolean(
    quo.orderId ||
    ordersList.some(o => o.quotationId === quo.id || (o.notes && o.notes.includes(quo.id))) ||
    quo.status === 'Accepted'
  );

  if (isConverted) {
    if (quo.approvalKetuaUbm !== true) {
      quo.approvalKetuaUbm = true;
      quo.approvalKetuaUbmBy = quo.approvalKetuaUbmBy || 'Ketua UBM (Auto-Approved Quotation Berjalan)';
      quo.approvalKetuaUbmDate = quo.approvalKetuaUbmDate || quo.quotationDate || new Date().toISOString();
    }
    if (quo.approvalDirektur !== true) {
      quo.approvalDirektur = true;
      quo.approvalDirekturBy = quo.approvalDirekturBy || 'Direktur (Auto-Approved Quotation Berjalan)';
      quo.approvalDirekturDate = quo.approvalDirekturDate || quo.quotationDate || new Date().toISOString();
    }
    if (quo.status === 'Pengajuan' || !quo.status) {
      quo.status = 'Accepted';
    }
  } else {
    // Quotation terbit baru: harus persetujuan eksplisit
    quo.approvalKetuaUbm = Boolean(quo.approvalKetuaUbm);
    quo.approvalDirektur = Boolean(quo.approvalDirektur);
    if (quo.approvalKetuaUbm && quo.approvalDirektur && (quo.status === 'Sent' || quo.status === 'Pengajuan' || !quo.status)) {
      quo.status = 'Accepted';
    }
  }

  // Benamkan ke notes agar tidak hilang
  if (quo.approvalKetuaUbm || quo.approvalDirektur) {
    quo.notes = embedQuotationApprovalInNotes(quo.notes, quo);
    quo._rawNotes = quo.notes;
  }

  return quo;
}

// ==================== ORDER DUAL APPROVAL CARRIER HELPERS ====================
function embedApprovalInNotes(notes, approvalData) {
  const cleanNotes = (notes || '').replace(/<!--UBM_APPROVAL_DATA:[\s\S]*?-->/g, '').trim();
  if (!approvalData || (approvalData.approvalKetuaUbm === undefined && approvalData.approvalWadir1 === undefined)) {
    return cleanNotes;
  }
  const payload = JSON.stringify({
    approvalKetuaUbm: Boolean(approvalData.approvalKetuaUbm),
    approvalKetuaUbmBy: approvalData.approvalKetuaUbmBy || '',
    approvalKetuaUbmDate: approvalData.approvalKetuaUbmDate || '',
    approvalWadir1: Boolean(approvalData.approvalWadir1),
    approvalWadir1By: approvalData.approvalWadir1By || '',
    approvalWadir1Date: approvalData.approvalWadir1Date || ''
  });
  return cleanNotes ? `${cleanNotes}\n<!--UBM_APPROVAL_DATA:${payload}-->` : `<!--UBM_APPROVAL_DATA:${payload}-->`;
}

function extractApprovalFromNotes(notes) {
  if (!notes || typeof notes !== 'string') return null;
  const match = notes.match(/<!--UBM_APPROVAL_DATA:([\s\S]*?)-->/);
  if (match && match[1]) {
    try {
      const parsed = JSON.parse(match[1]);
      if (parsed && typeof parsed === 'object') {
        return parsed;
      }
    } catch (e) {}
  }
  return null;
}

function ensureOrderApprovalData(order, db = null) {
  if (!order || typeof order !== 'object') return order;

  // 1. Ekstrak dari notes jika belum ada di properti objek
  const meta = extractApprovalFromNotes(order.notes) || extractApprovalFromNotes(order._rawNotes);
  if (meta) {
    if (order.approvalKetuaUbm === undefined && meta.approvalKetuaUbm !== undefined) {
      order.approvalKetuaUbm = Boolean(meta.approvalKetuaUbm);
    }
    if (!order.approvalKetuaUbmBy && meta.approvalKetuaUbmBy) {
      order.approvalKetuaUbmBy = meta.approvalKetuaUbmBy;
    }
    if (!order.approvalKetuaUbmDate && meta.approvalKetuaUbmDate) {
      order.approvalKetuaUbmDate = meta.approvalKetuaUbmDate;
    }
    if (order.approvalWadir1 === undefined && meta.approvalWadir1 !== undefined) {
      order.approvalWadir1 = Boolean(meta.approvalWadir1);
    }
    if (!order.approvalWadir1By && meta.approvalWadir1By) {
      order.approvalWadir1By = meta.approvalWadir1By;
    }
    if (!order.approvalWadir1Date && meta.approvalWadir1Date) {
      order.approvalWadir1Date = meta.approvalWadir1Date;
    }
  }

  // 2. Kriteria Auto-Approval untuk project sebelumnya yang tombol aksinya sudah aktif
  // Proyek yang sudah memiliki dokumen PO atau sudah dalam status Accepted/Confirmed/In Production/Delivered
  const isLegacyActive = Boolean(
    order.poDocument ||
    order.poFileUrl ||
    order.poFileName ||
    ['Accepted', 'Confirmed', 'In Production', 'Delivered'].includes(order.status)
  );

  if (isLegacyActive) {
    if (order.approvalKetuaUbm !== true) {
      order.approvalKetuaUbm = true;
      order.approvalKetuaUbmBy = order.approvalKetuaUbmBy || 'Ketua UBM (Auto-Approved Proyek Berjalan)';
      order.approvalKetuaUbmDate = order.approvalKetuaUbmDate || order.orderDate || new Date().toISOString();
    }
    if (order.approvalWadir1 !== true) {
      order.approvalWadir1 = true;
      order.approvalWadir1By = order.approvalWadir1By || 'Wakil Direktur I (Auto-Approved Proyek Berjalan)';
      order.approvalWadir1Date = order.approvalWadir1Date || order.orderDate || new Date().toISOString();
    }
    if (order.status === 'Pengajuan' || !order.status) {
      order.status = 'Accepted';
    }
  } else {
    // Order baru: harus persetujuan asli
    order.approvalKetuaUbm = Boolean(order.approvalKetuaUbm);
    order.approvalWadir1 = Boolean(order.approvalWadir1);
  }

  // Benamkan ke notes agar tidak hilang saat disimpan ke tabel Supabase native
  if (order.approvalKetuaUbm || order.approvalWadir1) {
    order.notes = embedApprovalInNotes(order.notes, order);
  }

  return order;
}

function embedBOMMetaInNotes(notes, meta) {
  const cleanNotes = (notes || '').replace(/<!--UBM_BOM_META:[\s\S]*?-->/g, '').trim();
  if (!meta || (!meta.orderId && !meta.projectId && !meta.projectName && !meta.customerName)) {
    return cleanNotes;
  }
  const payload = JSON.stringify({
    orderId: meta.orderId || '',
    projectId: meta.projectId || '',
    projectName: meta.projectName || '',
    customerName: meta.customerName || ''
  });
  return cleanNotes ? `${cleanNotes}\n<!--UBM_BOM_META:${payload}-->` : `<!--UBM_BOM_META:${payload}-->`;
}

function extractBOMMetaFromNotes(notes) {
  if (!notes || typeof notes !== 'string') return null;
  const match = notes.match(/<!--UBM_BOM_META:([\s\S]*?)-->/);
  if (match && match[1]) {
    try {
      const parsed = JSON.parse(match[1]);
      if (parsed && typeof parsed === 'object') {
        return parsed;
      }
    } catch (e) {}
  }
  return null;
}

function ensureBOMProjectData(bom, db = null) {
  if (!bom || typeof bom !== 'object') return bom;
  const meta = extractBOMMetaFromNotes(bom.notes) || extractBOMMetaFromNotes(bom._rawNotes);
  if (meta) {
    if (!bom.orderId && meta.orderId) bom.orderId = meta.orderId;
    if (!bom.projectId && meta.projectId) bom.projectId = meta.projectId;
    if (!bom.projectName && meta.projectName) bom.projectName = meta.projectName;
    if (!bom.customerName && meta.customerName) bom.customerName = meta.customerName;
  }
  if (bom.orderId && (!bom.projectName || !bom.customerName)) {
    const orders = db?.orders || [];
    const ord = Array.isArray(orders) ? orders.find(o => o.id === bom.orderId) : null;
    if (ord) {
      if (!bom.customerName) bom.customerName = ord.customerName || '';
      if (!bom.projectName) bom.projectName = `Project ${ord.id} - ${ord.customerName || ''}`;
    }
  }
  if (bom.notes && typeof bom.notes === 'string' && bom.notes.includes('<!--UBM_BOM_META:')) {
    bom._rawNotes = bom.notes;
    bom.notes = cleanDisplayNotes(bom.notes);
  }
  return bom;
}

function ensureOrderPOData(order) {
  if (!order) return order;
  if (!order.poDocument && !order.poFileUrl) {
    const fromNotes = extractPOFromNotes(order.notes);
    if (fromNotes) {
      order.poDocument = fromNotes;
      order.poFileUrl = fromNotes.url || '';
      order.poFileName = fromNotes.name || 'PO-Pelanggan.pdf';
    }
  } else if (order.poDocument && !order.poFileUrl) {
    order.poFileUrl = order.poDocument.url || '';
    order.poFileName = order.poDocument.name || 'PO-Pelanggan.pdf';
  } else if (!order.poDocument && order.poFileUrl) {
    order.poDocument = {
      name: order.poFileName || 'PO-Pelanggan.pdf',
      url: order.poFileUrl,
      uploadedAt: order.updatedAt || new Date().toISOString()
    };
  }
  return order;
}

function ensureProjectData(project) {
  if (!project || typeof project !== 'object') return project;
  if (!project.poDocument && !project.poFileUrl) {
    const fromNotes = extractPOFromNotes(project.notes);
    if (fromNotes) {
      project.poDocument = fromNotes;
      project.poFileUrl = fromNotes.url || '';
      project.poFileName = fromNotes.name || 'PO-Pelanggan.pdf';
    }
  } else if (project.poDocument && !project.poFileUrl) {
    project.poFileUrl = project.poDocument.url || '';
    project.poFileName = project.poDocument.name || 'PO-Pelanggan.pdf';
  } else if (!project.poDocument && project.poFileUrl) {
    project.poDocument = {
      name: project.poFileName || 'PO-Pelanggan.pdf',
      url: project.poFileUrl,
      uploadedAt: project.updatedAt || new Date().toISOString()
    };
  }

  // Preserve raw notes with embedded PO or comments while cleaning display notes
  if (project.notes && typeof project.notes === 'string' && (project.notes.includes('<!--UBM_PO_DATA:') || project.notes.includes('<!--UBM_BOM_META:') || project.notes.includes('<!--'))) {
    project._rawNotes = project.notes;
    project.notes = cleanDisplayNotes(project.notes);
  }

  const tasks = Array.isArray(project.tasks) && project.tasks.length > 0
    ? project.tasks
    : (Array.isArray(project.milestones) ? project.milestones : []);
  project.tasks = tasks;
  project.milestones = tasks;

  return project;
}

async function syncProjectTasksToSupabase(projectId, tasks) {
  if (!supabase || !projectId || !Array.isArray(tasks)) return;
  try {
    const rows = tasks.map((t, idx) => ({
      id: String(t.id || `task-${projectId}-${idx + 1}`),
      project_id: projectId,
      title: t.title || t.name || `Task ${idx + 1}`,
      start_date: toSqlDateOrNull(t.startDate, false),
      due_date: toSqlDateOrNull(t.dueDate, false),
      status: t.status || 'Pending',
      pic: t.pic || (Array.isArray(t.pics) ? t.pics.join(', ') : ''),
      pics: Array.isArray(t.pics) ? t.pics : (t.pic ? t.pic.split(',').map(s => s.trim()).filter(Boolean) : []),
      subtasks: Array.isArray(t.subtasks) ? t.subtasks : [],
      report: t.report || { description: '', reportUrl: '', images: [] },
      comments: Array.isArray(t.comments) ? t.comments : [],
      additional_components: Array.isArray(t.additionalComponents) ? t.additionalComponents : [],
      notes: t.notes || '',
      order_index: idx,
      updated_at: new Date().toISOString()
    }));

    if (rows.length > 0) {
      const { error } = await supabase.from('project_tasks').upsert(rows, { onConflict: 'id' });
      if (!error) {
        const currentIds = rows.map(r => r.id);
        const { data: existingRows } = await supabase.from('project_tasks').select('id').eq('project_id', projectId);
        if (Array.isArray(existingRows)) {
          const toDelete = existingRows.filter(r => !currentIds.includes(r.id)).map(r => r.id);
          if (toDelete.length > 0) {
            await supabase.from('project_tasks').delete().in('id', toDelete);
          }
        }
      }
    } else {
      await supabase.from('project_tasks').delete().eq('project_id', projectId);
    }
  } catch (err) {
    // Graceful fallback if table does not exist in Supabase yet
  }
}

async function loadProjectTasksFromSupabase(projectId) {
  if (!supabase || !projectId) return null;
  try {
    const { data, error } = await supabase
      .from('project_tasks')
      .select('*')
      .eq('project_id', projectId)
      .order('order_index', { ascending: true });
    if (error || !Array.isArray(data) || data.length === 0) return null;
    return data.map(row => ({
      id: row.id,
      title: row.title,
      startDate: row.start_date || '',
      dueDate: row.due_date || '',
      status: row.status || 'Pending',
      pic: row.pic || '',
      pics: Array.isArray(row.pics) ? row.pics : (row.pic ? row.pic.split(',').map(s => s.trim()).filter(Boolean) : []),
      subtasks: Array.isArray(row.subtasks) ? row.subtasks : [],
      report: row.report || { description: '', reportUrl: '', images: [] },
      comments: Array.isArray(row.comments) ? row.comments : [],
      additionalComponents: Array.isArray(row.additional_components) ? row.additional_components : [],
      notes: row.notes || ''
    }));
  } catch (e) {
    return null;
  }
}

function prepareNativeTablePayload(resourceName, rawItem) {
  if (!rawItem || typeof rawItem !== 'object') return {};
  const item = { ...rawItem };
  delete item._syncedNative;

  const today = new Date().toISOString().split('T')[0];

  // Normalize resource-specific fields before converting to snake_case
  if (resourceName === 'orders') {
    item.customerName = item.customerName || 'Customer';
    item.orderDate = toSqlDateOrNull(item.orderDate, true);
    item.dueDate = toSqlDateOrNull(item.dueDate, false);
    item.status = item.status || 'Pengajuan';
    item.items = Array.isArray(item.items) ? item.items : [];
    item.subtotal = Number(item.subtotal ?? 0);
    item.taxRate = Number(item.taxRate ?? 11);
    item.taxAmount = Number(item.taxAmount ?? 0);
    item.grandTotal = Number(item.grandTotal ?? item.subtotal ?? 0);

    // Guaranteed PO carrier in notes for Supabase orders table
    const poDoc = item.poDocument || (item.poFileUrl ? { name: item.poFileName || 'PO-Pelanggan.pdf', url: item.poFileUrl } : null);
    if (poDoc) {
      item.notes = embedPOInNotes(item.notes, poDoc);
    }

    // Guaranteed Dual Approval carrier in notes and native columns for Supabase orders table
    ensureOrderApprovalData(item);
    item.approvalKetuaUbm = Boolean(item.approvalKetuaUbm);
    item.approvalKetuaUbmBy = item.approvalKetuaUbmBy || null;
    item.approvalKetuaUbmDate = toSqlDateOrNull(item.approvalKetuaUbmDate, false);
    item.approvalWadir1 = Boolean(item.approvalWadir1);
    item.approvalWadir1By = item.approvalWadir1By || null;
    item.approvalWadir1Date = toSqlDateOrNull(item.approvalWadir1Date, false);
    if (item.approvalKetuaUbm || item.approvalWadir1) {
      item.notes = embedApprovalInNotes(item.notes, item);
    }
  } else if (resourceName === 'po') {
    item.vendorName = item.vendorName || 'Vendor';
    item.poDate = toSqlDateOrNull(item.poDate, true);
    item.expectedDate = toSqlDateOrNull(item.expectedDate || item.expectedDelivery, false);
    item.status = item.status || 'Pending Approval';
    item.paymentTerms = item.paymentTerms || 'NET 30';
    item.items = Array.isArray(item.items) ? item.items : [];
    const totalAmt = Number(item.grandTotal ?? item.totalAmount ?? item.subtotal ?? 0);
    item.subtotal = Number(item.subtotal ?? totalAmt);
    item.taxRate = Number(item.taxRate ?? 0);
    item.taxAmount = Number(item.taxAmount ?? 0);
    item.grandTotal = totalAmt;
  } else if (resourceName === 'invoices') {
    item.customerName = item.customerName || 'Customer';
    const invDate = toSqlDateOrNull(item.invoiceDate, true);
    item.invoiceDate = invDate;
    // invoices.due_date is NOT NULL in Supabase schema
    item.dueDate = toSqlDateOrNull(item.dueDate, false) || invDate || today;
    item.status = item.status || 'Unpaid';
    item.paymentMethod = item.paymentMethod || 'Bank Transfer';
    item.items = Array.isArray(item.items) ? item.items : [];
    item.subtotal = Number(item.subtotal ?? item.grandTotal ?? 0);
    item.taxRate = Number(item.taxRate ?? 11);
    item.taxAmount = Number(item.taxAmount ?? 0);
    item.grandTotal = Number(item.grandTotal ?? item.subtotal ?? 0);
    item.paidAmount = Number(item.paidAmount ?? 0);
    item.balanceDue = Number(item.balanceDue ?? Math.max(0, item.grandTotal - item.paidAmount));
  } else if (resourceName === 'purchasing') {
    item.requestor = item.requestor || item.picName || 'Tim Produksi';
    item.department = item.department || 'Produksi & Project';
    item.requestDate = toSqlDateOrNull(item.requestDate || item.requiredDate, true);
    item.urgency = item.urgency || 'Medium';
    item.status = item.status || 'Pengajuan';
    item.items = Array.isArray(item.items) ? item.items : [];
    item.totalEstimated = Number(item.totalEstimated ?? item.grandTotal ?? 0);
    item.approvedBy = item.approvedBy || '-';
    item.approvalPpic = Boolean(item.approvalPpic);
    item.approvalPpicBy = item.approvalPpicBy || null;
    item.approvalPpicDate = item.approvalPpicDate || null;
    item.approvalKeuangan = Boolean(item.approvalKeuangan);
    item.approvalKeuanganBy = item.approvalKeuanganBy || null;
    item.approvalKeuanganDate = item.approvalKeuanganDate || null;
    item.rejectionNotes = item.rejectionNotes || null;
    ensurePurchasingApprovalData(item);
  } else if (resourceName === 'bom') {
    item.productName = item.productName || 'Produk Manufaktur';
    item.productCode = item.productCode || item.id || 'BOM-ITEM';
    item.revision = item.revision || 'v1.0';
    item.category = item.category || 'General Assembly';
    item.createdDate = toSqlDateOrNull(item.createdDate, true);
    item.status = item.status || 'Pengajuan';
    const comps = Array.isArray(item.components) ? item.components : [];
    item.components = comps;
    const labor = Number(item.laborCost ?? 0);
    const overhead = Number(item.overheadCost ?? 0);
    const matCost = item.materialCost !== undefined
      ? Number(item.materialCost)
      : comps.reduce((sum, c) => sum + ((Number(c.qty) || 0) * (Number(c.unitCost) || 0)), 0);
    item.laborCost = labor;
    item.overheadCost = overhead;
    item.materialCost = matCost;
    item.totalEstimatedCost = item.totalEstimatedCost !== undefined
      ? Number(item.totalEstimatedCost)
      : (matCost + labor + overhead);

    // Guaranteed BOM project/order linkage carrier in notes
    const bomMeta = {
      orderId: item.orderId || '',
      projectId: item.projectId || '',
      projectName: item.projectName || '',
      customerName: item.customerName || ''
    };
    if (bomMeta.orderId || bomMeta.projectId || bomMeta.projectName || bomMeta.customerName) {
      item.notes = embedBOMMetaInNotes(item.notes, bomMeta);
    }
  } else if (resourceName === 'delivery') {
    item.customerName = item.customerName || 'Customer';
    item.deliveryDate = toSqlDateOrNull(item.deliveryDate, true);
    item.status = item.status || 'Packing / Ready';
    item.items = Array.isArray(item.items) ? item.items : [];
    item.receivedBy = item.receivedBy || '-';
    item.receivedAt = item.receivedAt || '-';
  } else if (resourceName === 'quotations') {
    const isDraftQuo = item.status === 'Draft' || Boolean(item.isDraft);
    item.quotationType = item.quotationType || 'produk';
    item.customerName = (item.customerName !== undefined && item.customerName !== null && String(item.customerName).trim() !== '')
      ? String(item.customerName).trim()
      : (isDraftQuo ? '' : 'Calon Pelanggan (Ditulis Tangan)');
    item.projectName = item.projectName || '';
    item.customerPhone = item.customerPhone || '';
    item.customerEmail = item.customerEmail || '';
    item.customerAddress = item.customerAddress || '';
    item.picName = item.picName || '';
    item.quotationDate = toSqlDateOrNull(item.quotationDate, true);
    item.validUntil = toSqlDateOrNull(item.validUntil, false);
    item.status = isDraftQuo ? 'Draft' : (item.status || 'Sent');
    item.isDraft = isDraftQuo;
    item.warranty = item.warranty || '';
    item.leadTime = item.leadTime || '';
    item.paymentTerms = item.paymentTerms || '';
    item.items = Array.isArray(item.items) ? item.items : [];
    item.additionalServices = Array.isArray(item.additionalServices) ? item.additionalServices : [];
    item.rabItems = Array.isArray(item.rabItems) ? item.rabItems : [];
    item.mainItemsTotal = Number(item.mainItemsTotal ?? 0);
    item.servicesTotal = Number(item.servicesTotal ?? 0);
    item.itemsTotal = Number(item.itemsTotal ?? 0);
    item.warrantyFee = Number(item.warrantyFee ?? 0);
    item.subtotal = Number(item.subtotal ?? 0);
    item.discount = Number(item.discount ?? 0);
    item.taxRate = Number(item.taxRate ?? 11);
    item.taxAmount = Number(item.taxAmount ?? 0);
    item.grandTotal = Number(item.grandTotal ?? 0);
    item.totalModal = Number(item.totalModal ?? 0);
    item.estimatedProfit = Number(item.estimatedProfit ?? 0);
    item.rejectionNotes = item.rejectionNotes || null;
    item.createdBy = item.createdBy || null;
    item.publishedAt = isDraftQuo ? null : toSqlTimestampOrNull(item.publishedAt || item.createdAt, true);

    // Guaranteed Dual Approval carrier in notes and native columns for Supabase quotations table
    ensureQuotationApprovalData(item);
    item.approvalKetuaUbm = isDraftQuo ? false : Boolean(item.approvalKetuaUbm);
    item.approvalKetuaUbmBy = isDraftQuo ? null : (item.approvalKetuaUbmBy || null);
    item.approvalKetuaUbmDate = isDraftQuo ? null : toSqlTimestampOrNull(item.approvalKetuaUbmDate, false);
    item.approvalDirektur = isDraftQuo ? false : Boolean(item.approvalDirektur);
    item.approvalDirekturBy = isDraftQuo ? null : (item.approvalDirekturBy || null);
    item.approvalDirekturDate = isDraftQuo ? null : toSqlTimestampOrNull(item.approvalDirekturDate, false);
  } else if (resourceName === 'projects') {
    item.projectName = item.projectName || item.customerName || 'Project UBM';
    item.customerName = item.customerName || 'Internal UBM';
    item.startDate = toSqlDateOrNull(item.startDate, true);
    item.endDate = toSqlDateOrNull(item.endDate || item.dueDate, false);
    item.dueDate = toSqlDateOrNull(item.dueDate, false);
    item.status = item.status || 'Planning';
    item.progressPercent = Number(item.progressPercent ?? 0);
    item.isService = Boolean(item.isService || String(item.quotationType || '').toLowerCase() === 'jasa');
    const normalizedTasks = Array.isArray(item.tasks) && item.tasks.length > 0
      ? item.tasks
      : (Array.isArray(item.milestones) ? item.milestones : []);
    item.milestones = normalizedTasks;
    item.tasks = normalizedTasks;
    item.team = Array.isArray(item.team) ? item.team : [];
    if (item.orderId && typeof item.notes === 'string' && item.notes.includes('<!--UBM_PO_DATA:')) {
      item.notes = cleanDisplayNotes(item.notes);
    }
  } else if (resourceName === 'activity_logs') {
    item.task = item.task || 'Kegiatan Operasional';
    item.pic = item.pic || 'Tim UBM';
    item.startDate = toSqlDateOrNull(item.startDate, true);
    item.endDate = toSqlDateOrNull(item.endDate || item.startDate, true);
    item.status = item.status || 'Sedang Berjalan';
    item.report = (item.report && typeof item.report === 'object') ? item.report : {};
  } else if (resourceName === 'purchasing_process') {
    item.prId = item.prId || '';
    item.itemIndex = Number(item.itemIndex ?? 0);
    item.requestor = item.requestor || 'Tim Produksi';
    item.department = item.department || 'Engineering & Produksi';
    item.requestDate = toSqlDateOrNull(item.requestDate, true);
    item.itemName = item.itemName || 'Barang Pengadaan';
    item.specs = item.specs || '';
    item.qty = Number(item.qty ?? 1);
    item.unit = item.unit || 'Pcs';
    item.estimatedPrice = Number(item.estimatedPrice ?? 0);
    item.purchasePrice = Number(item.purchasePrice ?? item.estimatedPrice ?? 0);
    item.totalCost = Number(item.totalCost ?? (item.qty * item.purchasePrice) ?? 0);
    item.orderDate = toSqlDateOrNull(item.orderDate, false);
    item.orderLink = item.orderLink || '';
    item.arrivalDate = toSqlDateOrNull(item.arrivalDate, false);
    item.recipientName = item.recipientName || item.recipient || item.receivedBy || '';
    item.itemPhoto = item.itemPhoto || item.photo || '';
    item.itemStatus = item.itemStatus || 'Belum Dipesan';
    item.notes = item.notes || '';
  } else if (resourceName === 'master_items') {
    item.itemKey = item.itemKey || item.key || `${(item.itemName || '').toLowerCase()}:::${(item.specs || '').toLowerCase()}`;
    item.itemName = item.itemName || 'Master Barang';
    item.specs = item.specs || '';
    item.unit = item.unit || 'Pcs';
    item.qty = Number(item.qty ?? 0);
    item.unitCost = Number(item.unitCost ?? 0);
    item.totalCost = Number(item.totalCost ?? (item.qty * item.unitCost) ?? 0);
    item.departments = Array.isArray(item.departments) ? item.departments : [];
    item.sources = Array.isArray(item.sources) ? item.sources : [];
    item.status = item.status || (item.qty > 0 ? 'Sesuai & Tersedia' : 'Habis (0)');
  } else if (resourceName === 'roles') {
    item.roleName = item.roleName || item.label || 'Member';
    item.label = item.label || item.roleName || 'Member';
    item.allowedViews = Array.isArray(item.allowedViews) ? item.allowedViews : [];
  } else if (resourceName === 'users') {
    item.name = item.name || 'Pengguna UBM';
    item.email = (item.email || '').trim().toLowerCase();
    item.password = item.password || '';
    item.role = item.role || 'Member';
    item.department = item.department || 'Operations & Management';
    item.status = item.status || 'Aktif';
    item.avatar = item.avatar || 'US';
    item.phone = item.phone || '';
    item.mustChangePassword = Boolean(item.mustChangePassword);
    item.permissions = (item.permissions && typeof item.permissions === 'object') ? item.permissions : {};
  } else if (resourceName === 'project_finances') {
    item.projectName = item.projectName || 'Project UBM';
    item.customerName = item.customerName || '-';
    item.status = item.status || 'Planning';
    item.contractSellingPrice = Number(item.contractSellingPrice ?? 0);
    item.sellingPrice = Number(item.sellingPrice ?? item.contractSellingPrice ?? 0);
    item.materialCost = Number(item.materialCost ?? 0);
    item.laborCost = Number(item.laborCost ?? 0);
    item.overheadCost = Number(item.overheadCost ?? 0);
    item.modalTotal = Number(item.modalTotal ?? (item.materialCost + item.laborCost + item.overheadCost) ?? 0);
    item.allocatedWarranty = Number(item.allocatedWarranty ?? 0);
    item.claimedWarranty = Number(item.claimedWarranty ?? 0);
    item.remainingWarranty = Number(item.remainingWarranty ?? Math.max(0, item.allocatedWarranty - item.claimedWarranty) ?? 0);
    item.grossProfit = Number(item.grossProfit ?? (item.sellingPrice - item.modalTotal) ?? 0);
    item.netProfit = Number(item.netProfit ?? (item.grossProfit - item.claimedWarranty) ?? 0);
    item.profitMargin = Number(item.profitMargin ?? 0);
    item.profitLevel = item.profitLevel || 'GOOD';
    item.invoiceStatus = item.invoiceStatus || 'Unpaid';
    item.invoiceGrandTotal = Number(item.invoiceGrandTotal ?? item.contractSellingPrice ?? 0);
    item.totalPaidAmount = Number(item.totalPaidAmount ?? 0);
    item.balanceDue = Number(item.balanceDue ?? Math.max(0, item.invoiceGrandTotal - item.totalPaidAmount) ?? 0);
    item.isCustomCost = Boolean(item.isCustomCost);
  } else if (resourceName === 'settings') {
    item.id = item.id || 'current';
  } else if (resourceName === 'project_reports') {
    item.reportDate = toSqlDateOrNull(item.reportDate, true);
    item.items = Array.isArray(item.items) ? item.items : [];
    item.actualMaterials = Array.isArray(item.actualMaterials) ? item.actualMaterials : [];
    item.returnedMaterials = Array.isArray(item.returnedMaterials) ? item.returnedMaterials : [];
    item.evidenceDocs = Array.isArray(item.evidenceDocs) ? item.evidenceDocs : [];
    item.attachments = Array.isArray(item.attachments) ? item.attachments : [];
    item.workLogs = Array.isArray(item.workLogs) ? item.workLogs : [];
    item.reportEntries = Array.isArray(item.reportEntries) ? item.reportEntries : [];
    item.reportDescription = item.reportDescription || item.overallDescription || '';
    item.overallDescription = item.overallDescription || item.reportDescription || '';
    item.notes = item.notes || '';
    item.status = item.status || 'Completed';
  } else if (resourceName === 'project_work_logs') {
    item.logDate = toSqlDateOrNull(item.logDate, true);
    item.work = item.work || '';
    item.result = item.result || '';
    item.notes = item.notes || '';
  }

  const snake = mapToSnakeCase(item);

  // Sanitize any date / timestamp columns in snake_case
  for (const key of Object.keys(snake)) {
    if (TIMESTAMP_COLS.has(key)) {
      const isRequiredTs = key === 'created_at' || key === 'updated_at';
      snake[key] = toSqlTimestampOrNull(snake[key], isRequiredTs);
    } else if (NOT_NULL_DATE_COLS.has(key) || (resourceName === 'activity_logs' && key === 'end_date') || (resourceName === 'invoices' && key === 'due_date')) {
      snake[key] = toSqlDateOrNull(snake[key], true);
    } else if (NULLABLE_DATE_COLS.has(key) || key.endsWith('_date')) {
      snake[key] = toSqlDateOrNull(snake[key], false);
    }
  }

  // Untuk tabel projects, batasi ke kolom native agar tidak melakukan belasan retry PGRST204 yang memperlambat/timeout
  if (resourceName === 'projects') {
    const allowedProjectCols = new Set([
      'id', 'order_id', 'quotation_id', 'bom_id', 'project_name', 'customer_name',
      'project_lead', 'department', 'start_date', 'end_date', 'due_date',
      'status', 'progress_percent', 'is_service', 'service_expense_approved',
      'milestones', 'tasks', 'team', 'modal_cost', 'notes', 'work_logs', 'actual_usage_report', 'created_at', 'updated_at'
    ]);
    for (const col of Object.keys(snake)) {
      if (!allowedProjectCols.has(col)) {
        delete snake[col];
      }
    }
  }

  // Strip known missing columns for this table
  const knownMissing = missingTableColumns[resourceName];
  if (knownMissing && knownMissing.size > 0) {
    for (const col of knownMissing) {
      delete snake[col];
    }
  }

  return snake;
}

async function upsertNativeSupabaseRow(resourceName, item) {
  if (!supabase || !item || !item.id) return { synced: false };

  try {
    let cleanSnake = prepareNativeTablePayload(resourceName, item);

    for (let attempt = 0; attempt < 35; attempt++) {
      const res = await supabase
        .from(resourceName)
        .upsert([cleanSnake], { onConflict: 'id' })
        .select();

      if (!res.error) {
        missingSupabaseTables.delete(resourceName);
        delete missingTableTimestamps[resourceName];
        return { synced: true, data: res.data?.[0] ? mapToCamelCase(res.data[0]) : null };
      }

      const msg = res.error.message || '';
      if (res.error.code === 'PGRST205' || msg.includes('Could not find the table') || msg.includes('relation') || msg.includes('does not exist')) {
        markTableTemporarilyMissing(resourceName);
        return { synced: false };
      }

      if (res.error.code === 'PGRST204' || msg.includes('column') || msg.includes('schema')) {
        const missingCol = (
          msg.match(/'([^']+)' column/) ||
          msg.match(/column "([^"]+)"/) ||
          msg.match(/column '([^']+)'/)
        )?.[1];

        if (missingCol && Object.prototype.hasOwnProperty.call(cleanSnake, missingCol)) {
          if (!missingTableColumns[resourceName]) {
            missingTableColumns[resourceName] = new Set();
          }
          missingTableColumns[resourceName].add(missingCol);
          delete cleanSnake[missingCol];
          continue;
        }
      }

      console.warn(`[Supabase Native] Upsert warning on ${resourceName} (${item.id}):`, res.error.code, msg);
      return { synced: false, error: res.error };
    }
  } catch (err) {
    console.warn(`[Supabase Native] Upsert exception on ${resourceName}:`, err.message);
  }
  return { synced: false };
}

async function deleteNativeSupabaseRow(resourceName, id) {
  if (!supabase || !id) return false;

  try {
    const { error } = await supabase
      .from(resourceName)
      .delete()
      .eq('id', id);

    if (error) {
      const msg = error.message || '';
      if (error.code === 'PGRST205' || msg.includes('Could not find the table')) {
        markTableTemporarilyMissing(resourceName);
      }
      return false;
    }
    missingSupabaseTables.delete(resourceName);
    delete missingTableTimestamps[resourceName];
    return true;
  } catch (err) {
    return false;
  }
}

function mergeNativeAndCloudRecord(nativeCamel, cloudRecord, resourceName) {
  if (!cloudRecord) {
    const item = { ...nativeCamel, _syncedNative: true };
    if (resourceName === 'po') {
      if (item.expectedDate && !item.expectedDelivery) item.expectedDelivery = item.expectedDate;
      if (item.grandTotal !== undefined && item.totalAmount === undefined) item.totalAmount = Number(item.grandTotal);
    }
    if (resourceName === 'orders') {
      ensureOrderPOData(item);
      ensureOrderApprovalData(item);
    }
    if (resourceName === 'quotations') {
      ensureQuotationApprovalData(item);
    }
    if (resourceName === 'purchasing') {
      ensurePurchasingApprovalData(item);
    }
    if (resourceName === 'bom') {
      ensureBOMProjectData(item);
    }
    if (resourceName === 'projects') {
      ensureProjectData(item);
    }
    return item;
  }

  // Merge cloudRecord (which holds rich relational & UI metadata) with non-null native table columns
  const merged = { ...cloudRecord };
  for (const [k, v] of Object.entries(nativeCamel)) {
    if (v !== null && v !== undefined) {
      merged[k] = v;
    }
  }
  merged._syncedNative = true;

  if (resourceName === 'po') {
    if (merged.expectedDate && !merged.expectedDelivery) merged.expectedDelivery = merged.expectedDate;
    if (merged.grandTotal !== undefined && merged.totalAmount === undefined) merged.totalAmount = Number(merged.grandTotal);
  }
  if (resourceName === 'orders') {
    if (cloudRecord) {
      if (cloudRecord.approvalKetuaUbm !== undefined && (merged.approvalKetuaUbm === undefined || merged.approvalKetuaUbm === null)) {
        merged.approvalKetuaUbm = cloudRecord.approvalKetuaUbm;
      }
      if (cloudRecord.approvalKetuaUbmBy && !merged.approvalKetuaUbmBy) {
        merged.approvalKetuaUbmBy = cloudRecord.approvalKetuaUbmBy;
      }
      if (cloudRecord.approvalKetuaUbmDate && !merged.approvalKetuaUbmDate) {
        merged.approvalKetuaUbmDate = cloudRecord.approvalKetuaUbmDate;
      }
      if (cloudRecord.approvalWadir1 !== undefined && (merged.approvalWadir1 === undefined || merged.approvalWadir1 === null)) {
        merged.approvalWadir1 = cloudRecord.approvalWadir1;
      }
      if (cloudRecord.approvalWadir1By && !merged.approvalWadir1By) {
        merged.approvalWadir1By = cloudRecord.approvalWadir1By;
      }
      if (cloudRecord.approvalWadir1Date && !merged.approvalWadir1Date) {
        merged.approvalWadir1Date = cloudRecord.approvalWadir1Date;
      }
    }
    ensureOrderPOData(merged);
    ensureOrderApprovalData(merged);
  }
  if (resourceName === 'quotations') {
    if (cloudRecord) {
      if (cloudRecord.isDraft !== undefined && (merged.isDraft === undefined || merged.isDraft === null)) {
        merged.isDraft = cloudRecord.isDraft;
      }
      if (cloudRecord.createdBy && !merged.createdBy) {
        merged.createdBy = cloudRecord.createdBy;
      }
      if (cloudRecord.publishedAt && !merged.publishedAt) {
        merged.publishedAt = cloudRecord.publishedAt;
      }
      if (cloudRecord.rejectionNotes && !merged.rejectionNotes) {
        merged.rejectionNotes = cloudRecord.rejectionNotes;
      }
      if (cloudRecord.approvalKetuaUbm !== undefined) {
        if (merged.approvalKetuaUbm === undefined || merged.approvalKetuaUbm === null || (merged.approvalKetuaUbm === false && cloudRecord.approvalKetuaUbm === true && merged.status !== 'Rejected')) {
          merged.approvalKetuaUbm = cloudRecord.approvalKetuaUbm;
        }
      }
      if (cloudRecord.approvalKetuaUbmBy && !merged.approvalKetuaUbmBy) {
        merged.approvalKetuaUbmBy = cloudRecord.approvalKetuaUbmBy;
      }
      if (cloudRecord.approvalKetuaUbmDate && !merged.approvalKetuaUbmDate) {
        merged.approvalKetuaUbmDate = cloudRecord.approvalKetuaUbmDate;
      }
      if (cloudRecord.approvalDirektur !== undefined) {
        if (merged.approvalDirektur === undefined || merged.approvalDirektur === null || (merged.approvalDirektur === false && cloudRecord.approvalDirektur === true && merged.status !== 'Rejected')) {
          merged.approvalDirektur = cloudRecord.approvalDirektur;
        }
      }
      if (cloudRecord.approvalDirekturBy && !merged.approvalDirekturBy) {
        merged.approvalDirekturBy = cloudRecord.approvalDirekturBy;
      }
      if (cloudRecord.approvalDirekturDate && !merged.approvalDirekturDate) {
        merged.approvalDirekturDate = cloudRecord.approvalDirekturDate;
      }
      if (cloudRecord.status === 'Accepted' && (merged.status === 'Sent' || merged.status === 'Pengajuan' || !merged.status)) {
        merged.status = 'Accepted';
      }
      if (cloudRecord._rawNotes && !merged._rawNotes) {
        merged._rawNotes = cloudRecord._rawNotes;
      }
    }
    if (merged.approvalKetuaUbmBy && !String(merged.approvalKetuaUbmBy).startsWith('Ditolak') && merged.status !== 'Rejected' && merged.status !== 'Draft') {
      merged.approvalKetuaUbm = true;
    }
    if (merged.approvalDirekturBy && !String(merged.approvalDirekturBy).startsWith('Ditolak') && merged.status !== 'Rejected' && merged.status !== 'Draft') {
      merged.approvalDirektur = true;
    }
    if (merged.approvalKetuaUbm && merged.approvalDirektur && (merged.status === 'Sent' || merged.status === 'Pengajuan' || !merged.status)) {
      merged.status = 'Accepted';
    }
    ensureQuotationApprovalData(merged);
  }
  if (resourceName === 'purchasing') {
    if (cloudRecord) {
      if (cloudRecord.rejectionNotes && !merged.rejectionNotes) {
        merged.rejectionNotes = cloudRecord.rejectionNotes;
      }
      if (cloudRecord.approvalPpic !== undefined && (merged.approvalPpic === undefined || merged.approvalPpic === null || (merged.approvalPpic === false && cloudRecord.approvalPpic === true && merged.status !== 'Ditolak' && merged.status !== 'Rejected'))) {
        merged.approvalPpic = cloudRecord.approvalPpic;
      }
      if (cloudRecord.approvalPpicBy && !merged.approvalPpicBy) {
        merged.approvalPpicBy = cloudRecord.approvalPpicBy;
      }
      if (cloudRecord.approvalPpicDate && !merged.approvalPpicDate) {
        merged.approvalPpicDate = cloudRecord.approvalPpicDate;
      }
      if (cloudRecord.approvalKeuangan !== undefined && (merged.approvalKeuangan === undefined || merged.approvalKeuangan === null || (merged.approvalKeuangan === false && cloudRecord.approvalKeuangan === true && merged.status !== 'Ditolak' && merged.status !== 'Rejected'))) {
        merged.approvalKeuangan = cloudRecord.approvalKeuangan;
      }
      if (cloudRecord.approvalKeuanganBy && !merged.approvalKeuanganBy) {
        merged.approvalKeuanganBy = cloudRecord.approvalKeuanganBy;
      }
      if (cloudRecord.approvalKeuanganDate && !merged.approvalKeuanganDate) {
        merged.approvalKeuanganDate = cloudRecord.approvalKeuanganDate;
      }
    }
    ensurePurchasingApprovalData(merged);
  }
  if (resourceName === 'bom') {
    ensureBOMProjectData(merged);
  }
  if (resourceName === 'projects') {
    ensureProjectData(merged);
  }
  return merged;
}

/**
 * Fetches the authoritative list for a resource directly from Supabase
 * (combining Native Table rows + Cloud Store metadata).
 * Never resurrects deleted items from local data/db.json!
 */
async function fetchAuthoritativeList(resourceName) {
  const db = readDB();

  if (!supabase) {
    return Array.isArray(db[resourceName]) ? db[resourceName] : [];
  }

  try {
    const cloudData = await getCloudSync(resourceName);
    const cloudList = Array.isArray(cloudData)
      ? cloudData.filter(item => item && item.id && !String(item.id).startsWith(CLOUD_SYNC_PREFIX))
      : null;

    // Check native Supabase table if available
    if (!isTableTemporarilyMissing(resourceName) && resourceName !== 'settings') {
      let query = supabase.from(resourceName).select('*');
      if (resourceName === 'delivery') {
        query = query.not('id', 'like', `${CLOUD_SYNC_PREFIX}%`);
      }
      const { data: nativeRows, error: nativeErr } = await query.order('created_at', { ascending: false });

      if (!nativeErr && Array.isArray(nativeRows)) {
        missingSupabaseTables.delete(resourceName);
        delete missingTableTimestamps[resourceName];
        const nativeCamelList = mapToCamelCase(nativeRows);
        const nativeMap = new Map(nativeCamelList.map(r => [r.id, r]));
        const cloudMap = new Map((cloudList || []).map(c => [c.id, c]));

        const finalItems = [];
        let cloudNeedsUpdate = cloudData === null;

        // 1. Include all rows present in the native Supabase table, enriched with Cloud Sync metadata
        for (const nativeItem of nativeCamelList) {
          const cItem = cloudMap.get(nativeItem.id);
          if (!cItem || !cItem._syncedNative) {
            cloudNeedsUpdate = true;
          }
          finalItems.push(mergeNativeAndCloudRecord(nativeItem, cItem, resourceName));
        }

        // 2. Check items in cloudList that are not in nativeMap:
        // Since native table exists and is authoritative, any items in cloudList not in nativeMap
        // were deleted in Supabase. Mark cloud for update to purge them, and NEVER resurrect them.
        if (cloudList && cloudList.length > 0) {
          for (const cItem of cloudList) {
            if (!nativeMap.has(cItem.id)) {
              cloudNeedsUpdate = true;
            }
          }
        }

        db[resourceName] = finalItems;
        writeDB(db);

        if (cloudNeedsUpdate) {
          setCloudSync(resourceName, finalItems).catch(() => {});
        }
        return finalItems;
      } else if (nativeErr) {
        const msg = nativeErr.message || '';
        if (nativeErr.code === 'PGRST205' || msg.includes('Could not find the table') || msg.includes('relation') || msg.includes('does not exist')) {
          markTableTemporarilyMissing(resourceName);
        }
      }
    }

    // Native table does not exist: Cloud Sync Store in Supabase is the single source of truth
    if (cloudList !== null) {
      if (resourceName === 'orders') {
        cloudList.forEach(o => {
          ensureOrderPOData(o);
          ensureOrderApprovalData(o, db);
        });
      }
      if (resourceName === 'quotations') {
        cloudList.forEach(q => {
          ensureQuotationApprovalData(q, db);
        });
      }
      if (resourceName === 'purchasing') {
        cloudList.forEach(p => {
          ensurePurchasingApprovalData(p);
        });
      }
      db[resourceName] = cloudList;
      writeDB(db);
      return cloudList;
    } else {
      // Cloud Sync row does not exist in Supabase (e.g. cleared in Supabase) -> initialize as empty array []
      db[resourceName] = [];
      writeDB(db);
      await setCloudSync(resourceName, []);
      return [];
    }
  } catch (err) {
    console.warn(`[Supabase Authoritative] Fetch warning for ${resourceName}:`, err.message);
    return Array.isArray(db[resourceName]) ? db[resourceName] : [];
  }
}

async function saveAuthoritativeList(resourceName, items) {
  const cleanList = (Array.isArray(items) ? items : []).filter(
    item => item && item.id && !String(item.id).startsWith(CLOUD_SYNC_PREFIX)
  );
  if (resourceName === 'orders') {
    cleanList.forEach(o => {
      ensureOrderPOData(o);
      ensureOrderApprovalData(o);
    });
  }
  if (resourceName === 'quotations') {
    cleanList.forEach(q => {
      ensureQuotationApprovalData(q);
    });
  }
  if (resourceName === 'purchasing') {
    cleanList.forEach(p => {
      ensurePurchasingApprovalData(p);
    });
  }
  if (resourceName === 'projects') {
    cleanList.forEach(p => {
      ensureProjectData(p);
      const tasks = p.tasks || p.milestones || [];
      p.tasks = tasks;
      p.milestones = tasks;
      if (p.id) {
        syncProjectTasksToSupabase(p.id, tasks).catch(() => {});
      }
    });
  }
  const db = readDB();
  db[resourceName] = cleanList;
  writeDB(db);
  await setCloudSync(resourceName, cleanList);
  return cleanList;
}

function mergeResourceLists(localList, cloudList) {
  // Authoritative mode: always prefer cloudList if provided so deleted records never resurrect from local
  if (Array.isArray(cloudList)) return cloudList;
  return Array.isArray(localList) ? localList : [];
}

module.exports = {
  readDB,
  writeDB,
  mapToSnakeCase,
  mapToCamelCase,
  camelToSnake,
  snakeToCamel,
  getCloudSync,
  setCloudSync,
  getCloudSyncKey,
  prepareNativeTablePayload,
  upsertNativeSupabaseRow,
  deleteNativeSupabaseRow,
  fetchAuthoritativeList,
  saveAuthoritativeList,
  mergeResourceLists,
  missingSupabaseTables,
  embedPOInNotes,
  extractPOFromNotes,
  embedBOMMetaInNotes,
  extractBOMMetaFromNotes,
  ensureBOMProjectData,
  cleanDisplayNotes,
  ensureOrderPOData,
  ensureProjectData,
  syncProjectTasksToSupabase,
  loadProjectTasksFromSupabase,
  embedApprovalInNotes,
  extractApprovalFromNotes,
  ensureOrderApprovalData,
  embedQuotationApprovalInNotes,
  extractQuotationApprovalFromNotes,
  ensureQuotationApprovalData,
  embedPurchasingApprovalInNotes,
  extractPurchasingApprovalFromNotes,
  ensurePurchasingApprovalData,
  isPurchasingDualApproved,
  CLOUD_SYNC_PREFIX,
  DB_FILE: LOCAL_DB_FILE
};
