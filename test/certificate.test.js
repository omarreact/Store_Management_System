import test from 'node:test';
import assert from 'node:assert/strict';
import { certificateHTML } from '../public/certificate.js';
test('certificate preserves bilingual data, escapes provider content and identifies missing fields', () => {
  const html = certificateHTML({data:{registration_number:'00000000000000001',name_bn:'নমুনা',name_en:'<img src=x onerror=alert(1)>',permanent_address:'Example address'},source:'example.test',timestamp:'2026-01-01'});
  assert.ok(html.includes('00000000000000001'));
  assert.ok(html.includes('নমুনা'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(html.includes('Example address'));
  assert.ok(html.includes('INFORMATION COPY'));
  assert.ok(html.includes('Signature and seal not provided'));
  assert.ok(html.includes('—'));
  assert.ok(!html.includes('<img src=x'));
});
