import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  // 1. Admin Account
  const adminPassword = await bcrypt.hash('Admin123!', 10);
  await prisma.user.upsert({
    where: { email: 'admin@kangobox.com' },
    update: {},
    create: {
      fullName: 'مدير Kan Go Box',
      email: 'admin@kangobox.com',
      phone: '+963900000001',
      passwordHash: adminPassword,
      role: Role.ADMIN,
    },
  });

  // 2. Three Default Packages (USD)
  const packages = [
    {
      name: 'صناديقك علينا',
      tagline: 'اقتصادية — للطلاب والانتقال الذاتي',
      basePrice: 15,
      includedBoxes: 15,
      extraBoxPrice: 1,
      storageDailyPrice: 3,
      hasPacking: false,
      hasTeamPacking: false,
      hasMoving: false,
      hasAssembly: false,
    },
    {
      name: 'نقلة منظمة',
      tagline: 'للشقق المتوسطة والعائلات',
      basePrice: 55,
      includedBoxes: 25,
      extraBoxPrice: 1,
      storageDailyPrice: 3,
      hasPacking: true,
      hasTeamPacking: false,
      hasMoving: true,
      hasAssembly: false,
    },
    {
      name: 'انتقل وأنت مرتاح',
      tagline: 'الباقة الشاملة — بيت 3 غرف والمكاتب',
      basePrice: 95,
      includedBoxes: 30,
      extraBoxPrice: 1,
      storageDailyPrice: 3,
      hasPacking: true,
      hasTeamPacking: true,
      hasMoving: true,
      hasAssembly: true,
    },
  ];

  for (const pkg of packages) {
    await prisma.package.upsert({
      where: { name: pkg.name },
      update: pkg,
      create: pkg,
    });
  }

  // 3. Default Selectable Services (Checkboxes)
  const services = [
    {
      name: 'تغليف الأدوات الهشة',
      description: 'مواد تغليف مخصصة للزجاج والأجهزة والشاشات',
      price: 15,
    },
    {
      name: 'فريق تعبئة وتوضيب الأغراض',
      description: 'فريق متخصص لتعبئة أغراضك داخل الصناديق وترقيمها',
      price: 20,
    },
    {
      name: 'سيارة وفريق نقل',
      description: 'نقل الصناديق والأثاث من البيت القديم إلى الجديد',
      price: 25,
    },
    {
      name: 'فك وتركيب الأثاث',
      description: 'فك غرف النوم والخزائن وإعادة تركيبها في البيت الجديد',
      price: 20,
    },
  ];

  for (const srv of services) {
    await prisma.service.upsert({
      where: { name: srv.name },
      update: srv,
      create: srv,
    });
  }

  // 4. Sample Real Estate Referrals
  const referrals = [
    { partnerName: 'مكتب الشام للعقارات', code: 'SHAM2026', commissionPct: 10 },
    { partnerName: 'مكتب عقار بلس', code: 'AQAR2026', commissionPct: 8 },
  ];

  for (const ref of referrals) {
    await prisma.referral.upsert({
      where: { code: ref.code },
      update: {},
      create: ref,
    });
  }

  console.log(
    'Seed completed: Admin, 3 packages, 4 services, and 2 referrals are ready.',
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
