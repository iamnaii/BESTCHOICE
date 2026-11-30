import { Injectable } from '@nestjs/common';
import type { LiffDeviceWarranty } from '@installment/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { findShopLiffCustomerId } from './services/otp-verified-customer';
import { SHOP_WARRANTY_CONTRACT_STATUSES } from '../customers/services/customer-warranty-ending';
import {
  PURCHASE_SALE_SELECT,
  PURCHASE_SALE_WHERE,
  WARRANTY_PRODUCT_SELECT,
  toDeviceWarranty,
  toPurchases,
} from './services/device-warranty-view';

/** ชื่อเดิมของชนิดอุปกรณ์ — ตอนนี้คือชนิดเดียวกับการ์ดประกันในหน้าสัญญา */
export type LiffWarrantyDevice = LiffDeviceWarranty;

export interface LiffWarrantyResponse {
  linked: boolean;
  customerName: string | null;
  devices: LiffWarrantyDevice[];
}

/**
 * "ประกันของฉัน" สำหรับลูกค้าที่เปิดจาก LINE OA ร้าน (ช่อง SHOP)
 *
 * รวมเครื่องจาก **ทั้งสองเส้นทาง** ที่ลูกค้าอาจได้เครื่องไป:
 *   - ใบขาย (`Sale`) ขายสด / ไฟแนนซ์นอก — `PURCHASE_SALE_WHERE` (ใบขายของสัญญาผ่อนถูกกรองออก ไม่งั้นเครื่องเดียวโผล่สองแถว)
 *   - สัญญาผ่อน (`Contract`) — เฉพาะสัญญาที่ลูกค้ายังถือเครื่อง (`SHOP_WARRANTY_CONTRACT_STATUSES` — CRM ก้อน 2:
 *     ยึด/บอกเลิก/ยกเลิก/เปลี่ยนเครื่องไม่แสดง · รายการเดียวกับการ์ดประกันในหน้าสัญญา)
 * ตัวคำนวณ = `toDeviceWarranty` ตัวเดียวกับหน้าสัญญา
 *
 * ตัวตนลูกค้า (Task 22 — ทางเลือก ก): แถว OTP ช่อง FINANCE ของ LINE เดียวกัน (`findShopLiffCustomerId`) ·
 * `customer.lineIdShop` เป็นทางสำรองเฉพาะค่าที่เขียนก่อน Task 20 — ดู `.claude/rules/security.md` หัวข้อ "LINE — ตัวตนลูกค้า · OTP · redirect"
 */
@Injectable()
export class LiffWarrantyService {
  constructor(private prisma: PrismaService) {}

  async getMyWarranties(lineUserId: string): Promise<LiffWarrantyResponse> {
    const customerId = await findShopLiffCustomerId(this.prisma, lineUserId);
    const customer = customerId
      ? await this.prisma.customer.findFirst({
          where: { id: customerId, deletedAt: null },
          select: { id: true, name: true },
        })
      : null;

    // ยังไม่ยืนยันตัวตน — หน้าจอบอกวิธี (พิมพ์ "ลงทะเบียน" ในแชท → ลิงก์ยืนยันด้วย OTP) ไม่ใช่ error
    if (!customer) return { linked: false, customerName: null, devices: [] };
    return this.getWarrantiesForCustomer(customer);
  }

  /**
   * CRM ก้อน 3 — หน้าร้าน: ลูกค้าจาก session ที่ยืนยันด้วยรหัส SMS แล้ว (ไม่ผ่าน `findShopLiffCustomerId` และไม่ใช้ทางสำรอง `line_id_shop`) ·
   * ผู้เรียกรับรองว่าลูกค้ายังไม่ถูกลบ (guard ของ session ตรวจทุกคำขอ)
   */
  async getWarrantiesForCustomer(customer: {
    id: string;
    name: string;
  }): Promise<LiffWarrantyResponse> {
    const [sales, contracts] = await Promise.all([
      this.prisma.sale.findMany({
        where: { customerId: customer.id, ...PURCHASE_SALE_WHERE },
        orderBy: { createdAt: 'desc' },
        select: PURCHASE_SALE_SELECT,
      }),
      this.prisma.contract.findMany({
        where: {
          customerId: customer.id,
          deletedAt: null,
          status: { in: SHOP_WARRANTY_CONTRACT_STATUSES },
        },
        orderBy: { createdAt: 'desc' },
        select: {
          createdAt: true,
          deviceReceivedAt: true,
          shopWarrantyStartDate: true,
          shopWarrantyEndDate: true,
          product: { select: WARRANTY_PRODUCT_SELECT },
        },
      }),
    ]);

    const now = new Date();
    const devices: LiffWarrantyDevice[] = [
      ...toPurchases(sales, now).map((p) => p.device),
      ...contracts
        .map((c) => toDeviceWarranty(c.product, { contract: c }, now))
        .filter((d): d is LiffWarrantyDevice => d !== null),
    ];

    return { linked: true, customerName: customer.name, devices };
  }
}
