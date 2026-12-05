export type TripMode = 'bus' | 'metro' | 'bike' | 'walk';
export const tripModes: Record<TripMode, string> = { bus: '公交车', metro: '地铁', bike: '骑行', walk: '步行' };

type Calculation = { baseline_g_per_km: number; mode_g_per_km: number; points_per_kg: number };

export interface Trip {
  id: number;
  client_trip_id: string;
  mode: TripMode;
  mode_name: string;
  custom_mode_name: string | null;
  origin: string | null;
  destination: string | null;
  distance_km: number;
  saved_kg: number;
  points: number;
  status: 'AWARDED' | 'PENDING';
  source: 'legacy' | 'simulated' | 'imported' | 'partner' | 'manual';
  rule_version: string | null;
  calculation: Calculation | null;
  created_at: string;
}

export interface TripHistory {
  items: Trip[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export interface TripDetail extends Trip {
  verification: {
    distance_m: number;
    saved_g: number;
    points: number;
    posted_points: number | null;
    status: 'MATCHED' | 'PENDING' | 'MISMATCH';
  } | null;
}

export type Preview = Omit<Calculation, 'points_per_kg'> & {
  rule_version: string; saved_kg: number; points: number;
};

export interface WalletData {
  balance: number;
  total_earned: number;
  total_spent: number;
  consistent: boolean;
  transaction_count: number;
  next_before_id: number | null;
  transactions: {
    id: number; kind: string; reference_id: number; delta: number;
    balance_after: number; description: string; created_at: string;
  }[];
}

export interface Product {
  id: number;
  merchant_id: number;
  merchant_name: string | null;
  name: string;
  category: string;
  description: string;
  icon: string;
  cost: number;
  stock: number;
  active: boolean;
}

export interface MerchantSummary {
  id: number;
  display_name: string;
  product_count: number;
}

export type OrderStatus = 'PROCESSING' | 'TO_FULFILL' | 'FULFILLED' | 'REFUNDED';
export interface Redemption {
  id: number;
  product_name: string;
  points: number;
  status: OrderStatus;
  created_at: string;
}
export type RedemptionResult = { redemption: Redemption; balance: number };
export const orderLabels: Record<OrderStatus, string> = {
  PROCESSING: '处理中', TO_FULFILL: '待商户核销', FULFILLED: '已核销', REFUNDED: '已退款',
};

export type SettlementStatus = 'PENDING' | 'SETTLED' | 'CANCELLED';
export const settlementLabels: Record<SettlementStatus, string> = { PENDING: '待结算', SETTLED: '已结算', CANCELLED: '已取消' };
