import { useState } from 'react';
import { balanceAsOf, receiptMessage, rupees, toPaise, today, uid, waLink } from '../../shared/logic';
import type { Customer, Payment } from '../../shared/types';
import { save } from '../sync';
import { Sheet, useApp } from '../ui';

export default function PaymentSheet({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const { session, data, toast } = useApp();
  const admin = session.role === 'admin';
  const due = admin ? balanceAsOf(customer, today(), data.deliveries, data.payments) : 0;
  const [amount, setAmount] = useState(due > 0 ? String(due / 100) : '');
  const [method, setMethod] = useState<'cash' | 'upi'>('cash');
  const [date, setDate] = useState(today());
  const [note, setNote] = useState('');
  const [saved, setSaved] = useState<Payment | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const amount_paise = toPaise(amount);
    if (amount_paise <= 0) return toast('Enter an amount');
    const p: Payment = { id: uid(), customer_id: customer.id, date, amount_paise, method, note, by_user: session.user.id, created_at: Date.now(), deleted: 0 };
    await save('payments', p);
    toast(`${rupees(amount_paise)} saved`);
    if (admin) setSaved(p);
    else onClose();
  }

  if (saved) {
    const msg = receiptMessage(customer, saved, data.deliveries, [...data.payments.filter((x) => x.id !== saved.id), saved], session.vendor!);
    return (
      <Sheet title="Payment saved" onClose={onClose}>
        <pre className="msg">{msg}</pre>
        {customer.phone ? (
          <a className="btn wa big" href={waLink(customer.phone, msg)} target="_blank" rel="noreferrer" onClick={() => setTimeout(onClose, 500)}>
            Send receipt on WhatsApp
          </a>
        ) : (
          <div className="warn-box">Add the customer’s phone number to send receipts.</div>
        )}
        <button className="btn ghost mt" onClick={onClose}>
          Done
        </button>
      </Sheet>
    );
  }

  return (
    <Sheet title={`Payment from ${customer.name}`} onClose={onClose}>
      <form onSubmit={submit}>
        {admin && <div className="muted">{due > 0 ? `Due now: ${rupees(due)}` : due < 0 ? `Advance: ${rupees(-due)}` : 'Nothing due'}</div>}
        <label className="mt">
          Amount (₹)
          <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0" autoFocus required />
        </label>
        <div className="seg mt">
          <button type="button" className={method === 'cash' ? 'on' : ''} onClick={() => setMethod('cash')}>
            💵 Cash
          </button>
          <button type="button" className={method === 'upi' ? 'on' : ''} onClick={() => setMethod('upi')}>
            📱 UPI
          </button>
        </div>
        {admin && (
          <label className="mt">
            Date
            <input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
          </label>
        )}
        <label className="mt">
          Note
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="optional" />
        </label>
        <button className="btn primary big mt">Save payment</button>
        {!admin && <div className="muted small mt">The owner sends the receipt.</div>}
      </form>
    </Sheet>
  );
}
