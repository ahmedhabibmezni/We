import type { Request } from 'express';

export type UserRole = 'member' | 'admin' | 'bank_agent';

export interface User {
  id: string;
  phone: string;
  full_name: string | null;
  cin: string | null;
  ehouwiya_id: string | null;
  ehouwiya_verified: boolean;
  role: UserRole;
  reliability_score: number;
  total_cycles_completed: number;
  total_cycles_defaulted: number;
  profile_picture_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Wallet {
  id: string;
  user_id: string;
  balance: number;
  frozen_balance: number;
  total_deposited: number;
  total_withdrawn: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type TontineStatus = 'recruiting' | 'active' | 'completed' | 'cancelled' | 'suspended';

export interface Tontine {
  id: string;
  name: string;
  description: string | null;
  creator_id: string;
  amount_per_cycle: number;
  total_members: number;
  current_members: number;
  cycle_duration_days: number;
  start_date: string | null;
  end_date: string | null;
  current_cycle: number;
  status: TontineStatus;
  ai_optimized: boolean;
  late_fee_percent: number;
  mutual_fund_percent: number;
  is_sharia_compliant: boolean;
  created_at: string;
  updated_at: string;
}

export type TontineMemberStatus = 'active' | 'defaulted' | 'completed' | 'at_risk';

export interface TontineMember {
  id: string;
  tontine_id: string;
  user_id: string;
  pass_order: number | null;
  ai_suggested_order: number | null;
  desired_pass_month: number | null;
  urgency_level: number;
  status: TontineMemberStatus;
  joined_at: string;
  contract_signed: boolean;
  contract_url: string | null;
  contract_signed_at: string | null;
}

export type TontineCycleStatus = 'pending' | 'in_progress' | 'completed' | 'defaulted';

export interface TontineCycle {
  id: string;
  tontine_id: string;
  cycle_number: number;
  recipient_user_id: string | null;
  scheduled_date: string;
  completed_at: string | null;
  total_collected: number;
  total_paid_out: number;
  status: TontineCycleStatus;
}

export type PaymentScheduleStatus = 'pending' | 'paid' | 'late' | 'defaulted';

export interface PaymentSchedule {
  id: string;
  tontine_id: string;
  tontine_member_id: string;
  cycle_number: number;
  due_date: string;
  amount_due: number;
  amount_paid: number;
  paid_at: string | null;
  status: PaymentScheduleStatus;
  late_fee_applied: number;
}

export type TransactionType =
  | 'topup_d17'
  | 'topup_bank'
  | 'topup_cash'
  | 'tontine_contribution'
  | 'tontine_payout'
  | 'late_fee'
  | 'mutual_fund'
  | 'withdrawal';

export type TransactionDirection = 'credit' | 'debit';

export type TransactionStatus = 'pending' | 'completed' | 'failed';

export interface Transaction {
  id: string;
  wallet_id: string;
  tontine_id: string | null;
  type: TransactionType;
  amount: number;
  direction: TransactionDirection;
  balance_before: number | null;
  balance_after: number | null;
  reference: string | null;
  description: string | null;
  status: TransactionStatus;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface Contract {
  id: string;
  tontine_id: string;
  member_id: string;
  tontine_member_id: string;
  contract_version: string;
  pdf_url: string | null;
  ehouwiya_signature_token: string | null;
  signed_at: string | null;
  expires_at: string | null;
  is_valid: boolean;
  contract_hash: string | null;
  created_at: string;
}

export interface AiScore {
  id: string;
  user_id: string;
  score: number;
  score_components: Record<string, number> | null;
  model_version: string | null;
  calculated_at: string;
}

export interface Notification {
  id: string;
  user_id: string;
  type: string;
  title: string | null;
  body: string | null;
  data: Record<string, unknown> | null;
  is_read: boolean;
  created_at: string;
}

export type WalletActivityEventType =
  | 'credit'
  | 'debit'
  | 'freeze'
  | 'unfreeze'
  | 'topup_d17'
  | 'topup_bank'
  | 'topup_mock'
  | 'withdrawal'
  | 'tontine_contribution'
  | 'tontine_payout'
  | 'late_fee';

export interface UserWalletActivity {
  id: string;
  user_id: string;
  wallet_id: string;
  event_type: WalletActivityEventType;
  amount: number;
  balance_after: number | null;
  frozen_after: number | null;
  reference: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface WalletBalance {
  wallet_id: string;
  user_id: string;
  balance: number;
  frozen_balance: number;
  available: number;
  total_deposited: number;
  total_withdrawn: number;
  is_active: boolean;
  updated_at: string;
}

export interface OtpRecord {
  id: string;
  phone: string;
  code_hash: string;
  expires_at: string;
  attempts: number;
  consumed_at: string | null;
  created_at: string;
}

export interface AuthSession {
  id: string;
  user_id: string;
  refresh_token_hash: string;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
}

export interface JWTPayload {
  userId: string;
  role: UserRole;
  phone: string;
  iat?: number;
  exp?: number;
}

export interface RefreshTokenPayload {
  userId: string;
  jti: string;
  iat?: number;
  exp?: number;
}

export interface AuthenticatedRequest extends Request {
  user?: JWTPayload;
}
