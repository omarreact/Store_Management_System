import { z } from 'zod';
export const productSchema = z.object({ name: z.string().trim().min(1, 'পণ্যের নাম লিখুন'), barcode: z.string().trim().default(''), category: z.string().trim().default('অন্যান্য'), unit: z.enum(['pcs','kg','g','liter','pack']), purchasePrice: z.coerce.number().min(0), sellPrice: z.coerce.number().min(0), stockQty: z.coerce.number().min(0), minStockLevel: z.coerce.number().min(0), expiryDate: z.string().optional() });
export const partySchema = z.object({ name: z.string().trim().min(1), phone: z.string().trim().default(''), type: z.enum(['customer','supplier','both']), openingBalance: z.coerce.number().default(0), notes: z.string().optional() });
export type ProductInput = z.infer<typeof productSchema>;
export type PartyInput = z.infer<typeof partySchema>;
