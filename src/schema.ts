import { z } from "zod";

export const BankSchema = z.object({
  bank_name: z.string(),
  branch_name: z.string(),
  account_type: z.string(),
  account_number: z.string(),
  account_holder: z.string(),
});

export const LineSchema = z.object({
  description: z.string(),
  quantity: z.number(),
  unit_price: z.number().int(),
  amount: z.number().int(),
  tax_rate: z.number(), // 8 または 10。値のチェックは検証ルールで行う
});

export const InvoiceSchema = z.object({
  vendor_name: z.string().nullable(),
  registration_number: z.string().nullable(),
  invoice_number: z.string().nullable(),
  issue_date: z.string().nullable(), // YYYY-MM-DD
  due_date: z.string().nullable(),
  bank: BankSchema.nullable(),
  lines: z.array(LineSchema),
  tax_summary: z.array(z.object({
    rate: z.number(),
    subtotal: z.number().int(),
    tax: z.number().int(),
  })),
  total: z.number().int().nullable(),
  unreadable: z.array(z.string()),
});

export type Invoice = z.infer<typeof InvoiceSchema>;