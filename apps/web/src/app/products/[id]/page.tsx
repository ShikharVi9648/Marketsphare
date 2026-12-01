'use client';

import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { apiFetch, formatCents } from '@/lib/api';

interface ProductDetail {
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
  reviews: Array<{ id: string; rating: number; comment: string; user: { fullName: string } }>;
}

export default function ProductDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [selectedSkuId, setSelectedSkuId] = useState<string>('');
  const [quantity, setQuantity] = useState(1);
  const [feedback, setFeedback] = useState<string | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['product', id],
    queryFn: () => apiFetch<{ data: ProductDetail }>(`/catalog/products/${id}`),
  });

  const product = data?.data;
  const activeSku = product?.skus.find((s) => s.id === selectedSkuId) ?? product?.skus[0];
  const available = activeSku
    ? activeSku.stockItems.reduce((s, i) => s + (i.onHand - i.reserved), 0)
    : 0;

  async function handleAddToCart() {
    if (!activeSku) return;
    setFeedback(null);
    try {
      await apiFetch('/cart/items', {
        method: 'POST',
        body: JSON.stringify({ skuId: activeSku.id, quantity }),
      });
      setFeedback('Added to cart!');
    } catch (err) {
      setFeedback((err as Error).message);
    }
  }

  if (isLoading) return <p className="text-sm text-slate-500">Loading product...</p>;
  if (isError || !product) return <p className="text-sm text-red-600">Product not found.</p>;

  return (
    <div className="space-y-8">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
          {product.category} • Sold by {product.seller.businessName}
        </span>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">{product.title}</h1>
        <p className="mt-2 text-sm text-slate-600">{product.description}</p>

        {activeSku && (
          <div className="mt-6 space-y-4">
            <div className="flex flex-wrap gap-2">
              {product.skus.map((sku) => (
                <button
                  key={sku.id}
                  type="button"
                  onClick={() => setSelectedSkuId(sku.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                    activeSku.id === sku.id
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  {sku.skuCode} ({formatCents(sku.priceCents)})
                </button>
              ))}
            </div>

            <p className="text-sm text-slate-700">
              Availability: <strong>{available}</strong> units ready to reserve
            </p>

            <div className="flex items-center gap-3">
              <input
                type="number"
                min={1}
                max={Math.max(1, available)}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                aria-label="Quantity"
                className="w-20 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="button"
                disabled={available < 1}
                onClick={handleAddToCart}
                className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                Add to Cart
              </button>
            </div>
            {feedback && <p className="text-sm font-medium text-slate-800">{feedback}</p>}
          </div>
        )}
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-slate-900">Customer Reviews</h2>
        {product.reviews.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No reviews yet.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {product.reviews.map((rev) => (
              <li key={rev.id} className="border-b border-slate-100 pb-3 text-sm">
                <span className="font-semibold">{rev.user.fullName}</span> • {rev.rating}/5
                <p className="text-slate-600">{rev.comment}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
