import { fmtTime } from './status';

// Time is a date and time as fmtTime writes it, kept to two lines at most in
// a narrow column: the date on one, the time on the other ("15 dec 2026,"
// then "00:12"). A dash stays one.
export function Time({ iso }: { iso: string | null | undefined }) {
  const [date, time] = fmtTime(iso).split(', ');
  if (time === undefined) return <>{date}</>;
  return (
    <>
      <span className="kat__nowrap">{date},</span> <span className="kat__nowrap">{time}</span>
    </>
  );
}
