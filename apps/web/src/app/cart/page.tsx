'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import { z } from 'zod';
import { apiFetch, formatCents } from '@/lib/api';

interface CartData {
  items: Array<{
    id: string;
    skuId: string;
    quantity: number;
    sku: {
      skuCode: string;
      priceCents: number;
      product: { title: string };
    };
  }>;
}

const addressSchema = z.object({
  line1: z.string().min(3, 'Street address is required'),
  city: z.string().min(2, 'City is required'),
  state: z.string().min(2, 'State is required'),
  postalCode: z.string().min(3, 'Postal code is required'),
  country: z.string().length(2, '2-letter country code required'),
});

export default function CartPage() {
  const queryClient = useQueryClient();
  const [line1, setLine1] = useState('123 Market St');
  const [city, setCity] = useState('San Francisco');
  const [state, setState] = useState('CA');
  const [postalCode, setPostalCode] = useState('94105');
  const [country, setCountry] = useState('US');
  const [discountCode, setDiscountCode] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [createdOrderId, setCreatedOrderId] = useState<string | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['cart'],
    queryFn: () => apiFetch<{ data: CartData }>('/cart'),
  });

  const items = data?.data?.items ?? [];
  const subtotal = items.reduce((sum, i) => sum + i.sku.priceCents * i.quantity, 0);

  async function handleCheckout(e: FormEvent) {
    e.preventDefault();
    setStatusMsg(null);
    const parsed = addressSchema.safeParse({ line1, city, state, postalCode, country });
    if (!parsed.success) {
      setStatusMsg(parsed.error.errors[0].message);
      return;
    }

    try {
      const idempotencyKey = `web-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const res = await apiFetch<{ data: { id: string; totalCents: number } }>('/checkout', {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey,
          discountCode: discountCode.trim() || undefined,
          shippingAddress: parsed.data,
        }),
      });
      setCreatedOrderId(res.data.id);
      setStatusMsg(`Order ${res.data.id} created! Total: ${formatCents(res.data.totalCents)}`);
      queryClient.invalidateQueries({ queryKey: ['cart'] });
    } catch (err) {
      setStatusMsg((err as Error).message);
    }
  }

  async function handleSandboxPay() {
    if (!createdOrderId) return;
    try {
      await apiFetch(`/payments/sandbox/capture/${createdOrderId}`, { method: 'POST' });
      setStatusMsg(`Payment captured for order ${createdOrderId}!`);
    } catch (err) {
      setStatusMsg((err as Error).message);
    }
  }

  if (isLoading) return <p className="text-sm text-slate-500">Loading cart...</p>;
  if (isError) return <p className="text-sm text-slate-600">Sign in as a customer to view your cart.</p>;

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h1 className="text-xl font-bold text-slate-900">Shopping Cart</h1>
        {items.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">Your cart is empty.</p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {items.map((item) => (
              <li key={item.id} className="flex items-center justify-between py-3 text-sm">
                <div>
                  <p className="font-semibold text-slate-900">{item.sku.product.title}</p>
                  <p className="text-xs text-slate-500">
                    SKU: {item.sku.skuCode} • Qty: {item.quantity}
                  </p>
                </div>
                <span className="font-semibold">{formatCents(item.sku.priceCents * item.quantity)}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 border-t border-slate-200 pt-4 text-right text-base font-bold">
          Subtotal: {formatCents(subtotal)}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-xl font-bold text-slate-900">Checkout</h2>
        <form onSubmit={handleCheckout} className="mt-4 space-y-3">
          <input
            value={line1}
            onChange={(e) => setLine1(e.target.value)}
            placeholder="Street address"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="City"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              value={state}
              onChange={(e) => setState(e.target.value)}
              placeholder="State"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              value={postalCode}
              onChange={(e) => setPostalCode(e.target.value)}
              placeholder="Postal Code"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder="Country (e.g. US)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <input
            value={discountCode}
            onChange={(e) => setDiscountCode(e.target.value)}
            placeholder="Promo code (e.g. WELCOME10)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={items.length === 0}
            className="w-full rounded-lg bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            Reserve Stock &amp; Place Order
          </button>
        </form>

        {createdOrderId && (
          <button
            type="button"
            onClick={handleSandboxPay}
            className="mt-3 w-full rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Simulate Sandbox Payment Capture
          </button>
        )}

        {statusMsg && (
          <p role="status" className="mt-3 text-sm font-medium text-slate-800">
            {statusMsg}
          </p>
        )}
      </section>
    </div>
  );
}
