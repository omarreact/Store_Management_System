import { Banknote } from 'lucide-react';
import { Card } from '@/components/ui';
import { taka as money } from '@/lib/money';
import type { LedgerEntry } from '@/types';

export const pageInfo={dashboard:['স্বাগতম 👋','আপনার দোকানের আজকের অবস্থা এক নজরে'],products:['পণ্য ও স্টক','পণ্য যোগ করুন, দাম ঠিক করুন এবং মজুত দেখুন'],pos:['নতুন বিক্রয়','দ্রুত পণ্য যোগ করে বিক্রয় সম্পন্ন করুন'],parties:['পার্টি ও বাকি','গ্রাহক ও সরবরাহকারীর হিসাব রাখুন'],purchases:['ক্রয় ব্যবস্থাপনা','নতুন ক্রয়ে স্টক বাড়ান এবং সরবরাহকারী বাকি রাখুন'],reports:['রিপোর্ট ও হিসাব','বিক্রয়, বাকি এবং স্টকের সারাংশ'],settings:['দোকানের সেটিংস','ব্যাকআপ, Google Sheets এবং দোকানের তথ্য']} as const;
export function cash(n:number){return new Intl.NumberFormat('bn-BD',{maximumFractionDigits:2}).format(n)}
export function partyBalance(entries:LedgerEntry[],partyId:number,direction:'receivable'|'payable'){return entries.filter(e=>e.partyId===partyId&&e.direction===direction).reduce((n,e)=>n+(['sale_due','purchase_due','opening_balance','adjustment'].includes(e.kind)?e.amount:-e.amount),0)}
export function Stat({label,value,hint,icon:Icon}:{label:string;value:string;hint:string;icon:typeof Banknote}){return <Card className="stat-card"><div><div className="label">{label}</div><div className="value">{value}</div><div className="hint">{hint}</div></div><div className="stat-icon"><Icon size={18}/></div></Card>}
export function greeting(){const h=new Date().getHours();return h<12?'সুপ্রভাত':h<17?'শুভ অপরাহ্ন':'শুভ সন্ধ্যা'}
