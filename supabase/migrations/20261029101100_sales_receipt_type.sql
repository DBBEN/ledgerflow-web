-- Sales receipts (a sale paid on the spot). A new enum value has to be committed before it can
-- be used, so the posting functions are in the next migration.
alter type public.document_type add value if not exists 'sales_receipt' after 'customer_refund';
