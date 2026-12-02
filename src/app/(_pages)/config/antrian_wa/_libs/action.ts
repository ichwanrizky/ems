"use server";

import { authOptions } from "@/libs/AuthOptions";
import { DateNowFormat } from "@/libs/DateFormat";
import { HandleError } from "@/libs/Error";
import prisma from "@/libs/Prisma";
import {
  batalkanAntrianWhatsApp,
  getAntrianWhatsApp,
  getItemAntrianWhatsApp,
  normalisasiNomor,
  ubahNomorAntrianWhatsApp,
} from "@/libs/WhatsApp";
import {
  AntrianWhatsAppProps,
  NomorPenerimaWhatsAppProps,
  SumberNomorWhatsApp,
} from "@/types";
import { getServerSession } from "next-auth";

const MENU_PATH = "config/antrian_wa";

// Akses menu ini dari menu[] di session (JWT).
const getAksesMenu = (session: any) =>
  (session?.user?.menu || [])
    .flatMap((group: any) => group.menu || [])
    .find((item: any) => item.path === MENU_PATH)?.access?.[0] as
    | { view: boolean; update: boolean; delete: boolean }
    | undefined;

const PESAN_TIDAK_ADA = "Pesan sudah tidak ada di antrian, refresh halaman";
const PESAN_TANPA_SUMBER =
  "Nomor penerima pesan ini tidak bisa diubah dari sini";

// Nomor penerima saat ini, dibaca dari sumbernya (bukan dari antrian), jadi
// perubahan dari menu lain ikut terlihat.
const getDataSumber = async (
  sumber: SumberNomorWhatsApp
): Promise<NomorPenerimaWhatsAppProps | null> => {
  if (sumber.tipe === "PEGAWAI") {
    const pegawai = await prisma.pegawai.findFirst({
      select: { nama: true, telp: true },
      where: { id: Number(sumber.pegawai_id), is_deleted: false },
    });
    return pegawai
      ? {
          nama: pegawai.nama,
          sumber_label: "No. telp pegawai (menu Data Karyawan)",
          phone: pegawai.telp,
        }
      : null;
  }

  // Hanya selama role itu masih dipegang orang yang sama, supaya nomor
  // approver pengganti tidak tertimpa.
  const approver = await prisma.approver_overtime.findMany({
    select: {
      role_label: true,
      phone: true,
      pegawai: { select: { nama: true } },
    },
    where: {
      role: { in: sumber.roles },
      pegawai_id: Number(sumber.pegawai_id),
    },
  });
  return approver.length > 0
    ? {
        nama: approver[0].pegawai.nama,
        sumber_label: `No. WA approver ${approver
          .map((item) => item.role_label)
          .join(", ")} (menu Config → APPROVER OT)`,
        phone: approver[0].phone,
      }
    : null;
};

const pesanSumberTidakAda = (sumber: SumberNomorWhatsApp) =>
  sumber.tipe === "PEGAWAI"
    ? "Pegawai penerima tidak ditemukan / sudah dihapus"
    : "Approver role ini sudah diganti orang lain, ubah dari menu Config → APPROVER OT";

/**
 * Isi antrian WA (src/libs/WhatsApp.tsx) untuk monitoring: pesan yang masih
 * menunggu / sedang dikirim, riwayat terbaru, dan total sejak server start.
 * Antrian hanya di memori proses server, jadi kosong lagi setelah restart.
 */
export const getAntrianWa = async (): Promise<{
  status: boolean;
  message: string;
  data: AntrianWhatsAppProps | null;
}> => {
  try {
    const session: any = await getServerSession(authOptions);
    if (!getAksesMenu(session)?.view) {
      return {
        status: false,
        message: "You don't have access to this menu",
        data: null,
      };
    }

    return {
      status: true,
      message: "Data fetched successfully",
      data: getAntrianWhatsApp(),
    };
  } catch (error) {
    return HandleError(error) as any;
  }
};

/** Nomor penerima satu pesan saat ini (form edit nomor). Butuh akses update. */
export const getNomorPenerimaWa = async (
  id: number
): Promise<{
  status: boolean;
  message: string;
  data: NomorPenerimaWhatsAppProps | null;
}> => {
  try {
    const session: any = await getServerSession(authOptions);
    if (!getAksesMenu(session)?.update) {
      return {
        status: false,
        message: "You don't have access to update",
        data: null,
      };
    }

    const item = getItemAntrianWhatsApp(Number(id));
    if (!item) {
      return { status: false, message: PESAN_TIDAK_ADA, data: null };
    }
    if (!item.sumber) {
      return { status: false, message: PESAN_TANPA_SUMBER, data: null };
    }

    const data = await getDataSumber(item.sumber);
    if (!data) {
      return {
        status: false,
        message: pesanSumberTidakAda(item.sumber),
        data: null,
      };
    }

    return {
      status: true,
      message: "Data fetched successfully",
      data,
    };
  } catch (error) {
    return HandleError(error) as any;
  }
};

/**
 * Perbaiki nomor WA penerima satu pesan langsung di sumbernya (pegawai.telp
 * atau approver_overtime.phone), tanpa buka menu Data Karyawan / Approver OT.
 * Sumbernya diambil dari pesan di antrian (bukan dari client), jadi hanya
 * nomor penerima pesan itu yang bisa diubah. Pesan dari sumber yang sama yang
 * masih MENUNGGU ikut pakai nomor baru; yang sudah gagal tidak dikirim ulang.
 */
export const editNomorPenerimaWa = async (
  id: number,
  phone: string
): Promise<{
  status: boolean;
  message: string;
}> => {
  try {
    const session: any = await getServerSession(authOptions);
    if (!getAksesMenu(session)?.update) {
      return {
        status: false,
        message: "You don't have access to update",
      };
    }

    const item = getItemAntrianWhatsApp(Number(id));
    if (!item) {
      return { status: false, message: PESAN_TIDAK_ADA };
    }
    const sumber = item.sumber;
    if (!sumber) {
      return { status: false, message: PESAN_TANPA_SUMBER };
    }

    // Angka saja; 08xx / +62xx / 62xx dianggap sama (62xx) untuk cek panjang.
    const digit = String(phone || "").replace(/\D/g, "");
    const nomor = normalisasiNomor(digit);
    if (nomor.length < 10 || nomor.length > 15) {
      return {
        status: false,
        message: "Nomor WA tidak valid (10–15 digit, mis. 6281234567890)",
      };
    }

    const data = await getDataSumber(sumber);
    if (!data) {
      return { status: false, message: pesanSumberTidakAda(sumber) };
    }

    if (sumber.tipe === "PEGAWAI") {
      // Format bebas seperti di Data Karyawan (08xx tetap 08xx).
      await prisma.pegawai.update({
        data: { telp: digit },
        where: { id: Number(sumber.pegawai_id) },
      });
    } else {
      // Format sama dengan simpan di Config → APPROVER OT (62xx).
      await prisma.approver_overtime.updateMany({
        data: {
          phone: nomor,
          updated_at: DateNowFormat(),
          updated_by: Number(session.user.id),
        },
        where: {
          role: { in: sumber.roles },
          pegawai_id: Number(sumber.pegawai_id),
        },
      });
    }

    const ikut = ubahNomorAntrianWhatsApp(sumber, nomor);

    return {
      status: true,
      message: [
        `Nomor WA ${data.nama} diubah jadi ${nomor}.`,
        ikut > 0 &&
          `${ikut} pesan yang masih menunggu ikut dikirim ke nomor baru.`,
        item.status !== "MENUNGGU" &&
          (sumber.tipe === "APPROVER_OT"
            ? "Pesan yang sudah gagal tidak dikirim ulang otomatis, kirim ulang WA approval dari menu Pengajuan OT."
            : "Pesan yang sudah gagal tidak dikirim ulang otomatis."),
      ]
        .filter(Boolean)
        .join(" "),
    };
  } catch (error) {
    return HandleError(error) as any;
  }
};

/**
 * Batalkan pesan yang masih MENUNGGU (id null = semua). Butuh akses delete.
 * Pesan yang dibatalkan dianggap gagal oleh pengirimnya, jadi tombol WA di
 * menu Pengajuan OT tetap merah dan bisa dikirim ulang nanti.
 */
export const batalkanAntrianWa = async (
  id: number | null
): Promise<{
  status: boolean;
  message: string;
}> => {
  try {
    const session: any = await getServerSession(authOptions);
    if (!getAksesMenu(session)?.delete) {
      return {
        status: false,
        message: "You don't have access to cancel",
      };
    }

    const jumlah = batalkanAntrianWhatsApp(
      id === null ? null : Number(id),
      session.user.name || session.user.username || "-"
    );

    if (jumlah === 0) {
      return {
        status: false,
        message: "Pesan sudah dikirim / tidak lagi menunggu",
      };
    }

    return {
      status: true,
      message: `${jumlah} pesan dibatalkan`,
    };
  } catch (error) {
    return HandleError(error) as any;
  }
};
