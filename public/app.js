import { certificateHTML } from './certificate.js';
const $ = id => document.getElementById(id);
let csrf = null, expires = 0, busy = false, requiresCaptcha = false, providerReady = false;
$('dob').max = new Date().toISOString().slice(0, 10);
function message(text = '') { $('error').textContent = text; $('error').hidden = !text; }
function updateControls() {
  for (const id of ['refresh', 'ubrn', 'dob', 'consent', 'clear']) $(id).disabled = busy;
  $('captcha-answer').disabled = busy || !requiresCaptcha || !csrf;
  $('submit').disabled = busy || !providerReady || (requiresCaptcha && !csrf) || !$('consent').checked;
  $('submit').textContent = busy ? 'Please wait…' : 'Verify record →';
}
function invalidate() { csrf = null; expires = 0; $('captcha-image').hidden = true; $('captcha-image').removeAttribute('src'); $('captcha-answer').value = ''; $('captcha-state').textContent = 'Load a new CAPTCHA for the next verification.'; updateControls(); }
async function api(path, data, token) {
  const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { 'X-CSRF-Token': token } : {}) }, body: JSON.stringify(data), credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(40000) });
  const body = await response.json();
  if (!response.ok) throw new Error(body.message || 'The request could not be completed.');
  return body;
}
$('refresh').addEventListener('click', async () => {
  if (busy || !requiresCaptcha) return;
  busy = true; invalidate(); message(); $('captcha-state').textContent = 'Loading the official challenge…';
  try {
    const result = await api('/api/v1/captcha', {});
    csrf = result.csrf_token; expires = Date.parse(result.expires_at);
    $('captcha-image').src = result.captcha_image; $('captcha-image').hidden = false;
    $('captcha-state').textContent = 'Enter the answer shown in the image. Valid for five minutes.';
    $('refresh').textContent = 'Refresh';
  } catch (error) { message(error.message); $('captcha-state').textContent = 'Challenge unavailable. Try again or use the official portal.'; }
  finally { busy = false; updateControls(); }
});
$('consent').addEventListener('change', updateControls);
$('verify-form').addEventListener('submit', async event => {
  event.preventDefault(); if (busy) return;
  if (!providerReady) return;
  if (requiresCaptcha && (!csrf || Date.now() >= expires)) { invalidate(); message('The challenge expired. Load a new CAPTCHA.'); return; }
  busy = true; updateControls(); message(); $('result').hidden = true; $('result-fields').replaceChildren(); $('print').hidden = true; $('status').textContent = 'Contacting the verification provider…';
  const token = csrf;
  try {
    const result = await api('/api/v1/verify/birth-certificate', { ubrn: $('ubrn').value.trim(), dob: $('dob').value, ...(requiresCaptcha ? { captcha_answer: $('captcha-answer').value.trim() } : {}), consent: $('consent').checked }, token);
    $('result-message').textContent = result.message;
    if (result.status === 'success') { $('result-fields').innerHTML = certificateHTML(result); $('print').hidden = false; }
    $('result-source').textContent = `Source: ${result.source} · ${new Date(result.timestamp).toLocaleString()}`;
    $('result').hidden = false; $('status').textContent = result.status === 'success' ? 'Verification complete.' : 'No matching record returned.';
  } catch (error) { message(error.message); $('status').textContent = 'Verification could not be completed.'; }
  finally { busy = false; invalidate(); }
});
$('clear').addEventListener('click', () => { $('result').hidden = true; $('result-fields').replaceChildren(); $('print').hidden = true; $('result-message').textContent = ''; $('result-source').textContent = ''; $('status').textContent = ''; $('verify-form').reset(); invalidate(); message(); });
window.addEventListener('pagehide', () => { $('result-fields').replaceChildren(); $('print').hidden = true; $('verify-form').reset(); invalidate(); });
updateControls();
async function configureProvider() {
  try {
    const response = await fetch('/api/v1/provider', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('Unable to load the verification provider. Reload the page to retry.');
    const config = await response.json();
    if (!['official', 'bdservice24'].includes(config.provider)) throw new Error('The verification provider is not configured.');
    requiresCaptcha = config.captcha_required === true;
    $('challenge').hidden = !requiresCaptcha;
    $('captcha-answer').required = requiresCaptcha;
    if (requiresCaptcha) {
      $('intro-text').textContent = 'Enter your registration number and date of birth, then answer the official portal’s CAPTCHA.';
      $('second-step').textContent = '02 · Complete the CAPTCHA';
      $('privacy-text').textContent = 'Your details are sent to the official BDRIS portal. This app does not save your birth record.';
      $('consent-text').textContent = 'I am verifying my own record or have permission from the record holder.';
    }
    providerReady = true;
  } catch (error) { message(error.message); }
  finally { updateControls(); }
}
configureProvider();

$('print').addEventListener('click', async () => { if ($('result').hidden || !$('result-fields').firstElementChild) return; await document.fonts.ready; await Promise.all([...$('result-fields').querySelectorAll('img')].map(img => img.decode().catch(() => {}))); window.print(); });
