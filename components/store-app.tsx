'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Activity, Boxes, Home, Menu, Moon, ShoppingBag, ShoppingCart, Sun, Users, BarChart3, Settings, ChevronRight, X, Wifi, WifiOff, Download, Smartphone } from 'lucide-react';
import { useAppStore } from '@/stores/app-store';
import { Dashboard } from '@/components/modules/dashboard';
import { Products } from '@/components/modules/products';
import { POS } from '@/components/modules/pos';
import { Parties } from '@/components/modules/parties';
import { Purchases } from '@/components/modules/purchases';
import { Reports } from '@/components/modules/reports';
import { SettingsPage } from '@/components/modules/settingspage';
import { pageInfo } from '@/components/modules/shared';
type Page='dashboard'|'products'|'pos'|'parties'|'purchases'|'reports'|'settings';
const nav=[{id:'dashboard',label:'ড্যাশবোর্ড',href:'/',icon:Home},{id:'pos',label:'বিক্রয় / POS',href:'/pos',icon:ShoppingCart},{id:'products',label:'পণ্য ও স্টক',href:'/products',icon:Boxes},{id:'purchases',label:'ক্রয়',href:'/purchases',icon:ShoppingBag},{id:'parties',label:'পার্টি ও বাকি',href:'/parties',icon:Users},{id:'reports',label:'রিপোর্ট',href:'/reports',icon:BarChart3},{id:'settings',label:'সেটিংস',href:'/settings',icon:Settings},{id:'downloads',label:'অ্যাপ ডাউনলোড',href:'/download',icon:Smartphone}] as const;
export function StoreApp({page}:{page:Page}){
 const pathname=usePathname();const online=useAppStore(s=>s.online);const [menuOpen,setMenuOpen]=useState(false);const [dark,setDark]=useState(false);useEffect(()=>{setDark(localStorage.getItem('mudi-dark')==='1')},[]);
 return <div className={dark?'theme-dark':''}><div className="app-shell"><aside className={`sidebar ${menuOpen?'show':''}`}><div className="brand"><div className="brand-icon">দ</div><div><strong>দোকান হিসাব</strong><small>MUDI DOKAN MANAGER</small></div><button className="mobile-menu btn secondary small" onClick={()=>setMenuOpen(false)} aria-label="Close menu"><X size={18}/></button></div><div className="nav-label">মেনু</div><nav className="nav-list">{nav.map(item=><Link key={item.id} onClick={()=>setMenuOpen(false)} className={`nav-link ${(pathname===item.href||(item.href!=='/'&&pathname.startsWith(item.href)))?'active':''}`} href={item.href}><item.icon size={18}/>{item.label}</Link>)}</nav><div className="side-bottom"><b><Activity size={14} style={{display:'inline',marginRight:6}}/>আপনার ডেটা নিরাপদ</b><span>এই ডিভাইসেই সংরক্ষিত থাকে</span></div></aside><main className="main"><header className="topbar"><div style={{display:'flex',gap:12,alignItems:'center'}}><button className="mobile-menu btn secondary small" onClick={()=>setMenuOpen(true)} aria-label="Open menu"><Menu size={18}/></button><span className="crumb">দোকান হিসাব <ChevronRight size={13} style={{display:'inline',verticalAlign:'middle'}}/> {pageInfo[page][0]}</span></div><div className="top-actions"><Link className="btn secondary small" href="/download" style={{textDecoration:"none"}} aria-label="Install PIN Store"><Download size={16}/><span>ইনস্টল</span></Link><div className="status"><span className={`dot ${online?'':'off'}`}></span>{online?<><Wifi size={14}/>অনলাইন</>:<><WifiOff size={14}/>অফলাইন</>}</div><button className="btn secondary small" onClick={()=>setDark(v=>{localStorage.setItem('mudi-dark',v?'0':'1');return !v})} aria-label="Toggle dark mode">{dark?<Sun size={16}/>:<Moon size={16}/>}</button></div></header>{page==='dashboard'?<Dashboard/>:page==='products'?<Products/>:page==='pos'?<POS/>:page==='parties'?<Parties/>:page==='purchases'?<Purchases/>:page==='reports'?<Reports/>:<SettingsPage/>}</main></div></div>
}
