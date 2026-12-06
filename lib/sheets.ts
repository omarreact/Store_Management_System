import { db } from '@/db/database';
import { getSettings } from '@/lib/store-service';
import { markBackupDone } from '@/lib/backup-status';
import { backupSpreadsheet, getGoogleAccessToken } from '@/lib/google-sheets';
const TABLES=['products','sales','purchases','parties','ledger','stockMovements','messageLogs'] as const;
export async function syncBackup(){
 if(!navigator.onLine) throw new Error('ইন্টারনেট সংযোগ নেই');const settings=await getSettings();const token=getGoogleAccessToken();if(token&&settings.spreadsheetId){await backupSpreadsheet(token,settings.spreadsheetId);await db.syncQueue.clear();await markBackupDone();return {sent:true,via:'google-sheets'}}if(!settings.sheetsEndpoint)throw new Error('Google অ্যাকাউন্ট সংযোগ করে Spreadsheet বাছুন, অথবা Apps Script URL যোগ করুন');
 const payload:Record<string,unknown[]>={};for(const table of TABLES)payload[table]=await (db[table] as unknown as {toArray:()=>Promise<unknown[]>}).toArray();
 await fetch(settings.sheetsEndpoint,{method:'POST',mode:'no-cors',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({action:'backup',data:payload})});await db.syncQueue.clear();await markBackupDone();return {sent:true};
}
export async function flushSyncQueue(){if(!navigator.onLine)return;const jobs=await db.syncQueue.orderBy('createdAt').toArray();if(jobs.length)await syncBackup();}
export async function exportBackup(){await markBackupDone();const data:Record<string,unknown[]>={};for(const table of [...TABLES,'settings'] as const)data[table]=await (db[table] as unknown as {toArray:()=>Promise<unknown[]>}).toArray();return new Blob([JSON.stringify({schemaVersion:1,exportedAt:new Date().toISOString(),data},null,2)],{type:'application/json'});}
export async function importBackup(file:File){const parsed=JSON.parse(await file.text());if(parsed.schemaVersion!==1||!parsed.data)throw new Error('ব্যাকআপ ফাইলটি সঠিক নয়');await db.transaction('rw', [...TABLES.map(t=>db[t]),db.settings] as never, async()=>{for(const table of TABLES){const rows=parsed.data[table];if(Array.isArray(rows)){await (db[table] as unknown as {clear:()=>Promise<void>;bulkPut:(rows:unknown[])=>Promise<unknown>}).clear();await (db[table] as unknown as {bulkPut:(rows:unknown[])=>Promise<unknown>}).bulkPut(rows);}}if(Array.isArray(parsed.data.settings)){await db.settings.clear();await db.settings.bulkPut(parsed.data.settings);}});}
