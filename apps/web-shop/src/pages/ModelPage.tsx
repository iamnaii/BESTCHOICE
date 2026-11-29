import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { api } from '@/lib/api';
import { copy, lineOaMessageUrl } from '@/lib/copy';
import { usePageMeta } from '@/hooks/usePageMeta';
import ShopLayout from '@/components/layout/ShopLayout';
import { Breadcrumb, type Crumb } from '@/components/catalog/Breadcrumb';
import { Pill } from '@/components/catalog/Pill';
import { CARD_ROW_SUBGRID } from '@/components/catalog/ProductCard';
import { Button, Container, ProductCard, Skeleton, type ProductGroup } from '@/components';
import {
  absoluteUrl,
  buildBreadcrumbJsonLd,
  buildModelProductJsonLd,
  jsonLdForScript,
  modelPageUrl,
} from '@/lib/product-json-ld';
import { buildModelPageDescription, buildModelPageTitle } from '@/lib/model-page-meta';
import { isModelSlug, type ModelPageData } from '@/types/model-page';
import NotFoundPage from './NotFoundPage';

/**
 * หน้ารุ่นถาวร `/products/<slug>` (ผลตรวจ SEO ข้อ 9) — การ์ดชุดเดียวกับหน้าสินค้าทั้งหมด
 * รุ่นที่ขายหมดยังเปิดได้: กล่องทักไลน์ + รุ่นใกล้เคียง (คำตัดสิน ค1)
 *
 * แยกสามชั้นให้มีผู้เรียก usePageMeta ได้ตัวเดียวต่อจอ: NotFoundPage หรือ ModelPageContent
 * (สองตัวเรียกพร้อมกัน = effect ของตัวนอกทับ title ของตัวใน)
 */
export default function ModelPage() {
  const { id } = useParams<{ id: string }>();
  if (!isModelSlug(id)) return <NotFoundPage />;
  return <ModelPageLoader key={id} slug={id} />;
}

function ModelPageLoader({ slug }: { slug: string }) {
  const { data, isLoading, isError, isFetching, error, refetch } = useQuery({
    queryKey: ['shop-model-page', slug],
    queryFn: () => api.get(`/api/shop/model-pages/${slug}`).then((r) => r.data as ModelPageData),
    // 404 = ไม่มีรุ่นนี้จริง ไม่ต้องลองซ้ำ · อย่างอื่น (429/5xx/เน็ต) ลองอีก 2 ครั้ง
    retry: (failureCount, err) => (err as AxiosError)?.response?.status !== 404 && failureCount < 2,
  });

  if (isError && !data) {
    if ((error as AxiosError | null)?.response?.status === 404) return <NotFoundPage />;
    return (
      <ShopLayout>
        <Container className="py-16">
          <div className="mx-auto max-w-md rounded-2xl border border-border bg-card p-8 text-center leading-snug">
            <h1 className="text-xl font-semibold text-foreground">{copy.common.error}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{copy.modelPage.loadError}</p>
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
                <Link to="/products">{copy.notFound.productsCta}</Link>
              </Button>
            </div>
          </div>
        </Container>
      </ShopLayout>
    );
  }

  if (isLoading || !data) {
    return (
      <ShopLayout>
        <Container className="py-6 md:py-8">
          <Skeleton className="h-5 w-48 rounded-full" />
          <Skeleton className="mt-4 h-8 w-40 rounded-full" />
          <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-x-3 gap-y-6 md:gap-x-6">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="aspect-[3/4] w-full rounded-2xl" />
            ))}
          </div>
        </Container>
      </ShopLayout>
    );
  }

  return <ModelPageContent data={data} />;
}

type ConditionFilter = 'ALL' | 'NEW' | 'USED';

const deviceCount = (items: ProductGroup[]) => items.reduce((n, p) => n + p.stockCount, 0);
const cardImage = (p: ProductGroup) => p.images?.[0] ?? p.thumbnailUrl;

function ModelPageContent({ data }: { data: ModelPageData }) {
  const [condition, setCondition] = useState<ConditionFilter>('ALL');
  const [storage, setStorage] = useState<string | null>(null);

  const storagesFor = (cond: ConditionFilter) => [
    ...new Set(
      data.items
        .filter((p) => cond === 'ALL' || p.condition === cond)
        .map((p) => p.storage)
        .filter((s): s is string => !!s),
    ),
  ];
  const storages = storagesFor(condition);
  // เปลี่ยนมือ 1/มือ 2 แล้วความจุที่เลือกไว้ไม่มีในกลุ่มใหม่ (หรือปุ่มความจุถูกซ่อน) = ล้างความจุ
  const chooseCondition = (next: ConditionFilter) => {
    const available = storagesFor(next);
    if (storage != null && (available.length <= 1 || !available.includes(storage))) {
      setStorage(null);
    }
    setCondition(next);
  };
  const newCount = deviceCount(data.items.filter((p) => p.condition === 'NEW'));
  const usedCount = deviceCount(data.items.filter((p) => p.condition === 'USED'));
  const shown = data.items.filter(
    (p) =>
      (condition === 'ALL' || p.condition === condition) &&
      (storage == null || p.storage === storage),
  );
  const soldOut = data.items.length === 0;

  const metaInput = {
    model: data.model,
    everNew: data.everNew,
    everUsed: data.everUsed,
    ...data.summary,
  };
  const description = buildModelPageDescription(metaInput);
  const images = data.items
    .map(cardImage)
    .filter((src): src is string => !!src)
    .slice(0, 3);
  usePageMeta(buildModelPageTitle(metaInput), description, {
    image: images[0] ? absoluteUrl(images[0]) : undefined,
    canonicalPath: `/products/${data.slug}`,
  });

  // แถบเส้นทางที่มองเห็นกับ BreadcrumbList ใน JSON-LD สร้างจากรายการเดียวกัน
  const crumbs: Crumb[] = [
    { label: 'หน้าแรก', to: '/' },
    { label: 'สินค้าทั้งหมด', to: '/products' },
    { label: data.model },
  ];
  const pageUrl = modelPageUrl(data.slug);
  const productJsonLd = jsonLdForScript(
    buildModelProductJsonLd({
      name: data.model,
      brand: data.brand,
      description,
      url: pageUrl,
      images,
      prices: data.items.map((p) => p.minPrice).filter((n): n is number => n != null),
      offerCount: data.summary.count,
    }),
  );
  const breadcrumbJsonLd = jsonLdForScript(buildBreadcrumbJsonLd(crumbs, pageUrl));

  return (
    <ShopLayout>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: productJsonLd }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: breadcrumbJsonLd }} />
      <Container className="py-6 md:py-8">
        <Breadcrumb items={crumbs} />
        <h1 className="mt-3 font-display text-2xl md:text-3xl font-semibold leading-snug">
          {data.model}
        </h1>

        {soldOut ? (
          <div className="mt-4 max-w-xl rounded-2xl border border-border bg-card p-5 leading-snug">
            <p className="text-sm md:text-base text-foreground">
              {copy.modelPage.soldOut(data.model)}
            </p>
            {/* ปุ่มทักไลน์แบบเดียวกับการ์ด "ไม่พบสินค้า" ของหน้าเครื่อง (variant cta ไม่มีไอคอน) */}
            <Button asChild variant="cta" size="lg" className="mt-4">
              <a
                href={lineOaMessageUrl(copy.modelPage.soldOutLinePrefill(data.model))}
                target="_blank"
                rel="noopener noreferrer"
              >
                {copy.modelPage.soldOutCta}
              </a>
            </Button>
          </div>
        ) : (
          <>
            <p className="mt-1 text-sm md:text-base text-muted-foreground leading-snug">
              {copy.modelPage.summary(
                data.summary.count,
                data.summary.newFrom,
                data.summary.usedFrom,
              )}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Pill
                active={condition === 'ALL' && storage == null}
                onClick={() => {
                  setCondition('ALL');
                  setStorage(null);
                }}
              >
                {copy.modelPage.filterAll(data.summary.count)}
              </Pill>
              {newCount > 0 && (
                <Pill active={condition === 'NEW'} onClick={() => chooseCondition('NEW')}>
                  {copy.modelPage.filterNew(newCount)}
                </Pill>
              )}
              {usedCount > 0 && (
                <Pill active={condition === 'USED'} onClick={() => chooseCondition('USED')}>
                  {copy.modelPage.filterUsed(usedCount)}
                </Pill>
              )}
              {storages.length > 1 &&
                storages.map((s) => (
                  <Pill
                    key={s}
                    active={storage === s}
                    onClick={() => setStorage(storage === s ? null : s)}
                  >
                    {s}
                  </Pill>
                ))}
            </div>
            <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-x-3 gap-y-6 md:gap-x-6">
              {shown.map((p, i) => (
                // การ์ดแบบหน้ารวมสินค้า (เจ้าของ 29 พ.ย.): ดาวน์ + ค่างวด ไม่โชว์ราคาเงินสด ·
                // subgrid ให้แถบราคาของการ์ดแถวเดียวกันเริ่มระดับเดียวกัน (แบบ CatalogResults)
                <div
                  key={p.id}
                  data-product-card={p.id}
                  className={`flex [&>article]:w-full ${CARD_ROW_SUBGRID}`}
                >
                  <ProductCard product={p} priceMode="installment" priority={i < 4} />
                </div>
              ))}
            </div>
          </>
        )}

        {soldOut && data.related.length > 0 && (
          <section className="mt-8">
            <h2 className="font-display text-lg md:text-xl font-semibold leading-snug">
              {copy.modelPage.relatedTitle}
            </h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {data.related.map((r) => (
                <li key={r.slug}>
                  <Link
                    to={`/products/${r.slug}`}
                    className="inline-flex min-h-11 items-center rounded-full bg-card px-4 text-sm font-medium leading-snug ring-1 ring-inset ring-border hover:bg-muted"
                  >
                    {r.model}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </Container>
    </ShopLayout>
  );
}
