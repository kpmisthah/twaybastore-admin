import React, { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import { toast } from "react-hot-toast";
import * as XLSX from "xlsx";
import BASE_URL from "../api/config";
import { useAuth } from "../auth/AuthProvider";
import CustomerDetail from "../components/payments/CustomerDetail";
import CustomerFormModal from "../components/payments/CustomerFormModal";
import Modal from "../components/Modal";
import { STATUS, money } from "../components/payments/paymentUtils";

// Payments — customers paying for an item in monthly instalments, or on delivery.
// Colours: green = paid everything, yellow = paid some, red = paid nothing. Red customers come first.

const PAGE = 25; // customers shown at a time

const TABS = [
  { key: "MONTHLY", label: "Monthly Payments" },
  { key: "DELIVERY", label: "Delivery Payments" },
  { key: "ALL", label: "All Payments" },
];

function Card({ label, value, tone, active, onClick, children }) {
  const tones = {
    blue: "bg-blue-50 text-blue-600",
    green: "bg-green-50 text-green-600",
    amber: "bg-amber-50 text-amber-600",
    red: "bg-red-50 text-red-600",
    gray: "bg-gray-100 text-gray-600",
  };
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={`rounded-xl border bg-white p-4 text-left shadow-sm transition ${onClick ? "hover:shadow-md" : ""} ${active ? "border-blue-500 ring-2 ring-blue-100" : "border-gray-200"}`}
    >
      <p className={`mb-2 inline-block rounded-md px-2 py-0.5 text-xs font-semibold ${tones[tone]}`}>{label}</p>
      <p className="text-2xl font-bold text-gray-900">{value}</p>
      {children}
    </Tag>
  );
}

export default function CustomerPayments() {
  const { token, logout } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState("MONTHLY");
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [total, setTotal] = useState(0); // customers matching the search / chip (not just those on screen)
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [showDetail, setShowDetail] = useState(false); // phones: list or detail, one at a time
  const [form, setForm] = useState(null); // null | "new" | the customer being edited
  const [deleting, setDeleting] = useState(false);

  // Every call carries the admin login. If it has ended, go back to the login page.
  const request = useCallback(
    async (method, path, body) => {
      try {
        const { data } = await axios({ method, url: `${BASE_URL}/admin/customer-payments${path}`, data: body, headers: { Authorization: `Bearer ${token}` } });
        return data;
      } catch (err) {
        if (err.response?.status === 401) {
          toast.error("Your login has ended. Please log in again.");
          logout();
          navigate("/login", { replace: true });
        }
        throw new Error(err.response?.data?.message || err.message || "Something went wrong");
      }
    },
    [token, logout, navigate]
  );

  // The search waits until typing pauses, so we don't ask the server on every key press.
  useEffect(() => {
    const t = setTimeout(() => setSearchTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const queryString = useCallback(
    (extra = {}) => {
      const p = new URLSearchParams();
      if (tab !== "ALL") p.set("type", tab);
      if (statusFilter !== "ALL") p.set("status", statusFilter);
      if (searchTerm) p.set("q", searchTerm);
      Object.entries(extra).forEach(([k, v]) => p.set(k, v));
      const s = p.toString();
      return s ? `?${s}` : "";
    },
    [tab, statusFilter, searchTerm]
  );

  // Loads the first page (or, after a change, as many as are already on screen so the list doesn't jump).
  const loadList = useCallback(
    async (keep = 0) => {
      try {
        const res = await request("GET", queryString({ limit: Math.min(100, Math.max(PAGE, keep)) }));
        setItems(res.data);
        setSummary(res.summary);
        setTotal(res.total);
        setHasMore(res.hasMore);
        setLoadError("");
        return res.data;
      } catch (err) {
        setLoadError(err.message);
        return [];
      } finally {
        setLoading(false);
      }
    },
    [request, queryString]
  );

  async function loadMore() {
    setLoadingMore(true);
    try {
      const res = await request("GET", queryString({ limit: PAGE, offset: items.length }));
      setItems((cur) => [...cur, ...res.data.filter((n) => !cur.some((c) => c.id === n.id))]);
      setTotal(res.total);
      setHasMore(res.hasMore);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    setLoading(true);
    loadList().then((list) => {
      // Open the customer who needs attention first (the list is red-first), on a computer.
      setSelectedId((cur) => (cur && list.some((i) => i.id === cur) ? cur : list[0]?.id ?? null));
    });
  }, [loadList]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let live = true;
    request("GET", `/${selectedId}`)
      .then((res) => live && setDetail(res.data))
      .catch((err) => live && toast.error(err.message));
    return () => {
      live = false;
    };
  }, [selectedId, request]);

  /** After any change: show the new details and refresh the list and the cards. */
  const changed = (next) => {
    setDetail(next);
    setSelectedId(next.id);
    loadList(items.length);
  };

  async function removeCustomer() {
    try {
      await request("DELETE", `/${detail.id}`);
      toast.success("Customer deleted");
      setDeleting(false);
      setSelectedId(null);
      setShowDetail(false);
      const list = await loadList(items.length);
      setSelectedId(list[0]?.id ?? null);
    } catch (err) {
      toast.error(err.message);
      setDeleting(false);
    }
  }

  async function exportExcel() {
    let everyone;
    try {
      // The list on screen is only one page, so ask for everyone on this tab.
      const p = new URLSearchParams({ all: "1" });
      if (tab !== "ALL") p.set("type", tab);
      everyone = (await request("GET", `?${p}`)).data;
    } catch (err) {
      toast.error(err.message);
      return;
    }
    const rows = everyone.map((i) => ({
      Customer: i.customerName,
      Phone: i.phone,
      Email: i.email,
      Address: i.address,
      Product: i.productName,
      Type: i.type === "MONTHLY" ? "Monthly" : "Delivery",
      "Total owed (€)": i.total,
      "Paid (€)": i.paid,
      "Outstanding (€)": i.outstanding,
      "Overdue (€)": i.overdue,
      Status: STATUS[i.status].label,
      "Next payment": i.nextDue ? `${i.nextDue.label} (${money(i.nextDue.remaining)})` : "",
    }));
    const sheet = XLSX.utils.json_to_sheet(rows);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Payments");
    XLSX.writeFile(book, `customer-payments-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  const chip = (key, label) => (
    <button
      key={key}
      type="button"
      onClick={() => setStatusFilter(key)}
      className={`rounded-full px-3 py-1 text-xs font-semibold transition ${statusFilter === key ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"}`}
    >
      {label}
    </button>
  );

  return (
    <div className="mx-auto max-w-[1500px]">
      {/* Title + buttons */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Payments</h1>
          <p className="text-sm text-gray-500">Customers paying in instalments or on delivery.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={exportExcel} disabled={!items.length} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
            ⬇ Export
          </button>
          <button onClick={() => setForm("new")} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700">
            + Add new customer
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-4 flex gap-2 overflow-x-auto">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => {
              setTab(t.key);
              setStatusFilter("ALL");
              setShowDetail(false);
            }}
            className={`shrink-0 rounded-lg px-4 py-2 text-sm font-semibold transition ${tab === t.key ? "bg-blue-600 text-white shadow" : "bg-white text-gray-600 hover:bg-gray-100"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loadError && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{loadError}</div>}

      {/* Cards */}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Card label="Total customers" value={summary?.count ?? "–"} tone="blue" active={statusFilter === "ALL"} onClick={() => setStatusFilter("ALL")} />
        <Card label="Paid (full)" value={summary?.paid ?? "–"} tone="green" active={statusFilter === "PAID"} onClick={() => setStatusFilter(statusFilter === "PAID" ? "ALL" : "PAID")} />
        <Card label="Partial payment" value={summary?.partial ?? "–"} tone="amber" active={statusFilter === "PARTIAL"} onClick={() => setStatusFilter(statusFilter === "PARTIAL" ? "ALL" : "PARTIAL")} />
        <Card label="Not paid" value={summary?.notPaid ?? "–"} tone="red" active={statusFilter === "NOT_PAID"} onClick={() => setStatusFilter(statusFilter === "NOT_PAID" ? "ALL" : "NOT_PAID")} />
        <div className="col-span-2 lg:col-span-1">
          <Card label="Total outstanding" value={summary ? money(summary.outstanding) : "–"} tone="gray">
            {summary?.overdue > 0 && <p className="mt-1 text-xs font-semibold text-red-600">{money(summary.overdue)} overdue</p>}
          </Card>
        </div>
      </div>

      {/* List + detail */}
      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside className={`${showDetail ? "hidden lg:block" : ""}`}>
          <div className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm lg:sticky lg:top-20">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer, phone, product…"
              className="mb-2 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
            <div className="mb-2 flex flex-wrap gap-1.5">
              {chip("ALL", "All")}
              {chip("NOT_PAID", "🔴 Not paid")}
              {chip("PARTIAL", "🟡 Partial")}
              {chip("PAID", "🟢 Paid")}
            </div>
            {loading ? (
              <p className="py-8 text-center text-sm text-gray-500">Loading…</p>
            ) : items.length === 0 ? (
              <p className="py-8 text-center text-sm text-gray-500">{!searchTerm && statusFilter === "ALL" ? "No customers yet. Add the first one." : "No customers match."}</p>
            ) : (
              <ul className="max-h-[60vh] space-y-1 overflow-y-auto pr-1 lg:max-h-[calc(100vh-18rem)]">
                {items.map((i) => {
                  const st = STATUS[i.status];
                  const active = i.id === selectedId;
                  return (
                    <li key={i.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(i.id);
                          setShowDetail(true);
                        }}
                        className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition ${active ? "border-blue-500 bg-blue-50" : "border-transparent hover:bg-gray-50"}`}
                      >
                        <span className={`h-3 w-3 shrink-0 rounded-full ${st.dot}`} title={st.label} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-gray-900">{i.customerName}</span>
                          <span className="block truncate text-xs text-gray-500">{i.productName}</span>
                        </span>
                        <span className="shrink-0 text-right text-xs">
                          {i.overdue > 0 ? <span className="font-semibold text-red-600">{money(i.overdue)} overdue</span> : <span className="text-gray-500">{i.outstanding > 0 ? `${money(i.outstanding)} left` : "Paid"}</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
                {hasMore && (
                  <li className="pt-1">
                    <button type="button" onClick={loadMore} disabled={loadingMore} className="w-full rounded-lg border border-gray-300 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60">
                      {loadingMore ? "Loading…" : "Load more"}
                    </button>
                  </li>
                )}
              </ul>
            )}
            {!loading && items.length > 0 && (
              <p className="mt-2 text-center text-xs text-gray-500">
                Showing {items.length} of {total}
              </p>
            )}
          </div>
        </aside>

        <section className={`${showDetail ? "" : "hidden lg:block"} min-w-0`}>
          <button type="button" onClick={() => setShowDetail(false)} className="mb-3 text-sm font-medium text-blue-600 lg:hidden">
            ← All customers
          </button>
          {detail && detail.id === selectedId ? (
            <CustomerDetail detail={detail} request={request} onChanged={changed} onEdit={() => setForm(detail)} onDelete={() => setDeleting(true)} />
          ) : (
            <div className="rounded-xl border border-dashed border-gray-300 bg-white p-12 text-center text-sm text-gray-500">
              {selectedId ? "Loading…" : "Pick a customer to see their payments."}
            </div>
          )}
        </section>
      </div>

      <CustomerFormModal
        open={form !== null}
        plan={form && form !== "new" ? form : null}
        request={request}
        onClose={() => setForm(null)}
        onSaved={(next) => {
          setForm(null);
          setShowDetail(true);
          changed(next);
        }}
      />

      <Modal
        isOpen={deleting}
        onClose={() => setDeleting(false)}
        title="Delete this customer?"
        footer={
          <>
            <button onClick={() => setDeleting(false)} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
              Keep
            </button>
            <button onClick={removeCustomer} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700">
              Delete
            </button>
          </>
        }
      >
        <p className="text-sm text-gray-700">
          <strong>{detail?.customerName}</strong> has no payments recorded, so they can be removed. This can't be undone.
        </p>
      </Modal>
    </div>
  );
}
