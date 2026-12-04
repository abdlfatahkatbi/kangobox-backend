import { PrismaClient, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();
const BCRYPT_ROUNDS = 12;
const BOX_RENTAL_PRICE = 50;

/**
 * Seeds initial ADMIN, MOVER, CUSTOMER accounts, default Services,
 * and the PricingConfig row required by POST /bookings/estimate.
 * Safe to re-run multiple times (uses upsert).
 */
async function main() {
  const adminHash = await bcrypt.hash('Admin123!', BCRYPT_ROUNDS);
  await prisma.user.upsert({
    where: { email: 'admin@kangobox.com' },
    update: {
      fullName: 'Kan Go Box Admin',
      phone: '+963900000001',
      passwordHash: adminHash,
      role: UserRole.ADMIN,
      isActive: true,
    },
    create: {
      fullName: 'Kan Go Box Admin',
      email: 'admin@kangobox.com',
      phone: '+963900000001',
      passwordHash: adminHash,
      role: UserRole.ADMIN,
      isActive: true,
    },
  });

  const moverHash = await bcrypt.hash('Mover123!', BCRYPT_ROUNDS);
  await prisma.user.upsert({
    where: { email: 'mover@kangobox.com' },
    update: {
      fullName: 'Khaled Al-Shami',
      phone: '+963955112233',
      passwordHash: moverHash,
      role: UserRole.MOVER,
      isActive: true,
    },
    create: {
      fullName: 'Khaled Al-Shami',
      email: 'mover@kangobox.com',
      phone: '+963955112233',
      passwordHash: moverHash,
      role: UserRole.MOVER,
      isActive: true,
    },
  });

  const customerHash = await bcrypt.hash('Customer123!', BCRYPT_ROUNDS);
  await prisma.user.upsert({
    where: { email: 'customer@kangobox.com' },
    update: {
      fullName: 'Ahmad Al-Ali',
      phone: '+963912345678',
      passwordHash: customerHash,
      role: UserRole.CUSTOMER,
      isActive: true,
    },
    create: {
      fullName: 'Ahmad Al-Ali',
      email: 'customer@kangobox.com',
      phone: '+963912345678',
      passwordHash: customerHash,
      role: UserRole.CUSTOMER,
      isActive: true,
    },
  });

  const services = [
    {
      name: 'Fragile Items Packing',
      description:
        'Protective bubble wrap and cushioning for glassware and electronics',
      price: 15,
      pricingUnit: 'FIXED',
    },
    {
      name: 'Full Packing Team',
      description:
        'Dedicated staff to pack and label all boxes before moving day',
      price: 20,
      pricingUnit: 'FIXED',
    },
    {
      name: 'Moving Truck & Crew',
      description: 'Organized transport from pickup address to dropoff address',
      price: 25,
      pricingUnit: 'FIXED',
    },
    {
      name: 'Furniture Disassembly & Assembly',
      description:
        'Professional disassembly and reassembly of beds and wardrobes',
      price: 20,
      pricingUnit: 'FIXED',
    },
  ];

  for (const srv of services) {
    await prisma.service.upsert({
      where: { name: srv.name },
      update: srv,
      create: srv,
    });
  }

  // Single-row pricing table; without it POST /bookings/estimate returns 503.
  await prisma.pricingConfig.upsert({
    where: { id: 'default' },
    update: { boxRentalPrice: BOX_RENTAL_PRICE },
    create: { id: 'default', boxRentalPrice: BOX_RENTAL_PRICE },
  });

  console.log(
    'Seed completed: ADMIN, MOVER, CUSTOMER, 4 Services, and PricingConfig are ready.',
  );
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
