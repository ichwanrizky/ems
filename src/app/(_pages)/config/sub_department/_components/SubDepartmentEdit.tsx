"use client";
import Modal from "@/components/Modal";
import dynamic from "next/dynamic";
import React, { useEffect, useState } from "react";
import { editSubDepartment, getAtasan, getJenisIzin } from "../_libs/action";
import {
  AccessDepartmentProps,
  AtasanProps,
  DepartmentProps,
  SubDepartmentProps,
} from "@/types";
import { KATEGORI_OT_SUB_DEPARTMENT } from "@/libs/AlurOvertime";

const Select = dynamic(() => import("react-select"), { ssr: false });

type Props = {
  isOpen: boolean;
  onClose: () => void;
  departmentData: DepartmentProps[] | [];
  subDepartmentEdit: SubDepartmentProps;
};

export default function SubDepartmentEdit(props: Props) {
  const { isOpen, onClose, departmentData, subDepartmentEdit } = props;
  const [alertModal, setAlertModal] = useState({
    status: false,
    color: "",
    message: "",
    subMessage: "",
  });
  const [atasanData, setAtasanData] = useState([] as AtasanProps[]);
  const [jenisIzinData, setJenisIzinData] = useState(
    [] as {
      kode: string;
      jenis: string;
    }[]
  );

  const [isLoadingSubmit, setIsLoadingSubmit] = useState(false);
  const [isLoadingPage, setIsLoadingPage] = useState(true);
  const [formData, setFormData] = useState({
    id: subDepartmentEdit.id || (null as number | null),
    department: subDepartmentEdit.department?.id || (null as number | null),
    nama_sub_department: subDepartmentEdit.nama_sub_department || "",
    leader: subDepartmentEdit.leader_user?.id || (null as number | null),
    supervisor:
      subDepartmentEdit.supervisor_user?.id || (null as number | null),
    manager: subDepartmentEdit.manager_user?.id || (null as number | null),
    director: subDepartmentEdit.director_user?.id || (null as number | null),
    kategori_ot: subDepartmentEdit.kategori_ot || (null as string | null),
    akses_izin:
      subDepartmentEdit.akses_izin?.map((e) => ({
        value: e.jenis_izin.kode,
        label: e.jenis_izin.jenis,
      })) || ([] as { value: string; label: string }[]),
  });

  useEffect(() => {
    fetchData();
  }, []);

  if (!isOpen) return null;

  const fetchData = async () => {
    setIsLoadingPage(true);
    try {
      const result = await getAtasan();
      const result2 = await getJenisIzin(formData.department);
      if (result.status && result2.status) {
        setAtasanData(result.data as AtasanProps[]);
        setJenisIzinData(
          result2.data as [] as {
            kode: string;
            jenis: string;
          }[]
        );
      } else {
        setAlertModal({
          status: true,
          color: "danger",
          message: "Failed",
          subMessage: !result.status ? result.message : result2.message,
        });
      }
    } catch (error) {
      setAlertModal({
        status: true,
        color: "danger",
        message: "Error",
        subMessage: "Something went wrong, please refresh and try again",
      });
    } finally {
      setIsLoadingPage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (confirm("Submit this data?")) {
      setIsLoadingSubmit(true);
      try {
        const result = await editSubDepartment(formData as any);
        if (result.status) {
          setAlertModal({
            status: true,
            color: "success",
            message: "Success",
            subMessage: result.message,
          });
          setTimeout(() => {
            onClose();
          }, 1000);
        } else {
          setAlertModal({
            status: true,
            color: "danger",
            message: "Failed",
            subMessage: result.message,
          });

          setIsLoadingSubmit(false);
        }
      } catch (error) {
        setAlertModal({
          status: true,
          color: "danger",
          message: "Error",
          subMessage: "Something went wrong, please refresh and try again",
        });
        setIsLoadingSubmit(false);
      }
    }

    return;
  };

  if (isLoadingPage) {
    return (
      <Modal
        modalTitle="EDIT DATA"
        onClose={onClose}
        alert={alertModal}
        isLoadingModal={false}
        isLoadingSubmit={isLoadingSubmit}
        onSubmit={handleSubmit}
      >
        <div className="d-flex justify-content-center">
          <span
            className="spinner-border spinner-border-sm me-2"
            role="status"
            aria-hidden="true"
          ></span>
          LOADING ...
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      modalTitle="EDIT DATA"
      onClose={onClose}
      alert={alertModal}
      isLoadingModal={false}
      isLoadingSubmit={isLoadingSubmit}
      onSubmit={handleSubmit}
    >
      <div className="form-group mb-3">
        <label htmlFor="department" className="form-label">
          SECTION
        </label>
        <select
          id="department"
          className="form-select"
          required
          value={formData.department || ""}
          onChange={(e) => {
            const departmentId = e.target.value ? Number(e.target.value) : null;
            setFormData({
              ...formData,
              department: departmentId,
              akses_izin: [],
            });
            getJenisIzin(departmentId).then((result) => {
              if (result.status) {
                setJenisIzinData(
                  result.data as [] as {
                    kode: string;
                    jenis: string;
                  }[]
                );
              }
            });
          }}
        >
          <option value="">--SELECT--</option>
          {departmentData?.map((item, index) => (
            <option value={item.id} key={index}>
              {item.nama_department?.toUpperCase()}
            </option>
          ))}
        </select>
      </div>

      <div className="form-group mb-3">
        <label htmlFor="department" className="form-label">
          NAMA DEPT.
        </label>
        <input
          type="text"
          id="sub_department"
          className="form-control text-uppercase"
          required
          value={formData.nama_sub_department}
          onChange={(e) =>
            setFormData({ ...formData, nama_sub_department: e.target.value })
          }
        />
      </div>

      <div className="form-group mb-3">
        <label htmlFor="leader" className="form-label">
          LEADER
        </label>
        <Select
          instanceId={"leader"}
          placeholder="Select Leader"
          styles={{
            option: (styles) => ({ ...styles, color: "black" }),
          }}
          options={atasanData?.map((e) => ({
            value: e.id,
            label: e.name?.toUpperCase(),
          }))}
          onChange={(e: any) => {
            setFormData({
              ...formData,
              leader: e ? e.value : null,
            });
          }}
          value={
            formData.leader
              ? atasanData
                  ?.map((e) => ({
                    value: e.id,
                    label: e.name?.toUpperCase(),
                  }))
                  .find((option) => option.value === formData.leader)
              : null
          }
          isClearable
        />
      </div>

      <div className="form-group mb-3">
        <label htmlFor="supervisor" className="form-label">
          SUPERVISOR
        </label>
        <Select
          instanceId={"supervisor"}
          placeholder="Select Supervisor"
          styles={{
            option: (styles) => ({ ...styles, color: "black" }),
          }}
          options={atasanData?.map((e) => ({
            value: e.id,
            label: e.name?.toUpperCase(),
          }))}
          onChange={(e: any) => {
            setFormData({
              ...formData,
              supervisor: e ? e.value : null,
            });
          }}
          value={
            formData.supervisor
              ? atasanData
                  ?.map((e) => ({
                    value: e.id,
                    label: e.name?.toUpperCase(),
                  }))
                  .find((option) => option.value === formData.supervisor)
              : null
          }
          isClearable
        />
      </div>

      <div className="form-group mb-3">
        <label htmlFor="manager" className="form-label">
          MANAGER
        </label>
        <Select
          instanceId={"manager"}
          placeholder="Select Manager"
          styles={{
            option: (styles) => ({ ...styles, color: "black" }),
          }}
          options={atasanData?.map((e) => ({
            value: e.id,
            label: e.name?.toUpperCase(),
          }))}
          onChange={(e: any) => {
            setFormData({
              ...formData,
              manager: e ? e.value : null,
            });
          }}
          value={
            formData.manager
              ? atasanData
                  ?.map((e) => ({
                    value: e.id,
                    label: e.name?.toUpperCase(),
                  }))
                  .find((option) => option.value === formData.manager)
              : null
          }
          isClearable
        />
      </div>

      <div className="form-group mb-3">
        <label htmlFor="director" className="form-label">
          DIREKTUR
        </label>
        <Select
          instanceId={"director"}
          placeholder="Select Direktur"
          styles={{
            option: (styles) => ({ ...styles, color: "black" }),
          }}
          options={atasanData?.map((e) => ({
            value: e.id,
            label: e.name?.toUpperCase(),
          }))}
          onChange={(e: any) => {
            setFormData({
              ...formData,
              director: e ? e.value : null,
            });
          }}
          value={
            formData.director
              ? atasanData
                  ?.map((e) => ({
                    value: e.id,
                    label: e.name?.toUpperCase(),
                  }))
                  .find((option) => option.value === formData.director)
              : null
          }
          isClearable
        />
      </div>

      <div className="form-group mb-3">
        <label htmlFor="kategori_ot" className="form-label">
          KATEGORI OT
        </label>
        <select
          id="kategori_ot"
          className="form-select"
          value={formData.kategori_ot || ""}
          onChange={(e) =>
            setFormData({ ...formData, kategori_ot: e.target.value || null })
          }
        >
          <option value="">--TIDAK BISA PENGAJUAN OT--</option>
          {KATEGORI_OT_SUB_DEPARTMENT.map((item) => (
            <option value={item.value} key={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </div>

      <div className="form-group mb-3">
        <label htmlFor="akses_izin" className="form-label">
          AKSES IZIN
        </label>
        <Select
          instanceId={"akses_izin"}
          placeholder="Select Akses Izin"
          styles={{
            option: (styles) => ({ ...styles, color: "black" }),
          }}
          options={jenisIzinData?.map((e) => ({
            value: e.kode?.toUpperCase(),
            label: e.jenis?.toUpperCase(),
          }))}
          isDisabled={!formData.department}
          isMulti
          onChange={(e: any) => {
            setFormData({
              ...formData,
              akses_izin: e,
            });
          }}
          value={formData.akses_izin}
          isClearable
          closeMenuOnSelect={false}
        />
        <div className="form-check mt-2">
          <input
            id="check_all_akses_izin"
            type="checkbox"
            className="form-check-input"
            disabled={!formData.department}
            checked={
              jenisIzinData.length > 0 &&
              formData.akses_izin.length === jenisIzinData.length
            }
            onChange={(e) =>
              setFormData({
                ...formData,
                akses_izin: e.target.checked
                  ? jenisIzinData?.map((item) => ({
                      value: item.kode?.toUpperCase(),
                      label: item.jenis?.toUpperCase(),
                    }))
                  : [],
              })
            }
          />
          <label htmlFor="check_all_akses_izin" className="form-check-label">
            PILIH SEMUA
          </label>
        </div>
      </div>
    </Modal>
  );
}
