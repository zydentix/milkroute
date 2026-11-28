import { useMemo, useState } from 'react';
import { billFor, billMessage, fmtDate, fmtMonth, monthOf, monthRange, prevMonth, rupees, sortStops, today, waLink, type Bill } from '../../shared/logic';
import { Empty, Header, Sheet, useApp } from '../ui';

function sentKey(vendor: string, month: string) {
  return `mr_sent_${vendor}_${month}`;
}
function loadSent(k: string): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(k) || '[]'));
  } catch {
    return new Set();
  }
}

export default function Bills() {
  const { session, data } = useApp();
  const t = today();
  const [month, setMonth] = useState(new Date().getDate() <= 20 ? prevMonth(monthOf(t)) : monthOf(t));
  const [open, setOpen] = useState<Bill | null>(null);
  const k = sentKey(session.vendor?.id || '', month);
  const [sent, setSent] = useState(() => loadSent(k));
  const [filter, setFilter] = useState<'all' | 'due' | 'unsent'>('all');

  const [from, to] = monthRange(month);
  const bills = useMemo(() => {
    return sortStops(data.customers)
      .filter((c) => c.start_date <= to && (!c.end_date || c.end_date > from || data.deliveries.some((d) => d.customer_id === c.id && d.date >= from && d.date <= to)))
      .map((c) => billFor(c, from, to, data.deliveries, data.payments));
  }, [data, from, to]);

  const totals = bills.reduce((s, b) => ({ charges: s.charges + b.charges_paise, paid: s.paid + b.paid_paise, due: s.due + Math.max(0, b.closing_paise) }), { charges: 0, paid: 0, due: 0 });
  const shown = bills.filter((b) => (filter === 'due' ? b.closing_paise > 0 : filter === 'unsent' ? !sent.has(b.customer.id) : true));
  const monthInProgress = month === monthOf(t);

  function markSent(id: string) {
    const n = new Set(sent);
    n.add(id);
    setSent(n);
    localStorage.setItem(k, JSON.stringify([...n]));
  }
  function changeMonth(m: string) {
    setMonth(m);
    setSent(loadSent(sentKey(session.vendor?.id || '', m)));
  }
  const nextUnsent = shown.find((b) => !sent.has(b.customer.id) && b.customer.phone);

  return (
    <div>
      <Header title="Bills" sub={fmtMonth(month)} />
      <div className="pad">
        <div className="row gap small-links">
          <button className="link" onClick={() => changeMonth(prevMonth(month))}>
            ‹ {fmtMonth(prevMonth(month))}
          </button>
          {month < monthOf(t) && (
            <button className="link" onClick={() => changeMonth(monthOf(new Date(+new Date(from) + 40 * 86400e3).toISOString()))}>
              Next ›
            </button>
          )}
        </div>
        {monthInProgress && <div className="warn-box">This month is not over yet. Bills show deliveries till today.</div>}
        <div className="card stats3">
          <div>
            <div className="muted small">Billed</div>
            <b>{rupees(totals.charges)}</b>
          </div>
          <div>
            <div className="muted small">Collected</div>
            <b className="ok-text">{rupees(totals.paid)}</b>
          </div>
          <div>
            <div className="muted small">To collect</div>
            <b className="bad-text">{rupees(totals.due)}</b>
          </div>
        </div>
        <div className="seg">
          <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>
            All ({bills.length})
          </button>
          <button className={filter === 'due' ? 'on' : ''} onClick={() => setFilter('due')}>
            To pay
          </button>
          <button className={filter === 'unsent' ? 'on' : ''} onClick={() => setFilter('unsent')}>
            Not sent ({bills.filter((b) => !sent.has(b.customer.id)).length})
          </button>
        </div>
        {nextUnsent && (
          <button className="btn wa big mt" onClick={() => setOpen(nextUnsent)}>
            Send next bill: {nextUnsent.customer.name}
          </button>
        )}
        {shown.length === 0 && <Empty>No bills here.</Empty>}
        {shown.map((b) => (
          <button key={b.customer.id} className="list-item" onClick={() => setOpen(b)}>
            <div>
              <div className="stop-name">
                {b.customer.name} {sent.has(b.customer.id) && <span className="pill pill-ok">sent</span>}
              </div>
              <div className="muted">
                {b.days_delivered} days · {rupees(b.charges_paise)} this month
              </div>
            </div>
            <div className={`amt ${b.closing_paise > 0 ? 'due' : b.closing_paise < 0 ? 'adv' : ''}`}>
              {b.closing_paise > 0 ? rupees(b.closing_paise) : b.closing_paise < 0 ? `+${rupees(-b.closing_paise)}` : 'Paid'}
            </div>
          </button>
        ))}
      </div>
      {open && (
        <BillSheet
          b={open}
          label={monthInProgress ? `${fmtMonth(month)} (till ${fmtDate(t)})` : fmtMonth(month)}
          onClose={() => setOpen(null)}
          onSent={() => {
            markSent(open.customer.id);
            setOpen(null);
          }}
        />
      )}
    </div>
  );
}

function BillSheet({ b, label, onClose, onSent }: { b: Bill; label: string; onClose: () => void; onSent: () => void }) {
  const { session } = useApp();
  const msg = billMessage(b, session.vendor!, label);
  return (
    <Sheet title={b.customer.name} onClose={onClose}>
      <table className="bill">
        <tbody>
          {b.opening_paise !== 0 && (
            <tr>
              <td>Previous balance</td>
              <td />
              <td>{b.opening_paise > 0 ? rupees(b.opening_paise) : `−${rupees(-b.opening_paise)}`}</td>
            </tr>
          )}
          {b.lines.map((l) => (
            <tr key={l.label + l.rate_paise}>
              <td>{l.label}</td>
              <td className="muted">
                {+l.qty.toFixed(2)}
                {l.unit ? ' ' + l.unit : ''} × {rupees(l.rate_paise)}
              </td>
              <td>{rupees(l.amount_paise)}</td>
            </tr>
          ))}
          {b.payments.map((p) => (
            <tr key={p.id} className="ok-text">
              <td>Paid {fmtDate(p.date)}</td>
              <td className="muted">{p.method === 'upi' ? 'UPI' : 'Cash'}</td>
              <td>−{rupees(p.amount_paise)}</td>
            </tr>
          ))}
          <tr className="total">
            <td>{b.closing_paise >= 0 ? 'To pay' : 'Advance'}</td>
            <td />
            <td>{rupees(Math.abs(b.closing_paise))}</td>
          </tr>
        </tbody>
      </table>
      <div className="muted small">
        {b.days_delivered} days delivered{b.days_missed ? `, ${b.days_missed} missed` : ''}
      </div>
      <details className="mt">
        <summary>See WhatsApp message</summary>
        <pre className="msg">{msg}</pre>
      </details>
      {b.customer.phone ? (
        <a className="btn wa big mt" href={waLink(b.customer.phone, msg)} target="_blank" rel="noreferrer" onClick={() => setTimeout(onSent, 300)}>
          Share on WhatsApp
        </a>
      ) : (
        <div className="warn-box mt">No phone number for this customer.</div>
      )}
      <button
        className="btn ghost mt"
        onClick={() => {
          void navigator.clipboard?.writeText(msg);
          onSent();
        }}
      >
        Copy message
      </button>
    </Sheet>
  );
}
