'use client';

import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';

interface Metrics {
  totalOrders: number;
  totalProducts: number;
  totalSellers: number;
  activeReservations: number;
}

export default function AdminDashboardPage() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['admin-metrics'],
    queryFn: () => apiFetch<{ data: Metrics }>('/admin/metrics'),
  });

  if (isLoading) return <p className="text-sm text-slate-500">Loading admin dashboard...</p>;
  if (isError) return <p className="text-sm text-slate-600">Sign in as ADMIN to view platform metrics.</p>;

  const m = data?.data;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Marketplace Admin Dashboard</h1>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Total Orders</p>
          <p className="mt-1 text-2xl font-bold">{m?.totalOrders ?? 0}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Published Products</p>
          <p className="mt-1 text-2xl font-bold">{m?.totalProducts ?? 0}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Sellers</p>
          <p className="mt-1 text-2xl font-bold">{m?.totalSellers ?? 0}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Active Reservations</p>
          <p className="mt-1 text-2xl font-bold">{m?.activeReservations ?? 0}</p>
        </div>
      </div>
    </div>
  );
}
