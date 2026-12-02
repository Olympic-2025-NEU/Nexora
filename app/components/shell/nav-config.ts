// SPDX-License-Identifier: AGPL-3.0-only

/** Job-role codes from membership (business roles / policy.ts). */
export type AppRole =
  | "administrator"
  | "warehouse_staff"
  | "warehouse_manager"
  | "cashier"
  | "auditor"
  | string;

const OPS_READ: AppRole[] = [
  "administrator",
  "warehouse_staff",
  "warehouse_manager",
  "cashier",
  "auditor",
];

const WAREHOUSE: AppRole[] = [
  "administrator",
  "warehouse_staff",
  "warehouse_manager",
  "auditor",
];

const MANAGERS: AppRole[] = [
  "administrator",
  "warehouse_manager",
];

const CASHIERS: AppRole[] = [
  "administrator",
  "cashier",
];

export type NavLeaf = {
  href: string;
  labelKey: string;
  roles: AppRole[] | "*";
  descriptionKey?: string;
};

export type NavIcon =
  | "dashboard"
  | "products"
  | "warehouse"
  | "orders"
  | "trace"
  | "reports"
  | "assistant"
  | "settings";

export type NavGroup = {
  id: string;
  labelKey: string;
  href?: string;
  roles: AppRole[] | "*";
  icon: NavIcon;
  children?: NavLeaf[];
  flyoutTitleKey?: string;
};

export const APP_NAV: NavGroup[] = [
  {
    id: "dashboard",
    labelKey: "nav.dashboard",
    href: "/dashboard",
    roles: "*",
    icon: "dashboard",
  },
  {
    id: "orders",
    labelKey: "nav.orders",
    roles: OPS_READ,
    icon: "orders",
    flyoutTitleKey: "nav.flyoutOrders",
    children: [
      {
        href: "/pos",
        labelKey: "nav.pos",
        roles: CASHIERS,
        descriptionKey: "nav.descPos",
      },
      {
        href: "/orders",
        labelKey: "nav.sales",
        roles: [...CASHIERS, "auditor", "warehouse_manager"],
        descriptionKey: "nav.descSales",
      },
      {
        href: "/trading/partner-outbound",
        labelKey: "nav.partnerOutbound",
        roles: WAREHOUSE,
        descriptionKey: "nav.descPartnerOutbound",
      },
      {
        href: "/trading/approvals",
        labelKey: "nav.approvals",
        roles: MANAGERS,
        descriptionKey: "nav.descApprovals",
      },
    ],
  },
  {
    id: "products",
    labelKey: "nav.products",
    roles: OPS_READ,
    icon: "products",
    flyoutTitleKey: "nav.flyoutProducts",
    children: [
      {
        href: "/products",
        labelKey: "nav.products",
        roles: OPS_READ,
        descriptionKey: "nav.descProducts",
      },
      {
        href: "/categories",
        labelKey: "nav.categories",
        roles: OPS_READ,
        descriptionKey: "nav.descCategories",
      },
      {
        href: "/uom",
        labelKey: "nav.uom",
        roles: OPS_READ,
        descriptionKey: "nav.descUom",
      },
      {
        href: "/pricing",
        labelKey: "nav.pricing",
        roles: OPS_READ,
        descriptionKey: "nav.descPricing",
      },
      {
        href: "/batches",
        labelKey: "nav.batches",
        roles: OPS_READ,
        descriptionKey: "nav.descBatches",
      },
    ],
  },
  {
    id: "warehouse",
    labelKey: "nav.warehouses",
    roles: OPS_READ,
    icon: "warehouse",
    flyoutTitleKey: "nav.flyoutWarehouse",
    children: [
      {
        href: "/inventory/warehouses",
        labelKey: "nav.warehouses",
        roles: OPS_READ,
        descriptionKey: "nav.descWarehouses",
      },
      {
        href: "/inventory/balances",
        labelKey: "nav.inventory",
        roles: OPS_READ,
        descriptionKey: "nav.descInventory",
      },
      {
        href: "/trading/inbound",
        labelKey: "nav.receivings",
        roles: WAREHOUSE,
        descriptionKey: "nav.descReceivings",
      },
      {
        href: "/trading/stocktakes",
        labelKey: "nav.stocktakes",
        roles: WAREHOUSE,
        descriptionKey: "nav.descStocktakes",
      },
      {
        href: "/trading/history",
        labelKey: "nav.history",
        roles: OPS_READ,
        descriptionKey: "nav.descHistory",
      },
    ],
  },
  {
    id: "traceability",
    labelKey: "nav.traceGroup",
    roles: "*",
    icon: "trace",
    flyoutTitleKey: "nav.flyoutTrace",
    children: [
      {
        href: "/trace",
        labelKey: "nav.trace",
        roles: OPS_READ,
        descriptionKey: "nav.descTrace",
      },
      {
        href: "/trace/incidents",
        labelKey: "nav.traceIncidents",
        roles: MANAGERS,
        descriptionKey: "nav.descTraceIncidents",
      },
      {
        href: "/partners",
        labelKey: "nav.partners",
        roles: "*",
        descriptionKey: "nav.descPartners",
      },
      {
        href: "/trading/suppliers",
        labelKey: "nav.suppliers",
        roles: WAREHOUSE,
        descriptionKey: "nav.descSuppliers",
      },
    ],
  },
  {
    id: "settings",
    labelKey: "nav.settings",
    roles: OPS_READ,
    icon: "settings",
    flyoutTitleKey: "nav.flyoutSettings",
    children: [
      {
        href: "/admin/organization",
        labelKey: "nav.organization",
        roles: OPS_READ,
        descriptionKey: "nav.descOrganization",
      },
      {
        href: "/admin/members",
        labelKey: "nav.members",
        roles: ["administrator"],
        descriptionKey: "nav.descMembers",
      },
    ],
  },
];

export type NavItem = NavLeaf;

export const ADMIN_NAV: NavItem[] = [
  {
    href: "/admin/organization",
    labelKey: "nav.organization",
    roles: OPS_READ,
  },
  {
    href: "/admin/members",
    labelKey: "nav.members",
    roles: ["administrator"],
  },
  {
    href: "/partners",
    labelKey: "nav.partners",
    roles: "*",
  },
];

export function roleAllowed(roles: AppRole[] | "*", userRoles: string[]): boolean {
  if (roles === "*") return true;
  const set = new Set(userRoles.map((r) => r.toLowerCase()));
  return roles.some((r) => set.has(String(r).toLowerCase()));
}

export function filterNavByRoles(groups: NavGroup[], roles: string[]): NavGroup[] {
  return groups
    .filter((g) => roleAllowed(g.roles, roles))
    .map((g) => {
      if (!g.children?.length) return g;
      const children = g.children.filter((c) => roleAllowed(c.roles, roles));
      return { ...g, children };
    })
    .filter((g) => g.href || (g.children && g.children.length > 0));
}

export function flattenNav(groups: NavGroup[]): NavItem[] {
  const out: NavItem[] = [];
  for (const g of groups) {
    if (g.href && !g.children?.length) {
      out.push({ href: g.href, labelKey: g.labelKey, roles: g.roles });
    }
    if (g.children) out.push(...g.children);
  }
  return out;
}

export function filterFlatNavByRoles(items: NavItem[], roles: string[]): NavItem[] {
  return items.filter((item) => roleAllowed(item.roles, roles));
}

export function isAdministrator(roles: string[]): boolean {
  return roles.some((r) => r.toLowerCase() === "administrator");
}

export function primaryRole(roles: string[]): string {
  const order = [
    "administrator",
    "warehouse_manager",
    "warehouse_staff",
    "cashier",
    "auditor",
  ];
  const lower = roles.map((r) => r.toLowerCase());
  for (const r of order) {
    if (lower.includes(r)) return r;
  }
  return roles[0] ?? "auditor";
}

export function isPathActive(pathname: string, href: string): boolean {
  const base = href.split("#")[0] ?? href;
  if (!base) return false;
  return pathname === base || pathname.startsWith(`${base}/`);
}

export function groupIsActive(pathname: string, group: NavGroup): boolean {
  if (group.href && isPathActive(pathname, group.href)) return true;
  return Boolean(group.children?.some((c) => isPathActive(pathname, c.href)));
}
