'use client';
import { create } from 'zustand';
import type { Product } from '@/types';
type CartRow = { product: Product; quantity: number; };
type State = { online: boolean; cart: CartRow[]; setOnline: (online:boolean)=>void; addToCart:(product:Product)=>void; setQuantity:(id:number,quantity:number)=>void; removeFromCart:(id:number)=>void; clearCart:()=>void; };
export const useAppStore=create<State>((set)=>({online:true,cart:[],setOnline:(online)=>set({online}),addToCart:(product)=>set(s=>{const found=s.cart.find(r=>r.product.id===product.id);return {cart:found?s.cart.map(r=>r.product.id===product.id?{...r,quantity:r.quantity+1}:r):[...s.cart,{product,quantity:1}]}}),setQuantity:(id,quantity)=>set(s=>({cart:s.cart.map(r=>r.product.id===id?{...r,quantity}:r)})),removeFromCart:(id)=>set(s=>({cart:s.cart.filter(r=>r.product.id!==id)})),clearCart:()=>set({cart:[]})}));
