import { PwaBrandConfig, SheetConfig } from '../types/pricelist';
import { buildWebManifestJson } from './pwaBranding';
import { buildPublishedStoreConfigPayload } from './storeConfig';

const GITHUB_SYNC_KEY = 'sujan_pricelist_github_sync_v1';

export interface GitHubSyncSettings {
  repo: string; // e.g. "username/my-pricelist"
  branch: string; // e.g. "main"
  token: string; // Fine-grained PAT stored ONLY in owner's browser localStorage
}

export function normalizeGitHubRepo(raw: string): string {
  let s = String(raw || '').trim();
  if (!s) return '';
  s = s.replace(/[?#].*$/, '').trim();
  s = s.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  const ghPagesMatch = s.match(/^([^/\s]+)\.github\.io\/([^/\s]+)/i);
  if (ghPagesMatch) {
    return `${ghPagesMatch[1]}/${ghPagesMatch[2].replace(/\.git$/i, '')}`;
  }
  s = s.replace(/^github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '');
  const parts = s.split('/').filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]}/${parts[1].replace(/\.git$/i, '')}`;
  }
  return s;
}

export function loadGitHubSyncSettings(): GitHubSyncSettings {
  try {
    const raw = localStorage.getItem(GITHUB_SYNC_KEY);
    if (!raw) return { repo: '', branch: 'main', token: '' };
    const parsed = JSON.parse(raw) as Partial<GitHubSyncSettings>;
    return {
      repo: typeof parsed.repo === 'string' ? normalizeGitHubRepo(parsed.repo) : '',
      branch: typeof parsed.branch === 'string' && parsed.branch.trim() ? parsed.branch.trim() : 'main',
      token: typeof parsed.token === 'string' ? parsed.token.trim() : '',
    };
  } catch {
    return { repo: '', branch: 'main', token: '' };
  }
}

export function saveGitHubSyncSettings(settings: GitHubSyncSettings): void {
  try {
    const clean: GitHubSyncSettings = {
      repo: normalizeGitHubRepo(settings.repo),
      branch: settings.branch.trim() || 'main',
      token: settings.token.trim(),
    };
    if (!clean.repo && !clean.token) {
      localStorage.removeItem(GITHUB_SYNC_KEY);
      return;
    }
    localStorage.setItem(GITHUB_SYNC_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage quota
  }
}

export function clearGitHubSyncSettings(): void {
  try {
    localStorage.removeItem(GITHUB_SYNC_KEY);
  } catch {
    // ignore
  }
}

export function isGitHubSyncConfigured(settings?: GitHubSyncSettings): boolean {
  const s = settings ?? loadGitHubSyncSettings();
  return Boolean(s.repo.includes('/') && s.token.length >= 10);
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function putGitHubFile(
  repo: string,
  branch: string,
  token: string,
  filePath: string,
  contentTextOrBase64: string,
  commitMessage: string,
  skipIfMissing = false,
  alreadyBase64 = false
): Promise<{ updated: boolean; missing?: boolean }> {
  const apiBase = `https://api.github.com/repos/${repo}/contents/${filePath}`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  let existingSha: string | undefined;
  const getRes = await fetch(`${apiBase}?ref=${encodeURIComponent(branch)}&t=${Date.now()}`, {
    method: 'GET',
    headers,
    cache: 'no-store',
  });

  if (getRes.status === 200) {
    const info = await getRes.json().catch(() => ({}));
    if (typeof info?.sha === 'string') existingSha = info.sha;
  } else if (getRes.status === 404) {
    if (skipIfMissing) return { updated: false, missing: true };
  } else if (getRes.status === 401 || getRes.status === 403) {
    throw new Error('GitHub Token সঠিক নয় অথবা Contents (Read & Write) অনুমতি নেই।');
  } else {
    throw new Error(`GitHub ফাইল যাচাই করা যায়নি (HTTP ${getRes.status})।`);
  }

  const putRes = await fetch(apiBase, {
    method: 'PUT',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: commitMessage,
      content: alreadyBase64 ? contentTextOrBase64 : utf8ToBase64(contentTextOrBase64),
      branch,
      ...(existingSha ? { sha: existingSha } : {}),
    }),
  });

  if (!putRes.ok) {
    const errJson = await putRes.json().catch(() => ({}));
    if (putRes.status === 401 || putRes.status === 403) {
      throw new Error('GitHub Token-এ লেখার অনুমতি (Contents: Read and Write) নেই।');
    }
    throw new Error(errJson?.message || `GitHub-এ আপডেট করা যায়নি (HTTP ${putRes.status})।`);
  }

  return { updated: true };
}

/**
 * Publishes store-config.json (shop info, Apps Script / Sheet URL, configUpdatedAt,
 * and salted SHA-256 PIN/2-step hashes — NEVER plaintext PINs or tokens) directly
 * to GitHub Pages repo so every device opening the GitHub link updates automatically.
 */
export async function publishStoreConfigToGitHub(
  settings: GitHubSyncSettings,
  config: SheetConfig,
  commitMessage = 'Update live store-config.json (shop & security settings)'
): Promise<{ updatedFiles: string[] }> {
  const repo = normalizeGitHubRepo(settings.repo);
  const branch = settings.branch.trim() || 'main';
  const token = settings.token.trim();

  if (!/^[^/\s]+\/[^/\s]+$/.test(repo)) {
    throw new Error('সঠিক GitHub রিপোজিটরি লিখুন (যেমন: username/my-repo)।');
  }
  if (!token) {
    throw new Error('GitHub Personal Access Token দিন।');
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('আপনি অফলাইনে আছেন — অনলাইনে গেলে GitHub-এ সেভ করুন।');
  }

  const payload = buildPublishedStoreConfigPayload(config, true);
  const contentText = JSON.stringify(payload, null, 2) + '\n';
  const updatedFiles: string[] = [];

  // Primary live GitHub Pages config
  const docsRes = await putGitHubFile(
    repo,
    branch,
    token,
    'docs/store-config.json',
    contentText,
    commitMessage,
    false
  );
  if (docsRes.updated) updatedFiles.push('docs/store-config.json');

  // Keep public/store-config.json synced if present in repo
  const pubRes = await putGitHubFile(
    repo,
    branch,
    token,
    'public/store-config.json',
    contentText,
    commitMessage,
    true
  );
  if (pubRes.updated) updatedFiles.push('public/store-config.json');

  return { updatedFiles };
}

function stripDataUrlPrefix(dataUrl: string): string {
  const idx = dataUrl.indexOf('base64,');
  return idx >= 0 ? dataUrl.slice(idx + 7) : dataUrl;
}

/**
 * Publishes updated PWA manifest.webmanifest and resized PNG icons directly to GitHub Pages
 * so installing the app on Android, iOS, or PC uses the new name and icons everywhere.
 */
export async function publishPwaBrandingToGitHub(
  settings: GitHubSyncSettings,
  brand: PwaBrandConfig,
  fallbackShopName: string,
  themeColor = '#e11d48'
): Promise<{ updatedFiles: string[] }> {
  const repo = normalizeGitHubRepo(settings.repo);
  const branch = settings.branch.trim() || 'main';
  const token = settings.token.trim();

  if (!/^[^/\s]+\/[^/\s]+$/.test(repo)) {
    throw new Error('সঠিক GitHub রিপোজিটরি লিখুন (যেমন: username/my-repo)।');
  }
  if (!token) {
    throw new Error('GitHub Personal Access Token দিন।');
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('আপনি অফলাইনে আছেন — অনলাইনে গেলে GitHub-এ পাবলিশ করুন।');
  }

  const updatedFiles: string[] = [];
  const manifestJson = buildWebManifestJson(brand, fallbackShopName, themeColor);
  const manifestRes = await putGitHubFile(
    repo,
    branch,
    token,
    'docs/manifest.webmanifest',
    manifestJson,
    'Update PWA app name & manifest',
    false
  );
  if (manifestRes.updated) updatedFiles.push('manifest.webmanifest');

  const iconJobs: Array<[string, string | undefined]> = [
    ['pwa-192x192.png', brand.icon192DataUrl],
    ['pwa-512x512.png', brand.icon512DataUrl],
    ['pwa-maskable-512x512.png', brand.iconMaskableDataUrl],
    ['apple-touch-icon.png', brand.appleTouchDataUrl],
  ];

  for (const [filename, dataUrl] of iconJobs) {
    if (!dataUrl) continue;
    const b64 = stripDataUrlPrefix(dataUrl);
    const r = await putGitHubFile(
      repo,
      branch,
      token,
      `docs/${filename}`,
      b64,
      `Update PWA icon ${filename}`,
      false,
      true
    );
    if (r.updated) updatedFiles.push(filename);
    await putGitHubFile(
      repo,
      branch,
      token,
      `public/${filename}`,
      b64,
      `Sync public icon ${filename}`,
      true,
      true
    ).catch(() => {});
  }

  return { updatedFiles };
}
