import { AccessSocketBoundary } from '../employee-access/access-socket-boundary';
import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service';
import { Server, Socket } from 'socket.io';
import { CHAT_EVENTS, CHAT_CLIENT_EVENTS, CHAT_ROOMS } from '../chat-engine/constants/chat-events';
import { MessageRouterService } from '../chat-engine/services/message-router.service';
import { RoomManagerService } from '../chat-engine/services/room-manager.service';
import { PresenceService } from './services/presence.service';
import { CollisionDetectionService } from './services/collision-detection.service';
import { LeadScoringService } from './services/lead-scoring.service';
import { staffDisplayName } from '@installment/shared';

/**
 * Staff Chat WebSocket Gateway — the /chat namespace.
 *
 * Handles real-time communication between staff members and the chat system.
 * Staff connect via socket.io, join rooms for sessions they're monitoring,
 * and receive live updates when customers send messages.
 *
 * Authentication: JWT token passed in handshake auth or query params.
 * Rooms:
 * - chat:inbox — all staff see new/updated rooms
 * - chat:room:{id} — per-room channel for messages
 * - chat:staff:{userId} — personal notifications
 */
@WebSocketGateway({
  namespace: '/chat',
  cors: {
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean | string) => void,
    ) => {
      if (!origin) return callback(null, true);
      const allowed = (process.env.FRONTEND_URL || 'http://localhost:5173')
        .split(',')
        .map((o) => o.trim());
      if (!allowed.includes('https://bestchoicephone.app')) {
        allowed.push('https://bestchoicephone.app');
      }
      if (allowed.includes(origin)) return callback(null, origin);
      callback(null, false);
    },
    credentials: true,
  },
})
export class StaffChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(StaffChatGateway.name);

  constructor(
    private messageRouter: MessageRouterService,
    private roomManager: RoomManagerService,
    private presenceService: PresenceService,
    private collisionDetectionService: CollisionDetectionService,
    private jwtService: JwtService,
    private configService: ConfigService,
    private leadScoring: LeadScoringService,
    private prisma: PrismaService,
    private accessBoundary: AccessSocketBoundary,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    // Verify JWT from handshake auth.token (sent by frontend)
    const token = client.handshake.auth?.token as string;
    if (!token) {
      this.logger.warn('[WS] Connection rejected — no token in handshake');
      client.disconnect();
      return;
    }

    let userId: string;
    let userName: string;
    try {
      const payload = this.jwtService.verify(token, {
        secret: this.configService.get<string>('JWT_SECRET'),
      });
      if ((payload.aud && payload.aud !== 'admin') || payload.role === 'CUSTOMER') throw new Error('Staff token required');
      userId = payload.sub;
      client.data.staffUserId = userId;
      client.data.staffTokenExpiresAt = payload.exp ? payload.exp * 1000 : undefined;
      if (!await this.accessBoundary.allowLegacy(client)) return;
      userName = payload.name ?? 'staff';
      // Attach to socket data for later use
      (client as any).userId = userId;
      (client as any).userName = userName;
    } catch {
      this.logger.warn('[WS] Connection rejected — invalid JWT');
      client.disconnect();
      return;
    }

    // Mirror the REST JwtStrategy: a valid signature is not enough — reject
    // deactivated/deleted users (whose token may still be unexpired). Wrapped in
    // its own try/catch so a DB blip can't become an unhandled rejection that
    // crashes the process — fail closed (reject the socket) on any DB error.
    let user: { isActive: boolean; name: string; nickname: string | null; role: string } | null = null;
    try {
      user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { isActive: true, name: true, nickname: true, role: true },
      });
    } catch (err) {
      this.logger.error(`[WS] DB error during connect user check (${userId})`, err);
      client.disconnect();
      return;
    }
    if (!user || !user.isActive) {
      this.logger.warn(`[WS] Connection rejected — user ${userId} missing or inactive`);
      client.disconnect();
      return;
    }
    userName = staffDisplayName(user) || userName;
    (client as any).userName = userName;
    (client as any).role = user.role;

    // Track presence
    this.presenceService.setOnline(userId, client.id);

    // Join personal room and inbox
    client.join(CHAT_ROOMS.staff(userId));
    client.join(CHAT_ROOMS.INBOX);

    // Broadcast presence to other staff
    this.accessBoundary.emit(this.server, CHAT_ROOMS.INBOX, CHAT_EVENTS.PRESENCE, {
      userId,
      userName,
      status: 'online',
    });

    this.logger.log(`[WS] Staff connected: ${userName} (${userId})`);
  }

  async handleDisconnect(client: Socket): Promise<void> {
    const userId = (client as any).userId as string;
    if (!userId) return;

    this.presenceService.setOffline(userId, client.id);

    // Clean up collision detection viewers for this user, and tell each affected
    // room its viewer list changed (so other staff's "viewing" banner clears
    // when this staff's tab closes/crashes instead of clicking away).
    const affectedRooms = this.collisionDetectionService.removeViewerFromAll(userId);
    for (const roomId of affectedRooms) {
      this.accessBoundary.emit(this.server, CHAT_ROOMS.room(roomId), CHAT_EVENTS.VIEWERS, {
        roomId,
        viewers: this.collisionDetectionService.getViewers(roomId),
      });
    }

    // Only broadcast offline if no more connections from this user
    if (!this.presenceService.isOnline(userId)) {
      this.accessBoundary.emit(this.server, CHAT_ROOMS.INBOX, CHAT_EVENTS.PRESENCE, {
        userId,
        status: 'offline',
      });
    }

    this.logger.log(`[WS] Staff disconnected: ${userId}`);
  }

  @SubscribeMessage(CHAT_CLIENT_EVENTS.JOIN)
  async handleJoinRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string },
  ): Promise<void> {
    if (!await this.accessBoundary.allowLegacy(client)) return;
    client.join(CHAT_ROOMS.room(data.roomId));
    this.logger.debug(`[WS] ${(client as any).userId} joined room ${data.roomId}`);
  }

  @SubscribeMessage(CHAT_CLIENT_EVENTS.LEAVE)
  async handleLeaveRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string },
  ): Promise<void> {
    if (!await this.accessBoundary.allowLegacy(client)) return;
    const userId = (client as any).userId as string;
    client.leave(CHAT_ROOMS.room(data.roomId));

    // Remove from collision detection
    if (userId) {
      this.collisionDetectionService.removeViewer(data.roomId, userId);

      // Broadcast updated viewer list to remaining viewers
      const viewers = this.collisionDetectionService.getViewers(data.roomId);
      this.accessBoundary.emit(this.server, CHAT_ROOMS.room(data.roomId), CHAT_EVENTS.VIEWERS, {
        roomId: data.roomId,
        viewers,
      });
    }
  }

  @SubscribeMessage(CHAT_CLIENT_EVENTS.SEND)
  async handleSendMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string; text: string },
  ): Promise<void> {
    if (!await this.accessBoundary.allowLegacy(client)) return;
    const userId = (client as any).userId as string;
    if (!userId || !data.roomId || !data.text) return;

    // Warn if another staff is also viewing this room
    if (this.collisionDetectionService.isCollision(data.roomId, userId)) {
      const viewers = this.collisionDetectionService.getViewers(data.roomId);
      client.emit(CHAT_EVENTS.COLLISION_WARNING, {
        roomId: data.roomId,
        viewers: viewers.filter((v) => v.userId !== userId),
      });
    }

    // Send through engine (saves message + sends to customer via adapter)
    const sendResult = await this.messageRouter.sendStaffMessage({
      roomId: data.roomId,
      staffId: userId,
      text: data.text,
    });

    // Broadcast to all staff in the room
    // 🔴 ต้องบอกสถานะการส่งไปด้วย — เดิม broadcast เหมือนสำเร็จเสมอ เพื่อนร่วมทีมจึงเห็น
    // บับเบิลปกติทั้งที่ลูกค้าไม่ได้รับ แล้วเข้าใจว่า "ตอบแล้ว" ⇒ ลูกค้าหลุดเงียบ
    this.accessBoundary.emit(this.server, CHAT_ROOMS.room(data.roomId), CHAT_EVENTS.MESSAGE_NEW, {
      roomId: data.roomId,
      role: 'STAFF',
      staffId: userId,
      text: data.text,
      createdAt: new Date().toISOString(),
      delivered: sendResult.success,
    });

    // Notify external delivery (LINE/FB/etc.) failure.
    // 🔴 ยิงให้ **ทั้งห้อง** ไม่ใช่แค่ `client` — คนที่สองที่เปิดห้องเดียวกันอยู่ต้องเห็นด้วย
    // ว่าข้อความนั้นยังไม่ถึงลูกค้า ไม่งั้นเขาจะข้ามห้องนี้ไปเพราะคิดว่าเพื่อนตอบแล้ว
    if (!sendResult.success) {
      this.accessBoundary.emit(this.server, CHAT_ROOMS.room(data.roomId), CHAT_EVENTS.MESSAGE_SEND_FAILED, {
        roomId: data.roomId,
        text: data.text,
        error: sendResult.error,
      });
    }

    // Auto-update lead score after new message
    this.leadScoring.scoreSession(data.roomId).catch((err) =>
      this.logger.error('Lead scoring failed', err),
    );
  }

  @SubscribeMessage(CHAT_CLIENT_EVENTS.TYPING_START)
  async handleTypingStart(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string },
  ): Promise<void> {
    if (!await this.accessBoundary.allowLegacy(client)) return;
    const userId = (client as any).userId as string;
    const userName = (client as any).userName as string | undefined;
    this.accessBoundary.emit(this.server, CHAT_ROOMS.room(data.roomId), CHAT_EVENTS.TYPING, {
      roomId: data.roomId,
      userId,
      userName,
      role: 'STAFF',
      isTyping: true,
    }, client.id);
  }

  @SubscribeMessage(CHAT_CLIENT_EVENTS.TYPING_STOP)
  async handleTypingStop(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string },
  ): Promise<void> {
    if (!await this.accessBoundary.allowLegacy(client)) return;
    const userId = (client as any).userId as string;
    const userName = (client as any).userName as string | undefined;
    this.accessBoundary.emit(this.server, CHAT_ROOMS.room(data.roomId), CHAT_EVENTS.TYPING, {
      roomId: data.roomId,
      userId,
      userName,
      role: 'STAFF',
      isTyping: false,
    }, client.id);
  }

  @SubscribeMessage(CHAT_CLIENT_EVENTS.READ)
  async handleMarkRead(
    @ConnectedSocket() _client: Socket,
    @MessageBody() data: { roomId: string },
  ): Promise<void> {
    if (!await this.accessBoundary.allowLegacy(_client)) return;
    if (!data.roomId) return;
    const now = new Date();
    const result = await this.roomManager.markMessagesRead(data.roomId, now);
    this.logger.debug(`[WS] Mark read: room ${data.roomId} (${result.count} messages)`);
  }

  @SubscribeMessage(CHAT_CLIENT_EVENTS.VIEW_ROOM)
  async handleViewRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string },
  ): Promise<void> {
    if (!await this.accessBoundary.allowLegacy(client)) return;
    const userId = (client as any).userId as string;
    const userName = (client as any).userName as string;
    if (!userId || !data.roomId) return;

    // Track this viewer
    this.collisionDetectionService.addViewer(data.roomId, userId, userName);

    // Get all current viewers
    const viewers = this.collisionDetectionService.getViewers(data.roomId);

    // Broadcast viewer list to everyone in the room
    this.accessBoundary.emit(this.server, CHAT_ROOMS.room(data.roomId), CHAT_EVENTS.VIEWERS, {
      roomId: data.roomId,
      viewers,
    });

    // If collision detected, send warning to the joining user
    if (this.collisionDetectionService.isCollision(data.roomId, userId)) {
      client.emit(CHAT_EVENTS.COLLISION_WARNING, {
        roomId: data.roomId,
        viewers: viewers.filter((v) => v.userId !== userId),
      });
    }
  }

  // ─── Public methods for other services to emit events ──────

  /** Notify staff about a new customer message (called by MessageRouter) */
  emitNewMessage(roomId: string, payload: Record<string, unknown>): void {
    this.accessBoundary.emit(this.server, CHAT_ROOMS.room(roomId), CHAT_EVENTS.MESSAGE_NEW, payload);
    this.accessBoundary.emit(this.server, CHAT_ROOMS.INBOX, CHAT_EVENTS.ROOM_UPDATE, {
      roomId,
      ...payload,
    });
  }

  /**
   * แจ้งทั้งห้องว่าข้อความที่เพิ่งส่งไปไม่ถึงลูกค้า (token หมดอายุ / พ้น 24 ชม. / rate limit)
   * ยิงระดับห้อง ไม่ใช่เฉพาะคนส่ง — คนที่สองต้องไม่เข้าใจผิดว่าเคสนี้ตอบไปแล้ว
   */
  emitSendFailed(roomId: string, payload: { text: string; error?: string }): void {
    this.accessBoundary.emit(this.server, CHAT_ROOMS.room(roomId), CHAT_EVENTS.MESSAGE_SEND_FAILED, {
      roomId,
      ...payload,
    });
  }

  /** Notify staff about room state change (assignment, status, etc.) */
  emitRoomUpdate(roomId: string, payload: Record<string, unknown>): void {
    this.accessBoundary.emit(this.server, CHAT_ROOMS.room(roomId), CHAT_EVENTS.ROOM_UPDATE, payload);
    this.accessBoundary.emit(this.server, CHAT_ROOMS.INBOX, CHAT_EVENTS.ROOM_UPDATE, payload);
  }

  /** โน้ตภายในของห้องเปลี่ยน — ส่งให้คนที่เปิดห้องอยู่ (ไม่ส่งเข้า INBOX: โน้ตไม่กระทบรายการซ้าย) */
  emitNoteChanged(roomId: string, payload: Record<string, unknown>): void {
    this.accessBoundary.emit(this.server, CHAT_ROOMS.room(roomId), CHAT_EVENTS.NOTE_CHANGED, payload);
  }

  /** Notify a specific staff member */
  emitToStaff(staffId: string, event: string, payload: Record<string, unknown>): void {
    this.accessBoundary.emit(this.server, CHAT_ROOMS.staff(staffId), event, payload);
  }
}
