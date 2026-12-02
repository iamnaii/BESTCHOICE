import { ResponseCycleService } from './response-cycle.service';
import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Inject,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { ChatRoomStatus, MessageRole } from '@prisma/client';
import { IChatGateway, CHAT_GATEWAY_TOKEN } from '../interfaces/chat-gateway.interface';

/** Roles eligible to be assigned/transferred chat rooms. Single source of truth — do NOT duplicate inline. */
const CHAT_ELIGIBLE_ROLES = ['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES'] as const;

/**
 * AssignmentService — manages staff ↔ room assignment.
 *
 * Handles assign, transfer (re-assign), and resolve operations.
 * Emits WebSocket events via IChatGateway for real-time updates.
 */
@Injectable()
export class AssignmentService {
  private readonly logger = new Logger(AssignmentService.name);

  constructor(
    private prisma: PrismaService,
    @Optional() @Inject(CHAT_GATEWAY_TOKEN) private gateway?: IChatGateway,
    @Optional() private responseCycles?: ResponseCycleService,
  ) {}

  /**
   * Throw a clean 404 for an unknown / inactive / deleted staff id, instead of
   * letting `chatRoom.update({ assignedToId })` raise a Prisma P2003 foreign-key
   * error that the global filter surfaces as a 500 + Sentry alert.
   */
  private async assertStaffExists(staffId: string): Promise<void> {
    const user = await this.prisma.user.findFirst({
      where: { id: staffId, deletedAt: null, isActive: true },
      select: { id: true },
    });
    if (!user) throw new NotFoundException('ไม่พบพนักงานที่ระบุ หรือถูกปิดใช้งาน');
  }

  /** Assign a room to a staff member */
  async assign(roomId: string, staffId: string): Promise<void> {
    const room = await this.prisma.chatRoom.findUnique({
      where: { id: roomId },
      select: { id: true, assignedToId: true },
    });
    if (!room) throw new NotFoundException('ไม่พบ room');
    await this.assertStaffExists(staffId);

    await this.prisma.chatRoom.update({
      where: { id: roomId },
      data: {
        assignedToId: staffId,
        status: ChatRoomStatus.ACTIVE,
      },
    });

    // Log activity
    await this.prisma.staffChatActivity.create({
      data: {
        staffId,
        action: 'assign',
        metadata: { roomId },
      },
    });

    this.logger.log(`Room ${roomId} assigned to staff ${staffId}`);
    this.gateway?.emitRoomUpdate(roomId, { event: 'assigned', roomId, assignedToId: staffId });
    this.gateway?.emitToStaff(staffId, 'chat:assigned', { roomId, assignedToId: staffId });
  }

  /**
   * ใครตอบก่อนได้เป็นเจ้าของ (สเปก §5 · คำตัดสินเจ้าของ 2026-09-05)
   *
   * เรียกจาก MessageRouterService.sendStaffMessage **หลังคำตอบถึงลูกค้าแล้ว** เท่านั้น
   * updateMany แบบมีเงื่อนไข ⇒ สองคนตอบห้องว่างพร้อมกันได้เจ้าของคนเดียว ไม่มี activity/WS ซ้ำ
   * ห้องที่มีเจ้าของแล้ว คนอื่นตอบได้โดยเจ้าของไม่เปลี่ยน (คืน false เงียบ ๆ)
   */
  async claimIfUnassigned(roomId: string, staffId: string): Promise<boolean> {
    const res = await this.prisma.chatRoom.updateMany({
      where: { id: roomId, assignedToId: null, deletedAt: null },
      data: { assignedToId: staffId, status: ChatRoomStatus.ACTIVE },
    });
    if (res.count !== 1) return false;

    await this.prisma.staffChatActivity.create({
      data: { staffId, action: 'assign', metadata: { roomId, source: 'reply' } },
    });

    this.logger.log(`Room ${roomId} claimed by staff ${staffId} (first reply)`);
    this.gateway?.emitRoomUpdate(roomId, { event: 'assigned', roomId, assignedToId: staffId });
    this.gateway?.emitToStaff(staffId, 'chat:assigned', { roomId, assignedToId: staffId });
    return true;
  }

  /**
   * Transfer a room from one staff to another.
   *
   * T4-C11 — commission-hijack guard: if the customer in this chat room
   * has already SIGNED a contract (any contract the customer owns that is
   * post-DRAFT / has a signature or has moved into ACTIVE workflow), the
   * sale is effectively booked to the current owner of the chat. Allowing
   * a transfer post-signature lets agent B inherit the chat ownership
   * and claim the commission on agent A's deal via CRM attribution.
   *
   * Reject the transfer. OWNER may override (with audit trail) when a
   * genuine escalation is needed — the override is the loud path so
   * collusion leaves fingerprints.
   */
  async transfer(
    roomId: string,
    fromStaffId: string,
    toStaffId: string,
    actorRole?: string,
  ): Promise<void> {
    const room = await this.prisma.chatRoom.findUnique({
      where: { id: roomId },
      select: { id: true, assignedToId: true, customerId: true },
    });
    if (!room) throw new NotFoundException('ไม่พบ room');
    if (toStaffId === fromStaffId) throw new BadRequestException('ไม่สามารถโอนให้ตัวเองได้');
    await this.assertStaffExists(toStaffId);

    // T4-C11: block handoff if customer has a signed / active contract
    if (room.customerId) {
      const signedContract = await this.prisma.contract.findFirst({
        where: {
          customerId: room.customerId,
          deletedAt: null,
          OR: [
            // Workflow-level: approved means contract is past signature gate
            { workflowStatus: 'APPROVED' },
            // Status-level: anything past DRAFT is "already signed" territory
            { status: { in: ['ACTIVE', 'COMPLETED', 'OVERDUE', 'DEFAULT'] } },
            // Belt-and-suspenders: any signature row on the contract
            { signatures: { some: { deletedAt: null } } },
          ],
        },
        select: { id: true, contractNumber: true },
      });

      if (signedContract) {
        if (actorRole !== 'OWNER') {
          throw new ForbiddenException(
            `ลูกค้าเซ็นสัญญาแล้ว (${signedContract.contractNumber}) — ห้ามโอนห้องแชทเพื่อป้องกันการแย่งค่าคอมมิชชัน หากจำเป็น ให้ OWNER เป็นผู้โอน`,
          );
        }
        // OWNER override — loud audit log
        await this.prisma.auditLog.create({
          data: {
            userId: fromStaffId,
            action: 'CHAT_HANDOFF_POST_SIGNATURE_OVERRIDE',
            entity: 'chat_room',
            entityId: roomId,
            newValue: {
              contractId: signedContract.id,
              contractNumber: signedContract.contractNumber,
              fromStaffId,
              toStaffId,
              overriddenBy: 'OWNER',
            },
          },
        });
        this.logger.warn(
          `[Handoff] OWNER override — room ${roomId} transferred post-signature (${signedContract.contractNumber})`,
        );
      }
    }

    await this.prisma.chatRoom.update({
      where: { id: roomId },
      data: { assignedToId: toStaffId },
    });

    // Log both sides of the transfer
    await this.prisma.staffChatActivity.createMany({
      data: [
        {
          staffId: fromStaffId,
          action: 'transfer_out',
          metadata: { roomId, toStaffId },
        },
        {
          staffId: toStaffId,
          action: 'transfer_in',
          metadata: { roomId, fromStaffId },
        },
      ],
    });

    this.logger.log(
      `Room ${roomId} transferred from ${fromStaffId} to ${toStaffId}`,
    );
    this.gateway?.emitRoomUpdate(roomId, { event: 'transferred', roomId, assignedToId: toStaffId, fromStaffId });
    this.gateway?.emitToStaff(fromStaffId, 'chat:assigned', { roomId, assignedToId: toStaffId, transferred: true });
    this.gateway?.emitToStaff(toStaffId, 'chat:assigned', { roomId, assignedToId: toStaffId, transferred: true });
  }

  /** Resolve/close a room — marks as IDLE */
  async resolve(roomId: string, staffId: string): Promise<void> {
    const room = await this.prisma.chatRoom.findUnique({
      where: { id: roomId },
      select: { id: true },
    });
    if (!room) throw new NotFoundException('ไม่พบ room');

    if (this.responseCycles && await this.responseCycles.enabled()) {
      await this.prisma.$transaction(async tx => {
        const resolvedAt = new Date();
        await this.responseCycles!.resolveInTx(tx, { roomId, resolvedAt });
        await tx.chatRoom.update({ where: { id: roomId }, data: { status: ChatRoomStatus.IDLE, handoffMode: false, resolvedAt } });
      });
    } else {
    await this.prisma.chatRoom.update({
      where: { id: roomId },
      data: {
        status: ChatRoomStatus.IDLE,
        handoffMode: false,
        resolvedAt: new Date(),
        // ปิดแชทโดยไม่ต้องตอบ (ลูกค้าพิมพ์ขอบคุณ) = ออกจากคิว "รอตอบ" (สเปก §4.3)
        waitingSince: null,
      },
    });
    }

    await this.prisma.staffChatActivity.create({
      data: {
        staffId,
        action: 'resolve',
        metadata: { roomId },
      },
    });

    this.logger.log(`Room ${roomId} resolved by staff ${staffId}`);
    this.gateway?.emitRoomUpdate(roomId, { event: 'resolved', roomId, resolvedBy: staffId });
  }

  /** เวลาที่ลูกค้าเริ่มรอ = ข้อความ CUSTOMER ใบแรกหลังคำตอบ (STAFF) ใบล่าสุด · null = ไม่ได้รอ */
  private async computeWaitingSince(roomId: string): Promise<Date | null> {
    const lastReply = await this.prisma.chatMessage.findFirst({
      where: { roomId, deletedAt: null, role: MessageRole.STAFF },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    const firstUnanswered = await this.prisma.chatMessage.findFirst({
      where: {
        roomId,
        deletedAt: null,
        role: MessageRole.CUSTOMER,
        ...(lastReply ? { createdAt: { gt: lastReply.createdAt } } : {}),
      },
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true },
    });
    return firstUnanswered?.createdAt ?? null;
  }

  /** Inverse of resolve — reactivate a resolved room (for undo). */
  async reopen(roomId: string, staffId: string): Promise<void> {
    const room = await this.prisma.chatRoom.findUnique({
      where: { id: roomId },
      select: { id: true },
    });
    if (!room) throw new NotFoundException('ไม่พบ room');

    // เปิดงานกลับ = ข้อมูลต้องพูดความจริง: ถ้าข้อความล่าสุดเป็นของลูกค้าที่ยังไม่มีคนตอบ
    // ห้องต้องกลับเข้าคิว "รอตอบ" ด้วย (กติกาเดียวกับ CLI reset-inbox-day-one: นับเฉพาะ STAFF เป็นคำตอบ)
    const waitingSince = await this.computeWaitingSince(roomId);
    await this.prisma.chatRoom.update({
      where: { id: roomId },
      data: { status: ChatRoomStatus.ACTIVE, resolvedAt: null, waitingSince },
    });

    await this.prisma.staffChatActivity.create({
      data: {
        staffId,
        action: 'reopen',
        metadata: { roomId },
      },
    });

    this.logger.log(`Room ${roomId} reopened by staff ${staffId}`);
    this.gateway?.emitRoomUpdate(roomId, { event: 'reopened', roomId, reopenedBy: staffId });
  }

  /**
   * Auto-assign: round-robin to least-busy online staff.
   * Falls back to any staff with OWNER/BRANCH_MANAGER/FINANCE_MANAGER/SALES role
   * if no one is explicitly online.
   *
   * ⚠️ dead code ตั้งแต่ Task 8 — ไม่มีผู้เรียกใน production แล้ว: การแจกห้องอัตโนมัติถูกแทนที่
   * ด้วย "ใครตอบก่อนได้เป็นเจ้าของ" (claimIfUnassigned หลังคำตอบถึงลูกค้า · สเปก §5)
   * เก็บไว้รอรอบเก็บกวาด — อย่าอ่านว่าระบบยังแจกงานอัตโนมัติอยู่
   */
  async autoAssign(roomId: string): Promise<string | null> {
    // Get staff with open room counts
    const counts = await this.getStaffRoomCounts();
    const countMap = new Map(counts.map((c) => [c.staffId, c.activeCount]));

    // Get all eligible staff (active, not deleted)
    const eligibleStaff = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        isActive: true,
        role: { in: [...CHAT_ELIGIBLE_ROLES] },
      },
      select: { id: true },
    });

    if (eligibleStaff.length === 0) return null;

    // Pick the one with fewest active rooms (round-robin / least-busy)
    let bestStaffId = eligibleStaff[0].id;
    let bestCount = countMap.get(bestStaffId) ?? 0;

    for (const staff of eligibleStaff) {
      const count = countMap.get(staff.id) ?? 0;
      if (count < bestCount) {
        bestCount = count;
        bestStaffId = staff.id;
      }
    }

    await this.assign(roomId, bestStaffId);
    return bestStaffId;
  }

  /** Get room counts per staff (for load balancing) */
  async getStaffRoomCounts(): Promise<
    { staffId: string; activeCount: number }[]
  > {
    const counts = await this.prisma.chatRoom.groupBy({
      by: ['assignedToId'],
      where: {
        assignedToId: { not: null },
        status: ChatRoomStatus.ACTIVE,
        deletedAt: null,
      },
      _count: { id: true },
    });

    return counts
      .filter((c) => c.assignedToId !== null)
      .map((c) => ({
        staffId: c.assignedToId!,
        activeCount: c._count.id,
      }));
  }

  /** Staff eligible to receive a transfer (active, eligible roles) joined with
   *  their active-room load. Used by GET /staff/online for the transfer picker.
   *  Distinct from getStaffRoomCounts (which only returns staff that already hold
   *  rooms and is shaped for the auto-assign load balancer). */
  async getAssignableStaff(): Promise<
    { id: string; name: string; nickname: string | null; email: string; activeCount: number }[]
  > {
    const [staff, counts] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          deletedAt: null,
          isActive: true,
          role: { in: [...CHAT_ELIGIBLE_ROLES] },
        },
        select: { id: true, name: true, nickname: true, email: true },
        orderBy: { name: 'asc' },
      }),
      this.getStaffRoomCounts(),
    ]);
    const countMap = new Map(counts.map((c) => [c.staffId, c.activeCount]));
    return staff.map((s) => ({
      id: s.id,
      name: s.name,
      nickname: s.nickname,
      email: s.email,
      activeCount: countMap.get(s.id) ?? 0,
    }));
  }
}
