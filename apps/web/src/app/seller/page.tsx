'use client';

import { FormEvent, useState } from 'react';
import { apiFetch } from '@/lib/api';

export default function SellerHubPage() {
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [category, setCategory] = useState('Audio');
  const [description, setDescription] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  async function handleCreateProduct(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    try {
      const res = await apiFetch<{ data: { id: string; title: string } }>('/catalog/products', {
        method: 'POST',
        body: JSON.stringify({ title, slug, category, description }),
      });
      setMessage(`Created product "${res.data.title}" (${res.data.id})`);
      setTitle('');
      setSlug('');
      setDescription('');
    } catch (err) {
      setMessage((err as Error).message);
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Seller Catalog &amp; Inventory Hub</h1>
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-slate-900">Create Product</h2>
        <form onSubmit={handleCreateProduct} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Product Title"
            required
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="url-slug"
            required
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Category"
            required
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Description"
            required
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 sm:col-span-2"
          >
            Publish Product
          </button>
        </form>
        {message && <p className="mt-3 text-sm font-medium text-slate-800">{message}</p>}
      </section>
    </div>
  );
}
