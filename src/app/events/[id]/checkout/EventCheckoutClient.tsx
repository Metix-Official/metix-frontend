'use client';

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { isTicketTypeSoldOut, getTicketTypeScheduleState } from '@/lib/ticketUtils';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Clock,
  MapPin,
  ShieldCheck,
  Ticket,
  CheckCircle2,
  AlertCircle,
  QrCode,
  Building2,
  Wallet,
  CreditCard,
  Store,
  Zap,
  Sparkles,
  User,
  Mail,
  Phone,
  Tag,
  Loader2,
  Check,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Copy,
  Info,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Quote,
  Link2,
  ListOrdered,
  List,
  X,
  Coffee,
} from 'lucide-react';
import {
  fetchPublicEventDetail,
  fetchTicketTypes,
  createReservation,
  checkoutOrder,
  initiateOrderPayment,
  applyPromoCode,
  loginUser,
  getStoredUser,
  getStoredToken,
  fetchUserProfile,
  API_BASE_URL,
  ApiEvent,
  ApiTicketType,
  CheckoutHolderPayload,
} from '@/lib/api';
import {
  BuyerProfileLike,
  CheckoutIdentityType,
  extractBuyerFormDefaults,
  getIdentityValidationMeta,
  isValidIdentityNumber,
  isValidIndonesianPhone,
  sanitizeIdentityNumber,
} from '@/lib/checkoutIdentity';
import { AuthModal } from '@/components/public/AuthModal';
import { Footer } from '@/components/public/Footer';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

/**
 * Dropdown pemilih jenis identitas (KTP / Passport) menggunakan komponen Shadcn UI Select.
 */
function IdentityTypeSelect({
  value,
  onChange,
  disabled = false,
  ariaLabel,
  className = '',
}: {
  value: CheckoutIdentityType;
  onChange: (nextType: CheckoutIdentityType) => void;
  disabled?: boolean;
  ariaLabel: string;
  className?: string;
}) {
  return (
    <Select
      value={value}
      disabled={disabled}
      onValueChange={(val) => onChange((val === 'PASSPORT' ? 'PASSPORT' : 'KTP') as CheckoutIdentityType)}
    >
      <SelectTrigger
        aria-label={ariaLabel}
        className={`w-[112px] sm:w-[120px] h-auto rounded-xl text-xs font-extrabold shrink-0 shadow-2xs transition-all ${className}`}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="rounded-xl border-slate-200 shadow-xl min-w-[130px] bg-white">
        <SelectItem value="KTP" className="text-xs font-bold py-2 cursor-pointer">
          KTP
        </SelectItem>
        <SelectItem value="PASSPORT" className="text-xs font-bold py-2 cursor-pointer">
          Passport
        </SelectItem>
      </SelectContent>
    </Select>
  );
}

export default function EventCheckoutClient() {
  const params = useParams();
  const router = useRouter();

  const [event, setEvent] = useState<ApiEvent | null>(null);
  const [isLoadingEvent, setIsLoadingEvent] = useState(true);

  // Stepper Timeline State (Step 1: Identitas, Step 2: Pembayaran, Step 3: E-Ticket Berhasil)
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);

  // Countdown Reservation Timer (600 seconds = 10 minutes) with Page Reload Persistence
  const [timeLeft, setTimeLeft] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      try {
        const rawId = params?.id;
        const eventIdKey = Array.isArray(rawId) ? rawId[0] : (rawId || 'default');
        const timerStorageKey = `metix_reservation_timer_${eventIdKey}`;
        const storedExpire = sessionStorage.getItem(timerStorageKey);
        if (storedExpire) {
          const expireTime = parseInt(storedExpire, 10);
          const diffSeconds = Math.floor((expireTime - Date.now()) / 1000);
          if (diffSeconds > 0) {
            return diffSeconds;
          }
        }
        const newExpireTime = Date.now() + 600 * 1000;
        sessionStorage.setItem(timerStorageKey, newExpireTime.toString());
        return 600;
      } catch {
        return 600;
      }
    }
    return 600;
  });

  // Ticket Selection State
  const [selectedTickets, setSelectedTickets] = useState<{ ticket_type_id: number; quantity: number }[]>([]);

  // Pemesan Details
  const [buyerName, setBuyerName] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [buyerAddress, setBuyerAddress] = useState('');
  const [buyerIdentityType, setBuyerIdentityType] = useState<CheckoutIdentityType>('KTP');
  const [buyerNik, setBuyerNik] = useState('');
  const [isUserLoggedIn, setIsUserLoggedIn] = useState(false);

  const applyUserProfileToBuyer = React.useCallback((u: BuyerProfileLike | null | undefined) => {
    if (!u) return;
    const defaults = extractBuyerFormDefaults(u);
    setBuyerName(defaults.name);
    setBuyerEmail(defaults.email);
    setBuyerPhone(defaults.phone);
    setBuyerAddress(defaults.address);
    setBuyerIdentityType(defaults.identityType);
    setBuyerNik(defaults.identityNumber);
  }, []);

  // Address Rich Text Format Helper
  const addressTextareaRef = React.useRef<HTMLTextAreaElement>(null);

  const handleApplyAddressFormat = (type: 'bold' | 'italic' | 'underline' | 'strike' | 'quote' | 'link' | 'ordered-list' | 'bullet-list') => {
    const el = addressTextareaRef.current;
    if (!el) return;

    const start = el.selectionStart;
    const end = el.selectionEnd;
    const text = buyerAddress;
    const selected = text.substring(start, end);

    let before = text.substring(0, start);
    let after = text.substring(end);
    let replacement = selected;
    let newCursorPos = start;

    switch (type) {
      case 'bold':
        replacement = `**${selected || 'teks tebal'}**`;
        newCursorPos = selected ? end + 4 : start + 2;
        break;
      case 'italic':
        replacement = `*${selected || 'teks miring'}*`;
        newCursorPos = selected ? end + 2 : start + 1;
        break;
      case 'underline':
        replacement = `<u>${selected || 'garis bawah'}</u>`;
        newCursorPos = selected ? end + 7 : start + 3;
        break;
      case 'strike':
        replacement = `~~${selected || 'coret'}~~`;
        newCursorPos = selected ? end + 4 : start + 2;
        break;
      case 'quote':
        replacement = selected ? `> ${selected}` : '> kutipan';
        newCursorPos = selected ? end + 2 : start + 2;
        break;
      case 'link':
        replacement = selected ? `[${selected}](https://)` : '[tautan](https://)';
        newCursorPos = selected ? end + 11 : start + 1;
        break;
      case 'ordered-list':
        replacement = selected ? `\n1. ${selected}` : '\n1. baris pertama\n2. baris kedua';
        newCursorPos = selected ? end + 4 : start + 4;
        break;
      case 'bullet-list':
        replacement = selected ? `\n• ${selected}` : '\n• poin pertama\n• poin kedua';
        newCursorPos = selected ? end + 3 : start + 3;
        break;
    }

    const nextVal = before + replacement + after;
    setBuyerAddress(nextVal);

    setTimeout(() => {
      el.focus();
      el.setSelectionRange(newCursorPos, newCursorPos);
    }, 0);
  };

  // Pemegang Tiket Details (Per-ticket holders)
  const [sameAsBuyerFlags, setSameAsBuyerFlags] = useState<boolean[]>([true]);
  const [ticketHolders, setTicketHolders] = useState<{
    name: string;
    email: string;
    phone: string;
    identityType: CheckoutIdentityType;
    nik: string;
    address: string;
  }[]>([]);

  // Promo Code State
  const [isUsePromoChecked, setIsUsePromoChecked] = useState(false);
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    discountAmount: number;
    ticket_type_id?: number | null;
    ticket_type_name?: string | null;
    benefit_type?: string | null;
    benefit_name?: string | null;
    benefit_quantity?: number | null;
  } | null>(null);
  const [isApplyingPromo, setIsApplyingPromo] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [promoSuccess, setPromoSuccess] = useState<string | null>(null);

  // Terms Agreement
  const [isAgreedTerms, setIsAgreedTerms] = useState(false);

  // Auth Modal State for unauthenticated users
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');

  // Payment Category State (Default: QRIS Instant)
  const [selectedPaymentCategory, setSelectedPaymentCategory] = useState<string>('QRIS');
  const [activeCategoryTab, setActiveCategoryTab] = useState<string>('QRIS');

  // Submission State
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [completedOrder, setCompletedOrder] = useState<any | null>(null);
  const [isRetryingPayment, setIsRetryingPayment] = useState(false);

  // Mobile Bottom Checkout Sheet State
  const [isMobileTicketTrayOpen, setIsMobileTicketTrayOpen] = useState(true);
  const [isMobileFeeSummaryOpen, setIsMobileFeeSummaryOpen] = useState(false);

  // Load Event Detail & User Profile
  useEffect(() => {
    const rawId = params?.id;
    const targetId = Array.isArray(rawId) ? rawId[0] : rawId;
    const fetchId = targetId || (typeof window !== 'undefined' ? window.location.pathname.split('/')[2] : null);

    if (fetchId) {
      fetchPublicEventDetail(fetchId).then(async (data) => {
        if (data) {
          try {
            const types = await fetchTicketTypes(data.id);
            if (types && types.length > 0) {
              data.ticket_types = types;
            }
          } catch {
            // keep existing types or fallback
          }

          setEvent(data);
        }
        setIsLoadingEvent(false);
      }).catch(() => {
        setIsLoadingEvent(false);
      });
    } else {
      setIsLoadingEvent(false);
    }

    // Auto-fill user identity from Profile 
    const token = getStoredToken();
    const user = getStoredUser();

    if (token) {
      setIsUserLoggedIn(true);

      if (user) {
        applyUserProfileToBuyer(user);
      }

      fetchUserProfile().then((freshUser) => {
        if (freshUser) {
          applyUserProfileToBuyer(freshUser);
        }
      });
    } else {
      setIsUserLoggedIn(false);
      setAuthModalMode('login');
      setIsAuthModalOpen(true);
    }
  }, [params, applyUserProfileToBuyer]);

  // Reservation Timer Countdown with persistent target timestamp across reloads
  useEffect(() => {
    const rawId = params?.id;
    const eventIdKey = Array.isArray(rawId) ? rawId[0] : (rawId || 'default');
    const timerStorageKey = `metix_reservation_timer_${eventIdKey}`;

    if (currentStep === 3) {
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem(timerStorageKey);
      }
      return;
    }

    if (typeof window !== 'undefined' && !sessionStorage.getItem(timerStorageKey)) {
      sessionStorage.setItem(timerStorageKey, (Date.now() + 600 * 1000).toString());
    }

    const timer = setInterval(() => {
      if (typeof window !== 'undefined') {
        const storedExpire = sessionStorage.getItem(timerStorageKey);
        if (storedExpire) {
          const expireTime = parseInt(storedExpire, 10);
          const diffSeconds = Math.max(0, Math.floor((expireTime - Date.now()) / 1000));
          setTimeLeft(diffSeconds);
          if (diffSeconds <= 0) {
            clearInterval(timer);
          }
          return;
        }
      }

      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [currentStep, params]);

  // Calculate Ticket Subtotal
  const totalPrice = React.useMemo(() => {
    if (!event || !event.ticket_types) return 0;
    return selectedTickets.reduce((sum, item) => {
      const ticketType = event.ticket_types?.find((t) => t.id === item.ticket_type_id);
      const price = ticketType ? Number(ticketType.price) : 0;
      return sum + price * item.quantity;
    }, 0);
  }, [event, selectedTickets]);

  const totalTicketCount = React.useMemo(() => {
    return selectedTickets.reduce((sum, item) => sum + item.quantity, 0);
  }, [selectedTickets]);

  // Tiket yang tersedia untuk di-checkout (hanya tiket belum Sold Out, aktif, dan sedang dijual)
  const availableCheckoutTickets = React.useMemo(() => {
    return (event?.ticket_types || [])
      .filter((t) => {
        if ((t.status || 'ACTIVE').toUpperCase() === 'INACTIVE') return false;
        if (isTicketTypeSoldOut(t)) return false;
        const sched = getTicketTypeScheduleState(t);
        if (sched.isExpired || sched.isUpcoming) return false;
        return true;
      })
      .sort((a, b) => Number(a.price) - Number(b.price));
  }, [event]);

  // Synchronize Holders List & Per-holder Same-As-Buyer Flags
  useEffect(() => {
    if (totalTicketCount <= 0) {
      setSameAsBuyerFlags([]);
      return;
    }

    setSameAsBuyerFlags((prevFlags) => {
      const nextFlags = [...prevFlags];
      if (nextFlags.length < totalTicketCount) {
        for (let i = nextFlags.length; i < totalTicketCount; i++) {
          nextFlags.push(i === 0);
        }
      } else if (nextFlags.length > totalTicketCount) {
        nextFlags.splice(totalTicketCount);
      }
      return nextFlags;
    });
  }, [totalTicketCount]);

  useEffect(() => {
    if (totalTicketCount <= 0) {
      setTicketHolders([]);
      return;
    }

    setTicketHolders((prevHolders) => {
      const nextHolders = [...prevHolders];
      if (nextHolders.length < totalTicketCount) {
        for (let i = nextHolders.length; i < totalTicketCount; i++) {
          const isSame = i === 0 || !!sameAsBuyerFlags[i];
          nextHolders.push({
            name: isSame ? buyerName : '',
            email: isSame ? buyerEmail : '',
            phone: isSame ? buyerPhone : '',
            identityType: isSame ? buyerIdentityType : 'KTP',
            nik: isSame ? buyerNik : '',
            address: isSame ? buyerAddress : '',
          });
        }
      } else if (nextHolders.length > totalTicketCount) {
        nextHolders.splice(totalTicketCount);
      }

      for (let i = 0; i < nextHolders.length; i++) {
        if (sameAsBuyerFlags[i] || (i === 0 && sameAsBuyerFlags[0] !== false)) {
          nextHolders[i] = {
            name: buyerName,
            email: buyerEmail,
            phone: buyerPhone,
            identityType: buyerIdentityType,
            nik: buyerNik,
            address: buyerAddress,
          };
        }
      }

      const isDifferent =
        nextHolders.length !== prevHolders.length ||
        nextHolders.some(
          (h, i) =>
            !prevHolders[i] ||
            h.name !== prevHolders[i].name ||
            h.email !== prevHolders[i].email ||
            h.phone !== prevHolders[i].phone ||
            h.identityType !== prevHolders[i].identityType ||
            h.nik !== prevHolders[i].nik ||
            h.address !== prevHolders[i].address
        );

      return isDifferent ? nextHolders : prevHolders;
    });
  }, [totalTicketCount, buyerName, buyerEmail, buyerPhone, buyerIdentityType, buyerNik, buyerAddress, sameAsBuyerFlags]);

  const handleToggleSameAsBuyer = (idx: number, isChecked: boolean) => {
    setSameAsBuyerFlags((prev) => {
      const next = [...prev];
      next[idx] = isChecked;
      return next;
    });

    if (isChecked) {
      setTicketHolders((prev) => {
        const next = [...prev];
        if (next[idx]) {
          next[idx] = {
            name: buyerName,
            email: buyerEmail,
            phone: buyerPhone,
            identityType: buyerIdentityType,
            nik: buyerNik,
            address: buyerAddress,
          };
        }
        return next;
      });
    }
  };

  // Local Tax (Pajak Daerah) Calculation
  const localTaxPercentage = event?.local_tax_percentage !== undefined ? Number(event.local_tax_percentage) : 5.0;
  const localTaxAmount = React.useMemo(() => {
    if (totalPrice <= 0) return 0;
    return Math.floor(totalPrice * (localTaxPercentage / 100));
  }, [totalPrice, localTaxPercentage]);

  // Dynamic Platform Fee Calculation (Sync with Backend PaymentFeeCalculator)
  const platformFee = React.useMemo(() => {
    if (totalPrice <= 0) return 0;
    const cat = (selectedPaymentCategory || '').toUpperCase();

    // 1. QRIS: 7.0% (1 Tiket), 6.7% (2 Tiket), 6.3% (3 Tiket), 5.9% (4+ Tiket)
    if (cat === 'QRIS') {
      const rate = totalTicketCount === 1 ? 0.07 : totalTicketCount === 2 ? 0.067 : totalTicketCount === 3 ? 0.063 : 0.059;
      return Math.floor(totalPrice * rate);
    }

    // 2. Virtual Account / Transfer Bank: 5.0% + Rp 4.500
    if (cat.startsWith('VIRTUAL_ACCOUNT') || cat === 'VA' || cat.includes('BANK')) {
      return Math.floor(totalPrice * 0.05) + 4500;
    }

    // 3. E-Wallet Instant: 9.0%
    if (cat.startsWith('EMONEY') || cat.includes('WALLET') || cat === 'GOPAY' || cat === 'OVO' || cat === 'DANA' || cat === 'SHOPEEPAY') {
      return Math.floor(totalPrice * 0.09);
    }

    // 4. Gerai Retail Outlets: 5.0% + Rp 6.500
    if (cat === 'ALFAMART' || cat === 'INDOMARET' || cat === 'RETAIL') {
      return Math.floor(totalPrice * 0.05) + 6500;
    }

    // 5. Paylater: 7.5%
    if (cat === 'KREDIVO' || cat === 'AKULAKU' || cat === 'INDODANA' || cat === 'PAYLATER') {
      return Math.floor(totalPrice * 0.075);
    }

    // 6. Kartu Kredit / Debit: 7.8% + Rp 2.000
    if (cat === 'CREDIT_CARD' || cat === 'CARD') {
      return Math.floor(totalPrice * 0.078) + 2000;
    }

    return Math.floor(totalPrice * 0.07);
  }, [selectedPaymentCategory, totalPrice, totalTicketCount]);

  const discountValue = isUsePromoChecked && appliedPromo ? appliedPromo.discountAmount : 0;
  const finalGrandTotal = Math.max(0, totalPrice + localTaxAmount + platformFee - discountValue);

  const selectedPaymentName = React.useMemo(() => {
    const names: Record<string, string> = {
      QRIS: 'QRIS',
      VIRTUAL_ACCOUNT_BCA: 'BCA VA',
      VIRTUAL_ACCOUNT_MANDIRI: 'Mandiri VA',
      VIRTUAL_ACCOUNT_BNI: 'BNI VA',
      VIRTUAL_ACCOUNT_BRI: 'BRI VA',
      VIRTUAL_ACCOUNT_BTN: 'BTN VA',
      VIRTUAL_ACCOUNT_PERMATA: 'Permata VA',
      VIRTUAL_ACCOUNT_BSI: 'BSI VA',
      VIRTUAL_ACCOUNT_CIMB: 'CIMB VA',
      VIRTUAL_ACCOUNT_DANAMON: 'Danamon VA',
      VIRTUAL_ACCOUNT_MAYBANK: 'Maybank VA',
      VIRTUAL_ACCOUNT_SINARMAS: 'Sinarmas VA',
      VIRTUAL_ACCOUNT_BNC: 'BNC Neo VA',
      EMONEY_OVO: 'OVO',
      EMONEY_DANA: 'DANA',
      EMONEY_SHOPEEPAY: 'ShopeePay',
      EMONEY_GOPAY: 'GoPay',
      EMONEY_LINKAJA: 'LinkAja',
      ALFAMART: 'Alfamart',
      INDOMARET: 'Indomaret',
      CREDIT_CARD: 'Kartu Kredit',
    };
    if (names[selectedPaymentCategory]) return names[selectedPaymentCategory];
    if (selectedPaymentCategory.startsWith('VIRTUAL_ACCOUNT_')) {
      return `${selectedPaymentCategory.replace('VIRTUAL_ACCOUNT_', '')} VA`;
    }
    return selectedPaymentCategory;
  }, [selectedPaymentCategory]);

  // Form Validations
  const isBuyerNameValid = buyerName.trim().length > 0;
  const isBuyerEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail.trim());
  const isBuyerPhoneValid = isValidIndonesianPhone(buyerPhone);
  const isBuyerAddressValid = true;
  const isBuyerNikValid = isValidIdentityNumber(buyerNik, buyerIdentityType);

  const isHoldersValid = ticketHolders.every(
    (h) =>
      h.name.trim().length > 0 &&
      isValidIndonesianPhone(h.phone) &&
      isValidIdentityNumber(h.nik, h.identityType) &&
      (!h.email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(h.email.trim()))
  );

  const isStep1Valid =
    selectedTickets.length > 0 &&
    totalTicketCount > 0 &&
    isBuyerNameValid &&
    isBuyerEmailValid &&
    isBuyerPhoneValid &&
    isBuyerAddressValid &&
    isBuyerNikValid &&
    isHoldersValid &&
    isAgreedTerms;

  const formatTimer = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const handleQuantityChange = (ticketTypeId: number, newQty: number) => {
    setSelectedTickets((prev) => {
      const existingIndex = prev.findIndex((t) => t.ticket_type_id === ticketTypeId);
      const currentQty = existingIndex > -1 ? prev[existingIndex].quantity : 0;
      const currentTotal = prev.reduce((acc, t) => acc + t.quantity, 0);

      if (newQty > currentQty && currentTotal >= 4) {
        return prev;
      }
      if (newQty <= 0) {
        return prev.filter((t) => t.ticket_type_id !== ticketTypeId);
      }
      if (existingIndex > -1) {
        const next = [...prev];
        next[existingIndex].quantity = newQty;
        return next;
      } else {
        return [...prev, { ticket_type_id: ticketTypeId, quantity: newQty }];
      }
    });
  };

  // Auto-invalidate applied promo if targeted ticket is removed or changed
  useEffect(() => {
    if (!appliedPromo) return;

    if (appliedPromo.ticket_type_id) {
      const stillHasTarget = selectedTickets.some(
        (t) => t.ticket_type_id === appliedPromo.ticket_type_id && t.quantity > 0
      );
      if (!stillHasTarget) {
        setAppliedPromo(null);
        setPromoSuccess(null);
        setPromoError(
          `Voucher '${appliedPromo.code}' dilepas otomatis karena tiket khusus (${appliedPromo.ticket_type_name || 'yang disyaratkan'}) tidak lagi dipilih.`
        );
      }
    }
  }, [selectedTickets, appliedPromo]);

  const handleApplyPromo = async () => {
    if (!promoCodeInput.trim() || !event) return;
    if (selectedTickets.length === 0 || totalTicketCount <= 0) {
      setPromoError('Silakan pilih minimal 1 tiket sebelum menerapkan voucher promo.');
      return;
    }

    setIsApplyingPromo(true);
    setPromoError(null);
    setPromoSuccess(null);

    try {
      const res = await applyPromoCode({
        promo_code: promoCodeInput.trim(),
        event_id: event.id,
        subtotal: totalPrice,
        ticket_type_ids: selectedTickets.map((t) => t.ticket_type_id),
        items: selectedTickets.map((t) => ({
          ticket_type_id: t.ticket_type_id,
          quantity: t.quantity,
        })),
      });
      if (res.valid) {
        setAppliedPromo({
          code: promoCodeInput.trim().toUpperCase(),
          discountAmount: res.discount_amount,
          ticket_type_id: res.promo?.ticket_type_id,
          ticket_type_name: res.promo?.ticket_type_name,
          benefit_type: res.promo?.benefit_type,
          benefit_name: res.promo?.benefit_name,
          benefit_quantity: res.promo?.benefit_quantity,
        });
        if (res.promo?.benefit_name) {
          setPromoSuccess(`🎉 Promo '${promoCodeInput.trim().toUpperCase()}' aktif! Bonus: ${res.promo.benefit_name}!`);
        } else {
          setPromoSuccess(`Voucher '${promoCodeInput.trim().toUpperCase()}' berhasil dipasang! Hemat Rp ${res.discount_amount.toLocaleString('id-ID')}`);
        }
      } else {
        setPromoError(res.message || 'Kode promo tidak berlaku.');
      }
    } catch (err: any) {
      setPromoError(err.message || 'Gagal memverifikasi kode promo.');
    } finally {
      setIsApplyingPromo(false);
    }
  };

  const handleRetryPayment = async () => {
    if (!completedOrder?.id) return;
    setIsRetryingPayment(true);
    try {
      const paymentRes = await initiateOrderPayment(completedOrder.id, {
        payment_method: selectedPaymentCategory,
      });
      if (paymentRes?.payment_url) {
        setCompletedOrder((prev: any) => ({
          ...prev,
          payment_url: paymentRes.payment_url,
          payment_error: null,
        }));
        if (typeof window !== "undefined") {
          window.location.href = paymentRes.payment_url;
          return;
        }
      } else {
        throw new Error("URL pembayaran tidak diterima dari server DOKU.");
      }
    } catch (e: any) {
      console.warn("Retry payment error:", e);
      setCompletedOrder((prev: any) => ({
        ...prev,
        payment_error: e?.message || "Gagal memproses pembayaran DOKU. Silakan coba lagi.",
      }));
    } finally {
      setIsRetryingPayment(false);
    }
  };

  const handleSubmitOrder = async () => {
    if (!event || isSubmitting) return;

    const token = getStoredToken();
    if (!token) {
      setAuthModalMode('login');
      setIsAuthModalOpen(true);
      return;
    }

    if (selectedTickets.length === 0 || totalTicketCount <= 0) {
      setErrorMessage('Kategori tiket belum dipilih. Silakan pilih tiket terlebih dahulu.');
      return;
    }

    if (totalTicketCount > 4) {
      setErrorMessage('Maksimal total pembelian tiket adalah 4 tiket per transaksi.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const itemsPayload = selectedTickets.map((t) => ({
        ticket_type_id: t.ticket_type_id,
        quantity: t.quantity,
      }));

      const reservation = await createReservation({
        event_id: event.id,
        ticket_type_id: selectedTickets[0]?.ticket_type_id,
        quantity: totalTicketCount || 1,
        items: itemsPayload,
      });

      const reservationId = Number(reservation?.id || (reservation as any)?.reservation_id);
      const reservationIds = reservation?.reservation_ids || [reservationId];

      if (!reservationId || isNaN(reservationId)) {
        throw new Error('Gagal membuat reservasi. ID reservasi dari server tidak valid.');
      }

      const cat = (selectedPaymentCategory || '').toUpperCase();
      let backendCategory = 'QRIS';
      if (cat === 'QRIS') {
        backendCategory = 'QRIS';
      } else if (cat.startsWith('VIRTUAL_ACCOUNT') || cat === 'VA' || cat.includes('BANK')) {
        backendCategory = 'VA';
      } else if (cat.startsWith('EMONEY') || cat.includes('WALLET') || cat === 'GOPAY' || cat === 'OVO' || cat === 'DANA' || cat === 'SHOPEEPAY') {
        backendCategory = 'EWALLET';
      } else if (cat === 'ALFAMART' || cat === 'INDOMARET' || cat === 'RETAIL') {
        backendCategory = 'ALFAMART';
      } else if (cat === 'KREDIVO' || cat === 'AKULAKU' || cat === 'INDODANA' || cat === 'PAYLATER') {
        backendCategory = 'PAYLATER';
      } else if (cat === 'CREDIT_CARD' || cat === 'CARD') {
        backendCategory = 'CREDIT_CARD';
      } else {
        backendCategory = selectedPaymentCategory || 'QRIS';
      }

      const flatTicketTypeIds = selectedTickets.flatMap((t) =>
        Array.from({ length: t.quantity }, () => t.ticket_type_id)
      );
      const holdersPayload: CheckoutHolderPayload[] = ticketHolders.map((holder, idx) => ({
        ticket_type_id: flatTicketTypeIds[idx],
        full_name: holder.name.trim(),
        email: holder.email.trim() || buyerEmail.trim() || undefined,
        phone: holder.phone.trim(),
        identity_type: holder.identityType,
        identity_number: holder.nik.trim(),
      }));

      const orderData: any = await checkoutOrder({
        reservation_id: reservationId,
        reservation_ids: reservationIds,
        promo_code: isUsePromoChecked && appliedPromo ? appliedPromo.code : undefined,
        payment_category: backendCategory,
        payment_method: selectedPaymentCategory,
        nik: buyerIdentityType === 'KTP' ? buyerNik.trim() : undefined,
        address: buyerAddress,
        buyer_name: buyerName.trim(),
        buyer_email: buyerEmail.trim(),
        buyer_phone: buyerPhone.trim(),
        buyer_identity_type: buyerIdentityType,
        buyer_identity_number: buyerNik.trim(),
        holders: holdersPayload,
      });

      // Save to localStorage immediately
      if (typeof window !== 'undefined') {
        const storedUser = getStoredUser();
        if (storedUser) {
          const updatedUser = {
            ...storedUser,
            nik: buyerIdentityType === 'KTP' ? (buyerNik.trim() || storedUser.nik) : storedUser.nik,
            address: buyerAddress || storedUser.address,
            phone: buyerPhone || storedUser.phone,
          };
          localStorage.setItem('metix_user', JSON.stringify(updatedUser));
        }
      }

      try {
        const paymentRes = await initiateOrderPayment(orderData.id, {
          payment_method: selectedPaymentCategory,
        });
        if (paymentRes.payment_url) {
          orderData.payment_url = paymentRes.payment_url;
          if (typeof window !== 'undefined') {
            window.location.href = paymentRes.payment_url;
            return;
          }
        }
      } catch (e: any) {
        console.warn('Payment init error:', e);
        orderData.payment_error = e?.message || 'Gagal membuat URL pembayaran DOKU.';
      }

      setCompletedOrder(orderData);
      setCurrentStep(3); // Navigate to Success Step Timeline!
    } catch (err: any) {
      setErrorMessage(err.message || 'Gagal membuat pesanan tiket. Silakan coba lagi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoadingEvent) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 font-sans animate-pulse">
        {/* Header Skeleton */}
        <header className="bg-white border-b border-slate-200 px-4 sm:px-8 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="w-28 h-9 rounded-xl bg-slate-200" />
            <div className="w-40 h-5 rounded-lg bg-slate-200 hidden sm:block" />
          </div>
          <div className="w-32 h-7 rounded-2xl bg-amber-100" />
        </header>

        {/* Stepper Skeleton */}
        <div className="max-w-4xl mx-auto px-4 sm:px-8 pt-8 pb-4">
          <div className="bg-white rounded-3xl p-4 sm:p-6 border border-slate-200 shadow-xs space-y-4">
            <div className="grid grid-cols-3 gap-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex flex-col items-center p-3 rounded-2xl bg-slate-100/80 space-y-2">
                  <div className="w-9 h-9 rounded-xl bg-slate-200" />
                  <div className="w-20 h-3 rounded bg-slate-200" />
                  <div className="w-16 h-2 rounded bg-slate-200 hidden sm:block" />
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Content Skeleton */}
        <main className="max-w-4xl mx-auto px-4 sm:px-8 pb-20 space-y-6">
          {/* Event Summary Skeleton */}
          <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-3">
            <div className="w-24 h-5 rounded-full bg-blue-100" />
            <div className="w-3/4 h-8 rounded-xl bg-slate-200" />
            <div className="flex gap-4 pt-1">
              <div className="w-32 h-4 rounded bg-slate-200" />
              <div className="w-40 h-4 rounded bg-slate-200" />
            </div>
          </div>

          {/* Ticket Category Skeleton */}
          <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-xs space-y-4">
            <div className="w-48 h-6 rounded-lg bg-slate-200 border-b pb-3" />
            <div className="space-y-3">
              {[1, 2].map((i) => (
                <div key={i} className="p-4 sm:p-5 rounded-2xl border border-slate-200 bg-slate-50 flex items-center justify-between">
                  <div className="space-y-2">
                    <div className="w-36 h-5 rounded-lg bg-slate-200" />
                    <div className="w-48 h-3.5 rounded bg-slate-200" />
                    <div className="w-24 h-6 rounded-lg bg-slate-200" />
                  </div>
                  <div className="w-24 h-8 rounded-xl bg-slate-200" />
                </div>
              ))}
            </div>
          </div>

          {/* Form Identitas Skeleton */}
          <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-xs space-y-4">
            <div className="w-64 h-6 rounded-lg bg-slate-200 border-b pb-3" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="space-y-2">
                  <div className="w-28 h-3.5 rounded bg-slate-200" />
                  <div className="w-full h-10 rounded-xl bg-slate-100 border border-slate-200" />
                </div>
              ))}
              <div className="sm:col-span-2 space-y-2">
                <div className="w-32 h-3.5 rounded bg-slate-200" />
                <div className="w-full h-16 rounded-xl bg-slate-100 border border-slate-200" />
              </div>
            </div>
          </div>

          {/* Button Skeleton */}
          <div className="w-full h-14 rounded-2xl bg-blue-200" />
        </main>
      </div>
    );
  }

  if (!event) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-slate-900 text-center space-y-4">
        <AlertCircle className="w-12 h-12 text-rose-500" />
        <h2 className="text-2xl font-black">Event Tidak Ditemukan</h2>
        <Link href="/" className="px-6 py-2.5 rounded-xl bg-blue-600 font-bold text-xs text-white">
          Kembali ke Beranda
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans selection:bg-blue-600 selection:text-white relative overflow-x-hidden">
      {/* Sticky Header Bar White & Blue Theme */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-xl border-b border-slate-200/80 px-4 sm:px-8 py-3.5 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-4">
          <Link
            href={`/events/${event.id}`}
            className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-all flex items-center gap-1.5 text-xs font-bold"
          >
            <ArrowLeft className="w-4 h-4 text-slate-600" />
            <span className="hidden sm:inline">Kembali ke Event</span>
          </Link>

          <div className="flex items-center gap-2">
            <img src="/mitex.png" alt="METIX Logo" className="h-7 w-auto object-contain" />
            <span className="text-xs font-black tracking-widest text-blue-700 uppercase hidden sm:inline-block">
              • Pemesanan Tiket Resmi
            </span>
          </div>
        </div>

        {/* Countdown Reservation Timer Badge */}
        {currentStep !== 3 && (
          <div
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-2xl border text-xs font-black shadow-xs transition-colors ${timeLeft <= 60
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-amber-50 border-amber-200 text-amber-800'
              }`}
          >
            <Clock className={`w-4 h-4 ${timeLeft <= 60 ? 'text-rose-600' : 'text-amber-600'} animate-pulse`} />
            <span>
              {timeLeft <= 0 ? 'Waktu Habis' : 'Batas Waktu:'}{' '}
              <strong className={`font-mono ${timeLeft <= 60 ? 'text-rose-700' : 'text-amber-700'}`}>
                {formatTimer(timeLeft)}
              </strong>
            </span>
          </div>
        )}
      </header>

      {/* STEPPER TIMELINE HEADER (1 -> 2 -> 3) - DESKTOP ONLY (Mobile uses integrated Bottom Card) */}
      <div className="hidden sm:block max-w-4xl mx-auto px-4 sm:px-8 pt-8 pb-4">
        <div className="bg-white rounded-3xl p-4 sm:p-6 border border-slate-200/90 shadow-sm space-y-4">
          {/* Stepper Progress Bar Lines & Nodes */}
          <div className="grid grid-cols-3 gap-1.5 sm:gap-3 relative">
            {[
              { step: 1, title: 'Informasi & Pemesan', mobileTitle: '1. Data Pemesan', desc: 'Pilih Tiket & Data Diri', icon: User },
              { step: 2, title: 'Pembayaran', mobileTitle: '2. Pembayaran', desc: 'Metode & Konfirmasi', icon: QrCode },
              { step: 3, title: 'E-Ticket Berhasil', mobileTitle: '3. E-Ticket', desc: 'Tiket Resmi Terbit', icon: CheckCircle2 },
            ].map((item) => {
              const isCompleted = currentStep > item.step;
              const isActive = currentStep === item.step;
              const IconComp = item.icon;

              return (
                <div
                  key={item.step}
                  onClick={() => {
                    if (item.step === 1 && currentStep === 2) setCurrentStep(1);
                  }}
                  className={`flex flex-col items-center text-center p-2 sm:p-3 rounded-2xl transition-all ${isActive
                    ? 'bg-blue-50 border border-blue-300 text-blue-900 shadow-xs'
                    : isCompleted
                      ? 'bg-emerald-50 border border-emerald-200 text-emerald-800 cursor-pointer'
                      : 'bg-slate-50 border border-slate-200/80 text-slate-400'
                    }`}
                >
                  <div
                    className={`w-7 h-7 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center font-extrabold text-xs mb-1 sm:mb-2 transition-all ${isActive
                      ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30 ring-2 sm:ring-4 ring-blue-600/15'
                      : isCompleted
                        ? 'bg-emerald-600 text-white font-black'
                        : 'bg-slate-200 text-slate-500'
                      }`}
                  >
                    {isCompleted ? <Check className="w-4 h-4 sm:w-5 sm:h-5 stroke-[3]" /> : <IconComp className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
                  </div>

                  <span className={`text-[11px] sm:text-xs font-black tracking-tight leading-tight block ${isActive ? 'text-blue-950' : isCompleted ? 'text-emerald-950' : 'text-slate-500'}`}>
                    <span className="sm:hidden">{item.mobileTitle}</span>
                    <span className="hidden sm:inline">Tahap {item.step}: {item.title}</span>
                  </span>
                  <span className="text-[10px] font-semibold text-slate-500 block mt-0.5 hidden sm:block">
                    {item.desc}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* MAIN CHECKOUT CONTAINER CONTENT */}
      <main
        className={`max-w-4xl mx-auto px-3.5 sm:px-8 pt-4 sm:pt-0 space-y-4 sm:space-y-6 ${
          currentStep === 1
            ? isMobileTicketTrayOpen
              ? 'pb-[425px] sm:pb-20'
              : 'pb-[240px] sm:pb-20'
            : currentStep === 2
              ? isMobileFeeSummaryOpen
                ? 'pb-[320px] sm:pb-20'
                : 'pb-[205px] sm:pb-20'
              : 'pb-[205px] sm:pb-20'
        }`}
      >

        {/* ================= TAHAP 1: PILIH TIKET & DATA PEMESAN ================= */}
        {currentStep === 1 && (
          <div className="space-y-4 sm:space-y-6 animate-in fade-in-0">
            {/* Event Summary Card */}
            <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-slate-200/90 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4">
              <div className="space-y-1">
                <span className="px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-[10px] font-black uppercase tracking-wider">
                  {event.category || 'Music Concert'}
                </span>
                <h2 className="text-lg sm:text-2xl font-black text-slate-900 tracking-tight">{event.title}</h2>
                <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-[11px] sm:text-xs text-slate-600 font-semibold pt-0.5">
                  <span className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-blue-600" />
                    {event.start_at ? new Date(event.start_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Tanggal Acara'}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-blue-600" />
                    {typeof event.venue === 'object' ? event.venue?.name : event.location || 'Venue Utama'}
                  </span>
                </div>
              </div>
            </div>

            {/* Step 1 Block: Kategori Tiket & Jumlah (Desktop View - Mobile picks directly in Bottom Card) */}
            <div className="hidden sm:block bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <Ticket className="w-5 h-5 text-blue-600" /> 1. Kategori & Jumlah Tiket
                </h3>
                <span className="text-xs font-extrabold text-blue-700 bg-blue-50 px-3 py-1 rounded-full border border-blue-200">
                  {totalTicketCount} Tiket Dipilih
                </span>
              </div>

              <div className="space-y-6">
                {(() => {
                  // Filter out INACTIVE, Sold Out, and expired tickets
                  const availableTickets = (event.ticket_types || []).filter((t) => {
                    if ((t.status || 'ACTIVE').toUpperCase() === 'INACTIVE') return false;
                    if (isTicketTypeSoldOut(t)) return false;
                    const sched = getTicketTypeScheduleState(t);
                    if (sched.isExpired) return false;
                    return true;
                  });

                  if (availableTickets.length === 0) {
                    return (
                      <p className="text-xs text-slate-400 italic py-2">
                        Semua kategori tiket saat ini telah habis terjual (Sold Out).
                      </p>
                    );
                  }

                  // Helper prioritas tiket:
                  // 0 = Tersedia (Active & belum habis) -> Paling atas
                  // 1 = Segera Dibuka (Upcoming)         -> Bawah
                  const getTicketPriority = (t: (typeof availableTickets)[number]): number => {
                    const sched = getTicketTypeScheduleState(t);
                    if (!sched.isUpcoming) return 0;
                    return 1;
                  };

                  // Group by category (e.g., Early Bird, Pre-Sale 1, Festival, etc.)
                  const grouped: Record<string, typeof availableTickets> = {};
                  availableTickets.forEach((t) => {
                    const cat = t.category?.trim() || 'Tiket Event';
                    if (!grouped[cat]) grouped[cat] = [];
                    grouped[cat].push(t);
                  });

                  // Urutkan tiket di dalam masing-masing kategori (Tersedia -> Segera Dibuka -> Sold Out)
                  Object.keys(grouped).forEach((cat) => {
                    grouped[cat].sort((a, b) => getTicketPriority(a) - getTicketPriority(b));
                  });

                  // Urutkan kategori agar kategori yang masih memiliki tiket Tersedia berada di paling atas,
                  // dan kategori yang semua tiketnya sudah Sold Out dipindahkan ke paling bawah
                  const sortedCategoryEntries = Object.entries(grouped).sort(([, ticketsA], [, ticketsB]) => {
                    const minPriorityA = Math.min(...ticketsA.map(getTicketPriority));
                    const minPriorityB = Math.min(...ticketsB.map(getTicketPriority));
                    return minPriorityA - minPriorityB;
                  });

                  return sortedCategoryEntries.map(([categoryName, tickets]) => (
                    <div key={categoryName} className="space-y-3">
                      <div className="flex items-center justify-between pt-1 pb-1">
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 text-[11px] font-black tracking-wider uppercase">
                            {categoryName}
                          </span>
                        </div>
                        <span className="text-[11px] font-bold text-slate-400">
                          {tickets.length} Kategori
                        </span>
                      </div>

                      <div className="space-y-3">
                        {tickets.map((ticket) => {
                          const selected = selectedTickets.find((t) => t.ticket_type_id === ticket.id);
                          const qty = selected ? selected.quantity : 0;
                          const priceNum = Number(ticket.price);
                          const isSoldOut = isTicketTypeSoldOut(ticket);
                          const sched = getTicketTypeScheduleState(ticket);
                          const isUpcoming = sched.isUpcoming;
                          const isEnded = sched.isExpired;
                          const isAvailable = !isSoldOut && !isUpcoming && !isEnded;

                          const hasMeaningfulDesc = Boolean(
                            ticket.description &&
                            ticket.description.trim() !== '' &&
                            ticket.description.trim() !== 'Akses resmi ke venue event.'
                          );

                          return (
                            <div
                              key={ticket.id}
                              className={`p-3.5 sm:p-4 rounded-2xl border transition-all flex items-center justify-between gap-3 ${isSoldOut || isEnded
                                ? 'bg-slate-50/70 border-slate-200/90 opacity-60'
                                : isUpcoming
                                  ? 'bg-white border-amber-200/90 hover:border-amber-300 shadow-2xs'
                                  : qty > 0
                                    ? 'bg-blue-50/40 border-blue-500/60 ring-2 ring-blue-500/10 shadow-xs'
                                    : 'bg-white border-slate-200/90 hover:border-slate-300 hover:shadow-2xs'
                                }`}
                            >
                              {/* Left Side: Ticket Icon + Name & Price */}
                              <div className="flex items-center gap-3 min-w-0 flex-1">
                                <div
                                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${isSoldOut || isEnded
                                    ? 'bg-slate-100 border-slate-200 text-slate-400'
                                    : isUpcoming
                                      ? 'bg-amber-50 border-amber-200/80 text-amber-600'
                                      : qty > 0
                                        ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
                                        : 'bg-slate-50 border-slate-200 text-blue-600'
                                    }`}
                                >
                                  <Ticket className="w-5 h-5" />
                                </div>

                                <div className="space-y-0.5 min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <h4 className="font-extrabold text-sm sm:text-base text-slate-900 tracking-tight truncate">
                                      {ticket.name}
                                    </h4>
                                    {isSoldOut ? (
                                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200/70 shrink-0">
                                        Sold Out
                                      </span>
                                    ) : isAvailable ? (
                                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/70 shrink-0">
                                        Tersedia
                                      </span>
                                    ) : null}
                                  </div>

                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span
                                      className={`text-sm sm:text-base font-black ${isSoldOut || isEnded
                                        ? 'line-through text-slate-400 decoration-rose-500 decoration-2'
                                        : qty > 0
                                          ? 'text-blue-700'
                                          : 'text-slate-900'
                                        }`}
                                    >
                                      Rp {priceNum.toLocaleString('id-ID')}
                                    </span>
                                    {hasMeaningfulDesc && (
                                      <>
                                        <span className="text-slate-300 text-xs hidden sm:inline">•</span>
                                        <span className="text-xs text-slate-400 truncate hidden sm:inline">
                                          {ticket.description}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* Right Side: Status or Stepper */}
                              <div className="shrink-0 flex items-center">
                                {isUpcoming ? (
                                  <div className="flex flex-col items-end gap-0.5">
                                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200/90 text-amber-800 shadow-2xs">
                                      <Clock className="w-3.5 h-3.5 text-amber-600 animate-pulse shrink-0" />
                                      <span className="font-mono text-xs font-black tracking-tight">
                                        {sched.timeLeftFormatted || 'Segera'}
                                      </span>
                                    </div>
                                    <span className="text-[10px] font-extrabold text-amber-700/80 pr-1">
                                      Segera Dibuka
                                    </span>
                                  </div>
                                ) : isSoldOut || isEnded ? (
                                  <span className="px-3.5 py-1.5 rounded-xl bg-rose-50 text-rose-600 text-xs font-black border border-rose-200/80 shadow-2xs">
                                    Sold Out
                                  </span>
                                ) : (
                                  <div className="flex items-center gap-1 bg-slate-100/90 p-1 rounded-xl border border-slate-200/90 shadow-2xs">
                                    <button
                                      type="button"
                                      onClick={() => handleQuantityChange(ticket.id, qty - 1)}
                                      disabled={qty <= 0}
                                      className="w-8 h-8 rounded-lg bg-white hover:bg-slate-50 disabled:opacity-30 disabled:hover:bg-white text-slate-800 font-black text-sm flex items-center justify-center cursor-pointer disabled:cursor-not-allowed shadow-2xs active:scale-95 transition-all"
                                    >
                                      -
                                    </button>
                                    <span className="w-7 text-center text-sm font-black text-slate-900">
                                      {qty}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleQuantityChange(ticket.id, qty + 1)}
                                      disabled={totalTicketCount >= 4}
                                      className="w-8 h-8 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-30 disabled:hover:bg-blue-600 text-white font-black text-sm flex items-center justify-center cursor-pointer disabled:cursor-not-allowed shadow-xs active:scale-95 transition-all"
                                    >
                                      +
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ));
                })()}
              </div>
            </div>

            {/* Step 2 Block: Data Pemesan */}
            <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-8 border border-slate-200/90 shadow-xs space-y-3 sm:space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <User className="w-5 h-5 text-blue-600" /> 2. Data Pemesan Tiket
                </h3>
                {isUserLoggedIn && (
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Otomatis Terisi
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="space-y-1.5">
                  <label className="font-extrabold text-slate-800">Nama Lengkap Pemesan *</label>
                  <input
                    type="text"
                    required
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    placeholder="Masukkan nama lengkap"
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="font-extrabold text-slate-800">Alamat Email *</label>
                  <input
                    type="email"
                    required
                    value={buyerEmail}
                    onChange={(e) => setBuyerEmail(e.target.value)}
                    placeholder="nama@email.com"
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="font-extrabold text-slate-800">Nomor WhatsApp *</label>
                    <span
                      className={`text-[11px] font-bold transition-colors ${isBuyerPhoneValid
                        ? 'text-emerald-600'
                        : buyerPhone.length > 0
                          ? 'text-amber-600'
                          : 'text-slate-400'
                        }`}
                    >
                      {isBuyerPhoneValid ? '✓ Nomor Valid' : `${buyerPhone.length}/12 digit`}
                    </span>
                  </div>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={13}
                    required
                    value={buyerPhone}
                    onChange={(e) => {
                      const val = e.target.value.replace(/\D/g, '').slice(0, 13);
                      setBuyerPhone(val);
                    }}
                    placeholder="Contoh: 081234567890"
                    className={`w-full px-4 py-2.5 bg-slate-50 border rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none transition-all ${isBuyerPhoneValid
                      ? 'border-emerald-500 focus:border-emerald-600 bg-emerald-50/20'
                      : buyerPhone.length > 0
                        ? 'border-amber-400 focus:border-amber-500 bg-amber-50/20'
                        : 'border-slate-300 focus:border-blue-600'
                      }`}
                  />
                  {buyerPhone.length > 0 && !isBuyerPhoneValid ? (
                    <p className="text-[10px] text-amber-600 font-bold flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      {buyerPhone.length < 10
                        ? `Nomor WhatsApp minimal 10 digit (kurang ${10 - buyerPhone.length} digit)`
                        : !buyerPhone.startsWith('08') && !buyerPhone.startsWith('628') && !buyerPhone.startsWith('8')
                          ? 'Nomor WA umumnya diawali 08 (contoh: 081234567890)'
                          : 'Nomor WhatsApp harus 10 - 13 digit angka'}
                    </p>
                  ) : isBuyerPhoneValid ? (
                    <p className="text-[10px] text-emerald-600 font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> Nomor WhatsApp aktif terverifikasi
                    </p>
                  ) : (
                    <p className="text-[10px] text-slate-400 font-medium">
                      Nomor WA 10 - 12 digit untuk pengiriman e-tiket
                    </p>
                  )}
                </div>

                {(() => {
                  const buyerIdMeta = getIdentityValidationMeta(buyerNik, buyerIdentityType);
                  return (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="font-extrabold text-slate-800">Identitas (KTP / Passport) *</label>
                        <span
                          className={`text-[11px] font-bold transition-colors ${buyerIdMeta.isValid
                            ? 'text-emerald-600'
                            : buyerNik.length > 0
                              ? 'text-amber-600'
                              : 'text-slate-400'
                            }`}
                        >
                          {buyerIdMeta.badgeText}
                        </span>
                      </div>
                      <div className="flex gap-2">
                        <IdentityTypeSelect
                          ariaLabel="Jenis identitas pemesan"
                          value={buyerIdentityType}
                          onChange={(nextType) => {
                            setBuyerIdentityType(nextType);
                            setBuyerNik((prev) => sanitizeIdentityNumber(prev, nextType));
                          }}
                          className="py-2.5 px-3 bg-slate-50 hover:bg-white border-slate-300 text-slate-800"
                        />
                        <input
                          type="text"
                          inputMode={buyerIdMeta.inputMode}
                          maxLength={buyerIdMeta.maxLength}
                          required
                          value={buyerNik}
                          onChange={(e) => {
                            setBuyerNik(sanitizeIdentityNumber(e.target.value, buyerIdentityType));
                          }}
                          placeholder={buyerIdMeta.placeholder}
                          className={`w-full px-4 py-2.5 bg-slate-50 border rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none font-mono transition-all ${buyerIdMeta.isValid
                            ? 'border-emerald-500 focus:border-emerald-600 bg-emerald-50/20'
                            : buyerNik.length > 0
                              ? 'border-amber-400 focus:border-amber-500 bg-amber-50/20'
                              : 'border-slate-300 focus:border-blue-600'
                            }`}
                        />
                      </div>
                      {buyerNik.length > 0 && !buyerIdMeta.isValid ? (
                        <p className="text-[10px] text-amber-600 font-bold flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {buyerIdMeta.errorText}
                        </p>
                      ) : buyerIdMeta.isValid ? (
                        <p className="text-[10px] text-emerald-600 font-bold flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> {buyerIdMeta.successText}
                        </p>
                      ) : (
                        <p className="text-[10px] text-slate-400 font-medium">
                          {buyerIdMeta.helperText}
                        </p>
                      )}
                    </div>
                  );
                })()}

                {/* 
                <div className="space-y-1.5 sm:col-span-2">
                  <div className="flex items-center justify-between">
                    <label className="font-extrabold text-slate-800">Alamat Lengkap Pemesan *</label>
                    <span className="text-[10px] text-slate-400 font-medium">Format domisili / catatan pengiriman</span>
                  </div>

                  <div className="border border-slate-300 rounded-2xl bg-white shadow-2xs overflow-hidden focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/10 transition-all">
                    <div className="px-3.5 py-2 bg-white border-b border-slate-200 flex items-center gap-1 sm:gap-2 flex-wrap select-none">
                      <button
                        type="button"
                        onClick={() => handleApplyAddressFormat('bold')}
                        className="p-1.5 rounded-lg text-slate-700 hover:text-slate-950 hover:bg-slate-100 transition-colors cursor-pointer"
                        title="Bold (Tebal)"
                      >
                        <Bold className="w-4 h-4 stroke-[2.5]" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleApplyAddressFormat('italic')}
                        className="p-1.5 rounded-lg text-slate-700 hover:text-slate-950 hover:bg-slate-100 transition-colors cursor-pointer"
                        title="Italic (Miring)"
                      >
                        <Italic className="w-4 h-4 stroke-[2.5]" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleApplyAddressFormat('underline')}
                        className="p-1.5 rounded-lg text-slate-700 hover:text-slate-950 hover:bg-slate-100 transition-colors cursor-pointer"
                        title="Underline (Garis Bawah)"
                      >
                        <Underline className="w-4 h-4 stroke-[2.5]" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleApplyAddressFormat('strike')}
                        className="p-1.5 rounded-lg text-slate-700 hover:text-slate-950 hover:bg-slate-100 transition-colors cursor-pointer"
                        title="Strikethrough (Coret)"
                      >
                        <Strikethrough className="w-4 h-4 stroke-[2.5]" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleApplyAddressFormat('quote')}
                        className="p-1.5 rounded-lg text-slate-700 hover:text-slate-950 hover:bg-slate-100 transition-colors cursor-pointer"
                        title="Quote (Kutipan)"
                      >
                        <Quote className="w-4 h-4 stroke-[2.5]" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleApplyAddressFormat('link')}
                        className="p-1.5 rounded-lg text-slate-700 hover:text-slate-950 hover:bg-slate-100 transition-colors cursor-pointer"
                        title="Link (Tautan)"
                      >
                        <Link2 className="w-4 h-4 stroke-[2.5]" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleApplyAddressFormat('ordered-list')}
                        className="p-1.5 rounded-lg text-slate-700 hover:text-slate-950 hover:bg-slate-100 transition-colors cursor-pointer"
                        title="Numbered List (Daftar Angka)"
                      >
                        <ListOrdered className="w-4 h-4 stroke-[2.5]" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleApplyAddressFormat('bullet-list')}
                        className="p-1.5 rounded-lg text-slate-700 hover:text-slate-950 hover:bg-slate-100 transition-colors cursor-pointer"
                        title="Bullet List (Daftar Poin)"
                      >
                        <List className="w-4 h-4 stroke-[2.5]" />
                      </button>
                    </div>

                    <textarea
                      ref={addressTextareaRef}
                      rows={3}
                      required
                      value={buyerAddress}
                      onChange={(e) => setBuyerAddress(e.target.value)}
                      placeholder="Masukkan alamat domisili lengkap (nama jalan, nomor rumah, RT/RW, kelurahan, kecamatan, kota, kode pos)..."
                      className="w-full p-4 bg-white border-0 text-xs text-slate-900 placeholder-slate-400 focus:outline-none resize-y min-h-[100px] leading-relaxed"
                    />
                  </div>
                </div>
                */}
              </div>
            </div>

            {/* Step 3 Block: Data Pemegang Tiket */}
            <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-8 border border-slate-200/90 shadow-xs space-y-3 sm:space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-blue-600" /> 3. Data Pemegang Tiket ({ticketHolders.length} Tiket)
                </h3>
              </div>

              <div className="space-y-4">
                {ticketHolders.map((holder, idx) => {
                  const isHolderSame = !!sameAsBuyerFlags[idx];

                  return (
                    <div key={idx} className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-blue-700 block">
                          Pemegang Tiket #{idx + 1}
                        </span>

                        <label className="flex items-center gap-2 text-xs font-bold text-blue-600 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={isHolderSame}
                            onChange={(e) => handleToggleSameAsBuyer(idx, e.target.checked)}
                            className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
                          />
                          <span>Samakan dengan Pemesan</span>
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div>
                          <input
                            type="text"
                            required
                            value={holder.name}
                            disabled={isHolderSame}
                            onChange={(e) => {
                              const val = e.target.value;
                              setTicketHolders((prev) => {
                                const next = [...prev];
                                next[idx] = { ...next[idx], name: val };
                                return next;
                              });
                            }}
                            placeholder="Nama Pemegang Tiket"
                            className={`w-full px-3.5 py-2 border rounded-xl text-xs text-slate-900 focus:outline-none transition-all ${isHolderSame
                              ? 'bg-slate-100/80 border-slate-200 font-semibold cursor-not-allowed text-slate-500'
                              : 'bg-white border-slate-300 focus:border-blue-600'
                              }`}
                          />
                        </div>

                        <div>
                          <input
                            type="tel"
                            inputMode="numeric"
                            maxLength={13}
                            required
                            value={holder.phone}
                            disabled={isHolderSame}
                            onChange={(e) => {
                              const val = e.target.value.replace(/\D/g, '').slice(0, 13);
                              setTicketHolders((prev) => {
                                const next = [...prev];
                                next[idx] = { ...next[idx], phone: val };
                                return next;
                              });
                            }}
                            placeholder="WhatsApp (10-13 digit)"
                            className={`w-full px-3.5 py-2 border rounded-xl text-xs text-slate-900 focus:outline-none transition-all ${isHolderSame
                              ? 'bg-slate-100/80 border-slate-200 font-semibold cursor-not-allowed text-slate-500'
                              : holder.phone.replace(/\D/g, '').length >= 10 && holder.phone.replace(/\D/g, '').length <= 13
                                ? 'bg-white border-emerald-500 focus:border-emerald-600'
                                : holder.phone.length > 0
                                  ? 'bg-white border-amber-400 focus:border-amber-500'
                                  : 'bg-white border-slate-300 focus:border-blue-600'
                              }`}
                          />
                          {!isHolderSame && holder.phone.length > 0 && (holder.phone.replace(/\D/g, '').length < 10 || holder.phone.replace(/\D/g, '').length > 13) && (
                            <span className="text-[10px] text-amber-600 font-bold block mt-1">
                              WA: {holder.phone.length}/12 digit (min. 10)
                            </span>
                          )}
                        </div>

                        <div>
                          <input
                            type="email"
                            value={holder.email}
                            disabled={isHolderSame}
                            onChange={(e) => {
                              const val = e.target.value;
                              setTicketHolders((prev) => {
                                const next = [...prev];
                                next[idx] = { ...next[idx], email: val };
                                return next;
                              });
                            }}
                            placeholder="Email Pemegang (Opsional)"
                            className={`w-full px-3.5 py-2 border rounded-xl text-xs text-slate-900 focus:outline-none transition-all ${isHolderSame
                              ? 'bg-slate-100/80 border-slate-200 font-semibold cursor-not-allowed text-slate-500'
                              : 'bg-white border-slate-300 focus:border-blue-600'
                              }`}
                          />
                        </div>

                        {(() => {
                          const holderIdMeta = getIdentityValidationMeta(holder.nik, holder.identityType);
                          return (
                            <div>
                              <div className="flex gap-2">
                                <IdentityTypeSelect
                                  ariaLabel={`Jenis identitas pemegang tiket ${idx + 1}`}
                                  value={holder.identityType}
                                  disabled={isHolderSame}
                                  onChange={(nextType) => {
                                    setTicketHolders((prev) => {
                                      const next = [...prev];
                                      next[idx] = {
                                        ...next[idx],
                                        identityType: nextType,
                                        nik: sanitizeIdentityNumber(next[idx].nik, nextType),
                                      };
                                      return next;
                                    });
                                  }}
                                  className={`py-2 px-3 ${
                                    isHolderSame
                                      ? 'bg-slate-100/80 border-slate-200 text-slate-500 cursor-not-allowed'
                                      : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-800'
                                  }`}
                                />
                                <input
                                  type="text"
                                  inputMode={holderIdMeta.inputMode}
                                  maxLength={holderIdMeta.maxLength}
                                  required
                                  value={holder.nik}
                                  disabled={isHolderSame}
                                  onChange={(e) => {
                                    const val = sanitizeIdentityNumber(e.target.value, holder.identityType);
                                    setTicketHolders((prev) => {
                                      const next = [...prev];
                                      next[idx] = { ...next[idx], nik: val };
                                      return next;
                                    });
                                  }}
                                  placeholder={holder.identityType === 'PASSPORT' ? 'No. Passport (cth: A1234567)' : 'NIK KTP (16 Digit)'}
                                  className={`w-full px-3.5 py-2 border rounded-xl text-xs text-slate-900 focus:outline-none font-mono transition-all ${isHolderSame
                                    ? 'bg-slate-100/80 border-slate-200 font-semibold cursor-not-allowed text-slate-500'
                                    : holderIdMeta.isValid
                                      ? 'bg-white border-emerald-500 focus:border-emerald-600'
                                      : holder.nik.length > 0
                                        ? 'bg-white border-amber-400 focus:border-amber-500'
                                        : 'bg-white border-slate-300 focus:border-blue-600'
                                    }`}
                                />
                              </div>
                              {!isHolderSame && holder.nik.length > 0 && !holderIdMeta.isValid && (
                                <span className="text-[10px] text-amber-600 font-bold block mt-1">
                                  {holderIdMeta.errorText}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Step 4 Block: Voucher Promo & Referral */}
            <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-slate-200/90 shadow-xs space-y-3 sm:space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <Tag className="w-4 h-4 text-blue-600" /> Kode Promo & Diskon (Opsional)
                </h3>

                <label className="flex items-center gap-2 text-xs font-bold text-blue-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isUsePromoChecked}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setIsUsePromoChecked(checked);
                      if (!checked) {
                        setAppliedPromo(null);
                        setPromoCodeInput('');
                        setPromoError(null);
                        setPromoSuccess(null);
                      }
                    }}
                    className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
                  />
                  <span>Gunakan Kode Promo</span>
                </label>
              </div>

              {isUsePromoChecked ? (
                <div className="space-y-3 pt-1 animate-in fade-in-0 duration-200">
                  {appliedPromo ? (
                    <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-500/10 via-emerald-50 to-teal-50 border border-emerald-300 p-4 shadow-xs transition-all animate-in zoom-in-95 duration-200">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                            <Sparkles className="w-5 h-5 animate-pulse" />
                          </div>
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded-lg bg-emerald-600 text-white font-mono text-[11px] font-extrabold tracking-wider uppercase shadow-2xs">
                                {appliedPromo.code}
                              </span>
                              {appliedPromo.benefit_name ? (
                                <span className="text-xs font-black text-amber-900 flex items-center gap-1">
                                  <Coffee className="w-3.5 h-3.5 text-amber-600" /> Bonus: {appliedPromo.benefit_name}
                                </span>
                              ) : (
                                <span className="text-xs font-black text-emerald-950">
                                  Hemat Rp {appliedPromo.discountAmount.toLocaleString('id-ID')}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-emerald-700 font-bold">
                              Voucher promo berhasil terpasang pada transaksi ini!
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setAppliedPromo(null);
                            setPromoCodeInput('');
                            setPromoSuccess(null);
                            setPromoError(null);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-white hover:bg-rose-50 border border-rose-200 text-rose-600 text-xs font-extrabold transition-all flex items-center gap-1 shrink-0 cursor-pointer shadow-2xs hover:border-rose-300 active:scale-95"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Hapus</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <input
                            type="text"
                            value={promoCodeInput}
                            onChange={(e) => {
                              setPromoCodeInput(e.target.value.toUpperCase());
                              if (promoError) setPromoError(null);
                            }}
                            placeholder="Masukkan Kode Voucher (e.g. GET_DAY)"
                            className="w-full px-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 font-mono font-extrabold uppercase placeholder-slate-400 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none transition-all"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={handleApplyPromo}
                          disabled={isApplyingPromo || !promoCodeInput.trim()}
                          className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer shadow-md shadow-blue-600/20 active:scale-95 shrink-0"
                        >
                          {isApplyingPromo ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Memeriksa...</span>
                            </>
                          ) : (
                            'Gunakan'
                          )}
                        </button>
                      </div>

                      {promoError && (
                        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2 animate-in fade-in-0 duration-150">
                          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                          <span>{promoError}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-400 font-medium italic">
                  Centang checkbox "Gunakan Kode Promo" di atas jika Anda memiliki voucher diskon.
                </p>
              )}
            </div>

            {/* Step 5 Block: Terms Agreement Checkbox & Next Button (Desktop View Only) */}
            <div className="hidden sm:block bg-white rounded-3xl p-6 border border-slate-200/90 shadow-xs space-y-4">
              <div className="flex items-center gap-2 text-xs text-slate-700 font-medium">
                <input
                  type="checkbox"
                  id="terms-checkbox-page"
                  checked={isAgreedTerms}
                  onChange={(e) => setIsAgreedTerms(e.target.checked)}
                  className="w-4 h-4 accent-blue-600 rounded cursor-pointer shrink-0"
                />
                <label htmlFor="terms-checkbox-page" className="cursor-pointer select-none">
                  Saya menyetujui <Link href="/terms" target="_blank" className="font-extrabold text-blue-600 underline">Ketentuan Layanan</Link> & <Link href="/privacy" target="_blank" className="font-extrabold text-blue-600 underline">Kebijakan Privasi Metix</Link>.
                </label>
              </div>

              {errorMessage && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {!isStep1Valid && !errorMessage && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>
                    {totalTicketCount === 0
                      ? 'Pilih minimal 1 tiket terlebih dahulu.'
                      : !isAgreedTerms
                        ? 'Centang persetujuan Ketentuan Layanan di atas.'
                        : 'Lengkapi seluruh field identitas (Nama, Email, WA, KTP/Passport) dengan benar.'}
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  if (isStep1Valid) {
                    setCurrentStep(2);
                    if (typeof window !== 'undefined') {
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  }
                }}
                disabled={!isStep1Valid}
                className="w-full py-4 rounded-2xl bg-blue-700 hover:bg-blue-800 disabled:opacity-40 disabled:cursor-not-allowed text-white font-black text-sm shadow-md shadow-blue-700/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Pilih Metode Pembayaran</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

          </div>
        )}

        {/* ================= TAHAP 2: PILIH METODE PEMBAYARAN & KONFIRMASI ================= */}
        {currentStep === 2 && (
          <div className="space-y-4 sm:space-y-6 animate-in fade-in-0">
            {/* Recommendation Hero QRIS Card */}
            <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-8 border border-slate-200/90 shadow-xs space-y-3 sm:space-y-4">
              <div className="flex flex-wrap items-center justify-between border-b border-slate-100 pb-3 gap-2">
                <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                  <QrCode className="w-5 h-5 text-blue-600 shrink-0" /> Pilih Metode Pembayaran
                </h3>
                <span className="text-[11px] sm:text-xs font-extrabold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200 flex items-center gap-1 shrink-0 whitespace-nowrap">
                  <Sparkles className="w-3 h-3 text-amber-500" /> Rekomendasi Instan
                </span>
              </div>

              {/* QRIS HERO CARD */}
              {(() => {
                const isQris = selectedPaymentCategory === 'QRIS';
                const qrisRate = totalTicketCount === 1 ? 0.07 : totalTicketCount === 2 ? 0.067 : totalTicketCount === 3 ? 0.063 : 0.059;
                const qrisFee = totalPrice > 0 ? Math.floor(totalPrice * qrisRate) : 0;
                return (
                  <div
                    onClick={() => {
                      setSelectedPaymentCategory('QRIS');
                      setActiveCategoryTab('QRIS');
                    }}
                    className={`relative rounded-3xl p-4 sm:p-5 transition-all duration-300 cursor-pointer overflow-hidden border ${isQris
                      ? 'bg-gradient-to-br from-blue-700 via-blue-800 to-indigo-900 border-amber-400 text-white shadow-xl shadow-blue-700/20 ring-2 ring-amber-400/50'
                      : 'bg-slate-900 text-white hover:border-amber-400/50'
                      }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <span className="px-2.5 py-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-wider whitespace-nowrap">
                        ⚡ RECOMMENDED • PROSES 5 DETIK
                      </span>
                      <span className="text-[10px] font-extrabold text-amber-300 whitespace-nowrap">
                        Terkonfirmasi Otomatis
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start sm:items-center gap-3">
                        <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
                          <QrCode className="w-5 h-5 sm:w-6 sm:h-6 text-amber-300" />
                        </div>
                        <div className="space-y-0.5">
                          <h4 className="font-black text-xs sm:text-sm text-white leading-tight">
                            QRIS Instant (All E-Wallet & Bank)
                          </h4>
                          <p className="text-[11px] sm:text-xs text-blue-100/80 font-medium leading-normal">
                            BCA, Mandiri, BRI, BNI, GoPay, OVO, ShopeePay, DANA & Semua M-Banking
                          </p>
                        </div>
                      </div>
                      {isQris && (
                        <div className="self-end sm:self-auto w-7 h-7 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shrink-0 shadow-xs">
                          <Check className="w-4 h-4 text-slate-950 stroke-[3]" />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Other Payment Categories Selector with Full Bank Sub-Options */}
              <div className="pt-2 space-y-3">
                <span className="text-xs font-extrabold text-slate-400 uppercase tracking-wider block">
                  Atau Pilih Bank / Metode Pembayaran Lainnya
                </span>

                <div className="space-y-2.5">
                  {/* 1. VIRTUAL ACCOUNT / TRANSFER BANK (ALL BANKS) */}
                  <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white shadow-2xs">
                    <button
                      type="button"
                      onClick={() => {
                        const isCurrentlyOpen = activeCategoryTab === 'VA';
                        if (isCurrentlyOpen) {
                          setActiveCategoryTab('');
                        } else {
                          setActiveCategoryTab('VA');
                          if (!selectedPaymentCategory.startsWith('VIRTUAL_ACCOUNT_')) {
                            setSelectedPaymentCategory('VIRTUAL_ACCOUNT_BNI');
                          }
                        }
                      }}
                      className={`w-full p-3.5 text-left flex items-center justify-between gap-2.5 transition-all cursor-pointer ${selectedPaymentCategory.startsWith('VIRTUAL_ACCOUNT_') || activeCategoryTab === 'VA'
                        ? 'bg-blue-50/80 border-blue-600 font-extrabold text-blue-950'
                        : 'hover:bg-slate-50 text-slate-800'
                        }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${selectedPaymentCategory.startsWith('VIRTUAL_ACCOUNT_') ? 'bg-blue-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600'}`}>
                          <Building2 className="w-4.5 h-4.5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <span className="font-extrabold text-xs text-slate-900 block">Virtual Account / Transfer Bank</span>
                          <span className="text-[10px] text-slate-500 font-bold block truncate">BNI, BRI, BTN, Permata, BSI, CIMB, Danamon, Maybank, Neo, Sinarmas</span>
                        </div>
                      </div>
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${activeCategoryTab === 'VA' || selectedPaymentCategory.startsWith('VIRTUAL_ACCOUNT_')
                          ? 'bg-blue-100 text-blue-700'
                          : 'bg-slate-100 text-slate-600'
                          }`}
                      >
                        <ChevronRight
                          className={`w-4 h-4 transition-transform duration-200 ${activeCategoryTab === 'VA' ? 'rotate-90' : ''}`}
                        />
                      </div>
                    </button>

                    {activeCategoryTab === 'VA' && (
                      <div className="p-2.5 sm:p-3 bg-slate-50/90 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[164px] sm:max-h-none overflow-y-auto animate-in fade-in-0">
                        {[
                          // { id: 'VIRTUAL_ACCOUNT_BCA', name: 'BCA VA' },
                          // { id: 'VIRTUAL_ACCOUNT_MANDIRI', name: 'Mandiri VA' },
                          { id: 'VIRTUAL_ACCOUNT_BNI', name: 'BNI VA' },
                          { id: 'VIRTUAL_ACCOUNT_BRI', name: 'BRI VA' },
                          { id: 'VIRTUAL_ACCOUNT_BTN', name: 'BTN VA' },
                          { id: 'VIRTUAL_ACCOUNT_PERMATA', name: 'Permata VA' },
                          { id: 'VIRTUAL_ACCOUNT_BSI', name: 'BSI VA' },
                          { id: 'VIRTUAL_ACCOUNT_CIMB', name: 'CIMB VA' },
                          { id: 'VIRTUAL_ACCOUNT_DANAMON', name: 'Danamon VA' },
                          { id: 'VIRTUAL_ACCOUNT_MAYBANK', name: 'Maybank VA' },
                          { id: 'VIRTUAL_ACCOUNT_SINARMAS', name: 'Sinarmas VA' },
                          { id: 'VIRTUAL_ACCOUNT_BNC', name: 'BNC Neo VA' },
                        ].map((bank) => (
                          <button
                            key={bank.id}
                            type="button"
                            onClick={() => {
                              setSelectedPaymentCategory(bank.id);
                              setActiveCategoryTab('VA');
                            }}
                            className={`p-2.5 rounded-xl border text-xs text-left font-extrabold transition-all cursor-pointer flex items-center justify-between gap-1 ${selectedPaymentCategory === bank.id
                              ? 'bg-blue-600 text-white border-blue-600 shadow-xs ring-1 ring-blue-600/30'
                              : 'bg-white border-slate-200 hover:border-slate-300 text-slate-800'
                              }`}
                          >
                            <span className="truncate">{bank.name}</span>
                            {selectedPaymentCategory === bank.id && <Check className="w-3.5 h-3.5 text-white shrink-0" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* 2. E-WALLET */}
                  {/* <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white shadow-2xs">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveCategoryTab('EWALLET');
                        if (!selectedPaymentCategory.startsWith('EMONEY_')) {
                          setSelectedPaymentCategory('EMONEY_OVO');
                        }
                      }}
                      className={`w-full p-3.5 text-left flex items-center justify-between gap-2 transition-all cursor-pointer ${selectedPaymentCategory.startsWith('EMONEY_') || activeCategoryTab === 'EWALLET'
                        ? 'bg-blue-50/80 border-blue-600 font-extrabold text-blue-950'
                        : 'hover:bg-slate-50 text-slate-800'
                        }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${selectedPaymentCategory.startsWith('EMONEY_') ? 'bg-blue-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600'}`}>
                          <Wallet className="w-4.5 h-4.5" />
                        </div>
                        <div className="min-w-0">
                          <span className="font-extrabold text-xs text-slate-900 block">E-Wallet & M-Banking Instant</span>
                          <span className="text-[10px] text-slate-500 font-bold block truncate">GoPay, OVO, ShopeePay, DANA, LinkAja</span>
                        </div>
                      </div>
                      <ChevronDown className={`w-4 h-4 transition-transform shrink-0 ${selectedPaymentCategory.startsWith('EMONEY_') ? 'rotate-180 text-blue-600' : 'text-slate-400'}`} />
                    </button>

                    {(selectedPaymentCategory.startsWith('EMONEY_') || activeCategoryTab === 'EWALLET') && (
                      <div className="p-3 bg-slate-50/90 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-3 gap-2 animate-in fade-in-0">
                        {[
                          { id: 'EMONEY_OVO', name: 'OVO' },
                          { id: 'EMONEY_DANA', name: 'DANA' },
                          { id: 'EMONEY_SHOPEEPAY', name: 'ShopeePay' },
                          { id: 'EMONEY_GOPAY', name: 'GoPay' },
                          { id: 'EMONEY_LINKAJA', name: 'LinkAja' },
                        ].map((wallet) => (
                          <button
                            key={wallet.id}
                            type="button"
                            onClick={() => {
                              setSelectedPaymentCategory(wallet.id);
                              setActiveCategoryTab('EWALLET');
                            }}
                            className={`p-2.5 rounded-xl border text-xs text-left font-extrabold transition-all cursor-pointer flex items-center justify-between gap-1 ${selectedPaymentCategory === wallet.id
                              ? 'bg-blue-600 text-white border-blue-600 shadow-xs ring-1 ring-blue-600/30'
                              : 'bg-white border-slate-200 hover:border-slate-300 text-slate-800'
                              }`}
                          >
                            <span className="truncate">{wallet.name}</span>
                            {selectedPaymentCategory === wallet.id && <Check className="w-3.5 h-3.5 text-white shrink-0" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div> */}

                  {/* 3. GERAI RETAIL */}
                  {/* <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white shadow-2xs">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveCategoryTab('RETAIL');
                        if (selectedPaymentCategory !== 'ALFAMART' && selectedPaymentCategory !== 'INDOMARET') {
                          setSelectedPaymentCategory('ALFAMART');
                        }
                      }}
                      className={`w-full p-3.5 text-left flex items-center justify-between gap-2 transition-all cursor-pointer ${selectedPaymentCategory === 'ALFAMART' || selectedPaymentCategory === 'INDOMARET' || activeCategoryTab === 'RETAIL'
                        ? 'bg-blue-50/80 border-blue-600 font-extrabold text-blue-950'
                        : 'hover:bg-slate-50 text-slate-800'
                        }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${selectedPaymentCategory === 'ALFAMART' || selectedPaymentCategory === 'INDOMARET' ? 'bg-blue-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600'}`}>
                          <Store className="w-4.5 h-4.5" />
                        </div>
                        <div className="min-w-0">
                          <span className="font-extrabold text-xs text-slate-900 block">Gerai Retail Outlets</span>
                          <span className="text-[10px] text-slate-500 font-bold block truncate">Alfamart, Indomaret</span>
                        </div>
                      </div>
                      <ChevronDown className={`w-4 h-4 transition-transform shrink-0 ${selectedPaymentCategory === 'ALFAMART' || selectedPaymentCategory === 'INDOMARET' ? 'rotate-180 text-blue-600' : 'text-slate-400'}`} />
                    </button>

                    {(selectedPaymentCategory === 'ALFAMART' || selectedPaymentCategory === 'INDOMARET' || activeCategoryTab === 'RETAIL') && (
                      <div className="p-3 bg-slate-50/90 border-t border-slate-200 grid grid-cols-2 gap-2 animate-in fade-in-0">
                        {[
                          { id: 'ALFAMART', name: 'Alfamart / Alfamidi' },
                          { id: 'INDOMARET', name: 'Indomaret' },
                        ].map((store) => (
                          <button
                            key={store.id}
                            type="button"
                            onClick={() => {
                              setSelectedPaymentCategory(store.id);
                              setActiveCategoryTab('RETAIL');
                            }}
                            className={`p-2.5 rounded-xl border text-xs text-left font-extrabold transition-all cursor-pointer flex items-center justify-between gap-1 ${selectedPaymentCategory === store.id
                              ? 'bg-blue-600 text-white border-blue-600 shadow-xs ring-1 ring-blue-600/30'
                              : 'bg-white border-slate-200 hover:border-slate-300 text-slate-800'
                              }`}
                          >
                            <span className="truncate">{store.name}</span>
                            {selectedPaymentCategory === store.id && <Check className="w-3.5 h-3.5 text-white shrink-0" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div> */}

                  {/* 4. PAYLATER */}
                  {/* <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white shadow-2xs">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveCategoryTab('PAYLATER');
                        if (selectedPaymentCategory !== 'KREDIVO' && selectedPaymentCategory !== 'AKULAKU' && selectedPaymentCategory !== 'INDODANA') {
                          setSelectedPaymentCategory('KREDIVO');
                        }
                      }}
                      className={`w-full p-3.5 text-left flex items-center justify-between gap-2 transition-all cursor-pointer ${selectedPaymentCategory === 'KREDIVO' || selectedPaymentCategory === 'AKULAKU' || selectedPaymentCategory === 'INDODANA' || activeCategoryTab === 'PAYLATER'
                        ? 'bg-blue-50/80 border-blue-600 font-extrabold text-blue-950'
                        : 'hover:bg-slate-50 text-slate-800'
                        }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${selectedPaymentCategory === 'KREDIVO' || selectedPaymentCategory === 'AKULAKU' || selectedPaymentCategory === 'INDODANA' ? 'bg-blue-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600'}`}>
                          <Zap className="w-4.5 h-4.5" />
                        </div>
                        <div className="min-w-0">
                          <span className="font-extrabold text-xs text-slate-900 block">Paylater Cicilan</span>
                          <span className="text-[10px] text-slate-500 font-bold block truncate">Kredivo, Akulaku, Indodana</span>
                        </div>
                      </div>
                      <ChevronDown className={`w-4 h-4 transition-transform shrink-0 ${selectedPaymentCategory === 'KREDIVO' || selectedPaymentCategory === 'AKULAKU' || selectedPaymentCategory === 'INDODANA' ? 'rotate-180 text-blue-600' : 'text-slate-400'}`} />
                    </button>

                    {(selectedPaymentCategory === 'KREDIVO' || selectedPaymentCategory === 'AKULAKU' || selectedPaymentCategory === 'INDODANA' || activeCategoryTab === 'PAYLATER') && (
                      <div className="p-3 bg-slate-50/90 border-t border-slate-200 grid grid-cols-3 gap-2 animate-in fade-in-0">
                        {[
                          { id: 'KREDIVO', name: 'Kredivo' },
                          { id: 'AKULAKU', name: 'Akulaku' },
                          { id: 'INDODANA', name: 'Indodana' },
                        ].map((pl) => (
                          <button
                            key={pl.id}
                            type="button"
                            onClick={() => {
                              setSelectedPaymentCategory(pl.id);
                              setActiveCategoryTab('PAYLATER');
                            }}
                            className={`p-2.5 rounded-xl border text-xs text-left font-extrabold transition-all cursor-pointer flex items-center justify-between gap-1 ${selectedPaymentCategory === pl.id
                              ? 'bg-blue-600 text-white border-blue-600 shadow-xs ring-1 ring-blue-600/30'
                              : 'bg-white border-slate-200 hover:border-slate-300 text-slate-800'
                              }`}
                          >
                            <span className="truncate">{pl.name}</span>
                            {selectedPaymentCategory === pl.id && <Check className="w-3.5 h-3.5 text-white shrink-0" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div> */}

                  {/* 5. KARTU KREDIT / DEBIT */}
                  {/* <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white shadow-2xs">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPaymentCategory('CREDIT_CARD');
                        setActiveCategoryTab('CREDIT_CARD');
                      }}
                      className={`w-full p-3.5 text-left flex items-center justify-between gap-2 transition-all cursor-pointer ${selectedPaymentCategory === 'CREDIT_CARD'
                        ? 'bg-blue-50/80 border-blue-600 font-extrabold text-blue-950 shadow-xs ring-1 ring-blue-600/30'
                        : 'hover:bg-slate-50 text-slate-800'
                        }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${selectedPaymentCategory === 'CREDIT_CARD' ? 'bg-blue-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600'}`}>
                          <CreditCard className="w-4.5 h-4.5" />
                        </div>
                        <div className="min-w-0">
                          <span className="font-extrabold text-xs text-slate-900 block">Kartu Kredit / Debit Visa & Mastercard</span>
                          <span className="text-[10px] text-slate-500 font-bold block">Pembayaran Instan Kartu Kredit</span>
                        </div>
                      </div>
                      {selectedPaymentCategory === 'CREDIT_CARD' && <Check className="w-4 h-4 text-blue-600 shrink-0" />}
                    </button>
                  </div> */}
                </div>
              </div>
            </div>

            {/* Rincian Tagihan Breakdown Card (Desktop) */}
            <div className="hidden sm:block bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-xs space-y-4">
              <h3 className="text-base font-black text-slate-900 border-b border-slate-100 pb-3">
                Rincian Pembayaran
              </h3>

              <div className="space-y-2.5 text-xs text-slate-700 font-medium">
                <div className="flex justify-between items-center">
                  <span>Subtotal Tiket</span>
                  <span className="font-extrabold text-slate-900">Rp {totalPrice.toLocaleString('id-ID')}</span>
                </div>

                <div className="flex justify-between items-center">
                  <span>Pajak</span>
                  <span className="font-extrabold text-slate-800">+Rp {localTaxAmount.toLocaleString('id-ID')}</span>
                </div>
                {platformFee > 0 && (
                  <div className="flex justify-between items-center">
                    <span>Biaya Layanan ({selectedPaymentName})</span>
                    <span className="font-extrabold text-slate-800">+Rp {platformFee.toLocaleString('id-ID')}</span>
                  </div>
                )}

                {appliedPromo && (
                  <>
                    {appliedPromo.discountAmount > 0 && (
                      <div className="flex justify-between items-center text-emerald-600 font-bold">
                        <span>Potongan Promo</span>
                        <span>-Rp {appliedPromo.discountAmount.toLocaleString('id-ID')}</span>
                      </div>
                    )}
                    {appliedPromo.benefit_name && (
                      <div className="flex justify-between items-center text-amber-700 font-bold text-xs bg-amber-50 p-2.5 rounded-xl border border-amber-200">
                        <span className="flex items-center gap-1.5">
                          <Coffee className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>Bonus Benefit:</span>
                        </span>
                        <span className="text-right">{appliedPromo.benefit_name}</span>
                      </div>
                    )}
                  </>
                )}

                <div className="pt-3 border-t border-slate-100 flex justify-between items-baseline">
                  <span className="text-sm font-black text-slate-900">TOTAL PEMBAYARAN</span>
                  <span className="text-xl font-black text-blue-700">
                    Rp {finalGrandTotal.toLocaleString('id-ID')}
                  </span>
                </div>
              </div>

              {errorMessage && (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* Step 2 Action Buttons (Desktop View) */}
              <div className="hidden sm:flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCurrentStep(1)}
                  className="px-5 py-4 rounded-2xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 font-extrabold text-xs transition-all cursor-pointer"
                >
                  Kembali ke Data
                </button>

                <button
                  type="button"
                  onClick={handleSubmitOrder}
                  disabled={isSubmitting}
                  className="flex-1 py-4 rounded-2xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-black text-sm shadow-md shadow-blue-700/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Memproses Pembayaran...</span>
                    </>
                  ) : (
                    <>
                      <span>Bayar & Terbitkan Tiket Now</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================= TAHAP 3: E-TICKET BERHASIL ================= */}
        {currentStep === 3 && completedOrder && (
          <div className="space-y-4 sm:space-y-6 animate-in zoom-in-95 duration-300">
            {completedOrder.status === 'PAID' ? (
              <div className="bg-gradient-to-br from-blue-700 via-blue-800 to-indigo-900 text-white backdrop-blur-xl rounded-2xl sm:rounded-3xl p-5 sm:p-10 border border-blue-500 text-center space-y-4 sm:space-y-6 shadow-2xl relative overflow-hidden">
                <div className="w-14 h-14 sm:w-20 sm:h-20 rounded-full bg-white/20 border-2 border-white flex items-center justify-center mx-auto text-white shadow-xl animate-bounce">
                  <CheckCircle2 className="w-7 h-7 sm:w-10 sm:h-10" />
                </div>

                <div className="space-y-1.5 sm:space-y-2">
                  <span className="inline-block px-3 py-1 sm:px-4 sm:py-1.5 rounded-full bg-emerald-400 text-slate-950 text-[10px] sm:text-xs font-black uppercase tracking-wider">
                    PEMBAYARAN TERKONFIRMASI & TIKET RESMI TERBIT
                  </span>
                  <h2 className="text-xl sm:text-3xl font-black text-white tracking-tight">Selamat! E-Ticket Berhasil Diterbitkan</h2>
                  <p className="text-xs sm:text-sm text-blue-100 max-w-lg mx-auto font-medium">
                    Order <strong>#{completedOrder.order_number || completedOrder.id}</strong> telah berhasil diproses. E-Ticket resmi telah dikirim ke email <strong>{buyerEmail}</strong>.
                  </p>
                </div>

                {/* Order Ticket QR Card */}
                <div className="max-w-md mx-auto p-4 sm:p-6 rounded-2xl sm:rounded-3xl bg-white text-slate-900 border border-slate-200 space-y-3 sm:space-y-4 text-left shadow-xl">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 sm:pb-3">
                    <div>
                      <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest block">EVENT</span>
                      <h4 className="font-black text-sm text-slate-900">{event.title}</h4>
                    </div>
                    <span className="text-xs font-black text-blue-700 bg-blue-50 px-2.5 py-1 rounded-xl border border-blue-200 shrink-0">
                      {totalTicketCount} Tiket
                    </span>
                  </div>

                  <div className="flex items-center justify-center p-3 sm:p-4 bg-slate-50 rounded-2xl border border-slate-200">
                    <QrCode className="w-28 h-28 sm:w-36 sm:h-36 text-slate-900" />
                  </div>

                  <div className="text-center space-y-1">
                    <span className="text-[10px] font-mono text-slate-400 uppercase tracking-widest block">KODE TIKET QR</span>
                    <span className="text-sm font-black text-blue-700 font-mono tracking-wider">
                      {completedOrder.order_number || 'MTX-TICKET-OFFICIAL-2026'}
                    </span>
                  </div>
                </div>

                {/* Action Buttons (Desktop) */}
                <div className="hidden sm:flex pt-2 flex-row items-center justify-center gap-3 max-w-md mx-auto">
                  <Link
                    href="/dashboard/tickets"
                    className="w-full sm:flex-1 py-3.5 px-6 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs shadow-lg transition-all flex items-center justify-center gap-2"
                  >
                    <Ticket className="w-4 h-4 text-slate-950" />
                    <span>Lihat Tiket Saya</span>
                  </Link>

                  <Link
                    href="/"
                    className="w-full sm:flex-1 py-3.5 px-6 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-extrabold text-xs transition-all text-center"
                  >
                    Ke Beranda
                  </Link>
                </div>
              </div>
            ) : (
              /* PENDING PAYMENT STATE - AWAITING USER TRANSFER */
              <div className="bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 text-white backdrop-blur-xl rounded-2xl sm:rounded-3xl p-5 sm:p-10 border border-slate-700 text-center space-y-4 sm:space-y-6 shadow-2xl relative overflow-hidden">
                <div className="w-14 h-14 sm:w-20 sm:h-20 rounded-full bg-amber-400/20 border-2 border-amber-400 flex items-center justify-center mx-auto text-amber-300 shadow-xl">
                  <Clock className="w-7 h-7 sm:w-10 sm:h-10 animate-pulse text-amber-400" />
                </div>

                <div className="space-y-1.5 sm:space-y-2">
                  <span className="inline-block px-3 py-1 sm:px-4 sm:py-1.5 rounded-full bg-amber-400 text-slate-950 text-[10px] sm:text-xs font-black uppercase tracking-wider">
                    MENUNGGU PEMBAYARAN (PENDING)
                  </span>
                  <h2 className="text-xl sm:text-3xl font-black text-white tracking-tight">Pesanan Berhasil Dibuat</h2>
                  <p className="text-xs sm:text-sm text-slate-300 max-w-lg mx-auto font-medium leading-relaxed">
                    Pesanan <strong>#{completedOrder.order_number || completedOrder.id}</strong> telah tercatat. Silakan lakukan pembayaran tagihan sebesar <strong>Rp {finalGrandTotal.toLocaleString('id-ID')}</strong> agar E-Tiket Anda resmi diterbitkan.
                  </p>
                </div>

                {/* Instruction Card */}
                <div className="max-w-md mx-auto p-4 sm:p-6 rounded-2xl sm:rounded-3xl bg-white text-slate-900 border border-slate-200 space-y-3 sm:space-y-4 text-left shadow-xl">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div>
                      <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest block">EVENT</span>
                      <h4 className="font-black text-sm text-slate-900">{event.title}</h4>
                    </div>
                    <span className="text-xs font-black text-amber-800 bg-amber-50 px-2.5 py-1 rounded-xl border border-amber-200">
                      {totalTicketCount} Tiket Pending
                    </span>
                  </div>

                  {/* Virtual Account / Payment Code Display */}
                  {completedOrder.va_number || completedOrder.payment_code ? (
                    <div className="p-4 rounded-2xl bg-gradient-to-br from-blue-900 to-indigo-900 text-white space-y-3 shadow-md border border-blue-800">
                      <div className="flex items-center justify-between border-b border-white/10 pb-2">
                        <span className="text-[11px] text-blue-200 font-bold uppercase tracking-wider">
                          VIRTUAL ACCOUNT ({selectedPaymentCategory.replace('_', ' ')})
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[9px] font-mono font-bold">
                          Pending
                        </span>
                      </div>

                      <div className="space-y-1 text-center py-1">
                        <span className="text-[10px] text-slate-300 font-medium block">Nomor Virtual Account:</span>
                        <div className="flex items-center justify-center gap-2">
                          <span className="text-xl font-black font-mono tracking-wider text-amber-300">
                            {completedOrder.va_number || completedOrder.payment_code}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(completedOrder.va_number || completedOrder.payment_code);
                              alert('Nomor Virtual Account berhasil disalin ke clipboard!');
                            }}
                            className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[10px] font-bold transition-all cursor-pointer flex items-center gap-1 active:scale-95"
                          >
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span>Salin</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 space-y-2 text-xs text-amber-900 font-medium">
                      <div className="flex items-center gap-2 font-bold text-amber-800">
                        <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>Tiket Belum Diterbitkan</span>
                      </div>
                      <p className="text-[11px] leading-relaxed">
                        Sesuai prosedur, E-Tiket dan QR Code baru akan dibuat & Anda dapat melihat di halaman <strong>tiket saya</strong> <strong>setelah pembayaran lunas (PAID)</strong>.
                      </p>
                    </div>
                  )}

                  {completedOrder.payment_error && (
                    <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium space-y-1 text-left">
                      <div className="flex items-center gap-1.5 font-bold text-rose-900">
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>Konfigurasi Payment Gateway</span>
                        <span>Jika muncul halaman ini silahkan anda lakukan pembayaran di halaman Tiket Saya</span>
                      </div>
                      <p className="text-[11px] leading-relaxed text-rose-800">
                        {completedOrder.payment_error}
                      </p>
                    </div>
                  )}

                  <div className="pt-1 space-y-1 text-center">
                    <span className="text-[10px] font-mono text-slate-400 uppercase tracking-widest block">TOTAL TAGIHAN</span>
                    <span className="text-2xl font-black text-blue-700 font-mono tracking-wider">
                      Rp {finalGrandTotal.toLocaleString('id-ID')}
                    </span>
                  </div>
                </div>

                {/* Action Buttons (Desktop) */}
                <div className="hidden sm:flex pt-2 flex-row items-center justify-center gap-3 max-w-md mx-auto">
                  {completedOrder.payment_url ? (
                    <a
                      href={completedOrder.payment_url}
                      className="w-full sm:flex-1 py-3.5 px-6 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-lg transition-all flex items-center justify-center gap-2"
                    >
                      <CreditCard className="w-4 h-4 text-slate-950" />
                      <span>Lanjutkan Pembayaran Via DOKU</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={handleRetryPayment}
                      disabled={isRetryingPayment}
                      className="w-full sm:flex-1 py-3.5 px-6 rounded-2xl bg-blue-600 hover:bg-blue-500 disabled:bg-blue-400 text-white font-black text-xs shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {isRetryingPayment ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-white" />
                          <span>Menghubungkan DOKU...</span>
                        </>
                      ) : (
                        <>
                          <CreditCard className="w-4 h-4 text-white" />
                          <span>Coba Bayar Ulang (Order Ini)</span>
                        </>
                      )}
                    </button>
                  )}

                  <Link
                    href="/dashboard/tickets"
                    className="w-full sm:flex-1 py-3.5 px-6 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs shadow-lg transition-all flex items-center justify-center gap-2 text-center"
                  >
                    <Ticket className="w-4 h-4 text-slate-950" />
                    <span>Tiket Saya</span>
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* UNIFIED MOBILE BOTTOM CHECKOUT CARD (TAHAP 1, 2, 3 + TIKET TERSEDIA DI ATAS KETENTUAN) */}
      <div className="sm:hidden fixed bottom-0 left-0 right-0 z-50 bg-white border-t border-slate-200/90 shadow-[0_-10px_35px_rgb(0,0,0,0.14)] rounded-t-3xl px-4 pt-2 pb-[max(0.875rem,env(safe-area-inset-bottom))] space-y-2.5 animate-in slide-in-from-bottom-5">
        {/* Top Pull Handle & Compact Stepper Bar (Tahap 1, 2, 3) */}
        <div className="space-y-2">
          <div className="w-9 h-1 rounded-full bg-slate-200 mx-auto" />
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { step: 1, label: 'Data & Tiket' },
              { step: 2, label: 'Pembayaran' },
              { step: 3, label: 'E-Ticket' },
            ].map((item) => {
              const isCompleted = currentStep > item.step;
              const isActive = currentStep === item.step;
              const canJumpBack = item.step === 1 && currentStep === 2;

              return (
                <button
                  key={item.step}
                  type="button"
                  disabled={!canJumpBack}
                  onClick={() => {
                    if (canJumpBack) {
                      setCurrentStep(1);
                      if (typeof window !== 'undefined') {
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }
                    }
                  }}
                  className={`flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-xl border text-[10px] font-black tracking-tight transition-all ${
                    isActive
                      ? 'bg-blue-50 border-blue-300 text-blue-800 shadow-2xs'
                      : isCompleted
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800 cursor-pointer active:scale-95'
                        : 'bg-slate-50 border-slate-200/80 text-slate-400 cursor-default'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-black shrink-0 ${
                      isActive
                        ? 'bg-blue-600 text-white'
                        : isCompleted
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-200 text-slate-500'
                    }`}
                  >
                    {isCompleted ? <Check className="w-2.5 h-2.5 stroke-[3]" /> : item.step}
                  </span>
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* TAHAP 1: TIKET TERSEDIA + KETENTUAN + VALIDASI + SUBTOTAL CTA */}
        {currentStep === 1 && (
          <div className="space-y-2.5">
            {/* Available Non-Sold-Out Ticket Tray Header & Toggle */}
            <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 overflow-hidden">
              <button
                type="button"
                onClick={() => setIsMobileTicketTrayOpen((prev) => !prev)}
                className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left bg-white border-b border-slate-100 cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-6 h-6 rounded-lg bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center shrink-0">
                    <Ticket className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-[11px] font-black text-slate-900 truncate">
                    Pilih Tiket Tersedia
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[9px] font-black shrink-0 ${
                      totalTicketCount > 0
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-500 border border-slate-200'
                    }`}
                  >
                    {totalTicketCount}/4 dipilih
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-blue-600 shrink-0">
                  <span>{isMobileTicketTrayOpen ? 'Tutup' : 'Pilih'}</span>
                  <ChevronUp
                    className={`w-3.5 h-3.5 transition-transform duration-200 ${
                      isMobileTicketTrayOpen ? 'rotate-180' : ''
                    }`}
                  />
                </span>
              </button>

              {isMobileTicketTrayOpen && (
                <div className="p-2 max-h-[172px] overflow-y-auto space-y-1.5">
                  {availableCheckoutTickets.length === 0 ? (
                    <div className="py-3 px-2 text-center text-[11px] font-bold text-slate-500">
                      Semua kategori tiket telah habis terjual (Sold Out).
                    </div>
                  ) : (
                    availableCheckoutTickets.map((ticket) => {
                      const selected = selectedTickets.find((t) => t.ticket_type_id === ticket.id);
                      const qty = selected ? selected.quantity : 0;
                      const priceNum = Number(ticket.price);
                      const categoryLabel = ticket.category?.trim();

                      return (
                        <div
                          key={ticket.id}
                          className={`p-2 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                            qty > 0
                              ? 'bg-blue-50/80 border-blue-400 shadow-2xs'
                              : 'bg-white border-slate-200/90'
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-[11px] font-extrabold text-slate-900 truncate">
                                {ticket.name}
                              </span>
                              {categoryLabel && (
                                <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[9px] font-extrabold uppercase tracking-tight shrink-0">
                                  {categoryLabel}
                                </span>
                              )}
                            </div>
                            <span
                              className={`text-xs font-black block ${
                                qty > 0 ? 'text-blue-700' : 'text-slate-800'
                              }`}
                            >
                              Rp {priceNum.toLocaleString('id-ID')}
                            </span>
                          </div>

                          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200/90 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleQuantityChange(ticket.id, qty - 1)}
                              disabled={qty <= 0}
                              className="w-7 h-7 rounded-md bg-white disabled:opacity-35 text-slate-800 font-black text-xs flex items-center justify-center cursor-pointer disabled:cursor-not-allowed active:scale-95 transition-all"
                            >
                              -
                            </button>
                            <span className="w-5 text-center text-xs font-black text-slate-900">
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleQuantityChange(ticket.id, qty + 1)}
                              disabled={totalTicketCount >= 4}
                              className="w-7 h-7 rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-35 text-white font-black text-xs flex items-center justify-center cursor-pointer disabled:cursor-not-allowed active:scale-95 transition-all"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Terms Agreement Above Bottom CTA */}
            <div className="flex items-start gap-2 text-[11px] text-slate-700 font-medium px-0.5">
              <input
                type="checkbox"
                id="terms-checkbox-mobile"
                checked={isAgreedTerms}
                onChange={(e) => setIsAgreedTerms(e.target.checked)}
                className="w-4 h-4 mt-0.5 accent-blue-600 rounded cursor-pointer shrink-0"
              />
              <label htmlFor="terms-checkbox-mobile" className="cursor-pointer select-none leading-snug">
                Saya menyetujui{' '}
                <Link href="/terms" target="_blank" className="font-extrabold text-blue-600 underline">
                  Ketentuan Layanan
                </Link>{' '}
                &{' '}
                <Link href="/privacy" target="_blank" className="font-extrabold text-blue-600 underline">
                  Kebijakan Privasi Metix
                </Link>
                .
              </label>
            </div>

            {!isStep1Valid && (
              <div className="px-2.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-bold flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-600" />
                <span className="truncate">
                  {totalTicketCount === 0
                    ? 'Pilih minimal 1 tiket di atas terlebih dahulu.'
                    : !isAgreedTerms
                      ? 'Centang persetujuan Ketentuan Layanan di atas.'
                      : !isBuyerNikValid
                        ? `Nomor ${buyerIdentityType === 'PASSPORT' ? 'Passport pemesan min. 6 karakter' : 'NIK KTP pemesan harus tepat 16 digit angka'}.`
                        : !isBuyerPhoneValid
                          ? 'Nomor WhatsApp pemesan harus valid (10-13 digit angka).'
                          : !isHoldersValid
                            ? 'Lengkapi data pemegang tiket (KTP/Passport & WA valid).'
                            : 'Lengkapi seluruh field identitas pemesan.'}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-0.5">
              <div className="flex flex-col shrink-0">
                <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider">
                  SUBTOTAL ({totalTicketCount} TIKET)
                </span>
                <span className="text-base font-black text-blue-700 tracking-tight">
                  Rp {finalGrandTotal.toLocaleString('id-ID')}
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (isStep1Valid) {
                    setCurrentStep(2);
                    if (typeof window !== 'undefined') {
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  }
                }}
                disabled={!isStep1Valid}
                className="py-3 px-5 rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-black text-xs shadow-lg shadow-blue-600/30 transition-all flex items-center gap-2 cursor-pointer"
              >
                <span>Pilih Metode</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* TAHAP 2: RINGKASAN BIAYA INLINE + ERROR + AKSI PEMBAYARAN */}
        {currentStep === 2 && (
          <div className="space-y-2.5">
            <div className="rounded-2xl border border-slate-200/90 bg-slate-50/80 overflow-hidden">
              <button
                type="button"
                onClick={() => setIsMobileFeeSummaryOpen((prev) => !prev)}
                className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left bg-white cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-700 text-[10px] font-black shrink-0">
                    {selectedPaymentName}
                  </span>
                  <span className="text-[11px] font-bold text-slate-600 truncate">
                    {totalTicketCount} Tiket + Pajak & Layanan
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-blue-600 shrink-0">
                  <span>{isMobileFeeSummaryOpen ? 'Tutup' : 'Rincian'}</span>
                  <ChevronUp
                    className={`w-3.5 h-3.5 transition-transform duration-200 ${
                      isMobileFeeSummaryOpen ? 'rotate-180' : ''
                    }`}
                  />
                </span>
              </button>

              {isMobileFeeSummaryOpen && (
                <div className="px-3 py-2.5 border-t border-slate-200/80 space-y-1.5 text-[11px] text-slate-700 font-medium">
                  <div className="flex justify-between items-center">
                    <span>Subtotal Tiket ({totalTicketCount} pcs)</span>
                    <span className="font-extrabold text-slate-900">
                      Rp {totalPrice.toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span>Pajak</span>
                    <span className="font-extrabold text-slate-800">
                      +Rp {localTaxAmount.toLocaleString('id-ID')}
                    </span>
                  </div>
                  {platformFee > 0 && (
                    <div className="flex justify-between items-center">
                      <span>Biaya Layanan ({selectedPaymentName})</span>
                      <span className="font-extrabold text-slate-800">
                        +Rp {platformFee.toLocaleString('id-ID')}
                      </span>
                    </div>
                  )}
                  {appliedPromo && appliedPromo.discountAmount > 0 && (
                    <div className="flex justify-between items-center text-emerald-600 font-bold">
                      <span>Potongan Promo</span>
                      <span>-Rp {appliedPromo.discountAmount.toLocaleString('id-ID')}</span>
                    </div>
                  )}
                  {appliedPromo?.benefit_name && (
                    <div className="flex justify-between items-center text-amber-700 font-bold bg-amber-50 px-2 py-1 rounded-lg border border-amber-200">
                      <span className="flex items-center gap-1">
                        <Coffee className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>Bonus:</span>
                      </span>
                      <span className="truncate max-w-[170px]">{appliedPromo.benefit_name}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {errorMessage && (
              <div className="px-2.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-bold flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-600" />
                <span className="line-clamp-2">{errorMessage}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2.5">
              <div className="flex flex-col shrink-0">
                <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider">
                  TOTAL PEMBAYARAN
                </span>
                <span className="text-base font-black text-blue-700 tracking-tight">
                  Rp {finalGrandTotal.toLocaleString('id-ID')}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setCurrentStep(1);
                    if (typeof window !== 'undefined') {
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  }}
                  className="px-3 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-[11px] cursor-pointer"
                >
                  Kembali
                </button>

                <button
                  type="button"
                  onClick={handleSubmitOrder}
                  disabled={isSubmitting}
                  className="py-3 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-black text-xs shadow-lg shadow-blue-600/30 transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <span>Bayar Now</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAHAP 3: RINGKASAN ORDER & AKSI E-TICKET / PEMBAYARAN */}
        {currentStep === 3 && completedOrder && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="min-w-0">
                <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider block">
                  ORDER #{completedOrder.order_number || completedOrder.id}
                </span>
                <span className="text-xs font-black text-slate-900">
                  {totalTicketCount} Tiket • Rp {finalGrandTotal.toLocaleString('id-ID')}
                </span>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider shrink-0 border ${
                  completedOrder.status === 'PAID'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200'
                }`}
              >
                {completedOrder.status === 'PAID' ? 'Lunas • Terbit' : 'Menunggu Bayar'}
              </span>
            </div>

            {completedOrder.status === 'PAID' ? (
              <div className="flex items-center gap-2">
                <Link
                  href="/dashboard/tickets"
                  className="flex-1 py-3 px-4 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs shadow-md transition-all flex items-center justify-center gap-1.5"
                >
                  <Ticket className="w-4 h-4 text-slate-950 shrink-0" />
                  <span>Lihat Tiket Saya</span>
                </Link>
                <Link
                  href="/"
                  className="px-4 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 font-extrabold text-xs transition-all text-center shrink-0"
                >
                  Beranda
                </Link>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                {completedOrder.payment_url ? (
                  <a
                    href={completedOrder.payment_url}
                    className="flex-1 py-3 px-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-md transition-all flex items-center justify-center gap-1.5 text-center"
                  >
                    <CreditCard className="w-4 h-4 text-slate-950 shrink-0" />
                    <span className="truncate">Bayar Via DOKU</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={handleRetryPayment}
                    disabled={isRetryingPayment}
                    className="flex-1 py-3 px-3 rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-black text-xs shadow-md transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {isRetryingPayment ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        <span>Menghubungkan...</span>
                      </>
                    ) : (
                      <>
                        <CreditCard className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Coba Bayar Ulang</span>
                      </>
                    )}
                  </button>
                )}

                <Link
                  href="/dashboard/tickets"
                  className="px-3.5 py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs shadow-md transition-all flex items-center justify-center gap-1.5 shrink-0"
                >
                  <Ticket className="w-3.5 h-3.5 text-slate-950 shrink-0" />
                  <span>Tiket Saya</span>
                </Link>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Auth Modal for Forced Login on Checkout Page */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => {
          setIsAuthModalOpen(false);
          const token = getStoredToken();
          if (!token && event) {
            router.push(`/events/${event.id}`);
          }
        }}
        initialMode={authModalMode}
        onSuccess={() => {
          setIsAuthModalOpen(false);
          setIsUserLoggedIn(true);
          const user = getStoredUser();
          if (user) {
            applyUserProfileToBuyer(user);
          }
          fetchUserProfile().then((freshUser) => {
            if (freshUser) {
              applyUserProfileToBuyer(freshUser);
            }
          });
        }}
      />

      <div className="hidden sm:block">
        <Footer />
      </div>
    </div>
  );
}
