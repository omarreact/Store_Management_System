/** The hero: one page of a shop's khata, written the way PIN Store keeps it. Pure markup, no images. */
const rows = [
  { item: 'মিনিকেট চাল ৫ কেজি', who: 'নগদ', amount: '৩৪০', due: '' },
  { item: 'সয়াবিন তেল ২ লিটার', who: 'রহিম ভাই', amount: '৩৬৪', due: '১৬৪' },
  { item: 'ডিম ১ ডজন', who: 'নগদ', amount: '১৫০', due: '' },
  { item: 'মসুর ডাল ১ কেজি', who: 'করিম স্টোর', amount: '১১০', due: '১১০' },
  { item: 'চিনি ২ কেজি', who: 'বিকাশ', amount: '২৬০', due: '' },
];

export function Khata() {
  return (
    <figure className="khata" aria-label="Example: one day of sales and dues kept in PIN Store">
      <div className="khata-title">
        আজকের খাতা <span>১২ পৌষ</span>
      </div>
      <table>
        <thead>
          <tr>
            <th>বিবরণ</th>
            <th>কে</th>
            <th className="num">টাকা</th>
            <th className="num">বাকি</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.item}>
              <td>{r.item}</td>
              <td>{r.who}</td>
              <td className="num">{r.amount}</td>
              <td className="num due">{r.due}</td>
            </tr>
          ))}
          <tr className="total">
            <td colSpan={2}>মোট</td>
            <td className="num">১,২২৪</td>
            <td className="num due">২৭৪</td>
          </tr>
        </tbody>
      </table>
      <span className="stamp">ব্যাকআপ হয়েছে</span>
    </figure>
  );
}
