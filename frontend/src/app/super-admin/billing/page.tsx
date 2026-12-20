"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/native-auth";
import { AlertTriangle, CreditCard, Loader2, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api-client";

interface BillingSummaryResponse {
  razorpayConfigured: boolean;
  summary: {
    totalCollectedRevenue: number;
    monthlyRevenue: number;
    annualRevenue: number;
    failedCount: number;
    pendingCount: number;
    refundedAmount: number;
    totalTransactions: number;
  };
  recentWebhooks: Array<{
    id: string;
    eventId: string;
    eventType: string;
    status: string;
    processedAt: string;
  }>;
}

interface TransactionRow {
  id: string;
  amount: number;
  currency: string;
  status: string;
  razorpayPaymentId: string | null;
  invoiceNumber: string | null;
  referenceId: string | null;
  refundStatus: string | null;
  refundedAmount: number;
  createdAt: string;
  tenant: { id: string; name: string };
}

export default function SuperAdminBillingPage() {
  const { getToken } = useAuth();
  const [summary, setSummary] = useState<BillingSummaryResponse | null>(null);
  const [transactions, setTransactions] = useState<TransactionRow[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadBilling = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const params = new URLSearchParams({ page: String(page), pageSize: "20" });
      if (statusFilter) params.set("status", statusFilter);
      if (search.trim()) params.set("search", search.trim());

      const [sumRes, txRes] = await Promise.all([
        apiFetch<BillingSummaryResponse>("/v1/super-admin/billing/summary", {
          token,
        }),
        apiFetch<{
          items: TransactionRow[];
          pagination: { totalPages: number };
        }>(`/v1/super-admin/billing/transactions?${params.toString()}`, {
          token,
        }),
      ]);
      setSummary(sumRes);
      setTransactions(txRes.items);
      setTotalPages(txRes.pagination.totalPages);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load billing records.",
      );
    } finally {
      setLoading(false);
    }
  }, [getToken, page, search, statusFilter]);

  useEffect(() => {
    void loadBilling();
  }, [loadBilling]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-white">
          Billing & Razorpay Payments
        </h1>
        <p className="text-sm text-muted-foreground">
          Verified webhook settlements, invoices, refunds, and tenant payment history. No card/CVV data is stored.
        </p>
      </div>

      {summary && !summary.razorpayConfigured ? (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
          <AlertTriangle className="size-4 shrink-0" />
          <span>
            Live Razorpay API credentials are not configured in this environment. Webhook signature verification (`/api/v1/webhooks/razorpay`) and database transaction history remain active.
          </span>
        </div>
      ) : null}

      {error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      {summary ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
          <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
            <CardHeader className="pb-1">
              <CardTitle className="text-[11px] uppercase text-muted-foreground">
                Total Revenue
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xl font-bold">
              ₹{summary.summary.totalCollectedRevenue.toLocaleString()}
            </CardContent>
          </Card>
          <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
            <CardHeader className="pb-1">
              <CardTitle className="text-[11px] uppercase text-muted-foreground">
                Monthly
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xl font-bold">
              ₹{summary.summary.monthlyRevenue.toLocaleString()}
            </CardContent>
          </Card>
          <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
            <CardHeader className="pb-1">
              <CardTitle className="text-[11px] uppercase text-muted-foreground">
                Annual
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xl font-bold">
              ₹{summary.summary.annualRevenue.toLocaleString()}
            </CardContent>
          </Card>
          <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
            <CardHeader className="pb-1">
              <CardTitle className="text-[11px] uppercase text-muted-foreground">
                Failed
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xl font-bold text-red-600">
              {summary.summary.failedCount}
            </CardContent>
          </Card>
          <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
            <CardHeader className="pb-1">
              <CardTitle className="text-[11px] uppercase text-muted-foreground">
                Pending
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xl font-bold text-amber-600">
              {summary.summary.pendingCount}
            </CardContent>
          </Card>
          <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
            <CardHeader className="pb-1">
              <CardTitle className="text-[11px] uppercase text-muted-foreground">
                Refunded
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xl font-bold">
              ₹{summary.summary.refundedAmount.toLocaleString()}
            </CardContent>
          </Card>
        </div>
      ) : null}

      <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <CreditCard className="size-4 text-[#2563EB]" />
            Payment Transactions
          </CardTitle>
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input
                className="h-9 w-52 pl-8"
                placeholder="Payment ID, invoice..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-md border border-input bg-background px-2.5 text-sm"
            >
              <option value="">All Statuses</option>
              <option value="SUCCEEDED">Succeeded</option>
              <option value="FAILED">Failed</option>
              <option value="PENDING">Pending</option>
              <option value="REFUNDED">Refunded</option>
            </select>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-[#2563EB]" />
              Loading payment transactions...
            </div>
          ) : transactions.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No payment transactions recorded yet. Verified Razorpay webhooks automatically populate this ledger.
            </p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="py-3 pr-4">Tenant</th>
                      <th className="py-3 pr-4">Amount</th>
                      <th className="py-3 pr-4">Payment / Invoice Ref</th>
                      <th className="py-3 pr-4">Status</th>
                      <th className="py-3">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {transactions.map((tx) => (
                      <tr key={tx.id}>
                        <td className="py-3 pr-4 font-medium">{tx.tenant.name}</td>
                        <td className="py-3 pr-4 text-xs">
                          {tx.currency} {tx.amount.toLocaleString()}
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs text-muted-foreground">
                          {tx.razorpayPaymentId || tx.referenceId || "-"}
                          {tx.invoiceNumber ? ` · ${tx.invoiceNumber}` : ""}
                        </td>
                        <td className="py-3 pr-4">
                          <Badge variant="outline">{tx.status}</Badge>
                        </td>
                        <td className="py-3 text-xs text-muted-foreground">
                          {new Date(tx.createdAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  Page {page} of {totalPages}
                </span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
