'use client';

import { useQuery } from '@tanstack/react-query';
import { apiFetch, formatCents } from '@/lib/api';

interface Order {
  id: string;
  status: string;
  totalCents: number;
  createdAt: string;
  shipments: Array<{ trackingNumber: string; status: string }>;
}

export default function OrdersPage() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['orders'],
    queryFn: () => apiFetch<{ data: Order[] }>('/orders'),
  });

  if (isLoading) return <p className="text-sm text-slate-500">Loading orders...</p>;
  if (isError) return <p className="text-sm text-slate-600">Sign in to view your orders.</p>;

  const orders = data?.data ?? [];

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">Orders &amp; Tracking</h1>
      {orders.length === 0 ? (
        <p className="text-sm text-slate-500">No orders found.</p>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <div key={order.id} className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-slate-900">Order #{order.id.slice(0, 8)}</p>
                  <p className="text-xs text-slate-500">{new Date(order.createdAt).toLocaleString()}</p>
                </div>
                <div className="text-right">
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-800">
                    {order.status}
                  </span>
                  <p className="mt-1 text-sm font-bold">{formatCents(order.totalCents)}</p>
                </div>
              </div>
              {order.shipments?.length > 0 && (
                <p className="mt-3 text-xs text-slate-600">
                  Tracking: {order.shipments[0].trackingNumber} ({order.shipments[0].status})
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
