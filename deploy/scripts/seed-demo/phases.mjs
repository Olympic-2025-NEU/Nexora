// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Sequential business-cycle phases for demo seed.
 *
 * Order (FK / domain dependencies):
 *  1. Prerequisites (org + admin membership from seed-system)
 *  2. UOMs
 *  3. Categories (parents before children)
 *  4. Warehouses + membership scope
 *  5. Local suppliers
 *  6. Customers (system.Partner stubs for sales)
 *  7. Products → variants → variant_code → variant UOM → prices
 *  8. Batches (quality available)
 *  9. Goods receipts (confirmed) + stock movements (inbound)
 * 10. Sales orders: draft, then fulfilled via goods_issue + sale_record + stock issue
 */
import {
  MIGRATION_IDS,
  dec,
  pad,
  randomUUID,
  stableUuid,
  normalizeSearchKey,
} from "./lib.mjs";

function id(instance, label) {
  return stableUuid(`demo-seed:${instance}`, label);
}

function docNumber(prefix, n) {
  return `${prefix}-${pad(n, 5)}`;
}

/**
 * @param {import("@prisma/client").PrismaClient} prisma
 * @param {ReturnType<typeof import("./lib.mjs").createLogger>} log
 * @param {ReturnType<typeof import("./data.mjs").buildPlan>} plan
 * @param {{ originIssuerInstanceId: string }} ctx
 */
export async function runAllPhases(prisma, log, plan, ctx) {
  const { instance } = plan;
  const state = {
    adminSub: null,
    adminMembershipId: null,
    originIssuerInstanceId: ctx.originIssuerInstanceId,
    uomByCode: new Map(),
    categoryByCode: new Map(),
    warehouseByKey: new Map(),
    supplierIds: [],
    customerIds: [],
    /** @type {Array<{ productId: string, variantId: string, sku: string, stockUomId: string, retail: string, purchase: string, priceItemId: string|null }>} */
    catalog: [],
    /** @type {Array<{ batchId: string, productId: string, variantId: string, stockUomId: string, warehouseKey: string, localCode: string, openingQty: number }>} */
    batches: [],
    counts: {},
  };

  // ── 1. Prerequisites ─────────────────────────────────────────────
  log.phase("Prerequisites", "organization + administrator (seed-system)");
  const org = await prisma.organization.findUnique({ where: { singletonSlot: 1 } });
  if (!org) throw new Error("No organization — run seed-system.mjs first");
  const admin = await prisma.membership.findFirst({
    where: { status: "active", role: "administrator" },
    orderBy: { createdAt: "asc" },
  });
  if (!admin) throw new Error("No active administrator membership — run seed-system.mjs first");
  state.adminSub = admin.keycloakSub;
  state.adminMembershipId = admin.id;
  if (!ctx.originIssuerInstanceId) {
    state.originIssuerInstanceId = org.instanceId;
  }
  log.ok("prerequisites ready", {
    org: org.code,
    instanceId: org.instanceId.slice(0, 8),
    admin: admin.displayName,
  });
  state.counts.prerequisites = 1;

  // ── 2. UOMs ──────────────────────────────────────────────────────
  log.phase("Units of measure", `${plan.uoms.length} extra + 3 system defaults`);
  for (const code of ["CÁI", "KG", "L"]) {
    const row = await prisma.uom.findFirst({ where: { code, deletedAt: null } });
    if (row) state.uomByCode.set(code, row.id);
  }
  // Map migration IDs explicitly if codes differ in locale
  state.uomByCode.set("CÁI", state.uomByCode.get("CÁI") || MIGRATION_IDS.UOM_CAI);
  state.uomByCode.set("KG", state.uomByCode.get("KG") || MIGRATION_IDS.UOM_KG);
  state.uomByCode.set("L", state.uomByCode.get("L") || MIGRATION_IDS.UOM_L);

  let uomCreated = 0;
  let uomSkipped = 0;
  for (const u of plan.uoms) {
    const existing = await prisma.uom.findFirst({
      where: { OR: [{ code: u.code }, { nameKey: u.nameKey }], deletedAt: null },
    });
    if (existing) {
      state.uomByCode.set(u.code, existing.id);
      uomSkipped += 1;
      continue;
    }
    const row = await prisma.uom.create({
      data: {
        id: id(instance, `uom:${u.code}`),
        code: u.code,
        name: u.name,
        nameKey: u.nameKey,
        kind: u.kind,
        isSystemDefault: false,
        isActive: true,
      },
    });
    state.uomByCode.set(u.code, row.id);
    uomCreated += 1;
    log.step(`UOM ${u.code} (${u.name}, ${u.kind})`);
  }
  log.ok("UOMs ready", { created: uomCreated, existing: uomSkipped, total: state.uomByCode.size });
  state.counts.uoms = { created: uomCreated, existing: uomSkipped };

  // ── 3. Categories ────────────────────────────────────────────────
  log.phase("Categories", `${plan.categories.length} nodes (parents → children)`);
  let catCreated = 0;
  let catSkipped = 0;
  // Parents first: null parentCode, then children
  const roots = plan.categories.filter((c) => !c.parentCode);
  const children = plan.categories.filter((c) => c.parentCode);
  for (const c of [...roots, ...children]) {
    const existing = await prisma.category.findFirst({
      where: { code: c.code, deletedAt: null },
    });
    if (existing) {
      state.categoryByCode.set(c.code, existing.id);
      catSkipped += 1;
      continue;
    }
    let parentId = null;
    if (c.parentCode) {
      parentId = state.categoryByCode.get(c.parentCode) || null;
      if (!parentId) {
        const parent = await prisma.category.findFirst({
          where: { code: c.parentCode, deletedAt: null },
        });
        parentId = parent?.id ?? null;
        if (!parentId) throw new Error(`Missing parent category ${c.parentCode}`);
      }
    }
    const row = await prisma.category.create({
      data: {
        id: id(instance, `category:${c.code}`),
        code: c.code,
        name: c.name,
        nameNormalized: c.nameNormalized,
        parentId,
        sortOrder: c.sortOrder,
        isActive: true,
        createdBySub: state.adminSub,
      },
    });
    state.categoryByCode.set(c.code, row.id);
    catCreated += 1;
    log.step(`Category ${c.code}${c.parentCode ? ` ← ${c.parentCode}` : " (root)"}`);
  }
  // Ensure UNCATEGORIZED is known
  state.categoryByCode.set(
    "UNCATEGORIZED",
    state.categoryByCode.get("UNCATEGORIZED") || MIGRATION_IDS.CAT_UNCATEGORIZED,
  );
  log.ok("categories ready", { created: catCreated, existing: catSkipped });
  state.counts.categories = { created: catCreated, existing: catSkipped };

  // ── 4. Warehouses ────────────────────────────────────────────────
  log.phase("Warehouses", `${plan.warehouses.length} locations + membership scope`);
  let whCreated = 0;
  for (const w of plan.warehouses) {
    let warehouse = await prisma.warehouse.findUnique({ where: { code: w.code } });
    if (!warehouse) {
      // Keep WH-{INSTANCE} stable id from seed-system for main if codes collide
      const wid =
        w.key === "main" && w.code === `WH-${instance.toUpperCase()}`
          ? stableUuid(instance, "warehouse")
          : id(instance, `warehouse:${w.key}`);
      // Prefer existing default WH-{INSTANCE} for first warehouse when present
      if (w.key === "main") {
        const defaultCode = `WH-${instance.toUpperCase()}`;
        const def = await prisma.warehouse.findUnique({ where: { code: defaultCode } });
        if (def) {
          warehouse = def;
          log.step(`reuse system warehouse ${def.code}`);
        } else {
          warehouse = await prisma.warehouse.create({
            data: {
              id: wid,
              code: w.code,
              name: w.name,
              status: "active",
              createdBySub: state.adminSub,
            },
          });
          whCreated += 1;
          log.step(`warehouse ${w.code}`);
        }
      } else {
        warehouse = await prisma.warehouse.create({
          data: {
            id: wid,
            code: w.code,
            name: w.name,
            status: "active",
            createdBySub: state.adminSub,
          },
        });
        whCreated += 1;
        log.step(`warehouse ${w.code}`);
      }
    } else {
      log.step(`warehouse exists ${w.code}`);
    }
    state.warehouseByKey.set(w.key, warehouse);

    // Scope non-admin memberships
    const scoped = await prisma.membership.findMany({
      where: {
        status: "active",
        NOT: { role: "administrator" },
      },
    });
    for (const m of scoped) {
      await prisma.membershipWarehouse.upsert({
        where: {
          membershipId_warehouseId: { membershipId: m.id, warehouseId: warehouse.id },
        },
        create: { membershipId: m.id, warehouseId: warehouse.id },
        update: {},
      });
    }
  }
  // If plan asked for main but system default differs, also register default
  if (!state.warehouseByKey.has("main")) {
    const def = await prisma.warehouse.findFirst({ orderBy: { createdAt: "asc" } });
    if (def) state.warehouseByKey.set("main", def);
  }
  log.ok("warehouses ready", {
    created: whCreated,
    total: state.warehouseByKey.size,
  });
  state.counts.warehouses = { created: whCreated, total: state.warehouseByKey.size };

  // ── 5. Local suppliers ───────────────────────────────────────────
  log.phase("Local suppliers", `${plan.suppliers.length} NCC (ADR 0020)`);
  let supCreated = 0;
  let supSkipped = 0;
  for (const s of plan.suppliers) {
    const existing = await prisma.localSupplier.findUnique({ where: { code: s.code } });
    if (existing) {
      state.supplierIds.push(existing.id);
      supSkipped += 1;
      continue;
    }
    const row = await prisma.localSupplier.create({
      data: {
        id: id(instance, `supplier:${s.code}`),
        code: s.code,
        displayName: s.displayName,
        status: "active",
        contactPhone: s.contactPhone,
        contactEmail: s.contactEmail,
        note: s.note,
        createdBySub: state.adminSub,
      },
    });
    state.supplierIds.push(row.id);
    supCreated += 1;
  }
  log.ok("local suppliers ready", { created: supCreated, existing: supSkipped });
  state.counts.suppliers = { created: supCreated, existing: supSkipped };

  // ── 6. Customers (Partner stubs) ─────────────────────────────────
  log.phase("Customers", `${plan.customers.length} partner stubs for sales`);
  let custCreated = 0;
  let custSkipped = 0;
  for (const c of plan.customers) {
    const existing = await prisma.partner.findUnique({
      where: { issuerInstanceId: c.issuerInstanceId },
    });
    if (existing) {
      state.customerIds.push(existing.id);
      custSkipped += 1;
      continue;
    }
    const byCode = await prisma.partner.findUnique({ where: { code: c.code } });
    if (byCode) {
      state.customerIds.push(byCode.id);
      custSkipped += 1;
      continue;
    }
    const row = await prisma.partner.create({
      data: {
        id: id(instance, `customer:${c.code}`),
        issuerInstanceId: c.issuerInstanceId,
        code: c.code,
        displayName: c.displayName,
        status: "active",
        contactEmail: c.contactEmail,
        createdBySub: state.adminSub,
      },
    });
    state.customerIds.push(row.id);
    custCreated += 1;
  }
  log.ok("customers ready", { created: custCreated, existing: custSkipped });
  state.counts.customers = { created: custCreated, existing: custSkipped };

  // ── 7. Products ──────────────────────────────────────────────────
  log.phase("Products", `${plan.products.length} products + variants + UOM + prices`);
  let prodCreated = 0;
  let prodSkipped = 0;
  const priceListId = MIGRATION_IDS.PRICE_LIST_DEFAULT;

  for (const p of plan.products) {
    const existingVariant = await prisma.productVariant.findFirst({
      where: { sku: p.sku, deletedAt: null },
    });
    if (existingVariant) {
      const uomId = state.uomByCode.get(p.stockUomCode) || MIGRATION_IDS.UOM_CAI;
      const priceItem = await prisma.priceListItem.findFirst({
        where: {
          priceListId,
          productVariantId: existingVariant.id,
          uomId,
          priceType: "retail",
        },
      });
      state.catalog.push({
        productId: existingVariant.productId,
        variantId: existingVariant.id,
        sku: p.sku,
        stockUomId: uomId,
        retail: String(p.retail),
        purchase: String(p.purchase),
        priceItemId: priceItem?.id ?? null,
      });
      prodSkipped += 1;
      continue;
    }

    const categoryId =
      state.categoryByCode.get(p.categoryCode) || MIGRATION_IDS.CAT_UNCATEGORIZED;
    const uomId = state.uomByCode.get(p.stockUomCode) || MIGRATION_IDS.UOM_CAI;
    const productId = id(instance, `product:${p.sku}`);
    const variantId = id(instance, `variant:${p.sku}`);

    const product = await prisma.product.create({
      data: {
        id: productId,
        name: p.name,
        searchText: normalizeSearchKey(p.name),
        attributes: {
          seed: "demo",
          unitHint: p.unitHint,
          categoryCode: p.categoryCode,
        },
        categoryId,
        isActive: true,
        createdBySub: state.adminSub,
      },
    });

    const variant = await prisma.productVariant.create({
      data: {
        id: variantId,
        productId: product.id,
        sku: p.sku,
        barcode: p.barcode,
        isPrimary: true,
        isActive: true,
        createdBySub: state.adminSub,
      },
    });

    await prisma.variantCode.create({
      data: {
        code: p.sku.toUpperCase(),
        variantId: variant.id,
        source: "both",
      },
    });

    await prisma.productVariantUom.create({
      data: {
        id: id(instance, `variant-uom:${p.sku}`),
        productVariantId: variant.id,
        uomId,
        isStockKeeping: true,
        factorToStockUom: dec(1),
      },
    });

    const retailItem = await prisma.priceListItem.create({
      data: {
        id: id(instance, `price:retail:${p.sku}`),
        priceListId,
        productVariantId: variant.id,
        uomId,
        priceType: "retail",
        amount: dec(p.retail),
      },
    });
    await prisma.priceListItem.create({
      data: {
        id: id(instance, `price:purchase:${p.sku}`),
        priceListId,
        productVariantId: variant.id,
        uomId,
        priceType: "purchase",
        amount: dec(p.purchase),
      },
    });
    // wholesale ≈ 90% retail
    await prisma.priceListItem.create({
      data: {
        id: id(instance, `price:wholesale:${p.sku}`),
        priceListId,
        productVariantId: variant.id,
        uomId,
        priceType: "wholesale",
        amount: dec(Math.round(p.retail * 0.9)),
      },
    });

    state.catalog.push({
      productId: product.id,
      variantId: variant.id,
      sku: p.sku,
      stockUomId: uomId,
      retail: String(p.retail),
      purchase: String(p.purchase),
      priceItemId: retailItem.id,
    });
    prodCreated += 1;
    if (prodCreated <= 5 || prodCreated % 20 === 0) {
      log.step(`product ${p.sku} — ${p.name}`);
    }
  }
  log.ok("products ready", {
    created: prodCreated,
    existing: prodSkipped,
    total: state.catalog.length,
  });
  state.counts.products = { created: prodCreated, existing: prodSkipped };

  // ── 8. Batches ───────────────────────────────────────────────────
  const batchTarget = state.catalog.length * plan.scale.batchesPerProduct;
  log.phase("Batches / lots", `${batchTarget} lots (quality=available)`);
  let batchCreated = 0;
  let batchSkipped = 0;
  const whKeys = [...state.warehouseByKey.keys()];

  for (let bi = 0; bi < plan.scale.batchesPerProduct; bi += 1) {
    for (let i = 0; i < state.catalog.length; i += 1) {
      const item = state.catalog[i];
      const lotNo = bi + 1;
      const localCode = `LOT-${instance.toUpperCase()}-${pad(i + 1, 4)}-${pad(lotNo, 2)}`;
      const originLotId = id(instance, `origin-lot:${item.sku}:${lotNo}`);
      const existing = await prisma.batch.findUnique({
        where: {
          originIssuerInstanceId_originLotId: {
            originIssuerInstanceId: state.originIssuerInstanceId,
            originLotId,
          },
        },
      });
      const warehouseKey = whKeys[i % whKeys.length] || "main";
      const openingQty = 50 + ((i * 7 + bi * 13) % 150);
      if (existing) {
        state.batches.push({
          batchId: existing.id,
          productId: item.productId,
          variantId: item.variantId,
          stockUomId: item.stockUomId,
          warehouseKey,
          localCode: existing.localCode,
          openingQty,
          sku: item.sku,
          retail: item.retail,
          priceItemId: item.priceItemId,
        });
        batchSkipped += 1;
        continue;
      }
      const manufacturedOn = new Date(Date.UTC(2026, 0, 1 + (i % 28)));
      const expiresOn = new Date(Date.UTC(2027, 5, 1 + (i % 28)));
      const batch = await prisma.batch.create({
        data: {
          id: id(instance, `batch:${item.sku}:${lotNo}`),
          productId: item.productId,
          productVariantId: item.variantId,
          localCode,
          originIssuerInstanceId: state.originIssuerInstanceId,
          originLotId,
          manufacturedOn,
          expiresOn,
          qualityStatus: "available",
          createdBySub: state.adminSub,
        },
      });
      state.batches.push({
        batchId: batch.id,
        productId: item.productId,
        variantId: item.variantId,
        stockUomId: item.stockUomId,
        warehouseKey,
        localCode,
        openingQty,
        sku: item.sku,
        retail: item.retail,
        priceItemId: item.priceItemId,
      });
      batchCreated += 1;
    }
  }
  log.ok("batches ready", { created: batchCreated, existing: batchSkipped });
  state.counts.batches = { created: batchCreated, existing: batchSkipped };

  // ── 9. Goods receipts + opening stock ────────────────────────────
  log.phase(
    "Goods receipts (inbound)",
    `${plan.scale.receipts} confirmed GR + stock_movement`,
  );
  const receiptCount = Math.min(plan.scale.receipts, state.batches.length);
  let grCreated = 0;
  let grSkipped = 0;
  let stockOpened = 0;

  for (let r = 0; r < receiptCount; r += 1) {
    const batch = state.batches[r];
    const warehouse = state.warehouseByKey.get(batch.warehouseKey) || state.warehouseByKey.get("main");
    if (!warehouse) throw new Error("No warehouse for receipt");
    const supplierId = state.supplierIds[r % state.supplierIds.length];
    const documentNumber = docNumber(`SEED-${instance.toUpperCase()}-GR`, r + 1);
    const documentId = id(instance, `gr:${documentNumber}`);
    const lineId = id(instance, `gr-line:${documentNumber}:1`);

    const existingDoc = await prisma.document.findUnique({
      where: {
        documentType_documentNumber: {
          documentType: "goods_receipt",
          documentNumber,
        },
      },
    });
    if (existingDoc) {
      grSkipped += 1;
      // Ensure stock exists for later phases
      const move = await prisma.stockMovement.findUnique({
        where: { sourceLineId_kind: { sourceLineId: lineId, kind: "receipt" } },
      });
      if (!move) {
        await openBalance(prisma, {
          warehouseId: warehouse.id,
          batchId: batch.batchId,
          productId: batch.productId,
          productVariantId: batch.variantId,
          sourceLineId: lineId,
          qty: batch.openingQty,
          actorSub: state.adminSub,
          correlationId: `seed-demo:gr:${documentNumber}`,
        });
        stockOpened += 1;
      }
      continue;
    }

    const qty = dec(batch.openingQty);
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.document.create({
        data: {
          id: documentId,
          documentType: "goods_receipt",
          documentNumber,
          status: "confirmed",
          createdBySub: state.adminSub,
          confirmedBySub: state.adminSub,
          confirmedAt: now,
          note: `Demo seed inbound #${r + 1} — ${batch.localCode}`,
          correlationId: `seed-demo:gr:${documentNumber}`,
        },
      });
      await tx.receiptDetail.create({
        data: {
          documentId,
          localSupplierId: supplierId ?? null,
        },
      });
      await tx.documentLine.create({
        data: {
          id: lineId,
          documentId,
          lineNo: 1,
          warehouseId: warehouse.id,
          batchId: batch.batchId,
          productVariantId: batch.variantId,
          productId: batch.productId,
          quantity: qty,
          actualQuantity: qty,
          uomId: batch.stockUomId,
        },
      });
      await openBalance(tx, {
        warehouseId: warehouse.id,
        batchId: batch.batchId,
        productId: batch.productId,
        productVariantId: batch.variantId,
        sourceLineId: lineId,
        qty: batch.openingQty,
        actorSub: state.adminSub,
        correlationId: `seed-demo:gr:${documentNumber}`,
      });
    });
    grCreated += 1;
    stockOpened += 1;
    if (grCreated <= 3 || grCreated % 10 === 0) {
      log.step(`${documentNumber} ← ${batch.sku} qty=${batch.openingQty} @ ${warehouse.code}`);
    }
  }
  log.ok("goods receipts ready", {
    created: grCreated,
    existing: grSkipped,
    stockOpened,
  });
  state.counts.receipts = { created: grCreated, existing: grSkipped, stockOpened };

  // ── 10. Sales orders + outbound issues ───────────────────────────
  log.phase(
    "Sales orders & outbound",
    `draft=${plan.scale.draftOrders}, fulfilled=${plan.scale.fulfilledOrders}`,
  );

  // Prefer batches that have stock from receipts
  const stocked = state.batches.slice(0, receiptCount);
  let draftCreated = 0;
  let draftSkipped = 0;
  let fulfilledCreated = 0;
  let fulfilledSkipped = 0;

  // Draft orders (no stock impact)
  for (let d = 0; d < plan.scale.draftOrders; d += 1) {
    const orderNumber = docNumber(`SEED-${instance.toUpperCase()}-SO-D`, d + 1);
    const existing = await prisma.salesOrder.findUnique({ where: { orderNumber } });
    if (existing) {
      draftSkipped += 1;
      continue;
    }
    const item = stocked[d % stocked.length] || state.catalog[d % state.catalog.length];
    const productId = item.productId;
    const variantId = item.variantId;
    const stockUomId = item.stockUomId;
    const retail =
      item.retail ||
      state.catalog.find((c) => c.variantId === variantId)?.retail ||
      "10000";
    const qty = 1 + (d % 5);
    const unitPrice = dec(retail);
    const lineTotal = unitPrice.mul(qty);
    const customerId =
      state.customerIds.length > 0 ? state.customerIds[d % state.customerIds.length] : null;
    const orderId = id(instance, `so-draft:${orderNumber}`);
    const soldAt = new Date(Date.UTC(2026, 2, 1 + (d % 28), 9, 0, 0));

    await prisma.salesOrder.create({
      data: {
        id: orderId,
        orderNumber,
        status: "draft",
        sellerMembershipId: state.adminMembershipId,
        customerPartnerId: customerId,
        currency: "VND",
        subtotalAmount: lineTotal,
        discountAmount: dec(0),
        totalAmount: lineTotal,
        paidAmount: dec(0),
        paymentMethod: ["cash", "transfer", "card"][d % 3],
        soldAt,
        createdBySub: state.adminSub,
        correlationId: `seed-demo:so-draft:${orderNumber}`,
        note: `Demo draft order #${d + 1}`,
        lines: {
          create: [
            {
              id: id(instance, `so-draft-line:${orderNumber}:1`),
              lineNo: 1,
              productId,
              productVariantId: variantId,
              uomId: stockUomId,
              quantity: dec(qty),
              unitPrice,
              priceType: "retail",
              lineDiscount: dec(0),
              lineTotal,
              priceListItemId: item.priceItemId ?? null,
            },
          ],
        },
      },
    });
    draftCreated += 1;
  }
  log.ok("draft sales orders", { created: draftCreated, existing: draftSkipped });

  // Fulfilled: goods_issue + sale_record + stock issue + sales_order
  for (let f = 0; f < plan.scale.fulfilledOrders; f += 1) {
    const orderNumber = docNumber(`SEED-${instance.toUpperCase()}-SO-F`, f + 1);
    const existing = await prisma.salesOrder.findUnique({ where: { orderNumber } });
    if (existing) {
      fulfilledSkipped += 1;
      continue;
    }
    const batch = stocked[f % stocked.length];
    if (!batch) {
      log.warn(`skip fulfilled ${orderNumber}: no stocked batch`);
      continue;
    }
    const sellQty = 1 + (f % 3);
    // Resolve warehouse from actual balances (scale upgrades may change planned WH keys).
    const balances = await prisma.stockBalance.findMany({
      where: { batchId: batch.batchId, quantity: { gte: dec(sellQty) } },
      orderBy: { quantity: "desc" },
    });
    const balance = balances[0];
    if (!balance) {
      log.warn(
        `skip fulfilled ${orderNumber}: insufficient stock for ${batch.localCode} (need ${sellQty})`,
      );
      continue;
    }
    const warehouse =
      [...state.warehouseByKey.values()].find((w) => w.id === balance.warehouseId) ||
      (await prisma.warehouse.findUnique({ where: { id: balance.warehouseId } }));
    if (!warehouse) {
      log.warn(`skip fulfilled ${orderNumber}: warehouse missing for balance`);
      continue;
    }

    const issueNumber = docNumber(`SEED-${instance.toUpperCase()}-GI`, f + 1);
    const saleNumber = docNumber(`SEED-${instance.toUpperCase()}-SR`, f + 1);
    const issueId = id(instance, `gi:${issueNumber}`);
    const issueLineId = id(instance, `gi-line:${issueNumber}:1`);
    const saleId = id(instance, `sr:${saleNumber}`);
    const orderId = id(instance, `so-fulfilled:${orderNumber}`);
    const orderLineId = id(instance, `so-fulfilled-line:${orderNumber}:1`);
    const unitPrice = dec(batch.retail);
    const lineTotal = unitPrice.mul(sellQty);
    const customerId =
      state.customerIds.length > 0 ? state.customerIds[f % state.customerIds.length] : null;
    const soldAt = new Date(Date.UTC(2026, 3, 1 + (f % 28), 14, 30, 0));
    const paymentMethod = ["cash", "transfer", "card"][f % 3];

    await prisma.$transaction(async (tx) => {
      await tx.document.create({
        data: {
          id: issueId,
          documentType: "goods_issue",
          issuePurpose: "sale",
          documentNumber: issueNumber,
          status: "confirmed",
          createdBySub: state.adminSub,
          confirmedBySub: state.adminSub,
          confirmedAt: soldAt,
          note: `Demo seed sale issue #${f + 1}`,
          correlationId: `seed-demo:gi:${issueNumber}`,
        },
      });
      await tx.documentLine.create({
        data: {
          id: issueLineId,
          documentId: issueId,
          lineNo: 1,
          warehouseId: warehouse.id,
          batchId: batch.batchId,
          productVariantId: batch.variantId,
          productId: batch.productId,
          quantity: dec(sellQty),
          actualQuantity: dec(sellQty),
          uomId: batch.stockUomId,
        },
      });
      await issueStock(tx, {
        warehouseId: warehouse.id,
        batchId: batch.batchId,
        productId: batch.productId,
        productVariantId: batch.variantId,
        sourceLineId: issueLineId,
        qty: sellQty,
        actorSub: state.adminSub,
        correlationId: `seed-demo:gi:${issueNumber}`,
      });

      // sale_record must mirror issue lines (trading.validate_confirmed_document).
      const saleLineId = id(instance, `sr-line:${saleNumber}:1`);
      await tx.document.create({
        data: {
          id: saleId,
          documentType: "sale_record",
          documentNumber: saleNumber,
          status: "confirmed",
          createdBySub: state.adminSub,
          confirmedBySub: state.adminSub,
          confirmedAt: soldAt,
          note: `Demo seed sale record #${f + 1}`,
          correlationId: `seed-demo:sr:${saleNumber}`,
        },
      });
      await tx.documentLine.create({
        data: {
          id: saleLineId,
          documentId: saleId,
          lineNo: 1,
          warehouseId: warehouse.id,
          batchId: batch.batchId,
          productVariantId: batch.variantId,
          productId: batch.productId,
          quantity: dec(sellQty),
          actualQuantity: dec(sellQty),
          uomId: batch.stockUomId,
          sourceIssueLineId: issueLineId,
        },
      });
      await tx.saleDetail.create({
        data: {
          documentId: saleId,
          linkedIssueId: issueId,
          soldAt,
          sellerMembershipId: state.adminMembershipId,
          customerPartnerId: customerId,
        },
      });

      await tx.salesOrder.create({
        data: {
          id: orderId,
          orderNumber,
          status: "fulfilled",
          sellerMembershipId: state.adminMembershipId,
          customerPartnerId: customerId,
          currency: "VND",
          subtotalAmount: lineTotal,
          discountAmount: dec(0),
          totalAmount: lineTotal,
          paidAmount: lineTotal,
          paymentMethod,
          paidAt: soldAt,
          soldAt,
          linkedIssueId: issueId,
          linkedSaleId: saleId,
          createdBySub: state.adminSub,
          correlationId: `seed-demo:so-fulfilled:${orderNumber}`,
          note: `Demo fulfilled order #${f + 1}`,
          lines: {
            create: [
              {
                id: orderLineId,
                lineNo: 1,
                productId: batch.productId,
                productVariantId: batch.variantId,
                uomId: batch.stockUomId,
                quantity: dec(sellQty),
                unitPrice,
                priceType: "retail",
                lineDiscount: dec(0),
                lineTotal,
                priceListItemId: batch.priceItemId ?? null,
                lots: {
                  create: [
                    {
                      id: id(instance, `so-lot:${orderNumber}:1`),
                      lineNo: 1,
                      warehouseId: warehouse.id,
                      batchId: batch.batchId,
                      productVariantId: batch.variantId,
                      quantity: dec(sellQty),
                      sourceIssueLineId: issueLineId,
                    },
                  ],
                },
              },
            ],
          },
        },
      });
    });
    fulfilledCreated += 1;
    if (fulfilledCreated <= 3 || fulfilledCreated % 10 === 0) {
      log.step(`${orderNumber} ← ${batch.sku} qty=${sellQty} (${issueNumber})`);
    }
  }
  log.ok("fulfilled sales orders", {
    created: fulfilledCreated,
    existing: fulfilledSkipped,
  });
  state.counts.orders = {
    draftCreated,
    draftSkipped,
    fulfilledCreated,
    fulfilledSkipped,
  };

  return state;
}

/**
 * Opening balance via stock_balance + stock_movement (kind=receipt).
 * Anchored on sourceLineId for idempotency — same pattern as seed-catalog,
 * but sourceLineId is a real DocumentLine id when called from GR phase.
 */
async function openBalance(client, input) {
  const existing = await client.stockMovement.findUnique({
    where: { sourceLineId_kind: { sourceLineId: input.sourceLineId, kind: "receipt" } },
  });
  if (existing) return { replayed: true };

  const qty = dec(input.qty);
  await client.stockBalance.createMany({
    data: [
      {
        warehouseId: input.warehouseId,
        batchId: input.batchId,
        productId: input.productId,
        productVariantId: input.productVariantId,
        quantity: dec(0),
      },
    ],
    skipDuplicates: true,
  });
  const updated = await client.stockBalance.updateMany({
    where: { warehouseId: input.warehouseId, batchId: input.batchId },
    data: { quantity: { increment: qty }, version: { increment: 1 }, updatedAt: new Date() },
  });
  if (updated.count !== 1) throw new Error("opening balance update failed");
  const after = await client.stockBalance.findUniqueOrThrow({
    where: {
      warehouseId_batchId: {
        warehouseId: input.warehouseId,
        batchId: input.batchId,
      },
    },
  });
  await client.stockMovement.create({
    data: {
      id: randomUUID(),
      warehouseId: input.warehouseId,
      batchId: input.batchId,
      productId: input.productId,
      productVariantId: input.productVariantId,
      sourceLineId: input.sourceLineId,
      kind: "receipt",
      delta: qty,
      balanceAfter: after.quantity,
      actorSub: input.actorSub,
      correlationId: input.correlationId,
    },
  });
  return { replayed: false };
}

async function issueStock(client, input) {
  const existing = await client.stockMovement.findUnique({
    where: { sourceLineId_kind: { sourceLineId: input.sourceLineId, kind: "issue" } },
  });
  if (existing) return { replayed: true };

  const qty = dec(input.qty);
  const neg = qty.mul(-1);
  const updated = await client.stockBalance.updateMany({
    where: {
      warehouseId: input.warehouseId,
      batchId: input.batchId,
      quantity: { gte: qty },
    },
    data: { quantity: { increment: neg }, version: { increment: 1 }, updatedAt: new Date() },
  });
  if (updated.count !== 1) {
    throw new Error(
      `stock issue failed for batch ${input.batchId} warehouse ${input.warehouseId} qty=${input.qty}`,
    );
  }
  const after = await client.stockBalance.findUniqueOrThrow({
    where: {
      warehouseId_batchId: {
        warehouseId: input.warehouseId,
        batchId: input.batchId,
      },
    },
  });
  await client.stockMovement.create({
    data: {
      id: randomUUID(),
      warehouseId: input.warehouseId,
      batchId: input.batchId,
      productId: input.productId,
      productVariantId: input.productVariantId,
      sourceLineId: input.sourceLineId,
      kind: "issue",
      delta: neg,
      balanceAfter: after.quantity,
      actorSub: input.actorSub,
      correlationId: input.correlationId,
    },
  });
  return { replayed: false };
}
