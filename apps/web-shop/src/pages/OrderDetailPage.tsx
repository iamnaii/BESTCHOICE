import { Navigate, useLocation, useParams } from 'react-router';
import { useAuth } from '@/hooks/useAuth';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import ShopLayout from '../components/layout/ShopLayout';
import OrderStatusBadge from '../components/orders/OrderStatusBadge';
import {
  CategoryHero,
  Container,
  Stack,
  Card,
  CardBody,
  Stepper,
  ErrorState,
  Button,
  LoadingState,
  type StepperStep,
} from '@/components';
import { copy, shopInfo } from '@/lib/copy';
import { media } from '@/lib/media-placeholders';
import { formatNumber } from '@/lib/format';
import { carrierName, isPickupOrder } from '@/lib/order-fulfilment';

// Horizontal Stepper steps derived from status enum:
// PENDING_PAYMENT -> PAID -> PACKING -> SHIPPED -> DELIVERED -> COMPLETED
const STATUS_ORDER = [
  'PENDING_PAYMENT',
  'PAID',
  'PACKING',
  'SHIPPED',
  'DELIVERED',
  'COMPLETED',
] as const;

const DELIVERY_STEPS: StepperStep[] = [
  { label: 'รอชำระ' },
  { label: 'ชำระแล้ว' },
  { label: 'แพ็คสินค้า' },
  { label: 'จัดส่ง' },
  { label: 'ส่งถึง' },
  { label: 'เสร็จสิ้น' },
];

// คำสั่งซื้อแบบรับที่ร้าน — สถานะชุดเดียวกัน (PACKING → SHIPPED → DELIVERED) แต่หมายถึงเตรียม/พร้อมรับ/รับแล้ว
const PICKUP_STEPS: StepperStep[] = [
  { label: 'รอชำระ' },
  { label: 'ชำระแล้ว' },
  { label: 'เตรียมเครื่อง' },
  { label: 'พร้อมรับที่ร้าน' },
  { label: 'รับเครื่องแล้ว' },
  { label: 'เสร็จสิ้น' },
];

function statusIndex(status: string): number {
  const i = STATUS_ORDER.indexOf(status as (typeof STATUS_ORDER)[number]);
  return i < 0 ? 1 : i + 1;
}

export default function OrderDetailPage() {
  const { orderNumber } = useParams<{ orderNumber: string }>();
  const { customer, hydrating } = useAuth();
  const location = useLocation();
  const { data, isError, refetch } = useQuery({
    queryKey: ['order', orderNumber],
    queryFn: () => api.get(`/api/shop/orders/${orderNumber}`).then((r) => r.data),
    enabled: !!orderNumber && !!customer,
    refetchInterval: 10000,
  });

  if (hydrating) {
    return (
      <ShopLayout>
        <Container>
          <div className="py-10">
            <LoadingState variant="list" rows={3} />
          </div>
        </Container>
      </ShopLayout>
    );
  }
  if (!customer) {
    return (
      <Navigate
        to={`/login?returnTo=${encodeURIComponent(location.pathname + location.search)}`}
        replace
      />
    );
  }

  if (isError && !data) {
    return (
      <ShopLayout>
        <Container>
          <ErrorState
            title="โหลดคำสั่งซื้อไม่สำเร็จ"
            description="ตรวจสอบลิงก์คำสั่งซื้อและการเข้าสู่ระบบ แล้วลองโหลดใหม่"
            onRetry={() => void refetch()}
          />
        </Container>
      </ShopLayout>
    );
  }

  if (!data) {
    return (
      <ShopLayout>
        <Container>
          <div className="py-10 text-muted-foreground leading-snug">{copy.common.loading}</div>
        </Container>
      </ShopLayout>
    );
  }

  const addr = data.shippingAddress;
  const productImg = data.product?.gallery?.[0] ?? media('product.placeholder');
  const pickup = isPickupOrder(data.shippingMethod);
  const carrier = carrierName(data.shippingMethod);
  const shippingFee = Number(data.shippingFee);
  const feeLabel = pickup
    ? copy.orderDetail.pickupFeeLabel
    : carrier
      ? `${copy.orderDetail.shippingFeeLabel} (${carrier})`
      : copy.orderDetail.shippingFeeLabel;

  return (
    <ShopLayout>
      <CategoryHero
        title={`คำสั่งซื้อ ${data.orderNumber}`}
        breadcrumbs={[
          { label: copy.orderDetail.breadcrumbList, to: '/orders' },
          { label: data.orderNumber },
        ]}
      />
      <Container>
        <div className="py-6 leading-snug">
          <Stack gap={6}>
            {isError && (
              <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span>อัปเดตสถานะไม่สำเร็จ กำลังแสดงข้อมูลล่าสุดที่โหลดได้</span>
                <Button variant="outline" size="sm" onClick={() => void refetch()}>โหลดใหม่</Button>
              </div>
            )}
            {/* Header row: status + timestamp */}
            <div className="flex justify-between items-start">
              <div>
                <div className="text-sm text-muted-foreground">
                  สร้างเมื่อ {new Date(data.createdAt).toLocaleString('th-TH')}
                </div>
              </div>
              <OrderStatusBadge status={data.status} shippingMethod={data.shippingMethod} />
            </div>

            {/* Status stepper (horizontal) */}
            <Card variant="outlined">
              <CardBody>
                <Stepper
                  steps={pickup ? PICKUP_STEPS : DELIVERY_STEPS}
                  current={statusIndex(data.status)}
                />
              </CardBody>
            </Card>

            {/* Product card */}
            <Card variant="outlined">
              <CardBody>
                <div className="flex gap-4 leading-snug">
                  <div className="h-20 w-20 rounded-xl overflow-hidden bg-muted shrink-0">
                    <img
                      src={productImg}
                      alt={data.product?.name ?? copy.orderDetail.productTitle}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="flex-1 space-y-1 min-w-0">
                    <div className="font-semibold truncate">{data.product?.name}</div>
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">ราคาสินค้า</span>
                      <span className="num">฿{formatNumber(Number(data.productPrice))}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">{feeLabel}</span>
                      <span>
                        {shippingFee > 0
                          ? `฿${formatNumber(shippingFee)}`
                          : copy.orderDetail.freeLabel}
                      </span>
                    </div>
                    {Number(data.promoDiscount) > 0 && (
                      <div className="flex justify-between text-sm text-primary">
                        <span>ส่วนลด ({data.promoCode})</span>
                        <span>-฿{formatNumber(Number(data.promoDiscount))}</span>
                      </div>
                    )}
                    {Number(data.loyaltyDiscount) > 0 && (
                      <div className="flex justify-between text-sm text-primary">
                        <span>ใช้แต้ม {data.loyaltyPointsUsed} แต้ม</span>
                        <span>-฿{formatNumber(Number(data.loyaltyDiscount))}</span>
                      </div>
                    )}
                    <div className="border-t pt-2 mt-2 flex justify-between font-bold">
                      <span>รวม</span>
                      <span className="num text-primary">฿{formatNumber(Number(data.totalAmount))}</span>
                    </div>
                  </div>
                </div>
              </CardBody>
            </Card>

            {/* Pickup: where to collect the device */}
            {pickup && (
              <Card variant="outlined">
                <CardBody>
                  <div className="font-semibold mb-2">{copy.orderDetail.pickupTitle}</div>
                  <div className="text-sm space-y-1 leading-snug text-muted-foreground">
                    <div>{shopInfo.address}</div>
                    <div>{shopInfo.hours}</div>
                  </div>
                </CardBody>
              </Card>
            )}

            {/* Shipping address card */}
            {!pickup && addr && (
              <Card variant="outlined">
                <CardBody>
                  <div className="font-semibold mb-2">{copy.orderDetail.shippingAddressTitle}</div>
                  <div className="text-sm space-y-1 leading-snug">
                    <div>
                      {addr.recipientName} · {addr.phone}
                    </div>
                    <div className="text-muted-foreground">
                      {addr.line1} {addr.line2 ?? ''} {addr.subDistrict} {addr.district}{' '}
                      {addr.province} {addr.postalCode}
                    </div>
                  </div>
                </CardBody>
              </Card>
            )}

            {/* Payment info */}
            {(data.paymentChannel || data.paidAt) && (
              <Card variant="outlined">
                <CardBody>
                  <div className="font-semibold mb-2">{copy.orderDetail.paymentInfoTitle}</div>
                  <div className="text-sm space-y-1 leading-snug">
                    {data.paymentChannel && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">
                          {copy.orderDetail.paymentChannelLabel}
                        </span>
                        <span className="font-medium">{data.paymentChannel}</span>
                      </div>
                    )}
                    {data.paidAt && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">
                          {copy.orderDetail.paidAtLabel}
                        </span>
                        <span>{new Date(data.paidAt).toLocaleString('th-TH')}</span>
                      </div>
                    )}
                  </div>
                </CardBody>
              </Card>
            )}

            {/* Tracking */}
            {data.trackingNumber && (
              <Card variant="outlined">
                <CardBody>
                  <div className="font-semibold mb-1">{copy.orderDetail.trackingTitle}</div>
                  <div className="text-sm text-primary">{data.trackingNumber}</div>
                </CardBody>
              </Card>
            )}
          </Stack>
        </div>
      </Container>
    </ShopLayout>
  );
}
