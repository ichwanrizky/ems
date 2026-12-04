/**
 * Seed SEKALI JALAN: login web Pak EDI WARMAN (direktur PANJI JAYA).
 * Satu akun saja: akun pegawai `edi70` di-rename jadi `edi`, password diganti,
 * dan diberi role DIREKTUR - PJ (sama seperti riri / weni). Login mobile
 * Pak Edi ikut memakai username & password baru ini.
 *
 * Role DIREKTUR - PJ (sementara) hanya VIEW: GAJI, PPH, RIWAYAT IZIN,
 * RIWAYAT OT, OT REKAP HASIL KERJA, ABSENSI, REPORT ATTD BULAN.
 * Akses department PANJI JAYA + semua sub department-nya.
 *
 * Dijalankan otomatis oleh deploy (.github/workflows/deploy.yml) SEBELUM
 * seed-atasan-sub-department.js (yang mencari direktur dengan username `edi`).
 * Dilewati kalau username `edi` sudah ada. Akses role hanya diisi saat role
 * baru dibuat, jadi perubahan dari menu Config → Access tidak tertimpa.
 *
 * Password baru tidak disimpan di repo, hanya hash bcrypt-nya.
 *
 * Lokal: node prisma/seed-user-edi.js
 */

// Baca .env seperti Next.js (.env, .env.production, .env.local, ...)
require("@next/env").loadEnvConfig(process.cwd());

const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const USERNAME_LAMA = "edi70";
const USERNAME = "edi";
const PASSWORD_HASH =
  "$2b$10$ARDjS8F73dz8gCsxAFlIu.pbkygdIJp/F8u0.o/ytzhwsmBD6y61C";
const ROLE = "DIREKTUR - PJ";
const DEPARTMENT = "PANJI JAYA";
const MENU_PATH = [
  "finance/gaji",
  "finance/pph",
  "hr/izin-riwayat",
  "hr/ot-riwayat",
  "hr/ot-rekap-hasil",
  "hr/absensi",
  "hr/reportattd-bulan",
];

async function main() {
  const sudah = await prisma.user.findUnique({
    select: { id: true, pegawai_id: true },
    where: { username: USERNAME },
  });
  if (sudah) {
    console.log(
      `Dilewati: username ${USERNAME} sudah ada (id ${sudah.id}, pegawai_id ${sudah.pegawai_id})`
    );
    return;
  }

  const userLama = await prisma.user.findFirst({
    select: { id: true, name: true, pegawai_id: true, role_id: true },
    where: { username: USERNAME_LAMA, is_deleted: false },
  });
  if (!userLama) {
    throw new Error(
      `User ${USERNAME_LAMA} tidak ditemukan. Tidak ada yang diubah.`
    );
  }

  const department = await prisma.department.findUnique({
    select: {
      id: true,
      sub_department: {
        select: { id: true },
        where: { is_deleted: false },
      },
    },
    where: { nama_department: DEPARTMENT },
  });
  if (!department) {
    throw new Error(
      `Department ${DEPARTMENT} tidak ditemukan. Tidak ada yang diubah.`
    );
  }

  const menu = await prisma.menu.findMany({
    select: { id: true, path: true },
    where: { path: { in: MENU_PATH } },
  });
  const kurang = MENU_PATH.filter(
    (path) => !menu.some((item) => item.path === path)
  );
  if (kurang.length > 0) {
    console.warn(`::warning::Menu belum ada, dilewati: ${kurang.join(", ")}`);
  }

  const role = await prisma.$transaction(async (tx) => {
    let role = await tx.roles.findUnique({
      select: { id: true },
      where: { role_name: ROLE },
    });

    if (role) {
      console.log(
        `Role ${ROLE} sudah ada (id ${role.id}), aksesnya tidak diubah`
      );
    } else {
      role = await tx.roles.create({
        select: { id: true },
        data: { role_name: ROLE },
      });

      await tx.access.createMany({
        data: menu.map((item) => ({
          role_id: role.id,
          menu_id: item.id,
          view: true,
          insert: false,
          update: false,
          delete: false,
        })),
      });
      await tx.access_department.create({
        data: { role_id: role.id, department_id: department.id },
      });
      await tx.access_sub_department.createMany({
        data: department.sub_department.map((item) => ({
          role_id: role.id,
          sub_department_id: item.id,
        })),
      });
      console.log(
        `Role ${ROLE} dibuat (id ${role.id}): ${menu.length} menu, ${department.sub_department.length} sub dept ${DEPARTMENT}`
      );
    }

    await tx.user.update({
      where: { id: userLama.id },
      data: {
        username: USERNAME,
        password: PASSWORD_HASH,
        role_id: role.id,
      },
    });
    console.log(
      `User ${USERNAME_LAMA} → ${USERNAME} (id ${userLama.id}, ${userLama.name}, pegawai_id ${userLama.pegawai_id}), role ${ROLE}`
    );

    return role;
  });

  const akses = await prisma.access.findMany({
    select: {
      menu: { select: { path: true } },
      view: true,
      insert: true,
      update: true,
      delete: true,
    },
    where: { role_id: role.id },
  });
  console.table(
    akses.map((item) => ({
      menu: item.menu.path,
      view: item.view,
      insert: item.insert,
      update: item.update,
      delete: item.delete,
    }))
  );
}

main()
  .then(() => console.log("Seed user edi selesai"))
  .catch((error) => {
    console.error("Seed user edi gagal:", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
