import { AppError, validateInput } from './portal.js';

const ENDPOINT = 'https://bdservice24.online/free_api/birth_main.php';
const fields = [
  ['BRN', 'registration_number', 'Birth registration number'],
  ['Dob', 'date_of_birth', 'Date of birth'],
  ['DobInWord', 'date_of_birth_words', 'Date of birth in words'],
  ['NameBn', 'name_bn', 'নাম'], ['NameEn', 'name_en', 'Name'],
  ['FatherBn', 'father_name_bn', 'পিতার নাম'], ['FatherEn', 'father_name_en', "Father’s name"],
  ['MotherBn', 'mother_name_bn', 'মাতার নাম'], ['MotherEn', 'mother_name_en', "Mother’s name"],
  ['Sex', 'gender', 'Gender'],
  ['BirthPlaceBn', 'birth_place_bn', 'জন্মস্থান'], ['BirthPlaceEn', 'birth_place_en', 'Place of birth'],
  ['MotherNationalityBn', 'mother_nationality_bn', 'মাতার জাতীয়তা'],
  ['MotherNationalityEn', 'mother_nationality_en', 'Mother’s nationality'],
  ['FatherNationalityBn', 'father_nationality_bn', 'পিতার জাতীয়তা'],
  ['FatherNationalityEn', 'father_nationality_en', 'Father’s nationality'],
  ['RegisterDate', 'registration_date', 'Registration date'], ['IssueDate', 'issue_date', 'Issue date'],
  ['PermanentAddBn', 'permanent_address_bn', 'স্থায়ী ঠিকানা'],
  ['PermanentAddEn', 'permanent_address', 'Permanent address'],
  ['RegisterOffice', 'registration_office', 'Registration office'],
  ['RegisterAddress', 'registration_address', 'Registration office address'],
  ['registrationOfficeNameBn', 'registration_office_bn', 'নিবন্ধন কার্যালয়'],
  ['registrationOfficeNameEn', 'registration_office_en', 'Registration office name'],
  ['officeAddressBn', 'office_address_bn', 'কার্যালয়ের ঠিকানা'],
  ['officeAddressEn', 'office_address_en', 'Office address'],
];

function dateISO(value) {
  if (typeof value !== 'string') return null;
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
  const dmy = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  return iso || (dmy ? `${dmy[3]}-${dmy[2]}-${dmy[1]}` : null);
}
export function normalizeApiResult(payload, input) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new AppError('provider_response_invalid', 'The verification provider returned an unsupported response.', 502);
  if (payload.status !== 'success') {
    if (typeof payload.message === 'string' && /(?:record|data|information) not found|no (?:matching )?(?:record|data)(?: found)?|তথ্য পাওয়া যায়নি|তথ্য পাওয়া যায়নি/i.test(payload.message))
      return { status: 'not_found', message: 'The provider returned no matching record.' };
    throw new AppError('provider_rejected', 'The verification provider could not complete this request. Try again later or use the official portal.', 503);
  }
  if (typeof payload.BRN !== 'string' || payload.BRN !== input.ubrn || dateISO(payload.Dob) !== input.dob || ![payload.NameBn, payload.NameEn].some(value => typeof value === 'string' && value.trim()))
    throw new AppError('provider_response_invalid', 'The provider returned an incomplete or mismatched record.', 502);
  const data = {}, output = [];
  for (const [source, key, label] of fields) {
    if (typeof payload[source] !== 'string' || !payload[source].trim()) continue;
    const value = source === 'Dob' ? dateISO(payload[source]) : payload[source].trim();
    data[key] = value; output.push({ label, value });
  }
  return { status: 'success', message: 'Record returned by BDService24. This is a third-party result, not an official certificate.', data, fields: output };
}

export class BirthApi {
  constructor(fetchImpl = fetch) { this.fetch = fetchImpl; }
  async verify(input) {
    validateInput(input, { requireCaptcha: false });
    const url = new URL(ENDPOINT);
    url.searchParams.set('brn', input.ubrn); url.searchParams.set('dob', input.dob);
    const response = await this.fetch(url.href, { method: 'GET', redirect: 'manual', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(25000), cache: 'no-store' });
    if (!response.ok) {
      await response.body?.cancel();
      throw new AppError(response.status === 429 ? 'provider_rate_limited' : 'provider_unavailable', 'The verification provider is unavailable. Please try later.', response.status === 429 ? 429 : 503);
    }
    if (!response.headers.get('content-type')?.toLowerCase().includes('application/json')) {
      await response.body?.cancel();
      throw new AppError('provider_response_invalid', 'The provider returned an unsupported response.', 502);
    }
    let size = 0; const chunks = [];
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 1024 * 1024) throw new AppError('provider_response_invalid', 'The provider response could not be processed.', 502);
      chunks.push(chunk);
    }
    let payload;
    try { payload = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new AppError('provider_response_invalid', 'The provider returned invalid JSON.', 502); }
    return { ...normalizeApiResult(payload, input), source: 'bdservice24.online', timestamp: new Date().toISOString() };
  }
}
