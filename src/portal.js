import { load } from 'cheerio';
import { CookieJar } from 'tough-cookie';

export const PORTAL = 'https://everify.bdris.gov.bd';
export class AppError extends Error {
  constructor(code, message, status = 400) { super(message); this.code = code; this.status = status; }
}
export function validateInput(input, { requireCaptcha = true } = {}) {
  if (!input || typeof input !== 'object' || !/^[0-9]{17}$/.test(input.ubrn ?? '') || typeof input.ubrn !== 'string')
    throw new AppError('invalid_ubrn', 'Enter a 17-digit birth registration number.');
  const dob = input.dob;
  const date = typeof dob === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dob) ? new Date(dob + 'T00:00:00Z') : null;
  if (!date || Number.isNaN(+date) || date.toISOString().slice(0, 10) !== dob || dob < '1900-01-01' || date > new Date())
    throw new AppError('invalid_dob', 'Enter a valid date of birth that is not in the future.');
  if (requireCaptcha && (typeof input.captcha_answer !== 'string' || !/^\d{1,10}$/.test(input.captcha_answer)))
    throw new AppError('invalid_captcha', 'Enter the numeric answer to the CAPTCHA.');
  if (input.consent !== true) throw new AppError('consent_required', 'Confirm you have permission to verify this record.');
}

const clean = value => value.replace(/\s+/g, ' ').trim();
const mappings = [
  ['registration_number', /birth registration number|registration number|জন্ম নিবন্ধন নম্বর|নিবন্ধন নম্বর/i],
  ['registration_date', /registration date|date of registration|নিবন্ধনের তারিখ|নিবন্ধন তারিখ/i],
  ['date_of_birth', /date of birth|birth date|জন্ম তারিখ/i],
  ['father_name', /father|পিতা/i], ['mother_name', /mother|মাতা/i],
  ['name', /full name|name|নাম/i], ['gender', /gender|sex|লিঙ্গ/i],
  ['place_of_birth', /place of birth|জন্মস্থান/i], ['nationality', /nationality|জাতীয়তা/i],
  ['union', /union|ইউনিয়ন/i], ['district', /district|জেলা/i],
];
function fieldFor(label) { return mappings.find(([, re]) => re.test(label))?.[0]; }
export function parseResult(html, expectedUbrn) {
  const $ = load(html);
  $('script,style,nav,footer').remove();
  const errors = clean($('.validation-summary-errors,.field-validation-error,.alert-danger,.text-danger').text());
  const text = clean($('body').text());
  if (/captcha|ক্যাপচা|সঠিক উত্তর/i.test(errors))
    throw new AppError('captcha_invalid', 'The CAPTCHA was rejected. Load a new challenge and try again.');
  if (/no record found|record not found|no matching record|তথ্য পাওয়া যায়নি|তথ্য পাওয়া যায়নি/i.test(errors || text))
    return { status: 'not_found', message: 'No matching record was returned by the official portal.' };
  if (errors) throw new AppError('portal_validation', 'The portal rejected the submission. Check your details and load a new challenge.');
  const data = {}, fields = [];
  $('table tr').each((_, row) => {
    const cells = $(row).children('th,td').toArray().map(cell => clean($(cell).text()));
    // Support label/value rows, Bengali/English value pairs, and two adjacent label/value pairs.
    for (let i = 0; i < cells.length - 1; i++) {
      const field = fieldFor(cells[i]);
      if (!field || !cells[i + 1]) continue;
      const values = [cells[i + 1]];
      if (cells.length === 3 && i === 0 && cells[2]) values.push(cells[2]);
      const value = values.join(' / ');
      if (!data[field]) data[field] = value;
      fields.push({ label: cells[i], value });
      i += values.length;
    }
  });
  // Fail closed: layout tables or a form alone must never count as a verified record.
  const digits = data.registration_number?.replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
  if (!data.name || !data.date_of_birth || digits !== expectedUbrn)
    throw new AppError('unexpected_response', 'The portal returned an unrecognized result. Verify directly on the official website.', 502);
  return { status: 'success', message: 'Record returned by the official portal.', data, fields };
}

export class PortalSession {
  constructor(fetchImpl = fetch) { this.jar = new CookieJar(); this.fetch = fetchImpl; }
  async request(path, options = {}, kind = 'text') {
    let url = new URL(path, PORTAL), response;
    const signal = AbortSignal.timeout(15000);
    for (let hop = 0; hop < 4; hop++) {
      if (url.origin !== PORTAL) throw new AppError('portal_redirect', 'The portal redirected to an unsupported location.', 502);
      const cookie = await this.jar.getCookieString(url.href);
      response = await this.fetch(url.href, {
        ...options, signal, redirect: 'manual',
        headers: { Accept: kind === 'image' ? 'image/png,image/jpeg,image/gif' : 'text/html', ...options.headers, Cookie: cookie },
      });
      for (const header of response.headers.getSetCookie()) await this.jar.setCookie(header, url.href);
      if ([301,302,303,307,308].includes(response.status)) {
        const location = response.headers.get('location');
        await response.body?.cancel();
        if (!location) break;
        url = new URL(location, url);
        if ([301,302,303].includes(response.status)) options = { method: 'GET' };
        continue;
      }
      if (!response.ok) {
        await response.body?.cancel();
        throw new AppError(response.status === 429 ? 'portal_rate_limited' : 'portal_unavailable', 'The official portal is unavailable. Try again later.', response.status === 429 ? 429 : 503);
      }
      const type = response.headers.get('content-type') || '';
      if (kind === 'image' ? !/^image\/(png|jpeg|gif)(;|$)/i.test(type) : !type.includes('text/html')) {
        await response.body?.cancel();
        throw new AppError('unexpected_response', 'The portal returned an unsupported response.', 502);
      }
      const chunks = []; let size = 0;
      for await (const chunk of response.body) {
        size += chunk.length;
        if (size > 1024 * 1024) throw new AppError('response_too_large', 'The portal response could not be processed.', 502);
        chunks.push(chunk);
      }
      const buffer = Buffer.concat(chunks);
      return kind === 'image' ? `data:${type.split(';')[0]};base64,${buffer.toString('base64')}` : buffer.toString('utf8');
    }
    throw new AppError('portal_redirect', 'The portal returned too many redirects.', 502);
  }
  async challenge() {
    const html = await this.request('/');
    const $ = load(html), form = $('form').filter((_, el) => $(el).find('input[name="UBRN"]').length).first();
    this.token = form.find('input[name="__RequestVerificationToken"]').val();
    this.captchaId = form.find('input[name="CaptchaDeText"]').val();
    const src = form.find('img#CaptchaImage').attr('src');
    const url = src && new URL(src, PORTAL);
    const action = new URL(form.attr('action') || '/', PORTAL);
    if (!this.token || !this.captchaId || !url || url.origin !== PORTAL || url.pathname !== '/DefaultCaptcha/Generate' || url.searchParams.get('t') !== this.captchaId || action.origin !== PORTAL || action.pathname !== '/UBRNVerification/Search')
      throw new AppError('portal_changed', 'The official verification form could not be loaded. Use the official portal.', 502);
    this.action = action.pathname;
    return this.request(url.href, {}, 'image');
  }
  async verify(input) {
    validateInput(input);
    const body = new FormData();
    for (const [key, value] of Object.entries({ UBRN: input.ubrn, BirthDate: input.dob, CaptchaDeText: this.captchaId, CaptchaInputText: input.captcha_answer, __RequestVerificationToken: this.token })) body.append(key, value);
    const html = await this.request(this.action, { method: 'POST', body, headers: { Origin: PORTAL, Referer: PORTAL + '/' } });
    return { ...parseResult(html, input.ubrn), source: 'everify.bdris.gov.bd', timestamp: new Date().toISOString() };
  }
}
