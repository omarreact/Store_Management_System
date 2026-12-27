/** Sales-site settings. Everything a launch needs to change is an env var, not a code edit. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://store.pincodeit.com').replace(/\/$/, '');
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || 'pincodeit.com.bd@gmail.com';
export const SELLER = 'PINCODE IT';
/** Windows installer. Default: the latest GitHub release asset built by .github/workflows/desktop.yml */
export const DOWNLOAD_URL =
  process.env.NEXT_PUBLIC_DOWNLOAD_URL || 'https://github.com/omarreact/Store_Management_System/releases/latest/download/PIN-Store-Setup.exe';
export const PADDLE = {
  env: (process.env.NEXT_PUBLIC_PADDLE_ENV === 'production' ? 'production' : 'sandbox') as 'production' | 'sandbox',
  clientToken: process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN || '',
  priceId: process.env.NEXT_PUBLIC_PADDLE_PRICE_ID || '',
};
/** Shown until Paddle's live, localized price loads (and if Paddle is not configured yet). */
export const PRICE_FALLBACK = process.env.NEXT_PUBLIC_PRICE_DISPLAY || '';
export const LEGAL_UPDATED = '27 December 2026';
