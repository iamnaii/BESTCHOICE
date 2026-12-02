import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AccessSnapshotService } from '../../employee-access/access-snapshot.service';
import { accessCompanies } from '../../employee-access/access-context';
import { PrismaService } from '../../../prisma/prisma.service';
import { VERIFIED_FINANCE_LINK_WHERE } from '../../line-oa/services/otp-verified-customer';

export interface JwtPayload {
  sub: string;
  email?: string;
  role: string;
  branchId?: string | null;
  aud?: string;
  /**
   * token หน้าร้าน (aud='shop') เท่านั้น — รหัสแถว `customer_line_links` ที่ใช้ออก token (CRM ก้อน 3 · PR ก) ·
   * `validate` ตรวจทุกคำขอว่าแถวนี้ยังผูกและเป็นของลูกค้าใน `sub`
   */
  lnk?: string;
  /**
   * token หน้าร้านเท่านั้น — `linkedAt` (ms epoch) ของแถวผูกตอนออก token · แถวถูกใช้ซ้ำเมื่อลูกค้าเปลี่ยน LINE
   * หรือยืนยันซ้ำ (linkedAt ใหม่) ดังนั้น `lnk` อย่างเดียวไม่พอที่จะกัน token ที่เพิกถอนแล้วกลับมาใช้ได้
   */
  lna?: number;
  // SP7.1 — dual-entity authorization. Mirrors DB; JwtStrategy.validate refetches.
  accessibleCompanies?: string[];
  primaryCompany?: string | null;
}

/** token หน้าร้านใช้ไม่ได้แล้ว — หน้าร้านออกจากระบบเองเมื่อได้ 401 แล้วพาไปหน้าเข้าสู่ระบบ */
export const SHOP_LOGIN_EXPIRED_MESSAGE = 'กรุณาเข้าสู่ระบบใหม่';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private prisma: PrismaService,
    private accessSnapshots: AccessSnapshotService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      // JWT_SECRET guaranteed by validateEnv() at startup
      secretOrKey: configService.get<string>('JWT_SECRET')!,
    });
  }

  async validate(payload: JwtPayload) {
    // Shop/customer tokens (aud='shop') carry sub=customerId — JwtAudienceGuard enforces the aud claim at route level.
    // CRM ก้อน 3 · PR ก ข้อ 2 (สเปก 2026-11-30 ส่วนที่ 2): ตรวจทุกคำขอว่าแถวผูก LINE การเงินที่ใช้ออก token (claim `lnk`)
    // ยังผูกอยู่และเป็นของลูกค้าใน `sub` — ยกเลิกผูก / แถวถูกลบ / ลูกค้าถูกลบ = token ใช้ไม่ได้ทันที (เดิมตรวจแค่ลูกค้ายังอยู่
    // ⇒ ยกเลิก token ไม่ได้ 7 วัน) · แถวถูกใช้ซ้ำ (เปลี่ยน LINE/ยืนยันซ้ำ) ⇒ ตรวจ `linkedAt` (claim `lna`) ด้วย · token ที่ไม่มี `lnk`/`lna` (ออกก่อน PR ก) = 401 ให้ล็อกอินใหม่
    if (payload.aud === 'shop') {
      const link =
        payload.lnk && typeof payload.lna === 'number'
          ? await this.prisma.customerLineLink.findFirst({
              where: {
                id: payload.lnk,
                customerId: payload.sub,
                linkedAt: new Date(payload.lna),
                ...VERIFIED_FINANCE_LINK_WHERE,
              },
              select: { customer: { select: { id: true, name: true } } },
            })
          : null;
      if (!link) {
        throw new UnauthorizedException(SHOP_LOGIN_EXPIRED_MESSAGE);
      }
      return {
        sub: link.customer.id,
        id: link.customer.id,
        name: link.customer.name,
        role: 'CUSTOMER',
        aud: 'shop',
      };
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        name: true,
        nickname: true,
        role: true,
        branchId: true,
        isActive: true,
        deletedAt: true,
        accessibleCompanies: true, // SP7.1
        primaryCompany: true, // SP7.1
      },
    });

    if (!user || !user.isActive || user.deletedAt) throw new UnauthorizedException('ผู้ใช้งานไม่ถูกต้องหรือถูกปิดการใช้งาน');
    const access = await this.accessSnapshots.forUser(user.id);
    return { ...user, ...accessCompanies(access, user.role, user.accessibleCompanies, user.primaryCompany), access, aud: payload.aud };
  }
}
