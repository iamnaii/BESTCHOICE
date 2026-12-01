import { NativeSelect } from '@/components/ui/native-select';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useQueries, type UseQueryResult } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { gsap, useGSAP } from '@/components/motion/gsap';
import { MessageCircle } from '@/lib/icons';
import { Card, CardHeader, CardBody, CardTitle, Button } from '@/components';
import { displayInstallment, minDownAmountFromPct } from '@installment/shared';
import { lineOaMessageUrl, productShareUrl } from '@/lib/copy';
import { cn } from '@/lib/utils';
import { DEFAULT_DETAIL_MONTHS } from '@/lib/installment-defaults';
import { compareBadges, FREE_DOWN_BADGE, isFreeDown } from './installment-compare';
import { formatNumber } from '@/lib/format';

interface PreviewResponse {
  available: boolean;
  reason?: string;
  monthlyPayment?: number;
  downAmount?: number;
  totalWithVat?: number;
  financedAmount?: number;
  months?: number;
  /** BC only — the minimum down payment in percent, straight from the rate
   *  table. The old hardcoded 15 went stale the moment the owner edited it. */
  minDownPct?: number;
  /** งวดที่เลือกได้ของผู้ให้ผ่อนนั้น — BC: งวดที่มีอัตราดอกเบี้ย · GFIN: งวดที่ GFIN รับสำหรับเครื่องนี้ */
  allowedMonths?: number[];
  /** GFIN only — งวดตั้งต้นของเครื่อง (ตัวเดียวกับหน้า "ราคาและเรทผ่อน" / บอท / สติกเกอร์) */
  defaultMonths?: number;
  /** ดาวน์ที่ขอต่ำกว่าขั้นต่ำของเรทนั้น — server คิดที่ขั้นต่ำ (ไม่มีใน API รุ่นเก่า) */
  atMinimum?: boolean;
  /** ดาวน์ขั้นต่ำเป็นบาท — เรท 1: รวมดาวน์รายรุ่นของราคากลาง · เรท 2: ขั้นต่ำของเรท 2 (ไม่มีใน API รุ่นเก่า) */
  minDownAmount?: number;
}

type Provider = 'BC' | 'GFIN';

/** หน้าร้านไม่บอกชื่อผู้ให้ผ่อน — ลูกค้าเห็นแค่ "เรท 1 / เรท 2" (เจ้าของ 2026-11-25) */
const PROVIDER_LABEL: Record<Provider, string> = { BC: 'เรท 1', GFIN: 'เรท 2' };

interface Props {
  productId: string;
  cashPrice: number | null;
  installmentPrice: number | null;
  /** เงินดาวน์ที่ลูกค้าพิมพ์ในหน้ารวม (`?down=`) — ค่าเริ่มต้นของทั้งสองเรทตอนเปิดหน้า (สเปค 2026-11-30 หัวข้อ 6) · ไม่นับว่าลูกค้าแก้ช่อง */
  initialDown?: number | null;
  /** จำนวนงวดที่การ์ดหน้ารวมแสดง (`?months=`) — ค่าเริ่มต้นของเรท 1 เท่านั้น · เรท 2 ไม่ใช้ */
  initialMonths?: number | null;
}

function formatTHB(n: number): string {
  return formatNumber(n, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

/** งวดของคำขอแรกของ BESTCHOICE — ตัวเลือกจริงมาจากคำตอบ BC (allowedMonths) · GFIN ให้ server เลือกงวดตั้งต้นเอง */
const INITIAL_MONTHS = DEFAULT_DETAIL_MONTHS;

/**
 * Starting % of the box, and the rate-1 floor until the first BC answer brings the real one —
 * then an untyped box opened without `?down=` is raised to that floor when it is higher
 * (a lower floor leaves the box at this starting %).
 */
const DEFAULT_DOWN_PCT = 15;
const MAX_DOWN_PCT = 90;
/** Long enough to type a second digit, short enough to feel like a correction. */
const SETTLE_MS = 900;

/**
 * Down payment as a percentage AND as baht, kept in step.
 *
 * Minimum = the lower of the two rates' minimums in baht (floorAmount). 0 / ฿0 is a
 * valid entry when rate 2 has no minimum (floor 0); the server raises rate 1 with
 * `atMinimum`. Every "below minimum" decision is made in baht; the % box only
 * raises a % the shopper typed there (never the echo of a baht commit or a seed).
 *
 * Both boxes hold a raw string while the shopper is mid-type. The old field
 * ran `Number(e.target.value)` on every keystroke, so clearing it produced
 * `Number('') === 0` and the whole calculator dropped to a 0% down that the
 * finance side rejects. Values are parsed and clamped on blur or Enter.
 */
function DownPaymentInput({
  installmentPrice,
  floorPct,
  floorAmount,
  floorReady,
  minimumHint,
  pct,
  amount,
  onCommitPct,
  onCommitAmount,
  onUserEdit,
}: {
  installmentPrice: number;
  /** ขั้นต่ำของช่อง = ขั้นต่ำที่ต่ำกว่าของสองเรท (สเปค 2026-11-30 หัวข้อ 6) — เป็น % และเป็นบาท */
  floorPct: number;
  floorAmount: number;
  /** รู้ขั้นต่ำของเรท 2 แล้ว (คำตอบแรกของเรท 2 มาแล้ว) — ก่อนนั้นไม่ปรับขึ้นเอง ไม่งั้นช่องดีดขึ้นเป็นขั้นต่ำเรท 1 ก่อน */
  floorReady: boolean;
  /** ข้อความต่อจาก "พิมพ์เป็น % หรือเป็นบาทก็ได้ · " */
  minimumHint: string;
  pct: number;
  amount: number;
  onCommitPct: (v: number) => void;
  onCommitAmount: (v: number) => void;
  /** ลูกค้าพิมพ์ในช่องเอง (ไม่รวมการปรับขึ้นเป็นขั้นต่ำอัตโนมัติ) */
  onUserEdit: () => void;
}) {
  const [pctRaw, setPctRaw] = useState(String(pct));
  const [amtRaw, setAmtRaw] = useState(String(amount));
  useEffect(() => setPctRaw(String(pct)), [pct]);
  useEffect(() => setAmtRaw(String(amount)), [amount]);

  // ช่องที่ลูกค้าพิมพ์ล่าสุด — % ที่โชว์เป็นเสียงสะท้อนของช่องบาท/ค่าตั้งต้น ห้ามถูกปรับขึ้น (ตัดสินเป็นบาทเสมอ)
  const [typedIn, setTypedIn] = useState<'pct' | 'amt' | null>(null);

  const minAmount = floorAmount;
  // % ต่ำกว่าขั้นต่ำหรือไม่ — เทียบจำนวนเต็ม % กับ floorPct (floorPct ตรงกับขั้นต่ำบาทแล้ว ดูตัวแม่)
  const pctBelowFloor = (n: number) => Math.round(n) < floorPct;
  const floorPctBaht = minDownAmountFromPct(installmentPrice, floorPct / 100);
  const pctTyped = Number(pctRaw);
  const amtTyped = Number(amtRaw.replace(/,/g, ''));
  const pctBelow =
    typedIn === 'pct' &&
    pctRaw.trim() !== '' &&
    Number.isFinite(pctTyped) &&
    pctBelowFloor(Math.round(pctTyped));
  const amtBelow =
    typedIn !== 'pct' && amtRaw.trim() !== '' && Number.isFinite(amtTyped) && amtTyped < minAmount;
  const belowMin = floorReady && (pctBelow || amtBelow);
  const warnTarget = pctBelow
    ? `${floorPct}% (฿${formatNumber(floorPctBaht)})`
    : `${Math.round((floorAmount / installmentPrice) * 100)}% (฿${formatNumber(floorAmount)})`;

  const box =
    'min-h-11 border border-border rounded-md px-2 py-1 text-base md:text-sm bg-background text-foreground ' +
    'focus:outline-none focus:ring-2 focus:ring-primary num text-right';

  function commitPct() {
    // % ที่ไม่ได้พิมพ์เอง (เสียงสะท้อนของช่องบาท/ค่าตั้งต้น) ไม่ commit และไม่ปรับขึ้น
    if (typedIn !== 'pct') return setPctRaw(String(pct));
    setTypedIn(null);
    const n = Number(pctRaw.replace(/[^\d.]/g, ''));
    if (!Number.isFinite(n) || pctRaw.trim() === '') return setPctRaw(String(pct));
    const r = Math.round(n);
    const v = Math.min(MAX_DOWN_PCT, pctBelowFloor(r) ? floorPct : r);
    setPctRaw(String(v));
    // พิมพ์เองแล้ว blur/Enter → commit เสมอ แม้เท่าค่าเดิม (ให้ช่องนับว่าแก้แล้ว เรท 2 ได้ดาวน์)
    onCommitPct(v);
  }
  function commitAmount() {
    const n = Number(amtRaw.replace(/[^\d.]/g, ''));
    setTypedIn(null);
    if (!Number.isFinite(n) || amtRaw.trim() === '') return setAmtRaw(String(amount));
    // Cap just under the price — a down payment equal to the price is a cash sale.
    const v = Math.min(installmentPrice - 1, Math.max(minAmount, Math.round(n)));
    setAmtRaw(String(v));
    onCommitAmount(v);
  }
  /**
   * One rule for both boxes: when typing settles, commit the clamped value.
   * That is what makes a below-minimum entry snap up on its own, and it also
   * means a perfectly good number no longer waits for a click elsewhere before
   * the other box and the quote catch up.
   *
   * Clamping per keystroke instead would turn "25" into "15" the moment they
   * pressed 2, which is why this waits.
   */
  // ช่อง %: อ่าน typedIn · floorReady · pctRaw · pct · floorPct (ผ่าน pctBelowFloor) · installmentPrice · onCommitPct
  useEffect(() => {
    if (typedIn !== 'pct') return; // ปรับเฉพาะ % ที่ลูกค้าพิมพ์เอง
    if (!floorReady) return;
    if (pctRaw.trim() === '') return;
    const n = Number(pctRaw.replace(/[^\d.]/g, ''));
    if (!Number.isFinite(n)) return;
    const r = Math.round(n);
    const v = Math.min(MAX_DOWN_PCT, pctBelowFloor(r) ? floorPct : r);
    // already settled — ไม่ตั้ง timer แต่คง typedIn ไว้ให้ blur/Enter commit (ช่องจะถูกนับว่าแก้แล้ว)
    if (v === pct && pctRaw === String(v)) return;
    const t = setTimeout(() => {
      setPctRaw(String(v));
      setAmtRaw(String(minDownAmountFromPct(installmentPrice, v / 100)));
      setTypedIn(null);
      onCommitPct(v);
    }, SETTLE_MS);
    return () => clearTimeout(t);
  }, [typedIn, pctRaw, pct, floorPct, floorReady, installmentPrice, onCommitPct]);

  useEffect(() => {
    if (typedIn === 'pct') return; // ช่อง % กำลังถูกพิมพ์ — ให้ช่อง % ตัดสินเอง ไม่ให้ timer สองตัวแข่งกัน
    if (!floorReady) return;
    if (amtRaw.trim() === '') return;
    const n = Number(amtRaw.replace(/[^\d.]/g, ''));
    if (!Number.isFinite(n)) return;
    const v = Math.min(installmentPrice - 1, Math.max(minAmount, Math.round(n)));
    if (v === amount && amtRaw === String(v)) return;
    const t = setTimeout(() => {
      setAmtRaw(String(v));
      setPctRaw(String(Math.round((v / installmentPrice) * 100)));
      setTypedIn(null);
      onCommitAmount(v);
    }, SETTLE_MS);
    return () => clearTimeout(t);
  }, [typedIn, amtRaw, amount, minAmount, floorReady, installmentPrice, onCommitAmount]);

  const enterCommits = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.currentTarget.blur();
    }
  };

  return (
    <>
      <span className="flex items-center gap-x-2">
        <span className="text-sm font-medium">เงินดาวน์:</span>

        <span className="inline-flex items-center gap-1">
          <input
            id="downpct-input"
            aria-label="เงินดาวน์ เป็นเปอร์เซ็นต์"
            type="number"
            inputMode="numeric"
            value={pctRaw}
            min={floorPct}
            max={MAX_DOWN_PCT}
            onChange={(e) => {
              onUserEdit();
              setTypedIn('pct');
              setPctRaw(e.target.value);
            }}
            onBlur={commitPct}
            onKeyDown={enterCommits}
            className={`${box} w-16`}
          />
          <span className="text-sm text-muted-foreground">%</span>
        </span>

        <span className="text-sm text-muted-foreground">=</span>

        <span className="inline-flex items-center gap-1">
          <span className="text-sm text-muted-foreground">฿</span>
          <input
            id="downamount-input"
            aria-label="เงินดาวน์ เป็นบาท"
            type="number"
            inputMode="numeric"
            value={amtRaw}
            min={minAmount}
            max={installmentPrice - 1}
            step={500}
            onChange={(e) => {
              onUserEdit();
              setTypedIn('amt');
              setAmtRaw(e.target.value);
            }}
            onBlur={commitAmount}
            onKeyDown={enterCommits}
            className={`${box} w-28`}
          />
        </span>
      </span>

      <p
        className={
          belowMin
            ? 'w-full text-xs text-orange-700 font-medium leading-snug'
            : 'w-full text-xs text-muted-foreground leading-snug'
        }
        role={belowMin ? 'status' : undefined}
      >
        {belowMin
          ? `ต่ำกว่าขั้นต่ำ — กำลังปรับขึ้นเป็น ${warnTarget}`
          : `พิมพ์เป็น % หรือเป็นบาทก็ได้ · ${minimumHint}`}
      </p>
    </>
  );
}

/** ตัวเลือกจำนวนงวดของผู้ให้ผ่อนแต่ละเจ้า — BESTCHOICE กับ GFIN มีงวดไม่เหมือนกัน */
function TermSelect({
  provider,
  options,
  value,
  onChange,
}: {
  provider: Provider;
  options: number[];
  value: number | null;
  onChange: (months: number) => void;
}) {
  if (options.length === 0 || value == null) return null;
  const id = `months-select-${provider.toLowerCase()}`;
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-sm font-medium leading-snug">
        จำนวนงวด
      </label>
      <NativeSelect
        wrapperClassName="max-w-full w-auto"
        id={id}
        aria-label={`จำนวนงวด ${PROVIDER_LABEL[provider]}`}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="min-h-11 rounded-md border border-border bg-background px-3 py-1 text-base md:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
      >
        {options.map((months) => (
          <option key={months} value={months}>
            {months} งวด
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}

function QuoteOption({
  label,
  query,
  term,
  badges,
}: {
  label: string;
  query: UseQueryResult<PreviewResponse, Error>;
  term: React.ReactNode;
  badges: string[];
}) {
  const highlight = useRef<HTMLDivElement>(null);
  const result = query.data;
  const settled = !query.isFetching && !query.isPending && !query.isError;
  const freeDown = settled && isFreeDown(result);
  useGSAP(
    () => {
      if (query.isFetching || query.isError || !result?.available || !window.matchMedia) return;
      const media = gsap.matchMedia();
      media.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.fromTo(
          highlight.current,
          { opacity: 1 },
          { opacity: 0, duration: 0.9, ease: 'power2.out' },
        );
      });
      return () => media.revert();
    },
    {
      dependencies: [query.dataUpdatedAt, query.isFetching, query.isError, result?.available],
      revertOnUpdate: true,
    },
  );

  return (
    <div
      className={cn(
        'relative min-h-36 overflow-hidden rounded-xl border p-4',
        freeDown ? 'border-promo/60 bg-sand-50' : 'border-border bg-card',
      )}
    >
      <div
        ref={highlight}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-primary/10 opacity-0"
      />
      <div className="relative space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <h3 className="text-sm font-semibold text-primary leading-snug">{label}</h3>
          {settled &&
            badges.map((badge) => (
              <span
                key={badge}
                className={cn(
                  'rounded-full px-2 py-0.5 text-xs font-semibold leading-snug whitespace-nowrap',
                  badge === FREE_DOWN_BADGE
                    ? 'bg-promo text-promo-foreground'
                    : 'bg-mint-tint text-brand-green-dark', // ป้ายเทียบเรท = เขียวอ่อน ตัวเขียวเข้ม 4.68:1 (ส่วน A5)
                )}
              >
                {badge}
              </span>
            ))}
        </div>
        {term}
        {query.isFetching || query.isPending ? (
          <div aria-hidden="true" className="space-y-2">
            <div className="h-8 w-2/3 animate-pulse rounded bg-muted" />
            <div className="h-4 w-1/2 animate-pulse rounded bg-muted" />
          </div>
        ) : query.isError ? (
          <>
            <p className="text-sm text-muted-foreground leading-snug">
              โหลดค่างวดไม่สำเร็จ ลองอีกครั้งได้
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => query.refetch()}
              aria-label={`ลองคำนวณ ${label} อีกครั้ง`}
            >
              ลองใหม่
            </Button>
          </>
        ) : result?.available ? (
          <>
            <p className="num text-2xl font-bold text-primary leading-snug">
              ฿{formatTHB(displayInstallment(result.monthlyPayment ?? 0))}
              <span className="text-sm font-normal"> / เดือน</span>
            </p>
            <p className="text-sm text-muted-foreground leading-snug">
              {freeDown
                ? `ไม่ต้องวางดาวน์ · ${result.months} งวด`
                : `${result.atMinimum ? 'ดาวน์ขั้นต่ำ' : 'ดาวน์'} ฿${formatTHB(result.downAmount ?? 0)} · ${result.months} งวด`}
            </p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground leading-snug">
            ยังไม่มีแผนผ่อนสำหรับตัวเลือกนี้ ลองเปลี่ยนเงินดาวน์หรืองวด
          </p>
        )}
      </div>
    </div>
  );
}

function InstallmentCalculator({
  productId,
  installmentPrice,
  initialDown,
  initialMonths,
}: Props & { installmentPrice: number }) {
  // เปิดจากการ์ดหน้ารวมสถานะ ② (สเปค 2026-11-30 หัวข้อ 6 — แทนคำตัดสิน ข1): ทั้งสองเรทเริ่มที่เงินดาวน์นั้น ไม่เกินเพดาน 90%
  // แต่ละเรทต่ำกว่าขั้นต่ำของตัวเอง → server คิดที่ขั้นต่ำ + atMinimum · ไม่นับว่าลูกค้าแก้ช่อง (downTyped / downEdited)
  const seedDown =
    initialDown != null && Number.isInteger(initialDown) && initialDown > 0
      ? Math.min(initialDown, Math.floor((installmentPrice * MAX_DOWN_PCT) / 100))
      : null;
  // งวดจากการ์ด: ใส่เป็นค่าเริ่มต้นของเรท 1 เท่านั้น — ถ้าไม่อยู่ใน allowedMonths effect ด้านล่างจัดการเอง
  const seedMonths =
    initialMonths != null && Number.isInteger(initialMonths) && initialMonths > 0
      ? initialMonths
      : INITIAL_MONTHS;
  const [months, setMonths] = useState(seedMonths);
  const [termOptions, setTermOptions] = useState<number[]>([seedMonths]);
  // GFIN: null = ยังไม่เลือก → ให้ server ใช้งวดตั้งต้นของเครื่อง (งวดเรท 2 ของราคากลาง / เพดานกติกา OVER)
  const [gfinMonths, setGfinMonths] = useState<number | null>(null);
  const [gfinTerms, setGfinTerms] = useState<{ options: number[]; defaultMonths: number | null }>({
    options: [],
    defaultMonths: null,
  });
  const [downPct, setDownPct] = useState(
    seedDown != null ? Math.round((seedDown / installmentPrice) * 100) : DEFAULT_DOWN_PCT,
  );
  const [downMode, setDownMode] = useState<'PCT' | 'AMOUNT'>(seedDown != null ? 'AMOUNT' : 'PCT');
  const [downAmountInput, setDownAmountInput] = useState<number | null>(seedDown);
  const [minDownPct, setMinDownPct] = useState(DEFAULT_DOWN_PCT);
  // เรท 2 ใช้เงินดาวน์ในช่องเมื่อเปิดด้วย ?down= หรือลูกค้าแก้ช่องแล้ว · ไม่งั้นค่าตั้งต้นของมัน (ตรงกับการ์ดสถานะ ①)
  // downTyped = ลูกค้าพิมพ์แล้ว · downEdited = ค่าที่พิมพ์ถูก commit แล้ว (ไม่ยิงคำขอเรท 2 ตั้งแต่ตัวอักษรแรก)
  const downTyped = useRef(false);
  const [downEdited, setDownEdited] = useState(false);
  const markDownTyped = useCallback(() => {
    downTyped.current = true;
  }, []);
  const commitPct = useCallback((value: number) => {
    if (downTyped.current) setDownEdited(true);
    setDownMode('PCT');
    setDownPct(value);
    setDownAmountInput(null);
  }, []);
  const commitAmount = useCallback(
    (value: number) => {
      if (downTyped.current) setDownEdited(true);
      setDownMode('AMOUNT');
      setDownAmountInput(value);
      setDownPct(Math.round((value / installmentPrice) * 100));
    },
    [installmentPrice],
  );

  const seeded = seedDown != null;
  // บาทในช่อง — ตัวเดียวกับที่ช่องบาทแสดงและที่ส่งให้เรท 2 (เรท 1 คิด % เป็นบาทด้วยสูตรเดียวกัน)
  const downBaht =
    downMode === 'AMOUNT' && downAmountInput != null
      ? downAmountInput
      : minDownAmountFromPct(installmentPrice, downPct / 100);

  const quotes = useQueries({
    queries: (['BC', 'GFIN'] as const).map((provider) => {
      const term = provider === 'BC' ? months : gfinMonths;
      // เรท 1 ใช้เงินดาวน์ในช่องเสมอ · เรท 2 ใช้เมื่อเปิดด้วย ?down= หรือลูกค้าแก้ช่องแล้ว
      const sendDown = provider === 'BC' || seeded || downEdited;
      // เรท 2 ส่งเป็นบาทเสมอ (ดาวน์เรท 2 = เท่าที่พิมพ์ ปัดขึ้นหลักร้อย — สเปค 2026-11-30) · เรท 1 ส่งบาทเฉพาะตอนพิมพ์ช่องบาท (เดิม)
      const sendBaht =
        provider === 'GFIN' ? sendDown : downMode === 'AMOUNT' && downAmountInput != null;
      return {
        queryKey: [
          'shop-installment-options',
          productId,
          installmentPrice,
          provider,
          term,
          sendDown ? downPct : null,
          sendBaht ? downBaht : null,
        ],
        queryFn: async ({ signal }: { signal: AbortSignal }) => {
          // Endpoint expects a fraction · downPct ยังส่งคู่บาท — API รุ่นเก่าคิดเรท 2 จาก %
          const params = new URLSearchParams({ productId, provider });
          if (sendDown) {
            params.set('downPct', String(downPct / 100));
            if (sendBaht) params.set('customDownAmount', String(downBaht));
          }
          if (term != null) params.set('months', String(term));
          const { data } = await api.get<PreviewResponse>(
            `/api/shop/installment-preview?${params}`,
            {
              signal,
            },
          );
          return data;
        },
        retry: false,
      };
    }),
  });
  const bcResult = quotes[0].data;
  const gfinResult = quotes[1].data;
  const loading = quotes.some((query) => query.isFetching || query.isPending);
  const hasError = quotes.some((query) => query.isError);
  const anyAvailable = quotes.some((query) => query.data?.available);
  // ขั้นต่ำของเรท 2 ไม่ขึ้นกับเงินดาวน์ที่ส่ง — จำค่าล่าสุดไว้ ช่องไม่กระพริบระหว่างคำขอใหม่
  const [gfinMin, setGfinMin] = useState<number | null>(null);
  const [gfinSeen, setGfinSeen] = useState(false);
  useEffect(() => {
    if (!gfinResult) return;
    setGfinMin(
      gfinResult.available && gfinResult.minDownAmount != null ? gfinResult.minDownAmount : null,
    );
    setGfinSeen(true);
  }, [gfinResult]);
  const gfinErrored = quotes[1].isError;
  useEffect(() => {
    if (gfinErrored) setGfinSeen(true);
  }, [gfinErrored]);
  // ดาวน์ขั้นต่ำรายรุ่นของเรท 1 — จำค่าล่าสุดไว้ ช่อง/ข้อความไม่กระพริบกลับเป็น % ระหว่างคำขอ BC ใหม่
  const [bcModelMin, setBcModelMin] = useState<number | null>(null);
  useEffect(() => {
    if (bcResult) setBcModelMin(bcResult.minDownAmount ?? null);
  }, [bcResult]);
  useEffect(() => {
    const bcMinPct = bcResult?.minDownPct;
    if (bcMinPct == null) return;
    setMinDownPct(bcMinPct);
    // ไม่ได้เปิดด้วย ?down= และลูกค้ายังไม่พิมพ์ → ขึ้นเป็นขั้นต่ำเรท 1 (เรท 2 ไม่กระทบ — ยังไม่ส่งดาวน์จนกว่าจะแก้ช่อง)
    if (seeded || downTyped.current) return;
    const modelFloor = bcResult?.minDownAmount;
    if (modelFloor != null && modelFloor > minDownAmountFromPct(installmentPrice, bcMinPct / 100)) {
      // ดาวน์ขั้นต่ำรายรุ่น (ราคากลาง) สูงกว่า % — ช่องเป็นบาทนั้น เรท 1 ขอใหม่ที่บาทนั้น (ไม่มีป้าย)
      setDownMode('AMOUNT');
      setDownAmountInput(modelFloor);
      setDownPct(Math.round((modelFloor / installmentPrice) * 100));
      return;
    }
    if (downMode === 'PCT') setDownPct((p) => Math.max(p, bcMinPct));
  }, [bcResult?.minDownPct, bcResult?.minDownAmount, seeded, downMode, installmentPrice]);
  // เลือกได้เฉพาะงวดที่ตั้งค่าดอกเบี้ยมีอัตรา · งวดที่เลือกอยู่ไม่มีแล้ว → 12 ถ้ามี ไม่งั้นงวดแรก
  useEffect(() => {
    const allowed = bcResult?.allowedMonths;
    if (!allowed || allowed.length === 0) return;
    setTermOptions(allowed);
    setMonths((current) =>
      allowed.includes(current) ? current : allowed.includes(12) ? 12 : allowed[0],
    );
  }, [bcResult?.allowedMonths]);
  // งวดของ GFIN มาจากคำตอบ GFIN (ไม่ใช่งวดของตั้งค่าดอกเบี้ย BESTCHOICE)
  useEffect(() => {
    const allowed = gfinResult?.allowedMonths;
    if (!allowed || allowed.length === 0) return;
    setGfinTerms({ options: allowed, defaultMonths: gfinResult?.defaultMonths ?? null });
    setGfinMonths((current) => (current == null || allowed.includes(current) ? current : null));
  }, [gfinResult?.allowedMonths, gfinResult?.defaultMonths]);
  // ขั้นต่ำเรท 1 เป็นบาท: % ของตั้งค่าดอกเบี้ย หรือดาวน์รายรุ่นที่ server ส่งมา (ค่าที่มากกว่า · API รุ่นเก่าไม่มี = %)
  const pctMinAmount = minDownAmountFromPct(installmentPrice, minDownPct / 100);
  const bcMinAmount = Math.max(pctMinAmount, bcModelMin ?? 0);
  // ช่องเงินดาวน์ช่องเดียวใช้ร่วมสองเรท: ขั้นต่ำของช่อง = ขั้นต่ำที่ต่ำกว่าของสองเรท (สเปค 2026-11-30 หัวข้อ 6)
  const floorAmount = gfinMin != null ? Math.min(bcMinAmount, gfinMin) : bcMinAmount;
  // ขั้นต่ำเป็น % = % ของเรท 1 เมื่อขั้นต่ำเท่าขั้นต่ำ % · ไม่งั้น % จำนวนเต็มที่เล็กที่สุดที่ปัดแล้วถึงขั้นต่ำบาท
  let floorPct = minDownPct;
  if (floorAmount !== pctMinAmount) {
    floorPct = floorAmount < pctMinAmount ? 0 : minDownPct;
    while (
      floorPct < MAX_DOWN_PCT &&
      minDownAmountFromPct(installmentPrice, floorPct / 100) < floorAmount
    ) {
      floorPct += 1;
    }
  }
  // คิดเรท 2 ไม่ได้ (หรือ API รุ่นเก่า) = ข้อความของเรท 1 อย่างเดียว · ขั้นต่ำรายรุ่นบอกเป็นบาท
  const minimumHint =
    gfinMin != null
      ? `ขั้นต่ำ เรท 1 ฿${formatNumber(bcMinAmount)} · เรท 2 ${
          gfinMin === 0 ? 'ไม่ต้องวางดาวน์' : `฿${formatNumber(gfinMin)}`
        }`
      : bcMinAmount > pctMinAmount
        ? `ขั้นต่ำ ฿${formatNumber(bcMinAmount)}`
        : `ขั้นต่ำ ${minDownPct}% (฿${formatNumber(bcMinAmount)})`;

  return (
    <Card>
      <CardHeader>
        <CardTitle>เลือกการผ่อน</CardTitle>
      </CardHeader>
      <CardBody className="space-y-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <DownPaymentInput
            installmentPrice={installmentPrice}
            floorPct={floorPct}
            floorAmount={floorAmount}
            floorReady={gfinSeen}
            minimumHint={minimumHint}
            pct={downPct}
            amount={downBaht}
            onCommitPct={commitPct}
            onCommitAmount={commitAmount}
            onUserEdit={markDownTyped}
          />
        </div>
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground leading-snug">
          {loading
            ? 'กำลังคำนวณค่างวดล่าสุด…'
            : hasError
              ? 'โหลดค่างวดบางรายการไม่สำเร็จ กดลองใหม่ได้'
              : anyAvailable
                ? 'อัปเดตค่างวดตามตัวเลือกแล้ว'
                : 'ยังไม่มีแผนผ่อนสำหรับตัวเลือกนี้'}
        </p>
        <div aria-label="ผลคำนวณค่างวด" aria-busy={loading} className="grid gap-3 md:grid-cols-2">
          <QuoteOption
            label={PROVIDER_LABEL.BC}
            query={quotes[0]}
            badges={compareBadges(bcResult, gfinResult)}
            term={
              <TermSelect provider="BC" options={termOptions} value={months} onChange={setMonths} />
            }
          />
          <QuoteOption
            label={PROVIDER_LABEL.GFIN}
            query={quotes[1]}
            badges={compareBadges(gfinResult, bcResult)}
            term={
              <TermSelect
                provider="GFIN"
                options={gfinTerms.options}
                value={gfinMonths ?? gfinTerms.defaultMonths ?? gfinResult?.months ?? null}
                onChange={setGfinMonths}
              />
            }
          />
        </div>
        <p className="text-xs text-muted-foreground leading-snug">
          ค่างวดข้างต้นเป็นการประมาณการ — ราคาจริงเป็นไปตามสัญญาที่ลงนาม
        </p>
        <Button asChild variant="primary" size="lg">
          <a
            href={lineOaMessageUrl(`สนใจผ่อนเครื่องนี้ ${productShareUrl(productId)}`)}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle className="size-4" aria-hidden="true" />
            ทักแชทผ่อนเครื่องนี้
          </a>
        </Button>
      </CardBody>
    </Card>
  );
}

export function InstallmentCalculatorCard(props: Props) {
  if (!props.installmentPrice) return null;
  // A different physical device starts with its own quote and input state.
  return (
    <InstallmentCalculator
      key={props.productId}
      {...props}
      installmentPrice={props.installmentPrice}
    />
  );
}
