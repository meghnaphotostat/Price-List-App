// Pure TypeScript SHA-256 implementation so PIN verification works across HTTPS, HTTP, and offline PWA contexts
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

function sha256Hex(message: string): string {
  const bytes = new TextEncoder().encode(message);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((val) => val.toString(16).padStart(8, '0'))
    .join('');
}

const PIN_SALT = 'sg_pin_v1:';
const EXPECTED_PIN_HASH = '314c6d9a2a23155e0fdaf7ad7d26c7a01e80d6bc02baa2c6ce3dc1ee7e6b7beb';
const CUSTOM_MASTER_PIN_KEY = 'sujan_pricelist_master_pin_v1';
const ACCESS_GRANTS_KEY = 'sujan_pricelist_access_grants_v1';

interface StoredSaltedPin {
  salt: string;
  hash: string;
}

export interface AccessGrant {
  id: string;
  label: string;
  salt: string;
  hash: string;
  createdAt: string;
}

export interface PinVerificationResult {
  valid: boolean;
  isMaster: boolean;
  label: string;
}

function generateSalt(): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const buf = new Uint8Array(12);
    crypto.getRandomValues(buf);
    return Array.from(buf)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 10)}`;
}

function normalizePinDigits(input: string): string {
  const bnDigits = '০১২৩৪৫৬৭৮৯';
  return input
    .trim()
    .replace(/[০-৯]/g, (ch) => String(bnDigits.indexOf(ch)))
    .replace(/\s+/g, '');
}

function loadCustomMasterPin(): StoredSaltedPin | null {
  try {
    const raw = localStorage.getItem(CUSTOM_MASTER_PIN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSaltedPin>;
    if (parsed && typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return { salt: parsed.salt, hash: parsed.hash };
    }
    return null;
  } catch {
    return null;
  }
}

export function getAccessGrants(): AccessGrant[] {
  try {
    const raw = localStorage.getItem(ACCESS_GRANTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (g): g is AccessGrant =>
        Boolean(g && typeof g.id === 'string' && typeof g.label === 'string' && typeof g.salt === 'string' && typeof g.hash === 'string')
    );
  } catch {
    return [];
  }
}

function saveAccessGrants(grants: AccessGrant[]): void {
  try {
    localStorage.setItem(ACCESS_GRANTS_KEY, JSON.stringify(grants));
  } catch {
    // ignore storage quota
  }
}

function verifyMasterPinOnly(normalizedPin: string): boolean {
  if (!normalizedPin) return false;
  const custom = loadCustomMasterPin();
  if (custom) {
    return sha256Hex(`${custom.salt}:${normalizedPin}`) === custom.hash;
  }
  return sha256Hex(`${PIN_SALT}${normalizedPin}`) === EXPECTED_PIN_HASH;
}

export function verifyAccessPin(rawPin: string): PinVerificationResult {
  const normalized = normalizePinDigits(rawPin);
  if (!normalized) {
    return { valid: false, isMaster: false, label: '' };
  }

  if (verifyMasterPinOnly(normalized)) {
    return { valid: true, isMaster: true, label: 'প্রধান অ্যাডমিন' };
  }

  const grants = getAccessGrants();
  for (const grant of grants) {
    if (sha256Hex(`${grant.salt}:${normalized}`) === grant.hash) {
      return { valid: true, isMaster: false, label: grant.label };
    }
  }

  return { valid: false, isMaster: false, label: '' };
}

export function verifyAdminPin(rawPin: string): boolean {
  return verifyAccessPin(rawPin).valid;
}

export function hasCustomMasterPin(): boolean {
  return loadCustomMasterPin() !== null;
}

export function changeMasterPin(
  currentPin: string,
  newPin: string
): { ok: boolean; message: string } {
  const currNorm = normalizePinDigits(currentPin);
  const nextNorm = normalizePinDigits(newPin);

  if (!verifyMasterPinOnly(currNorm)) {
    return { ok: false, message: 'বর্তমান অ্যাডমিন পিন সঠিক নয়' };
  }
  if (nextNorm.length < 4) {
    return { ok: false, message: 'নতুন পিন কমপক্ষে ৪ অক্ষরের হতে হবে' };
  }

  const salt = generateSalt();
  const hash = sha256Hex(`${salt}:${nextNorm}`);
  try {
    localStorage.setItem(CUSTOM_MASTER_PIN_KEY, JSON.stringify({ salt, hash }));
  } catch {
    return { ok: false, message: 'পিন সেভ করা যায়নি' };
  }
  return { ok: true, message: 'নতুন অ্যাডমিন পিন সেভ হয়েছে' };
}

export function addAccessGrant(
  label: string,
  pin: string
): { ok: boolean; message: string; grants: AccessGrant[] } {
  const cleanLabel = label.trim();
  const cleanPin = normalizePinDigits(pin);
  const current = getAccessGrants();

  if (!cleanLabel) {
    return { ok: false, message: 'ব্যবহারকারীর নাম লিখুন (যেমন: ম্যানেজার)', grants: current };
  }
  if (cleanPin.length < 4) {
    return { ok: false, message: 'অ্যাক্সেস পিন কমপক্ষে ৪ ডিজিট/অক্ষরের দিন', grants: current };
  }

  const salt = generateSalt();
  const hash = sha256Hex(`${salt}:${cleanPin}`);
  const nextGrant: AccessGrant = {
    id: `ACC-${Date.now().toString(36).toUpperCase()}`,
    label: cleanLabel,
    salt,
    hash,
    createdAt: new Date().toLocaleDateString('bn-BD'),
  };
  const next = [...current, nextGrant];
  saveAccessGrants(next);
  return { ok: true, message: `${cleanLabel}-এর জন্য অ্যাক্সেস পিন তৈরি হয়েছে`, grants: next };
}

export function revokeAccessGrant(id: string): AccessGrant[] {
  const next = getAccessGrants().filter((g) => g.id !== id);
  saveAccessGrants(next);
  return next;
}
