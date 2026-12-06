import { db } from '@/db/database';
import type { LedgerEntry, Party, Product, PurchaseLine, SaleLine, ShopSettings } from '@/types';
const now = () => new Date().toISOString();
// The Sheets backup is a full snapshot, so one pending job is enough to say "changes need backing up".
async function queue(action: string, payload: unknown) { if (await db.syncQueue.count() === 0) await db.syncQueue.add({ action, payload, createdAt: now(), attempts: 0 }); }
export async function saveProduct(input: Omit<Product,'id'|'createdAt'|'updatedAt'>, id?: number) {
  const timestamp = now();
  if (id) { await db.products.update(id, { ...input, updatedAt: timestamp }); await queue('product.upsert', { ...input, id, updatedAt: timestamp }); return id; }
  const newId = await db.products.add({ ...input, createdAt: timestamp, updatedAt: timestamp }); await queue('product.upsert', { ...input, id: newId }); return newId;
}
export async function deleteProduct(id: number) {
  const [sales, purchases] = await Promise.all([db.sales.toArray(), db.purchases.toArray()]);
  if (sales.some(s => s.items.some(i => i.productId === id)) || purchases.some(p => p.items.some(i => i.productId === id)))
    throw new Error('এই পণ্যের বিক্রয় বা ক্রয়ের রেকর্ড আছে, তাই মোছা যাবে না');
  await db.products.delete(id); await queue('product.delete', { id });
}
export async function saveParty(input: Omit<Party,'id'|'createdAt'>, id?: number) {
 const timestamp = now();
 if (id) { await db.parties.update(id, input); const party = await db.parties.get(id); if (party) await queue('party.upsert', party); return id; }
 const newId = await db.parties.add({ ...input, createdAt: timestamp });
 if (input.openingBalance) await db.ledger.add({ partyId:newId!, kind:'opening_balance', amount:input.openingBalance, direction: input.type === 'supplier' ? 'payable':'receivable', note:'প্রারম্ভিক ব্যালেন্স', createdAt:timestamp });
 const party = await db.parties.get(newId); if (party) await queue('party.upsert', party); return newId;
}
export async function completeSale(input: { customerId?: number; items: SaleLine[]; discount: number; paid: number; paymentMethod: 'cash'|'bkash'|'nagad'|'due' }) {
 const timestamp=now(); const subtotal=input.items.reduce((sum,item)=>sum+item.quantity*item.unitPrice-item.lineDiscount,0); const total=Math.max(0,subtotal-input.discount); const paid=Math.min(total,Math.max(0,input.paid)); const due=total-paid;
 if(due>0&&!input.customerId) throw new Error('বাকি বিক্রয়ের জন্য গ্রাহক বাছুন');
 return db.transaction('rw',db.products,db.sales,db.ledger,db.stockMovements,db.syncQueue,async()=>{
  for(const item of input.items){const product=await db.products.get(item.productId); if(!product||product.stockQty<item.quantity) throw new Error(`${item.name}: পর্যাপ্ত স্টক নেই`); await db.products.update(item.productId,{stockQty:product.stockQty-item.quantity,updatedAt:timestamp}); await db.stockMovements.add({productId:item.productId,quantity:-item.quantity,type:'sale',note:'বিক্রয়',createdAt:timestamp});}
  const id=(await db.sales.add({...input,receiptNo:'',subtotal,discount:input.discount,total,paid,due,createdAt:timestamp}))!; const receiptNo=`S-${String(id).padStart(6,'0')}`; await db.sales.update(id,{receiptNo});
  if(due>0&&input.customerId){await db.ledger.add({partyId:input.customerId,kind:'sale_due',amount:due,direction:'receivable',note:`বাকি বিক্রয় ${receiptNo}`,referenceId:id,createdAt:timestamp});}
  await queue('sale.create',{id,receiptNo,items:input.items,subtotal,discount:input.discount,total,paid,due,paymentMethod:input.paymentMethod,createdAt:timestamp}); return {id,receiptNo,total,due};
 });
}
export async function completePurchase(input:{supplierId?:number;items:PurchaseLine[];paid:number}){
 const timestamp=now(), total=input.items.reduce((s,i)=>s+i.quantity*i.unitCost,0), paid=Math.min(total,Math.max(0,input.paid)), due=total-paid;
 return db.transaction('rw',db.products,db.purchases,db.ledger,db.stockMovements,db.syncQueue,async()=>{
  for(const item of input.items){const p=await db.products.get(item.productId);if(!p)throw new Error(`${item.name}: পণ্য পাওয়া যায়নি`);await db.products.update(item.productId,{stockQty:p.stockQty+item.quantity,purchasePrice:item.unitCost,updatedAt:timestamp});await db.stockMovements.add({productId:item.productId,quantity:item.quantity,type:'purchase',note:'ক্রয়',createdAt:timestamp});}
  const id=await db.purchases.add({...input,total,paid,due,createdAt:timestamp});if(due>0&&input.supplierId)await db.ledger.add({partyId:input.supplierId,kind:'purchase_due',amount:due,direction:'payable',note:`সরবরাহকারী বাকি #${id}`,referenceId:id,createdAt:timestamp});await queue('purchase.create',{...input,id,total,paid,due,createdAt:timestamp});return id;
 });
}
export async function recordPayment(partyId:number,amount:number,direction:'receivable'|'payable',note='ব্যালেন্স পরিশোধ'){
 if(amount<=0)throw new Error('টাকার পরিমাণ শূন্যের বেশি হতে হবে');const timestamp=now();
 const owed=(await db.ledger.where('partyId').equals(partyId).toArray()).filter(e=>e.direction===direction).reduce((n,e)=>n+(['sale_due','purchase_due','opening_balance','adjustment'].includes(e.kind)?e.amount:-e.amount),0);
 if(amount>owed)throw new Error('পরিশোধের পরিমাণ বাকির চেয়ে বেশি হতে পারে না');const kind:LedgerEntry['kind']=direction==='receivable'?'payment_received':'payment_made';const id=await db.ledger.add({partyId,kind,amount,direction,note,createdAt:timestamp});await queue('ledger.create',{partyId,kind,amount,direction,note,createdAt:timestamp});return id;
}
export async function adjustStock(productId:number,quantity:number,note:string){const p=await db.products.get(productId);if(!p)throw new Error('পণ্য পাওয়া যায়নি');if(p.stockQty+quantity<0)throw new Error('স্টক ঋণাত্মক হতে পারে না');const timestamp=now();await db.transaction('rw',db.products,db.stockMovements,async()=>{await db.products.update(productId,{stockQty:p.stockQty+quantity,updatedAt:timestamp});await db.stockMovements.add({productId,quantity,type:'adjustment',note,createdAt:timestamp});});await queue('stock.adjust',{productId,quantity,note,createdAt:timestamp});}
export async function getSettings():Promise<ShopSettings>{return (await db.settings.get('shop'))??{id:'shop',shopName:'আমার মুদি দোকান',phone:'',address:'',currency:'৳',language:'bn',darkMode:false};}
