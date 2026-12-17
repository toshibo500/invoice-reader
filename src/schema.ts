import { z } from "zod";

export const BankSchema = z.object({
  bank_name: z.string(),
  branch_name: z.string(),
  account_type: z.string(),
  account_number: z.string(),
  account_holder: z.string(),
});

export const LineSchema = z.object({
  description: z.string().describe("品目名。軽減税率を示す※などの記号は含めない"),  
  quantity: z.number(),
  unit_price: z.number().int(),
  amount: z.number().int(),
  tax_rate: z.number().describe("税率をパーセントの数値で。10%なら10、8%なら8"),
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
    rate: z.number().describe("税率をパーセントの数値で。10%なら10、8%なら8"),
    subtotal: z.number().int(),
    tax: z.number().int(),
  })),
  total: z.number().int().nullable(),
  unreadable: z.array(z.string()),
});

export type Invoice = z.infer<typeof InvoiceSchema>;