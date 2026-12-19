ALTER TABLE mall_admin_print ADD COLUMN order_draft TEXT;
ALTER TABLE mall_admin_print ADD COLUMN sale_data TEXT;
ALTER TABLE mall_print ADD COLUMN sale_data TEXT;
CREATE INDEX mall_print_report_day ON mall_print(day,staff);
CREATE INDEX mall_admin_print_report_day ON mall_admin_print(day,staff);
CREATE INDEX mall_print_sale_key ON mall_print(staff,json_extract(order_draft,'$.saleKey'),day);
CREATE INDEX mall_admin_print_sale_key ON mall_admin_print(staff,json_extract(order_draft,'$.saleKey'),day);
CREATE TABLE mall_admin_slip_image(
 print_id TEXT NOT NULL REFERENCES mall_admin_print(id) ON DELETE CASCADE,
 page INTEGER NOT NULL,
 jpeg TEXT NOT NULL,
 PRIMARY KEY(print_id,page)
);
