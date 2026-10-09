const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export function certificateHTML(result) {
  const data = result.data || Object.fromEntries((result.fields || []).map(field => [field.key, field.value]));
  const value = (...keys) => escape(keys.map(key => data[key]).find(item => item !== undefined && item !== null && item !== '') ?? '—');
  const rows = [
    ['নাম','Name','name_bn','name_en','name'],
    ['মাতার নাম',"Mother’s Name",'mother_name_bn','mother_name_en','mother_name'],
    ['মাতার জাতীয়তা',"Mother’s Nationality",'mother_nationality_bn','mother_nationality_en'],
    ['পিতার নাম',"Father’s Name",'father_name_bn','father_name_en','father_name'],
    ['পিতার জাতীয়তা',"Father’s Nationality",'father_nationality_bn','father_nationality_en'],
    ['জন্মস্থান','Place of Birth','birth_place_bn','birth_place_en','birth_place'],
    ['স্থায়ী ঠিকানা','Permanent Address','permanent_address_bn','permanent_address','permanent_address_en']
  ];
  return `<article class="certificate" aria-label="Birth registration information copy">
    <div class="copy-banner">INFORMATION COPY · তথ্য কপি</div>
    <div class="certificate-header"><img src="/assets/government-emblem.png" alt="Bangladesh government emblem"><p>Government of the People’s Republic of Bangladesh</p><p>Office of the Registrar, Birth and Death Registration</p><p lang="bn">${value('registration_office_bn','registration_office')}</p><p lang="bn">${value('office_address_bn','registration_address')}</p><p>${value('registration_office_en')}</p><p>${value('office_address_en')}</p></div>
    <h2 class="certificate-title"><span lang="bn">জন্ম নিবন্ধনের তথ্য</span><br>Birth Registration Information</h2>
    <div class="certificate-meta"><p>নিবন্ধনের তারিখ / Registration Date<br><strong>${value('registration_date')}</strong></p><p>জন্ম নিবন্ধন নম্বর / Birth Registration Number<br><strong class="registration-number">${value('registration_number')}</strong></p><p>প্রদানের তারিখ / Issue Date<br><strong>${value('issue_date')}</strong></p></div>
    <div class="birth-line"><p>জন্ম তারিখ / Date of Birth: <strong>${value('date_of_birth')}</strong></p><p>লিঙ্গ / Sex: <strong>${value('gender','sex')}</strong></p></div>
    <p class="birth-words">In words: <strong>${value('date_of_birth_words')}</strong></p>
    <div class="certificate-record">${rows.map(([bn,en,bnKey,...enKeys]) => `<div class="certificate-row"><div lang="bn"><span>${bn}:</span><strong>${value(bnKey)}</strong></div><div><span>${en}:</span><strong>${value(...enKeys)}</strong></div></div>`).join('')}</div>
    <div class="signature-zones"><p>সহকারী নিবন্ধক / Assistant Registrar<br><small>Signature and seal not provided</small></p><p>নিবন্ধক / Registrar<br><small>Signature and seal not provided</small></p></div>
    <p class="certificate-notice">This information copy is based on data returned by ${escape(result.source || 'the verification provider')}. It is not an official certificate. Missing fields are shown as —.</p>
    <p class="certificate-footer">Retrieved: ${escape(result.timestamp || '')} · Official verification: everify.bdris.gov.bd</p>
  </article>`;
}
