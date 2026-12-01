'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

export function Navbar() {
  const [role, setRole] = useState<string | null>(null);

  useEffect(() => {
    setRole(localStorage.getItem('ms_user_role'));
  }, []);

  function handleLogout() {
    localStorage.removeItem('ms_access_token');
    localStorage.removeItem('ms_user_role');
    setRole(null);
    window.location.href = '/login';
  }

  return (
    <header className="border-b border-slate-200 bg-white">
      <nav
        aria-label="Primary Navigation"
        className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3"
      >
        <Link href="/" className="text-xl font-bold tracking-tight text-slate-900">
          MarketSphere
        </Link>

        <div className="flex flex-wrap items-center gap-4 text-sm font-medium text-slate-700">
          <Link href="/" className="hover:text-slate-950">
            Storefront
          </Link>
          <Link href="/cart" className="hover:text-slate-950">
            Cart &amp; Checkout
          </Link>
          <Link href="/orders" className="hover:text-slate-950">
            Orders
          </Link>
          <Link href="/seller" className="hover:text-slate-950">
            Seller Hub
          </Link>
          <Link href="/admin" className="hover:text-slate-950">
            Admin
          </Link>
          {role ? (
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-md bg-slate-100 px-3 py-1.5 text-slate-800 hover:bg-slate-200"
            >
              Sign out ({role})
            </button>
          ) : (
            <Link
              href="/login"
              className="rounded-md bg-slate-900 px-3 py-1.5 text-white hover:bg-slate-800"
            >
              Sign in
            </Link>
          )}
        </div>
      </nav>
    </header>
  );
}
