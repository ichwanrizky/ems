"use server";

import {
  BATAS_UBAH_HASIL_KERJA_JAM,
  getBatasIsiHasilKerja,
} from "@/libs/AlurOvertime";
import { DateNowFormat } from "@/libs/DateFormat";
import { HandleError } from "@/libs/Error";
import prisma from "@/libs/Prisma";
import { HasilOtProps } from "@/types";
import { Prisma } from "@prisma/client";

// Halaman ini tanpa login: uuid pengajuan_overtime adalah "kunci" akses.
// Link dikirim di WA hasil approval saat pengajuan disetujui: ke pengaju, atau
// ke supervisor sub department untuk kategori OT PRODUCTION.
// (Untuk pengajuan multi-approver, uuid ini tidak bisa dipakai approve di
// /approval-ot karena link approval-nya per approver.)
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const HASIL_KERJA_MAX = 2000;

const PESAN_LEWAT_BATAS = `Batas waktu isi hasil kerja sudah lewat (${BATAS_UBAH_HASIL_KERJA_JAM} jam setelah jam OT selesai)`;

type OtWaktu = {
  status: number;
  tanggal: Date;
  jam_from: Date;
  jam_to: Date;
};

// Batas = tanggal + jam selesai OT + BATAS_UBAH_HASIL_KERJA_JAM. Nilainya
// WIB disimpan sebagai UTC, jadi pembandingnya DateNowFormat().
const isBisaDiisi = (ot: OtWaktu) =>
  ot.status === 1 &&
  DateNowFormat().getTime() <= getBatasIsiHasilKerja(ot).getTime();

const HASIL_OT_SELECT = {
  department: { select: { nama_department: true } },
  sub_department: { select: { nama_sub_department: true } },
  pengajuan_overtime_pegawai: {
    select: { pegawai: { select: { id: true, nama: true } } },
    orderBy: { pegawai: { nama: "asc" } },
  },
  tanggal: true,
  jam_from: true,
  jam_to: true,
  job_desc: true,
  remark: true,
  status: true,
  hasil_kerja: true,
  hasil_kerja_at: true,
  created_user: { select: { name: true } },
} satisfies Prisma.pengajuan_overtimeSelect;

export const getHasilOt = async (
  uuid: string
): Promise<{
  status: boolean;
  message: string;
  data?: HasilOtProps;
}> => {
  try {
    if (!UUID_REGEX.test(uuid)) {
      return {
        status: false,
        message: "Invalid link",
      };
    }

    const result = await prisma.pengajuan_overtime.findUnique({
      select: HASIL_OT_SELECT,
      where: { uuid },
    });

    if (!result) {
      return {
        status: false,
        message: "Data not found",
      };
    }

    return {
      status: true,
      message: "Data fetched successfully",
      data: {
        ...result,
        batas_ubah: getBatasIsiHasilKerja(result),
        bisa_diisi: isBisaDiisi(result),
      } as HasilOtProps,
    };
  } catch (error) {
    return HandleError(error) as any;
  }
};

/**
 * Simpan hasil kerja OT. Hanya untuk pengajuan yang sudah disetujui, dan
 * hanya sampai BATAS_UBAH_HASIL_KERJA_JAM setelah jam OT selesai, baik
 * pengisian pertama maupun perubahan (FLOW_OT.md Q5). Lewat itu terkunci.
 */
export const simpanHasilOt = async (
  uuid: string,
  hasil_kerja: string
): Promise<{
  status: boolean;
  message: string;
}> => {
  try {
    if (!UUID_REGEX.test(uuid)) {
      return {
        status: false,
        message: "Invalid link",
      };
    }

    const text = (hasil_kerja || "").trim();
    if (!text) {
      return {
        status: false,
        message: "Hasil kerja wajib diisi",
      };
    }

    if (text.length > HASIL_KERJA_MAX) {
      return {
        status: false,
        message: `Hasil kerja maksimal ${HASIL_KERJA_MAX} karakter`,
      };
    }

    const current = await prisma.pengajuan_overtime.findUnique({
      select: { status: true, tanggal: true, jam_from: true, jam_to: true },
      where: { uuid },
    });

    if (!current) {
      return {
        status: false,
        message: "Data not found",
      };
    }

    if (current.status !== 1) {
      return {
        status: false,
        message:
          "Hasil kerja hanya bisa diisi untuk pengajuan OT yang sudah disetujui",
      };
    }

    if (!isBisaDiisi(current)) {
      return {
        status: false,
        message: PESAN_LEWAT_BATAS,
      };
    }

    const result = await prisma.pengajuan_overtime.updateMany({
      where: { uuid, status: 1 },
      data: {
        hasil_kerja: text,
        hasil_kerja_at: DateNowFormat(),
      },
    });

    if (result.count === 0) {
      return {
        status: false,
        message:
          "Hasil kerja hanya bisa diisi untuk pengajuan OT yang sudah disetujui",
      };
    }

    return {
      status: true,
      message: "Hasil kerja OT tersimpan",
    };
  } catch (error) {
    return HandleError(error) as any;
  }
};
