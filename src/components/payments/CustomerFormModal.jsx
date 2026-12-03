import React, { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { toast } from "react-hot-toast";
import BASE_URL from "../../api/config";
import Modal from "../Modal";
import { money, splitPlan, todayISO } from "./paymentUtils";

const input =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:bg-gray-100 disabled:text-gray-500";

function Field({ label, required, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-gray-700">
        {label} {required && <span className="text-red-500">*</span>}
      </span>
      {children}
      {hint && <span className="mt-1 block text-xs text-gray-500">{hint}</span>}
    </label>
  );
}

const blank = () => ({
  customerName: "",
  phone: "",
  email: "",
  address: "",
  productId: null,
  productName: "",
  productImage: "",
  price: "",
  type: "MONTHLY",
  months: 12,
  startMonth: todayISO().slice(0, 7),
  dueDay: 1,
  deliveryIncluded: false,
  deliveryFee: "",
  note: "",
});

const fromPlan = (p) => ({
  customerName: p.customerName,
  phone: p.phone,
  email: p.email || "",
  address: p.address || "",
  productId: p.productId,
  productName: p.productName,
  productImage: p.productImage || "",
  price: String(p.price),
  type: p.type,
  months: p.months ?? 12,
  startMonth: p.startMonth ?? todayISO().slice(0, 7),
  dueDay: p.dueDay ?? 1,
  deliveryIncluded: p.deliveryIncluded,
  deliveryFee: p.deliveryIncluded ? String(p.deliveryFee) : "",
  note: p.note || "",
});

const priceOf = (p) => p.variants?.[0]?.price ?? p.price;
const MAX_SHOWN = 100;

/** A window with every website product and a search box. Pick one, or type an item that isn't on the website. */
function ProductPickerModal({ open, products, loading, failed, onPick, onCustom, onClose }) {
  const [q, setQ] = useState("");
  const [custom, setCustom] = useState("");

  useEffect(() => {
    if (open) {
      setQ("");
      setCustom("");
    }
  }, [open]);

  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? products.filter((p) => [p.name, p.category, p.sku, p.productCode].some((v) => v?.toLowerCase().includes(s))) : products;
  }, [products, q]);

  return (
    <Modal isOpen={open} onClose={onClose} title="Choose a product" maxWidth="max-w-xl">
      <div className="space-y-3">
        <input className={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or category…" autoFocus />

        <div className="max-h-[50vh] overflow-y-auto rounded-lg border border-gray-200">
          {loading ? (
            <p className="p-6 text-center text-sm text-gray-500">Loading products…</p>
          ) : failed ? (
            <p className="p-6 text-center text-sm text-red-600">Couldn't load the products. You can still type the item below.</p>
          ) : matches.length === 0 ? (
            <p className="p-6 text-center text-sm text-gray-500">No product matches "{q}".</p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {matches.slice(0, MAX_SHOWN).map((p) => (
                <li key={p._id}>
                  <button type="button" onClick={() => onPick(p)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-blue-50">
                    {p.images?.[0] ? (
                      <img src={p.images[0]} alt="" className="h-12 w-12 shrink-0 rounded-md bg-gray-50 object-contain" loading="lazy" />
                    ) : (
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-gray-100 text-lg">🛒</span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-gray-900">{p.name}</span>
                      <span className="block truncate text-xs text-gray-500">{p.category}</span>
                    </span>
                    <span className="shrink-0 text-sm font-semibold text-gray-800">{money(priceOf(p))}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {!loading && matches.length > MAX_SHOWN && <p className="text-xs text-gray-500">Showing the first {MAX_SHOWN} of {matches.length}. Type to narrow the list.</p>}
        {!loading && !failed && <p className="text-xs text-gray-400">{products.length} products</p>}

        <div className="border-t border-gray-100 pt-3">
          <p className="mb-1 text-sm font-medium text-gray-700">Item not on the website?</p>
          <div className="flex gap-2">
            <input className={input} value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Type what was sold" maxLength={150} />
            <button
              type="button"
              disabled={!custom.trim()}
              onClick={() => onCustom(custom.trim())}
              className="shrink-0 rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Use this
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** Add a customer and their plan, or edit one (the plan itself is locked once a payment is recorded). */
export default function CustomerFormModal({ open, plan, request, onClose, onSaved }) {
  const editing = !!plan;
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [products, setProducts] = useState([]);
  const [productsState, setProductsState] = useState("idle"); // idle | loading | ready | failed
  const locked = editing && plan.paid > 0;

  useEffect(() => {
    if (open) {
      setForm(plan ? fromPlan(plan) : blank());
      setError("");
      setPickerOpen(false);
    }
  }, [open, plan]);

  // The product list is fetched the first time the picker opens, then kept.
  useEffect(() => {
    if (!pickerOpen || productsState !== "idle") return;
    setProductsState("loading");
    axios
      .get(`${BASE_URL}/products?limit=1000`)
      .then((res) => {
        const list = res.data.products || res.data;
        setProducts(Array.isArray(list) ? list : []);
        setProductsState("ready");
      })
      .catch(() => setProductsState("failed"));
  }, [pickerOpen, productsState]);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  const price = Number(form.price) || 0;
  const fee = form.deliveryIncluded ? Number(form.deliveryFee) || 0 : 0;
  const total = price + fee;
  const split = form.type === "MONTHLY" ? splitPlan(total, Number(form.months)) : null;
  const addressNeeded = form.type === "DELIVERY" || form.deliveryIncluded;

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const body = {
        customerName: form.customerName,
        phone: form.phone,
        email: form.email,
        address: form.address,
        productId: form.productId || null,
        productName: form.productName,
        price: Number(form.price),
        type: form.type,
        deliveryIncluded: form.deliveryIncluded,
        deliveryFee: form.deliveryIncluded ? Number(form.deliveryFee || 0) : 0,
        note: form.note,
        ...(form.type === "MONTHLY" ? { months: Number(form.months), startMonth: form.startMonth, dueDay: Number(form.dueDay) } : {}),
      };
      const res = editing ? await request("PUT", `/${plan.id}`, body) : await request("POST", "", body);
      toast.success(editing ? "Customer updated" : "Customer added");
      onSaved(res.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const linked = !!form.productId;

  return (
    <>
      <Modal isOpen={open} onClose={onClose} title={editing ? "Edit customer" : "Add new payment customer"} maxWidth="max-w-2xl">
        <form onSubmit={submit} className="space-y-4">
          {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Customer name" required>
              <input className={input} value={form.customerName} onChange={set("customerName")} maxLength={100} autoFocus />
            </Field>
            <Field label="Mobile number" required>
              <input className={input} type="tel" value={form.phone} onChange={set("phone")} maxLength={30} placeholder="+356 …" />
            </Field>
            <Field label="Email address">
              <input className={input} type="email" value={form.email} onChange={set("email")} maxLength={120} />
            </Field>
            <Field label="Delivery address" required={addressNeeded}>
              <input className={input} value={form.address} onChange={set("address")} maxLength={300} />
            </Field>
          </div>

          {/* Product: a button that opens the product window */}
          <div>
            <span className="mb-1 block text-sm font-medium text-gray-700">
              Product <span className="text-red-500">*</span>
            </span>
            <button
              type="button"
              disabled={locked}
              onClick={() => setPickerOpen(true)}
              className="flex w-full items-center gap-3 rounded-lg border border-gray-300 bg-white px-3 py-2 text-left text-sm hover:border-blue-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed disabled:bg-gray-100"
            >
              {form.productName ? (
                <>
                  {form.productImage ? (
                    <img src={form.productImage} alt="" className="h-10 w-10 shrink-0 rounded-md bg-gray-50 object-contain" />
                  ) : (
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-gray-100">🛒</span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-gray-900">{form.productName}</span>
                    <span className="block text-xs text-gray-500">{linked ? "Website product" : "Typed item (not on the website)"}</span>
                  </span>
                  {!locked && <span className="shrink-0 text-sm font-semibold text-blue-600">Change</span>}
                </>
              ) : (
                <>
                  <span className="text-lg" aria-hidden="true">
                    🔍
                  </span>
                  <span className="flex-1 text-gray-500">Choose a product…</span>
                </>
              )}
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Price (€)" required hint={linked ? "Filled in from the product. You can change it." : undefined}>
              <input className={input} type="number" min="0.01" step="0.01" value={form.price} onChange={set("price")} disabled={locked} />
            </Field>
            <Field label="Payment type" required>
              <div className="flex flex-wrap gap-x-4 gap-y-1 rounded-lg border border-gray-300 px-3 py-2 text-sm">
                {[
                  ["MONTHLY", "Monthly payments"],
                  ["DELIVERY", "Delivery payment"],
                ].map(([v, label]) => (
                  <label key={v} className="flex items-center gap-2">
                    <input type="radio" name="type" value={v} checked={form.type === v} onChange={set("type")} disabled={locked} />
                    {label}
                  </label>
                ))}
              </div>
            </Field>
          </div>

          {form.type === "MONTHLY" && (
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Number of months" required>
                <input className={input} type="number" min="1" max="60" step="1" value={form.months} onChange={set("months")} disabled={locked} />
              </Field>
              <Field label="First month" required>
                <input className={input} type="month" value={form.startMonth} onChange={set("startMonth")} disabled={locked} />
              </Field>
              <Field label="Due on day" required hint="In shorter months, the last day">
                <select className={input} value={form.dueDay} onChange={set("dueDay")} disabled={locked}>
                  {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          )}

          <div className="grid items-end gap-4 sm:grid-cols-2">
            <label className="flex items-center gap-2 pb-2 text-sm font-medium text-gray-700">
              <input type="checkbox" checked={form.deliveryIncluded} onChange={set("deliveryIncluded")} disabled={locked} />
              Include delivery
            </label>
            {form.deliveryIncluded && (
              <Field label="Delivery fee (€)" required>
                <input className={input} type="number" min="0" step="0.01" value={form.deliveryFee} onChange={set("deliveryFee")} disabled={locked} />
              </Field>
            )}
          </div>

          <Field label="Note">
            <input className={input} value={form.note} onChange={set("note")} maxLength={500} placeholder="Optional" />
          </Field>

          {total > 0 && (
            <div className="rounded-lg bg-blue-50 px-4 py-3 text-sm text-blue-900">
              <p>
                Customer owes <strong>{money(total)}</strong>
                {fee > 0 && <span className="text-blue-700"> ({money(price)} + {money(fee)} delivery)</span>}
              </p>
              {split && (
                <p className="mt-0.5">
                  {form.months} × <strong>{money(split.each)}</strong>
                  {split.last !== split.each && <span className="text-blue-700"> (last month {money(split.last)})</span>}
                </p>
              )}
            </div>
          )}
          {locked && <p className="text-xs text-amber-700">The product, price and plan can't change after a payment is recorded. Cancel the payments first, or change only the contact details.</p>}

          <div className="flex justify-end gap-3 border-t border-gray-100 pt-4">
            <button type="button" onClick={onClose} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
              {saving ? "Saving…" : editing ? "Save changes" : "Create customer & plan"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Beside the form (not inside it) so it opens on top and keeps what was typed */}
      <ProductPickerModal
        open={open && pickerOpen}
        products={products}
        loading={productsState === "idle" || productsState === "loading"}
        failed={productsState === "failed"}
        onClose={() => setPickerOpen(false)}
        onPick={(p) => {
          setForm((f) => ({ ...f, productId: p._id, productName: p.name, productImage: p.images?.[0] || "", price: String(priceOf(p) ?? "") }));
          setPickerOpen(false);
        }}
        onCustom={(name) => {
          setForm((f) => ({ ...f, productId: null, productName: name, productImage: "" }));
          setPickerOpen(false);
        }}
      />
    </>
  );
}
