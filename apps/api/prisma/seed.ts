import path from 'path';
import dotenv from 'dotenv';
import { PrismaClient, UserRole, SellerStatus, DiscountType } from '@prisma/client';
import bcrypt from 'bcryptjs';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('MarketSphere123!', 10);

  const admin = await prisma.user.upsert({
    where: { email: 'admin@marketsphere.local' },
    update: {},
    create: {
      email: 'admin@marketsphere.local',
      passwordHash,
      fullName: 'Platform Admin',
      role: UserRole.ADMIN,
    },
  });

  const customer = await prisma.user.upsert({
    where: { email: 'customer@marketsphere.local' },
    update: {},
    create: {
      email: 'customer@marketsphere.local',
      passwordHash,
      fullName: 'Alex Mercer',
      role: UserRole.CUSTOMER,
    },
  });

  const sellerUser = await prisma.user.upsert({
    where: { email: 'seller@marketsphere.local' },
    update: {},
    create: {
      email: 'seller@marketsphere.local',
      passwordHash,
      fullName: 'Nova Electronics',
      role: UserRole.SELLER,
    },
  });

  await prisma.user.upsert({
    where: { email: 'warehouse@marketsphere.local' },
    update: {},
    create: {
      email: 'warehouse@marketsphere.local',
      passwordHash,
      fullName: 'Warehouse Operator',
      role: UserRole.WAREHOUSE_OPERATOR,
    },
  });

  await prisma.user.upsert({
    where: { email: 'support@marketsphere.local' },
    update: {},
    create: {
      email: 'support@marketsphere.local',
      passwordHash,
      fullName: 'Support Agent',
      role: UserRole.SUPPORT_AGENT,
    },
  });

  const seller = await prisma.seller.upsert({
    where: { userId: sellerUser.id },
    update: {},
    create: {
      userId: sellerUser.id,
      businessName: 'Nova Electronics Co.',
      slug: 'nova-electronics',
      taxId: 'SYNTH-TAX-001',
      status: SellerStatus.APPROVED,
      commissionBps: 1000,
    },
  });

  const warehouse = await prisma.warehouse.upsert({
    where: { code: 'WH-US-EAST-1' },
    update: {},
    create: {
      sellerId: seller.id,
      name: 'US East Fulfillment Hub',
      code: 'WH-US-EAST-1',
      country: 'US',
    },
  });

  const productsData = [
    {
      title: 'AeroPods Pro Wireless Earbuds',
      slug: 'aeropods-pro-earbuds',
      description: 'Active noise cancellation, 30-hour battery, USB-C fast charging.',
      category: 'Audio',
      skuCode: 'AERO-PRO-BLK',
      priceCents: 14900,
      onHand: 25,
    },
    {
      title: 'KeyForge Mechanical Keyboard 75%',
      slug: 'keyforge-mech-75',
      description: 'Hot-swappable tactile switches, aluminum frame, PBT keycaps.',
      category: 'Peripherals',
      skuCode: 'KF-75-GRY',
      priceCents: 12900,
      onHand: 15,
    },
    {
      title: 'Lumina 4K USB-C Monitor 27"',
      slug: 'lumina-4k-monitor-27',
      description: 'IPS panel, 99% sRGB, 65W USB-C power delivery.',
      category: 'Monitors',
      skuCode: 'LUM-27-4K',
      priceCents: 39900,
      onHand: 1, // Ideal for testing concurrent last-item checkout!
    },
  ];

  for (const item of productsData) {
    const product = await prisma.product.upsert({
      where: { slug: item.slug },
      update: {},
      create: {
        sellerId: seller.id,
        title: item.title,
        slug: item.slug,
        description: item.description,
        category: item.category,
        isPublished: true,
      },
    });

    const sku = await prisma.sku.upsert({
      where: { skuCode: item.skuCode },
      update: {},
      create: {
        productId: product.id,
        skuCode: item.skuCode,
        attributes: { color: 'Standard' },
        priceCents: item.priceCents,
      },
    });

    const stock = await prisma.stockItem.upsert({
      where: {
        warehouseId_skuId: {
          warehouseId: warehouse.id,
          skuId: sku.id,
        },
      },
      update: {},
      create: {
        warehouseId: warehouse.id,
        skuId: sku.id,
        onHand: item.onHand,
        reserved: 0,
      },
    });

    await prisma.stockLedger.upsert({
      where: { idempotencyKey: `seed-stock-${sku.skuCode}` },
      update: {},
      create: {
        stockItemId: stock.id,
        deltaOnHand: item.onHand,
        deltaReserved: 0,
        reason: 'INITIAL_SEED',
        idempotencyKey: `seed-stock-${sku.skuCode}`,
      },
    });
  }

  await prisma.discount.upsert({
    where: { code: 'WELCOME10' },
    update: {},
    create: {
      code: 'WELCOME10',
      type: DiscountType.PERCENTAGE,
      value: 10,
      minOrderCents: 5000,
      maxUses: 1000,
      isActive: true,
    },
  });

  console.log('Seed completed:', { admin: admin.email, customer: customer.email, seller: seller.businessName });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
