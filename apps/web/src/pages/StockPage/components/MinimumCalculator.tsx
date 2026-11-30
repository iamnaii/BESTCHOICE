import { useState } from 'react';
import { Button } from '@/components/ui/button';

export function minimumQuantity(units: string, period: string, lead: string, buffer: string) {
  const fields = [units, period, lead, buffer];
  if (
    !fields.every((v) => v.trim() !== '' && Number.isSafeInteger(Number(v)) && Number(v) >= 0) ||
    Number(period) < 1
  )
    return null;
  return Math.ceil((Number(units) * Number(lead)) / Number(period)) + Number(buffer);
}
export function MinimumCalculator({ onApply }: { onApply: (quantity: number) => void }) {
  const [units, setUnits] = useState(''),
    [period, setPeriod] = useState('30'),
    [lead, setLead] = useState(''),
    [buffer, setBuffer] = useState('0');
  const result = minimumQuantity(units, period, lead, buffer);
  return (
    <details className="my-3 rounded-lg border bg-muted/30 p-3 text-sm">
      <summary className="cursor-pointer font-semibold">ช่วยคำนวณจำนวนขั้นต่ำ</summary>
      <p className="my-2">ใช้ยอดขายหรือจำนวนจ่ายของรุ่นนี้ในสาขา รวมอุปกรณ์ที่จ่ายเป็นของแถม</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {(
          [
            ['จำนวนที่ขาย / จ่าย', units, setUnits],
            ['จำนวนวันที่นับยอด', period, setPeriod],
            ['จำนวนวันตั้งแต่สั่งจนพร้อมขาย', lead, setLead],
            ['จำนวนเผื่อ', buffer, setBuffer],
          ] as const
        ).map(([label, value, change]) => (
          <label key={label}>
            {label}
            <input
              className="block w-full rounded border bg-background p-2"
              type="number"
              min={change === setPeriod ? 1 : 0}
              step="1"
              value={value}
              onChange={(e) => change(e.target.value)}
            />
          </label>
        ))}
      </div>
      <p className="my-2">ยอดจ่ายต่อวันคูณจำนวนวันจนพร้อมขาย ปัดขึ้น แล้วบวกจำนวนเผื่อ</p>
      <Button
        type="button"
        variant="outline"
        disabled={result === null || result < 1}
        onClick={() => result !== null && onApply(result)}
      >
        {result === null ? 'กรอกข้อมูลเพื่อคำนวณ' : 'ใช้ขั้นต่ำ ' + result}
      </Button>
      {result === 0 && <p>เกณฑ์แจ้งเตือนเริ่มที่ 1 หน่วย</p>}
    </details>
  );
}
