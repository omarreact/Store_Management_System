import { db } from '@/db/database';
import { getSettings } from '@/lib/store-service';
import { BACKUP_SCHEMA_VERSION, createAutoBackup, parseBackup, replaceAllData } from '@/lib/backup';
import { desktop } from '@/lib/desktop';
import type { Product, Party, Sale, Purchase, LedgerEntry, StockMovement, MessageLog, ShopSettings } from '@/types';

type SheetTable = 'products'|'sales'|'purchases'|'parties'|'ledger'|'stockMovements'|'stockBatches'|'messageLogs'|'settings';
type TokenResponse = { access_token?: string; expires_in?: number; error?: string; error_description?: string };
export interface GoogleSpreadsheet {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}
declare global { interface Window { google?: { accounts?: { oauth2?: { initTokenClient: (options:{client_id:string;scope:string;hint?:string;callback:(response:TokenResponse)=>void;error_callback?:(error:{message?:string})=>void})=>{requestAccessToken:(options?:{prompt?:string})=>void} } } } } }
const SHEETS:SheetTable[]=['products','sales','purchases','parties','ledger','stockMovements','stockBatches','messageLogs','settings'];
const HEADERS:Record<SheetTable,string[]>={products:['id','name','barcode','category','unit','purchasePrice','sellPrice','stockQty','minStockLevel','expiryDate','createdAt','updatedAt'],sales:['id','receiptNo','customerId','items','subtotal','discount','total','paid','due','paymentMethod','createdAt','returnedAt','returnReason'],purchases:['id','supplierId','items','total','paid','due','createdAt'],parties:['id','name','phone','type','openingBalance','notes','createdAt'],ledger:['id','partyId','kind','amount','direction','note','referenceId','createdAt'],stockMovements:['id','productId','quantity','type','note','createdAt'],stockBatches:['id','productId','quantity','unitCost','receivedAt','expiryDate','purchaseId','note'],messageLogs:['id','partyId','message','createdAt'],settings:['id','shopName','phone','address','currency','language','darkMode','sheetsEndpoint','googleClientId','spreadsheetId','autoBackup']};
let accessToken='';let expiresAt=0;
export function getGoogleAccessToken(){return Date.now()<expiresAt?accessToken:'';}
// One shared load attempt with a timeout. A failed <script> never fires 'load' again, so on error or
// timeout the tag is removed and the next call starts a fresh one instead of waiting forever.
let identityLoad:Promise<void>|null=null;
function loadGoogleIdentity(){
  if(window.google?.accounts?.oauth2)return Promise.resolve();
  if(identityLoad)return identityLoad;
  const attempt:Promise<void>=new Promise<void>((resolve,reject)=>{
    document.querySelectorAll('script[data-google-identity]').forEach(el=>el.remove());
    const script=document.createElement('script');
    script.src='https://accounts.google.com/gsi/client';script.async=true;script.defer=true;script.dataset.googleIdentity='1';
    // Detach handlers once settled, and only clear the shared slot if it still holds THIS attempt,
    // so a late event from a timed-out script can never cancel a newer load.
    const settle=()=>{clearTimeout(timer);script.onload=null;script.onerror=null};
    const fail=()=>{settle();script.remove();if(identityLoad===attempt)identityLoad=null;reject(new Error('Google sign-in library লোড হয়নি'))};
    const timer=setTimeout(fail,10000);
    script.onload=()=>{settle();resolve()};
    script.onerror=fail;
    document.head.appendChild(script);
  });
  identityLoad=attempt;
  return attempt;
}
// drive.file only: access to files PIN Store itself creates (its backup spreadsheet and Drive backups). The Sheets API
// accepts it for those files. No 'restricted'/'sensitive' scopes = no heavy Google security review for a commercial app.
export const SCOPE='openid email https://www.googleapis.com/auth/drive.file';
const KEY_CONNECTED='mudi-google-connected',KEY_HINT='mudi-google-hint';
const store=()=>{try{return window.localStorage}catch{return undefined}};
/** Remember (on this device only) that the shop connected Google, so the app can renew the short-lived token silently. */
export function rememberGoogleAccount(email?:string){const ls=store();if(!ls)return;ls.setItem(KEY_CONNECTED,'1');if(email)ls.setItem(KEY_HINT,email)}
export function forgetGoogleAccount(){accessToken='';expiresAt=0;void desktop()?.google.signOut().catch(()=>{});const ls=store();ls?.removeItem(KEY_CONNECTED);ls?.removeItem(KEY_HINT)}
export function wasGoogleConnected(){return store()?.getItem(KEY_CONNECTED)==='1'}
/**
 * Renew the access token without any screen (Google 'prompt: none'). Returns '' when Google needs the
 * user (signed out, consent withdrawn, popup blocked) — never throws, never shows a chooser.
 */
export async function silentGoogleReconnect(clientId:string):Promise<string>{
  const live=getGoogleAccessToken();if(live)return live;
  // Windows app: the desktop shell keeps an encrypted refresh token and renews without any window.
  const d=desktop();
  if(d){const t=await d.google.getToken(false).catch(()=>null);if(!t)return '';accessToken=t.access_token;expiresAt=Date.now()+(t.expires_in??3500)*1000;return accessToken}
  if(!clientId.trim()||!wasGoogleConnected())return '';
  try{await loadGoogleIdentity()}catch{return ''}
  return new Promise<string>(resolve=>{
    const timer=setTimeout(()=>resolve(''),8000);
    const done=(value:string)=>{clearTimeout(timer);resolve(value)};
    try{
      const client=window.google?.accounts?.oauth2?.initTokenClient({
        client_id:clientId.trim(),scope:SCOPE,hint:store()?.getItem(KEY_HINT)??undefined,
        callback:r=>{if(r.error||!r.access_token){done('');return}accessToken=r.access_token;expiresAt=Date.now()+(r.expires_in??3500)*1000;done(accessToken)},
        error_callback:()=>done('')
      });
      if(!client){done('');return}
      client.requestAccessToken({prompt:'none'});
    }catch{done('')}
  });
}
export async function connectGoogle(clientId:string){
  const d=desktop();
  if(d){
    // Google blocks sign-in inside embedded apps: the desktop shell opens the system browser (loopback + PKCE).
    const t=await d.google.getToken(true);
    if(!t)throw new Error('Google login বন্ধ হয়েছে');
    accessToken=t.access_token;expiresAt=Date.now()+(t.expires_in??3500)*1000;rememberGoogleAccount();return accessToken;
  }
  if(!clientId.trim())throw new Error('Google Sheets সংযোগটি অ্যাপের পরিচালকের সেটআপ করা বাকি। দোকানের ব্যবহারকারীকে OAuth Client ID দিতে হবে না।');
  await loadGoogleIdentity();
  return new Promise<string>((resolve,reject)=>{
    const client=window.google?.accounts?.oauth2?.initTokenClient({
      client_id:clientId.trim(),
      scope:SCOPE,
      callback:response=>{
        if(response.error||!response.access_token){reject(new Error(response.error_description||response.error||'Google account সংযোগ ব্যর্থ'));return}
        accessToken=response.access_token;expiresAt=Date.now()+(response.expires_in??3500)*1000;rememberGoogleAccount();resolve(accessToken)
      },
      error_callback:error=>reject(new Error(error.message||'Google login বন্ধ হয়েছে'))
    });
    if(!client){reject(new Error('Google sign-in শুরু করা যায়নি'));return}
    client.requestAccessToken({prompt:'select_account'})
  })
}
async function request<T>(base:string,path:string,token:string,init:RequestInit={}):Promise<T>{
  const response=await fetch(base+path,{...init,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...(init.headers??{})}});
  if(!response.ok){const detail=await response.json().catch(()=>({}));throw new Error(detail.error?.message||'Google API error ('+response.status+')')}
  return response.json() as Promise<T>
}
const sheetsApi=<T,>(path:string,token:string,init:RequestInit={})=>request<T>('https://sheets.googleapis.com/v4/',path,token,init);
const driveApi=<T,>(path:string,token:string)=>request<T>('https://www.googleapis.com/drive/v3/',path,token);
export async function getGoogleAccountEmail(token:string){
  const response=await fetch('https://www.googleapis.com/oauth2/v3/userinfo',{headers:{Authorization:'Bearer '+token}});
  if(!response.ok)return '';
  const profile=await response.json() as {email?:string};
  return profile.email??'';
}
export async function listSpreadsheets(token:string):Promise<GoogleSpreadsheet[]>{
  const results:GoogleSpreadsheet[]=[];
  let pageToken='';
  do{
    const params=new URLSearchParams({
      q:"mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false",
      spaces:'drive',
      pageSize:'1000',
      orderBy:'modifiedTime desc',
      fields:'nextPageToken,files(id,name,modifiedTime,webViewLink)'
    });
    if(pageToken)params.set('pageToken',pageToken);
    const page=await driveApi<{files?:GoogleSpreadsheet[];nextPageToken?:string}>('files?'+params.toString(),token);
    results.push(...(page.files??[]));
    pageToken=page.nextPageToken??'';
  }while(pageToken);
  return results;
}
export async function createSpreadsheet(token:string,title:string){return sheetsApi<{spreadsheetId:string;spreadsheetUrl:string}>('spreadsheets',token,{method:'POST',body:JSON.stringify({properties:{title:title||'দোকান হিসাব ব্যাকআপ'},sheets:SHEETS.map(name=>({properties:{title:name}}))})})}
async function ensureTabs(token:string,spreadsheetId:string){const meta=await sheetsApi<{sheets:Array<{properties:{title:string}}>}>('spreadsheets/'+encodeURIComponent(spreadsheetId)+'?fields=sheets.properties.title',token);const names=new Set(meta.sheets.map(s=>s.properties.title));const missing=SHEETS.filter(name=>!names.has(name));if(missing.length)await sheetsApi('spreadsheets/'+encodeURIComponent(spreadsheetId)+':batchUpdate',token,{method:'POST',body:JSON.stringify({requests:missing.map(title=>({addSheet:{properties:{title}}}))})})}
async function rowsFor(table:SheetTable):Promise<unknown[]>{if(table==='settings'){const settings=await getSettings();return [settings]}return (db[table] as unknown as {toArray:()=>Promise<unknown[]>}).toArray()}
export async function backupSpreadsheet(token:string,spreadsheetId:string){await ensureTabs(token,spreadsheetId);const data=await Promise.all(SHEETS.map(async table=>{const rows=await rowsFor(table) as Array<Record<string,unknown>>;const values=[HEADERS[table],...rows.map(row=>HEADERS[table].map(key=>{const value=row[key];return value==null?'':typeof value==='object'?JSON.stringify(value):value}))];return {range:"'"+table+"'!A1",majorDimension:'ROWS',values}}));await sheetsApi('spreadsheets/'+encodeURIComponent(spreadsheetId)+'/values:batchUpdate?valueInputOption=RAW',token,{method:'POST',body:JSON.stringify({valueInputOption:'RAW',data})})}
function decodeRows(table:SheetTable,values:unknown[][]){if(values.length<2)return[];const headers=(values[0] as string[]).map(String);return values.slice(1).filter(row=>row.some(cell=>cell!==''&&cell!==null&&cell!==undefined)).map(row=>{const result:Record<string,unknown>={};headers.forEach((key,index)=>{const value=row[index];if(value===undefined||value==='')return;if(key==='darkMode'||key==='autoBackup'){result[key]=value===true||String(value).toUpperCase()==='TRUE';return}if(key==='id'||['customerId','supplierId','partyId','productId','referenceId','purchaseId'].includes(key)){const n=Number(value);result[key]=Number.isFinite(n)?n:value;return}if(['purchasePrice','sellPrice','stockQty','minStockLevel','subtotal','discount','total','paid','due','amount','quantity','unitPrice','purchasePrice','lineDiscount','openingBalance','unitCost'].includes(key)){const n=Number(value);result[key]=Number.isFinite(n)?n:value;return}if(['items'].includes(key)&&typeof value==='string'){try{result[key]=JSON.parse(value)}catch{result[key]=[]};return}if(key==='darkMode'&&typeof value==='string'){result[key]=value==='true';return}result[key]=value});return result})}
export async function restoreSpreadsheet(token:string,spreadsheetId:string){
  await ensureTabs(token,spreadsheetId);
  const results=await Promise.all(SHEETS.map(async table=>{
    const range=encodeURIComponent("'"+table+"'!A:ZZ");
    const response=await sheetsApi<{values?:unknown[][]}>('spreadsheets/'+encodeURIComponent(spreadsheetId)+'/values/'+range,token);
    return [table,decodeRows(table,response.values??[])] as const;
  }));
  const snapshot=Object.fromEntries(results) as Record<SheetTable,unknown[]>;
  if(!snapshot.products.length&&!snapshot.sales.length&&!snapshot.parties.length)throw new Error('এই Spreadsheet-এ কোনো পণ্য, বিক্রয় বা পার্টির তথ্য নেই — পুনরুদ্ধার বাতিল করা হয়েছে');
  // Never wipe local data blindly: keep a copy on this device first, and rebuild FIFO batches afterwards.
  // Same row checks as a JSON backup file, so an edited sheet cannot store broken stock or prices.
  const {settings,...tables}=snapshot;
  const checked=parseBackup(JSON.stringify({schemaVersion:BACKUP_SCHEMA_VERSION,exportedAt:new Date().toISOString(),data:tables}));
  await createAutoBackup('pre-restore');
  await replaceAllData({...(checked.data as Record<string,unknown[]>),settings});
}
