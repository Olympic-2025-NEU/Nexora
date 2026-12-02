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
 * Category tree: roots then children.
 * parentCode null = root. Codes unique under catalog.category.
 */
export const CATEGORY_TREE = [
  { code: "TP", name: "Thực phẩm", parentCode: null, sortOrder: 10 },
  { code: "TP-GAO", name: "Gạo & ngũ cốc", parentCode: "TP", sortOrder: 11 },
  { code: "TP-MI", name: "Mì & phở khô", parentCode: "TP", sortOrder: 12 },
  { code: "TP-GIAVI", name: "Gia vị & nước chấm", parentCode: "TP", sortOrder: 13 },
  { code: "TP-DOHOP", name: "Đồ hộp & thực phẩm khô", parentCode: "TP", sortOrder: 14 },
  { code: "TP-BANHKEO", name: "Bánh kẹo & snack", parentCode: "TP", sortOrder: 15 },
  { code: "DU", name: "Đồ uống", parentCode: null, sortOrder: 20 },
  { code: "DU-NUOC", name: "Nước uống đóng chai", parentCode: "DU", sortOrder: 21 },
  { code: "DU-TRASUA", name: "Trà & cà phê", parentCode: "DU", sortOrder: 22 },
  { code: "DU-SUA", name: "Sữa & đồ uống từ sữa", parentCode: "DU", sortOrder: 23 },
  { code: "DU-BIA", name: "Bia & nước có ga", parentCode: "DU", sortOrder: 24 },
  { code: "CS", name: "Chăm sóc cá nhân", parentCode: null, sortOrder: 30 },
  { code: "CS-TAM", name: "Tắm & gội", parentCode: "CS", sortOrder: 31 },
  { code: "CS-VESINH", name: "Vệ sinh răng miệng", parentCode: "CS", sortOrder: 32 },
  { code: "CS-GIAY", name: "Giấy & khăn", parentCode: "CS", sortOrder: 33 },
  { code: "GD", name: "Gia dụng", parentCode: null, sortOrder: 40 },
  { code: "GD-VESINH", name: "Vệ sinh nhà cửa", parentCode: "GD", sortOrder: 41 },
  { code: "GD-BEP", name: "Đồ dùng nhà bếp", parentCode: "GD", sortOrder: 42 },
  { code: "GD-LUUTRU", name: "Lưu trữ & bao bì", parentCode: "GD", sortOrder: 43 },
  { code: "VT", name: "Vật tư văn phòng", parentCode: null, sortOrder: 50 },
  { code: "VT-GIAY", name: "Giấy in & sổ", parentCode: "VT", sortOrder: 51 },
  { code: "VT-BUT", name: "Bút & dụng cụ viết", parentCode: "VT", sortOrder: 52 },
  { code: "VT-DUNGCU", name: "Dụng cụ văn phòng", parentCode: "VT", sortOrder: 53 },
  { code: "DC", name: "Điện & công nghệ phụ trợ", parentCode: null, sortOrder: 60 },
  { code: "DC-PIN", name: "Pin & sạc", parentCode: "DC", sortOrder: 61 },
  { code: "DC-DAY", name: "Dây & phụ kiện", parentCode: "DC", sortOrder: 62 },
  { code: "YT", name: "Y tế cơ bản", parentCode: null, sortOrder: 70 },
  { code: "YT-BANG", name: "Băng gạc & sát khuẩn", parentCode: "YT", sortOrder: 71 },
  { code: "YT-KHAN", name: "Khẩu trang & khăn ướt", parentCode: "YT", sortOrder: 72 },
  { code: "NL", name: "Nguyên liệu chế biến", parentCode: null, sortOrder: 80 },
  { code: "NL-BOT", name: "Bột & đường", parentCode: "NL", sortOrder: 81 },
  { code: "NL-DAU", name: "Dầu ăn & mỡ", parentCode: "NL", sortOrder: 82 },
];

/** Leaf category codes used to place products. */
const LEAF_CATEGORIES = CATEGORY_TREE.filter(
  (c) => !CATEGORY_TREE.some((x) => x.parentCode === c.code),
).map((c) => c.code);

/**
 * Product name templates per leaf category.
 * Each template expands to numbered SKUs until scale.products is reached.
 */
const PRODUCT_TEMPLATES = {
  "TP-GAO": [
    { name: "Gạo ST25 túi", uom: "CÁI", unitHint: "5kg", retail: 95000, purchase: 78000 },
    { name: "Gạo Jasmine túi", uom: "CÁI", unitHint: "5kg", retail: 78000, purchase: 64000 },
    { name: "Gạo nếp cái hoa vàng", uom: "CÁI", unitHint: "2kg", retail: 52000, purchase: 42000 },
    { name: "Gạo lứt hữu cơ", uom: "CÁI", unitHint: "1kg", retail: 45000, purchase: 36000 },
  ],
  "TP-MI": [
    { name: "Mì tôm chua cay thùng", uom: "THUNG", unitHint: "30goi", retail: 135000, purchase: 110000 },
    { name: "Phở bò ăn liền gói", uom: "GOI", unitHint: "1goi", retail: 8000, purchase: 5500 },
    { name: "Hủ tiếu Nam Vang gói", uom: "GOI", unitHint: "1goi", retail: 9000, purchase: 6500 },
    { name: "Mì trứng cao cấp", uom: "GOI", unitHint: "400g", retail: 28000, purchase: 21000 },
  ],
  "TP-GIAVI": [
    { name: "Nước mắm nhĩ chai", uom: "CHAI", unitHint: "500ml", retail: 42000, purchase: 32000 },
    { name: "Tương ớt chai", uom: "CHAI", unitHint: "250ml", retail: 18000, purchase: 12000 },
    { name: "Muối iod hộp", uom: "HOP", unitHint: "500g", retail: 9000, purchase: 6000 },
    { name: "Hạt nêm gà gói", uom: "GOI", unitHint: "900g", retail: 55000, purchase: 44000 },
  ],
  "TP-DOHOP": [
    { name: "Cá hộp sốt cà", uom: "HOP", unitHint: "155g", retail: 22000, purchase: 16000 },
    { name: "Thịt heo hầm hộp", uom: "HOP", unitHint: "200g", retail: 35000, purchase: 27000 },
    { name: "Đậu phộng rang muối", uom: "GOI", unitHint: "200g", retail: 25000, purchase: 18000 },
  ],
  "TP-BANHKEO": [
    { name: "Bánh quy bơ hộp", uom: "HOP", unitHint: "200g", retail: 48000, purchase: 36000 },
    { name: "Kẹo mềm trái cây", uom: "GOI", unitHint: "100g", retail: 15000, purchase: 10000 },
    { name: "Snack khoai tây vị BBQ", uom: "GOI", unitHint: "50g", retail: 12000, purchase: 8000 },
  ],
  "DU-NUOC": [
    { name: "Nước khoáng chai", uom: "CHAI", unitHint: "500ml", retail: 6000, purchase: 3500 },
    { name: "Nước tinh khiết thùng", uom: "THUNG", unitHint: "24chai", retail: 78000, purchase: 60000 },
    { name: "Nước trái cây hộp", uom: "HOP", unitHint: "1L", retail: 28000, purchase: 20000 },
  ],
  "DU-TRASUA": [
    { name: "Trà xanh túi lọc hộp", uom: "HOP", unitHint: "25tui", retail: 45000, purchase: 34000 },
    { name: "Cà phê rang xay gói", uom: "GOI", unitHint: "250g", retail: 89000, purchase: 70000 },
    { name: "Cà phê hòa tan hộp", uom: "HOP", unitHint: "16goi", retail: 62000, purchase: 48000 },
  ],
  "DU-SUA": [
    { name: "Sữa tươi tiệt trùng hộp", uom: "HOP", unitHint: "1L", retail: 32000, purchase: 25000 },
    { name: "Sữa chua uống lốc", uom: "BO", unitHint: "4chai", retail: 28000, purchase: 21000 },
    { name: "Sữa đặc có đường lon", uom: "LON", unitHint: "380g", retail: 26000, purchase: 20000 },
  ],
  "DU-BIA": [
    { name: "Nước ngọt có ga lon", uom: "LON", unitHint: "330ml", retail: 10000, purchase: 7000 },
    { name: "Bia lager lon", uom: "LON", unitHint: "330ml", retail: 15000, purchase: 11000 },
    { name: "Nước tăng lực chai", uom: "CHAI", unitHint: "250ml", retail: 12000, purchase: 8500 },
  ],
  "CS-TAM": [
    { name: "Dầu gội thảo dược chai", uom: "CHAI", unitHint: "650ml", retail: 89000, purchase: 68000 },
    { name: "Sữa tắm dưỡng ẩm", uom: "CHAI", unitHint: "500ml", retail: 75000, purchase: 56000 },
    { name: "Xà phòng cục", uom: "CÁI", unitHint: "90g", retail: 12000, purchase: 8000 },
  ],
  "CS-VESINH": [
    { name: "Kem đánh răng tuýp", uom: "CÁI", unitHint: "180g", retail: 35000, purchase: 26000 },
    { name: "Bàn chải đánh răng", uom: "CÁI", unitHint: "1cai", retail: 22000, purchase: 14000 },
    { name: "Nước súc miệng chai", uom: "CHAI", unitHint: "500ml", retail: 68000, purchase: 52000 },
  ],
  "CS-GIAY": [
    { name: "Giấy vệ sinh cuộn", uom: "CUON", unitHint: "1cuon", retail: 14000, purchase: 9000 },
    { name: "Khăn giấy rút hộp", uom: "HOP", unitHint: "180to", retail: 32000, purchase: 24000 },
  ],
  "GD-VESINH": [
    { name: "Nước lau sàn can", uom: "CHAI", unitHint: "1L", retail: 48000, purchase: 36000 },
    { name: "Nước rửa chén chai", uom: "CHAI", unitHint: "750ml", retail: 42000, purchase: 30000 },
    { name: "Bột giặt túi", uom: "GOI", unitHint: "2.5kg", retail: 95000, purchase: 76000 },
  ],
  "GD-BEP": [
    { name: "Màng bọc thực phẩm cuộn", uom: "CUON", unitHint: "30m", retail: 28000, purchase: 18000 },
    { name: "Túi đựng thực phẩm hộp", uom: "HOP", unitHint: "100tui", retail: 35000, purchase: 24000 },
    { name: "Khăn lau bếp cuộn", uom: "CUON", unitHint: "50to", retail: 25000, purchase: 16000 },
  ],
  "GD-LUUTRU": [
    { name: "Hộp nhựa đựng thực phẩm", uom: "CÁI", unitHint: "1L", retail: 45000, purchase: 30000 },
    { name: "Thùng carton lưu trữ", uom: "CÁI", unitHint: "L", retail: 38000, purchase: 25000 },
  ],
  "VT-GIAY": [
    { name: "Giấy A4 định lượng 70", uom: "RAM", unitHint: "500to", retail: 78000, purchase: 62000 },
    { name: "Sổ tay bìa cứng", uom: "CÁI", unitHint: "A5", retail: 35000, purchase: 22000 },
  ],
  "VT-BUT": [
    { name: "Bút bi xanh hộp", uom: "HOP", unitHint: "20cay", retail: 45000, purchase: 32000 },
    { name: "Bút chì gỗ hộp", uom: "HOP", unitHint: "12cay", retail: 28000, purchase: 18000 },
    { name: "Bút dạ quang", uom: "CÁI", unitHint: "1cay", retail: 12000, purchase: 7000 },
  ],
  "VT-DUNGCU": [
    { name: "Kẹp giấy hộp", uom: "HOP", unitHint: "100cai", retail: 18000, purchase: 11000 },
    { name: "Băng keo trong cuộn", uom: "CUON", unitHint: "48mm", retail: 15000, purchase: 9000 },
  ],
  "DC-PIN": [
    { name: "Pin AA alkaline vỉ", uom: "HOP", unitHint: "4vien", retail: 42000, purchase: 30000 },
    { name: "Pin AAA alkaline vỉ", uom: "HOP", unitHint: "4vien", retail: 38000, purchase: 27000 },
    { name: "Sạc dự phòng 10000mAh", uom: "CÁI", unitHint: "1cai", retail: 320000, purchase: 240000 },
  ],
  "DC-DAY": [
    { name: "Cáp USB-C 1m", uom: "CÁI", unitHint: "1cai", retail: 89000, purchase: 55000 },
    { name: "Tai nghe có dây", uom: "CÁI", unitHint: "1cai", retail: 120000, purchase: 80000 },
  ],
  "YT-BANG": [
    { name: "Băng cá nhân hộp", uom: "HOP", unitHint: "100mieng", retail: 35000, purchase: 24000 },
    { name: "Cồn 70 độ chai", uom: "CHAI", unitHint: "500ml", retail: 28000, purchase: 18000 },
    { name: "Gạc vô trùng gói", uom: "GOI", unitHint: "10mieng", retail: 22000, purchase: 14000 },
  ],
  "YT-KHAN": [
    { name: "Khẩu trang y tế hộp", uom: "HOP", unitHint: "50cai", retail: 45000, purchase: 32000 },
    { name: "Khăn ướt sát khuẩn", uom: "HOP", unitHint: "50to", retail: 38000, purchase: 26000 },
  ],
  "NL-BOT": [
    { name: "Đường cát trắng túi", uom: "CÁI", unitHint: "1kg", retail: 28000, purchase: 22000 },
    { name: "Bột mì đa dụng", uom: "CÁI", unitHint: "1kg", retail: 32000, purchase: 25000 },
    { name: "Bột năng gói", uom: "GOI", unitHint: "400g", retail: 22000, purchase: 16000 },
  ],
  "NL-DAU": [
    { name: "Dầu ăn đậu nành chai", uom: "CHAI", unitHint: "1L", retail: 52000, purchase: 42000 },
    { name: "Dầu olive chai", uom: "CHAI", unitHint: "250ml", retail: 98000, purchase: 78000 },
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
  ["NCC-TANHUNG", "Công ty TNHH Tân Hưng"],
  ["NCC-MINHPHAT", "Công ty CP Minh Phát"],
  ["NCC-HOAPHAT", "Công ty TNHH Hòa Phát Food"],
  ["NCC-SAIGON", "Công ty TNHH TM Sài Gòn Mart"],
  ["NCC-MEKONG", "Công ty CP Mekong Agro"],
  ["NCC-DALAT", "HTX Nông sản Đà Lạt"],
  ["NCC-VINA", "Công ty TNHH Vina Fresh"],
  ["NCC-ORIENT", "Công ty CP Orient Trading"],
  ["NCC-PACIFIC", "Công ty TNHH Pacific Supply"],
  ["NCC-GOLDEN", "Công ty CP Golden Farm"],
  ["NCC-SUNRISE", "Công ty TNHH Sunrise Foods"],
  ["NCC-RIVER", "Công ty CP River Delta"],
  ["NCC-BAMBOO", "Công ty TNHH Bamboo Retail"],
  ["NCC-LOTUS", "Công ty CP Lotus Ingredients"],
  ["NCC-DRAGON", "Công ty TNHH Dragon Pack"],
  ["NCC-PHOENIX", "Công ty CP Phoenix Beverages"],
  ["NCC-STAR", "Công ty TNHH Star Hygiene"],
  ["NCC-MOON", "Công ty CP Moon Stationery"],
  ["NCC-OCEAN", "Công ty TNHH Ocean Seafood"],
  ["NCC-FOREST", "Công ty CP Forest Paper"],
  ["NCC-FIELD", "Công ty TNHH Field Grain"],
  ["NCC-CITY", "Công ty CP City Wholesale"],
  ["NCC-GREEN", "Công ty TNHH Green Clean"],
  ["NCC-BLUE", "Công ty CP Blue Bottle"],
  ["NCC-RED", "Công ty TNHH Red Chili Sauce"],
  ["NCC-WHITE", "Công ty CP White Rice Mill"],
  ["NCC-ALPHA", "Công ty TNHH Alpha Logistics"],
  ["NCC-BETA", "Công ty CP Beta Ingredients"],
  ["NCC-GAMMA", "Công ty TNHH Gamma Care"],
  ["NCC-DELTA", "Công ty CP Delta Tools"],
  ["NCC-EPSILON", "Công ty TNHH Epsilon Tech"],
  ["NCC-ZETA", "Công ty CP Zeta Office"],
  ["NCC-ETA", "Công ty TNHH Eta Pharma"],
  ["NCC-THETA", "Công ty CP Theta Dairy"],
  ["NCC-IOTA", "Công ty TNHH Iota Spices"],
  ["NCC-KAPPA", "Công ty CP Kappa Noodles"],
  ["NCC-LAMBDA", "Công ty TNHH Lambda Oil"],
  ["NCC-MU", "Công ty CP Mu Snack"],
  ["NCC-NU", "Công ty TNHH Nu Soap"],
  ["NCC-XI", "Công ty CP Xi Battery"],
];

const CUSTOMER_NAMES = [
  ["KH-RETAIL-01", "Cửa hàng tiện lợi Quận 1"],
  ["KH-RETAIL-02", "Siêu thị mini Bình Thạnh"],
  ["KH-RETAIL-03", "Tạp hóa Chị Lan — Gò Vấp"],
  ["KH-RETAIL-04", "Cửa hàng Mother & Baby"],
  ["KH-HORECA-01", "Nhà hàng Phở 24"],
  ["KH-HORECA-02", "Quán cà phê The Local"],
  ["KH-HORECA-03", "Bếp ăn công nghiệp ABC"],
  ["KH-HORECA-04", "Khách sạn Riverside"],
  ["KH-CORP-01", "Văn phòng Công ty SoftDev"],
  ["KH-CORP-02", "Trường mầm non Ánh Dương"],
  ["KH-CORP-03", "Bệnh viện Đa khoa An Bình"],
  ["KH-CORP-04", "Khu công nghiệp Tân Thuận — canteen"],
  ["KH-ONLINE-01", "Khách Shopee — Nguyễn Văn A"],
  ["KH-ONLINE-02", "Khách TikTok Shop — Trần Thị B"],
  ["KH-ONLINE-03", "Khách Lazada — Lê Văn C"],
  ["KH-WHOLE-01", "Đại lý cấp 2 Thủ Đức"],
  ["KH-WHOLE-02", "Đại lý cấp 2 Biên Hòa"],
  ["KH-WHOLE-03", "Tổng kho phân phối miền Tây"],
  ["KH-WHOLE-04", "Công ty phân phối Đông Nam"],
  ["KH-WALKIN-01", "Khách vãng lai — quầy 1"],
  ["KH-WALKIN-02", "Khách vãng lai — quầy 2"],
  ["KH-CAFE-01", "Chuỗi trà sữa Bubble Tea"],
  ["KH-CAFE-02", "Tiệm bánh ngọt Morning"],
  ["KH-SCHOOL-01", "Trường THCS Lê Quý Đôn"],
  ["KH-SCHOOL-02", "Trường ĐH Kinh tế — căng tin"],
  ["KH-CLINIC-01", "Phòng khám Đa khoa An Khang"],
  ["KH-GYM-01", "Phòng gym FitLife"],
  ["KH-SPA-01", "Spa & Wellness Harmony"],
  ["KH-HOTEL-01", "Homestay District 3"],
  ["KH-HOTEL-02", "Nhà nghỉ Thanh Bình"],
  ["KH-EXPORT-01", "Đối tác xuất khẩu nội địa"],
  ["KH-EXPORT-02", "Công ty xuất khẩu nông sản"],
  ["KH-FRAN-01", "Franchise cửa hàng tiện ích #12"],
  ["KH-FRAN-02", "Franchise cửa hàng tiện ích #27"],
  ["KH-MARKET-01", "Chợ truyền thống Tân Định — sạp 45"],
  ["KH-MARKET-02", "Chợ đêm Bến Thành — gian hàng 8"],
  ["KH-KITCHEN-01", "Bếp trung tâm meal-kit"],
  ["KH-KITCHEN-02", "Cloud kitchen District 7"],
  ["KH-NGO-01", "Tổ chức từ thiện Food Bank"],
  ["KH-NGO-02", "Nhóm thiện nguyện ấm bụng"],
  ["KH-EVENT-01", "Công ty tổ chức sự kiện Bright"],
  ["KH-EVENT-02", "Nhà hát lớn — bộ phận hậu cần"],
  ["KH-FACTORY-01", "Nhà máy may xuất khẩu — bếp"],
  ["KH-FACTORY-02", "Xưởng lắp ráp điện tử — căng tin"],
  ["KH-COOP-01", "HTX tiêu dùng Quận 5"],
  ["KH-COOP-02", "HTX nông thôn mới Long An"],
  ["KH-APP-01", "Đối tác giao hàng nhanh"],
  ["KH-APP-02", "Đối tác siêu thị online"],
  ["KH-VIP-01", "Khách VIP — hội viên bạc"],
  ["KH-VIP-02", "Khách VIP — hội viên vàng"],
  ["KH-VIP-03", "Khách VIP — hội viên bạch kim"],
];

/** Main warehouse reuses seed-system code WH-{INSTANCE}; extras get suffixes. */
const WAREHOUSE_DEFS = [
  { key: "main", codeSuffix: null, name: "Kho chính" },
  { key: "cold", codeSuffix: "COLD", name: "Kho mát / đồ uống" },
  { key: "dry", codeSuffix: "DRY", name: "Kho khô / vật tư" },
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
  const leafCycle = LEAF_CATEGORIES.length ? LEAF_CATEGORIES : ["TP-GAO"];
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
