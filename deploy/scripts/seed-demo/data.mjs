// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Declarative + generated datasets for demo seed.
 * Codes are prefixed DEMO- / SEED- to avoid colliding with ABC fixtures.
 */
import { MIGRATION_IDS, SCALES, pad, uomNameKey, normalizeSearchKey } from "./lib.mjs";

/** Extra UOMs beyond migration defaults (CÁI / KG / L). */
export const EXTRA_UOMS = [
  { code: "THUNG", name: "Thùng", kind: "count" },
  { code: "GOI", name: "Gói", kind: "count" },
  { code: "HOP", name: "Hộp", kind: "count" },
  { code: "CHAI", name: "Chai", kind: "count" },
  { code: "LON", name: "Lon", kind: "count" },
  { code: "BO", name: "Bộ", kind: "count" },
  { code: "TA", name: "Tá", kind: "count" },
  { code: "CUON", name: "Cuộn", kind: "count" },
  { code: "VIEN", name: "Viên", kind: "count" },
  { code: "G", name: "Gram", kind: "mass" },
  { code: "ML", name: "Mililit", kind: "volume" },
  // nameKey must stay unique vs "Tá" (TA) after diacritic strip — use explicit label.
  { code: "TAO", name: "Tao khoi luong", kind: "mass" },
];

/**
 * Category tree: Vietnamese agri-export groups (seafood, fruit, rice, coffee).
 * parentCode null = root. Codes unique under catalog.category.
 */
export const CATEGORY_TREE = [
  { code: "XK", name: "Nông sản xuất khẩu Việt Nam", parentCode: null, sortOrder: 10 },
  { code: "XK-TS", name: "Thủy sản", parentCode: "XK", sortOrder: 11 },
  { code: "XK-RCQ", name: "Rau củ quả & trái cây", parentCode: "XK", sortOrder: 12 },
  { code: "XK-GAO", name: "Gạo xuất khẩu", parentCode: "XK", sortOrder: 13 },
  { code: "XK-CF", name: "Cà phê", parentCode: "XK", sortOrder: 14 },
  { code: "XK-HAT", name: "Hạt & gia vị xuất khẩu", parentCode: "XK", sortOrder: 15 },
];

/** Leaf category codes used to place products. */
const LEAF_CATEGORIES = CATEGORY_TREE.filter(
  (c) => !CATEGORY_TREE.some((x) => x.parentCode === c.code),
).map((c) => c.code);

/**
 * Product name templates per leaf category (export-oriented).
 * Each template expands to numbered SKUs until scale.products is reached.
 */
const PRODUCT_TEMPLATES = {
  "XK-TS": [
    { name: "Tôm thẻ chân trắng đông lạnh", uom: "KG", unitHint: "size 30/40", retail: 285000, purchase: 230000 },
    { name: "Tôm sú đông lạnh", uom: "KG", unitHint: "size 20/30", retail: 420000, purchase: 350000 },
    { name: "Cá tra fillet đông lạnh", uom: "KG", unitHint: "IQF", retail: 95000, purchase: 72000 },
    { name: "Cá basa cắt khúc đông lạnh", uom: "KG", unitHint: "block", retail: 78000, purchase: 58000 },
    { name: "Mực ống làm sạch đông lạnh", uom: "KG", unitHint: "U10", retail: 310000, purchase: 250000 },
    { name: "Cá ngừ đại dương đông lạnh", uom: "KG", unitHint: "loin", retail: 260000, purchase: 210000 },
  ],
  "XK-RCQ": [
    { name: "Sầu riêng Ri6 cấp đông", uom: "KG", unitHint: "cơm sầu", retail: 180000, purchase: 140000 },
    { name: "Sầu riêng Monthong xuất khẩu", uom: "KG", unitHint: "nguyên quả", retail: 95000, purchase: 72000 },
    { name: "Thanh long ruột đỏ", uom: "KG", unitHint: "carton XK", retail: 42000, purchase: 28000 },
    { name: "Thanh long ruột trắng", uom: "KG", unitHint: "carton XK", retail: 35000, purchase: 22000 },
    { name: "Xoài cát Hòa Lộc", uom: "KG", unitHint: "hộp XK", retail: 68000, purchase: 48000 },
    { name: "Xoài tượng chín cây", uom: "KG", unitHint: "carton", retail: 45000, purchase: 30000 },
    { name: "Nhãn lồng Hưng Yên", uom: "KG", unitHint: "túi XK", retail: 55000, purchase: 38000 },
    { name: "Nhãn xuồng cơm vàng", uom: "KG", unitHint: "carton", retail: 48000, purchase: 32000 },
    { name: "Chôm chôm Java", uom: "KG", unitHint: "carton XK", retail: 38000, purchase: 25000 },
    { name: "Vải thiều Thanh Hà", uom: "KG", unitHint: "hộp XK", retail: 72000, purchase: 52000 },
  ],
  "XK-GAO": [
    { name: "Gạo ST25 túi xuất khẩu", uom: "CÁI", unitHint: "5kg", retail: 145000, purchase: 118000 },
    { name: "Gạo ST25 bao jumbo", uom: "CÁI", unitHint: "25kg", retail: 620000, purchase: 510000 },
    { name: "Gạo Jasmine túi XK", uom: "CÁI", unitHint: "5kg", retail: 98000, purchase: 78000 },
    { name: "Gạo Japonica túi XK", uom: "CÁI", unitHint: "5kg", retail: 110000, purchase: 88000 },
    { name: "Gạo Nàng Hoa 9 túi XK", uom: "CÁI", unitHint: "5kg", retail: 125000, purchase: 99000 },
    { name: "Gạo lứt hữu cơ XK", uom: "CÁI", unitHint: "2kg", retail: 86000, purchase: 68000 },
  ],
  "XK-CF": [
    { name: "Cà phê Robusta Đắk Lắk rang xay", uom: "GOI", unitHint: "1kg", retail: 165000, purchase: 128000 },
    { name: "Cà phê Arabica Cầu Đất", uom: "GOI", unitHint: "500g", retail: 210000, purchase: 168000 },
    { name: "Cà phê nhân xanh Robusta", uom: "KG", unitHint: "bao 60kg", retail: 78000, purchase: 62000 },
    { name: "Cà phê hòa tan 3in1 XK", uom: "THUNG", unitHint: "24goi", retail: 285000, purchase: 230000 },
    { name: "Cà phê chồn hộp quà XK", uom: "HOP", unitHint: "250g", retail: 890000, purchase: 720000 },
  ],
  "XK-HAT": [
    { name: "Hạt điều rang muối XK", uom: "GOI", unitHint: "500g", retail: 145000, purchase: 112000 },
    { name: "Hạt điều nhân W320", uom: "KG", unitHint: "carton", retail: 210000, purchase: 168000 },
    { name: "Hồ tiêu đen Đắk Nông", uom: "KG", unitHint: "bao XK", retail: 125000, purchase: 98000 },
    { name: "Quế thanh Quảng Nam XK", uom: "KG", unitHint: "bó", retail: 95000, purchase: 72000 },
  ],
};

/** Map stock UOM code → migration or extra code. RAM falls back to CÁI stock-keeping. */
const STOCK_UOM_FALLBACK = {
  RAM: "CÁI",
  CÁI: "CÁI",
  KG: "KG",
  L: "L",
};

const SUPPLIER_NAMES = [
  ["NCC-MINHPHU", "Công ty CP Thủy sản Minh Phú"],
  ["NCC-VINHHOAN", "Công ty CP Vĩnh Hoàn — cá tra"],
  ["NCC-SAFOCO", "Công ty TNHH Thủy sản Sóc Trăng"],
  ["NCC-MEKONG", "Công ty CP Mekong Agro Export"],
  ["NCC-TIENGANG", "HTX Sầu riêng Tiền Giang"],
  ["NCC-BINHTHUAN", "HTX Thanh long Bình Thuận"],
  ["NCC-DONGTHAP", "HTX Xoài Đồng Tháp"],
  ["NCC-HUNGYEN", "HTX Nhãn lồng Hưng Yên"],
  ["NCC-LOCROI", "Công ty CP Lộc Trời — gạo"],
  ["NCC-TRUNGAN", "Công ty CP Gạo Trung An"],
  ["NCC-ST25", "Doanh nghiệp tư nhân Hồ Quang Trí — ST25"],
  ["NCC-TRUNGNGUYEN", "Công ty CP Cà phê Trung Nguyên"],
  ["NCC-DAKLAK", "HTX Cà phê Đắk Lắk"],
  ["NCC-INTIMEX", "Công ty CP Intimex — cà phê XK"],
  ["NCC-CASHEW", "Công ty CP Hạt điều Bình Phước"],
  ["NCC-PEPPER", "Công ty TNHH Hồ tiêu Đắk Nông"],
  ["NCC-OCEAN", "Công ty TNHH Ocean Seafood Export"],
  ["NCC-GOLDEN", "Công ty CP Golden Farm Fruits"],
  ["NCC-RIVER", "Công ty CP River Delta Seafood"],
  ["NCC-LOTUS", "Công ty CP Lotus Agro Trading"],
  ["NCC-DRAGON", "Công ty TNHH Dragon Fruit Export"],
  ["NCC-FIELD", "Công ty TNHH Field Grain Mill"],
  ["NCC-ORIENT", "Công ty CP Orient Agri Trading"],
  ["NCC-PACIFIC", "Công ty TNHH Pacific Fresh Export"],
  ["NCC-SUNRISE", "Công ty TNHH Sunrise Produce"],
  ["NCC-BAMBOO", "Công ty CP Bamboo Agro"],
  ["NCC-PHOENIX", "Công ty CP Phoenix Coffee"],
  ["NCC-GREEN", "Công ty TNHH Green Orchard XK"],
  ["NCC-BLUE", "Công ty CP Blue Ocean Fishery"],
  ["NCC-WHITE", "Công ty CP White Rice Mill XK"],
  ["NCC-ALPHA", "Công ty TNHH Alpha Cold Chain"],
  ["NCC-BETA", "Công ty CP Beta Spice Export"],
  ["NCC-GAMMA", "Công ty TNHH Gamma Fruit Pack"],
  ["NCC-DELTA", "Công ty CP Delta Pangasius"],
  ["NCC-EPSILON", "Công ty TNHH Epsilon Shrimp"],
  ["NCC-ZETA", "Công ty CP Zeta Cashew"],
  ["NCC-ETA", "Công ty TNHH Eta Pepper"],
  ["NCC-THETA", "Công ty CP Theta Durian"],
  ["NCC-IOTA", "Công ty TNHH Iota Mango"],
  ["NCC-KAPPA", "Công ty CP Kappa Longan"],
];

const CUSTOMER_NAMES = [
  ["KH-EXPORT-CN", "Nhà nhập khẩu nông sản — Trung Quốc"],
  ["KH-EXPORT-JP", "Nhà nhập khẩu thủy sản — Nhật Bản"],
  ["KH-EXPORT-KR", "Nhà nhập khẩu trái cây — Hàn Quốc"],
  ["KH-EXPORT-EU", "Nhà nhập khẩu gạo — EU"],
  ["KH-EXPORT-US", "Nhà nhập khẩu cà phê — Hoa Kỳ"],
  ["KH-EXPORT-AU", "Nhà nhập khẩu thủy sản — Úc"],
  ["KH-EXPORT-SG", "Trading house — Singapore"],
  ["KH-EXPORT-MY", "Nhà nhập khẩu trái cây — Malaysia"],
  ["KH-EXPORT-TH", "Đối tác phân phối — Thái Lan"],
  ["KH-EXPORT-AE", "Nhà nhập khẩu gạo — UAE"],
  ["KH-WHOLE-01", "Tổng kho xuất khẩu Cát Lái"],
  ["KH-WHOLE-02", "Tổng kho lạnh Bình Dương"],
  ["KH-WHOLE-03", "Công ty logistics lạnh miền Tây"],
  ["KH-WHOLE-04", "Đại lý phân phối nông sản Đà Nẵng"],
  ["KH-PROC-01", "Nhà máy chế biến tôm Cà Mau"],
  ["KH-PROC-02", "Nhà máy fillet cá tra An Giang"],
  ["KH-PROC-03", "Xưởng đóng gói trái cây Tiền Giang"],
  ["KH-PROC-04", "Nhà máy rang xay cà phê Buôn Ma Thuột"],
  ["KH-RETAIL-01", "Chuỗi siêu thị nội địa — quầy nông sản"],
  ["KH-RETAIL-02", "Cửa hàng đặc sản xuất khẩu Hà Nội"],
  ["KH-RETAIL-03", "Cửa hàng gạo ST25 cao cấp"],
  ["KH-RETAIL-04", "Specialty coffee — Quận 1"],
  ["KH-HORECA-01", "Nhà hàng hải sản cao cấp"],
  ["KH-HORECA-02", "Khách sạn 5 sao — bếp"],
  ["KH-HORECA-03", "Chuỗi buffet trái cây"],
  ["KH-HORECA-04", "Café specialty Arabica"],
  ["KH-ONLINE-01", "Sàn TMĐT nông sản XK — đơn A"],
  ["KH-ONLINE-02", "Sàn TMĐT nông sản XK — đơn B"],
  ["KH-ONLINE-03", "Đối tác cross-border e-commerce"],
  ["KH-COOP-01", "HTX tiêu thụ nông sản Long An"],
  ["KH-COOP-02", "HTX liên kết xuất khẩu Đồng Tháp"],
  ["KH-FRAN-01", "Franchise cửa hàng đặc sản #12"],
  ["KH-FRAN-02", "Franchise cửa hàng đặc sản #27"],
  ["KH-MARKET-01", "Chợ đầu mối nông sản Thủ Đức"],
  ["KH-MARKET-02", "Chợ đầu mối thủy sản Bình Điền"],
  ["KH-KITCHEN-01", "Bếp trung tâm meal-kit nông sản"],
  ["KH-KITCHEN-02", "Cloud kitchen — hải sản"],
  ["KH-NGO-01", "Tổ chức hỗ trợ nông dân xuất khẩu"],
  ["KH-NGO-02", "Chương trình xúc tiến thương mại XK"],
  ["KH-EVENT-01", "Gian hàng hội chợ Vietfish"],
  ["KH-EVENT-02", "Gian hàng hội chợ Fruit Logistica"],
  ["KH-FACTORY-01", "Kho trung chuyển container lạnh"],
  ["KH-FACTORY-02", "Cảng Cát Lái — kho CFS nông sản"],
  ["KH-APP-01", "Đối tác giao hàng lạnh"],
  ["KH-APP-02", "Nền tảng B2B nông sản"],
  ["KH-VIP-01", "Khách VIP — hợp đồng khung tôm"],
  ["KH-VIP-02", "Khách VIP — hợp đồng khung gạo"],
  ["KH-VIP-03", "Khách VIP — hợp đồng khung cà phê"],
  ["KH-WALKIN-01", "Khách vãng lai — showroom XK"],
  ["KH-WALKIN-02", "Khách vãng lai — kho lạnh"],
];

/** Main warehouse reuses seed-system code WH-{INSTANCE}; extras get suffixes. */
const WAREHOUSE_DEFS = [
  { key: "main", codeSuffix: null, name: "Kho xuất khẩu chính" },
  { key: "cold", codeSuffix: "COLD", name: "Kho lạnh thủy sản / trái cây" },
  { key: "dry", codeSuffix: "DRY", name: "Kho khô gạo / cà phê / hạt" },
];

/**
 * Resolve scale config.
 * @param {string} name
 */
export function resolveScale(name = "medium") {
  const key = String(name || "medium").toLowerCase();
  if (!SCALES[key]) throw new Error(`Unknown scale "${name}". Use small|medium|large`);
  return { name: key, ...SCALES[key] };
}

/**
 * Build full plan for one instance + scale.
 * @param {string} instance
 * @param {{ name: string, products: number, suppliers: number, customers: number, warehouses: number, receipts: number, draftOrders: number, fulfilledOrders: number, batchesPerProduct: number }} scale
 */
export function buildPlan(instance, scale) {
  const prefix = `DEMO-${instance.toUpperCase()}`;

  const uoms = EXTRA_UOMS.map((u) => ({
    ...u,
    nameKey: uomNameKey(u.name),
  }));

  const categories = CATEGORY_TREE.map((c) => ({
    ...c,
    nameNormalized: normalizeSearchKey(c.name),
  }));

  const warehouses = WAREHOUSE_DEFS.slice(0, scale.warehouses).map((w, i) => ({
    key: w.key,
    code: w.codeSuffix
      ? `WH-${instance.toUpperCase()}-${w.codeSuffix}`
      : `WH-${instance.toUpperCase()}`,
    name: `${w.name} (${instance.toUpperCase()})`,
    index: i,
  }));

  const suppliers = SUPPLIER_NAMES.slice(0, scale.suppliers).map(([code, displayName], i) => ({
    code: `${prefix}-${code}`,
    displayName,
    contactPhone: `0283${String(8000000 + i).slice(0, 7)}`,
    contactEmail: `muahang${pad(i + 1)}@demo-nexora.local`,
    note: `NCC demo seed — phase suppliers #${i + 1}`,
  }));

  const customers = CUSTOMER_NAMES.slice(0, scale.customers).map(([code, displayName], i) => ({
    code: `${prefix}-${code}`,
    displayName,
    issuerInstanceId: `urn:nexora:demo-customer:${instance}:${code}`,
    contactEmail: `kh${pad(i + 1)}@demo-nexora.local`,
  }));

  /** @type {Array<{ index: number, sku: string, barcode: string, name: string, categoryCode: string, stockUomCode: string, retail: number, purchase: number, unitHint: string }>} */
  const products = [];
  const leafCycle = LEAF_CATEGORIES.length ? LEAF_CATEGORIES : ["XK-GAO"];
  let seq = 0;
  while (products.length < scale.products) {
    const catCode = leafCycle[seq % leafCycle.length];
    const templates = PRODUCT_TEMPLATES[catCode] || [
      { name: "Sản phẩm demo", uom: "CÁI", unitHint: "1", retail: 10000, purchase: 7000 },
    ];
    const tpl = templates[Math.floor(seq / leafCycle.length) % templates.length];
    const n = products.length + 1;
    const stockUomCode = STOCK_UOM_FALLBACK[tpl.uom] || tpl.uom;
    // Prefer template UOM when it exists in EXTRA_UOMS or migration defaults.
    const preferred = ["CÁI", "KG", "L", ...EXTRA_UOMS.map((u) => u.code)].includes(tpl.uom)
      ? tpl.uom
      : stockUomCode;
    products.push({
      index: n,
      sku: `${prefix}-SKU-${pad(n, 4)}`,
      barcode: `893${String(1000000000 + n * 17).slice(0, 10)}`,
      name: `${tpl.name} ${tpl.unitHint} #${n}`,
      categoryCode: catCode,
      stockUomCode: preferred === "RAM" ? "CÁI" : preferred,
      retail: tpl.retail + (n % 7) * 500,
      purchase: tpl.purchase + (n % 5) * 300,
      unitHint: tpl.unitHint,
    });
    seq += 1;
  }

  return {
    instance,
    scale,
    prefix,
    migration: MIGRATION_IDS,
    uoms,
    categories,
    warehouses,
    suppliers,
    customers,
    products,
    leafCategories: leafCycle,
  };
}
