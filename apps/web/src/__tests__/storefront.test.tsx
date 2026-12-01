import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Providers } from '@/components/Providers';
import StorefrontPage from '@/app/page';

vi.mock('@/lib/api', () => ({
  apiFetch: vi.fn().mockResolvedValue({
    data: [
      {
        id: 'prod-1',
        title: 'AeroPods Pro Wireless Earbuds',
        description: 'ANC wireless earbuds',
        category: 'Audio',
        seller: { businessName: 'Nova Electronics Co.' },
        skus: [
          {
            id: 'sku-1',
            skuCode: 'AERO-PRO-BLK',
            priceCents: 14900,
            stockItems: [{ onHand: 10, reserved: 2 }],
          },
        ],
      },
    ],
  }),
  formatCents: (c: number) => `$${(c / 100).toFixed(2)}`,
}));

describe('StorefrontPage', () => {
  it('renders product discovery heading and fetched product card', async () => {
    render(
      <Providers>
        <StorefrontPage />
      </Providers>
    );

    expect(screen.getByText(/Discover Multi-Vendor Tech/i)).toBeInTheDocument();
    expect(await screen.findByText('AeroPods Pro Wireless Earbuds')).toBeInTheDocument();
    expect(screen.getByText('8 in stock')).toBeInTheDocument();
  });
});
