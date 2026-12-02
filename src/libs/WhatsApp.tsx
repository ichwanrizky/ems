/**
 * Kirim pesan WhatsApp lewat gowa (go-whatsapp-web-multidevice) yang jalan
 * di server yang sama.
 *
 * Env:
 *   WA_API_URL    base URL gowa, mis. http://localhost:3002
 *   WA_API_AUTH   basic auth gowa "user:password"
 *   WA_DEVICE_ID  id device yang sudah di-pair (opsional kalau cuma satu)
 *
 * Tidak pernah throw: kegagalan kirim WA tidak boleh menggagalkan proses
 * utama (mis. simpan pengajuan OT), jadi hasilnya cukup dicek/log.
 */
import {
  AntrianWhatsAppProps,
  ItemAntrianWhatsAppProps,
  StatusAntrianWhatsApp,
  SumberNomorWhatsApp,
} from "@/types";

// Semua WA (submit pengajuan, kirim ulang, hasil ke pengaju, kirim massal)
// lewat satu antrian dan dikirim satu per satu dengan jeda acak, supaya nomor
// pengirim tidak dianggap spam oleh WhatsApp (akun sempat masuk review
// 2026-12-01 karena banyak pesan dalam waktu singkat).
const JEDA_ANTRIAN_MIN_MS = 3000;
const JEDA_ANTRIAN_MAX_MS = 8000;

// Riwayat pesan yang sudah selesai (terkirim / gagal / dibatalkan) yang
// disimpan untuk monitoring di menu Config → ANTRIAN WA.
const MAX_RIWAYAT = 100;

const PESAN_DIBATALKAN = "Dibatalkan dari menu Config → ANTRIAN WA";

const UUID_REGEX =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

type AntrianWhatsApp = {
  // Ujung antrian: job baru menunggu job sebelumnya selesai.
  tail: Promise<void>;
  // Waktu percobaan kirim terakhir (berhasil / gagal), dasar hitung jeda.
  lastSentAt: number;
  seq: number;
  mulaiAt: number;
  items: ItemAntrianWhatsAppProps[];
  total: AntrianWhatsAppProps["total"];
};

// Disimpan di globalThis (seperti singleton Prisma) supaya satu antrian untuk
// seluruh proses server, walaupun modul ini ter-bundle di beberapa route.
// Hanya di memori: hilang kalau server restart.
declare global {
  var antrianWhatsApp: AntrianWhatsApp | undefined;
}

const antrian = (globalThis.antrianWhatsApp ??= {
  tail: Promise.resolve(),
  lastSentAt: 0,
  seq: 0,
  mulaiAt: Date.now(),
  items: [],
  total: { terkirim: 0, gagal: 0, dibatalkan: 0 },
});

const sudahSelesai = (status: StatusAntrianWhatsApp) =>
  status === "TERKIRIM" || status === "GAGAL" || status === "DIBATALKAN";

// Lewat fungsi (bukan cek langsung) karena status bisa berubah jadi
// DIBATALKAN dari menu selama job menunggu antrian / jeda.
const dibatalkan = (item: ItemAntrianWhatsAppProps) =>
  item.status === "DIBATALKAN";

const selesaikan = (
  item: ItemAntrianWhatsAppProps,
  status: "TERKIRIM" | "GAGAL" | "DIBATALKAN",
  keterangan: string | null
) => {
  item.status = status;
  item.keterangan = keterangan;
  item.jadwal_at = null;
  item.selesai_at = Date.now();
  if (status === "TERKIRIM") antrian.total.terkirim++;
  if (status === "GAGAL") antrian.total.gagal++;
  if (status === "DIBATALKAN") antrian.total.dibatalkan++;

  // Buang riwayat paling lama, pesan yang belum selesai tidak pernah dibuang.
  const selesai = antrian.items.filter((i) => sudahSelesai(i.status));
  if (selesai.length > MAX_RIWAYAT) {
    const buang = new Set(
      selesai
        .sort((a, b) => (a.selesai_at || 0) - (b.selesai_at || 0))
        .slice(0, selesai.length - MAX_RIWAYAT)
    );
    antrian.items = antrian.items.filter((i) => !buang.has(i));
  }
};

export const normalisasiNomor = (phone: string) => {
  // Terima 08xx / 8xx / +62xx / 62xx, kirim sebagai 62xx. 8xx = nomor HP
  // yang 0 di depannya hilang (mis. pegawai.telp Weni "8127...").
  let number = String(phone || "").replace(/\D/g, "");
  if (number.startsWith("0")) number = "62" + number.slice(1);
  else if (number.startsWith("8")) number = "62" + number;
  return number;
};

/**
 * Masukkan pesan ke antrian WA. Promise selesai setelah pesan benar-benar
 * dikirim (atau gagal / dibatalkan), jadi pemanggil yang menunggu hasil tetap
 * dapat status asli. Pemanggil yang tidak perlu menunggu (mis. submit
 * pengajuan) sebaiknya menjalankannya lewat after() dari next/server.
 * info = keterangan untuk monitoring di menu Config → ANTRIAN WA; isi
 * info.sumber supaya nomor penerima bisa diedit dari menu itu.
 */
export const sendWhatsApp = (
  phone: string,
  message: string,
  info: {
    jenis: string;
    penerima: string;
    sumber?: SumberNomorWhatsApp;
  } = { jenis: "-", penerima: "-" }
): Promise<{ status: boolean; message: string }> => {
  const item: ItemAntrianWhatsAppProps = {
    id: ++antrian.seq,
    jenis: info.jenis,
    penerima: info.penerima,
    phone: normalisasiNomor(phone),
    sumber: info.sumber || null,
    judul:
      message
        .split("\n")
        .find((line) => line.trim())
        ?.replace(/\*/g, "")
        .trim() || "-",
    // uuid di link = kunci akses tanpa login, jangan tampil di monitoring.
    pesan: message.replace(UUID_REGEX, "••••"),
    status: "MENUNGGU",
    keterangan: null,
    masuk_at: Date.now(),
    jadwal_at: null,
    selesai_at: null,
  };
  antrian.items.push(item);

  // WA dinonaktifkan (env kosong): tidak perlu ikut antri, cukup dicatat.
  if (!process.env.WA_API_URL || !process.env.WA_API_AUTH) {
    const alasan = "WA_API_URL / WA_API_AUTH belum diset";
    selesaikan(item, "GAGAL", alasan);
    return Promise.resolve({ status: false, message: alasan });
  }

  const job = antrian.tail.then(async () => {
    if (dibatalkan(item)) {
      return { status: false, message: PESAN_DIBATALKAN };
    }

    const jeda =
      JEDA_ANTRIAN_MIN_MS +
      Math.floor(
        Math.random() * (JEDA_ANTRIAN_MAX_MS - JEDA_ANTRIAN_MIN_MS + 1)
      );
    const tunggu = antrian.lastSentAt + jeda - Date.now();
    if (tunggu > 0) {
      item.jadwal_at = Date.now() + tunggu;
      await new Promise((resolve) => setTimeout(resolve, tunggu));
    }

    // Bisa dibatalkan selama menunggu jeda.
    if (dibatalkan(item)) {
      return { status: false, message: PESAN_DIBATALKAN };
    }

    item.status = "MENGIRIM";
    item.jadwal_at = null;
    try {
      const result = await kirimWhatsApp(item.phone, message);
      selesaikan(
        item,
        result.status ? "TERKIRIM" : "GAGAL",
        result.status ? null : result.message
      );
      return result;
    } finally {
      antrian.lastSentAt = Date.now();
    }
  });

  // Job yang gagal tidak boleh menghentikan antrian.
  antrian.tail = job.then(
    () => undefined,
    () => undefined
  );

  return job.catch((error: any) => {
    const message = `Gagal kirim WA: ${error?.message}`;
    if (!sudahSelesai(item.status)) selesaikan(item, "GAGAL", message);
    return { status: false, message };
  });
};

/**
 * Snapshot antrian untuk menu Config → ANTRIAN WA: yang belum selesai dulu
 * (urut masuk), lalu riwayat terbaru.
 */
export const getAntrianWhatsApp = (): AntrianWhatsAppProps => {
  const aktif = antrian.items
    .filter((item) => !sudahSelesai(item.status))
    .sort((a, b) => a.id - b.id);
  const riwayat = antrian.items
    .filter((item) => sudahSelesai(item.status))
    .sort((a, b) => (b.selesai_at || 0) - (a.selesai_at || 0));

  return {
    aktif: Boolean(process.env.WA_API_URL && process.env.WA_API_AUTH),
    mulai_at: antrian.mulaiAt,
    jeda_min_detik: JEDA_ANTRIAN_MIN_MS / 1000,
    jeda_max_detik: JEDA_ANTRIAN_MAX_MS / 1000,
    total: { ...antrian.total },
    daftar: [...aktif, ...riwayat].map((item) => ({ ...item })),
  };
};

/** Salinan satu pesan di antrian / riwayat (null kalau sudah terbuang). */
export const getItemAntrianWhatsApp = (
  id: number
): ItemAntrianWhatsAppProps | null => {
  const item = antrian.items.find((i) => i.id === id);
  return item ? { ...item } : null;
};

// Nomor dari sumber yang sama: pegawai sama, dan untuk approver ada role
// yang sama.
const sumberSama = (a: SumberNomorWhatsApp, b: SumberNomorWhatsApp) =>
  a.tipe === b.tipe &&
  a.pegawai_id === b.pegawai_id &&
  (a.tipe === "PEGAWAI" ||
    (b.tipe === "APPROVER_OT" && a.roles.some((r) => b.roles.includes(r))));

/**
 * Setelah nomor di sumbernya diperbaiki (menu Config → ANTRIAN WA), pesan
 * dari sumber yang sama yang masih MENUNGGU ikut dikirim ke nomor baru.
 * Pesan yang sudah selesai tidak diubah, supaya riwayat tetap menunjukkan
 * nomor tujuan aslinya.
 */
export const ubahNomorAntrianWhatsApp = (
  sumber: SumberNomorWhatsApp,
  phone: string
): number => {
  const target = antrian.items.filter(
    (item) =>
      item.status === "MENUNGGU" &&
      item.sumber &&
      sumberSama(item.sumber, sumber)
  );
  const nomor = normalisasiNomor(phone);
  target.forEach((item) => (item.phone = nomor));
  return target.length;
};

/**
 * Batalkan pesan yang masih MENUNGGU (id kosong = semua). Pesan yang sedang
 * dikirim tidak bisa dibatalkan. Pemanggil sendWhatsApp menerima status gagal,
 * jadi notified_at tidak terisi dan tombol WA tetap merah.
 */
export const batalkanAntrianWhatsApp = (
  id: number | null,
  oleh: string
): number => {
  const target = antrian.items.filter(
    (item) => item.status === "MENUNGGU" && (id === null || item.id === id)
  );
  target.forEach((item) =>
    selesaikan(item, "DIBATALKAN", `Dibatalkan oleh ${oleh}`)
  );
  return target.length;
};

const kirimWhatsApp = async (
  number: string,
  message: string
): Promise<{ status: boolean; message: string }> => {
  const baseUrl = process.env.WA_API_URL;
  const auth = process.env.WA_API_AUTH;

  if (!baseUrl || !auth) {
    return { status: false, message: "WA_API_URL / WA_API_AUTH belum diset" };
  }

  if (!number) {
    return { status: false, message: "Nomor WA kosong" };
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: "Basic " + Buffer.from(auth).toString("base64"),
  };
  if (process.env.WA_DEVICE_ID) {
    headers["X-Device-Id"] = process.env.WA_DEVICE_ID;
  }

  try {
    const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/send/message`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        phone: `${number}@s.whatsapp.net`,
        message,
      }),
      signal: AbortSignal.timeout(10000),
    });

    const body = await res.json().catch(() => null);

    if (!res.ok || body?.code !== "SUCCESS") {
      return {
        status: false,
        message: `Gagal kirim WA (${res.status}): ${body?.message ?? "-"}`,
      };
    }

    return { status: true, message: "WA terkirim" };
  } catch (error: any) {
    return { status: false, message: `Gagal kirim WA: ${error?.message}` };
  }
};
