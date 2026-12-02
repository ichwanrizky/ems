export type isLoadingProps = {
  [key: number]: boolean;
};

export type MenuGroupProps = {
  id: number;
  menu_group: string;
  urut: number;
  group: boolean;
  parent_id: string;
};

export type AlertProps = {
  status: boolean;
  color: string;
  message: string;
  subMessage: string;
};

export type MenuProps = {
  id: number;
  menu: string;
  path: string;
  last_path: string;
  urut: number;
  menu_group_id: number;
  menu_group: MenuGroupProps;
};

export type RolesProps = {
  id: number;
  role_name: string;
};

export type DepartmentProps = {
  id: number;
  nama_department: string;
  latitude: string;
  longitude: string;
  radius: string;
  department_location?: DepartmentLocationProps[];
  akses_izin_department?: {
    jenis_izin: {
      kode: string;
      jenis: string;
    };
  }[];
};

export type DepartmentLocationProps = {
  id?: number;
  nama_lokasi?: string;
  latitude: string;
  longitude: string;
  radius: string;
  department_id?: number;
};

export type PegawaiLocationProps = {
  number?: number;
  id: number;
  nama_lokasi?: string;
  latitude: string;
  longitude: string;
  radius: string;
  pegawai_id: number;
  pegawai: {
    id: number;
    nama: string;
    department: {
      id: number;
      nama_department: string;
    };
  };
};

export type PegawaiLocationCreateProps = {
  id?: number;
  nama_lokasi?: string;
  latitude: string;
  longitude: string;
  radius: string;
  pegawai_id: number | string;
};

export type SubDepartmentProps = {
  id: number;
  nama_sub_department: string;
  department_id: number;
  department?: DepartmentProps;
  leader_user?: {
    id: number;
    name: string;
  };
  supervisor_user?: {
    id: number;
    name: string;
  };
  manager_user?: {
    id: number;
    name: string;
  };
  director_user?: {
    id: number;
    name: string;
  };
  kategori_ot?: string | null;
  akses_izin?: {
    jenis_izin: {
      kode: string;
      jenis: string;
    };
  }[];
};

export type SeesionProps = {
  user: {
    id: string;
    username: string;
    role_id: number;
    role_name: string;
    access_department: AccessDepartmentProps;
    access_sub_department: AccessSubDepartmentProps;
    menu: {
      id: number;
      menu_group: string;
      group: boolean;
      parent_id: string;
      menu: {
        id: number;
        menu: string;
        path: string;
        access: {
          view: boolean;
          insert: boolean;
          update: boolean;
          delete: boolean;
        }[];
      }[];
    }[];
  };
};

export type AccessDepartmentProps = {
  department: {
    id: number;
    nama_department: string;
  };
}[];

export type AccessSubDepartmentProps = {
  sub_department: {
    id: number;
    nama_sub_department: string;
    department_id: number;
  };
}[];

export type AccessProps = {
  view: boolean;
  insert: boolean;
  update: boolean;
  delete: boolean;
};

// Antrian WA (src/libs/WhatsApp.tsx), dimonitor di Config → ANTRIAN WA.
export type StatusAntrianWhatsApp =
  | "MENUNGGU"
  | "MENGIRIM"
  | "TERKIRIM"
  | "GAGAL"
  | "DIBATALKAN";

// Asal nomor WA penerima, supaya nomornya bisa diperbaiki langsung dari menu
// Config → ANTRIAN WA: PEGAWAI = pegawai.telp (mis. pengaju OT),
// APPROVER_OT = approver_overtime.phone untuk role-role itu.
export type SumberNomorWhatsApp =
  | { tipe: "PEGAWAI"; pegawai_id: number }
  | { tipe: "APPROVER_OT"; pegawai_id: number; roles: string[] };

export interface ItemAntrianWhatsAppProps {
  id: number;
  jenis: string;
  penerima: string;
  phone: string;
  // null = nomor tidak bisa diubah dari menu ANTRIAN WA.
  sumber: SumberNomorWhatsApp | null;
  judul: string;
  // Isi pesan dengan uuid link approval / hasil kerja disamarkan.
  pesan: string;
  status: StatusAntrianWhatsApp;
  keterangan: string | null;
  // Epoch ms.
  masuk_at: number;
  jadwal_at: number | null;
  selesai_at: number | null;
}

// Nomor penerima saat ini di sumbernya (form edit nomor menu ANTRIAN WA).
export interface NomorPenerimaWhatsAppProps {
  nama: string;
  sumber_label: string;
  phone: string;
}

export interface AntrianWhatsAppProps {
  aktif: boolean;
  mulai_at: number;
  jeda_min_detik: number;
  jeda_max_detik: number;
  total: {
    terkirim: number;
    gagal: number;
    dibatalkan: number;
  };
  daftar: ItemAntrianWhatsAppProps[];
}

export type ShiftMasterProps = {
  id: number;
  jam_masuk: Date;
  jam_pulang: Date;
  keterangan: string;
  different_day: boolean;
  cond_friday: number;
  department_id: number;
  department: {
    id: number;
    nama_department: string;
  };
};

export type PegawaiProps = {
  number?: number;
  id: number;
  panji_id?: string;
  nama: string;
  nik_ktp: string;
  tmp_lahir?: string;
  tgl_lahir?: Date;
  jk: string;
  agama?: string;
  kebangsaan?: string;
  alamat?: string;
  rt?: string;
  rw?: string;
  kel?: string;
  kec?: string;
  kota?: string;
  telp: string;
  status_nikah: string;
  email?: string;
  position?: string;
  npwp?: string;
  jenis_bank?: string;
  no_rek?: string;
  bpjs_tk?: string;
  bpjs_kes?: string;
  department_id: number;
  department: {
    id: number;
    nama_department: string;
  };
  sub_department_id?: number;
  sub_department?: {
    id: number;
    nama_sub_department: string;
  };
  shift_id?: number;
  shift?: {
    id: number;
    nama_shift: string;
  };
  tgl_join?: Date;
  is_active: boolean;
  is_overtime: boolean;
  user: {
    id: number;
    is_deleted: boolean;
  }[];
};

export type PegawaiCreateProps = {
  id: number;
  department_id: number;
  sub_department_id: number | null;
  panji_id: string;
  nama: string;
  nik_ktp: string | number;
  position: string;
  tmp_lahir: string;
  tgl_lahir: Date | null;
  jk: string;
  agama: string;
  telp: string | number;
  email: string;
  alamat: string;
  rt: string;
  rw: string;
  kel: string;
  kec: string;
  kota: string;
  kebangsaan: string;
  status_nikah: string;
  tgl_join: Date | null;
  npwp: string;
  jenis_bank: string;
  no_rek: string;
  bpjs_tk: string;
  bpjs_kes: string;
  is_active: boolean;
  is_overtime: boolean;
  shift_id: number | null;
};

export type PegawaiShiftProps = {
  id: number;
  nama: string;
  shift_id: number | null;
};

export type AtasanProps = {
  id?: number;
  name?: string;
  username?: string;
  pegawai: {
    id: number;
    nama: string;
  };
};

export type AbsenProps = {
  id: number;
  nama: string;
  absen: {
    id: number;
    tanggal: Date;
    absen_masuk: Date;
    absen_pulang: Date;
    late: number;
  }[];
  izin: {
    jenis_izin: {
      kode: string;
      jenis: string;
      is_jam: boolean;
    };
    jumlah_jam: string;
    jumlah_hari: string;
  }[];
};

export type PengajuanIzinProps = {
  id: number;
  uuid: string;
  tanggal: Date;
  tahun: number;
  bulan: number;
  keterangan: string;
  jumlah_hari: string;
  jumlah_jam: string;
  jenis_izin: {
    kode: string;
    jenis: string;
  };
  pegawai: {
    nama: string;
    sub_department: {
      id: number;
      nama_sub_department: string;
      manager: number | null;
      supervisor: number | null;
    };
  };
  approval: boolean;
};

export type RiwayatIzinProps = {
  number: number;
  id: number;
  uuid: string;
  tanggal: Date;
  tahun: number;
  bulan: number;
  keterangan: string;
  jumlah_hari: string;
  jumlah_jam: string;
  jenis_izin: {
    kode: string;
    jenis: string;
  };
  pegawai: {
    nama: string;
  };
  user_approved: {
    name: string;
  };
  approve_date: Date;
  status: number;
};

export interface PengajuanOvertimeProps {
  id: number;
  uuid: string | null;
  pengajuan_overtime_pegawai: {
    pegawai: {
      id: number;
      nama: string;
    };
  }[];
  sub_department: {
    id: number;
    nama_sub_department: string;
  };
  tanggal: Date;
  jam_from: Date;
  jam_to: Date;
  job_desc: string;
  remark: string;
  // Alur lama (tanpa baris approval): user = manager / supervisor sub department.
  approval: boolean;
  pengajuan_overtime_approval: PengajuanOvertimeApprovalProps[];
}

export interface PengajuanOvertimeApprovalProps {
  id: number;
  // Hanya terisi untuk administrator (kunci link approval tanpa login).
  uuid: string | null;
  urutan: number;
  role: string;
  role_label: string;
  is_final: boolean;
  status: number;
  notified_at: Date | null;
  acted_at: Date | null;
  catatan: string | null;
  // Bypass ADMINISTRATOR: acted_user = admin yang memutuskan.
  is_bypass: boolean;
  acted_user: {
    name: string | null;
  } | null;
  approver_pegawai: {
    nama: string;
  };
}

export interface RiwayatOvertimeProps {
  number: number;
  id: number;
  pengajuan_overtime_pegawai: {
    pegawai: {
      id: number;
      nama: string;
    };
  }[];
  sub_department: {
    id: number;
    nama_sub_department: string;
    manager: number | null;
    supervisor: number | null;
  };
  tanggal: Date;
  jam_from: Date;
  jam_to: Date;
  job_desc: string;
  remark: string;
  status: number;
  user: {
    name: string;
  } | null;
  approve_date: Date;
  approve_via_link: boolean;
  // Kosong untuk pengajuan sebelum alur multi-approver.
  pengajuan_overtime_approval: ApprovalOvertimeStepProps[];
  // Hanya terisi untuk administrator & pengajuan disetujui (link isi hasil kerja).
  uuid: string | null;
  hasil_kerja: string | null;
  hasil_kerja_at: Date | null;
}

export interface ApprovalOvertimeProps {
  department: {
    nama_department: string;
  };
  sub_department: {
    nama_sub_department: string;
  };
  pengajuan_overtime_pegawai: {
    pegawai: {
      id: number;
      nama: string;
    };
  }[];
  tanggal: Date;
  jam_from: Date;
  jam_to: Date;
  job_desc: string | null;
  remark: string | null;
  status: number;
  approve_date: Date | null;
  approve_via_link: boolean;
  user: {
    name: string;
  } | null;
}

// Satu step approval di halaman publik /approval-ot/[uuid] (tanpa uuid:
// link approver lain tidak boleh bocor ke halaman ini).
export interface ApprovalOvertimeStepProps {
  id: number;
  urutan: number;
  role_label: string;
  is_final: boolean;
  status: number;
  catatan: string | null;
  acted_at: Date | null;
  is_bypass: boolean;
  // Nama admin yang bypass; hanya diisi di menu login (bukan halaman publik).
  acted_user?: {
    name: string | null;
  } | null;
  approver_pegawai: {
    nama: string;
  };
}

// Halaman publik /hasil-ot/[uuid]: pengaju isi hasil kerja OT.
export interface HasilOtProps {
  department: {
    nama_department: string;
  };
  sub_department: {
    nama_sub_department: string;
  };
  pengajuan_overtime_pegawai: {
    pegawai: {
      id: number;
      nama: string;
    };
  }[];
  tanggal: Date;
  jam_from: Date;
  jam_to: Date;
  job_desc: string | null;
  remark: string | null;
  status: number;
  hasil_kerja: string | null;
  // Waktu terakhir diisi / diubah.
  hasil_kerja_at: Date | null;
  created_user: {
    name: string;
  } | null;
  // Dihitung di server: tanggal + jam_to + BATAS_UBAH_HASIL_KERJA_JAM.
  batas_ubah: Date | null;
  bisa_diisi: boolean;
}

// Menu Rekap Hasil OT: satu baris per pengajuan OT yang disetujui.
export interface RekapHasilOtProps {
  number: number;
  id: number;
  tanggal: Date;
  jam_from: Date;
  jam_to: Date;
  department: {
    nama_department: string;
  };
  sub_department: {
    nama_sub_department: string;
  };
  pengajuan_overtime_pegawai: {
    pegawai: {
      id: number;
      nama: string;
    };
  }[];
  job_desc: string | null;
  remark: string | null;
  hasil_kerja: string | null;
  hasil_kerja_at: Date | null;
  created_user: {
    name: string | null;
  } | null;
  // Dihitung di server (getBatasIsiHasilKerja / getStatusHasilKerja).
  batas_isi: Date;
  status_hasil: "SUDAH" | "BELUM" | "LEWAT";
}

export interface RekapHasilOtSummaryProps {
  total: number;
  total_pegawai: number;
  sudah: number;
  belum: number;
  lewat: number;
}

export interface ApprovalOtPageProps {
  pengajuan: ApprovalOvertimeProps;
  // Step milik pemegang link ini. null = link lama (pengajuan sebelum multi-approver).
  step: ApprovalOvertimeStepProps | null;
  approvals: ApprovalOvertimeStepProps[];
}

export type AttendanceMonthlyProps = {
  id: number;
  nama: string;
  tanggal: Date;
  hari: number;
  tanggal_libur: Date;
  absen_id: number;
  tanggal_absen: Date;
  absen_masuk: string;
  absen_pulang: string;
  late: number;
  izin: {
    jenis_izin_kode: string;
    jenis_izin: string;
    jumlah_jam: string;
    jumlah_hari: string;
  }[];
  tanggal_ot: Date;
  jam_ot: String;
  total_ot: String;
};

export type OvertimeMonthlyProps = {
  id: number;
  tanggal: Date;
  pegawai: {
    nama: string;
  };
  jam: string;
  total: string;
  is_holiday: boolean;
};

export type AdjustmentProps = {
  id: number;
  jenis: string;
  nominal: number;
  keterangan: string;
  pegawai: {
    id: number;
    nama: string;
  };
  department_id: number;
  bulan: number;
  tahun: number;
};

export type ThrProps = {
  id: number;
  uuid: string;
  bulan: number;
  tahun: number;
  department_id: number;
  pegawai_id: number;
  thr: number;
  pph21: number;
  net_thr: number;
  pegawai: {
    nama: string;
  };
  department: {
    nama_department: string;
  };
};

export type GajiProps = {
  id: number;
  uuid: string;
  tahun: number;
  bulan: number;
  nominal: number;
  pegawai: {
    id: number;
    nama: string;
  };
  department_id: number;
};

export type SlipGajiDataProps = {
  bulan: number;
  tahun: number;
  pegawai: {
    id: number;
    nama: string;
    status_nikah: string;
    position: string;
  };
  department: {
    nama_department: string;
  };
  gaji: {
    id: number;
    bulan: number;
    tahun: number;
    pegawai_id: number;
    tipe: string;
    komponen: string;
    komponen_id: number;
    nominal: string;
    urut: number;
    gaji_pegawai_id: number;
  }[];
  thr: number;
};

export type ReportAttdProps = {
  pegawai_id: number;
  nama: string;
  status_nikah: string;
  department_id: number;
  nama_department: string;
  sub_department_id: number;
  nama_sub_department: string;
  type_gaji: string;
  workdate_count: number;
  attend_count: number;
  attend_weekend_count: number;
  notattend_count: number;
  late_count: number;
  cuti_count: number;
  cuti_s_count: number;
  izin_count: number;
  izin_s_count: number;
  sakit_count: number;
  g1_count: number;
  g2_count: number;
  g3_count: number;
  pm_count: number;
  overtime: number;
  overtime_total: number;
};

// Menu Config → APPROVER OT: satu baris per role (data null = belum diatur).
export type ApproverOvertimeConfigProps = {
  role: string;
  default_label: string;
  // Alur yang memakai role ini, mis. "Project", "Office (FINAL)".
  alur: string[];
  data: {
    role_label: string;
    phone: string;
    pegawai: {
      id: number;
      nama: string;
      is_active: boolean;
    };
    updated_at: Date | null;
    updated_user: {
      name: string | null;
    } | null;
  } | null;
};

export type PegawaiApproverOvertimeProps = {
  id: number;
  nama: string;
  telp: string;
};
