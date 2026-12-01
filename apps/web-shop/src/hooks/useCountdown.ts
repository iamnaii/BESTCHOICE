import { useEffect, useState } from 'react';

/** วินาทีที่เหลือถึง `deadline` (epoch ms) — คิดจากเวลาจริงทุกครั้งที่ render (ไม่สะสมคลาด) · null = 0 */
export function useCountdown(deadline: number | null): number {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (deadline === null || deadline <= Date.now()) return;
    const id = window.setInterval(() => {
      setTick((n) => n + 1);
      if (Date.now() >= deadline) window.clearInterval(id);
    }, 1_000);
    return () => window.clearInterval(id);
  }, [deadline]);
  if (deadline === null) return 0;
  return Math.max(0, Math.ceil((deadline - Date.now()) / 1_000));
}
