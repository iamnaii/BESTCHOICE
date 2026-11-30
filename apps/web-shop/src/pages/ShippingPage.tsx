import { Store, Truck, MapPin, Clock, type AppIcon } from '@/lib/icons';
import {
  CategoryHero,
  Container,
  Stack,
  Section,
  SectionHeader,
  Card,
  CardBody,
} from '@/components';
import ShopLayout from '@/components/layout/ShopLayout';
import { copy } from '@/lib/copy';
import { media } from '@/lib/media-placeholders';
import { usePageMeta } from '@/hooks/usePageMeta';

interface ShippingMethod {
  key: string;
  Icon: AppIcon;
  name: string;
  fee: string;
  eta: string;
  description: string;
}

const METHODS: ShippingMethod[] = [
  {
    key: 'BRANCH_PICKUP',
    Icon: Store,
    name: copy.shipping.branchPickupName,
    fee: copy.shipping.branchPickupFee,
    eta: copy.shipping.branchPickupEta,
    description: copy.shipping.branchPickupDescription,
  },
  {
    key: 'DELIVERY',
    Icon: Truck,
    name: copy.shipping.deliveryName,
    fee: copy.shipping.deliveryFee,
    eta: copy.shipping.deliveryEta,
    description: copy.shipping.deliveryDescription,
  },
];

export default function ShippingPage() {
  usePageMeta(copy.shipping.pageTitle, copy.shipping.metaDescription);

  return (
    <ShopLayout>
      <CategoryHero
        title={copy.shipping.pageTitle}
        breadcrumbs={[
          { label: 'หน้าแรก', to: '/' },
          { label: copy.shipping.pageTitle },
        ]}
      />
      <Container>
        <Stack gap={6} className="py-8">
          <Stack gap={3} className="leading-snug">
            <p className="reading-block text-muted-foreground">
              {copy.shipping.intro1}
            </p>
            <p className="reading-block text-muted-foreground">
              {copy.shipping.intro2}
            </p>
          </Stack>

          <section>
            <SectionHeader title={copy.shipping.methodsTitle} />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {METHODS.map((m) => (
                <Card key={m.key} variant="outlined">
                  <CardBody>
                    <Stack gap={3} className="leading-snug">
                      <div className="flex items-start justify-between gap-3">
                        <span className="inline-flex size-10 items-center justify-center rounded-full bg-mint-tint text-brand-green-dark">
                          <m.Icon className="size-5" aria-hidden="true" />
                        </span>
                        <span className="num text-base font-semibold text-primary">{m.fee}</span>
                      </div>
                      <div className="space-y-1">
                        <h3 className="text-base font-semibold leading-snug">{m.name}</h3>
                        <p className="text-xs text-muted-foreground leading-snug">{m.eta}</p>
                      </div>
                      <p className="text-sm text-muted-foreground leading-snug">{m.description}</p>
                    </Stack>
                  </CardBody>
                </Card>
              ))}
            </div>
          </section>

          <section>
            <SectionHeader title={copy.shipping.branchTitle} />
            <Card variant="outlined">
              <div className="grid grid-cols-1 md:grid-cols-2">
                <CardBody>
                  <Stack gap={3} className="leading-snug">
                    <div className="flex items-start gap-3">
                      <MapPin className="size-5 text-brand-green shrink-0 mt-0.5" aria-hidden="true" />
                      <p className="text-sm text-muted-foreground leading-snug">
                        {copy.shipping.branchAddress}
                      </p>
                    </div>
                    <div className="flex items-start gap-3">
                      <Clock className="size-5 text-brand-green shrink-0 mt-0.5" aria-hidden="true" />
                      <p className="text-sm text-muted-foreground leading-snug">
                        {copy.shipping.branchHours}
                      </p>
                    </div>
                  </Stack>
                </CardBody>
                <div className="aspect-video md:aspect-auto md:min-h-[200px]">
                  <img
                    src={media('shop.map')}
                    alt={copy.shipping.branchTitle}
                    loading="lazy"
                    className="size-full object-cover"
                  />
                </div>
              </div>
            </Card>
          </section>
        </Stack>
      </Container>

      <Section tone="muted" padding="md" />
    </ShopLayout>
  );
}
