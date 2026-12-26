'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { fetchEoAdmins, EoAdminUser, fetchScannerCheckIns, fetchMyEvents } from '@/lib/api';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  UserCheck,
  QrCode,
  Search,
  CheckCircle2,
  Clock,
  Ticket,
  ShieldCheck,
  User,
  Activity,
  Zap,
  Filter,
  ArrowLeft,
  Copy,
  Check,
  UserPlus,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import Link from 'next/link';

interface ScanRecordItem {
  id: string;
  eventName: string;
  buyerName: string;
  buyerEmail: string;
  ticketCode: string;
  ticketType: string;
  scannedAt: string;
  gateName: string;
  status: 'valid' | 'invalid';
}

export default function ScannerReportsPage() {
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [scanners, setScanners] = useState<EoAdminUser[]>([]);
  const [activeScannerId, setActiveScannerId] = useState<number | string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState<'10' | '100' | 'all'>('10');
  const [currentPage, setCurrentPage] = useState(1);

  // Real Scan Logs grouped strictly per Scanner Staff ID
  const [scanLogsMap, setScanLogsMap] = useState<Record<string, ScanRecordItem[]>>({});

  const loadData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }

    try {
      const allStaff = (await fetchEoAdmins()) || [];
      const staffList = allStaff.filter(
        (s: any) =>
          (s.role || '').toUpperCase() !== 'POS' &&
          (s.role || '').toUpperCase() !== 'CASHIER' &&
          (s.role || '').toUpperCase() !== 'KASIR'
      );

      if (staffList.length === 0) {
        setScanners([]);
        setActiveScannerId('');
        setScanLogsMap({});
        return;
      }

      setActiveScannerId((prev) => {
        if (prev && staffList.some((s) => String(s.id) === String(prev))) {
          return prev;
        }
        return staffList[0].id;
      });

      // Fetch events created by EO to query all check-ins
      let eoEvents: any[] = [];
      try {
        const evData = await fetchMyEvents();
        eoEvents = evData?.events || [];
      } catch {}

      const candidateEventIds = new Set<number | string>();
      eoEvents.forEach((ev: any) => {
        if (ev.id) candidateEventIds.add(ev.id);
      });

      // Aggregate check-ins across all events
      const allEventCheckIns: { event: any; checkIns: any[] }[] = [];

      for (const evId of Array.from(candidateEventIds)) {
        try {
          const checkIns = await fetchScannerCheckIns(evId);
          if (checkIns && checkIns.length > 0) {
            const matchedEv =
              eoEvents.find((e: any) => String(e.id) === String(evId)) || { id: evId, title: `Event #${evId}` };
            allEventCheckIns.push({ event: matchedEv, checkIns });
          }
        } catch {}
      }

      // Strictly group real API check-ins per individual staff (NO cross-staff fallback)
      const realLogsMap: Record<string, ScanRecordItem[]> = {};

      const updatedStaff = staffList.map((staff) => {
        const matchedLogs: ScanRecordItem[] = [];
        const staffIdStr = String(staff.id || '').trim();
        const staffEmailLower = (staff.email || '').trim().toLowerCase();
        const staffNameLower = (staff.name || '').trim().toLowerCase();

        allEventCheckIns.forEach(({ event, checkIns }) => {
          checkIns.forEach((item: any) => {
            const itemId = item.checked_in_by_id !== null && item.checked_in_by_id !== undefined
              ? String(item.checked_in_by_id).trim()
              : '';
            const itemEmail = (item.checked_in_by_email || '').trim().toLowerCase();
            const scannerUserStr = (item.scanner_user || '').trim().toLowerCase();

            let isUserMatch = false;
            if (itemId && staffIdStr) {
              isUserMatch = itemId === staffIdStr;
            } else if (itemEmail && staffEmailLower) {
              isUserMatch = itemEmail === staffEmailLower;
            } else if (scannerUserStr) {
              isUserMatch =
                (Boolean(staffEmailLower) && scannerUserStr === staffEmailLower) ||
                (Boolean(staffNameLower) && scannerUserStr === staffNameLower);
            }

            if (isUserMatch) {
              matchedLogs.push({
                id: `api-checkin-${event.id}-${item.id}-${staffIdStr}`,
                eventName: item.eventName || event.title || staff.event_title || 'Event Metix',
                buyerName: item.holderName || 'Pengunjung Gate',
                buyerEmail: item.buyerEmail || '-',
                ticketCode: item.code || '-',
                ticketType: item.typeName || 'Tiket Masuk',
                scannedAt: item.timestamp || '-',
                gateName: staff.name,
                status: 'valid',
              });
            }
          });
        });

        realLogsMap[staffIdStr] = matchedLogs;
        return {
          ...staff,
          scan_count: matchedLogs.length,
        };
      });

      setScanners(updatedStaff);
      setScanLogsMap(realLogsMap);
    } catch (err) {
      console.warn('Failed to load scanner reports data:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const activeStaff = useMemo(() => {
    return scanners.find((s) => String(s.id) === String(activeScannerId)) || scanners[0];
  }, [scanners, activeScannerId]);

  const activeLogs = useMemo(() => {
    if (!activeStaff) return [];
    const logs = scanLogsMap[String(activeStaff.id)] || [];

    if (!searchQuery.trim()) return logs;

    const q = searchQuery.toLowerCase().trim();
    return logs.filter(
      (item) =>
        item.eventName.toLowerCase().includes(q) ||
        item.buyerName.toLowerCase().includes(q) ||
        item.buyerEmail.toLowerCase().includes(q) ||
        item.ticketCode.toLowerCase().includes(q) ||
        item.ticketType.toLowerCase().includes(q)
    );
  }, [scanLogsMap, activeStaff, searchQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeScannerId, searchQuery, pageSize]);

  const totalItems = activeLogs.length;
  const numericPageSize = pageSize === 'all' ? Math.max(1, totalItems) : Number(pageSize);
  const totalPages = pageSize === 'all' ? 1 : Math.max(1, Math.ceil(totalItems / numericPageSize));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedLogs = useMemo(() => {
    if (pageSize === 'all') return activeLogs;
    const startIdx = (safePage - 1) * numericPageSize;
    return activeLogs.slice(startIdx, startIdx + numericPageSize);
  }, [activeLogs, pageSize, safePage, numericPageSize]);

  const startItem = totalItems === 0 ? 0 : pageSize === 'all' ? 1 : (safePage - 1) * numericPageSize + 1;
  const endItem = totalItems === 0 ? 0 : pageSize === 'all' ? totalItems : Math.min(safePage * numericPageSize, totalItems);

  const visiblePageNumbers = useMemo(() => {
    const pages: (number | '...')[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
      return pages;
    }
    pages.push(1);
    if (safePage > 3) pages.push('...');
    const from = Math.max(2, safePage - 1);
    const to = Math.min(totalPages - 1, safePage + 1);
    for (let i = from; i <= to; i++) pages.push(i);
    if (safePage < totalPages - 2) pages.push('...');
    pages.push(totalPages);
    return pages;
  }, [totalPages, safePage]);

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const totalAllScans = useMemo(() => {
    return scanners.reduce((sum, s) => sum + (s.scan_count || 0), 0);
  }, [scanners]);

  if (isLoading) {
    return (
      <DashboardLayout pageTitle="Laporan Activity Scanner" activeNav="Dashboard">
        <div className="w-full space-y-6 animate-in fade-in duration-300">
          <Skeleton className="h-44 w-full rounded-3xl" />
          <Skeleton className="h-16 w-full rounded-2xl" />
          <Skeleton className="h-96 w-full rounded-3xl" />
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout pageTitle="Laporan Activity Petugas Gate Scanner" activeNav="Dashboard">
      <div className="w-full space-y-6">

        {/* Top Header Banner Card */}
        <div className="rounded-2xl bg-gradient-to-r from-blue-700 via-indigo-800 to-purple-800 text-white p-4 sm:p-5 shadow-lg shadow-blue-700/15 border border-white/20 relative overflow-hidden">
          <div className="absolute right-0 top-0 w-80 h-80 bg-white/5 rounded-full blur-3xl pointer-events-none" />

          <div className="relative z-10 space-y-3">
            <div className="flex items-center justify-between">
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 text-[11px] font-black uppercase tracking-wider text-blue-100 transition-all cursor-pointer backdrop-blur-md"
              >
                <ArrowLeft className="w-3 h-3" /> Kembali ke Dashboard
              </Link>

              <div className="flex items-center gap-2">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[11px] font-extrabold backdrop-blur-md">
                  <Activity className="w-3 h-3 animate-pulse text-emerald-400" /> Total {totalAllScans} E-Tiket Ter-scan
                </div>
                <button
                  type="button"
                  onClick={() => loadData(true)}
                  disabled={isRefreshing}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-[11px] font-black text-white transition-all cursor-pointer disabled:opacity-50 backdrop-blur-md"
                >
                  <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'animate-spin' : ''}`} />
                  {isRefreshing ? 'Memuat...' : 'Muat Ulang'}
                </button>
              </div>
            </div>

            <div className="space-y-1 max-w-3xl">
              <h2 className="text-lg sm:text-xl font-black tracking-tight flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-amber-300" /> Laporan Activity Scan Petugas Gatekeeper
              </h2>
              <p className="text-[11px] text-blue-100 font-medium leading-relaxed">
                Pantau rincian hasil pemindaian QR Code tiket pengunjung yang dilakukan oleh tiap-tiap petugas gatekeeper secara terpisah dan real-time.
              </p>
            </div>
          </div>
        </div>

        {/* 4 Summary Stat Metric Pills */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
          <div className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-1">
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Total Petugas Gate</span>
            <h4 className="text-lg font-black text-slate-900 flex items-center gap-1.5">
              <User className="w-4 h-4 text-blue-600" /> {scanners.length} Staff
            </h4>
          </div>

          <div className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-1">
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Total Ter-Scan Semua Gate</span>
            <h4 className="text-lg font-black text-emerald-600 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" /> {totalAllScans} Scan
            </h4>
          </div>

          <div className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-1">
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Petugas Terpilih</span>
            <h4 className="text-xs font-black text-indigo-600 truncate flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span className="truncate">{activeStaff?.name || 'Gate Scanner'}</span>
            </h4>
          </div>

          <div className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-1">
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Scan Petugas Terpilih</span>
            <h4 className="text-lg font-black text-amber-600 flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-amber-500" /> {activeStaff?.scan_count || 0} / {activeStaff?.scan_quota || '∞'}
            </h4>
          </div>
        </div>

        {scanners.length === 0 ? (
          <div className="py-12 px-5 text-center rounded-2xl bg-white border border-slate-200/90 shadow-xs space-y-3.5 max-w-xl mx-auto">
            <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center mx-auto shadow-xs">
              <UserCheck className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-black text-slate-900">Belum Ada Petugas Scanner Gate</h3>
              <p className="text-xs text-slate-500 font-medium leading-relaxed">
                Akun EO Anda saat ini belum memiliki petugas scanner gatekeeper yang terdaftar. Silakan buat akun petugas scanner baru untuk mulai melakukan pemindaian tiket pengunjung di gate.
              </p>
            </div>
            <div className="pt-1">
              <Link
                href="/dashboard/admins"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black shadow-md shadow-blue-600/20 transition-all cursor-pointer hover:scale-105"
              >
                <UserPlus className="w-3.5 h-3.5" /> Daftarkan Petugas Scanner Sekarang
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Tab Selector Pills Bar for Scanner Staff */}
            <div className="space-y-2">
              <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                <h3 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                  <Filter className="w-3.5 h-3.5 text-blue-600" /> Pilih Tab Petugas Gate Scanner ({scanners.length} Petugas):
                </h3>
              </div>

              <div className="flex items-center gap-2 overflow-x-auto pb-1.5 scrollbar-none">
                {scanners.map((staff, idx) => {
                  const isActive = String(staff.id) === String(activeScannerId);
                  return (
                    <button
                      key={staff.id}
                      type="button"
                      onClick={() => setActiveScannerId(staff.id)}
                      className={`px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-2 shrink-0 border ${
                        isActive
                          ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-600/20 scale-[1.01]'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300 hover:bg-slate-50'
                      }`}
                    >
                      <div
                        className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-black ${
                          isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        #{idx + 1}
                      </div>
                      <div className="text-left space-y-0.5">
                        <div className="font-black truncate max-w-[130px] sm:max-w-[160px] text-xs">{staff.name}</div>
                        <div className={`text-[10px] font-medium ${isActive ? 'text-blue-100' : 'text-slate-400'}`}>
                          {staff.scan_count || 0} Tiket Ter-scan
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Filter & Search Bar for Active Scanner Logs */}
            <div className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div className="space-y-0.5">
                  <h4 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-1.5">
                    <Ticket className="w-4 h-4 text-blue-600" /> History Tiket Ter-Scan — {activeStaff?.name}
                  </h4>
                  <p className="text-[11px] text-slate-500 font-medium">
                    Email Scanner: <span className="font-mono font-bold text-slate-700">{activeStaff?.email}</span>
                  </p>
                </div>

                {/* Search & Rows-Per-Page Controls */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
                    <span className="text-[11px] font-bold text-slate-500 whitespace-nowrap">Tampilkan:</span>
                    <select
                      value={pageSize}
                      onChange={(e) => setPageSize(e.target.value as '10' | '100' | 'all')}
                      className="bg-transparent text-xs font-black text-slate-900 focus:outline-none cursor-pointer pr-1"
                    >
                      <option value="10">10</option>
                      <option value="100">100</option>
                      <option value="all">All</option>
                    </select>
                  </div>

                  <div className="relative min-w-[220px] flex-1 sm:flex-initial">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari event, nama buyer, atau QR code..."
                      className="w-full pl-9 pr-3.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-900 placeholder-slate-400 focus:bg-white focus:border-blue-600 focus:outline-none transition-all shadow-2xs"
                    />
                  </div>
                </div>
              </div>

              {/* Table displaying scan items for active scanner */}
              <div className="overflow-x-auto rounded-xl border border-slate-200/80">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-black uppercase text-[10px] tracking-wider">
                      <th className="py-2.5 px-3">Nama Event</th>
                      <th className="py-2.5 px-3">Nama Buyer / Pengunjung</th>
                      <th className="py-2.5 px-3">Isi Kode QR Tiket</th>
                      <th className="py-2.5 px-3">Tipe Kategori</th>
                      <th className="py-2.5 px-3">Waktu Scan</th>
                      <th className="py-2.5 px-3 text-center">Status Gate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {paginatedLogs.length > 0 ? (
                      paginatedLogs.map((item) => (
                        <tr key={item.id} className="hover:bg-blue-50/40 transition-colors">
                          {/* Nama Event (Truncated with ...) */}
                          <td className="py-2.5 px-3">
                            <div
                              className="font-extrabold text-slate-900 max-w-[180px] truncate text-xs"
                              title={item.eventName}
                            >
                              {item.eventName}
                            </div>
                          </td>

                          {/* Nama Buyer */}
                          <td className="py-2.5 px-3">
                            <div className="space-y-0.5">
                              <div className="font-extrabold text-slate-900 flex items-center gap-1.5 text-xs">
                                <User className="w-3 h-3 text-slate-400 shrink-0" />
                                <span>{item.buyerName}</span>
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">{item.buyerEmail}</div>
                            </div>
                          </td>

                          {/* Isi QR Code Tiket */}
                          <td className="py-2.5 px-3">
                            <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200 font-mono font-black text-blue-700 text-[11px] shadow-2xs">
                              <QrCode className="w-3 h-3 text-blue-600 shrink-0" />
                              <span>{item.ticketCode}</span>
                              <button
                                type="button"
                                onClick={() => handleCopyCode(item.ticketCode)}
                                className="p-1 hover:bg-slate-200 rounded-md transition-colors text-slate-400 hover:text-slate-700 cursor-pointer"
                                title="Salin Kode QR Tiket"
                              >
                                {copiedCode === item.ticketCode ? (
                                  <Check className="w-3 h-3 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                              </button>
                            </div>
                          </td>

                          {/* Tipe Kategori */}
                          <td className="py-2.5 px-3">
                            <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-bold text-[10px]">
                              {item.ticketType}
                            </span>
                          </td>

                          {/* Waktu Scan */}
                          <td className="py-2.5 px-3 whitespace-nowrap text-slate-500 font-mono font-semibold text-[11px]">
                            <div className="flex items-center gap-1.5">
                              <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                              <span>{item.scannedAt}</span>
                            </div>
                          </td>

                          {/* Status Gate */}
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 font-black text-[9px] uppercase">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Entry Granted
                            </span>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-slate-400 font-medium bg-slate-50/50">
                          <div className="space-y-2">
                            <Ticket className="w-8 h-8 text-slate-300 mx-auto" />
                            <p className="text-xs font-bold text-slate-500">
                              {searchQuery.trim()
                                ? `Tidak ada tiket yang cocok dengan pencarian "${searchQuery}" untuk ${activeStaff?.name || 'petugas ini'}.`
                                : `Belum ada tiket yang di-scan oleh ${activeStaff?.name || 'petugas ini'}.`}
                            </p>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination Footer Bar */}
              {totalItems > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <div className="text-[11px] font-bold text-slate-500">
                    Menampilkan <span className="text-slate-900 font-black">{startItem}</span>–
                    <span className="text-slate-900 font-black">{endItem}</span> dari{' '}
                    <span className="text-slate-900 font-black">{totalItems}</span> tiket ter-scan
                  </div>

                  {pageSize !== 'all' && totalPages > 1 && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        disabled={safePage <= 1}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-all"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" /> Prev
                      </button>

                      {visiblePageNumbers.map((pg, idx) =>
                        pg === '...' ? (
                          <span key={`ellipsis-${idx}`} className="px-1.5 text-xs font-bold text-slate-400">
                            ...
                          </span>
                        ) : (
                          <button
                            key={pg}
                            type="button"
                            onClick={() => setCurrentPage(pg)}
                            className={`min-w-[30px] h-[30px] px-2 rounded-lg text-xs font-black transition-all cursor-pointer border ${
                              pg === safePage
                                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {pg}
                          </button>
                        )
                      )}

                      <button
                        type="button"
                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                        disabled={safePage >= totalPages}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-all"
                      >
                        Next <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}

      </div>
    </DashboardLayout>
  );
}
