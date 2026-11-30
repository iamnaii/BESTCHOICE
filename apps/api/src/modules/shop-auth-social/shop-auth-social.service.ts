import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service';
import { findOtpVerifiedLink } from '../line-oa/services/otp-verified-customer';

export interface SocialLoginResult {
  /** Display-safe profile for the customer's OWN session (frontend AuthCustomer). */
  customer: {
    id: string;
    name: string;
    phone: string | null;
    lineId: string | null;
    loyaltyBalance: number;
  } | null;
  token: string | null;
  requiresPhoneBinding: boolean;
}

export interface LineLoginInput {
  lineUserId: string;
  displayName: string;
  pictureUrl?: string;
  email?: string;
}

@Injectable()
export class ShopAuthSocialService {
  constructor(private prisma: PrismaService, private jwt: JwtService) {}

  /**
   * ล็อกอิน LINE ของหน้าร้าน (CRM ก้อน 3 · PR ก ข้อ 1 — สเปก 2026-11-30 ส่วนที่ 2): ออก token เฉพาะ LINE ที่มีแถวผูก LINE
   * การเงินที่ยังผูก (ยืนยัน OTP ทาง SMS แล้ว) · เดิมค้นแถวด้วย lineUserId อย่างเดียว ⇒ LINE ที่ยกเลิกผูกแล้ว (หรือแถวที่ถูกลบ)
   * ยังได้ token ของลูกค้าเดิม เห็นออเดอร์ ที่อยู่ และเบอร์ · token ผูกกับรหัสแถว (claim `lnk`) ให้ `JwtStrategy` ตรวจทุกคำขอ
   */
  async handleLineLogin(input: LineLoginInput): Promise<SocialLoginResult> {
    const link = await findOtpVerifiedLink(this.prisma, input.lineUserId);
    if (!link) {
      return { customer: null, token: null, requiresPhoneBinding: true };
    }
    const customer = await this.prisma.customer.findFirst({
      where: { id: link.customerId, deletedAt: null },
    });
    if (!customer) {
      return { customer: null, token: null, requiresPhoneBinding: true };
    }
    const token = await this.signToken(customer.id, link);
    return {
      customer: this.toAuthProfile(customer, input.lineUserId),
      token,
      requiresPhoneBinding: false,
    };
  }

  /** The customer's own display-safe profile — mirrors the frontend AuthCustomer shape. */
  private toAuthProfile(
    customer: { id: string; name: string; phone?: string | null; loyaltyBalance?: number | null },
    lineId: string | null,
  ): NonNullable<SocialLoginResult['customer']> {
    return {
      id: customer.id,
      name: customer.name,
      phone: customer.phone ?? null,
      lineId,
      loyaltyBalance: customer.loyaltyBalance ?? 0,
    };
  }

  private async signToken(
    customerId: string,
    link: { id: string; linkedAt: Date },
  ): Promise<string> {
    // audience: 'shop' is required — global JwtAudienceGuard blocks /api/shop/*
    // when the JWT aud claim is anything other than 'shop'.
    // lnk = รหัสแถว customer_line_links ที่ใช้ออก token · lna = linkedAt (ms) ของแถวนั้น — แถวถูกใช้ซ้ำเมื่อลูกค้าเปลี่ยน LINE/ยืนยันซ้ำ
    // (linkedAt ใหม่) จึงต้องผูกทั้งคู่ · JwtStrategy ตรวจทุกคำขอว่ายังผูก (PR ก ข้อ 2)
    return this.jwt.signAsync(
      { sub: customerId, role: 'CUSTOMER', lnk: link.id, lna: link.linkedAt.getTime() },
      { expiresIn: '7d', audience: 'shop' },
    );
  }
}
