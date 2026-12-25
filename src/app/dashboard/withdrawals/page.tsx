'use client';

import React, { useState, useEffect } from 'react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import {
  fetchOrganizerBankAccounts,
  createOrganizerBankAccount,
  updateOrganizerBankAccount,
  deleteOrganizerBankAccount,
  setPrimaryOrganizerBankAccount,
  fetchOrganizerWithdrawals,
  fetchOwnerWithdrawals,
  approveOwnerWithdrawal,
  completeOwnerWithdrawal,
  rejectOwnerWithdrawal,
  fetchOwnerPendingSettlements,
  confirmOwnerSettlement,
  getStoredUser,
  createWithdrawalRequest,
  fetchWithdrawalDetail,
  fetchDashboardData,
  ApiBankAccount,
  ApiOwnerWithdrawalSummary,
  ApiPaymentMethodBreakdown,
  ApiPendingSettlementBatch,
  ApiPendingSettlementResponse,
  ApiWithdrawal,
  ApiWithdrawalBalance,
  getPhotoUrl,
} from '@/lib/api';
import { getUserRole, ROLES } from '@/lib/roles';
import { Skeleton } from '@/components/ui/Skeleton';
import { toast } from '@/components/ui/sonner';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  CreditCard,
  Building2,
  DollarSign,
  Plus,
  CheckCircle2,
  Clock,
  XCircle,
  AlertCircle,
  Sparkles,
  RefreshCw,
  Star,
  Trash2,
  Pencil,
  ArrowUpRight,
  ExternalLink,
  ShieldCheck,
  FileText,
  Loader2,
  X,
  Send,
  HelpCircle,
  Download,
  Eye,
  Wallet,
  Landmark,
  Upload,
  Image as ImageIcon,
  MoreVertical,
  Receipt,
  ChevronLeft,
  ChevronRight,
  Lock,
  Ticket,
  Percent,
} from 'lucide-react';

const COMMON_BANKS = [
  'Bank BCA',
  'Bank BTN',
  'Bank Mandiri',
  'Bank BNI',
  'Bank BRI',
  'Bank Syariah Indonesia (BSI)',
  'Bank CIMB Niaga',
  'Bank Permata',
  'Bank Danamon',
  'Bank Jago',
  'Bank SeaBank',
];

const isPdfFile = (urlOrPath?: string | null, file?: File | null): boolean => {
  if (file && (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))) {
    return true;
  }
  if (!urlOrPath) return false;
  const clean = urlOrPath.split('?')[0].toLowerCase();
  return clean.endsWith('.pdf') || clean.includes('.pdf');
};

const TAX_PERCENT_DEFAULT = 5;

const resolveWithdrawalBreakdown = (item: ApiWithdrawal) => {
  const total = Number(item.net_amount ?? item.amount ?? 0);
  const rawTicketSales = Number(item.ticket_sales_amount ?? 0);
  const rawTax = Number(item.tax_amount ?? 0);

  if (rawTicketSales <= 0 && rawTax <= 0 && total > 0) {
    return {
      ticketSalesAmount: total,
      taxAmount: 0,
      type: 'TICKET_SALES' as const,
    };
  }

  const type =
    item.withdrawal_type ||
    (rawTicketSales > 0 && rawTax > 0
      ? ('COMBINED' as const)
      : rawTax > 0
        ? ('TAX' as const)
        : ('TICKET_SALES' as const));

  return {
    ticketSalesAmount: rawTicketSales,
    taxAmount: rawTax,
    type,
  };
};

export default function WithdrawalManagementPage() {
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Stats / Balance
  const [availableBalance, setAvailableBalance] = useState<number>(0);
  const [balanceSummary, setBalanceSummary] = useState<ApiWithdrawalBalance | null>(null);
  const [ownerSummary, setOwnerSummary] = useState<ApiOwnerWithdrawalSummary | null>(null);
  const [bankAccounts, setBankAccounts] = useState<ApiBankAccount[]>([]);
  const [withdrawals, setWithdrawals] = useState<ApiWithdrawal[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [perPage, setPerPage] = useState<number>(10);
  const [withdrawalMeta, setWithdrawalMeta] = useState<{
    current_page: number;
    last_page: number;
    total: number;
  }>({ current_page: 1, last_page: 1, total: 0 });

  // Modal States
  const [isBankModalOpen, setIsBankModalOpen] = useState(false);
  const [editingBankAccount, setEditingBankAccount] = useState<ApiBankAccount | null>(null);
  const [isSubmittingBank, setIsSubmittingBank] = useState(false);

  // Bank Form State
  const [bankName, setBankName] = useState('Bank BCA');
  const [customBankName, setCustomBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountHolderName, setAccountHolderName] = useState('');
  const [isPrimary, setIsPrimary] = useState(false);
  const [bankFormError, setBankFormError] = useState<string | null>(null);

  // Delete Bank Confirmation Modal
  const [deletingBankTarget, setDeletingBankTarget] = useState<ApiBankAccount | null>(null);
  const [isDeletingBank, setIsDeletingBank] = useState(false);

  // Withdrawal Request Modal State
  const [isWithdrawModalOpen, setIsWithdrawModalOpen] = useState(false);
  const [selectedBankId, setSelectedBankId] = useState<string>('');
  const [ticketSalesAmountRaw, setTicketSalesAmountRaw] = useState<number>(0);
  const [ticketSalesAmountDisplay, setTicketSalesAmountDisplay] = useState<string>('');
  const [taxAmountRaw, setTaxAmountRaw] = useState<number>(0);
  const [taxAmountDisplay, setTaxAmountDisplay] = useState<string>('');
  const [isSubmittingWithdrawal, setIsSubmittingWithdrawal] = useState(false);
  const [withdrawalFormError, setWithdrawalFormError] = useState<string | null>(null);

  // Withdrawal Detail Modal State
  const [selectedWithdrawalDetail, setSelectedWithdrawalDetail] = useState<ApiWithdrawal | null>(null);
  const [selectedProofWithdrawal, setSelectedProofWithdrawal] = useState<ApiWithdrawal | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);

  const [isOwnerActionModalOpen, setIsOwnerActionModalOpen] = useState(false);
  const [selectedOwnerWithdrawal, setSelectedOwnerWithdrawal] = useState<ApiWithdrawal | null>(null);
  const [proofOfTransferUrl, setProofOfTransferUrl] = useState('');
  const [proofOfTransferFile, setProofOfTransferFile] = useState<File | null>(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [rejectionReasonInput, setRejectionReasonInput] = useState('');
  const [isSubmittingOwnerAction, setIsSubmittingOwnerAction] = useState(false);
  const [ownerActionError, setOwnerActionError] = useState<string | null>(null);

  // Owner Settlement Confirmation State (DOKU -> ATM)
  const [pendingSettlements, setPendingSettlements] = useState<ApiPendingSettlementResponse>({
    batches: [],
    totals: {
      orders_count: 0,
      tickets_count: 0,
      ticket_sales: 0,
      local_tax: 0,
      platform_fee: 0,
      eo_total: 0,
      gross_total: 0,
    },
  });
  const [confirmingSettlementTarget, setConfirmingSettlementTarget] = useState<{
    mode: 'batch' | 'all';
    batch?: ApiPendingSettlementBatch;
  } | null>(null);
  const [settlementNoteInput, setSettlementNoteInput] = useState('');
  const [isConfirmingSettlement, setIsConfirmingSettlement] = useState(false);
  const [settlementError, setSettlementError] = useState<string | null>(null);

  const handleProofFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 10 * 1024 * 1024) {
        toast.error('Ukuran file maksimal 10MB');
        return;
      }
      setProofOfTransferFile(file);
      const objectUrl = URL.createObjectURL(file);
      setProofPreviewUrl(objectUrl);
    }
  };

  const handleRemoveProofFile = () => {
    setProofOfTransferFile(null);
    setProofPreviewUrl(null);
    setProofOfTransferUrl('');
  };

  // User Role Detection (100% Dinamis berdasarkan data role dari database/API)
  const currentUser = React.useMemo(() => getStoredUser(), []);
  const isOwnerRole = React.useMemo(() => {
    // 1. Pengecekan via role helper sentral aplikasi
    if (getUserRole(currentUser) === ROLES.OWNER) {
      return true;
    }

    // 2. Pengecekan atribut role langsung (case-insensitive)
    const rawRole = (currentUser?.role || '').toUpperCase();
    if (rawRole === 'OWNER' || rawRole === 'SUPERADMIN' || rawRole === 'ADMIN_PLATFORM') {
      return true;
    }

    // 3. Pengecekan relasi array roles (Spatie Permission / multi-role)
    if (currentUser?.roles && Array.isArray(currentUser.roles)) {
      return currentUser.roles.some((r: any) => {
        const name = (r?.name || '').toUpperCase();
        return name === 'OWNER' || name === 'SUPERADMIN' || name === 'ADMIN_PLATFORM';
      });
    }

    return false;
  }, [currentUser]);

  const loadData = async () => {
    setIsLoading(true);
    try {
      // 1. Fetch Dashboard Stats for Owner gross GMV or EO fallback balance
      let grossRevenue = 0;
      const dash: any = await fetchDashboardData();
      if (dash) {
        const payload = dash.data || dash;
        grossRevenue =
          Number(payload?.revenue?.total_gross || 0) ||
          Number(payload?.stats?.revenue?.total_gross || 0) ||
          Number(payload?.stats?.totalRevenue || 0) ||
          Number(payload?.stats?.revenueThisMonth || 0) ||
          Number(payload?.totalRevenue || 0);
        if (isOwnerRole) {
          setAvailableBalance(grossRevenue);
        }
      }

      if (isOwnerRole) {
        // Owner View: Fetch all EO withdrawal requests + pending DOKU settlement batches
        const [res, settlementRes] = await Promise.all([
          fetchOwnerWithdrawals({
            status: statusFilter,
            page: currentPage,
            per_page: perPage,
          }),
          fetchOwnerPendingSettlements(),
        ]);
        const list = Array.isArray(res.withdrawals) ? res.withdrawals : [];
        setWithdrawals(list);
        const total = res.meta?.total ?? (res.summary?.total_count ?? list.length);
        const lastPage = res.meta?.last_page ?? Math.max(1, Math.ceil(total / perPage));
        setWithdrawalMeta({
          current_page: res.meta?.current_page || currentPage,
          last_page: lastPage,
          total: total,
        });
        if (res.summary) {
          setOwnerSummary(res.summary);
        }
        setPendingSettlements(settlementRes);
      } else {
        // EO View: Fetch Bank Accounts & Own Withdrawals
        const accounts = await fetchOrganizerBankAccounts();
        setBankAccounts(accounts);

        const primaryBank = accounts.find((a) => a.is_primary) || accounts[0];
        if (primaryBank) {
          setSelectedBankId(String(primaryBank.id));
        }

        const res = await fetchOrganizerWithdrawals({
          status: statusFilter,
          page: currentPage,
          per_page: perPage,
        });
        const list = Array.isArray(res.withdrawals) ? res.withdrawals : [];
        setWithdrawals(list);
        const total = res.meta?.total ?? list.length;
        const lastPage = res.meta?.last_page ?? Math.max(1, Math.ceil(total / perPage));
        setWithdrawalMeta({
          current_page: res.meta?.current_page || currentPage,
          last_page: lastPage,
          total: total,
        });

        // Accurate synchronization: Saldo Siap Dicairkan = 100% Penjualan Tiket + Local Tax 5% - Penarikan (Biaya Platform riil terkunci untuk aplikasi)
        if (res.balance) {
          setAvailableBalance(res.balance.available_balance);
          setBalanceSummary(res.balance);
        } else {
          const completedSum = list
            .filter((w) => w.status === 'COMPLETED')
            .reduce((sum, w) => sum + (w.net_amount || w.amount || 0), 0);
          const pendingSum = list
            .filter((w) => w.status === 'PENDING' || w.status === 'PROCESSING')
            .reduce((sum, w) => sum + (w.net_amount || w.amount || 0), 0);
          const fallbackAvailable = Math.max(0, grossRevenue - (completedSum + pendingSum));

          setAvailableBalance(fallbackAvailable);
          setBalanceSummary({
            total_revenue: grossRevenue,
            total_gross_collected: grossRevenue,
            total_withdrawn: completedSum,
            pending_withdrawal: pendingSum,
            available_balance: fallbackAvailable,
            ticket_sales_gross: grossRevenue,
            platform_fee_total: 0,
            platform_reserve_percentage: 0,
            platform_reserve_amount: 0,
            ticket_sales_entitlement: grossRevenue,
            ticket_sales_withdrawn: completedSum,
            ticket_sales_pending: pendingSum,
            available_ticket_sales_balance: fallbackAvailable,
            tax_percentage: TAX_PERCENT_DEFAULT,
            tax_total: 0,
            tax_withdrawn: 0,
            tax_pending: 0,
            available_tax_balance: 0,
            total_entitlement: grossRevenue,
            payment_method_breakdown: [],
          });
        }
      }
    } catch (e) {
      console.warn('Failed to load withdrawal data:', e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [statusFilter, currentPage, perPage]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    toast.loading('Memuat ulang data penarikan & rekening...', { id: 'refresh-withdrawal' });
    await loadData();
    setIsRefreshing(false);
    toast.success('Data penarikan & rekening berhasil diperbarui! 🔄', { id: 'refresh-withdrawal' });
  };

  // Open Bank Modal for Create or Edit
  const handleOpenBankModal = (bank?: ApiBankAccount) => {
    setBankFormError(null);
    if (bank) {
      setEditingBankAccount(bank);
      if (COMMON_BANKS.includes(bank.bank_name)) {
        setBankName(bank.bank_name);
        setCustomBankName('');
      } else {
        setBankName('Lainnya');
        setCustomBankName(bank.bank_name);
      }
      setAccountNumber(bank.account_number);
      setAccountHolderName(bank.account_holder_name);
      setIsPrimary(bank.is_primary);
    } else {
      setEditingBankAccount(null);
      setBankName('Bank BCA');
      setCustomBankName('');
      setAccountNumber('');
      setAccountHolderName('');
      setIsPrimary(bankAccounts.length === 0); // Default to primary if first bank account
    }
    setIsBankModalOpen(true);
  };

  // Submit Bank Account Form (Create / Update)
  const handleSubmitBank = async (e: React.FormEvent) => {
    e.preventDefault();
    setBankFormError(null);

    const finalBankName = bankName === 'Lainnya' ? customBankName.trim() : bankName;
    if (!finalBankName) {
      setBankFormError('Nama bank wajib diisi.');
      return;
    }

    if (!accountNumber.trim() || !/^[0-9\-]+$/.test(accountNumber.trim())) {
      setBankFormError('Nomor rekening hanya boleh berisi angka dan tanda hubung (minimal 5 karakter).');
      return;
    }

    if (!accountHolderName.trim()) {
      setBankFormError('Nama pemilik rekening wajib diisi.');
      return;
    }

    setIsSubmittingBank(true);
    try {
      if (editingBankAccount) {
        await updateOrganizerBankAccount(editingBankAccount.id, {
          bank_name: finalBankName,
          account_number: accountNumber.trim(),
          account_holder_name: accountHolderName.trim(),
          is_primary: isPrimary,
        });
        toast.success('Rekening Bank Berhasil Diperbarui! 🎉');
      } else {
        await createOrganizerBankAccount({
          bank_name: finalBankName,
          account_number: accountNumber.trim(),
          account_holder_name: accountHolderName.trim(),
          is_primary: isPrimary,
        });
        toast.success('Rekening Bank Berhasil Ditambahkan! 🎉');
      }
      setIsBankModalOpen(false);
      loadData();
    } catch (err: any) {
      setBankFormError(err?.message || 'Gagal menyimpan rekening bank.');
    } finally {
      setIsSubmittingBank(false);
    }
  };

  // Delete Bank Account
  const handleConfirmDeleteBank = async () => {
    if (!deletingBankTarget) return;
    setIsDeletingBank(true);
    try {
      await deleteOrganizerBankAccount(deletingBankTarget.id);
      toast.success(`Rekening ${deletingBankTarget.bank_name} berhasil dihapus.`);
      setDeletingBankTarget(null);
      loadData();
    } catch (err: any) {
      toast.error('Gagal Menghapus Rekening', {
        description: err?.message || 'Terjadi kesalahan saat menghapus rekening bank.',
      });
    } finally {
      setIsDeletingBank(false);
    }
  };

  // Set Primary Bank Account
  const handleSetPrimaryBank = async (bankId: number, bankTitle: string) => {
    try {
      await setPrimaryOrganizerBankAccount(bankId);
      toast.success(`Rekening ${bankTitle} telah dijadikan Rekening Utama! ⭐`);
      loadData();
    } catch (err: any) {
      toast.error('Gagal Mengubah Rekening Utama', {
        description: err?.message || 'Terjadi kesalahan.',
      });
    }
  };

  // Derived Owner Platform-Wide Allocation Metrics (100% Penjualan Tiket EO, Local Tax 5%, Biaya Platform Riil per Metode Bayar Terkunci)
  const ownerBalanceSource = ownerSummary?.balance ?? ownerSummary;
  const ownerTicketSalesGross = ownerBalanceSource?.ticket_sales_gross ?? 0;
  const ownerPlatformFeeTotal =
    ownerBalanceSource?.platform_fee_total ?? ownerBalanceSource?.platform_reserve_amount ?? 0;
  const ownerPlatformFeePercent =
    ownerBalanceSource?.platform_reserve_percentage ??
    (ownerTicketSalesGross > 0 ? Number(((ownerPlatformFeeTotal / ownerTicketSalesGross) * 100).toFixed(2)) : 0);
  const ownerTicketEntitlement = ownerBalanceSource?.ticket_sales_entitlement ?? ownerTicketSalesGross;
  const ownerAvailableTicketSales = ownerBalanceSource?.available_ticket_sales_balance ?? 0;
  const ownerTaxPercent = ownerBalanceSource?.tax_percentage ?? TAX_PERCENT_DEFAULT;
  const ownerTaxTotal = ownerBalanceSource?.tax_total ?? 0;
  const ownerAvailableTax = ownerBalanceSource?.available_tax_balance ?? 0;
  const ownerTotalGrossCollected =
    ownerBalanceSource?.total_gross_collected ??
    ownerTicketSalesGross + ownerTaxTotal + ownerPlatformFeeTotal;
  const ownerMethodBreakdown: ApiPaymentMethodBreakdown[] =
    ownerBalanceSource?.payment_method_breakdown ?? [];

  // Derived EO Fund Split Metrics (Hanya dana hak EO: Penjualan Tiket 100% + Pajak 5%; keuntungan aplikasi otomatis di-keep)
  const ticketSalesGross = balanceSummary?.ticket_sales_gross ?? balanceSummary?.total_revenue ?? 0;
  const ticketSalesEntitlement = balanceSummary?.ticket_sales_entitlement ?? ticketSalesGross;
  const availableTicketSalesBalance =
    balanceSummary?.available_ticket_sales_balance ??
    Math.max(
      0,
      ticketSalesEntitlement -
        ((balanceSummary?.ticket_sales_withdrawn ?? balanceSummary?.total_withdrawn ?? 0) +
          (balanceSummary?.ticket_sales_pending ?? balanceSummary?.pending_withdrawal ?? 0))
    );
  const ticketSalesCommitted =
    balanceSummary?.ticket_sales_withdrawn !== undefined || balanceSummary?.ticket_sales_pending !== undefined
      ? (balanceSummary?.ticket_sales_withdrawn ?? 0) + (balanceSummary?.ticket_sales_pending ?? 0)
      : Math.max(0, ticketSalesEntitlement - availableTicketSalesBalance);
  const taxPercent = balanceSummary?.tax_percentage ?? TAX_PERCENT_DEFAULT;
  const taxTotal = balanceSummary?.tax_total ?? 0;
  const availableTaxBalance = balanceSummary?.available_tax_balance ?? 0;
  const taxCommitted =
    balanceSummary?.tax_withdrawn !== undefined || balanceSummary?.tax_pending !== undefined
      ? (balanceSummary?.tax_withdrawn ?? 0) + (balanceSummary?.tax_pending ?? 0)
      : Math.max(0, taxTotal - availableTaxBalance);
  const totalEoEntitlement = balanceSummary?.total_entitlement ?? ticketSalesEntitlement + taxTotal;
  const totalEoCommitted =
    (balanceSummary?.total_withdrawn ?? 0) + (balanceSummary?.pending_withdrawal ?? 0);
  const pendingSettlementBalance = balanceSummary?.pending_settlement_balance ?? 0;
  const pendingSettlementTicketSales = balanceSummary?.pending_settlement_ticket_sales ?? 0;
  const pendingSettlementTax = balanceSummary?.pending_settlement_tax ?? 0;
  const pendingSettlementOrdersCount = balanceSummary?.pending_settlement_orders_count ?? 0;

  const formatSettlementDate = (isoDate: string) => {
    try {
      const [y, m, d] = isoDate.split('-').map(Number);
      const dateObj = new Date(y, (m || 1) - 1, d || 1);
      return dateObj.toLocaleDateString('id-ID', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return isoDate;
    }
  };

  const handleConfirmSettlementSubmit = async () => {
    if (!confirmingSettlementTarget) return;
    setIsConfirmingSettlement(true);
    setSettlementError(null);
    try {
      const res = await confirmOwnerSettlement(
        confirmingSettlementTarget.mode === 'all'
          ? {
              settle_all: true,
              note: settlementNoteInput.trim() || undefined,
            }
          : {
              date: confirmingSettlementTarget.batch?.date,
              organizer_profile_id: confirmingSettlementTarget.batch?.organizer_profile_id,
              note: settlementNoteInput.trim() || undefined,
            }
      );

      toast.success('Dana Masuk ATM Berhasil Dikonfirmasi (Settled)', {
        description: `${res.settled_orders_count} transaksi (Hak EO Rp ${res.eo_total.toLocaleString('id-ID')}) telah dipindahkan ke Saldo Siap Dicairkan EO.`,
      });

      setConfirmingSettlementTarget(null);
      setSettlementNoteInput('');
      await loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal mengonfirmasi settlement.';
      setSettlementError(msg);
    } finally {
      setIsConfirmingSettlement(false);
    }
  };

  const totalWithdrawAmount = ticketSalesAmountRaw + taxAmountRaw;
  const isTicketAmountExceeding = ticketSalesAmountRaw > availableTicketSalesBalance;
  const isTaxAmountExceeding = taxAmountRaw > availableTaxBalance;
  const remainingTicketSalesAfter = Math.max(0, availableTicketSalesBalance - ticketSalesAmountRaw);
  const remainingTaxAfter = Math.max(0, availableTaxBalance - taxAmountRaw);
  const remainingTotalAfter = Math.max(0, availableBalance - totalWithdrawAmount);

  // Format Input Nominal Penjualan Tiket
  const handleTicketSalesAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '');
    if (!raw) {
      setTicketSalesAmountRaw(0);
      setTicketSalesAmountDisplay('');
      return;
    }
    const num = parseInt(raw, 10);
    setTicketSalesAmountRaw(num);
    setTicketSalesAmountDisplay(num.toLocaleString('id-ID'));
  };

  // Format Input Nominal Pajak 5%
  const handleTaxAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '');
    if (!raw) {
      setTaxAmountRaw(0);
      setTaxAmountDisplay('');
      return;
    }
    const num = parseInt(raw, 10);
    setTaxAmountRaw(num);
    setTaxAmountDisplay(num.toLocaleString('id-ID'));
  };

  const handleSelectTicketSalesAmount = (amount: number) => {
    const safeAmount = Math.max(0, Math.floor(amount));
    setTicketSalesAmountRaw(safeAmount);
    setTicketSalesAmountDisplay(safeAmount > 0 ? safeAmount.toLocaleString('id-ID') : '');
  };

  const handleSelectTaxAmount = (amount: number) => {
    const safeAmount = Math.max(0, Math.floor(amount));
    setTaxAmountRaw(safeAmount);
    setTaxAmountDisplay(safeAmount > 0 ? safeAmount.toLocaleString('id-ID') : '');
  };

  const handleWithdrawAllAvailable = () => {
    handleSelectTicketSalesAmount(availableTicketSalesBalance);
    handleSelectTaxAmount(availableTaxBalance);
  };

  // Submit Withdrawal Request Form
  const handleSubmitWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    setWithdrawalFormError(null);

    if (!selectedBankId) {
      setWithdrawalFormError('Pilih rekening bank tujuan pencairan.');
      return;
    }

    if (totalWithdrawAmount < 10000) {
      setWithdrawalFormError('Total nominal penarikan minimal adalah Rp 10.000.');
      return;
    }

    if (isTicketAmountExceeding) {
      setWithdrawalFormError(
        `Nominal Penjualan Tiket melebihi saldo siap dicairkan (Maksimal Rp ${availableTicketSalesBalance.toLocaleString('id-ID')}).`
      );
      return;
    }

    if (isTaxAmountExceeding) {
      setWithdrawalFormError(
        `Nominal Pajak ${taxPercent}% melebihi saldo pajak tersedia (Maksimal Rp ${availableTaxBalance.toLocaleString('id-ID')}).`
      );
      return;
    }

    if (totalWithdrawAmount > availableBalance) {
      setWithdrawalFormError(
        `Total penarikan melebihi saldo siap dicairkan Anda (Tersedia: Rp ${availableBalance.toLocaleString('id-ID')}).`
      );
      return;
    }

    setIsSubmittingWithdrawal(true);
    try {
      await createWithdrawalRequest({
        organizer_bank_account_id: Number(selectedBankId),
        amount: totalWithdrawAmount,
        ticket_sales_amount: ticketSalesAmountRaw,
        tax_amount: taxAmountRaw,
      });

      const breakdownParts: string[] = [];
      if (ticketSalesAmountRaw > 0) {
        breakdownParts.push(`Penjualan Tiket Rp ${ticketSalesAmountRaw.toLocaleString('id-ID')}`);
      }
      if (taxAmountRaw > 0) {
        breakdownParts.push(`Pajak ${taxPercent}% Rp ${taxAmountRaw.toLocaleString('id-ID')}`);
      }

      toast.success('Pengajuan Penarikan Dana Berhasil Dikirim', {
        description: `Total Rp ${totalWithdrawAmount.toLocaleString('id-ID')} (${breakdownParts.join(' + ')}) telah dikirim untuk diproses oleh Owner.`,
      });

      setIsWithdrawModalOpen(false);
      setTicketSalesAmountRaw(0);
      setTicketSalesAmountDisplay('');
      setTaxAmountRaw(0);
      setTaxAmountDisplay('');
      loadData();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gagal mengajukan penarikan dana.';
      setWithdrawalFormError(message);
    } finally {
      setIsSubmittingWithdrawal(false);
    }
  };

  // Owner Payout Action Handlers
  const handleOpenOwnerActionModal = (withdrawal: ApiWithdrawal) => {
    setSelectedOwnerWithdrawal(withdrawal);
    setProofOfTransferUrl(withdrawal.proof_of_transfer || '');
    setProofOfTransferFile(null);
    setProofPreviewUrl(withdrawal.proof_of_transfer ? getPhotoUrl(withdrawal.proof_of_transfer) : null);
    setRejectionReasonInput(withdrawal.rejection_reason || '');
    setOwnerActionError(null);
    setIsOwnerActionModalOpen(true);
  };

  const handleOwnerApprove = async () => {
    if (!selectedOwnerWithdrawal) return;
    setIsSubmittingOwnerAction(true);
    setOwnerActionError(null);
    try {
      await approveOwnerWithdrawal(selectedOwnerWithdrawal.id);
      toast.success('Status Penarikan Berhasil Disetujui (PROCESSING)! 🚀');
      setIsOwnerActionModalOpen(false);
      loadData();
    } catch (err: any) {
      setOwnerActionError(err?.message || 'Gagal menyetujui penarikan.');
    } finally {
      setIsSubmittingOwnerAction(false);
    }
  };

  const handleOwnerComplete = async () => {
    if (!selectedOwnerWithdrawal) return;
    setIsSubmittingOwnerAction(true);
    setOwnerActionError(null);
    try {
      const payloadProof = proofOfTransferFile || (proofOfTransferUrl.trim() ? proofOfTransferUrl.trim() : undefined);
      const res = await completeOwnerWithdrawal(selectedOwnerWithdrawal.id, payloadProof);
      toast.success('Penarikan Dana Berhasil Diselesaikan (COMPLETED)! 💸', {
        description: 'Tanda terima bukti transfer telah berhasil disimpan dan dikirimkan ke EO.',
      });

      const updatedProof = (res && typeof res === 'object' && res.data?.proof_of_transfer)
        ? res.data.proof_of_transfer
        : (proofPreviewUrl || selectedOwnerWithdrawal.proof_of_transfer);

      // Transition modal state to COMPLETED so it immediately becomes disabled/read-only with only 'Kembali' button
      setSelectedOwnerWithdrawal((prev) => prev ? {
        ...prev,
        status: 'COMPLETED',
        proof_of_transfer: updatedProof,
        processed_at: new Date().toISOString(),
      } : null);

      if (updatedProof) {
        setProofPreviewUrl(getPhotoUrl(updatedProof));
      }
      setProofOfTransferFile(null);
      setProofOfTransferUrl('');
      loadData();
    } catch (err: any) {
      setOwnerActionError(err?.message || 'Gagal menyelesaikan penarikan.');
    } finally {
      setIsSubmittingOwnerAction(false);
    }
  };

  const handleOwnerReject = async () => {
    if (!selectedOwnerWithdrawal) return;
    if (!rejectionReasonInput.trim()) {
      setOwnerActionError('Mohon isi alasan penolakan penarikan.');
      return;
    }
    setIsSubmittingOwnerAction(true);
    setOwnerActionError(null);
    try {
      await rejectOwnerWithdrawal(selectedOwnerWithdrawal.id, rejectionReasonInput.trim());
      toast.success('Pengajuan Penarikan Telah Ditolak (REJECTED).');
      setIsOwnerActionModalOpen(false);
      setRejectionReasonInput('');
      loadData();
    } catch (err: any) {
      setOwnerActionError(err?.message || 'Gagal menolak penarikan.');
    } finally {
      setIsSubmittingOwnerAction(false);
    }
  };

  // Open Withdrawal Detail Modal
  const handleOpenDetailModal = async (withdrawalId: number) => {
    setIsLoadingDetail(true);
    setSelectedWithdrawalDetail(null);
    const detail = await fetchWithdrawalDetail(withdrawalId);
    setSelectedWithdrawalDetail(detail);
    setIsLoadingDetail(false);
  };

  const getWithdrawalTypeBadge = (item: ApiWithdrawal) => {
    const { type } = resolveWithdrawalBreakdown(item);
    switch (type) {
      case 'COMBINED':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-200">
            Tiket + Pajak 5%
          </span>
        );
      case 'TAX':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-700 border border-amber-200">
            Pajak 5%
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-50 text-blue-700 border border-blue-200">
            Penjualan Tiket
          </span>
        );
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'COMPLETED':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Completed
          </span>
        );
      case 'APPROVED':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider bg-blue-50 text-blue-700 border border-blue-200">
            <CheckCircle2 className="w-3.5 h-3.5 text-blue-600" /> Approved
          </span>
        );
      case 'PENDING':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200 animate-pulse">
            <Clock className="w-3.5 h-3.5 text-amber-600" /> Pending
          </span>
        );
      case 'REJECTED':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200">
            <XCircle className="w-3.5 h-3.5 text-rose-600" /> Rejected
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-200">
            {status}
          </span>
        );
    }
  };

  // Computed Stat Metrics
  const totalCount = React.useMemo(() => {
    return isOwnerRole && ownerSummary?.total_count !== undefined
      ? ownerSummary.total_count
      : withdrawalMeta.total || (Array.isArray(withdrawals) ? withdrawals.length : 0);
  }, [isOwnerRole, ownerSummary, withdrawalMeta.total, withdrawals]);

  const allTotalNominal = React.useMemo(() => {
    if (isOwnerRole && ownerSummary) {
      return (ownerSummary.total_completed_amount || 0) + (ownerSummary.total_pending_amount || 0);
    }
    const list = Array.isArray(withdrawals) ? withdrawals : [];
    return list.reduce((sum, w) => sum + (w.net_amount || w.amount || 0), 0);
  }, [isOwnerRole, ownerSummary, withdrawals]);

  const completedList = React.useMemo(() => {
    const list = Array.isArray(withdrawals) ? withdrawals : [];
    return list.filter((w) => w.status === 'COMPLETED');
  }, [withdrawals]);

  const completedTotal = React.useMemo(() => {
    if (isOwnerRole && ownerSummary?.total_completed_amount !== undefined) {
      return ownerSummary.total_completed_amount;
    }
    if (!isOwnerRole && balanceSummary?.total_withdrawn !== undefined) {
      return balanceSummary.total_withdrawn;
    }
    return completedList.reduce((sum, w) => sum + (w.net_amount || w.amount || 0), 0);
  }, [isOwnerRole, ownerSummary, balanceSummary, completedList]);

  const completedCount = React.useMemo(() => {
    if (statusFilter === 'COMPLETED' && withdrawalMeta.total) {
      return withdrawalMeta.total;
    }
    return completedList.length;
  }, [statusFilter, withdrawalMeta.total, completedList.length]);

  const pendingList = React.useMemo(() => {
    const list = Array.isArray(withdrawals) ? withdrawals : [];
    return list.filter((w) => w.status === 'PENDING');
  }, [withdrawals]);

  const processingList = React.useMemo(() => {
    const list = Array.isArray(withdrawals) ? withdrawals : [];
    return list.filter((w) => w.status === 'PROCESSING');
  }, [withdrawals]);

  const pendingAndProcessingCount = pendingList.length + processingList.length;

  const primaryBankAccount = React.useMemo(() => {
    const list = Array.isArray(bankAccounts) ? bankAccounts : [];
    return list.find((a) => a.is_primary) || list[0] || null;
  }, [bankAccounts]);

  // Pagination & Displayed Data Calculations
  const totalItems = withdrawalMeta.total > 0 ? withdrawalMeta.total : (Array.isArray(withdrawals) ? withdrawals.length : 0);
  const effectiveLastPage = Math.max(1, withdrawalMeta.last_page || Math.ceil(totalItems / perPage));

  const displayedWithdrawals = React.useMemo(() => {
    if (!Array.isArray(withdrawals)) return [];
    // Jika backend sudah mengembalikan hasil paginasi server-side
    if (withdrawalMeta.total > withdrawals.length && withdrawalMeta.last_page > 1) {
      return withdrawals;
    }
    // Jika backend mengembalikan seluruh list data tanpa server pagination, potong di client
    if (withdrawals.length > perPage) {
      const start = (currentPage - 1) * perPage;
      return withdrawals.slice(start, start + perPage);
    }
    return withdrawals;
  }, [withdrawals, currentPage, perPage, withdrawalMeta]);

  const startItem = totalItems === 0 ? 0 : (currentPage - 1) * perPage + 1;
  const endItem = totalItems === 0 ? 0 : Math.min(startItem + displayedWithdrawals.length - 1, totalItems);

  return (
    <DashboardLayout pageTitle="Penarikan Dana & Rekening Bank" activeNav="Penarikan Dana">
      <div className="w-full space-y-6">
        {/* Banner Hero Header */}
        <div className="rounded-2xl bg-gradient-to-r from-blue-700 via-blue-800 to-indigo-800 text-white p-4 sm:p-5 shadow-lg shadow-blue-700/15 border border-blue-600/30">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 text-[10px] font-bold uppercase tracking-wider">
                <Landmark className="w-3 h-3 text-white" /> Financial Payout Console
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight">
                {isOwnerRole ? 'Persetujuan & Transfer Penarikan Dana EO' : 'Penarikan Dana & Rekening Bank EO'}
              </h2>
              <p className="text-[11px] text-blue-100 font-medium max-w-2xl">
                {isOwnerRole
                  ? 'Verifikasi pengajuan pencairan dana dari Mitra EO, lakukan transfer manual dari DOKU/Bank Owner, dan unggah Bukti Transfer.'
                  : 'Kelola rekening bank penerima pencairan tiket, ajukan penarikan dana baru, dan pantau status riwayat transfer dari Owner.'}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleRefresh}
                disabled={isRefreshing}
                className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-bold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>{isRefreshing ? 'Memuat...' : 'Refresh'}</span>
              </button>

              {!isOwnerRole && (
                <button
                  type="button"
                  onClick={() => {
                    setWithdrawalFormError(null);
                    setTicketSalesAmountRaw(0);
                    setTicketSalesAmountDisplay('');
                    setTaxAmountRaw(0);
                    setTaxAmountDisplay('');
                    setIsWithdrawModalOpen(true);
                  }}
                  className="px-4 py-2 rounded-xl bg-white text-blue-900 hover:bg-blue-50 font-extrabold text-xs flex items-center gap-1.5 shadow-md transition-all shrink-0 cursor-pointer hover:scale-[1.02] active:scale-[0.98]"
                >
                  <Send className="w-3.5 h-3.5 text-blue-700" />
                  <span>+ Ajukan Penarikan Dana</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Summary Stat Metric Cards (Owner vs EO) */}
        {isOwnerRole ? (
          /* OWNER STAT CARDS: Tailored for Owner/Super Admin Console */
          <div className="space-y-3 sm:space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {/* Card 1: Total Pengajuan Masuk */}
              <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-1.5">
                <span className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider block">
                  Total Pengajuan Masuk
                </span>
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xl font-black text-slate-900">
                      {totalCount} Transaksi
                    </h4>
                    <p className="text-[10px] text-slate-500 font-semibold">
                      Nilai: Rp {allTotalNominal.toLocaleString('id-ID')}
                    </p>
                  </div>
                  <div className="p-2 rounded-xl bg-blue-50 text-blue-700">
                    <FileText className="w-5 h-5" />
                  </div>
                </div>
              </div>

              {/* Card 2: Total Penarikan Selesai */}
              <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-1.5">
                <span className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider block">
                  Pencairan Selesai (Completed)
                </span>
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xl font-black text-emerald-600">
                      Rp {completedTotal.toLocaleString('id-ID')}
                    </h4>
                    <p className="text-[10px] text-emerald-700 font-semibold">
                      {completedCount} Transaksi Berhasil
                      {ownerSummary?.total_completed_tax !== undefined &&
                        ` | Tiket Rp ${(ownerSummary.total_completed_ticket_sales || 0).toLocaleString('id-ID')} • Pajak 5% Rp ${(ownerSummary.total_completed_tax || 0).toLocaleString('id-ID')}`}
                    </p>
                  </div>
                  <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                </div>
              </div>

              {/* Card 3: Menunggu Verifikasi & Transfer */}
              <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-1.5">
                <span className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider block">
                  Menunggu Verifikasi & Transfer
                </span>
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className={`text-xl font-black ${pendingAndProcessingCount > 0 ? 'text-amber-600' : 'text-slate-900'}`}>
                      {pendingAndProcessingCount} Transaksi
                    </h4>
                    <p className="text-[10px] text-slate-500 font-semibold">
                      {pendingList.length} Review, {processingList.length} Proses
                    </p>
                  </div>
                  <div className="p-2 rounded-xl bg-amber-50 text-amber-700">
                    <Clock className="w-5 h-5" />
                  </div>
                </div>
              </div>

              {/* Card 4: Total Tiket Platform */}
              <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-1.5">
                <span className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider block">
                  Total Tiket Platform
                </span>
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xl font-black text-indigo-600">
                      Rp {availableBalance.toLocaleString('id-ID')}
                    </h4>
                    <p className="text-[10px] text-slate-500 font-semibold">
                      Gross GMV Tiket Event Masuk
                    </p>
                  </div>
                  <div className="p-2 rounded-xl bg-indigo-50 text-indigo-700">
                    <Wallet className="w-5 h-5" />
                  </div>
                </div>
              </div>
            </div>

            {/* Owner 3-Bucket Allocation Strip: Penjualan Tiket (100%), Local Tax (5%), dan Biaya Platform Riil (Terkunci) */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="p-3.5 sm:p-4 rounded-2xl bg-blue-50/70 border border-blue-200/90 flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-blue-700">
                    <Ticket className="w-3.5 h-3.5" /> Hak Penjualan Tiket EO (100%)
                  </span>
                  <p className="text-lg font-black text-slate-900 truncate">
                    Rp {ownerAvailableTicketSales.toLocaleString('id-ID')}
                  </p>
                  <p className="text-[11px] text-slate-600 font-medium">
                    Sisa siap ditarik EO • Total penjualan tiket: Rp {ownerTicketEntitlement.toLocaleString('id-ID')}
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-white text-blue-700 border border-blue-200 shrink-0">
                  Hak EO
                </span>
              </div>

              <div className="p-3.5 sm:p-4 rounded-2xl bg-amber-50/70 border border-amber-200/90 flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-800">
                    <Percent className="w-3.5 h-3.5" /> Saldo Local Tax ({ownerTaxPercent}%)
                  </span>
                  <p className="text-lg font-black text-amber-900 truncate">
                    Rp {ownerAvailableTax.toLocaleString('id-ID')}
                  </p>
                  <p className="text-[11px] text-amber-800/80 font-medium">
                    Sisa siap ditarik EO • Total Local Tax {ownerTaxPercent}%: Rp {ownerTaxTotal.toLocaleString('id-ID')}
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-white text-amber-700 border border-amber-200 shrink-0">
                  Pajak {ownerTaxPercent}%
                </span>
              </div>

              <div className="p-3.5 sm:p-4 rounded-2xl bg-emerald-50/80 border border-emerald-200 flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-emerald-800">
                    <Lock className="w-3.5 h-3.5 text-emerald-700" /> Biaya Platform / Hak Aplikasi
                  </span>
                  <p className="text-lg font-black text-emerald-900 truncate">
                    Rp {ownerPlatformFeeTotal.toLocaleString('id-ID')}
                  </p>
                  <p className="text-[11px] text-emerald-800/80 font-medium">
                    Riil per metode bayar (~{ownerPlatformFeePercent}%) • Total Bruto: Rp {ownerTotalGrossCollected.toLocaleString('id-ID')}
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300 shrink-0">
                  Terkunci
                </span>
              </div>
            </div>

            {/* Panel Konfirmasi Dana Masuk dari DOKU (Settlement ke ATM) — Owner Only */}
            <div className="rounded-2xl bg-white border border-amber-200/90 p-4 shadow-2xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                      <Landmark className="w-4 h-4 text-amber-600" />
                      <span>Konfirmasi Dana Masuk dari DOKU (Settlement ke ATM)</span>
                    </h3>
                    {pendingSettlements.batches.length > 0 ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300">
                        {pendingSettlements.totals.orders_count} Transaksi Menunggu • Sisa Hak EO Rp{' '}
                        {pendingSettlements.totals.eo_total.toLocaleString('id-ID')}
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Semua Sudah Settled
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 font-medium">
                    Hanya menampilkan sisa dana bersih yang belum ditarik EO. Saldo baru masuk ke Saldo Siap Dicairkan EO setelah Anda konfirmasi dana masuk ATM.
                  </p>
                </div>

                {pendingSettlements.batches.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSettlementError(null);
                      setSettlementNoteInput('');
                      setConfirmingSettlementTarget({ mode: 'all' });
                    }}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-xs transition-all cursor-pointer shrink-0 flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Konfirmasi Semua Masuk ATM ({pendingSettlements.totals.orders_count})</span>
                  </button>
                )}
              </div>

              {pendingSettlements.batches.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-700 min-w-[740px]">
                    <thead className="bg-amber-50/70 text-slate-600 text-[10px] font-extrabold uppercase tracking-wider border-b border-amber-200/80">
                      <tr>
                        <th className="py-2 px-3 rounded-l-xl">Tanggal Transaksi</th>
                        <th className="py-2 px-3">Mitra EO</th>
                        <th className="py-2 px-3 text-center">Order / Tiket</th>
                        <th className="py-2 px-3 text-right">Masuk Saldo EO (Bersih)</th>
                        <th className="py-2 px-3 text-right">Biaya Platform</th>
                        <th className="py-2 px-3 text-right">Total Sisa Bersih</th>
                        <th className="py-2 px-3 text-right rounded-r-xl">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pendingSettlements.batches.map((batch) => (
                        <tr key={`${batch.date}-${batch.organizer_profile_id}`} className="hover:bg-amber-50/30">
                          <td className="py-2.5 px-3 font-extrabold text-slate-900">
                            {formatSettlementDate(batch.date)}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-blue-700">
                            {batch.organizer_name}
                          </td>
                          <td className="py-2.5 px-3 text-center font-semibold text-slate-600">
                            {batch.orders_count} order / {batch.tickets_count} tiket
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="font-black text-slate-900">
                              Rp {batch.eo_total.toLocaleString('id-ID')}
                            </div>
                            <div className="text-[10px] font-semibold text-slate-500">
                              {[
                                batch.ticket_sales > 0
                                  ? `Tiket Rp ${batch.ticket_sales.toLocaleString('id-ID')}`
                                  : null,
                                batch.local_tax > 0
                                  ? `Pajak 5% Rp ${batch.local_tax.toLocaleString('id-ID')}`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(' • ')}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-emerald-700">
                            Rp {batch.platform_fee.toLocaleString('id-ID')}
                          </td>
                          <td className="py-2.5 px-3 text-right font-black text-slate-900">
                            Rp {batch.gross_total.toLocaleString('id-ID')}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setSettlementError(null);
                                setSettlementNoteInput('');
                                setConfirmingSettlementTarget({ mode: 'batch', batch });
                              }}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold transition-all cursor-pointer inline-flex items-center gap-1 shadow-2xs"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Konfirmasi Masuk ATM</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Seluruh transaksi PAID sudah terkonfirmasi masuk ATM. Tidak ada dana tertahan menunggu settlement.
                  </span>
                </div>
              )}
            </div>

            {/* Rincian Biaya Platform & Local Tax per Metode Bayar (Owner View) */}
            {ownerMethodBreakdown.length > 0 && (
              <div className="rounded-2xl bg-white border border-slate-200/90 p-4 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                      <Receipt className="w-4 h-4 text-blue-600" />
                      <span>Rincian Biaya Platform &amp; Local Tax per Metode Bayar (Seluruh EO)</span>
                    </h3>
                    <p className="text-[11px] text-slate-500 font-medium">
                      Perhitungan otomatis dari setiap transaksi PAID: Penjualan Tiket (100% Hak EO) + Local Tax 5% + Biaya Platform riil sesuai metode bayar.
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-700 min-w-[680px]">
                    <thead className="bg-slate-50 text-slate-500 text-[10px] font-extrabold uppercase tracking-wider border-b border-slate-200/80">
                      <tr>
                        <th className="py-2 px-3 rounded-l-xl">Metode Bayar</th>
                        <th className="py-2 px-3 text-center">Order / Tiket</th>
                        <th className="py-2 px-3 text-right">Penjualan Tiket (100%)</th>
                        <th className="py-2 px-3 text-right">Local Tax (5%)</th>
                        <th className="py-2 px-3 text-right">Biaya Platform (Terkunci)</th>
                        <th className="py-2 px-3 text-right rounded-r-xl">Total Bayar Pembeli</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {ownerMethodBreakdown.map((row) => (
                        <tr key={row.key} className="hover:bg-slate-50/70">
                          <td className="py-2 px-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-extrabold text-slate-900">{row.label}</span>
                              <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold">
                                {row.fee_rule}
                              </span>
                            </div>
                          </td>
                          <td className="py-2 px-3 text-center font-semibold text-slate-600">
                            {row.orders_count} order / {row.tickets_count} tiket
                          </td>
                          <td className="py-2 px-3 text-right font-bold text-slate-900">
                            Rp {row.ticket_sales.toLocaleString('id-ID')}
                          </td>
                          <td className="py-2 px-3 text-right font-bold text-amber-700">
                            Rp {row.local_tax.toLocaleString('id-ID')}
                          </td>
                          <td className="py-2 px-3 text-right font-bold text-emerald-700">
                            Rp {row.platform_fee.toLocaleString('id-ID')}
                          </td>
                          <td className="py-2 px-3 text-right font-black text-slate-900">
                            Rp {row.gross_total.toLocaleString('id-ID')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-50 border-t border-slate-200 font-black text-slate-900">
                      <tr>
                        <td className="py-2.5 px-3 rounded-l-xl">TOTAL</td>
                        <td className="py-2.5 px-3 text-center text-[11px] font-bold text-slate-600">
                          {ownerMethodBreakdown.reduce((s, r) => s + r.orders_count, 0)} order /{' '}
                          {ownerMethodBreakdown.reduce((s, r) => s + r.tickets_count, 0)} tiket
                        </td>
                        <td className="py-2.5 px-3 text-right text-blue-700">
                          Rp {ownerTicketSalesGross.toLocaleString('id-ID')}
                        </td>
                        <td className="py-2.5 px-3 text-right text-amber-800">
                          Rp {ownerTaxTotal.toLocaleString('id-ID')}
                        </td>
                        <td className="py-2.5 px-3 text-right text-emerald-800">
                          Rp {ownerPlatformFeeTotal.toLocaleString('id-ID')}
                        </td>
                        <td className="py-2.5 px-3 text-right rounded-r-xl">
                          Rp {ownerTotalGrossCollected.toLocaleString('id-ID')}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* EO STAT CARDS: Tailored for Event Organizers */
          <div className="space-y-3 sm:space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-1.5">
                <span className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider block">
                  Total Saldo Siap Dicairkan
                </span>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-xl font-black text-slate-900 truncate">
                      Rp {availableBalance.toLocaleString('id-ID')}
                    </h4>
                    <p className="text-[10px] text-slate-500 font-semibold truncate">
                      Tiket: Rp {availableTicketSalesBalance.toLocaleString('id-ID')} | Pajak {taxPercent}%: Rp {availableTaxBalance.toLocaleString('id-ID')}
                    </p>
                  </div>
                  <div className="p-1.5 rounded-xl bg-blue-50 text-blue-700 shrink-0">
                    <Wallet className="w-4 h-4" />
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-1.5">
                <span className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider block">
                  Total Penarikan Sukses
                </span>
                <div className="flex items-center justify-between">
                  <h4 className="text-xl font-black text-emerald-600">
                    Rp {completedTotal.toLocaleString('id-ID')}
                  </h4>
                  <div className="p-1.5 rounded-xl bg-emerald-50 text-emerald-700">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-1.5">
                <span className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider block">
                  Pengajuan Dalam Proses
                </span>
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xl font-black text-amber-600">
                      {pendingAndProcessingCount > 0
                        ? `${pendingAndProcessingCount} Transaksi`
                        : (balanceSummary?.pending_withdrawal ?? 0) > 0
                        ? `Rp ${balanceSummary!.pending_withdrawal.toLocaleString('id-ID')}`
                        : '0 Transaksi'}
                    </h4>
                    {pendingAndProcessingCount > 0 && (balanceSummary?.pending_withdrawal ?? 0) > 0 && (
                      <p className="text-[10px] text-amber-700 font-semibold">
                        Rp {balanceSummary!.pending_withdrawal.toLocaleString('id-ID')}
                      </p>
                    )}
                  </div>
                  <div className="p-1.5 rounded-xl bg-amber-50 text-amber-700">
                    <Clock className="w-4 h-4" />
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-1.5">
                <span className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider block">
                  Rekening Utama Pencairan
                </span>
                <div className="flex items-center justify-between">
                  <div className="min-w-0">
                    <h4 className="text-xs font-black text-slate-900 truncate">
                      {primaryBankAccount ? primaryBankAccount.bank_name : 'Belum Didaftarkan'}
                    </h4>
                    <p className="text-[11px] text-slate-500 font-semibold truncate">
                      {primaryBankAccount ? primaryBankAccount.account_number : '-'}
                    </p>
                  </div>
                  <div className="p-1.5 rounded-xl bg-purple-50 text-purple-700 shrink-0">
                    <Landmark className="w-4 h-4" />
                  </div>
                </div>
              </div>
            </div>

            {/* EO 2-Bucket Balance Cards (Hanya dana hak EO: Penjualan Tiket + Pajak 5%; keuntungan aplikasi sudah di-keep) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-4 rounded-2xl bg-blue-50/70 border border-blue-200/90 flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-blue-700">
                    <Ticket className="w-3.5 h-3.5" /> Saldo Penjualan Tiket Siap Ditarik
                  </span>
                  <p className="text-xl font-black text-slate-900 truncate">
                    Rp {availableTicketSalesBalance.toLocaleString('id-ID')}
                  </p>
                  <p className="text-[11px] text-slate-600 font-medium">
                    Total Penjualan Tiket: <strong className="text-slate-800">Rp {ticketSalesEntitlement.toLocaleString('id-ID')}</strong>{' '}
                    • Sudah Ditarik: <strong className="text-slate-800">Rp {ticketSalesCommitted.toLocaleString('id-ID')}</strong>
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-white text-blue-700 border border-blue-200 shrink-0">
                  Bisa Ditarik
                </span>
              </div>

              <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/90 flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-800">
                    <Percent className="w-3.5 h-3.5" /> Saldo Pajak Daerah ({taxPercent}%) Siap Ditarik
                  </span>
                  <p className="text-xl font-black text-amber-900 truncate">
                    Rp {availableTaxBalance.toLocaleString('id-ID')}
                  </p>
                  <p className="text-[11px] text-amber-800/80 font-medium">
                    Total Pajak {taxPercent}%: <strong className="text-amber-900">Rp {taxTotal.toLocaleString('id-ID')}</strong>{' '}
                    • Sudah Ditarik: <strong className="text-amber-900">Rp {taxCommitted.toLocaleString('id-ID')}</strong>
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-white text-amber-700 border border-amber-200 shrink-0">
                  Bisa Ditarik
                </span>
              </div>
            </div>

            {/* Kartu Dana Menunggu Settlement (Transaksi baru yang belum cair ke rekening platform) */}
            {(pendingSettlementBalance > 0 || pendingSettlementOrdersCount > 0) && (
              <div className="p-4 rounded-2xl bg-amber-50/90 border border-amber-300/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-900">
                      <Clock className="w-3.5 h-3.5 text-amber-700" /> Menunggu Settlement Pembayaran (Belum Bisa Ditarik)
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-white text-amber-800 border border-amber-300">
                      {pendingSettlementOrdersCount} Transaksi Terbaru
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-900/80 font-medium leading-relaxed">
                    Pembayaran tiket sudah diterima dari pembeli dan sedang menunggu proses pencairan (settlement) ke rekening platform. Dana otomatis masuk ke Saldo Siap Dicairkan setelah dana diterima.
                  </p>
                </div>
                <div className="sm:text-right shrink-0">
                  <p className="text-lg sm:text-xl font-black text-amber-950">
                    Rp {pendingSettlementBalance.toLocaleString('id-ID')}
                  </p>
                  <p className="text-[10px] font-bold text-amber-800">
                    Tiket Rp {pendingSettlementTicketSales.toLocaleString('id-ID')} • Pajak {taxPercent}% Rp{' '}
                    {pendingSettlementTax.toLocaleString('id-ID')}
                  </p>
                </div>
              </div>
            )}

            {/* Ringkasan Rumus Sederhana Saldo Hak EO */}
            <div className="rounded-2xl bg-slate-50 border border-slate-200/90 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <span className="font-extrabold text-slate-700">Ringkasan Saldo Anda:</span>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-800">
                  Total Hak (Tiket + Pajak {taxPercent}%): Rp {totalEoEntitlement.toLocaleString('id-ID')}
                </span>
                <span className="text-slate-400">−</span>
                <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-emerald-700">
                  Sudah Ditarik: Rp {totalEoCommitted.toLocaleString('id-ID')}
                </span>
                {pendingSettlementBalance > 0 && (
                  <>
                    <span className="text-slate-400">−</span>
                    <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800">
                      Menunggu Settlement: Rp {pendingSettlementBalance.toLocaleString('id-ID')}
                    </span>
                  </>
                )}
                <span className="text-slate-400">=</span>
                <span className="px-2.5 py-1 rounded-lg bg-blue-600 text-white font-black">
                  Sisa Siap Ditarik: Rp {availableBalance.toLocaleString('id-ID')}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* SECTION A: KELOLA REKENING BANK EO (Hanya untuk EO) */}
        {!isOwnerRole && (
          <div className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="space-y-0.5">
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-blue-600" />
                  <span>Daftar Rekening Bank Penampung EO</span>
                </h3>
                <p className="text-[11px] text-slate-500 font-medium">
                  Atur rekening bank resmi organisasi Anda untuk menerima dana pencairan tiket event dari Owner.
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleOpenBankModal()}
                className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs shadow-md shadow-blue-600/20 transition-all flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Rekening Bank Baru</span>
              </button>
            </div>

            {isLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {Array.from({ length: 2 }).map((_, i) => (
                  <Skeleton key={i} className="h-44 w-full rounded-2xl" />
                ))}
              </div>
            ) : bankAccounts.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {bankAccounts.map((acc) => (
                  <div
                    key={acc.id}
                    className={`p-5 rounded-2xl border transition-all duration-300 relative flex flex-col justify-between space-y-4 ${acc.is_primary
                      ? 'bg-gradient-to-br from-blue-50/80 via-indigo-50/40 to-white border-blue-300 shadow-md shadow-blue-600/5'
                      : 'bg-white border-slate-200 hover:border-slate-300 shadow-2xs'
                      }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className="p-2 rounded-xl bg-blue-600 text-white font-black text-xs">
                            <Landmark className="w-4 h-4" />
                          </div>
                          <span className="font-black text-sm text-slate-900">{acc.bank_name}</span>
                        </div>

                        {acc.is_primary ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-200">
                            <Star className="w-3 h-3 fill-amber-500 text-amber-500" /> Rekening Utama
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSetPrimaryBank(acc.id, acc.bank_name)}
                            className="text-[11px] font-bold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
                          >
                            Set Utama
                          </button>
                        )}
                      </div>

                      <div className="space-y-1">
                        <span className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider block">
                          Nomor Rekening
                        </span>
                        <p className="text-base font-black tracking-wider text-slate-900 font-mono">
                          {acc.account_number}
                        </p>
                      </div>

                      <div className="space-y-0.5">
                        <span className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider block">
                          Atas Nama Pemilik
                        </span>
                        <p className="text-xs font-extrabold text-slate-800 uppercase tracking-tight">
                          {acc.account_holder_name}
                        </p>
                      </div>
                    </div>

                    {/* Card Action Buttons */}
                    <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenBankModal(acc)}
                        className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-all cursor-pointer flex items-center gap-1"
                      >
                        <Pencil className="w-3.5 h-3.5 text-slate-500" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingBankTarget(acc)}
                        className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-all cursor-pointer flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-600" /> Hapus
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-8 text-center bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                <Landmark className="w-10 h-10 text-slate-400 mx-auto" />
                <div className="space-y-1">
                  <h4 className="text-sm font-extrabold text-slate-900">Belum Ada Rekening Bank</h4>
                  <p className="text-xs text-slate-500 font-medium max-w-sm mx-auto">
                    Tambahkan minimal 1 akun rekening bank agar Anda dapat menerima dana pencairan tiket event.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleOpenBankModal()}
                  className="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold text-xs shadow-sm cursor-pointer inline-flex items-center gap-1.5"
                >
                </button>
              </div>
            )}
          </div>
        )}

        {/* SECTION B: DAFTAR RIWAYAT PENARIKAN DANA */}
        <div className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="space-y-0.5">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-600" />
                <span>Riwayat & Daftar Penarikan Dana (Payout History)</span>
              </h3>
              <p className="text-[11px] text-slate-500 font-medium">
                Pantau seluruh daftar pengajuan penarikan dana, bukti transfer, dan status persetujuan dari Owner.
              </p>
            </div>

            {/* Status Filter Dropdown via Shadcn UI Select */}
            <div className="w-full sm:w-44">
              <Select
                value={statusFilter}
                onValueChange={(val) => {
                  setStatusFilter(val);
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger className="w-full h-8.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-extrabold text-slate-900 focus:bg-white focus:border-blue-600">
                  <SelectValue placeholder="Filter Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Status</SelectItem>
                  <SelectItem value="PENDING">Pending Review</SelectItem>
                  <SelectItem value="APPROVED">Approved (Disetujui)</SelectItem>
                  <SelectItem value="COMPLETED">Completed (Selesai)</SelectItem>
                  <SelectItem value="REJECTED">Rejected (Ditolak)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {isLoading ? (
            <Skeleton className="h-56 w-full rounded-xl" />
          ) : displayedWithdrawals.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700 min-w-[780px]">
                <thead className="bg-slate-50 text-slate-500 text-[10px] font-extrabold uppercase tracking-wider border-b border-slate-200/80">
                  <tr>
                    <th className="py-2.5 px-3 rounded-l-xl w-12 text-center">No.</th>
                    <th className="py-2.5 px-3">No. Referensi & Waktu</th>
                    <th className="py-2.5 px-3">Rekening Tujuan</th>
                    <th className="py-2.5 px-3">Nominal Penarikan (Rp)</th>
                    <th className="py-2.5 px-3">Status Pengajuan</th>
                    <th className="py-2.5 px-3 text-center">Bukti Transfer</th>
                    <th className="py-2.5 px-3 text-right rounded-r-xl">{isOwnerRole ? 'Aksi Owner' : 'Aksi Detail'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayedWithdrawals.map((item, idx) => {
                    const reqDate = item.requested_at || item.created_at;
                    let formattedDate = '-';
                    if (reqDate) {
                      try {
                        formattedDate = new Date(reqDate).toLocaleDateString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        });
                      } catch {
                        formattedDate = reqDate;
                      }
                    }

                    return (
                      <tr key={item.id} className="hover:bg-blue-50/30 transition-colors group">
                        <td className="py-2.5 px-3 text-center font-bold text-slate-500 text-xs">
                          {(currentPage - 1) * perPage + idx + 1}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-col">
                            <span className="font-black text-slate-900 group-hover:text-blue-700 transition-colors text-xs">
                              {item.reference_number || `#WD-${item.id}`}
                            </span>
                            {isOwnerRole && item.organizer_name && (
                              <span className="text-[10px] font-bold text-blue-700">
                                {item.organizer_name}
                              </span>
                            )}
                            <span className="text-[10px] text-slate-400 font-medium">
                              {formattedDate}
                            </span>
                          </div>
                        </td>

                        <td className="py-2.5 px-3">
                          <div className="flex flex-col text-[11px] space-y-0.5">
                            <span className="font-extrabold text-slate-900 text-xs">
                              {item.bank_name} — {item.account_number}
                            </span>
                            <span className="text-slate-500 font-semibold uppercase text-[10px]">
                              a.n. {item.account_holder_name}
                            </span>
                          </div>
                        </td>

                        <td className="py-2.5 px-3">
                          {(() => {
                            const breakdown = resolveWithdrawalBreakdown(item);
                            return (
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-black text-slate-900 text-xs">
                                    Rp {(item.net_amount || item.amount || 0).toLocaleString('id-ID')}
                                  </span>
                                  {getWithdrawalTypeBadge(item)}
                                </div>
                                {(breakdown.ticketSalesAmount > 0 || breakdown.taxAmount > 0) && (
                                  <div className="text-[10px] text-slate-500 font-semibold flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                    {breakdown.ticketSalesAmount > 0 && (
                                      <span>Tiket: Rp {breakdown.ticketSalesAmount.toLocaleString('id-ID')}</span>
                                    )}
                                    {breakdown.taxAmount > 0 && (
                                      <span className="text-amber-700">
                                        Pajak 5%: Rp {breakdown.taxAmount.toLocaleString('id-ID')}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </td>

                        <td className="py-2.5 px-3">{getStatusBadge(item.status)}</td>

                        <td className="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => setSelectedProofWithdrawal(item)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer shadow-2xs group/btn ${item.proof_of_transfer
                              ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                              : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200'
                              }`}
                            title="Klik untuk melihat Modal Bukti Transfer"
                          >
                            <MoreVertical className={`w-3.5 h-3.5 ${item.proof_of_transfer ? 'text-emerald-600' : 'text-slate-400'} group-hover/btn:scale-110 transition-transform`} />
                            <span className="text-[11px]">{item.proof_of_transfer ? 'Lihat Struk' : 'Bukti Transfer'}</span>
                            {item.proof_of_transfer && (
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                            )}
                          </button>
                        </td>

                        <td className="py-2.5 px-3 text-right flex items-center justify-end gap-1.5">
                          {!isOwnerRole && (
                            <button
                              type="button"
                              onClick={() => handleOpenDetailModal(item.id)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-[11px] transition-all cursor-pointer inline-flex items-center gap-1"
                            >
                              <Eye className="w-3 h-3" /> Detail
                            </button>
                          )}

                          {isOwnerRole && (
                            <button
                              type="button"
                              onClick={() => handleOpenOwnerActionModal(item)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer inline-flex items-center gap-1.5 shadow-xs ${item.status === 'PENDING'
                                  ? 'bg-amber-500 hover:bg-amber-600 text-white'
                                  : item.status === 'PROCESSING'
                                    ? 'bg-blue-600 hover:bg-blue-700 text-white'
                                    : item.status === 'COMPLETED'
                                      ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200'
                                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                                }`}
                            >
                              {item.status === 'COMPLETED' ? (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                  <span>Selesai (Lihat Detail)</span>
                                </>
                              ) : item.status === 'REJECTED' ? (
                                <>
                                  <XCircle className="w-3.5 h-3.5 text-rose-600" />
                                  <span>Ditolak (Lihat)</span>
                                </>
                              ) : (
                                <>
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                  <span>Proses Transfer</span>
                                </>
                              )}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-12 text-center text-slate-400 text-xs font-medium space-y-1 bg-slate-50 rounded-2xl border border-slate-200">
              <FileText className="w-8 h-8 text-slate-300 mx-auto" />
              <p>Belum ada riwayat penarikan dana yang sesuai dengan filter.</p>
            </div>
          )}

          {/* Pagination Controls - Selalu tampil saat ada data */}
          {withdrawals.length > 0 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3.5 mt-2 border-t border-slate-200/80 text-xs font-semibold text-slate-600">
              {/* Left Side: Summary and Per Page Selector */}
              <div className="flex items-center gap-3">
                <span className="text-slate-500 font-medium text-xs">
                  Menampilkan <span className="font-extrabold text-slate-900">{startItem}</span> -{' '}
                  <span className="font-extrabold text-slate-900">{endItem}</span> dari{' '}
                  <span className="font-extrabold text-slate-900">{totalItems}</span> data penarikan
                </span>

                <div className="hidden sm:flex items-center gap-1.5 pl-2 border-l border-slate-200">
                  <span className="text-slate-500 text-[11px]">Baris:</span>
                  <Select
                    value={String(perPage)}
                    onValueChange={(val) => {
                      setPerPage(Number(val));
                      setCurrentPage(1);
                    }}
                  >
                    <SelectTrigger className="w-[70px] h-8 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 focus:bg-white focus:border-blue-600">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="5">5</SelectItem>
                      <SelectItem value="10">10</SelectItem>
                      <SelectItem value="20">20</SelectItem>
                      <SelectItem value="50">50</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Right Side: Page Navigation Buttons */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={currentPage <= 1 || isLoading}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-2xs active:scale-95"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Sebelumnya</span>
                </button>

                <div className="px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-black shadow-2xs">
                  Halaman {currentPage} dari {effectiveLastPage}
                </div>

                <button
                  type="button"
                  disabled={currentPage >= effectiveLastPage || isLoading}
                  onClick={() => setCurrentPage((p) => Math.min(effectiveLastPage, p + 1))}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-2xs active:scale-95"
                >
                  <span>Berikutnya</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ================= MODAL TAMBAH / EDIT REKENING BANK ================= */}
      {isBankModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in-0">
          <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200">
            {/* Header Modal */}
            <div className="bg-gradient-to-r from-blue-700 to-indigo-700 p-6 text-white relative">
              <button
                type="button"
                onClick={() => setIsBankModalOpen(false)}
                className="absolute right-4 top-4 p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
              <h3 className="text-lg font-extrabold tracking-tight">
                {editingBankAccount ? 'Edit Rekening Bank' : 'Tambah Rekening Bank Baru'}
              </h3>
              <p className="text-xs text-blue-100 font-medium">
                Isi rincian nama bank, nomor rekening, dan nama pemilik rekening resmi.
              </p>
            </div>

            {bankFormError && (
              <div className="p-4 bg-rose-50 border-b border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{bankFormError}</span>
              </div>
            )}

            <form onSubmit={handleSubmitBank} className="p-6 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-extrabold text-slate-700 block">Pilih Nama Bank</label>
                <Select value={bankName} onValueChange={setBankName}>
                  <SelectTrigger className="w-full bg-slate-50 border border-slate-200 rounded-xl text-xs font-extrabold text-slate-900 focus:bg-white focus:border-blue-600">
                    <SelectValue placeholder="Pilih Nama Bank" />
                  </SelectTrigger>
                  <SelectContent>
                    {COMMON_BANKS.map((b) => (
                      <SelectItem key={b} value={b}>
                        {b}
                      </SelectItem>
                    ))}
                    <SelectItem value="Lainnya">Lainnya (Bank Lain)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {bankName === 'Lainnya' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-slate-700 block">Tuliskan Nama Bank</label>
                  <input
                    type="text"
                    required
                    value={customBankName}
                    onChange={(e) => setCustomBankName(e.target.value)}
                    placeholder="e.g. Bank Mega / Bank BTN"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-extrabold text-slate-900 focus:bg-white focus:border-blue-600 focus:outline-none"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-extrabold text-slate-700 block">Nomor Rekening</label>
                <input
                  type="text"
                  required
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder="e.g. 1234567890"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-extrabold text-slate-900 focus:bg-white focus:border-blue-600 focus:outline-none font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-extrabold text-slate-700 block">Atas Nama Pemilik Rekening</label>
                <input
                  type="text"
                  required
                  value={accountHolderName}
                  onChange={(e) => setAccountHolderName(e.target.value)}
                  placeholder="e.g. PT SOUNDWAVE EVENT ASIA"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-extrabold text-slate-900 focus:bg-white focus:border-blue-600 focus:outline-none uppercase"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="is_primary_checkbox"
                  checked={isPrimary}
                  onChange={(e) => setIsPrimary(e.target.checked)}
                  className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                />
                <label htmlFor="is_primary_checkbox" className="text-xs font-bold text-slate-700 cursor-pointer">
                  Jadikan sebagai Rekening Utama pencairan
                </label>
              </div>

              <div className="pt-4 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsBankModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold transition-all cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingBank}
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-md shadow-blue-600/20 transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isSubmittingBank ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" /> Menyimpan...
                    </>
                  ) : (
                    'Simpan Rekening Bank'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL PENGAJUAN PENARIKAN DANA ================= */}
      {isWithdrawModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in-0">
          <div className="relative w-full max-w-xl bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200 flex flex-col max-h-[92vh]">
            {/* Header Modal */}
            <div className="bg-gradient-to-r from-blue-700 to-indigo-700 p-5 sm:p-6 text-white relative shrink-0">
              <button
                type="button"
                onClick={() => setIsWithdrawModalOpen(false)}
                className="absolute right-4 top-4 p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              <h3 className="text-lg font-extrabold tracking-tight">Form Pengajuan Penarikan Dana</h3>
              <p className="text-xs text-blue-100 font-medium">
                Tentukan rekening tujuan dan nominal Penjualan Tiket serta Pajak {taxPercent}% yang ingin Anda cairkan.
              </p>
            </div>

            {withdrawalFormError && (
              <div className="p-3.5 sm:p-4 bg-rose-50 border-b border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2 shrink-0">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{withdrawalFormError}</span>
              </div>
            )}

            <form onSubmit={handleSubmitWithdrawal} className="flex flex-col flex-1 min-h-0">
              <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
                {/* Select Bank Account */}
                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-slate-700 block">
                    Pilih Rekening Bank Tujuan Pencairan <span className="text-rose-500">*</span>
                  </label>

                  {bankAccounts.length > 0 ? (
                    <Select value={selectedBankId} onValueChange={setSelectedBankId}>
                      <SelectTrigger className="w-full bg-slate-50 border border-slate-200 rounded-xl text-xs font-extrabold text-slate-900 focus:bg-white focus:border-blue-600">
                        <SelectValue placeholder="Pilih Rekening Bank" />
                      </SelectTrigger>
                      <SelectContent>
                        {bankAccounts.map((b) => (
                          <SelectItem key={b.id} value={String(b.id)}>
                            {b.bank_name} — {b.account_number} (a.n. {b.account_holder_name}){' '}
                            {b.is_primary ? '(Utama)' : ''}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold rounded-xl flex items-center justify-between">
                      <span>Belum ada rekening bank yang didaftarkan.</span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsWithdrawModalOpen(false);
                          handleOpenBankModal();
                        }}
                        className="text-blue-700 underline font-extrabold ml-2 cursor-pointer"
                      >
                        + Tambah Bank
                      </button>
                    </div>
                  )}
                </div>

                {/* Ringkasan Saldo Siap Dicairkan Milik EO (Hanya Tiket & Pajak 5%) */}
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="rounded-xl bg-white border border-blue-200/80 p-3">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-700 block">
                        Penjualan Tiket Siap
                      </span>
                      <span className="text-base font-black text-slate-900 block">
                        Rp {availableTicketSalesBalance.toLocaleString('id-ID')}
                      </span>
                      <span className="text-[10px] text-slate-500 font-medium block">
                        Dari total Rp {ticketSalesEntitlement.toLocaleString('id-ID')}
                      </span>
                    </div>
                    <div className="rounded-xl bg-white border border-amber-200/80 p-3">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700 block">
                        Pajak Daerah ({taxPercent}%) Siap
                      </span>
                      <span className="text-base font-black text-amber-800 block">
                        Rp {availableTaxBalance.toLocaleString('id-ID')}
                      </span>
                      <span className="text-[10px] text-amber-700/80 font-medium block">
                        Dari total Rp {taxTotal.toLocaleString('id-ID')}
                      </span>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-600 font-medium leading-relaxed">
                    Anda dapat menarik <strong className="text-blue-700">Penjualan Tiket</strong> dan{' '}
                    <strong className="text-amber-800">Pajak {taxPercent}%</strong> secara terpisah maupun sekaligus dalam satu pengajuan.
                  </p>
                  {pendingSettlementBalance > 0 && (
                    <div className="pt-1.5 border-t border-slate-200/80 text-[11px] font-semibold text-amber-800 flex items-start gap-1.5">
                      <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                      <span>
                        Terdapat <strong>Rp {pendingSettlementBalance.toLocaleString('id-ID')}</strong> ({pendingSettlementOrdersCount} transaksi terbaru) yang masih menunggu settlement pembayaran dan belum bisa ditarik saat ini.
                      </span>
                    </div>
                  )}
                </div>

                {/* Input 1: Nominal Penarikan Penjualan Tiket */}
                <div className="space-y-2 rounded-2xl border border-blue-100 bg-blue-50/30 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                    <label className="font-extrabold text-slate-800 flex items-center gap-1.5">
                      <Ticket className="w-3.5 h-3.5 text-blue-600" />
                      <span>Penarikan Penjualan Tiket (Rp)</span>
                    </label>
                    <span className="font-bold text-slate-500">
                      Siap:{' '}
                      <strong className="text-blue-700">
                        Rp {availableTicketSalesBalance.toLocaleString('id-ID')}
                      </strong>
                    </span>
                  </div>

                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 font-black text-slate-400 text-sm">
                      Rp
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={ticketSalesAmountDisplay}
                      onChange={handleTicketSalesAmountChange}
                      placeholder="0"
                      className={`w-full pl-11 pr-4 py-2.5 rounded-xl text-base font-black text-slate-900 focus:outline-none transition-all border ${
                        isTicketAmountExceeding
                          ? 'bg-rose-50 border-rose-400 focus:border-rose-600'
                          : 'bg-white border-slate-200 focus:border-blue-600'
                      }`}
                    />
                  </div>

                  {isTicketAmountExceeding && (
                    <p className="text-[11px] font-bold text-rose-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Melebihi saldo Penjualan Tiket siap dicairkan (maks. Rp {availableTicketSalesBalance.toLocaleString('id-ID')}).
                      </span>
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {availableTicketSalesBalance > 0 && (
                      <button
                        type="button"
                        onClick={() => handleSelectTicketSalesAmount(availableTicketSalesBalance)}
                        className="px-2.5 py-1 rounded-lg bg-blue-100 hover:bg-blue-200 text-blue-800 text-[11px] font-black border border-blue-300 transition-colors cursor-pointer"
                      >
                        Tarik Semua Tiket
                      </button>
                    )}
                    {ticketSalesAmountRaw > 0 && (
                      <button
                        type="button"
                        onClick={() => handleSelectTicketSalesAmount(0)}
                        className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold transition-colors cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>

                {/* Input 2: Nominal Penarikan Pajak Daerah 5% */}
                <div className="space-y-2 rounded-2xl border border-amber-200/80 bg-amber-50/40 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                    <label className="font-extrabold text-slate-800 flex items-center gap-1.5">
                      <Percent className="w-3.5 h-3.5 text-amber-600" />
                      <span>Penarikan Pajak Daerah {taxPercent}% (Rp)</span>
                    </label>
                    <span className="font-bold text-slate-500">
                      Siap:{' '}
                      <strong className="text-amber-800">
                        Rp {availableTaxBalance.toLocaleString('id-ID')}
                      </strong>
                    </span>
                  </div>

                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 font-black text-slate-400 text-sm">
                      Rp
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      disabled={availableTaxBalance <= 0}
                      value={taxAmountDisplay}
                      onChange={handleTaxAmountChange}
                      placeholder={availableTaxBalance > 0 ? '0' : 'Saldo pajak belum tersedia'}
                      className={`w-full pl-11 pr-4 py-2.5 rounded-xl text-base font-black text-slate-900 focus:outline-none transition-all border disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed ${
                        isTaxAmountExceeding
                          ? 'bg-rose-50 border-rose-400 focus:border-rose-600'
                          : 'bg-white border-amber-200 focus:border-amber-500'
                      }`}
                    />
                  </div>

                  {isTaxAmountExceeding && (
                    <p className="text-[11px] font-bold text-rose-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Melebihi saldo Pajak {taxPercent}% siap dicairkan (maks. Rp {availableTaxBalance.toLocaleString('id-ID')}).
                      </span>
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {availableTaxBalance > 0 ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleSelectTaxAmount(availableTaxBalance)}
                          className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-[11px] font-black border border-amber-300 transition-colors cursor-pointer"
                        >
                          Tarik Semua Pajak {taxPercent}%
                        </button>
                        {taxAmountRaw > 0 && (
                          <button
                            type="button"
                            onClick={() => handleSelectTaxAmount(0)}
                            className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold transition-colors cursor-pointer"
                          >
                            Reset
                          </button>
                        )}
                      </>
                    ) : (
                      <span className="text-[11px] text-amber-800/80 font-medium">
                        Saldo Pajak {taxPercent}% akan terisi otomatis dari transaksi tiket berbayar.
                      </span>
                    )}
                  </div>
                </div>

                {/* One-click withdraw all allowed EO funds */}
                {availableBalance > 0 && (
                  <button
                    type="button"
                    onClick={handleWithdrawAllAvailable}
                    className="w-full py-2 px-3 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-extrabold border border-blue-200 transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    <span>
                      Tarik Semua Saldo Siap (Tiket + Pajak {taxPercent}% = Rp {availableBalance.toLocaleString('id-ID')})
                    </span>
                  </button>
                )}

                {/* Live Financial Calculation Breakdown Table (Hanya Saldo EO) */}
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-slate-600 font-medium">
                    <span>
                      Penarikan Penjualan Tiket{' '}
                      <span className="text-[10px] text-slate-400">
                        (Sisa: Rp {remainingTicketSalesAfter.toLocaleString('id-ID')})
                      </span>
                    </span>
                    <span className="font-bold text-slate-900">
                      Rp {ticketSalesAmountRaw.toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-600 font-medium">
                    <span>
                      Penarikan Pajak Daerah ({taxPercent}%){' '}
                      <span className="text-[10px] text-slate-400">
                        (Sisa: Rp {remainingTaxAfter.toLocaleString('id-ID')})
                      </span>
                    </span>
                    <span className="font-bold text-amber-700">
                      Rp {taxAmountRaw.toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-600 font-medium">
                    <span>Biaya Admin Transfer Bank</span>
                    <span className="font-bold text-emerald-600">Rp 0 (Bebas Biaya)</span>
                  </div>
                  <div className="pt-2 border-t border-slate-200 flex items-center justify-between font-black text-slate-900 text-sm">
                    <span>Total Net Diterima</span>
                    <span className="text-blue-700">
                      Rp {totalWithdrawAmount.toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 font-semibold">
                    <span>Sisa Saldo Setelah Pengajuan Ini</span>
                    <span className="text-slate-700 font-bold">
                      Rp {remainingTotalAfter.toLocaleString('id-ID')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Submit Action (Fixed Footer) */}
              <div className="p-4 sm:p-5 border-t border-slate-200 bg-slate-50/90 flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsWithdrawModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold transition-all cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={
                    isSubmittingWithdrawal ||
                    totalWithdrawAmount < 10000 ||
                    !selectedBankId ||
                    isTicketAmountExceeding ||
                    isTaxAmountExceeding ||
                    totalWithdrawAmount > availableBalance
                  }
                  className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-md shadow-blue-600/20 transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmittingWithdrawal ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" /> Mengirim Pengajuan...
                    </>
                  ) : isTicketAmountExceeding ? (
                    'Melebihi Saldo Penjualan Tiket'
                  ) : isTaxAmountExceeding ? (
                    `Melebihi Saldo Local Tax ${taxPercent}%`
                  ) : totalWithdrawAmount > availableBalance && availableBalance < 10000 ? (
                    'Saldo Habis / Rp 0'
                  ) : totalWithdrawAmount > availableBalance ? (
                    'Saldo Tidak Cukup'
                  ) : (
                    <>
                      <Send className="w-4 h-4" /> Konfirmasi &amp; Kirim Pengajuan
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL DETAIL PENARIKAN DANA EO ================= */}
      {(selectedWithdrawalDetail || isLoadingDetail) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in-0">
          <div className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200">
            {/* Header Modal */}
            <div className="bg-gradient-to-r from-blue-700 to-indigo-700 p-6 text-white relative">
              <button
                type="button"
                onClick={() => setSelectedWithdrawalDetail(null)}
                className="absolute right-4 top-4 p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-2 mb-1">
                <FileText className="w-4 h-4 text-blue-200" />
                <span className="text-xs font-extrabold uppercase tracking-wider text-blue-100">
                  Detail Transaksi Penarikan Dana
                </span>
              </div>
              <h3 className="text-xl font-black tracking-tight">
                {selectedWithdrawalDetail?.reference_number || 'Detail Penarikan'}
              </h3>
            </div>

            {isLoadingDetail ? (
              <div className="p-8 space-y-4">
                <Skeleton className="h-6 w-48 rounded-xl" />
                <Skeleton className="h-24 w-full rounded-2xl" />
                <Skeleton className="h-32 w-full rounded-2xl" />
              </div>
            ) : selectedWithdrawalDetail ? (
              <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
                {/* Status Stepper / Progress Timeline */}
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-slate-500 uppercase tracking-wider">
                      Status Transaksi
                    </span>
                    {getStatusBadge(selectedWithdrawalDetail.status)}
                  </div>

                  {/* Visual Stepper */}
                  <div className="grid grid-cols-3 gap-2 text-center pt-2">
                    <div
                      className={`p-2 rounded-xl border text-[10px] font-extrabold ${selectedWithdrawalDetail.status === 'PENDING' ||
                        selectedWithdrawalDetail.status === 'APPROVED' ||
                        selectedWithdrawalDetail.status === 'COMPLETED'
                        ? 'bg-blue-50 border-blue-300 text-blue-800'
                        : 'bg-slate-100 border-slate-200 text-slate-400'
                        }`}
                    >
                      1. Pengajuan
                    </div>
                    <div
                      className={`p-2 rounded-xl border text-[10px] font-extrabold ${selectedWithdrawalDetail.status === 'APPROVED' ||
                        selectedWithdrawalDetail.status === 'COMPLETED'
                        ? 'bg-blue-50 border-blue-300 text-blue-800'
                        : selectedWithdrawalDetail.status === 'PENDING'
                          ? 'bg-amber-50 border-amber-300 text-amber-800'
                          : 'bg-slate-100 border-slate-200 text-slate-400'
                        }`}
                    >
                      2. Review Owner
                    </div>
                    <div
                      className={`p-2 rounded-xl border text-[10px] font-extrabold ${selectedWithdrawalDetail.status === 'COMPLETED'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : selectedWithdrawalDetail.status === 'REJECTED'
                          ? 'bg-rose-50 border-rose-300 text-rose-800'
                          : 'bg-slate-100 border-slate-200 text-slate-400'
                        }`}
                    >
                      3. Transfer Dana
                    </div>
                  </div>
                </div>

                {/* Amount & Bank Breakdown */}
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-blue-50/50 border border-blue-100 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider block">
                          Nominal Pencairan Net
                        </span>
                        <span className="text-2xl font-black text-blue-700">
                          Rp {(selectedWithdrawalDetail.net_amount || selectedWithdrawalDetail.amount).toLocaleString('id-ID')}
                        </span>
                      </div>
                      <div className="flex flex-col items-end gap-1.5">
                        <div className="p-3 rounded-2xl bg-blue-600 text-white">
                          <Wallet className="w-6 h-6" />
                        </div>
                        {getWithdrawalTypeBadge(selectedWithdrawalDetail)}
                      </div>
                    </div>

                    {(() => {
                      const detailBreakdown = resolveWithdrawalBreakdown(selectedWithdrawalDetail);
                      return (
                        <div className="pt-2.5 border-t border-blue-100 grid grid-cols-2 gap-2 text-xs">
                          <div className="rounded-xl bg-white/90 border border-blue-100 p-2.5">
                            <span className="text-[10px] font-bold text-slate-500 block">Penjualan Tiket</span>
                            <span className="font-black text-slate-900">
                              Rp {detailBreakdown.ticketSalesAmount.toLocaleString('id-ID')}
                            </span>
                          </div>
                          <div className="rounded-xl bg-white/90 border border-amber-200/80 p-2.5">
                            <span className="text-[10px] font-bold text-amber-700 block">Pajak Daerah 5%</span>
                            <span className="font-black text-amber-800">
                              Rp {detailBreakdown.taxAmount.toLocaleString('id-ID')}
                            </span>
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                    <div className="flex items-center justify-between text-slate-600">
                      <span>Bank Tujuan</span>
                      <span className="font-bold text-slate-900">{selectedWithdrawalDetail.bank_name}</span>
                    </div>
                    <div className="flex items-center justify-between text-slate-600">
                      <span>Nomor Rekening</span>
                      <span className="font-mono font-bold text-slate-900">
                        {selectedWithdrawalDetail.account_number}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-slate-600">
                      <span>Atas Nama Pemilik</span>
                      <span className="font-extrabold text-slate-900 uppercase">
                        {selectedWithdrawalDetail.account_holder_name}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Proof of Transfer Preview */}
                {selectedWithdrawalDetail.proof_of_transfer ? (
                  <div className="space-y-3 p-4 rounded-2xl bg-gradient-to-br from-emerald-50/80 via-white to-teal-50/40 border border-emerald-200 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
                          <CheckCircle2 className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="text-xs font-black text-slate-900 uppercase tracking-wider block">
                            Tanda Terima & Bukti Transfer Bank
                          </span>
                          <span className="text-[10px] text-slate-500 font-medium">
                            Diunggah resmi oleh Platform Super Admin / Owner
                          </span>
                        </div>
                      </div>
                      <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                        Dana Berhasil Ditransfer
                      </span>
                    </div>

                    {(() => {
                      const proofUrl = getPhotoUrl(selectedWithdrawalDetail.proof_of_transfer);
                      const isPdf = isPdfFile(selectedWithdrawalDetail.proof_of_transfer);

                      return (
                        <>
                          <div className="relative rounded-xl overflow-hidden border border-emerald-200/80 bg-slate-950 flex flex-col items-center justify-center p-2.5">
                            {isPdf ? (
                              <div className="w-full flex flex-col items-center justify-center py-2 px-1 text-center bg-slate-900 rounded-lg">
                                <div className="flex items-center gap-2 mb-2">
                                  <div className="w-6 h-6 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-500 flex items-center justify-center">
                                    <FileText className="w-3.5 h-3.5" />
                                  </div>
                                  <span className="text-xs font-bold text-white">
                                    Dokumen Bukti Transfer (PDF)
                                  </span>
                                </div>
                                <div className="w-full rounded-lg overflow-hidden border border-slate-800 bg-white">
                                  <iframe
                                    src={`${proofUrl}#toolbar=0`}
                                    className="w-full h-64 border-0"
                                    title="Preview PDF Bukti Transfer"
                                  />
                                </div>
                              </div>
                            ) : (
                              <img
                                src={proofUrl || undefined}
                                alt="Bukti Transfer Penarikan"
                                className="max-h-64 object-contain rounded-lg shadow-md"
                              />
                            )}
                          </div>

                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-emerald-100">
                            <span className="text-[11px] font-medium text-slate-500">
                              Waktu Transfer:{' '}
                              <strong className="text-slate-800 font-bold">
                                {selectedWithdrawalDetail.processed_at
                                  ? new Date(selectedWithdrawalDetail.processed_at).toLocaleString('id-ID', {
                                    day: '2-digit',
                                    month: 'short',
                                    year: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                  : '-'}
                              </strong>
                            </span>

                            <a
                              href={proofUrl || '#'}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-emerald-500 text-slate-800 hover:text-emerald-700 text-xs font-bold shadow-2xs transition-all cursor-pointer"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              {isPdf ? 'Buka Dokumen PDF' : 'Lihat Struk Ukuran Penuh'}
                            </a>
                          </div>
                        </>
                      );
                    })()}
                  </div>
                ) : (
                  selectedWithdrawalDetail.status === 'COMPLETED' ? null : (
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-500 text-xs flex items-center gap-2.5">
                      <Clock className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>
                        Tanda terima bukti transfer resmi akan otomatis tampil di sini setelah Owner mentransfer dana ke rekening Anda.
                      </span>
                    </div>
                  )
                )}

                {/* Rejection Reason */}
                {selectedWithdrawalDetail.status === 'REJECTED' && selectedWithdrawalDetail.rejection_reason && (
                  <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs space-y-1">
                    <span className="font-extrabold block text-rose-700">Alasan Penolakan Owner:</span>
                    <p className="font-medium text-slate-700 leading-relaxed">
                      {selectedWithdrawalDetail.rejection_reason}
                    </p>
                  </div>
                )}

                {/* Close Action */}
                <div className="pt-3 border-t border-slate-100 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setSelectedWithdrawalDetail(null)}
                    className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs cursor-pointer"
                  >
                    Tutup Detail
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* ================= MODAL OWNER APPROVAL & TRANSFER (PAYOUT CONSOLE) ================= */}
      {isOwnerActionModalOpen && selectedOwnerWithdrawal && (() => {
        const isCompleted = selectedOwnerWithdrawal.status === 'COMPLETED';
        const isRejected = selectedOwnerWithdrawal.status === 'REJECTED';
        const isReadOnly = isCompleted || isRejected;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/75 backdrop-blur-sm animate-in fade-in-0">
            <div className="relative w-full max-w-xl bg-white rounded-3xl shadow-2xl border border-slate-200 flex flex-col max-h-[85vh] sm:max-h-[88vh] overflow-hidden animate-in zoom-in-95 duration-200">
              {/* Header Modal (Fixed Top) */}
              <div className="flex items-center justify-between border-b border-slate-100 p-4 sm:p-5 shrink-0 bg-white">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-black uppercase tracking-wider">
                    <ShieldCheck className="w-3 h-3" /> Owner Approval & Transfer Console
                  </div>
                  <h3 className="text-base sm:text-lg font-black text-slate-900">
                    Verifikasi Penarikan #{selectedOwnerWithdrawal.reference_number || selectedOwnerWithdrawal.id}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOwnerActionModalOpen(false)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                  title="Tutup Modal"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Body Modal (Scrollable Content with min-h-0) */}
              <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
                {/* Completed Banner */}
                {isCompleted && (
                  <div className="p-4 rounded-2xl bg-emerald-50/90 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-3 shadow-2xs">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-black text-sm text-emerald-950">
                          Pencairan Dana Telah Selesai (COMPLETED)
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-200/70 text-emerald-800 text-[10px] font-extrabold uppercase">
                          Terkunci
                        </span>
                      </div>
                      <p className="text-xs text-emerald-800 font-medium leading-relaxed">
                        Dana sebesar <strong className="text-emerald-950">Rp {(selectedOwnerWithdrawal.net_amount || selectedOwnerWithdrawal.amount || 0).toLocaleString('id-ID')}</strong> telah berhasil ditransfer ke rekening EO pada{' '}
                        <strong className="text-emerald-950">
                          {selectedOwnerWithdrawal.processed_at
                            ? new Date(selectedOwnerWithdrawal.processed_at).toLocaleString('id-ID', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                            : 'Selesai'}
                        </strong>. Bukti transfer sudah tersimpan permanen dan status terkunci (tidak dapat diubah).
                      </p>
                    </div>
                  </div>
                )}

                {/* Rejected Banner */}
                {isRejected && (
                  <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-3">
                    <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <span className="font-black block text-sm">Pengajuan Ditolak (REJECTED)</span>
                      <p className="text-xs text-rose-700 font-medium">
                        Alasan: {selectedOwnerWithdrawal.rejection_reason || 'Tidak ada alasan khusus.'}
                      </p>
                    </div>
                  </div>
                )}

                {/* Error Banner */}
                {ownerActionError && (
                  <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{ownerActionError}</span>
                  </div>
                )}

                {/* Target EO Bank Info Box */}
                <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-br from-blue-50/80 via-indigo-50/40 to-white border border-blue-200/90 space-y-2.5 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-blue-600">
                      Rekening Tujuan Transfer EO (Bank / DOKU Payout)
                    </span>
                    {getWithdrawalTypeBadge(selectedOwnerWithdrawal)}
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-slate-400 font-bold block text-[11px]">Bank Tujuan</span>
                      <span className="font-black text-slate-900 text-sm">
                        {selectedOwnerWithdrawal.bank_name}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 font-bold block text-[11px]">Nomor Rekening</span>
                      <span className="font-black text-slate-900 font-mono text-sm">
                        {selectedOwnerWithdrawal.account_number}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 font-bold block text-[11px]">Atas Nama Pemilik</span>
                      <span className="font-extrabold text-slate-900 uppercase">
                        {selectedOwnerWithdrawal.account_holder_name}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 font-bold block text-[11px]">Total Net Payout</span>
                      <span className="font-black text-emerald-600 text-base">
                        Rp {(selectedOwnerWithdrawal.net_amount || selectedOwnerWithdrawal.amount || 0).toLocaleString('id-ID')}
                      </span>
                    </div>
                  </div>

                  {(() => {
                    const ownerBreakdown = resolveWithdrawalBreakdown(selectedOwnerWithdrawal);
                    return (
                      <div className="pt-2.5 border-t border-blue-100 grid grid-cols-2 gap-2 text-xs">
                        <div className="rounded-xl bg-white border border-slate-200/80 p-2.5">
                          <span className="text-[10px] font-bold text-slate-500 block">Porsi Penjualan Tiket</span>
                          <span className="font-black text-slate-900">
                            Rp {ownerBreakdown.ticketSalesAmount.toLocaleString('id-ID')}
                          </span>
                        </div>
                        <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 p-2.5">
                          <span className="text-[10px] font-bold text-amber-800 block">Porsi Pajak Daerah 5%</span>
                          <span className="font-black text-amber-900">
                            Rp {ownerBreakdown.taxAmount.toLocaleString('id-ID')}
                          </span>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Per-EO Allocation Verification Box (100% Tiket, Local Tax 5%, Biaya Platform Riil Terkunci) */}
                {selectedOwnerWithdrawal.organizer_balance && (() => {
                  const eoBal = selectedOwnerWithdrawal.organizer_balance;
                  const eoGross = eoBal.ticket_sales_gross ?? eoBal.total_revenue ?? 0;
                  const eoPlatformFee = eoBal.platform_fee_total ?? eoBal.platform_reserve_amount ?? 0;
                  const eoPlatformPct =
                    eoBal.platform_reserve_percentage ??
                    (eoGross > 0 ? Number(((eoPlatformFee / eoGross) * 100).toFixed(2)) : 0);
                  const eoTicketEntitlement = eoBal.ticket_sales_entitlement ?? eoGross;
                  const eoAvailTicket = eoBal.available_ticket_sales_balance ?? 0;
                  const eoTaxPct = eoBal.tax_percentage ?? TAX_PERCENT_DEFAULT;
                  const eoTaxTotal = eoBal.tax_total ?? 0;
                  const eoAvailTax = eoBal.available_tax_balance ?? 0;
                  const eoGrossCollected =
                    eoBal.total_gross_collected ?? eoGross + eoTaxTotal + eoPlatformFee;

                  return (
                    <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-700">
                          Perhitungan Saldo EO{selectedOwnerWithdrawal.organizer_name ? ` — ${selectedOwnerWithdrawal.organizer_name}` : ''}
                        </span>
                        <span className="text-[10px] font-bold text-slate-500">
                          Bruto Pembeli: Rp {eoGrossCollected.toLocaleString('id-ID')}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div className="rounded-xl bg-white border border-blue-200/80 p-2.5">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-700 block">
                            Penjualan Tiket (100%)
                          </span>
                          <span className="text-sm font-black text-slate-900 block">
                            Rp {eoAvailTicket.toLocaleString('id-ID')}
                          </span>
                          <span className="text-[10px] text-slate-500 font-semibold block">
                            Sisa dari total Rp {eoTicketEntitlement.toLocaleString('id-ID')}
                          </span>
                        </div>

                        <div className="rounded-xl bg-white border border-amber-200/80 p-2.5">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700 block">
                            Local Tax ({eoTaxPct}%)
                          </span>
                          <span className="text-sm font-black text-amber-800 block">
                            Rp {eoAvailTax.toLocaleString('id-ID')}
                          </span>
                          <span className="text-[10px] text-amber-700/80 font-semibold block">
                            Sisa dari total Rp {eoTaxTotal.toLocaleString('id-ID')}
                          </span>
                        </div>

                        <div className="rounded-xl bg-emerald-50 border border-emerald-200/90 p-2.5">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 flex items-center gap-1">
                            <Lock className="w-3 h-3" /> Biaya Platform (~{eoPlatformPct}%)
                          </span>
                          <span className="text-sm font-black text-emerald-900 block">
                            Rp {eoPlatformFee.toLocaleString('id-ID')}
                          </span>
                          <span className="text-[10px] text-emerald-700 font-semibold block">
                            Hak aplikasi terkunci
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Bukti Transfer Display / Upload Zone */}
                {isReadOnly ? (
                  /* READ-ONLY PROOF DISPLAY FOR COMPLETED WITHDRAWAL */
                  proofPreviewUrl ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5 text-[11px]">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Struk / Bukti Transfer Tersimpan:
                        </span>
                        <a
                          href={proofPreviewUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 font-bold text-[11px]"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Buka Layar Penuh
                        </a>
                      </div>

                      {(() => {
                        const isPdf = isPdfFile(proofPreviewUrl);
                        return (
                          <div className="relative rounded-2xl overflow-hidden border border-emerald-200/90 bg-slate-950 p-2 flex flex-col items-center justify-center">
                            {isPdf ? (
                              <div className="w-full flex flex-col items-center justify-center py-2 px-1 text-center bg-slate-900 rounded-xl">
                                <div className="flex items-center gap-2 mb-2">
                                  <div className="w-6 h-6 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-500 flex items-center justify-center">
                                    <FileText className="w-3.5 h-3.5" />
                                  </div>
                                  <span className="text-xs font-bold text-white">
                                    Dokumen Bukti Transfer (PDF)
                                  </span>
                                </div>
                                <div className="w-full rounded-lg overflow-hidden border border-slate-800 bg-white">
                                  <iframe
                                    src={`${proofPreviewUrl}#toolbar=0`}
                                    className="w-full h-64 border-0"
                                    title="Preview PDF Bukti Transfer"
                                  />
                                </div>
                              </div>
                            ) : (
                              <img
                                src={proofPreviewUrl}
                                alt="Bukti Transfer"
                                className="max-h-60 sm:max-h-72 w-full object-contain rounded-xl shadow-md"
                              />
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-slate-500 text-xs text-center">
                      Tidak ada gambar struk yang dilampirkan.
                    </div>
                  )
                ) : (
                  /* EDITABLE FORM INPUTS FOR PENDING / PROCESSING WITHDRAWAL */
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-extrabold text-slate-900 block">
                          Unggah Bukti / Tanda Terima Transfer Bank (Struk / Proof)
                        </label>
                        <span className="text-[10px] font-bold text-slate-400">Maks. 10MB (JPG, PNG, PDF)</span>
                      </div>

                      {proofPreviewUrl ? (
                        <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-950 p-2 flex flex-col items-center justify-center">
                          {isPdfFile(proofPreviewUrl, proofOfTransferFile) ? (
                            <div className="w-full flex flex-col items-center justify-center py-2 px-1 bg-slate-900 rounded-xl">
                              <div className="flex items-center justify-between w-full px-2 mb-2 pr-32">
                                <div className="flex items-center gap-2 min-w-0">
                                  <div className="w-6 h-6 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-500 flex items-center justify-center shrink-0">
                                    <FileText className="w-3.5 h-3.5" />
                                  </div>
                                  <span className="text-xs font-bold text-white truncate">
                                    {proofOfTransferFile?.name || 'Dokumen Bukti Transfer (PDF)'}
                                  </span>
                                </div>
                                <span className="text-[10px] text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20 shrink-0">
                                  PDF Siap
                                </span>
                              </div>
                              <div className="w-full rounded-lg overflow-hidden border border-slate-800 bg-white">
                                <iframe
                                  src={`${proofPreviewUrl}#toolbar=0`}
                                  className="w-full h-56 sm:h-64 border-0"
                                  title="Preview PDF Bukti Transfer"
                                />
                              </div>
                            </div>
                          ) : (
                            <img
                              src={proofPreviewUrl}
                              alt="Preview Bukti Transfer"
                              className="max-h-48 sm:max-h-52 w-full object-contain rounded-xl"
                            />
                          )}
                          <div className="absolute top-3 right-3 flex items-center gap-2 z-10">
                            <button
                              type="button"
                              disabled={isSubmittingOwnerAction}
                              onClick={handleRemoveProofFile}
                              className="px-3 py-1.5 rounded-xl bg-rose-600/90 hover:bg-rose-700 text-white text-xs font-bold shadow-md transition-all flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <X className="w-3.5 h-3.5" /> Ganti / Hapus Struk
                            </button>
                          </div>
                        </div>
                      ) : (
                        <label className="border-2 border-dashed border-slate-300 hover:border-blue-500 hover:bg-blue-50/40 rounded-2xl p-5 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all text-center group bg-slate-50/50">
                          <div className="w-10 h-10 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center group-hover:scale-110 transition-transform shadow-xs">
                            <Upload className="w-5 h-5" />
                          </div>
                          <div>
                            <span className="text-xs font-black text-slate-900 group-hover:text-blue-600 transition-colors block">
                              Pilih File Gambar Bukti Transfer (Struk m-Banking / ATM)
                            </span>
                            <span className="text-[11px] text-slate-400 font-medium">
                              Klik atau seret file gambar/struk ke kotak ini
                            </span>
                          </div>
                          <input
                            type="file"
                            accept="image/*,.pdf"
                            disabled={isSubmittingOwnerAction}
                            onChange={handleProofFileChange}
                            className="hidden"
                          />
                        </label>
                      )}

                      {/* Alternatif Input URL Gambar */}
                      <div className="pt-0.5">
                        <details className="text-[11px] text-slate-500 cursor-pointer group">
                          <summary className="font-bold hover:text-slate-800 transition-colors list-none flex items-center gap-1">
                            <span>🔗</span>
                            <span className="underline decoration-slate-300 underline-offset-2">Atau ingin tempel link URL gambar bukti transfer secara manual?</span>
                          </summary>
                          <div className="mt-2 space-y-1">
                            <input
                              type="text"
                              disabled={isSubmittingOwnerAction}
                              value={proofOfTransferUrl}
                              onChange={(e) => {
                                setProofOfTransferUrl(e.target.value);
                                if (e.target.value.trim().startsWith('http')) {
                                  setProofPreviewUrl(e.target.value.trim());
                                }
                              }}
                              placeholder="https://metix-api.lufexa.id/storage/proofs/bukti-transfer-123.jpg"
                              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium text-slate-900 focus:bg-white focus:border-blue-600 focus:outline-none disabled:opacity-50"
                            />
                          </div>
                        </details>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-extrabold text-slate-900 block">
                        Alasan Penolakan (Hanya jika menolak pengajuan)
                      </label>
                      <textarea
                        rows={2}
                        disabled={isSubmittingOwnerAction}
                        value={rejectionReasonInput}
                        onChange={(e) => setRejectionReasonInput(e.target.value)}
                        placeholder="Contoh: Nomor rekening tidak cocok dengan nama pemilik akun..."
                        className="w-full px-4 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium text-slate-900 focus:bg-white focus:border-rose-500 focus:outline-none disabled:opacity-50"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Footer Modal (Fixed Bottom - Never cut off) */}
              <div className="p-4 sm:p-5 border-t border-slate-200 bg-slate-50/95 shrink-0 z-10 shadow-xs">
                {isReadOnly ? (
                  <div className="flex items-center justify-between w-full">
                    <span className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500"></span> Transaksi Selesai & Terkunci
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsOwnerActionModalOpen(false)}
                      className="px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs transition-all cursor-pointer shadow-sm flex items-center gap-1.5"
                    >
                      Kembali
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                    <button
                      type="button"
                      disabled={isSubmittingOwnerAction}
                      onClick={handleOwnerReject}
                      className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-extrabold text-xs border border-rose-200 transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <XCircle className="w-4 h-4 text-rose-600" /> Tolak Penarikan
                    </button>

                    <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                      {selectedOwnerWithdrawal.status === 'PENDING' && (
                        <button
                          type="button"
                          disabled={isSubmittingOwnerAction}
                          onClick={handleOwnerApprove}
                          className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-xs shadow-sm transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
                        >
                          {isSubmittingOwnerAction ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <>
                              <Clock className="w-4 h-4" /> Set Processing
                            </>
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isSubmittingOwnerAction}
                        onClick={handleOwnerComplete}
                        className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-md shadow-emerald-600/20 transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        {isSubmittingOwnerAction ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" /> Menyimpan & Mengirim...
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-4 h-4" /> Selesaikan & Kirim Bukti
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* ================= MODAL KONFIRMASI HAPUS REKENING ================= */}
      {deletingBankTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in-0">
          <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl p-6 border border-slate-200 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto border border-rose-200">
              <Trash2 className="w-7 h-7" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-lg font-extrabold text-slate-900">Hapus Rekening Bank?</h3>
              <p className="text-xs text-slate-500 font-medium">
                Apakah Anda yakin ingin menghapus rekening <strong className="text-slate-900">{deletingBankTarget.bank_name} ({deletingBankTarget.account_number})</strong>?
              </p>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setDeletingBankTarget(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold transition-all cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeletingBank}
                onClick={handleConfirmDeleteBank}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-md shadow-rose-600/20 disabled:opacity-50"
              >
                {isDeletingBank ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Menghapus...
                  </>
                ) : (
                  'Ya, Hapus Rekening'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ================= MODAL BUKTI TRANSFER (PROOF OF TRANSFER MODAL) ================= */}
      {selectedProofWithdrawal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in-0 overflow-y-auto">
          <div className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-8 animate-in zoom-in-95 duration-200">
            {/* Header Modal */}
            <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 text-white p-5 sm:p-6 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-blue-500/20 border border-blue-400/30 flex items-center justify-center text-blue-300 shadow-inner">
                  <Receipt className="w-5 h-5 text-blue-400" />
                </div>
                <div>
                  <h3 className="text-base font-black tracking-tight text-white flex items-center gap-2">
                    Bukti Transfer Dana
                  </h3>
                  <p className="text-xs text-blue-200/80 font-medium">
                    No. Ref: <span className="font-mono font-bold text-white">{selectedProofWithdrawal.reference_number || `#WD-${selectedProofWithdrawal.id}`}</span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedProofWithdrawal(null)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white/80 hover:text-white flex items-center justify-center transition-all cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Content Body */}
            <div className="p-5 sm:p-6 space-y-5">
              {/* Ringkasan Payout */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-[10px] text-slate-400 font-extrabold uppercase tracking-wider block">
                    Rekening Tujuan
                  </span>
                  <span className="font-extrabold text-slate-900 block mt-0.5">
                    {selectedProofWithdrawal.bank_name}
                  </span>
                  <span className="font-mono text-slate-600 text-[11px] block">
                    {selectedProofWithdrawal.account_number}
                  </span>
                  <span className="text-[10px] text-slate-500 uppercase font-semibold block">
                    a.n. {selectedProofWithdrawal.account_holder_name}
                  </span>
                </div>

                <div className="text-right flex flex-col justify-between items-end">
                  <div>
                    <span className="text-[10px] text-slate-400 font-extrabold uppercase tracking-wider block">
                      Nominal Ditransfer
                    </span>
                    <span className="text-base sm:text-lg font-black text-emerald-600 block mt-0.5">
                      Rp {(selectedProofWithdrawal.net_amount || selectedProofWithdrawal.amount || 0).toLocaleString('id-ID')}
                    </span>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center justify-end gap-1.5">
                    {getWithdrawalTypeBadge(selectedProofWithdrawal)}
                    {getStatusBadge(selectedProofWithdrawal.status)}
                  </div>
                </div>

                {(() => {
                  const proofBreakdown = resolveWithdrawalBreakdown(selectedProofWithdrawal);
                  return (
                    <div className="col-span-2 pt-2.5 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-600 font-semibold">
                        Penjualan Tiket:{' '}
                        <strong className="text-slate-900">
                          Rp {proofBreakdown.ticketSalesAmount.toLocaleString('id-ID')}
                        </strong>
                      </span>
                      <span className="text-amber-800 font-semibold">
                        Pajak 5%:{' '}
                        <strong className="text-amber-900">
                          Rp {proofBreakdown.taxAmount.toLocaleString('id-ID')}
                        </strong>
                      </span>
                    </div>
                  );
                })()}
              </div>

              {/* Area Bukti Transfer Gambar */}
              {selectedProofWithdrawal.proof_of_transfer ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-extrabold text-slate-800 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Struk / Bukti Transfer Resmi
                    </span>
                    <span className="text-[11px] text-slate-400 font-medium">
                      {selectedProofWithdrawal.processed_at
                        ? new Date(selectedProofWithdrawal.processed_at).toLocaleString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                        : 'Selesai Diproses'}
                    </span>
                  </div>

                  {(() => {
                    const proofUrl = getPhotoUrl(selectedProofWithdrawal.proof_of_transfer);
                    const isPdf = isPdfFile(selectedProofWithdrawal.proof_of_transfer);

                    return (
                      <>
                        {/* Frame Struk (Gambar atau PDF) */}
                        <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-950 flex flex-col items-center justify-center p-3 group">
                          {isPdf ? (
                            <div className="w-full flex flex-col items-center justify-center py-4 px-3 text-center bg-slate-900 rounded-xl border border-slate-800">
                              <div className="w-12 h-12 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-500 flex items-center justify-center mb-2 shadow-inner">
                                <FileText className="w-6 h-6" />
                              </div>
                              <h5 className="text-xs font-bold text-white mb-0.5">
                                Dokumen Bukti Transfer (PDF)
                              </h5>
                              <p className="text-[11px] text-slate-400 max-w-xs mb-3">
                                Bukti transfer ini berupa dokumen PDF.
                              </p>
                              {/* Embedded PDF iframe preview */}
                              <div className="w-full rounded-lg overflow-hidden border border-slate-800 bg-white">
                                <iframe
                                  src={`${proofUrl}#toolbar=0`}
                                  className="w-full h-64 border-0"
                                  title="Preview PDF Bukti Transfer"
                                />
                              </div>
                            </div>
                          ) : (
                            <img
                              src={proofUrl || undefined}
                              alt="Struk Bukti Transfer"
                              className="max-h-72 w-full object-contain rounded-xl shadow-lg"
                            />
                          )}
                        </div>

                        {/* Actions Toolbar */}
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <a
                            href={proofUrl || '#'}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold border border-blue-200 transition-all cursor-pointer shadow-2xs"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>{isPdf ? 'Buka Dokumen Penuh' : 'Buka Struk Ukuran Penuh'}</span>
                          </a>

                          <a
                            href={proofUrl || '#'}
                            download={`Bukti-Transfer-${selectedProofWithdrawal.reference_number || selectedProofWithdrawal.id}.${isPdf ? 'pdf' : 'jpg'}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold border border-slate-200 transition-all cursor-pointer shadow-2xs"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Unduh {isPdf ? 'PDF' : 'File'}</span>
                          </a>
                        </div>
                      </>
                    );
                  })()}
                </div>
              ) : (
                /* Empty state jika belum ada bukti transfer */
                <div className="p-6 rounded-2xl bg-amber-50/60 border border-amber-200/80 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center mx-auto shadow-2xs">
                    <Clock className="w-6 h-6 animate-pulse" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-sm font-black text-amber-900">
                      Bukti Transfer Belum Tersedia
                    </h4>
                    <p className="text-xs text-amber-700 font-medium max-w-xs mx-auto leading-relaxed">
                      Pengajuan ini berstatus <strong className="font-black text-amber-900">{selectedProofWithdrawal.status}</strong>. Bukti transfer struk akan otomatis tampil setelah Owner mentransfer dana.
                    </p>
                  </div>

                  {isOwnerRole && (
                    <button
                      type="button"
                      onClick={() => {
                        const itemToProcess = selectedProofWithdrawal;
                        setSelectedProofWithdrawal(null);
                        handleOpenOwnerActionModal(itemToProcess);
                      }}
                      className="mt-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs shadow-md transition-all cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <Upload className="w-4 h-4" /> Unggah Bukti Transfer Sekarang
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Footer Modal */}
            <div className="bg-slate-50 px-5 py-3.5 border-t border-slate-100 flex items-center justify-end">
              <button
                type="button"
                onClick={() => setSelectedProofWithdrawal(null)}
                className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs cursor-pointer shadow-xs transition-all"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL KONFIRMASI DANA MASUK ATM (OWNER SETTLEMENT) ================= */}
      {confirmingSettlementTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in-0">
          <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200">
            <div className="bg-gradient-to-r from-emerald-600 to-teal-700 p-5 text-white relative">
              <button
                type="button"
                disabled={isConfirmingSettlement}
                onClick={() => setConfirmingSettlementTarget(null)}
                className="absolute right-4 top-4 p-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[10px] font-extrabold uppercase tracking-wider mb-1">
                <Landmark className="w-3 h-3" /> Konfirmasi Settlement DOKU
              </div>
              <h3 className="text-base font-extrabold tracking-tight">
                {confirmingSettlementTarget.mode === 'all'
                  ? 'Konfirmasi Semua Transaksi Masuk ATM'
                  : `Konfirmasi Transaksi ${formatSettlementDate(confirmingSettlementTarget.batch?.date || '')}`}
              </h3>
            </div>

            {settlementError && (
              <div className="p-3.5 bg-rose-50 border-b border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{settlementError}</span>
              </div>
            )}

            <div className="p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                {confirmingSettlementTarget.mode === 'batch' && confirmingSettlementTarget.batch ? (
                  <>
                    <div className="flex items-center justify-between text-slate-600">
                      <span>Mitra EO</span>
                      <span className="font-extrabold text-slate-900">
                        {confirmingSettlementTarget.batch.organizer_name}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-slate-600">
                      <span>Jumlah Transaksi</span>
                      <span className="font-bold text-slate-900">
                        {confirmingSettlementTarget.batch.orders_count} order ({confirmingSettlementTarget.batch.tickets_count} tiket)
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-slate-600">
                      <span>Total Sisa Bersih</span>
                      <span className="font-black text-slate-900">
                        Rp {confirmingSettlementTarget.batch.gross_total.toLocaleString('id-ID')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-emerald-700">
                      <span>Biaya Platform (Hak Aplikasi)</span>
                      <span className="font-bold">
                        Rp {confirmingSettlementTarget.batch.platform_fee.toLocaleString('id-ID')}
                      </span>
                    </div>
                    <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-sm font-black text-blue-700">
                      <span>Masuk ke Saldo Siap EO</span>
                      <span>Rp {confirmingSettlementTarget.batch.eo_total.toLocaleString('id-ID')}</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-center justify-between text-slate-600">
                      <span>Total Transaksi Menunggu</span>
                      <span className="font-bold text-slate-900">
                        {pendingSettlements.totals.orders_count} order ({pendingSettlements.totals.tickets_count} tiket)
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-slate-600">
                      <span>Total Sisa Bersih</span>
                      <span className="font-black text-slate-900">
                        Rp {pendingSettlements.totals.gross_total.toLocaleString('id-ID')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-emerald-700">
                      <span>Biaya Platform (Hak Aplikasi)</span>
                      <span className="font-bold">
                        Rp {pendingSettlements.totals.platform_fee.toLocaleString('id-ID')}
                      </span>
                    </div>
                    <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-sm font-black text-blue-700">
                      <span>Masuk ke Saldo Siap EO</span>
                      <span>Rp {pendingSettlements.totals.eo_total.toLocaleString('id-ID')}</span>
                    </div>
                  </>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-extrabold text-slate-700 block">
                  Catatan Settlement (Opsional)
                </label>
                <input
                  type="text"
                  disabled={isConfirmingSettlement}
                  value={settlementNoteInput}
                  onChange={(e) => setSettlementNoteInput(e.target.value)}
                  placeholder="Contoh: Dana DOKU cair ke ATM BCA / Mandiri"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:bg-white focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                Pastikan dana settlement dari DOKU sudah benar-benar masuk ke rekening/ATM Anda sebelum mengonfirmasi. Setelah dikonfirmasi, saldo akan langsung tersedia untuk ditarik EO.
              </p>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isConfirmingSettlement}
                  onClick={() => setConfirmingSettlementTarget(null)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isConfirmingSettlement}
                  onClick={handleConfirmSettlementSubmit}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-md shadow-emerald-600/20 transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isConfirmingSettlement ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" /> Memproses...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" /> Ya, Dana Sudah Masuk ATM
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
