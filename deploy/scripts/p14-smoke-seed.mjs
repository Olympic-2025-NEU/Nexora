// SPDX-License-Identifier: AGPL-3.0-only
/** One-shot seed: fulfilled order + known OrderTraceToken for P14 portal smoke. */
import { createHash, randomUUID } from "node:crypto";
import pg from "pg";

const sha = (v) => createHash("sha256").update(v, "utf8").digest("hex");
const raw = "p14smoketesttoken0123456789abcdef";
const batchId = "52589bdf-6acd-4f2f-a7b1-1d7b5a133c47";
const databaseUrl =
  process.env.DATABASE_URL ??
  "postgresql://app_runtime:3cd6ddca67900b0f7d38e5a6b04899eba965011fea77d623@127.0.0.1:15432/nexora";

const client = new pg.Client({ connectionString: databaseUrl });
await client.connect();

const existing = await client.query(
  "SELECT id FROM sales.order_trace_token WHERE token_hash = $1",
  [sha(raw)],
);
if (existing.rowCount) {
  console.log(JSON.stringify({
    reused: true,
    raw,
    portal: `http://127.0.0.1:19080/trace/${raw}`,
  }, null, 2));
  await client.end();
  process.exit(0);
}

const batchRes = await client.query(
  `SELECT b.id, b.product_variant_id, b.local_code, b.origin_lot_id,
          b.origin_issuer_instance_id, b.expires_on,
          p.id AS product_id, p.name AS product_name,
          u.id AS uom_id, u.name AS uom_name
     FROM catalog.batch b
     JOIN catalog.product_variant pv ON pv.id = b.product_variant_id
     JOIN catalog.product p ON p.id = pv.product_id
     JOIN catalog.uom u ON u.id = pv.stock_uom_id
    WHERE b.id = $1`,
  [batchId],
);
const batch = batchRes.rows[0];
if (!batch) throw new Error(`batch ${batchId} missing`);

const wh = (await client.query("SELECT id FROM inventory.warehouse LIMIT 1")).rows[0];
if (!wh) throw new Error("warehouse missing");

const orderId = randomUUID();
const lineId = randomUUID();
const lotId = randomUUID();
const tokenId = randomUUID();
const snapshot = {
  orderNumber: "SO-P14-SMOKE",
  soldAt: new Date().toISOString(),
  orgDisplayName: "Org A Smoke",
  lines: [{
    invoiceItemId: lotId,
    productName: batch.product_name,
    quantity: "1.000",
    uomName: batch.uom_name,
    batchPublicCode: batch.local_code,
    originSummary: `${batch.origin_issuer_instance_id}/${batch.origin_lot_id}`,
    expiresOn: batch.expires_on
      ? new Date(batch.expires_on).toISOString().slice(0, 10)
      : undefined,
  }],
};

await client.query("BEGIN");
await client.query(
  `INSERT INTO sales.sales_order (
     id, order_number, status, currency, subtotal_amount, discount_amount,
     total_amount, paid_amount, payment_method, paid_at, sold_at,
     created_by_sub, correlation_id, note
   ) VALUES ($1,'SO-P14-SMOKE','fulfilled','VND',1000,0,1000,1000,'cash',now(),now(),'smoke','p14-smoke','p14 smoke')`,
  [orderId],
);
await client.query(
  `INSERT INTO sales.sales_order_line (
     id, order_id, line_no, product_id, product_variant_id, uom_id,
     quantity, unit_price, price_type, line_discount, line_total
   ) VALUES ($1,$2,1,$3,$4,$5,1,1000,'list',0,1000)`,
  [lineId, orderId, batch.product_id, batch.product_variant_id, batch.uom_id],
);
await client.query(
  `INSERT INTO sales.sales_order_line_lot (
     id, order_line_id, line_no, warehouse_id, batch_id, product_variant_id, quantity
   ) VALUES ($1,$2,1,$3,$4,$5,1)`,
  [lotId, lineId, wh.id, batch.id, batch.product_variant_id],
);
await client.query(
  `INSERT INTO sales.order_trace_token (
     id, order_id, token_hash, status, snapshot_json, qr_path, created_by_sub
   ) VALUES ($1,$2,$3,'active',$4::jsonb,$5,'smoke')`,
  [tokenId, orderId, sha(raw), JSON.stringify(snapshot), `/trace/${raw}`],
);
await client.query(
  "UPDATE sales.sales_order SET active_trace_token_id = $1 WHERE id = $2",
  [tokenId, orderId],
);
await client.query("COMMIT");
await client.end();

console.log(JSON.stringify({
  raw,
  orderId,
  lotId,
  batchId: batch.id,
  portal: `http://127.0.0.1:19080/trace/${raw}`,
}, null, 2));
