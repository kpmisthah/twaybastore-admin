import React, { useState } from "react";
import { toast } from "react-hot-toast";
import Modal from "../Modal";
import { METHODS, ROW_STATUS, STATUS, fmtDate, methodLabel, money, todayISO } from "./paymentUtils";

const input =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100";

/** 1 → "1st", 2 → "2nd", 11 → "11th", 22 → "22nd" */
const ordinal = (n) => {
  const r = n % 100;
  if (r >= 11 && r <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
};

const cents = (v) => Math.round((Number(v) || 0) * 100);

/** Where a payment would go: the oldest months that aren't fully paid, in order (same rule as the server). */
function whereItGoes(schedule, amount) {
  let left = cents(amount);
  const parts = [];
  for (const r of schedule) {
    const room = cents(r.remaining);
    if (room <= 0) continue;
    if (left <= 0) break;
    const put = Math.min(room, left);
    parts.push({ label: r.label, put: put / 100, full: put >= room });
    left -= put;
  }
  return parts;
}

/** The "Record a payment" window. */
function PaymentModal({ detail, initialAmount, open, request, onClose, onSaved }) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [method, setMethod] = useState("CASH");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Fresh form each time it opens.
  const [wasOpen, setWasOpen] = useState(false);
  if (open && !wasOpen) {
    setWasOpen(true);
    setAmount(initialAmount);
    setDate(todayISO());
    setMethod("CASH");
    setNote("");
    setError("");
  } else if (!open && wasOpen) {
    setWasOpen(false);
  }

  const value = Number(amount) || 0;
  const tooMuch = cents(amount) > cents(detail.outstanding);
  const valid = value > 0 && !tooMuch && !!date;
  const parts = valid ? whereItGoes(detail.schedule, amount) : [];
  const leftAfter = Math.max(0, detail.outstanding - value);
  const quick = [];
  if (detail.nextDue && detail.nextDue.remaining > 0) quick.push({ label: detail.type === "MONTHLY" ? `Next due ${money(detail.nextDue.remaining)}` : `Due ${money(detail.nextDue.remaining)}`, value: detail.nextDue.remaining });
  if (!quick.some((q) => q.value === detail.outstanding)) quick.push({ label: `All remaining ${money(detail.outstanding)}`, value: detail.outstanding });

  async function save(e) {
    e.preventDefault();
    if (!valid) return;
    setSaving(true);
    setError("");
    try {
      const res = await request("POST", `/${detail.id}/payments`, { amount: value, date, method, note });
      toast.success(`${money(value)} payment saved`);
      onSaved(res.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal isOpen={open} onClose={onClose} title="Record a payment" maxWidth="max-w-md">
      <form onSubmit={save} className="space-y-5">
        {/* Who is paying */}
        <div className="flex items-center gap-3 rounded-xl bg-gradient-to-r from-green-50 to-emerald-50 p-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-green-600 text-lg font-bold text-white">{detail.customerName.trim().charAt(0).toUpperCase()}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-gray-900">{detail.customerName}</p>
            <p className="truncate text-xs text-gray-600">{detail.productName}</p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-[11px] uppercase tracking-wide text-gray-500">Still owes</p>
            <p className="font-bold tabular-nums text-red-600">{money(detail.outstanding)}</p>
          </div>
        </div>

        {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}

        {/* Amount */}
        <div>
          <label htmlFor="pay-amount" className="mb-1.5 block text-sm font-medium text-gray-700">
            Amount
          </label>
          <div className={`flex items-center rounded-xl border-2 bg-white px-4 py-2 transition ${tooMuch ? "border-red-400" : "border-gray-200 focus-within:border-green-500"}`}>
            <span className="mr-2 text-3xl font-bold text-gray-400">€</span>
            <input
              id="pay-amount"
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              autoFocus
              className="w-full bg-transparent text-3xl font-bold tabular-nums text-gray-900 outline-none placeholder:text-gray-300"
            />
          </div>
          {tooMuch && <p className="mt-1 text-sm text-red-600">That's more than the remaining {money(detail.outstanding)}.</p>}
          {quick.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {quick.map((q) => (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => setAmount(String(q.value))}
                  className="rounded-full border border-green-200 bg-green-50 px-3 py-1 text-xs font-semibold text-green-700 hover:bg-green-100"
                >
                  {q.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* What it will do */}
        {valid && (
          <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm">
            {detail.type === "MONTHLY" && parts.length > 0 && (
              <>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">This payment covers</p>
                <ul className="mb-2 space-y-1">
                  {parts.map((p) => (
                    <li key={p.label} className="flex items-center justify-between">
                      <span className="text-gray-700">{p.label}</span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${p.full ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700"}`}>
                        {money(p.put)} {p.full ? "· paid in full" : "· part"}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <div className="flex items-center justify-between border-t border-gray-200 pt-2">
              <span className="text-gray-600">Left to pay after this</span>
              <span className={`font-bold tabular-nums ${leftAfter === 0 ? "text-green-600" : "text-gray-900"}`}>{leftAfter === 0 ? "Nothing — fully paid 🎉" : money(leftAfter)}</span>
            </div>
          </div>
        )}

        {/* Date + method */}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1.5 block font-medium text-gray-700">Date</span>
            <input className={input} type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <div className="text-sm">
            <span className="mb-1.5 block font-medium text-gray-700">Paid by</span>
            <div className="grid grid-cols-2 gap-1.5">
              {METHODS.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setMethod(m.value)}
                  aria-pressed={method === m.value}
                  className={`rounded-lg border px-2 py-1.5 text-xs font-semibold transition ${method === m.value ? "border-green-600 bg-green-600 text-white" : "border-gray-300 bg-white text-gray-600 hover:bg-gray-50"}`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <label className="block text-sm">
          <span className="mb-1.5 block font-medium text-gray-700">Note (optional)</span>
          <input className={input} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="e.g. paid at the shop" />
        </label>

        <div className="flex gap-3 border-t border-gray-100 pt-4">
          <button type="button" onClick={onClose} className="flex-1 rounded-lg border border-gray-300 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50">
            Cancel
          </button>
          <button type="submit" disabled={!valid || saving} className="flex-[2] rounded-lg bg-green-600 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-green-700 disabled:opacity-50">
            {saving ? "Saving…" : valid ? `✓ Save ${money(value)} payment` : "✓ Save payment"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** One customer: contact, product, month-by-month table, payment summary, payment history. */
export default function CustomerDetail({ detail, request, onChanged, onEdit, onDelete }) {
  const [pay, setPay] = useState(null); // null = closed, otherwise the amount to start with
  const [voiding, setVoiding] = useState(null); // the payment being cancelled
  const [reason, setReason] = useState("");
  const [voidError, setVoidError] = useState("");

  const st = STATUS[detail.status];
  const monthly = detail.type === "MONTHLY";
  const done = detail.outstanding <= 0;
  const suggested = detail.nextDue ? String(detail.nextDue.remaining) : "";

  async function confirmVoid() {
    setVoidError("");
    try {
      const res = await request("POST", `/${detail.id}/payments/${voiding.id}/void`, { reason });
      toast.success("Payment cancelled");
      setVoiding(null);
      setReason("");
      onChanged(res.data);
    } catch (err) {
      setVoidError(err.message);
    }
  }

  return (
    <div className="space-y-4">
      {/* Who */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-xl font-bold text-gray-900">{detail.customerName}</h2>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.pill}`}>{st.label}</span>
              {detail.overdue > 0 && <span className="rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-semibold text-white">Overdue {money(detail.overdue)}</span>}
            </div>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-600">
              <a href={`tel:${detail.phone}`} className="hover:text-blue-600">
                📞 {detail.phone}
              </a>
              {detail.email && (
                <a href={`mailto:${detail.email}`} className="hover:text-blue-600">
                  ✉ {detail.email}
                </a>
              )}
              {detail.address && <span>📍 {detail.address}</span>}
            </div>
            {detail.note && <p className="mt-1 text-sm italic text-gray-500">{detail.note}</p>}
          </div>
          <div className="flex gap-2">
            <button onClick={onEdit} className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50">
              Edit
            </button>
            {detail.payments.length === 0 && (
              <button onClick={onDelete} className="rounded-lg border border-red-200 px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50">
                Delete
              </button>
            )}
          </div>
        </div>

        {/* What they bought */}
        <div className="mt-4 flex items-center gap-4 rounded-lg bg-gray-50 p-3">
          {detail.productImage ? (
            <img src={detail.productImage} alt="" className="h-16 w-16 shrink-0 rounded-lg bg-white object-contain" />
          ) : (
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-white text-2xl">🛒</div>
          )}
          <div className="min-w-0 text-sm">
            <p className="truncate font-semibold text-gray-900">{detail.productName}</p>
            <p className="text-gray-600">
              Total owed <strong>{money(detail.total)}</strong>
              {detail.deliveryIncluded && <span> (incl. {money(detail.deliveryFee)} delivery)</span>}
            </p>
            <p className="text-gray-600">
              {monthly ? (
                <>
                  {money(detail.monthly)} a month · {detail.months} months from {detail.schedule[0]?.label} · due on the {ordinal(detail.dueDay)}
                </>
              ) : (
                "Paid on delivery"
              )}
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        {/* Month by month */}
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 className="mb-3 font-semibold text-gray-900">{monthly ? "Monthly payments" : "Payment"}</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-left text-xs uppercase tracking-wide text-gray-500">
                  <th className="py-2 pr-3 font-medium">{monthly ? "Month" : ""}</th>
                  <th className="py-2 pr-3 text-right font-medium">Due</th>
                  <th className="py-2 pr-3 text-right font-medium">Paid</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-3 font-medium">Paid on</th>
                  <th className="py-2 text-right font-medium" />
                </tr>
              </thead>
              <tbody>
                {detail.schedule.map((r) => {
                  const rs = ROW_STATUS[r.status];
                  return (
                    <tr key={r.index} className="border-b border-gray-100 last:border-0">
                      <td className="py-2 pr-3 font-medium text-gray-800">
                        {r.label}
                        {r.dueDate && <span className="block text-xs font-normal text-gray-400">due {fmtDate(r.dueDate)}</span>}
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums">{money(r.due)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{money(r.paid)}</td>
                      <td className="py-2 pr-3">
                        <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${rs.pill}`}>{r.status === "PARTIAL" ? `Partial (${money(r.paid)})` : rs.label}</span>
                      </td>
                      <td className="py-2 pr-3 text-gray-600">{fmtDate(r.paidDate)}</td>
                      <td className="py-2 text-right">
                        {r.remaining > 0 && (
                          <button
                            type="button"
                            title={`Add a payment (${money(r.remaining)} left on this one)`}
                            onClick={() => setPay(String(r.remaining))}
                            className="h-7 w-7 rounded-md border border-gray-300 text-gray-600 hover:border-green-500 hover:bg-green-50 hover:text-green-700"
                          >
                            +
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {monthly && <p className="mt-3 text-xs text-gray-400">A payment always goes to the oldest month that isn't fully paid.</p>}
        </div>

        {/* Summary */}
        <div className="h-fit rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 className="mb-3 font-semibold text-gray-900">Payment summary</h3>
          <dl className="space-y-1.5 text-sm">
            <div className="flex justify-between">
              <dt className="text-gray-500">Total owed</dt>
              <dd className="font-semibold tabular-nums">{money(detail.total)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-gray-500">Paid</dt>
              <dd className="font-semibold tabular-nums text-green-600">{money(detail.paid)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-gray-500">Outstanding</dt>
              <dd className="font-semibold tabular-nums text-red-600">{money(detail.outstanding)}</dd>
            </div>
            {monthly && (
              <div className="flex justify-between">
                <dt className="text-gray-500">Overdue now</dt>
                <dd className={`font-semibold tabular-nums ${detail.overdue > 0 ? "text-red-600" : "text-gray-700"}`}>{money(detail.overdue)}</dd>
              </div>
            )}
          </dl>
          <div className="mt-3">
            <div className="mb-1 flex justify-between text-xs text-gray-500">
              <span>Progress</span>
              <span className="font-semibold text-gray-700">{detail.progress}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-gray-100">
              <div className="h-full rounded-full bg-green-500 transition-all" style={{ width: `${detail.progress}%` }} />
            </div>
          </div>
          {done ? (
            <p className="mt-4 rounded-lg bg-green-50 px-3 py-2 text-center text-sm font-medium text-green-700">✓ Everything is paid</p>
          ) : (
            <button type="button" onClick={() => setPay(suggested)} className="mt-4 w-full rounded-lg bg-green-600 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-green-700">
              + Add payment
            </button>
          )}
        </div>
      </div>

      {/* History */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <h3 className="mb-3 font-semibold text-gray-900">Payment history</h3>
        {detail.payments.length === 0 ? (
          <p className="text-sm text-gray-500">No payments yet.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {detail.payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <div className={p.voided ? "text-gray-400" : ""}>
                  <p className={`font-semibold tabular-nums ${p.voided ? "line-through" : "text-gray-900"}`}>{money(p.amount)}</p>
                  <p className="text-xs text-gray-500">
                    {fmtDate(p.date)} · {methodLabel(p.method)}
                    {p.note && ` · ${p.note}`}
                    {p.recordedBy && ` · by ${p.recordedBy}`}
                  </p>
                  {p.voided && (
                    <p className="text-xs text-red-500">
                      Cancelled: {p.voidReason}
                      {p.voidedBy && ` (${p.voidedBy})`}
                    </p>
                  )}
                </div>
                {!p.voided && (
                  <button
                    type="button"
                    onClick={() => {
                      setVoiding(p);
                      setReason("");
                      setVoidError("");
                    }}
                    className="rounded-lg border border-gray-300 px-3 py-1 text-xs font-medium text-gray-600 hover:border-red-300 hover:bg-red-50 hover:text-red-600"
                  >
                    Cancel payment
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <PaymentModal
        detail={detail}
        initialAmount={pay ?? ""}
        open={pay !== null}
        request={request}
        onClose={() => setPay(null)}
        onSaved={(next) => {
          setPay(null);
          onChanged(next);
        }}
      />

      <Modal
        isOpen={!!voiding}
        onClose={() => setVoiding(null)}
        title="Cancel this payment?"
        footer={
          <>
            <button onClick={() => setVoiding(null)} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
              Keep it
            </button>
            <button onClick={confirmVoid} disabled={reason.trim().length < 3} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">
              Cancel payment
            </button>
          </>
        }
      >
        {voiding && (
          <div className="space-y-3 text-sm">
            <p className="text-gray-700">
              <strong>{money(voiding.amount)}</strong> paid on {fmtDate(voiding.date)} will stop counting. It stays in the history, marked as cancelled.
            </p>
            {voidError && <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700">{voidError}</p>}
            <label className="block">
              <span className="mb-1 block font-medium text-gray-700">Why? (required)</span>
              <input className={input} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. entered twice by mistake" autoFocus />
            </label>
          </div>
        )}
      </Modal>
    </div>
  );
}
