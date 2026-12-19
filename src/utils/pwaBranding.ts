import { PwaBrandConfig } from '../types/pricelist';

export interface IconGuideline {
  file: string;
  size: string;
  purpose: string;
}

export const PWA_ICON_GUIDELINES: IconGuideline[] = [
  { file: 'pwa-192x192.png', size: '192 × 192 px', purpose: 'মোবাইল হোম স্ক্রিন (PNG)' },
  { file: 'pwa-512x512.png', size: '512 × 512 px', purpose: 'পিসি ও স্প্ল্যাশ স্ক্রিন (PNG)' },
  { file: 'pwa-maskable-512x512.png', size: '512 × 512 px', purpose: 'Android গোল/বর্গাকার ক্রপ সেফ (৭৬% কেন্দ্রে)' },
  { file: 'apple-touch-icon.png', size: '180 × 180 px', purpose: 'iPhone / iPad আইকন (PNG)' },
];

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ছবি পড়া যায়নি'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('সঠিক PNG/JPG/WebP/SVG ছবি দিন'));
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function renderResizedPng(
  img: HTMLImageElement,
  size: number,
  options?: { paddingRatio?: number; bgColor?: string }
): string {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('ক্যানভাস চালু করা যায়নি');

  if (options?.bgColor) {
    ctx.fillStyle = options.bgColor;
    ctx.fillRect(0, 0, size, size);
  } else {
    ctx.clearRect(0, 0, size, size);
  }

  const padding = options?.paddingRatio ? Math.round(size * options.paddingRatio) : 0;
  const target = size - padding * 2;

  // Cover-fit or scaled-contain render inside the icon canvas
  const srcW = img.naturalWidth || img.width || size;
  const srcH = img.naturalHeight || img.height || size;
  const side = Math.min(srcW, srcH);
  const sx = Math.max(0, (srcW - side) / 2);
  const sy = Math.max(0, (srcH - side) / 2);

  if (!options?.paddingRatio) {
    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
  } else {
    // Draw nicely centered inside safe zone based on paddingRatio
    ctx.save();
    const radius = Math.round(target * 0.16);
    ctx.beginPath();
    ctx.moveTo(padding + radius, padding);
    ctx.lineTo(padding + target - radius, padding);
    ctx.quadraticCurveTo(padding + target, padding, padding + target, padding + radius);
    ctx.lineTo(padding + target, padding + target - radius);
    ctx.quadraticCurveTo(padding + target, padding + target, padding + target - radius, padding + target);
    ctx.lineTo(padding + radius, padding + target);
    ctx.quadraticCurveTo(padding, padding + target, padding, padding + target - radius);
    ctx.lineTo(padding, padding + radius);
    ctx.quadraticCurveTo(padding, padding, padding + radius, padding);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(img, sx, sy, side, side, padding, padding, target, target);
    ctx.restore();
  }

  return canvas.toDataURL('image/png');
}

function scaleToPaddingRatio(scalePercent = 100, minPadding = 0): number {
  const clamped = Math.max(50, Math.min(100, Number(scalePercent) || 100));
  const raw = (1 - clamped / 100) / 2;
  return Math.max(minPadding, raw);
}

export async function generateSinglePwaIconFromFile(
  file: File,
  size: number,
  bgColor = '#e11d48',
  scalePercent = 100,
  isMaskable = false
): Promise<string> {
  const img = await loadImageFromFile(file);
  const paddingRatio = scaleToPaddingRatio(scalePercent, isMaskable ? 0.12 : 0);
  return renderResizedPng(img, size, {
    paddingRatio: paddingRatio > 0 ? paddingRatio : undefined,
    bgColor: paddingRatio > 0 || isMaskable ? bgColor : bgColor,
  });
}

export async function generatePwaIconsFromFile(
  file: File,
  bgColor = '#e11d48',
  scalePercent = 100
): Promise<Pick<PwaBrandConfig, 'icon192DataUrl' | 'icon512DataUrl' | 'iconMaskableDataUrl' | 'appleTouchDataUrl' | 'iconBg'>> {
  const img = await loadImageFromFile(file);
  const basePad = scaleToPaddingRatio(scalePercent, 0);
  const maskPad = scaleToPaddingRatio(scalePercent, 0.12);
  return {
    iconBg: bgColor,
    icon192DataUrl: renderResizedPng(img, 192, {
      paddingRatio: basePad > 0 ? basePad : undefined,
      bgColor: basePad > 0 ? bgColor : undefined,
    }),
    icon512DataUrl: renderResizedPng(img, 512, {
      paddingRatio: basePad > 0 ? basePad : undefined,
      bgColor: basePad > 0 ? bgColor : undefined,
    }),
    iconMaskableDataUrl: renderResizedPng(img, 512, { paddingRatio: maskPad, bgColor }),
    appleTouchDataUrl: renderResizedPng(img, 180, {
      paddingRatio: basePad > 0 ? basePad : undefined,
      bgColor,
    }),
  };
}

export function applyPwaBrandingToDocument(brand?: PwaBrandConfig | null): void {
  if (typeof document === 'undefined') return;

  const shortTitle = brand?.shortName?.trim();
  const fullName = brand?.appName?.trim();

  if (shortTitle || fullName) {
    let appleTitleMeta = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (!appleTitleMeta) {
      appleTitleMeta = document.createElement('meta');
      appleTitleMeta.setAttribute('name', 'apple-mobile-web-app-title');
      document.head.appendChild(appleTitleMeta);
    }
    appleTitleMeta.setAttribute('content', shortTitle || fullName || 'Sujan Price');
  }

  if (brand?.appleTouchDataUrl) {
    const touchLink = document.querySelector('link[rel="apple-touch-icon"]');
    if (touchLink) {
      touchLink.setAttribute('href', brand.appleTouchDataUrl);
    }
  }

  if (brand?.icon192DataUrl) {
    const iconLink = document.querySelector('link[rel="icon"]');
    if (iconLink) {
      iconLink.setAttribute('type', 'image/png');
      iconLink.setAttribute('href', brand.icon192DataUrl);
    }
  }
}

export function buildWebManifestJson(
  brand?: PwaBrandConfig | null,
  fallbackShopName = 'Sujan Garments Price List',
  themeColor = '#e11d48'
): string {
  const name = brand?.appName?.trim() || `${fallbackShopName} মূল্য তালিকা`;
  const shortName = (brand?.shortName?.trim() || fallbackShopName).slice(0, 14);
  const manifest = {
    name,
    short_name: shortName,
    description: `${name} — লাইভ গুগল শিট মূল্য তালিকা, সার্চ ও ডজন-পিস দর হিসাব অ্যাপ।`,
    start_url: './',
    scope: './',
    id: './',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: themeColor,
    lang: 'bn-BD',
    icons: [
      {
        src: './pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: './pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: './pwa-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
  return JSON.stringify(manifest, null, 2) + '\n';
}

export function downloadDataUrl(dataUrl: string, filename: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  a.click();
}

export function downloadTextFile(text: string, filename: string, mime = 'application/json'): void {
  const blob = new Blob([text], { type: `${mime};charset=utf-8;` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
