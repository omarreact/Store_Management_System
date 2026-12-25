import { db } from '@/db/database';
import { getSettings } from '@/lib/store-service';
import type { Product, Party, Sale, Purchase, LedgerEntry, StockMovement, MessageLog, ShopSettings } from '@/types';

type SheetTable = 'products'|'sales'|'purchases'|'parties'|'ledger'|'stockMovements'|'messageLogs'|'settings';
type TokenResponse = { access_token?: string; expires_in?: number; error?: string; error_description?: string };
export interface GoogleSpreadsheet {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}
declare global { interface Window { google?: { accounts?: { oauth2?: { initTokenClient: (options:{client_id:string;scope:string;callback:(response:TokenResponse)=>void;error_callback?:(error:{message?:string})=>void})=>{requestAccessToken:(options?:{prompt?:string})=>void} } } } } }
const SHEETS:SheetTable[]=['products','sales','purchases','parties','ledger','stockMovements','messageLogs','settings'];
const HEADERS:Record<SheetTable,string[]>={products:['id','name','barcode','category','unit','purchasePrice','sellPrice','stockQty','minStockLevel','expiryDate','createdAt','updatedAt'],sales:['id','receiptNo','customerId','items','subtotal','discount','total','paid','due','paymentMethod','createdAt','returnedAt','returnReason'],purchases:['id','supplierId','items','total','paid','due','createdAt'],parties:['id','name','phone','type','openingBalance','notes','createdAt'],ledger:['id','partyId','kind','amount','direction','note','referenceId','createdAt'],stockMovements:['id','productId','quantity','type','note','createdAt'],messageLogs:['id','partyId','message','createdAt'],settings:['id','shopName','phone','address','currency','language','darkMode','sheetsEndpoint','googleClientId','spreadsheetId']};
let accessToken='';let expiresAt=0;
export function getGoogleAccessToken(){return Date.now()<expiresAt?accessToken:'';}
function loadGoogleIdentity(){return new Promise<void>((resolve,reject)=>{if(window.google?.accounts?.oauth2){resolve();return}const existing=document.querySelector<HTMLScriptElement>('script[data-google-identity]');const script=existing??document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;script.defer=true;script.dataset.googleIdentity='1';script.onload=()=>resolve();script.onerror=()=>reject(new Error('Google sign-in library লোড হয়নি'));if(!existing)document.head.appendChild(script)})}
export async function connectGoogle(clientId:string){
  if(!clientId.trim())throw new Error('Google Sheets সংযোগটি অ্যাপের পরিচালকের সেটআপ করা বাকি। দোকানের ব্যবহারকারীকে OAuth Client ID দিতে হবে না।');
  await loadGoogleIdentity();
  return new Promise<string>((resolve,reject)=>{
    const client=window.google?.accounts?.oauth2?.initTokenClient({
      client_id:clientId.trim(),
      scope:'openid email https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.metadata.readonly https://www.googleapis.com/auth/drive.file',
      callback:response=>{
        if(response.error||!response.access_token){reject(new Error(response.error_description||response.error||'Google account সংযোগ ব্যর্থ'));return}
        accessToken=response.access_token;expiresAt=Date.now()+(response.expires_in??3500)*1000;resolve(accessToken)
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
function decodeRows(table:SheetTable,values:unknown[][]){if(values.length<2)return[];const headers=(values[0] as string[]).map(String);return values.slice(1).filter(row=>row.some(cell=>cell!==''&&cell!==null&&cell!==undefined)).map(row=>{const result:Record<string,unknown>={};headers.forEach((key,index)=>{const value=row[index];if(value===undefined||value==='')return;if(key==='id'||['customerId','supplierId','partyId','productId','referenceId'].includes(key)){const n=Number(value);result[key]=Number.isFinite(n)?n:value;return}if(['purchasePrice','sellPrice','stockQty','minStockLevel','subtotal','discount','total','paid','due','amount','quantity','unitPrice','purchasePrice','lineDiscount','openingBalance'].includes(key)){const n=Number(value);result[key]=Number.isFinite(n)?n:value;return}if(['items'].includes(key)&&typeof value==='string'){try{result[key]=JSON.parse(value)}catch{result[key]=[]};return}if(key==='darkMode'&&typeof value==='string'){result[key]=value==='true';return}result[key]=value});return result})}
export async function restoreSpreadsheet(token:string,spreadsheetId:string){
  await ensureTabs(token,spreadsheetId);
  const results=await Promise.all(SHEETS.map(async table=>{
    const range=encodeURIComponent("'"+table+"'!A:ZZ");
    const response=await sheetsApi<{values?:unknown[][]}>('spreadsheets/'+encodeURIComponent(spreadsheetId)+'/values/'+range,token);
    return [table,decodeRows(table,response.values??[])] as const;
  }));
  const snapshot=Object.fromEntries(results) as Record<SheetTable,unknown[]>;
  await db.transaction(
    'rw',
    [db.products,db.sales,db.purchases,db.parties,db.ledger,db.stockMovements,db.messageLogs,db.settings] as never,
    async()=>{
      for(const table of SHEETS){
        const rows=snapshot[table];
        if(table==='settings'){
          await db.settings.clear();
          if(rows.length)await db.settings.bulkPut(rows as ShopSettings[]);
          continue;
        }
        const store=db[table] as unknown as {clear:()=>Promise<void>;bulkPut:(rows:unknown[])=>Promise<unknown>};
        await store.clear();
        if(rows.length)await store.bulkPut(rows);
      }
    }
  );
}