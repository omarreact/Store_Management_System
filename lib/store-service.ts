import { db } from '@/db/database';
import type { LedgerEntry, Party, Product, PurchaseLine, SaleLine, ShopSettings } from '@/types';
const now = () => new Date().toISOString();
async function queue(action: string, payload: unknown) { await db.syncQueue.add({ action, payload, createdAt: now(), attempts: 0 }); }
export async function saveProduct(input: Omit<Product,'id'|'createdAt'|'updatedAt'>, id?: number) {
  const timestamp = now();
  if (!Number.isFinite(input.stockQty) || input.stockQty < 0) throw new Error('Invalid product stock.');
  return db.transaction('rw', db.products, db.syncQueue, async () => {
    if (id) {
      const existing = await db.products.get(id);
      if (!existing) throw new Error('Product no longer exists.');
      await db.products.update(id, { ...input, updatedAt: timestamp });
      await queue('product.upsert', { ...input, id, updatedAt: timestamp });
      return id;
    }
    const newId = await db.products.add({ ...input, createdAt: timestamp, updatedAt: timestamp });
    await queue('product.upsert', { ...input, id: newId, createdAt: timestamp, updatedAt: timestamp });
    return newId;
  });
}
export async function deleteProduct(id: number) {
  return db.transaction('rw', db.products, db.syncQueue, async () => {
    await db.products.delete(id);
    await queue('product.delete', { id });
  });
}
export async function saveParty(input: Omit<Party,'id'|'createdAt'>, id?: number) {
  const timestamp = now();
  return db.transaction('rw', db.parties, db.ledger, db.syncQueue, async () => {
    if (id) {
      const updated = await db.parties.update(id, input);
      if (!updated) throw new Error('Customer or supplier not found.');
      const party = await db.parties.get(id);
      if (party) await queue('party.upsert', party);
      return id;
    }
    const newId = await db.parties.add({ ...input, createdAt: timestamp });
    if (newId == null) throw new Error('Could not create customer or supplier.');
    if (input.openingBalance) await db.ledger.add({
      partyId: newId, kind: 'opening_balance', amount: input.openingBalance,
      direction: input.type === 'supplier' ? 'payable' : 'receivable',
      note: 'প্রারম্ভিক ব্যালেন্স', createdAt: timestamp
    });
    const party = await db.parties.get(newId);
    if (party) await queue('party.upsert', party);
    return newId;
  });
}
export async function completeSale(input: { customerId?: number; items: SaleLine[]; discount: number; paid: number; paymentMethod: 'cash'|'bkash'|'nagad'|'due' }) {
 if (!input.items.length || input.items.some(item => !Number.isSafeInteger(item.productId) || !Number.isFinite(item.quantity) || item.quantity <= 0 ||
   !Number.isFinite(item.unitPrice) || item.unitPrice < 0 || !Number.isFinite(item.lineDiscount) || item.lineDiscount < 0)) throw new Error('Invalid sale items.');
 if (!Number.isFinite(input.discount) || input.discount < 0 || !Number.isFinite(input.paid) || input.paid < 0) throw new Error('Invalid sale payment or discount.');
 const timestamp=now(); const subtotal=input.items.reduce((sum,item)=>sum+item.quantity*item.unitPrice-item.lineDiscount,0); const total=Math.max(0,subtotal-input.discount); const paid=Math.min(total,Math.max(0,input.paid)); const due=total-paid;
 return db.transaction('rw',db.products,db.sales,db.ledger,db.stockMovements,db.syncQueue,async()=>{
  for(const item of input.items){const product=await db.products.get(item.productId); if(!product||product.stockQty<item.quantity) throw new Error(`${item.name}: পর্যাপ্ত স্টক নেই`); await db.products.update(item.productId,{stockQty:product.stockQty-item.quantity,updatedAt:timestamp}); await db.stockMovements.add({productId:item.productId,quantity:-item.quantity,type:'sale',note:'বিক্রয়',createdAt:timestamp});}
  const receiptNo=`S-${Date.now().toString().slice(-8)}`; const id=await db.sales.add({...input,receiptNo,subtotal,discount:input.discount,total,paid,due,createdAt:timestamp});
  if(due>0&&input.customerId){await db.ledger.add({partyId:input.customerId,kind:'sale_due',amount:due,direction:'receivable',note:`বাকি বিক্রয় ${receiptNo}`,referenceId:id,createdAt:timestamp});}
  await queue('sale.create',{id,receiptNo,items:input.items,subtotal,discount:input.discount,total,paid,due,paymentMethod:input.paymentMethod,createdAt:timestamp}); return {id,receiptNo,total,due};
 });
}
export async function completePurchase(input:{supplierId?:number;items:PurchaseLine[];paid:number}){
 if (!input.items.length || input.items.some(item => !Number.isSafeInteger(item.productId) || !Number.isFinite(item.quantity) || item.quantity <= 0 ||
   !Number.isFinite(item.unitCost) || item.unitCost < 0)) throw new Error('Invalid purchase items.');
 if (!Number.isFinite(input.paid) || input.paid < 0) throw new Error('Invalid purchase payment.');
 const timestamp=now(), total=input.items.reduce((s,i)=>s+i.quantity*i.unitCost,0), paid=Math.min(total,Math.max(0,input.paid)), due=total-paid;
 return db.transaction('rw',db.products,db.purchases,db.ledger,db.stockMovements,db.syncQueue,async()=>{
  for(const item of input.items){const p=await db.products.get(item.productId);if(!p)throw new Error(`${item.name}: পণ্য পাওয়া যায়নি`);await db.products.update(item.productId,{stockQty:p.stockQty+item.quantity,purchasePrice:item.unitCost,updatedAt:timestamp});await db.stockMovements.add({productId:item.productId,quantity:item.quantity,type:'purchase',note:'ক্রয়',createdAt:timestamp});}
  const id=await db.purchases.add({...input,total,paid,due,createdAt:timestamp});if(due>0&&input.supplierId)await db.ledger.add({partyId:input.supplierId,kind:'purchase_due',amount:due,direction:'payable',note:`সরবরাহকারী বাকি #${id}`,referenceId:id,createdAt:timestamp});await queue('purchase.create',{...input,id,total,paid,due,createdAt:timestamp});return id;
 });
}
export async function recordPayment(partyId: number, amount: number, direction: 'receivable'|'payable', note = 'ব্যালেন্স পরিশোধ') {
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Payment amount must be positive.');
  const timestamp = now();
  const kind: LedgerEntry['kind'] = direction === 'receivable' ? 'payment_received' : 'payment_made';
  return db.transaction('rw', db.ledger, db.syncQueue, async () => {
    const id = await db.ledger.add({ partyId, kind, amount, direction, note, createdAt: timestamp });
    await queue('ledger.create', { id, partyId, kind, amount, direction, note, createdAt: timestamp });
    return id;
  });
}
export async function adjustStock(productId: number, quantity: number, note: string) {
  if (!Number.isFinite(quantity) || !quantity) throw new Error('Invalid stock adjustment.');
  const timestamp = now();
  return db.transaction('rw', db.products, db.stockMovements, db.syncQueue, async () => {
    const product = await db.products.get(productId);
    if (!product) throw new Error('Product not found.');
    if (product.stockQty + quantity < 0) throw new Error('Stock cannot become negative.');
    await db.products.update(productId, { stockQty: product.stockQty + quantity, updatedAt: timestamp });
    await db.stockMovements.add({ productId, quantity, type: 'adjustment', note, createdAt: timestamp });
    await queue('stock.adjust', { productId, quantity, note, createdAt: timestamp });
  });
}
export async function getSettings():Promise<ShopSettings>{return (await db.settings.get('shop'))??{id:'shop',shopName:'আমার মুদি দোকান',phone:'',address:'',currency:'৳',language:'bn',darkMode:false};}
