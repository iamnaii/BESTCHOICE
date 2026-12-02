import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Button, Card, CardBody, Input } from '@/components';
import { PortalPage } from '@/components/contract/PortalPage';
import { PORTAL_ACTION_LINK, PhoneLink } from '@/components/contract/PortalLinks';
import type { VerifyRouteState } from '@/components/contract/PortalGate';
import { useCountdown } from '@/hooks/useCountdown';
import { useRequestOtp, useShopAccountSession, useVerifyOtp } from '@/hooks/useShopAccount';
import { CheckCircle2, ChevronLeft } from '@/lib/icons';
import { PORTAL_PHONES, portalCopy } from '@/lib/portal-copy';
import { classifyOtpError } from '@/lib/portal-errors';
import {
  formatCountdown,
  isValidPhoneInput,
  maskThaiPhone,
  normalizePhoneInput,
} from '@/lib/portal-format';
import { takeReturnRef } from '@/lib/portal-storage';

const c = portalCopy.verify;
/** ช่วงพักของ API (60 วินาทีต่อแถว PENDING) — ซ่อนปุ่มขอรหัสใหม่ระหว่างนี้ */
const RESEND_COOLDOWN_MS = 60_000;

type Panel = 'form' | 'expired' | 'budget' | 'locked';
type Step = 'phone' | 'code';
type Where = 'phone' | 'code';

/** หัวข้อของกล่องสถานะ — รับโฟกัสเมื่อกล่องแทนฟอร์ม (โปรแกรมอ่านหน้าจออ่านทันที) */
function PanelHeading({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <h2 ref={ref} tabIndex={-1} className="font-head text-lg font-bold text-primary outline-none">
      {children}
    </h2>
  );
}

function StepLabel({ children }: { children: ReactNode }) {
  return <p className="text-xs font-semibold text-muted-foreground">{children}</p>;
}

export default function VerifyPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = (location.state ?? null) as VerifyRouteState | null;
  const phoneId = useId();
  const codeId = useId();
  const rememberId = useId();
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const codeInputRef = useRef<HTMLInputElement>(null);

  const [panel, setPanel] = useState<Panel>(routeState?.reason === 'expired' ? 'expired' : 'form');
  const [step, setStep] = useState<Step>('phone');
  const [phoneInput, setPhoneInput] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [remember, setRemember] = useState(true);
  const [resendAt, setResendAt] = useState<number | null>(null);
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  const [focusPhone, setFocusPhone] = useState(false);

  const requestOtp = useRequestOtp();
  const verifyOtp = useVerifyOtp();
  const resendLeft = useCountdown(resendAt);
  const lockLeft = useCountdown(lockedUntil);

  // review M2 — มี session อยู่แล้ว (จำเครื่อง 30 วัน · ที่คั่นหน้า · พิมพ์ URL เอง) = ไปต่อทันที ไม่ให้ขอรหัสใหม่
  // (ขอ OTP ขณะถือ cookie ที่ยังใช้ได้ = API ยกเลิก session นั้น + กินโควตา SMS) · ระหว่างถามแสดงฟอร์มตามปกติ (ไม่มีหน้าโหลดคั่น)
  // `!isFetching` = ไม่เชื่อค่าเก่าในแคช · `verifyOtp.isIdle` = หลังยืนยันสำเร็จ hook เติม session เอง ให้ onSuccess ของการยืนยันนำทาง
  // ref กันนำทางซ้ำ (StrictMode เรียก effect สองรอบ — รอบสอง takeReturnRef ได้ null แล้วจะทับไปหน้าสัญญา)
  const session = useShopAccountSession();
  const alreadyVerified = session.isSuccess && !session.isFetching && verifyOtp.isIdle;
  const redirected = useRef(false);
  const checkingSession = useRef(false);
  // กันกดซ้ำแบบทันที — isPending อัปเดตหลัง render จึงกัน click สองครั้งใน event loop เดียวกันไม่ได้
  const requesting = useRef(false);
  const verifying = useRef(false);
  useEffect(() => {
    if (!alreadyVerified || redirected.current) return;
    redirected.current = true;
    goToPortal();
  }, [alreadyVerified]);

  useEffect(() => {
    if (step === 'code' && panel === 'form') codeInputRef.current?.focus();
  }, [step, panel]);

  useEffect(() => {
    if (focusPhone && panel === 'form' && step === 'phone') {
      phoneInputRef.current?.focus();
      setFocusPhone(false);
    }
  }, [focusPhone, panel, step]);

  function handleOtpError(err: unknown, where: Where) {
    const e = classifyOtpError(err);
    switch (e.kind) {
      case 'budget':
        setPanel('budget');
        return;
      case 'locked':
        setLockedUntil(Date.now() + e.waitSeconds * 1_000);
        setPanel('locked');
        return;
      case 'wrong':
        setCode('');
        setCodeError(c.wrongCode(e.remaining));
        codeInputRef.current?.focus();
        return;
      case 'restart':
        setCode('');
        setResendAt(null);
        setCodeError(e.message);
        return;
      case 'cooldown':
        if (where === 'code') {
          setResendAt(Date.now() + e.waitSeconds * 1_000);
          setCodeError(e.message);
        } else {
          setPhoneError(e.message);
        }
        return;
      default:
        if (where === 'phone') setPhoneError(e.message);
        else setCodeError(e.message);
    }
  }

  function sendCode(phone: string, where: Where) {
    if (requestOtp.isPending || requesting.current) return;
    requesting.current = true;
    requestOtp.mutate(phone, {
      onSettled: () => {
        requesting.current = false;
      },
      onSuccess: () => {
        setSentTo(phone);
        setStep('code');
        setPanel('form');
        setCode('');
        setCodeError(null);
        setPhoneError(null);
        setResendAt(Date.now() + RESEND_COOLDOWN_MS);
      },
      onError: (err) => handleOtpError(err, where),
    });
  }

  async function onSubmitPhone(event: FormEvent) {
    event.preventDefault();
    // กันกดซ้ำ (Enter สองครั้ง) — ปุ่ม loading ของ Button ไม่ได้ disabled จริง
    if (requestOtp.isPending || checkingSession.current) return;
    const phone = normalizePhoneInput(phoneInput);
    if (!isValidPhoneInput(phone)) {
      setPhoneError(c.phoneInvalid);
      phoneInputRef.current?.focus();
      return;
    }
    setPhoneError(null);
    // ผลเช็ค session ยังไม่กลับ — รอก่อน ถ้ามี session ใช้ได้แล้วอย่าขอรหัส (ขอ OTP ทับ cookie ที่ใช้ได้ = ยกเลิก session + เสียโควตา SMS)
    if (session.isPending || session.isFetching) {
      checkingSession.current = true;
      try {
        const result = await session.refetch();
        if (result.isSuccess) {
          if (!redirected.current) {
            redirected.current = true;
            goToPortal();
          }
          return;
        }
      } finally {
        checkingSession.current = false;
      }
    }
    sendCode(phone, 'phone');
  }

  function onSubmitCode(event: FormEvent) {
    event.preventDefault();
    if (verifyOtp.isPending || verifying.current) return;
    if (!/^\d{6}$/.test(code)) {
      setCodeError(c.codeInvalid);
      codeInputRef.current?.focus();
      return;
    }
    setCodeError(null);
    verifying.current = true;
    verifyOtp.mutate(
      { otp: code, remember },
      {
        onSettled: () => {
          verifying.current = false;
        },
        onSuccess: () => goToPortal(),
        onError: (err) => handleOtpError(err, 'code'),
      },
    );
  }

  /** ยืนยันแล้ว / มี session อยู่แล้ว — มีเลขติดตามการชำระค้าง = หน้าผลชำระ · ไม่งั้นหน้าสัญญา */
  function goToPortal() {
    const ref = takeReturnRef();
    if (ref) navigate('/contract/pay', { replace: true, state: { trackingId: ref } });
    else navigate('/contract', { replace: true });
  }

  function backToPhone() {
    setPanel('form');
    setStep('phone');
    setLockedUntil(null);
    setFocusPhone(true);
  }

  const showHero = panel !== 'form' || step === 'phone';
  const phoneHintId = `${phoneId}-hint`;
  const phoneErrorId = `${phoneId}-error`;
  const codeErrorId = `${codeId}-error`;
  const rememberHintId = `${rememberId}-hint`;

  return (
    <PortalPage
      title={portalCopy.titles.verify}
      eyebrow={showHero ? c.eyebrow : undefined}
      heading={showHero ? c.title : undefined}
      lead={showHero ? c.lead : undefined}
    >
      {panel === 'expired' && (
        <Card variant="plain">
          <CardBody className="space-y-3">
            <PanelHeading>{c.expiredTitle}</PanelHeading>
            <p className="text-sm text-muted-foreground">{c.expiredBody}</p>
            <Button type="button" size="lg" fullWidth onClick={backToPhone}>
              {c.expiredCta}
            </Button>
          </CardBody>
        </Card>
      )}

      {panel === 'budget' && (
        <Card variant="plain">
          <CardBody className="space-y-3">
            <PanelHeading>{c.budgetTitle}</PanelHeading>
            <p className="text-sm text-foreground">
              {c.budgetBody} <PhoneLink phone={PORTAL_PHONES.finance} />
            </p>
            <p className="text-sm text-muted-foreground">{c.budgetNote}</p>
          </CardBody>
        </Card>
      )}

      {panel === 'locked' && (
        <Card variant="plain">
          <CardBody className="space-y-3">
            <PanelHeading>{c.lockedTitle}</PanelHeading>
            <p className="text-sm text-muted-foreground">{c.lockedBody}</p>
            {lockLeft > 0 ? (
              <p className="text-sm font-semibold text-foreground" aria-live="off">
                {c.resendIn(formatCountdown(lockLeft))}
              </p>
            ) : (
              <Button type="button" size="lg" fullWidth onClick={backToPhone}>
                {c.resendCta}
              </Button>
            )}
          </CardBody>
        </Card>
      )}

      {panel === 'form' && step === 'phone' && (
        <>
          <Card variant="plain">
            <CardBody>
              <form noValidate onSubmit={onSubmitPhone} className="space-y-4">
                <div className="space-y-1">
                  <StepLabel>{c.stepPhone}</StepLabel>
                  <h2 className="font-head text-lg font-bold text-primary">{c.phoneHeading}</h2>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor={phoneId} className="text-sm font-medium text-foreground">
                    {c.phoneLabel}
                  </label>
                  <Input
                    ref={phoneInputRef}
                    id={phoneId}
                    variant="lg"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    aria-invalid={phoneError ? true : undefined}
                    aria-describedby={phoneError ? `${phoneHintId} ${phoneErrorId}` : phoneHintId}
                  />
                  <p id={phoneHintId} className="text-xs text-muted-foreground">
                    {c.phoneHint}
                  </p>
                  {phoneError && (
                    <p id={phoneErrorId} role="alert" className="text-sm text-destructive">
                      {phoneError}
                    </p>
                  )}
                </div>
                <Button
                  type="submit"
                  size="lg"
                  fullWidth
                  loading={requestOtp.isPending}
                  disabled={requestOtp.isPending}
                >
                  {c.sendCta}
                </Button>
                <p className="text-xs text-muted-foreground">{c.sendNote}</p>
              </form>
            </CardBody>
          </Card>

          <section aria-labelledby={`${phoneId}-benefits`} className="space-y-3">
            <h2
              id={`${phoneId}-benefits`}
              className="font-head text-base font-semibold text-primary"
            >
              {c.benefitsTitle}
            </h2>
            <ul className="space-y-2">
              {c.benefits.map((benefit) => (
                <li key={benefit} className="flex items-start gap-2 text-sm text-foreground">
                  <CheckCircle2
                    className="mt-0.5 size-4 text-brand-green-dark"
                    aria-hidden="true"
                  />
                  <span>{benefit}</span>
                </li>
              ))}
            </ul>
            <p className="text-sm text-muted-foreground">{c.lineNote}</p>
          </section>
        </>
      )}

      {panel === 'form' && step === 'code' && (
        <Card variant="plain">
          <CardBody>
            <form noValidate onSubmit={onSubmitCode} className="space-y-4">
              <button type="button" onClick={backToPhone} className={PORTAL_ACTION_LINK}>
                <ChevronLeft className="size-4" aria-hidden="true" />
                {c.changePhone}
              </button>
              <div className="space-y-1">
                <StepLabel>{c.stepCode}</StepLabel>
                <p className="text-sm font-semibold text-brand-green-dark">{c.codeHeading}</p>
                <h1 className="font-head text-2xl font-bold text-primary">{c.codeTitle}</h1>
                <p className="text-sm text-muted-foreground">{c.sentTo(maskThaiPhone(sentTo))}</p>
              </div>
              <div className="space-y-1.5">
                <label htmlFor={codeId} className="text-sm font-medium text-foreground">
                  {c.codeLabel}
                </label>
                <Input
                  ref={codeInputRef}
                  id={codeId}
                  variant="lg"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="font-head text-xl tracking-widest"
                  aria-invalid={codeError ? true : undefined}
                  aria-describedby={codeError ? codeErrorId : undefined}
                />
                {codeError && (
                  <p id={codeErrorId} role="alert" className="text-sm text-destructive">
                    {codeError}
                  </p>
                )}
              </div>
              <label
                htmlFor={rememberId}
                className="flex min-h-11 cursor-pointer items-start gap-3"
              >
                <input
                  id={rememberId}
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  aria-labelledby={`${rememberId}-text`}
                  aria-describedby={rememberHintId}
                  className="mt-0.5 size-5 shrink-0 accent-primary"
                />
                <span className="block space-y-1">
                  <span
                    id={`${rememberId}-text`}
                    className="block text-sm font-semibold text-foreground"
                  >
                    {c.remember}
                  </span>
                  <span id={rememberHintId} className="block text-xs text-muted-foreground">
                    {c.rememberHint}
                  </span>
                </span>
              </label>
              <Button
                type="submit"
                size="lg"
                fullWidth
                loading={verifyOtp.isPending}
                disabled={verifyOtp.isPending}
              >
                {c.verifyCta}
              </Button>
              {resendLeft > 0 ? (
                <p className="text-center text-sm text-muted-foreground" aria-live="off">
                  {c.resendIn(formatCountdown(resendLeft))}
                </p>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  fullWidth
                  loading={requestOtp.isPending}
                  disabled={requestOtp.isPending}
                  onClick={() => sendCode(sentTo, 'code')}
                >
                  {c.resendCta}
                </Button>
              )}
              <p className="text-center text-sm text-muted-foreground">
                {c.noSmsLead} <PhoneLink phone={PORTAL_PHONES.finance} />
              </p>
            </form>
          </CardBody>
        </Card>
      )}
    </PortalPage>
  );
}
