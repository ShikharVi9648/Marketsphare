'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { apiFetch, formatCents } from '@/lib/api';

interface Product {
  id: string;
  title: string;
  description: string;
  category: string;
  seller: { businessName: string };
  skus: Array<{
    id: string;
    skuCode: string;
    priceCents: number;
    stockItems: Array<{ onHand: number; reserved: number }>;
  }>;
}

const CATEGORIES = ['', 'Audio', 'Peripherals', 'Monitors'];

export default function StorefrontPage() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['products', search, category],
    queryFn: () => {
      const params = new URLSearchParams();
      if (search) params.set('q', search);
      if (category) params.set('category', category);
      return apiFetch<{ data: Product[] }>(`/catalog/products?${params.toString()}`);
    },
  });

  const products = data?.data ?? [];

  return (
    <div className="space-y-6">
      <section className="rounded-xl bg-slate-900 p-6 text-white">
        <h1 className="text-2xl font-bold">Discover Multi-Vendor Tech &amp; Gear</h1>
        <p className="mt-1 text-sm text-slate-300">
          Verified sellers, real-time stock reservations, and transparent fulfillment.
        </p>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <input
            type="search"
            aria-label="Search products"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products..."
            className="w-full rounded-lg bg-white px-4 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg bg-white px-4 py-2 text-sm text-slate-900"
          >
            <option value="">All Categories</option>
            {CATEGORIES.filter(Boolean).map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </section>

      {isLoading && <p className="text-sm text-slate-500">Loading catalog...</p>}
      {isError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          Failed to load products: {(error as Error).message}
        </div>
      )}

      {!isLoading && !isError && products.length === 0 && (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No products match your search criteria.
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {products.map((product) => {
          const primarySku = product.skus[0];
          const available = primarySku
            ? primarySku.stockItems.reduce((s, i) => s + (i.onHand - i.reserved), 0)
            : 0;

          return (
            <article
              key={product.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700">
                    {product.category}
                  </span>
                  <span>{product.seller.businessName}</span>
                </div>
                <h2 className="mt-3 text-lg font-semibold text-slate-900">{product.title}</h2>
                <p className="mt-1 line-clamp-2 text-sm text-slate-600">{product.description}</p>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
                <div>
                  <p className="text-base font-bold text-slate-900">
                    {primarySku ? formatCents(primarySku.priceCents) : 'N/A'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {available > 0 ? `${available} in stock` : 'Out of stock'}
                  </p>
                </div>
                <Link
                  href={`/products/${product.id}`}
                  className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  View Details
                </Link>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
