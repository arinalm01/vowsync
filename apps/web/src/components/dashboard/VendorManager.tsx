"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";

export interface VendorRow {
  id: string;
  role: string;
  vendor_name: string;
  instagram_handle: string | null;
  tiktok_handle: string | null;
}

export function VendorManager({
  projectId,
  vendors,
  onChange,
}: {
  projectId: string;
  vendors: VendorRow[];
  onChange: () => void;
}) {
  const [role, setRole] = useState("MUA");
  const [vendorName, setVendorName] = useState("");
  const [instagramHandle, setInstagramHandle] = useState("");
  const [tiktokHandle, setTiktokHandle] = useState("");

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!vendorName.trim()) return;
    const res = await fetch(`/api/projects/${projectId}/vendors`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role, vendorName, instagramHandle, tiktokHandle }),
    });
    if (res.ok) {
      setVendorName("");
      setInstagramHandle("");
      setTiktokHandle("");
      onChange();
    }
  }

  async function handleDelete(vendorId: string) {
    const res = await fetch(
      `/api/projects/${projectId}/vendors?vendorId=${encodeURIComponent(vendorId)}`,
      { method: "DELETE" }
    );
    if (res.ok) onChange();
  }

  return (
    <section className="rounded-lg border border-[#E5DFD6] bg-white p-5">
      <h2 className="text-base font-semibold">Vendor Auto-Credit Roster</h2>
      <p className="mt-1 text-xs text-[#5C574F]">
        Automatically appended when couples copy captions in Ready-to-Post.
      </p>

      <form onSubmit={handleAdd} className="mt-4 grid gap-2 sm:grid-cols-5">
        <input
          type="text"
          required
          value={role}
          onChange={(e) => setRole(e.target.value)}
          placeholder="Role (MUA, Venue)"
          className="rounded-md border border-[#D4CCC0] px-3 py-2 text-sm"
        />
        <input
          type="text"
          required
          value={vendorName}
          onChange={(e) => setVendorName(e.target.value)}
          placeholder="Vendor Name"
          className="rounded-md border border-[#D4CCC0] px-3 py-2 text-sm"
        />
        <input
          type="text"
          value={instagramHandle}
          onChange={(e) => setInstagramHandle(e.target.value)}
          placeholder="@instagram"
          className="rounded-md border border-[#D4CCC0] px-3 py-2 text-sm"
        />
        <input
          type="text"
          value={tiktokHandle}
          onChange={(e) => setTiktokHandle(e.target.value)}
          placeholder="@tiktok"
          className="rounded-md border border-[#D4CCC0] px-3 py-2 text-sm"
        />
        <button
          type="submit"
          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-md bg-[#171614] px-3 text-xs font-semibold text-white"
        >
          <Plus className="h-3.5 w-3.5" />
          Add
        </button>
      </form>

      <ul className="mt-4 divide-y divide-[#EFECE6]">
        {vendors.map((v) => (
          <li key={v.id} className="flex items-center justify-between py-2.5 text-sm">
            <div>
              <span className="font-semibold text-[#8C643B]">{v.role}</span>{" "}
              <span className="font-medium">{v.vendor_name}</span>
              <span className="ml-2 text-xs text-[#6B645B]">
                {[v.instagram_handle, v.tiktok_handle].filter(Boolean).join(" · ")}
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleDelete(v.id)}
              aria-label={`Delete ${v.vendor_name}`}
              className="rounded-md p-2 text-[#7D756A] hover:bg-[#F5F2ED] hover:text-[#B3261E]"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </li>
        ))}
        {vendors.length === 0 && (
          <li className="py-3 text-xs text-[#7D756A]">No vendors added yet.</li>
        )}
      </ul>
    </section>
  );
}
