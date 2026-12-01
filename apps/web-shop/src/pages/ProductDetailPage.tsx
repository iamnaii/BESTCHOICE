import { useEffect, useState } from 'react';
import { useParams, useSearchParams, Link, Navigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { AxiosError } from 'axios';
import { MessageCircle, Phone, Share2 } from '@/lib/icons';
import { api } from '@/lib/api';
import {
  copy,
  shopInfo,
  lineOaMessageUrl,
  lineProductPrefill,
  messengerRefUrl,
  productShareUrl,
} from '@/lib/copy';
import { useTrackEvent } from '@/hooks/useTrackEvent';
import { usePageMeta } from '@/hooks/usePageMeta';
import ShopLayout from '@/components/layout/ShopLayout';
import { InstallmentCalculatorCard } from '@/components/InstallmentCalculatorCard';
import type { ProductUnit } from '@/types/product';
import { Breadcrumb, type Crumb } from '@/components/catalog/Breadcrumb';
import {
  absoluteUrl,
  buildBreadcrumbJsonLd,
  buildProductJsonLd,
  jsonLdForScript,
  modelPageUrl,
  productPageUrl,
} from '@/lib/product-json-ld';
import { buildProductMetaDescription, buildProductMetaTitle } from '@/lib/product-meta';
import { SpecTable } from '@/components/catalog/SpecTable';
import { UnitPicker } from '@/components/catalog/UnitPicker';
import { ProductGallery } from '@/components/catalog/ProductGallery';
import { WarrantyDetails } from '@/components/catalog/WarrantyDetails';
import { deviceOriginLabel, type DeviceOrigin } from '@/lib/device-origin';
import { RelatedSection } from '@/components/catalog/RelatedSection';
import { StockIndicator } from '@/components/catalog/StockIndicator';
import { parseDownParam, parseMonthsParam } from './catalog-params';
import {
  Container,
  Section,
  Stack,
  Button,
  Badge,
  TrustStrip,
  Skeleton,
  StickyBottomBar,
  StickyBottomBarSpacer,
} from '@/components';
import { formatNumber } from '@/lib/format';

interface ProductDetail {
  shopWarrantyDays?: number;
  warrantyTerms?: string;
  deviceOrigin?: DeviceOrigin | null;
  id: string;
  brand: string;
  model: string;
  storage?: string;
  color?: string;
  category: string;
  condition: 'NEW' | 'USED';
  description?: string;
  gallery: string[];
  gallery360: string[];
  tiers: Record<string, { minPrice: number; maxPrice: number; units: ProductUnit[] }>;
  cashPrice: number | null;
  installmentPrice: number | null;
  /** slug ของหน้ารุ่น — API รุ่นเก่าไม่ส่ง */
  modelSlug?: string | null;
}

// หัวข้อของหน้า "ไม่พบสินค้า" — ใช้เป็น title ของแท็บด้วย (ข้อความเดียวกับที่ลูกค้าเห็นบนหน้า)
const PRODUCT_GONE_TITLE = 'สินค้านี้ไม่พร้อมขายบนเว็บ';

function conditionVariant(g: string): 'condition-a' | 'condition-b' | 'condition-c' {
  return g === 'A' ? 'condition-a' : g === 'B' ? 'condition-b' : 'condition-c';
}

function conditionDescription(g: string): string {
  if (g === 'D') return 'เกรด D';
  return g === 'A'
    ? copy.product.conditionAFull
    : g === 'B'
      ? copy.product.conditionBFull
      : copy.product.conditionCFull;
}

export default function ProductDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  // เงินดาวน์ที่ลูกค้าพิมพ์ในหน้ารวม (ลิงก์จากการ์ดสถานะ ②) — ใช้กับเรท 1 ตอนเปิดหน้าเท่านั้น (คำตัดสิน ข1)
  const initialDown = parseDownParam(searchParams.get('down'));
  // จำนวนงวดที่การ์ดแสดง (`?months=`) — เรท 1 เปิดที่งวดนั้น เรท 2 ไม่เกี่ยว
  const initialMonths = parseMonthsParam(searchParams.get('months'));
  const track = useTrackEvent();
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);

  // Related links keep this page mounted; reset the selected device on navigation.
  // The keyed gallery independently resets photos, zoom and 360 mode per device.
  useEffect(() => {
    setSelectedUnitId(null);
  }, [id]);

  const { data, isLoading, isError, isFetching, error, refetch } = useQuery({
    queryKey: ['shop-product', id],
    queryFn: () => api.get(`/api/shop/products/${id}`).then((r) => r.data as ProductDetail),
    enabled: !!id,
    // B0: 404 (readiness-filtered/sold-out) is a real, permanent outcome — never retry
    // it. Transient errors (429 from
    // ShopBotDefenseGuard, 5xx, network hiccup) get 2 retries with backoff before the
    // generic error branch below offers a manual "ลองใหม่".
    retry: (failureCount, err) => (err as AxiosError)?.response?.status !== 404 && failureCount < 2,
  });

  // Fix round 1/5: only 404 means "this product is really gone" — other errors
  // (bot-defense 429, 5xx, network) must NOT show the same "ขายไปแล้ว" copy.
  const notFound = (error as AxiosError | null)?.response?.status === 404;

  // page handle ของ Messenger มาจาก IntegrationConfig (เจ้าของกรอกเองได้จากหน้า
  // Settings) ไม่ใช่ค่าคงที่ในซอร์ส — ยังไม่ตั้งค่า = ปุ่มถูกซ่อนโดยไม่พังหน้า
  const { data: shopConfig } = useQuery({
    queryKey: ['shop', 'public-config', 'shop'],
    queryFn: () =>
      api
        .get<{ facebookPageHandle: string | null }>('/api/shop/public-config/shop')
        .then((r) => r.data),
    staleTime: 5 * 60 * 1000,
  });

  // Computed null-safely so this can sit above the early return below and
  // keep the installment-preview query (which re-keys off the selected
  // unit) unconditional per rules-of-hooks.
  const flatUnits: ProductUnit[] = data ? Object.values(data.tiers).flatMap((t) => t.units) : [];
  const cheapest = flatUnits.reduce<ProductUnit | undefined>(
    (min, u) => (min == null || u.cashPrice < min.cashPrice ? u : min),
    undefined,
  );
  // Falling back to `id` matters now that the grid lists second-hand stock one
  // card per device: /products/<thatDeviceId> must open on THAT device.
  const selectedUnit = flatUnits.find((u) => u.id === (selectedUnitId ?? id)) ?? cheapest;

  // หน้ารุ่นของเครื่องนี้ (ผลตรวจ SEO ข้อ 9) — API รุ่นเก่าไม่ส่ง modelSlug = ทำงานแบบเดิมทุกอย่าง
  const modelPath = data?.modelSlug ? `/products/${data.modelSlug}` : null;
  // ลิงก์ของเครื่องที่ขายแล้ว (ไม่อยู่ในรายการพร้อมขาย) พาไปหน้ารุ่น — ตามที่หน้าแผนบอกเจ้าของ
  const requestedGone = !!data && !flatUnits.some((u) => u.id === id);

  // Real "ผ่อนเริ่ม" figure from the pricing engine (12 งวด ที่ดาวน์ขั้นต่ำเรท 1 —
  // % ของตั้งค่าดอกเบี้ย หรือดาวน์รายรุ่นของราคากลางที่ server ยกให้ · ตัวเดียวกับเครื่องคิดด้านล่าง)
  // — never estimate with a made-up multiplier.
  // Re-keyed by the selected unit so the hero figure stays in sync with the
  // unit picker instead of a page-level representative price.
  const previewId = selectedUnit?.id ?? id;
  const { data: preview } = useQuery({
    queryKey: ['shop-product-preview', previewId],
    queryFn: () =>
      api
        .get(
          `/api/shop/installment-preview?productId=${previewId}&months=12&downPct=0.15&provider=BC`,
        )
        .then((r) => r.data as { available: boolean; monthlyPayment?: number }),
    enabled: !!previewId && !!selectedUnit?.installmentPrice,
  });

  useEffect(() => {
    // เครื่องที่ขายไปแล้วและกำลังพาไปหน้ารุ่น ไม่นับเป็นการดูสินค้า (หน้ารุ่นนับของมันเอง)
    if (data && id && !(modelPath && requestedGone)) {
      const productName = [data.brand, data.model, data.storage].filter(Boolean).join(' ');
      const price =
        typeof data.cashPrice === 'number' && Number.isFinite(data.cashPrice) && data.cashPrice > 0
          ? data.cashPrice
          : undefined;
      track({
        name: 'view_product',
        productId: id,
        ...(productName ? { productName } : {}),
        ...(price !== undefined ? { price } : {}),
      });
    }
  }, [data, id, track, modelPath, requestedGone]);

  // Hook must run every render (rules-of-hooks) — call before the loading
  // early-return below, with an undefined title while data hasn't arrived
  // yet (hook design tolerates that and swaps in the real name on re-render).
  // ชื่อ ราคา รูป ของเครื่องที่เลือก — ตัวเดียวกับหัวข้อ, ราคาที่โชว์ และ JSON-LD (ใช้ทั้งใน meta และบนหน้า)
  const displayName = data
    ? [data.brand, data.model, data.storage, selectedUnit?.color ?? data.color]
        .filter(Boolean)
        .join(' ')
    : '';
  const price = selectedUnit?.cashPrice ?? null;
  // รูปตามเครื่องที่เลือก — ถอยไปใช้รูประดับรุ่นเมื่อเครื่องนั้นยังไม่มีรูปของตัวเอง
  const unitGallery = selectedUnit?.gallery ?? [];
  const gallery = unitGallery.length > 0 ? unitGallery : (data?.gallery ?? []);
  const metaInput = data
    ? {
        name: displayName,
        condition: data.condition,
        batteryHealth: selectedUnit?.batteryHealth,
        shopWarrantyDays: (selectedUnit ?? data).shopWarrantyDays,
        price,
      }
    : null;
  const metaTitle = metaInput ? buildProductMetaTitle(metaInput) : undefined;
  const metaDescription = metaInput ? buildProductMetaDescription(metaInput) : undefined;
  // สินค้าที่ API ตอบ 404: Hosting ยังตอบ 200 (rewrite ** → spa-shell.html) ⇒ บอก crawler ด้วย
  // noindex + title ของหน้านี้เอง ไม่ใช่ title ของหน้าแรก. error ชั่วคราว (429/5xx) ไม่ติด noindex
  const isGone = isError && !data && notFound;
  usePageMeta(isGone ? PRODUCT_GONE_TITLE : metaTitle, metaDescription, {
    noindex: isGone,
    image: gallery[0] ? absoluteUrl(gallery[0]) : undefined,
    // canonical ของหน้าเครื่องชี้หน้ารุ่น — Google เก็บหน้ารุ่นหน้าเดียวแทนหน้าเครื่องที่เกือบซ้ำกัน
    canonicalPath: modelPath ?? undefined,
  });

  // B0: head query ของ getProductDetail ผ่าน readiness แล้ว → controller ตอบ 404 ได้จริง
  // ถ้ายังรวม error เข้ากับ loading ลิงก์ที่ส่งลูกค้าจะเป็น Skeleton หมุนค้างตลอดกาล
  //
  // Fix round 1/5 [Important 1]: `isError` alone เหมารวมทุก error (403/429 บอทดีเฟนส์,
  // 5xx, เน็ตหลุด) ว่าเป็น "สินค้าขายไปแล้ว" — ผิด. แยกด้วย `notFound` (403/429/5xx เข้าการ์ด
  // error ทั่วไปพร้อมปุ่มลองใหม่แทน) และเช็ค `!data` กันไม่ให้ refetchOnReconnect ที่พังชั่วคราว
  // ไล่ที่หน้าสินค้าที่กำลังโชว์อยู่ (data ยังอยู่ใน cache) ออกไปเป็นหน้า error ทั้งที่ข้อมูลพร้อมอยู่แล้ว.
  if (isError && !data) {
    return (
      <ShopLayout>
        <Container className="py-16">
          <div className="mx-auto max-w-md rounded-2xl border border-border bg-card p-8 text-center leading-snug">
            {notFound ? (
              <>
                <h1 className="text-xl font-semibold text-foreground">{PRODUCT_GONE_TITLE}</h1>
                <p className="mt-2 text-sm text-muted-foreground">
                  เครื่องนี้อาจขายไปแล้ว หรือข้อมูลยังไม่ครบสำหรับขายออนไลน์ — ทักแชทมาได้เลย
                  ทีมงานช่วยหาเครื่องรุ่นเดียวกันให้ครับ
                </p>
                <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
                  <Button asChild variant="cta" size="lg">
                    <a
                      href={lineOaMessageUrl(`สนใจสินค้ารหัส ${id ?? ''} ครับ/ค่ะ`)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      ทักแชทสอบถาม
                    </a>
                  </Button>
                  <Button asChild variant="outline" size="lg">
                    <Link to="/products">ดูสินค้าทั้งหมด</Link>
                  </Button>
                </div>
              </>
            ) : (
              <>
                <h1 className="text-xl font-semibold text-foreground">{copy.common.error}</h1>
                <p className="mt-2 text-sm text-muted-foreground">
                  โหลดข้อมูลสินค้าไม่สำเร็จ อาจเป็นเพราะเน็ตหลุดหรือระบบขัดข้องชั่วคราว
                  ลองใหม่อีกครั้งได้เลย
                </p>
                <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
                  <Button
                    variant="primary"
                    size="lg"
                    onClick={() => refetch()}
                    disabled={isFetching}
                    loading={isFetching}
                  >
                    {copy.common.retry}
                  </Button>
                  <Button asChild variant="outline" size="lg">
                    <Link to="/products">ดูสินค้าทั้งหมด</Link>
                  </Button>
                </div>
              </>
            )}
          </div>
        </Container>
      </ShopLayout>
    );
  }

  if (isLoading || !data) {
    return (
      // โครงเดียวกับหน้าจริงทุกระยะ (ส่วน B6): แถบเส้นทาง + รูปจัตุรัส + แถวรูปย่อ 5 ช่อง —
      // รูปจริงขึ้นแทนที่โดยไม่ดันเนื้อหาให้เลื่อน
      <ShopLayout mobileFloatingContact={false}>
        <Container className="py-6 md:py-8">
          <Skeleton className="h-5 w-48 rounded-full" />
          <div className="grid md:grid-cols-2 gap-8 leading-snug mt-3">
            <div className="space-y-3">
              <Skeleton className="aspect-square w-full rounded-2xl" />
              <div className="grid grid-cols-5 gap-2" aria-hidden="true">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="aspect-square min-h-11 rounded-xl" />
                ))}
              </div>
            </div>
            <div className="space-y-4">
              <Skeleton className="h-8 w-3/4" />
              <Skeleton className="h-6 w-1/2" />
              <Skeleton className="h-10 w-1/3" />
              <Skeleton className="h-20 w-full" />
            </div>
          </div>
        </Container>
      </ShopLayout>
    );
  }

  if (modelPath && requestedGone) return <Navigate to={modelPath} replace />;

  const monthlyFrom =
    preview?.available && preview.monthlyPayment ? Math.ceil(preview.monthlyPayment) : null;
  const gradeKeys = selectedUnit?.conditionGrade && ['A', 'B', 'C', 'D'].includes(selectedUnit.conditionGrade) ? [selectedUnit.conditionGrade] : [];
  const isNew = data.condition === 'NEW';
  const showGrades = !isNew && gradeKeys.length > 0;
  const unitGallery360 = selectedUnit?.gallery360 ?? [];
  const gallery360 = unitGallery360.length > 0 ? unitGallery360 : data.gallery360;
  const stockCount = flatUnits.length;
  // B5 T12b: model นี้เหลือ 0 หน่วยพร้อมขาย (ทุกเครื่องถูกขาย/ไม่ IN_STOCK แล้ว) —
  // permalink ยังเปิดได้ตามสเปก B4 (เฉพาะ API ที่ยังไม่ส่ง modelSlug —
  // มี modelSlug แล้วพาไปหน้ารุ่น) (getProductDetail requireInStock:false บน head
  // query) แต่หน้าเว็บต้องไม่ทำ CTA ให้ดูเหมือนซื้อได้จริง — ดู copy.product.soldOutNotice
  const isSoldOut = stockCount === 0;
  const shareTargetId = selectedUnit?.id ?? data.id;
  const shareUrl = productShareUrl(shareTargetId);
  const imeiLast4 = selectedUnit?.imeiPartial?.slice(-4);
  const linePrefill = lineProductPrefill(displayName, imeiLast4, shareUrl);
  const messengerUrl = messengerRefUrl(shareTargetId, shopConfig?.facebookPageHandle);

  // แถบเส้นทางที่มองเห็นกับ BreadcrumbList ใน JSON-LD สร้างจากรายการเดียวกัน
  const crumbs: Crumb[] = [
    { label: 'หน้าแรก', to: '/' },
    { label: 'สินค้าทั้งหมด', to: '/products' },
    { label: data.model, to: modelPath ?? undefined },
  ];
  // JSON-LD ต้องตรงกับที่แสดงบนหน้า: ชื่อ = หัวข้อ, ราคา = ราคาที่โชว์ (ไม่โชว์ราคา = ไม่มี offers)
  const pageUrl = data.modelSlug ? modelPageUrl(data.modelSlug) : productPageUrl(id ?? data.id);
  const productJsonLd = jsonLdForScript(
    buildProductJsonLd({
      name: displayName,
      description: metaDescription,
      brand: data.brand,
      condition: data.condition,
      images: gallery,
      url: pageUrl,
      price,
      inStock: !isSoldOut,
    }),
  );
  const breadcrumbJsonLd = jsonLdForScript(buildBreadcrumbJsonLd(crumbs, pageUrl));

  async function handleShare() {
    const shareData = {
      title: displayName,
      text: `${displayName} — ${shopInfo.shortName} ลพบุรี`,
      url: shareUrl,
    };
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share(shareData);
        return;
      } catch (err) {
        // ผู้ใช้กดยกเลิกชีทแชร์ — ไม่ต้องทำอะไรต่อ
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success(copy.product.shareCopied);
    } catch {
      toast.error(copy.product.shareFailed);
    }
  }

  return (
    // มือถือมีปุ่มแชทในแถบล่างแล้ว — ปุ่มแชทลอยจะซ้ำและบังชื่อรุ่น (แบบเดียวกับหน้ารวมสินค้า)
    <ShopLayout mobileFloatingContact={false}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: productJsonLd }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: breadcrumbJsonLd }} />
      <Container className="py-6 md:py-8">
        <Breadcrumb items={crumbs} />
        <div className="grid md:grid-cols-2 gap-8 leading-snug mt-3">
          <ProductGallery
            key={selectedUnit?.id ?? data.id}
            images={gallery}
            frames360={gallery360}
            alt={displayName}
          />

          {/* Details */}
          <Stack gap={4}>
            <h1 className="text-2xl md:text-3xl font-bold leading-snug">{displayName}</h1>

            <div className="flex flex-wrap gap-2 items-center">
              <Badge variant="outline" size="md">
                {deviceOriginLabel(selectedUnit ? selectedUnit.deviceOrigin : data.deviceOrigin)}
              </Badge>
              <Badge variant={isNew ? 'condition-new' : 'condition-b'} size="md">
                {isNew ? 'เครื่องใหม่ · มือ 1' : 'มือ 2'}
              </Badge>
              {showGrades &&
                gradeKeys.map((g) => (
                  <Badge key={g} variant={conditionVariant(g)} size="md">
                    เกรด {g}
                  </Badge>
                ))}
            </div>

            <UnitPicker
              units={flatUnits}
              selectedId={selectedUnit?.id ?? ''}
              onSelect={setSelectedUnitId}
              isNew={isNew}
            />

            <div className="space-y-1">
              <div className="flex flex-wrap items-baseline gap-2">
                {price != null && price > 0 ? (
                  <div className="num text-3xl md:text-4xl font-bold text-primary leading-snug">
                    ฿{formatNumber(price)}
                  </div>
                ) : (
                  <div className="text-2xl md:text-3xl font-semibold text-muted-foreground leading-snug">
                    สอบถามราคาทางไลน์
                  </div>
                )}
                {stockCount > 0 ? (
                  <StockIndicator
                    display={
                      stockCount <= 3
                        ? `เหลือ ${stockCount} เครื่อง — ใกล้หมด`
                        : `เหลือ ${stockCount} เครื่อง`
                    }
                    tone={stockCount <= 3 ? 'urgent' : 'low'}
                  />
                ) : (
                  <StockIndicator display={copy.product.soldOutNotice} tone="out" />
                )}
              </div>
              {monthlyFrom && (
                <div className="num text-base font-semibold text-primary leading-snug">
                  ผ่อนเริ่ม ฿{formatNumber(monthlyFrom)}/เดือน
                  <span className="text-xs font-normal text-muted-foreground">
                    {' '}
                    (12 งวด ดาวน์ 15%)
                  </span>
                </div>
              )}
            </div>

            {showGrades && (
              <ul className="space-y-1 text-sm text-muted-foreground leading-snug">
                {gradeKeys.map((g) => (
                  <li key={g}>{conditionDescription(g)}</li>
                ))}
              </ul>
            )}

            {selectedUnit && <SpecTable unit={selectedUnit} storage={data.storage} isNew={isNew} />}
            <WarrantyDetails warranty={selectedUnit ?? data} />

            {data.description && (
              <p className="reading-block text-muted-foreground">
                {data.description}
              </p>
            )}

            {/* Desktop primary CTA (mobile uses StickyBottomBar) */}
            <div className="hidden md:flex flex-col gap-3 pt-2">
              {isSoldOut ? (
                // B5 T12b: หมดสต็อก — ไม่มีเครื่องให้จอง/สมัครผ่อนแล้ว ปุ่มหลัก
                // ต้องพาไปทักแชทแทน (ไม่ใช่ปุ่มที่ดูเหมือนซื้อได้จริงแล้ว fail
                // แบบ reactive ตอนกด — ดู B5 task-12 QA report scenario I)
                <Button asChild variant="cta" size="lg" fullWidth>
                  <a href={lineOaMessageUrl(linePrefill)} target="_blank" rel="noopener noreferrer">
                    <MessageCircle className="size-4" aria-hidden="true" />
                    {copy.product.soldOutLineCta}
                  </a>
                </Button>
              ) : (
                <>
                  {/* ร้านขายผ่านแชท/โทรเป็นหลัก — ไม่มีบริการจอง/สมัครผ่อนออนไลน์
                      (คำสั่งเจ้าของ 2026-08-31: ตัด CTA จอง 15 นาที + สมัครผ่อนออก) */}
                  <Button asChild variant="cta" size="lg" fullWidth>
                    <a
                      href={lineOaMessageUrl(linePrefill)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <MessageCircle className="size-4" aria-hidden="true" />
                      ทักแชทถามเครื่องนี้
                    </a>
                  </Button>
                  <Button asChild variant="outline" size="lg" fullWidth>
                    <a href={shopInfo.phoneHref}>
                      <Phone className="size-4" aria-hidden="true" />
                      โทร {shopInfo.phoneDisplay}
                    </a>
                  </Button>
                </>
              )}
              <Button variant="ghost" size="lg" fullWidth onClick={handleShare}>
                <Share2 className="size-4" aria-hidden="true" />
                {copy.product.shareCta}
              </Button>
              <div className="flex flex-col gap-1.5">
                {/* ปุ่มไลน์หลักด้านบนคือ CTA เดียวกันแล้วทั้งสองสถานะ —
                    ไม่ซ้ำลิงก์ปลายทางเดียวกันสองจุด (Messenger ยังโชว์ต่อ
                    เพราะเป็นช่องทางติดต่อคนละช่อง) */}
                {messengerUrl && (
                  <a
                    href={messengerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-full bg-messenger px-4 py-2 font-head text-sm font-semibold text-white hover:bg-messenger/90 leading-snug"
                  >
                    <MessageCircle className="size-4" aria-hidden="true" />
                    {copy.product.askMessengerCta}
                  </a>
                )}
              </div>
            </div>
          </Stack>
        </div>
      </Container>

      {/* B5 T12b: หมดสต็อกแล้วไม่มีเครื่องให้เลือกงวด — การ์ดนี้ยังคำนวณค่างวดจาก
         data.installmentPrice ของ head record ซึ่งอาจไม่ null แม้ 0 หน่วยพร้อมขาย
         และ CTA ของมัน (ทักแชทผ่อนเครื่องนี้) จะชวนคุยเครื่องที่ขายไปแล้ว
         ต้องซ่อนทั้งการ์ดไปเลย ไม่ปล่อยให้โผล่บนหน้าเครื่องที่ขายแล้ว */}
      {!isSoldOut && (
        <Section padding="md">
          <Container>
            <InstallmentCalculatorCard
              productId={selectedUnit?.id ?? data.id}
              cashPrice={selectedUnit?.cashPrice ?? data.cashPrice}
              installmentPrice={selectedUnit?.installmentPrice ?? data.installmentPrice}
              initialDown={initialDown}
              initialMonths={initialMonths}
            />
          </Container>
        </Section>
      )}

      <Section padding="sm">
        <Container>
          <TrustStrip />
        </Container>
      </Section>

      <RelatedSection productId={id!} />

      {/* Mobile sticky CTA — ร้านขายผ่านแชท/โทร: LINE เป็นปุ่มหลัก โทรเป็นรอง
         (หมดสต็อก → ปุ่มเดียว พาไปทักแชทเช็คเครื่องใกล้เคียง) */}
      <StickyBottomBar>
        {isSoldOut ? (
          <Button asChild variant="cta" size="lg" fullWidth>
            <a href={lineOaMessageUrl(linePrefill)} target="_blank" rel="noopener noreferrer">
              <MessageCircle className="size-4" aria-hidden="true" />
              {copy.product.soldOutLineCta}
            </a>
          </Button>
        ) : (
          <div className="flex gap-2">
            <Button asChild variant="cta" size="lg" className="flex-1">
              <a href={lineOaMessageUrl(linePrefill)} target="_blank" rel="noopener noreferrer">
                <MessageCircle className="size-4" aria-hidden="true" />
                ทักแชทถามเครื่องนี้
              </a>
            </Button>
            <Button asChild variant="outline" size="lg" className="flex-1">
              <a href={shopInfo.phoneHref}>
                <Phone className="size-4" aria-hidden="true" />
                โทร
              </a>
            </Button>
          </div>
        )}
      </StickyBottomBar>
      <StickyBottomBarSpacer />
      <div className="md:hidden flex flex-col items-center gap-2 py-3">
        {messengerUrl && (
          <a
            href={messengerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-messenger px-4 py-2 font-head text-sm font-semibold text-white hover:bg-messenger/90 leading-snug"
          >
            <MessageCircle className="size-4" aria-hidden="true" />
            {copy.product.askMessengerCta}
          </a>
        )}
        <button
          type="button"
          onClick={handleShare}
          className="inline-flex items-center justify-center gap-1.5 min-h-11 px-4 text-sm text-primary hover:underline underline-offset-4 leading-snug"
        >
          <Share2 className="size-4" aria-hidden="true" />
          {copy.product.shareCta}
        </button>
      </div>
    </ShopLayout>
  );
}
