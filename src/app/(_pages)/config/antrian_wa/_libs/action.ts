"use server";

import { authOptions } from "@/libs/AuthOptions";
import { HandleError } from "@/libs/Error";
import {
  batalkanAntrianWhatsApp,
  getAntrianWhatsApp,
} from "@/libs/WhatsApp";
import { AntrianWhatsAppProps } from "@/types";
import { getServerSession } from "next-auth";

const MENU_PATH = "config/antrian_wa";

// Akses menu ini dari menu[] di session (JWT).
const getAksesMenu = (session: any) =>
  (session?.user?.menu || [])
    .flatMap((group: any) => group.menu || [])
    .find((item: any) => item.path === MENU_PATH)?.access?.[0] as
    | { view: boolean; delete: boolean }
    | undefined;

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
