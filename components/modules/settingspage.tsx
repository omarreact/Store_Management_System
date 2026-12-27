'use client';

import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDownToLine, ArrowUpFromLine, Check, Cloud, FileText, RefreshCw } from 'lucide-react';
import { db } from '@/db/database';
import { getSettings, markDirty } from '@/lib/store-service';
import { connectGoogle, createSpreadsheet, getGoogleAccountEmail, listSpreadsheets, restoreSpreadsheet, type GoogleSpreadsheet } from '@/lib/google-sheets';
import { syncBackup } from '@/lib/sheets';
import { exportBackup, importBackup } from '@/lib/backup';
import { rememberGoogleAccount } from '@/lib/google-sheets';
import { Protection } from './protection';
import type { ShopSettings } from '@/types';
import { Button, Card, Field, Input, PageTitle } from '@/components/ui';
import { pageInfo } from './shared';
import { DriveBackupPanel } from './drive-backup-panel';
import { LicensePanel } from '@/components/license-gate';
import { FolderBackupPanel } from './folder-backup-panel';

export function SettingsPage(){
  const settings=useLiveQuery(()=>getSettings(),[])??{id:'shop',shopName:'আমার মুদি দোকান',phone:'',address:'',currency:'৳',language:'bn',darkMode:false} as ShopSettings;
  const [form,setForm]=useState<ShopSettings>();
  const [notice,setNotice]=useState('');
  const [googleToken,setGoogleToken]=useState('');
  const [googleEmail,setGoogleEmail]=useState('');
  const [googleSheets,setGoogleSheets]=useState<GoogleSpreadsheet[]>([]);
  const [busy,setBusy]=useState(false);
  const current=form??settings;
  const selectedSheet=googleSheets.find(sheet=>sheet.id===current.spreadsheetId);
  const canBackup=(Boolean(googleToken&&selectedSheet)||Boolean(current.sheetsEndpoint))&&!busy;

  async function save(){const latest=await getSettings();await db.settings.put({...current,autoBackup:latest.autoBackup});await markDirty('settings.save');setForm(undefined);setNotice('দোকানের সেটিংস সংরক্ষিত হয়েছে')}
  async function selectSpreadsheet(id:string){
    // The form snapshot may hold an old autoBackup value (changed since in the protection panel): keep the stored one.
    const latest=await getSettings();
    const updated={...current,autoBackup:latest.autoBackup,spreadsheetId:id||undefined};
    await db.settings.put(updated);
    await markDirty('settings.save');
    setForm(updated);
    setNotice(id?'ব্যাকআপের Spreadsheet সংরক্ষিত হয়েছে':'Spreadsheet নির্বাচন বাতিল করা হয়েছে');
  }
  async function backup(){
    const blob=await exportBackup();
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');
    a.href=url;
    a.download='mudi-dokan-backup-'+new Date().toISOString().slice(0,10)+'.json';
    a.click();
    URL.revokeObjectURL(url);
    setNotice('ব্যাকআপ ডাউনলোড হয়েছে');
  }
  async function restore(file?:File){
    if(!file)return;
    if(!confirm('এই ফাইলের তথ্য দিয়ে এই ডিভাইসের সব বর্তমান তথ্য প্রতিস্থাপন হবে। বর্তমান তথ্যের একটি কপি আগে নিজে সংরক্ষণ করা হবে। চালিয়ে যাবেন?'))return;
    try{await importBackup(file);setNotice('ব্যাকআপ পুনরুদ্ধার হয়েছে')}
    catch(e){setNotice(e instanceof Error?e.message:'ব্যাকআপ আমদানি ব্যর্থ')}
  }
  async function connect(){
    setBusy(true);
    try{
      const clientId=process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID||current.googleClientId||'';
      const token=await connectGoogle(clientId);
      setGoogleToken(token);
      const [email,sheets]=await Promise.all([getGoogleAccountEmail(token),listSpreadsheets(token)]);
      setGoogleEmail(email);
      rememberGoogleAccount(email);
      setGoogleSheets(sheets);
      setNotice(email+' · '+sheets.length+'টি Spreadsheet পাওয়া গেছে। একটি বেছে নিন অথবা নতুন তৈরি করুন।');
    }catch(e){setNotice(e instanceof Error?e.message:'Google সংযোগ ব্যর্থ')}
    finally{setBusy(false)}
  }
  async function refreshSheets(){
    if(!googleToken){setNotice('আগে Google অ্যাকাউন্ট সংযোগ করুন');return}
    setBusy(true);
    try{
      const [email,sheets]=await Promise.all([getGoogleAccountEmail(googleToken),listSpreadsheets(googleToken)]);
      setGoogleEmail(email);
      setGoogleSheets(sheets);
      setNotice(sheets.length+'টি Spreadsheet তালিকা হালনাগাদ হয়েছে');
    }catch(e){setNotice(e instanceof Error?e.message:'Spreadsheet তালিকা আনা যায়নি')}
    finally{setBusy(false)}
  }
  async function createSheet(){
    if(!googleToken){setNotice('আগে Google অ্যাকাউন্ট সংযোগ করুন');return}
    setBusy(true);
    try{
      const result=await createSpreadsheet(googleToken,current.shopName+' · দোকান ব্যাকআপ');
      const created:GoogleSpreadsheet={id:result.spreadsheetId,name:current.shopName+' · দোকান ব্যাকআপ',webViewLink:result.spreadsheetUrl};
      setGoogleSheets(existing=>[created,...existing]);
      await selectSpreadsheet(created.id);
      setNotice('নতুন Spreadsheet তৈরি ও নির্বাচন করা হয়েছে');
    }catch(e){setNotice(e instanceof Error?e.message:'Spreadsheet তৈরি ব্যর্থ')}
    finally{setBusy(false)}
  }
  async function sheets(){
    setBusy(true);
    try{
      if(!navigator.onLine)throw new Error('Google Sheets ব্যাকআপের জন্য ইন্টারনেট সংযোগ প্রয়োজন');
      // One path for manual and automatic backups: it also clears the "unsent changes" marker.
      const result=await syncBackup();
      setNotice(result.via==='google-sheets'?'Google Sheets backup সম্পন্ন হয়েছে':'Apps Script-এ backup পাঠানো হয়েছে; শিটে দেখে নিশ্চিত করুন');
    }catch(e){setNotice(e instanceof Error?e.message:'সিঙ্ক ব্যর্থ হয়েছে')}
    finally{setBusy(false)}
  }
  async function restoreSheets(){
    if(!googleToken||!selectedSheet||!current.spreadsheetId){setNotice('Google অ্যাকাউন্ট সংযোগ করে একটি Spreadsheet বাছুন');return}
    if(!confirm('এই Spreadsheet-এর তথ্য দিয়ে এই ডিভাইসের সব বর্তমান পণ্য, বিক্রয়, ক্রয়, পার্টি ও লেজার প্রতিস্থাপন হবে। চালিয়ে যাবেন?'))return;
    setBusy(true);
    try{await restoreSpreadsheet(googleToken,current.spreadsheetId);setNotice('Spreadsheet থেকে ডেটা পুনরুদ্ধার হয়েছে')}
    catch(e){setNotice(e instanceof Error?e.message:'Google Sheets restore ব্যর্থ')}
    finally{setBusy(false)}
  }

  return <>
    <PageTitle title={pageInfo.settings[0]} subtitle={pageInfo.settings[1]}/>
    {notice&&<div className="toast" role="status">{notice}</div>}
    <div className="two-col">
      <Card>
        <div className="section-head"><h2>দোকানের তথ্য</h2></div>
        <div style={{display:'grid',gap:13}}>
          <Field label="দোকানের নাম"><Input value={current.shopName} onChange={e=>setForm({...current,shopName:e.target.value})}/></Field>
          <Field label="ফোন"><Input value={current.phone} onChange={e=>setForm({...current,phone:e.target.value})}/></Field>
          <Field label="ঠিকানা"><Input value={current.address} onChange={e=>setForm({...current,address:e.target.value})}/></Field>
          <Button onClick={()=>void save()}><Check size={16}/>সেটিংস সংরক্ষণ</Button>
        </div>
      </Card>

      <Card>
        <div className="section-head"><h2>ডেটা ব্যাকআপ ও সিঙ্ক</h2></div>
        <p className="muted">দোকানের তথ্য এই ডিভাইসের IndexedDB-তে থাকে। Google-এ ব্যাকআপ রাখতে অ্যাকাউন্ট সংযোগ করুন, তারপর আপনার পুরোনো Spreadsheet বেছে নিন অথবা নতুন তৈরি করুন।</p>
        <div style={{display:'grid',gap:10}}>
          <Button className="secondary" onClick={()=>void backup()}><ArrowDownToLine size={16}/>JSON ব্যাকআপ ডাউনলোড</Button>
          <label className="btn secondary" htmlFor="restore-json"><ArrowUpFromLine size={16}/>JSON থেকে পুনরুদ্ধার<input id="restore-json" className="file-input" type="file" accept="application/json" onChange={e=>void restore(e.target.files?.[0])}/></label>
          <Button className="secondary" disabled={busy} onClick={()=>void connect()}><Cloud size={16}/>{busy?'সংযোগ হচ্ছে...':googleToken?'Google অ্যাকাউন্ট পরিবর্তন':'Google অ্যাকাউন্ট সংযোগ'}</Button>

          {googleToken&&<div className="space-top">
            <p className="muted" style={{margin:'0 0 10px'}}>{googleEmail?googleEmail+' · ':''}Google অ্যাকাউন্ট সংযুক্ত</p>
            <Field label="আপনার Google Sheets">
              <select className="input" value={selectedSheet?.id??''} disabled={busy} onChange={e=>void selectSpreadsheet(e.target.value)}>
                <option value="">পুরোনো Spreadsheet বেছে নিন</option>
                {googleSheets.map(sheet=><option key={sheet.id} value={sheet.id}>{sheet.name}{sheet.modifiedTime?' · '+new Date(sheet.modifiedTime).toLocaleDateString('bn-BD'):''}</option>)}
              </select>
            </Field>
            <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:10}}>
              <Button className="secondary" disabled={busy} onClick={()=>void refreshSheets()}><RefreshCw size={16}/>তালিকা হালনাগাদ</Button>
              <Button className="secondary" disabled={busy} onClick={()=>void createSheet()}><FileText size={16}/>নতুন Spreadsheet তৈরি</Button>
            </div>
            {googleSheets.length===0&&<p className="muted" style={{fontSize:13}}>এই Google অ্যাকাউন্টে কোনো Spreadsheet পাওয়া যায়নি। নতুনটি তৈরি করুন।</p>}
            {selectedSheet?.webViewLink&&<a className="muted" href={selectedSheet.webViewLink} target="_blank" rel="noreferrer" style={{display:'inline-block',marginTop:10}}>নির্বাচিত Spreadsheet খুলুন ↗</a>}
          </div>}

          <Button onClick={()=>void sheets()} disabled={!canBackup}><Cloud size={16}/>{busy?'কাজ চলছে...':'Google Sheets-এ ব্যাকআপ'}</Button>
          <Button className="secondary" disabled={busy||!googleToken||!selectedSheet} onClick={()=>void restoreSheets()}><ArrowUpFromLine size={16}/>Spreadsheet থেকে পুনরুদ্ধার</Button>

          <details className="space-top">
            <summary className="muted" style={{cursor:'pointer'}}>উন্নত বিকল্প · Apps Script backup URL</summary>
            <div style={{display:'grid',gap:10,marginTop:12}}>
              <p className="muted" style={{fontSize:13,margin:0}}>Google account দিয়ে Sheets বেছে নেওয়াই সহজ পদ্ধতি। Apps Script শুধু বিকল্প পদ্ধতি হিসেবে রাখা হয়েছে।</p>
              <Field label="Apps Script backup URL"><Input value={current.sheetsEndpoint??''} onChange={e=>setForm({...current,sheetsEndpoint:e.target.value})} placeholder="https://script.google.com/macros/s/.../exec"/></Field>
              <Button className="secondary" onClick={()=>void save()}><Check size={16}/>বিকল্প URL সংরক্ষণ</Button>
            </div>
          </details>
        </div>
      </Card>
    </div>
    <LicensePanel/>
    <Protection/>
    <FolderBackupPanel/>
    <DriveBackupPanel />
    <Card className="space-top">
      <div className="section-head"><h2>গোপনীয়তা ও ডেটা</h2></div>
      <p className="muted">কোনো দোকান-লগইন নেই। আপনার পণ্য, বিক্রয়, ক্রয় ও পার্টির তথ্য এই ব্রাউজারের IndexedDB-তে থাকে। Google account সংযোগ করলে নির্বাচিত Spreadsheet-এ backup রাখা হবে। ব্রাউজারের ডেটা মুছে ফেললে তথ্য হারাতে পারে; JSON/Sheets backup রাখুন।</p>
    </Card>
  </>;
}