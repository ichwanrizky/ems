/**
 * Seed SEKALI JALAN: atasan sub department PANJI JAYA.
 * - Direktur EDI WARMAN (edi, dulu edi70 — di-rename oleh seed-user-edi.js
 *   yang jalan lebih dulu) dan manager RIRI ARIANTO (riri) di semua sub dept
 * - Supervisor WENI (weni) hanya di sub dept kategori_ot PRODUCTION
 * - Leader dan supervisor sub dept non-production tidak diubah
 *
 * Dijalankan otomatis oleh deploy (.github/workflows/deploy.yml) setelah
 * `prisma db push`. Dilewati kalau sudah ada sub dept PANJI JAYA yang punya
 * direktur, supaya perubahan dari menu Config → Sub Department tidak tertimpa
 * di deploy berikutnya.
 *
 * Lokal: node prisma/seed-atasan-sub-department.js
 *
 * JANGAN pakai `prisma db seed` (prisma/seed.ts) di prod: itu menghapus
 * menu, roles, department, sub department, dan user.
 */

// Baca .env seperti Next.js (.env, .env.production, .env.local, ...)
require("@next/env").loadEnvConfig(process.cwd());

const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const DEPARTMENT = "PANJI JAYA";
const USERNAME = { director: "edi", manager: "riri", supervisor: "weni" };

// `prisma db push` di deploy pakai `|| true`, jadi kalau gagal kolomnya
// ditambah di sini (nama index/FK sama dengan buatan Prisma).
async function pastikanKolomDirector() {
  const kolom = await prisma.$queryRaw`
    SELECT COUNT(*) AS jumlah FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'sub_department'
      AND COLUMN_NAME = 'director'`;
  if (Number(kolom[0].jumlah) > 0) return;

  console.log("Kolom sub_department.director belum ada, ditambahkan");
  await prisma.$executeRawUnsafe(
    "ALTER TABLE `sub_department` ADD COLUMN `director` INTEGER NULL"
  );
  await prisma.$executeRawUnsafe(
    "CREATE INDEX `sub_department_director_fkey` ON `sub_department`(`director`)"
  );
  await prisma.$executeRawUnsafe(
    "ALTER TABLE `sub_department` ADD CONSTRAINT `sub_department_director_fkey` FOREIGN KEY (`director`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE"
  );
}

async function main() {
  await pastikanKolomDirector();

  const whereDepartment = {
    department: { nama_department: DEPARTMENT },
    is_deleted: false,
  };

  const sudah = await prisma.sub_department.count({
    where: { ...whereDepartment, director: { not: null } },
  });
  if (sudah > 0) {
    console.log(
      `Dilewati: ${sudah} sub dept ${DEPARTMENT} sudah punya direktur (seed sudah pernah jalan / diisi manual)`
    );
    return;
  }

  const users = await prisma.user.findMany({
    select: { id: true, username: true },
    where: { username: { in: Object.values(USERNAME) }, is_deleted: false },
  });
  const idUser = (username) =>
    users.find((item) => item.username === username)?.id;

  const director = idUser(USERNAME.director);
  const manager = idUser(USERNAME.manager);
  const supervisor = idUser(USERNAME.supervisor);

  if (!director || !manager || !supervisor) {
    const kurang = Object.values(USERNAME).filter((item) => !idUser(item));
    throw new Error(
      `User tidak ditemukan: ${kurang.join(", ")}. Tidak ada yang diubah.`
    );
  }

  const [semua, production] = await prisma.$transaction([
    prisma.sub_department.updateMany({
      where: whereDepartment,
      data: { director, manager },
    }),
    prisma.sub_department.updateMany({
      where: { ...whereDepartment, kategori_ot: "PRODUCTION" },
      data: { supervisor },
    }),
  ]);
  console.log(
    `Direktur + manager diisi di ${semua.count} sub dept, supervisor di ${production.count} sub dept PRODUCTION`
  );

  const hasil = await prisma.sub_department.findMany({
    select: {
      nama_sub_department: true,
      kategori_ot: true,
      leader_user: { select: { name: true } },
      supervisor_user: { select: { name: true } },
      manager_user: { select: { name: true } },
      director_user: { select: { name: true } },
    },
    where: whereDepartment,
    orderBy: { nama_sub_department: "asc" },
  });
  console.table(
    hasil.map((item) => ({
      sub_dept: item.nama_sub_department,
      kategori_ot: item.kategori_ot,
      leader: item.leader_user?.name,
      supervisor: item.supervisor_user?.name,
      manager: item.manager_user?.name,
      direktur: item.director_user?.name,
    }))
  );
}

main()
  .then(() => console.log("Seed atasan sub department selesai"))
  .catch((error) => {
    console.error("Seed atasan sub department gagal:", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
