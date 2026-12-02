import { randomInt } from 'crypto';
import { assertNotLastOwner, lockEmployeeAccess } from '../employee-access/access-snapshot.service';
import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { UserRole, Prisma } from '@prisma/client';
import { roleCompanyAccess } from '@installment/shared';
import { hashPII } from '../../utils/pii.util';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EmployeesService } from '../employees/employees.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateUserProfileDto } from './dto/update-user-profile.dto';
import { LEGACY_SYSTEM_USER_EMAIL } from '../journal/legacy-import-journal';
import * as bcrypt from 'bcrypt';

type Actor = { userId?: string; ipAddress?: string; userAgent?: string };

// Emails of service accounts used by scripts/migrations — hidden from the
// standard user list so they don't inflate headcount or clutter the UI.
const SYSTEM_USER_EMAILS = [LEGACY_SYSTEM_USER_EMAIL];

@Injectable()
export class UsersService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private employees: EmployeesService,
  ) {}

  /**
   * PII-free list of users who can act as a 4-eyes approver. Server-side
   * filters mirror what every picker re-checks client-side (active + not
   * deleted); role scoping here keeps SALES out of approver dropdowns even
   * if a client forgets to filter.
   */
  async findApprovers() {
    return this.prisma.user.findMany({
      where: {
        deletedAt: null,
        isActive: true,
        role: { in: [UserRole.OWNER, UserRole.FINANCE_MANAGER, UserRole.BRANCH_MANAGER, UserRole.ACCOUNTANT] },
        email: { notIn: SYSTEM_USER_EMAILS },
      },
      select: { id: true, name: true, nickname: true, role: true },
      orderBy: { name: 'asc' },
    });
  }

  async findAll(page = 1, limit = 50) {
    page = Math.max(1, page);
    limit = Math.min(200, Math.max(1, limit));

    const select = {
      id: true,
      email: true,
      name: true,
      role: true,
      branchId: true,
      isActive: true,
      employeeId: true,
      nickname: true,
      phone: true,
      lineId: true,
      address: true,
      avatarUrl: true,
      startDate: true,
      nationalId: true,
      birthDate: true,
      lastLoginAt: true,
      createdAt: true,
      branch: { select: { id: true, name: true } },
      employeeProfile: {
        select: { id: true, position: true, employmentType: true, resignedDate: true },
      },
    };

    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      email: { notIn: SYSTEM_USER_EMAILS },
    };

    const [data, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOneFull(id: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, deletedAt: null, email: { notIn: SYSTEM_USER_EMAILS } },
      select: {
        id: true, email: true, name: true, role: true, branchId: true,
        isActive: true, employeeId: true, nickname: true, phone: true,
        lineId: true, address: true, avatarUrl: true, startDate: true,
        nationalId: true, birthDate: true, lastLoginAt: true, createdAt: true,
        // ไลน์พนักงาน (ก้อน 7 A16) — สถานะผูก + รหัสผูกที่ยังไม่หมดอายุ ให้หน้าผู้ใช้ (OWNER) แสดง
        lineStaffUserId: true, lineLinkCode: true, lineLinkCodeExpiresAt: true,
        // ลงเวลา (ก้อน 10 D3) — อ่าน hash เพื่อแปลงเป็น boolean เท่านั้น ห้ามส่ง hash ออกไป
        attendancePinHash: true,
        branch: { select: { id: true, name: true } },
        employeeProfile: {
          select: {
            id: true, position: true, employmentType: true, baseSalary: true,
            ssoEligible: true, bankName: true, bankAccountNo: true, resignedDate: true,
          },
        },
      },
    });
    if (!user) throw new NotFoundException('ไม่พบผู้ใช้งาน');
    const { attendancePinHash, ...rest } = user;
    return { ...rest, hasAttendancePin: !!attendancePinHash };
  }

  async create(dto: CreateUserDto, actor?: Actor) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing && !existing.deletedAt) throw new ConflictException('อีเมลนี้ถูกใช้แล้ว');

    const hashedPassword = await bcrypt.hash(dto.password, 10);
    // สิทธิ์บริษัท derive จาก role ฝั่ง server เสมอ ไม่รับจาก DTO — คอลัมน์นี้ default เป็น []
    // และไม่มีเส้นทางไหนเคยเขียนค่าให้ จนเกิดเหตุ 2026-09-08 ที่ [] ถูกตีความว่า "ไม่มีสิทธิ์"
    const access = roleCompanyAccess(dto.role);
    const created = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          email: dto.email,
          password: hashedPassword,
          name: dto.name,
          role: dto.role as UserRole,
          accessibleCompanies: [...access.accessible],
          primaryCompany: access.primary,
          branchId: dto.branchId || null,
          employeeId: dto.employeeId || null,
          nickname: dto.nickname || null,
          phone: dto.phone || null,
          lineId: dto.lineId || null,
          address: dto.address || null,
          avatarUrl: dto.avatarUrl || null,
          startDate: dto.startDate ? new Date(dto.startDate) : null,
          nationalId: dto.nationalId || null,
          birthDate: dto.birthDate ? new Date(dto.birthDate) : null,
        },
        select: { id: true },
      });
      if (dto.employee) {
        await this.employees.upsertProfileTx(tx, u.id, dto.employee, actor);
      }
      return u;
    });
    return this.findOneFull(created.id);
  }

  async getSavedSignature(userId: string): Promise<string | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { savedSignature: true },
    });
    return user?.savedSignature || null;
  }

  async saveSignature(userId: string, signatureImage: string): Promise<{ success: boolean }> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { savedSignature: signatureImage },
    });
    return { success: true };
  }

  async deleteSavedSignature(userId: string): Promise<{ success: boolean }> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { savedSignature: null },
    });
    return { success: true };
  }

  /**
   * InternalControlActionBar — flat list of users + their canReverseOverride
   * flag. Used by the ReversePermissionCard when the mode is CUSTOM.
   * Returns an array (no pagination) — assumes user count fits the screen.
   */
  async listReverseOverrides() {
    return this.prisma.user.findMany({
      where: { deletedAt: null, isActive: true, email: { notIn: SYSTEM_USER_EMAILS } },
      select: {
        id: true,
        email: true,
        name: true,
        nickname: true,
        role: true,
        canReverseOverride: true,
      },
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
    });
  }

  /**
   * รีเซ็ตรหัสตอกบัตร (ลงเวลา ก้อน 10): สุ่ม 6 หลัก เก็บเป็น hashPII (unique ทั้งบริษัท — ชนแล้วสุ่มใหม่) คืนรหัสครั้งเดียว
   * audit ไม่เก็บรหัส · ใช้ได้เฉพาะ OWNER (controller)
   */
  async resetAttendancePin(id: string, actorUserId: string): Promise<{ pin: string }> {
    const user = await this.prisma.user.findFirst({ where: { id, deletedAt: null }, select: { id: true, name: true, nickname: true } });
    if (!user) throw new NotFoundException('ไม่พบผู้ใช้งาน');
    const salt = process.env.PII_HASH_SALT || '';
    for (let attempt = 0; attempt < 5; attempt++) {
      const pin = String(randomInt(0, 1_000_000)).padStart(6, '0');
      try {
        await this.prisma.user.update({ where: { id }, data: { attendancePinHash: hashPII(pin, salt) }, select: { id: true } });
        await this.audit.log({ userId: actorUserId, action: 'ATTENDANCE_PIN_RESET', entity: 'user', entityId: id, newValue: { targetUserName: user.name, attempt } });
        return { pin };
      } catch (err) {
        if ((err as { code?: string }).code !== 'P2002') throw err;
      }
    }
    throw new ConflictException('สุ่มรหัสไม่สำเร็จ (ชนซ้ำ) — ลองใหม่อีกครั้ง');
  }

  /**
   * InternalControlActionBar — set or clear the per-user reverse-permission
   * override. `null` means "follow role-based mode" (most users).
   *
   * Writes a `USER_REVERSE_OVERRIDE_CHANGED` AuditLog row so OWNER-driven
   * privilege flips show up in the audit trail (matches the existing
   * pattern for `SYSTEM_CONFIG_UPDATE` on reverse_permission flag).
   */
  async setReverseOverride(id: string, value: boolean | null, actorUserId?: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, role: true, canReverseOverride: true, name: true },
    });
    if (!user) throw new NotFoundException('ไม่พบผู้ใช้งาน');

    const updated = await this.prisma.user.update({
      where: { id },
      data: { canReverseOverride: value },
      select: { id: true, canReverseOverride: true },
    });

    await this.audit.log({
      userId: actorUserId,
      action: 'USER_REVERSE_OVERRIDE_CHANGED',
      entity: 'user',
      entityId: id,
      oldValue: { canReverseOverride: user.canReverseOverride, targetUserName: user.name },
      newValue: { canReverseOverride: value, targetUserName: user.name },
    });

    return updated;
  }

  async update(id: string, dto: UpdateUserDto) {
    return this.prisma.$transaction(async (tx) => {
      await lockEmployeeAccess(tx);
      await assertNotLastOwner(tx, id, dto);
      const user = await tx.user.findUnique({ where: { id } });
      if (!user) throw new NotFoundException('ไม่พบผู้ใช้งาน');

      // T7-C7 — if this update deactivates the user (true → false transition
      // OR fresh deactivation request), revoke all of their refresh tokens so
      // their sessions don't live on for up to 7 days past the deactivation.
      const isNowBeingDeactivated =
        dto.isActive === false && user.isActive === true;

      // เกณฑ์เดียวกับ `updateFull` — สอง endpoint นี้รับ `UpdateUserDto` ตัวเดียวกันและ
      // ตั้งรหัสผ่านได้ทั้งคู่ (บรรทัด `if (dto.password) data.password = ...` ข้างล่าง)
      // ปล่อยให้ต่างกันเมื่อไร = ความปลอดภัยขึ้นกับว่าผู้เรียกบังเอิญใช้ route ไหน
      const mustRevokeSessions = isNowBeingDeactivated || !!dto.password;

      const data: Prisma.UserUncheckedUpdateInput = {};
      if (dto.name !== undefined) data.name = dto.name;
      if (dto.role !== undefined) {
        data.role = dto.role as UserRole;
        // สิทธิ์บริษัท derive ใหม่ **เฉพาะตอน role เปลี่ยนจริง** ไม่ใช่ทุกครั้งที่ payload มี role มาด้วย —
        // ฟอร์มผู้ใช้ (UserDetailPage.tsx buildBody) ยัด `role` ทุกครั้งแม้แก้แค่เบอร์โทร ⇒ ถ้าเขียนตาม
        // `!== undefined` การบันทึกโปรไฟล์ธรรมดาจะรีเซ็ตสิทธิ์ที่ตั้งมือไว้กลับเป็นค่า default ของ role
        // และเมื่อคอลัมน์ไม่ว่างแล้ว resolveCompanyAccess จะไม่แก้กลับให้อีก = ค่าที่ทับกลายเป็นถาวร
        if (dto.role !== user.role) {
          const access = roleCompanyAccess(dto.role);
          data.accessibleCompanies = [...access.accessible];
          data.primaryCompany = access.primary;
        }
      }
      if (dto.branchId !== undefined) data.branchId = dto.branchId || null;
      if (dto.isActive !== undefined) data.isActive = dto.isActive;
      if (dto.password) data.password = await bcrypt.hash(dto.password, 10);
      if (dto.employeeId !== undefined) data.employeeId = dto.employeeId || null;
      if (dto.nickname !== undefined) data.nickname = dto.nickname || null;
      if (dto.phone !== undefined) data.phone = dto.phone || null;
      if (dto.lineId !== undefined) data.lineId = dto.lineId || null;
      if (dto.address !== undefined) data.address = dto.address || null;
      if (dto.avatarUrl !== undefined) data.avatarUrl = dto.avatarUrl || null;
      if (dto.startDate !== undefined) data.startDate = dto.startDate ? new Date(dto.startDate) : null;
      if (dto.nationalId !== undefined) data.nationalId = dto.nationalId || null;
      if (dto.birthDate !== undefined) data.birthDate = dto.birthDate ? new Date(dto.birthDate) : null;
      if (dto.defaultCashAccountCode !== undefined) data.defaultCashAccountCode = dto.defaultCashAccountCode || null;

      const updated = await tx.user.update({
        where: { id },
        data,
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          branchId: true,
          isActive: true,
          employeeId: true,
          nickname: true,
          phone: true,
          lineId: true,
          address: true,
          avatarUrl: true,
          startDate: true,
          nationalId: true,
          birthDate: true,
          defaultCashAccountCode: true,
          branch: { select: { id: true, name: true } },
        },
      });

      if (mustRevokeSessions) {
        // Account changes and session revocation are atomic. Propagate failures:
        // a PostgreSQL statement error aborts this transaction even if caught in JS.
        // Write both fields because refreshToken() checks isRevoked.
        await tx.refreshToken.updateMany({
          where: { userId: id, isRevoked: false },
          data: { isRevoked: true, revokedAt: new Date() },
        });
      }

      return updated;
    });
  }

  async updateFull(id: string, dto: UpdateUserProfileDto, actor?: Actor) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('ไม่พบผู้ใช้งาน');

    const isNowBeingDeactivated = dto.isActive === false && user.isActive === true;

    // เพิกถอน session ทุกอันเมื่อปิดใช้งาน **หรือ** เปลี่ยนรหัสผ่าน (OWNER รีเซ็ตให้จาก
    // /users). การเปลี่ยนรหัสอย่างเดียวไม่ทำให้ session เดิมตาย — refresh token อยู่ได้ถึง
    // JWT_REFRESH_EXPIRATION (7 วัน) และ `refreshToken()` ไม่ได้เทียบรหัสผ่าน ⇒ คนที่รู้
    // รหัสเก่ายังใช้ต่อได้ ซึ่งเป็นเหตุผลที่รีเซ็ตตั้งแต่แรก. เกณฑ์เดียวกับ
    // `AuthService.resetPassword` (self-service) ที่ revoke ทั้งหมดเช่นกัน
    const mustRevokeSessions = isNowBeingDeactivated || !!dto.password;

    const data: Prisma.UserUncheckedUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.role !== undefined) {
      data.role = dto.role as UserRole;
      // สิทธิ์บริษัท derive ใหม่ **เฉพาะตอน role เปลี่ยนจริง** ไม่ใช่ทุกครั้งที่ payload มี role มาด้วย —
      // ฟอร์มผู้ใช้ (UserDetailPage.tsx buildBody) ยัด `role` ทุกครั้งแม้แก้แค่เบอร์โทร ⇒ ถ้าเขียนตาม
      // `!== undefined` การบันทึกโปรไฟล์ธรรมดาจะรีเซ็ตสิทธิ์ที่ตั้งมือไว้กลับเป็นค่า default ของ role
      // และเมื่อคอลัมน์ไม่ว่างแล้ว resolveCompanyAccess จะไม่แก้กลับให้อีก = ค่าที่ทับกลายเป็นถาวร
      if (dto.role !== user.role) {
        const access = roleCompanyAccess(dto.role);
        data.accessibleCompanies = [...access.accessible];
        data.primaryCompany = access.primary;
      }
    }
    if (dto.branchId !== undefined) data.branchId = dto.branchId || null;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    if (dto.password) data.password = await bcrypt.hash(dto.password, 10);
    if (dto.employeeId !== undefined) data.employeeId = dto.employeeId || null;
    if (dto.nickname !== undefined) data.nickname = dto.nickname || null;
    if (dto.phone !== undefined) data.phone = dto.phone || null;
    if (dto.lineId !== undefined) data.lineId = dto.lineId || null;
    if (dto.address !== undefined) data.address = dto.address || null;
    if (dto.avatarUrl !== undefined) data.avatarUrl = dto.avatarUrl || null;
    if (dto.startDate !== undefined) data.startDate = dto.startDate ? new Date(dto.startDate) : null;
    if (dto.nationalId !== undefined) data.nationalId = dto.nationalId || null;
    if (dto.birthDate !== undefined) data.birthDate = dto.birthDate ? new Date(dto.birthDate) : null;
    if (dto.defaultCashAccountCode !== undefined)
      data.defaultCashAccountCode = dto.defaultCashAccountCode || null;

    await this.prisma.$transaction(async (tx) => {
      await lockEmployeeAccess(tx);
      await assertNotLastOwner(tx, id, dto);
      await tx.user.update({ where: { id }, data });

      if (dto.employee) {
        await this.employees.upsertProfileTx(tx, id, dto.employee, actor);
      }

      if (mustRevokeSessions) {
        // ใช้รูปเดียวกับ `AuthService.revokeAllUserTokens` — เดิมกรอง/เขียนแค่ `revokedAt`
        // ทำให้แถวยังมี `isRevoked = false` ซึ่งเป็นฟิลด์ที่ `refreshToken()` ใช้ตัดสิน
        // (การปิดใช้งานรอดมาได้เพราะ refresh ตรวจ `user.isActive` ซ้ำอีกชั้น — แต่การ
        // เปลี่ยนรหัสผ่านไม่มีตาข่ายนั้น จึงต้องเขียน `isRevoked` ให้ถูกต้อง)
        await tx.refreshToken.updateMany({
          where: { userId: id, isRevoked: false },
          data: { isRevoked: true, revokedAt: new Date() },
        });
      }
    });

    await this.audit.log({
      userId: actor?.userId,
      action: 'USER_PROFILE_UPDATED',
      entity: 'user',
      entityId: id,
      newValue: { ...dto, password: dto.password ? '***' : undefined },
      ipAddress: actor?.ipAddress,
      userAgent: actor?.userAgent,
    });

    return this.findOneFull(id);
  }

  async updateExtension(userId: string, extension: string | null | undefined): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId, deletedAt: null },
      data: { yeastarExtension: extension ?? null },
    });
  }

  async updateDefaultCashAccount(userId: string, code: string | null): Promise<{ defaultCashAccountCode: string | null }> {
    const result = await this.prisma.user.update({
      where: { id: userId, deletedAt: null },
      data: { defaultCashAccountCode: code },
      select: { defaultCashAccountCode: true },
    });
    return result;
  }
}
