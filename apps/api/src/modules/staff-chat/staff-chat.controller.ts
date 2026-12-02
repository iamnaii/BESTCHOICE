import type { WorkScope } from '@installment/shared';
import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  Req,
  UseGuards,
  Delete,
  UseInterceptors,
  UploadedFile,
  ParseFilePipe,
  MaxFileSizeValidator,
  FileTypeValidator,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  Logger,
  ParseUUIDPipe,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RoomManagerService } from '../chat-engine/services/room-manager.service';
import { AssignmentService } from '../chat-engine/services/assignment.service';
import { ConversationTagService } from '../chat-engine/services/conversation-tag.service';
import { HandoffManagerService } from '../chat-engine/services/handoff-manager.service';
import { StaffMessageService } from './services/staff-message.service';
import { CannedResponseBubbleService } from './services/canned-response-bubble.service';
import { CannedResponseQuickReplyService } from './services/canned-response-quickreply.service';
import { CannedResponseSenderService } from './services/canned-response-sender.service';
import { AiAssistantService } from './services/ai-assistant.service';
import { RoomAiAccessService, StaffAiActor } from './services/room-ai-access.service';
import { MediaContentService } from './services/media-content.service';
import { ChatToContractService } from './services/chat-to-contract.service';
import { AiSuggestService } from './services/ai-suggest.service';
import { LeadScoringService } from './services/lead-scoring.service';
import { ProductDetectService } from './services/product-detect.service';
import { AiTrainingService } from './services/ai-training.service';
import { AiAutoReplyService } from './services/ai-auto-reply.service';
import { AiImportService } from './services/ai-import.service';
import { AiMetricsService } from './services/ai-metrics.service';
import { TrainingExtractCron } from './cron/training-extract.cron';
import { EmbeddingBackfillCron } from './cron/embedding-backfill.cron';
import { AiSuggestRequestDto } from './dto/ai-suggest.dto';
import { SaveFeedbackDto } from './dto/ai-training.dto';
import { UpdateAiSettingsDto } from './dto/ai-settings.dto';
import { CreateBubbleDto } from './dto/create-bubble.dto';
import { UpdateBubbleDto } from './dto/update-bubble.dto';
import { CreateQuickReplyDto } from './dto/create-quick-reply.dto';
import { UpdateQuickReplyDto } from './dto/update-quick-reply.dto';
import { UpdateCannedResponseDto } from './dto/update-canned-response.dto';
import { ReadAllDto } from './dto/read-all.dto';
import { SessionQueryDto } from '../chat-engine/dto/session-query.dto';
import { RoomMessageSearchDto } from './dto/room-message-search.dto';
import { ChatRoomStatus, ChatChannel, ChatPriority } from '@prisma/client';
import { MessageRouterService } from '../chat-engine/services/message-router.service';
import { StaffChatGateway } from './staff-chat.gateway';
import { CHAT_EVENTS, CHAT_ROOMS } from '../chat-engine/constants/chat-events';
import { SamePersonService } from '../chat-prospects/same-person.service';
import { isChatPlaceholder } from '../chat-prospects/chat-placeholder';
import { reportAsOf, reportDayStart } from '../../utils/date.util';
import { staffDisplayName } from '@installment/shared';

@Controller('staff-chat')
@UseGuards(JwtAuthGuard, RolesGuard)
export class StaffChatController {
  private readonly logger = new Logger(StaffChatController.name);
  constructor(
    private roomManager: RoomManagerService,
    private assignment: AssignmentService,
    private tags: ConversationTagService,
    private handoff: HandoffManagerService,
    private staffMessage: StaffMessageService,
    private aiAssistant: AiAssistantService,
    private mediaContent: MediaContentService,
    private chatToContract: ChatToContractService,
    private messageRouter: MessageRouterService,
    private aiSuggest: AiSuggestService,
    private leadScoring: LeadScoringService,
    private productDetect: ProductDetectService,
    private aiTraining: AiTrainingService,
    private aiAutoReply: AiAutoReplyService,
    private aiImport: AiImportService,
    private aiMetrics: AiMetricsService,
    private config: ConfigService,
    private trainingExtractCron: TrainingExtractCron,
    private embeddingBackfillCron: EmbeddingBackfillCron,
    private staffChatGateway: StaffChatGateway,
    private cannedResponseBubble: CannedResponseBubbleService,
    private cannedResponseQuickReply: CannedResponseQuickReplyService,
    private cannedResponseSender: CannedResponseSenderService,
    private roomAiAccess: RoomAiAccessService,
    private samePerson: SamePersonService,
  ) {}

  // ─── Rooms ────────────────────────────────────────────

  @Get('rooms')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async listRooms(
    @Query() query: SessionQueryDto,
    @Req() req: { user?: { id: string }; entityScope?: WorkScope['company'] },
  ) {
    return this.roomManager.listRooms({
      company: req.entityScope,
      channel: query.channel as ChatChannel | undefined,
      status: query.status as ChatRoomStatus | undefined,
      priority: query.priority as ChatPriority | undefined,
      assignedToId: query.assignedToId,
      unassignedOnly: query.unassignedOnly,
      unreadOnly: query.unreadOnly,
      waiting: query.waiting,
      openOnly: query.openOnly,
      // มุมมอง "ตอบไม่ทัน" (สเปก §7 แก้ไข 2026-09-05) — FACEBOOK ที่รออยู่แต่พ้นหน้าต่าง 24 ชม.
      expired: query.expired,
      channels: query.channels
        ? (query.channels.split(',').filter(Boolean) as ChatChannel[])
        : undefined,
      aiStatus: query.aiStatus as 'ai' | 'human' | 'pending' | undefined,
      search: query.search,
      page: query.page,
      limit: query.limit,
    }, req.user);
  }

  /** นัดที่ถึงเวลา/ใกล้ถึง/เลยไม่เกิน 24 ชม. ของทุกห้อง — แถบเตือนเหนือทุกแผงของ inbox */
  @Get('appointments/due')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async listDueAppointments() {
    return this.roomManager.listDueAppointments();
  }

  @Get('rooms/counts')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async getRoomCounts(
    @Req() req: { user: { id: string }; entityScope?: WorkScope['company'] },
    // ชิปช่องทางต้องนับในจักรวาลของแท็บที่เปิดอยู่ ไม่ใช่ทั้งบริษัท — ไม่ส่ง tab มา
    // จะได้ตัวเลขของแท็บ "ทั้งหมด" ซึ่งเป็นค่าเริ่มต้นที่ปลอดภัยที่สุด
    @Query() query: { tab?: string; aiStatus?: string },
  ) {
    return this.roomManager.getRoomBadgeCounts(req.user.id, {
      company: req.entityScope,
      tab: query.tab === 'waiting' || query.tab === 'mine' ? query.tab : 'all',
      aiStatus:
        query.aiStatus === 'ai' || query.aiStatus === 'human' || query.aiStatus === 'pending'
          ? query.aiStatus
          : undefined,
    });
  }

  @Get('rooms/:id')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async getRoom(@Param('id') id: string, @Req() req: { user: { id: string; role: string } }) {
    const found = await this.roomManager.findById(id);
    if (!found) throw new NotFoundException('ไม่พบห้องแชท');
    // SALES may only open rooms assigned to them (or still unassigned, which they can pick up).
    // The room payload includes customer PII (phone/nationalId), so a SALES user must not be
    // able to read an arbitrary room by guessing its id. Cross-branch roles see all rooms.
    if (req.user.role === 'SALES' && found.assignedToId && found.assignedToId !== req.user.id) {
      // บอกชื่อคนที่ถืออยู่ด้วย — ข้อความลอย ๆ ทำให้พนักงานไม่รู้ว่าต้องไปคุยกับใคร
      // และหน้าจอเดิมไม่แสดงอะไรเลย (ดู index.tsx: sessionQuery ไม่มี error handling)
      throw new ForbiddenException(
        found.assignedTo?.name
          ? `ห้องนี้ ${staffDisplayName(found.assignedTo)} กำลังดูแลอยู่ — ขอให้เขาโอนให้ก่อนจึงจะเปิดได้`
          : 'ไม่มีสิทธิ์เข้าถึงห้องแชทนี้',
      );
    }
    // Task 33 — ป้าย "ยืนยัน OTP แล้ว"/"ยกเลิกผูกแล้ว" ที่หัวห้อง: สถานะคำนวณฝั่ง server (ไม่มี U-id) แบบเดียวกับรายชื่อแชท
    const [room] = await this.roomManager.attachFinanceLineStatus([found]);
    // ผู้สนใจอัตโนมัติ (สเปค 3.1): ติดธง chatPlaceholder ให้การ์ดขวารู้ว่าห้องนี้ยังไม่มีคนจริงผูกอยู่
    const customer = room.customer
      ? { ...room.customer, chatPlaceholder: isChatPlaceholder(room.customer) }
      : null;
    // คำใบ้ "อาจเป็นคนเดียวกัน" (สเปค 3.6) — คำนวณเฉพาะห้องที่มีลูกค้าผูกอยู่แล้ว ไม่ทำ fuzzy ไม่รวมอัตโนมัติ
    const possibleSamePerson = customer ? await this.samePerson.findForRoom(id) : [];
    // PDPA: a SALES user can open an unassigned room to pick it up, but must not be
    // able to harvest national-ID PII by enumerating room ids. Redact nationalId unless
    // the room is theirs — the inbox UI does not display it anyway.
    if (req.user.role === 'SALES' && room.assignedToId !== req.user.id && customer) {
      return { ...room, customer: { ...customer, nationalId: null }, possibleSamePerson };
    }
    return { ...room, customer, possibleSamePerson };
  }

  @Get('rooms/:id/messages/search')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async searchRoomMessages(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: RoomMessageSearchDto,
    @Req() req: { user: { id: string }; entityScope?: WorkScope['company'] },
  ) {
    return this.roomManager.searchRoomMessages(id, query, req.user, req.entityScope);
  }

  @Get('rooms/:id/messages')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async getMessages(
    @Param('id') id: string,
    @Query('limit') limit?: string,
    @Query('around', new ParseUUIDPipe({ optional: true })) around?: string,
    @Req() req?: { user: { id: string }; entityScope?: WorkScope['company'] },
  ) {
    if (around) {
      if (!req?.user) throw new ForbiddenException('กรุณาเข้าสู่ระบบ');
      return this.roomManager.getMessageContext(id, around, req.user, req.entityScope);
    }
    // Clamp the page size: an unbounded `?limit=` lets a client pull the whole
    // message history, and `?limit=abc` → NaN → `take: NaN` → a Prisma 500.
    const parsed = limit ? parseInt(limit, 10) : 50;
    const safeLimit = Math.min(Math.max(Number.isFinite(parsed) ? parsed : 50, 1), 100);
    return this.roomManager.getRecentMessages(id, safeLimit);
  }

  @Post('rooms/:id/messages')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES')
  async sendRoomMessage(
    @Param('id') id: string,
    @Body() body: { text: string; clientMessageId?: string },
    @Req() req: { user: { id: string } },
  ) {
    const text = (body?.text ?? '').trim();
    if (!text) {
      return { success: false, error: 'กรุณาพิมพ์ข้อความก่อนส่ง' };
    }
    const result = await this.messageRouter.sendStaffMessage({
      roomId: id,
      staffId: req.user.id,
      text,
      clientMessageId: body?.clientMessageId,
    });

    // Broadcast to staff viewing this room so the message appears in real-time
    // 🔴 `delivered` สำคัญ — เดิมเส้นทางนี้ (เส้นหลักที่หน้าเว็บใช้) ไม่เคยบอกว่าส่งล้มเหลว
    // เลยแม้แต่ช่องทางเดียว ทุกคนในห้องเห็นเป็นบับเบิลปกติทั้งที่ลูกค้าไม่ได้รับ
    this.staffChatGateway.emitNewMessage(id, {
      id: result.message?.id,
      roomId: id,
      role: 'STAFF',
      staffId: req.user.id,
      text,
      clientMessageId: body?.clientMessageId,
      createdAt: result.message?.createdAt?.toISOString?.() ?? new Date().toISOString(),
      delivered: result.success,
    });

    if (!result.success) {
      this.staffChatGateway.emitSendFailed(id, { text, error: result.error });
    }

    return result;
  }

  // ─── Unread + Search ────────────────────────────────────

  @Get('unread-count')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async getUnreadCount(@Req() req: { user: { id: string }; entityScope?: WorkScope['company'] }) {
    return this.roomManager.getUnreadCount(req.user.id, req.entityScope);
  }

  @Get('search')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async searchMessages(
    @Query('q') query: string,
    @Query('channel') channel?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.roomManager.searchMessages({
      query: query || '',
      channel: channel as any,
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  // ─── Assignment ────────────────────────────────────────

  @Patch('rooms/:id/assign')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER')
  async assignRoom(
    @Param('id') id: string,
    @Body('staffId') staffId: string,
    @Req() req: any,
  ) {
    await this.assignment.assign(id, staffId);
    await this.roomEventNote(id, async () => {
      const [to, by] = await Promise.all([this.roomManager.getStaffName(staffId), this.roomManager.getStaffName(req.user?.id)]);
      return `มอบหมายให้ ${to} โดย ${by}`;
    });
    return { success: true };
  }

  /** ข้อความระบบในกระทู้ "ใครทำอะไรกับห้องนี้" — best-effort ห้ามทำให้คำสั่งหลักล้ม (สเปกแผงกลาง 2026-09-06) */
  private async roomEventNote(roomId: string, build: () => Promise<string>) {
    try {
      await this.messageRouter.postSystemNote(roomId, await build());
    } catch (err) {
      this.logger.warn(`[room event note] ${roomId}: ${err instanceof Error ? err.message : err}`);
    }
  }

  @Patch('rooms/:id/customer')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async linkCustomerToRoom(
    @Param('id') id: string,
    @Body('customerId') customerId: string,
    @Req() req: { user: { id: string; role: string } },
  ) {
    if (!customerId || typeof customerId !== 'string') {
      throw new BadRequestException('กรุณาระบุ customerId');
    }
    // M-A4: additive — `absorbed` = ผลการรวมผู้สนใจอัตโนมัติที่ผูกห้องทำให้ (null = ไม่ได้รวม)
    // ไม่ส่งแถวห้องกลับ — คำตอบเดิมไม่เคยมี (เพิ่มคีย์อย่างเดียว)
    const { absorbed } = await this.roomManager.linkCustomer(id, customerId, req.user);
    return { success: true, absorbed };
  }

  /** กด "ไม่ใช่" บนคำใบ้อาจเป็นคนเดียวกัน — ไม่ถามซ้ำสำหรับคนนั้น (สเปค 3.6) */
  @Patch('rooms/:id/same-person/dismiss')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async dismissSamePerson(
    @Param('id') id: string,
    @Body('customerId') customerId: string,
    @Req() req: { user: { id: string; role: string } },
  ) {
    if (!customerId || typeof customerId !== 'string') {
      throw new BadRequestException('กรุณาระบุ customerId');
    }
    await this.samePerson.dismiss(id, customerId, req.user);
    return { success: true };
  }

  @Patch('rooms/:id/transfer')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER')
  async transferRoom(
    @Param('id') id: string,
    @Body('toStaffId') toStaffId: string,
    @Req() req: any,
  ) {
    // T4-C11: service rejects post-signature handoff unless actorRole=OWNER
    await this.assignment.transfer(id, req.user.id, toStaffId, req.user.role);
    return { success: true };
  }

  @Patch('rooms/:id/resolve')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async resolveRoom(@Param('id') id: string, @Req() req: any) {
    await this.assignment.resolve(id, req.user.id);
    await this.roomEventNote(id, async () => `ปิดงานโดย ${await this.roomManager.getStaffName(req.user.id)}`);
    return { success: true };
  }

  @Patch('rooms/:id/reopen')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async reopenRoom(@Param('id') id: string, @Req() req: any) {
    await this.assignment.reopen(id, req.user.id);
    await this.roomEventNote(id, async () => `เปิดห้องใหม่โดย ${await this.roomManager.getStaffName(req.user.id)}`);
    return { success: true };
  }

  // ─── Tags ──────────────────────────────────────────────

  @Post('rooms/:id/tags')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async addTag(
    @Param('id') id: string,
    @Body('tag') tag: string,
  ) {
    await this.tags.addTag(id, tag);
    return { success: true };
  }

  @Delete('rooms/:id/tags/:tag')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async removeTag(@Param('id') id: string, @Param('tag') tag: string) {
    await this.tags.removeTag(id, tag);
    return { success: true };
  }

  @Get('tags')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async getAllTags() {
    return this.tags.getAllUniqueTags();
  }

  // ─── Canned Responses ─────────────────────────────────

  @Get('canned-responses')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async getCannedResponses(
    @Query('category') category?: string,
    @Query('includeHidden') includeHidden?: string,
  ) {
    return this.staffMessage.getCannedResponses(category, includeHidden === 'true');
  }

  @Get('rooms/:roomId/canned-responses/:id/preview')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async previewCannedResponse(
    @Param('roomId') roomId: string,
    @Param('id') id: string,
  ) {
    return this.staffMessage.getCannedResponseExpanded(id, roomId);
  }

  /**
   * Phase 4a — multi-bubble send. Loads the template, filters bubbles by
   * the room's channel, expands variables, then dispatches each bubble
   * sequentially through the channel adapter. Returns counts of sent /
   * dropped (unsupported on channel) / errors so the UI can surface
   * partial-success states.
   */
  @Post('rooms/:roomId/send-canned-response')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async sendCannedResponse(
    @Param('roomId') roomId: string,
    @Body() body: { templateId: string },
    @Req() req: { user: { id: string } },
  ) {
    if (!body?.templateId || typeof body.templateId !== 'string') {
      throw new BadRequestException('กรุณาระบุ templateId');
    }
    return this.cannedResponseSender.send(roomId, body.templateId, req.user.id);
  }

  @Post('canned-responses')
  @Roles('OWNER', 'BRANCH_MANAGER')
  async createCannedResponse(@Body() body: { shortcut: string; title: string; content: string; category?: string; sortOrder?: number }) {
    return this.staffMessage.createCannedResponse(body);
  }

  @Patch('canned-responses/reorder')
  @Roles('OWNER', 'BRANCH_MANAGER')
  async reorderCannedResponses(
    @Body() body: { items: Array<{ id: string; sortOrder: number; category: string | null }> },
  ) {
    const items = body?.items ?? [];
    if (!Array.isArray(items)) {
      throw new BadRequestException('items ต้องเป็น array');
    }
    if (items.length > 200) {
      throw new BadRequestException('reorder รับสูงสุด 200 รายการต่อครั้ง');
    }
    for (const item of items) {
      if (typeof item.id !== 'string' || !item.id) {
        throw new BadRequestException('item.id ต้องเป็น string');
      }
      if (!Number.isInteger(item.sortOrder) || item.sortOrder < 0) {
        throw new BadRequestException('sortOrder ต้องเป็นจำนวนเต็ม >= 0');
      }
      if (item.category !== null && typeof item.category !== 'string') {
        throw new BadRequestException('category ต้องเป็น string หรือ null');
      }
      if (typeof item.category === 'string' && item.category.length > 100) {
        throw new BadRequestException('category ยาวเกิน 100 ตัวอักษร');
      }
    }
    return this.staffMessage.reorderCannedResponses(items);
  }

  // ─── Bubble CRUD (Phase 1) ───────────────────────────

  @Get('canned-responses/:id/bubbles')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async listBubbles(@Param('id') id: string) {
    return this.cannedResponseBubble.listBubbles(id);
  }

  @Post('canned-responses/:id/bubbles')
  @Roles('OWNER', 'BRANCH_MANAGER')
  async createBubble(@Param('id') id: string, @Body() body: CreateBubbleDto) {
    return this.cannedResponseBubble.createBubble(id, body);
  }

  @Patch('canned-responses/bubbles/reorder')
  @Roles('OWNER', 'BRANCH_MANAGER')
  async reorderBubbles(@Body() body: { items: Array<{ id: string; sortOrder: number }> }) {
    return this.cannedResponseBubble.reorderBubbles(body.items);
  }

  @Patch('canned-responses/bubbles/:bubbleId')
  @Roles('OWNER', 'BRANCH_MANAGER')
  async updateBubble(@Param('bubbleId') bubbleId: string, @Body() body: UpdateBubbleDto) {
    return this.cannedResponseBubble.updateBubble(bubbleId, body);
  }

  @Delete('canned-responses/bubbles/:bubbleId')
  @Roles('OWNER', 'BRANCH_MANAGER')
  async deleteBubble(@Param('bubbleId') bubbleId: string) {
    return this.cannedResponseBubble.deleteBubble(bubbleId);
  }

  // ─── Quick Reply CRUD (Phase 2) ──────────────────────

  @Get('canned-responses/:id/quick-replies')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async listQuickReplies(@Param('id') id: string) {
    return this.cannedResponseQuickReply.list(id);
  }

  @Post('canned-responses/:id/quick-replies')
  @Roles('OWNER', 'BRANCH_MANAGER')
  async createQuickReply(@Param('id') id: string, @Body() body: CreateQuickReplyDto) {
    return this.cannedResponseQuickReply.create(id, body);
  }

  @Patch('canned-responses/quick-replies/reorder')
  @Roles('OWNER', 'BRANCH_MANAGER')
  async reorderQuickReplies(@Body() body: { items: Array<{ id: string; sortOrder: number }> }) {
    return this.cannedResponseQuickReply.reorder(body.items);
  }

  @Patch('canned-responses/quick-replies/:qrId')
  @Roles('OWNER', 'BRANCH_MANAGER')
  async updateQuickReply(@Param('qrId') qrId: string, @Body() body: UpdateQuickReplyDto) {
    return this.cannedResponseQuickReply.update(qrId, body);
  }

  @Delete('canned-responses/quick-replies/:qrId')
  @Roles('OWNER', 'BRANCH_MANAGER')
  async deleteQuickReply(@Param('qrId') qrId: string) {
    return this.cannedResponseQuickReply.delete(qrId);
  }

  @Patch('canned-responses/:id')
  @Roles('OWNER', 'BRANCH_MANAGER')
  async updateCannedResponse(@Param('id') id: string, @Body() body: UpdateCannedResponseDto) {
    return this.staffMessage.updateCannedResponse(id, body);
  }

  @Delete('canned-responses/:id')
  @Roles('OWNER')
  async deleteCannedResponse(@Param('id') id: string) {
    return this.staffMessage.deleteCannedResponse(id);
  }

  // ─── Handoff ───────────────────────────────────────────

  @Patch('rooms/:id/return-to-ai')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER')
  async returnToAI(@Param('id') id: string) {
    await this.handoff.resolveHandoff(id, true);
    return { success: true };
  }

  // ─── Presence ──────────────────────────────────────────

  @Get('staff/online')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async getOnlineStaff() {
    return this.assignment.getAssignableStaff();
  }

  // ─── AI Assistant ──────────────────────────────────────

  @Post('rooms/:id/summary')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async summarizeRoom(@Param('id') id: string, @Req() req: { user: StaffAiActor }) {
    await this.roomAiAccess.assertAccess(id, req.user);
    const summary = await this.aiAssistant.summarizeConversation(id, req.user.id);
    return { summary };
  }

  @Post('ai/adjust-tone')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async adjustTone(@Body() body: { text: string; tone: 'formal' | 'casual' | 'friendly' }, @Req() req: { user: StaffAiActor }) {
    const adjusted = await this.aiAssistant.adjustTone(body.text, body.tone, req.user.id);
    return { text: adjusted };
  }

  @Post('rooms/:id/suggest')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async getSuggestions(@Param('id') id: string, @Body() dto: AiSuggestRequestDto, @Req() req: { user: StaffAiActor }) {
    await this.roomAiAccess.assertAccess(id, req.user);
    const enabled = this.config.get<string>('AI_SUGGEST_ENABLED') === 'true';
    const hasApiKey = !!this.config.get<string>('ANTHROPIC_API_KEY');
    // Allow mock mode (no API key) even without AI_SUGGEST_ENABLED
    if (!enabled && hasApiKey) {
      return { suggestions: [], detectedProducts: [], processingTimeMs: 0 };
    }
    return this.aiSuggest.suggest(id, dto.currentDraft, req.user.id);
  }

  @Get('rooms/:id/products')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async getDetectedProducts(@Param('id') id: string): Promise<any[]> {
    const messages = await this.roomManager.getRecentMessages(id, 20, { signMedia: false });
    const texts = messages.map((m: any) => m.text ?? '').filter(Boolean);
    return this.productDetect.detectProducts(texts);
  }

  @Get('rooms/:id/lead-score')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async getLeadScore(@Param('id') id: string): Promise<any> {
    return this.leadScoring.scoreSession(id);
  }

  // ─── Media Content ────────────────────────────────────

  @Get('messages/:messageId/audio')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async getAudioUrl(@Param('messageId') messageId: string) {
    return this.mediaContent.getAudioUrl(messageId);
  }

  // ─── File Upload ──────────────────────────────────────

  @Post('rooms/:id/upload')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  @UseInterceptors(FileInterceptor('file'))
  async uploadFile(
    @Param('id') roomId: string,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 10 * 1024 * 1024, message: 'ไฟล์มีขนาดเกิน 10MB' }),
          new FileTypeValidator({ fileType: /^(image\/(jpeg|png|webp)|application\/pdf|application\/(msword|vnd\.openxmlformats))/ }),
        ],
        fileIsRequired: true,
        errorHttpStatusCode: 400,
      }),
    )
    file: Express.Multer.File,
    @Body('clientMessageId') clientMessageId: string | undefined,
    @Req() req: Request,
  ) {
    const userId = (req as Request & { user?: { id: string } }).user?.id;
    return this.roomManager.uploadFile(roomId, file, userId, clientMessageId);
  }

  // ─── Contract Prefill ─────────────────────────────────

  @Get('rooms/:id/contract-prefill')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async getContractPrefill(@Param('id') id: string) {
    return this.chatToContract.getContractPrefill(id);
  }

  // ─── Pin / Unpin Room ─────────────────────────────────

  @Post('rooms/:id/pin')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async pinRoom(@Param('id') id: string, @Req() req: any) {
    const userId = req.user.id;
    await this.roomManager.pinRoom(id, userId);
    return { success: true };
  }

  @Delete('rooms/:id/pin')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async unpinRoom(@Param('id') id: string) {
    await this.roomManager.unpinRoom(id);
    return { success: true };
  }

  // ─── Mark as Read ─────────────────────────────────────

  @Post('rooms/:id/read')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async markAsRead(@Param('id') id: string) {
    return this.roomManager.markAsRead(id);
  }

  @Post('rooms/read-all')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async markAllAsRead(@Body() dto: ReadAllDto) {
    return this.roomManager.markAllAsRead(dto.roomIds);
  }

  // ─── Customer-scoped messages (LineChatPanel — Customer 360) ──

  /**
   * Last N messages of the Customer 360 "แชท LINE" tab (LineChatPanel). With an
   * active FINANCE OTP link: that LINE's LINE_FINANCE room only (no room yet =
   * empty, roomId null — never another LINE's room). Without one: the
   * customer's newest LINE room, read only (sending answers 400).
   * Branch scope (Task 29 #3 — owner decision 2026-10-31): the same rule as the
   * collections LINE send button (lineSendCustomerScope) — cross-branch roles
   * see every customer; others only a customer with a contract in their branch
   * or one they hold a live DailyAssignment for today; out of scope = 404.
   * See RoomManagerService.getCustomerMessages · security.md LINE rule 9.
   *
   * Returns messages in reverse-chronological order (newest first) so
   * `before=<oldest.id>` paging walks backward through history. The frontend
   * reverses for display.
   */
  @Get('customer/:customerId/messages')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES', 'ACCOUNTANT')
  async getCustomerMessages(
    @Param('customerId') customerId: string,
    @Req() req: { user: { id: string; role: string; branchId: string | null } },
    @Query('limit') limit?: string,
    @Query('before') before?: string,
  ) {
    const take = Math.min(Math.max(parseInt(limit ?? '30', 10) || 30, 1), 100);
    return this.roomManager.getCustomerMessages(customerId, req.user, take, before);
  }

  /**
   * Inline send from the Customer 360 "แชท LINE" tab — this tab SENDS. The
   * recipient is the LINE of the customer's active FINANCE OTP link only
   * (findFinanceLineRecipient), via that LINE's LINE_FINANCE room through
   * `MessageRouterService` — never "the customer's newest LINE room" (an
   * unlinked LINE's room keeps customerId). No active link → 400
   * LINE_FINANCE_NOT_VERIFIED_MESSAGE · only a LINE_SHOP room → 400
   * LINE_SHOP_STAFF_SEND_DISABLED_MESSAGE · verified but the LINE never chatted
   * (no room yet) → { success: false } "รอลูกค้าทักก่อน" below. The
   * customer.lineIdFinance column plays no part. Out of the caller's
   * collections LINE send scope (Task 29 #3, same rule as the GET) → 404
   * before anything else. See RoomManagerService.sendCustomerMessage ·
   * security.md LINE rule 9.
   */
  @Post('customer/:customerId/messages')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES', 'ACCOUNTANT')
  async sendCustomerMessage(
    @Param('customerId') customerId: string,
    @Body() body: { text: string },
    @Req() req: { user: { id: string; role: string; branchId: string | null } },
  ) {
    const text = (body?.text ?? '').trim();
    if (!text) {
      return { success: false, error: 'กรุณาพิมพ์ข้อความก่อนส่ง' };
    }

    const sent = await this.roomManager.sendCustomerMessage(customerId, req.user, text);

    if (!sent.room) {
      return {
        success: false,
        error: 'ลูกค้ายังไม่เคยทักเข้ามาในแชท LINE — รอลูกค้าทักก่อน',
      };
    }

    // Broadcast to staff viewing this room so the message appears in real-time
    this.staffChatGateway.emitNewMessage(sent.room.id, {
      roomId: sent.room.id,
      role: 'STAFF',
      staffId: req.user.id,
      text,
      createdAt: new Date().toISOString(),
    });

    return sent.result;
  }

  // ─── Cross-Channel Rooms ──────────────────────────────

  @Get('rooms/:id/cross-channel')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async getCrossChannelRooms(@Param('id') id: string, @Req() req: { user: { id: string } }, @Query() scope: Partial<WorkScope> = {}) {
    return this.roomManager.getCrossChannelRooms(id, req.user, scope);
  }

  // ─── AI Training & Settings ───────────────────────────

  @Post('ai/training-feedback')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES')
  async saveTrainingFeedback(@Body() dto: SaveFeedbackDto) {
    return this.aiTraining.saveFeedback(dto);
  }

  @Get('ai/training-stats')
  @Roles('OWNER')
  async getTrainingStats() {
    return this.aiTraining.getTrainingStats();
  }

  @Get('ai/settings')
  @Roles('OWNER')
  async getAiSettings() {
    return this.aiAutoReply.getSettings();
  }

  @Get('ai/status')
  @Roles('OWNER')
  async getAiStatus() {
    return this.aiAutoReply.getRuntimeStatus();
  }

  @Patch('ai/settings')
  @Roles('OWNER')
  async updateAiSettings(@Body() dto: UpdateAiSettingsDto) {
    return this.aiAutoReply.updateSettings(dto);
  }

  @Post('ai/test-send')
  @Roles('OWNER')
  async testSendAi() {
    return this.aiAutoReply.testSend();
  }

  // ─── AI Import & Metrics ──────────────────────────────

  @Post('ai/import')
  @Roles('OWNER')
  @UseInterceptors(FileInterceptor('file'))
  async importChatHistory(@UploadedFile() file: Express.Multer.File) {
    const content = file.buffer.toString('utf-8');
    const isJSON = file.originalname.endsWith('.json');
    const rows = isJSON ? this.aiImport.parseJSON(content) : this.aiImport.parseCSV(content);
    return this.aiImport.importChatHistory(rows);
  }

  @Get('ai/metrics')
  @Roles('OWNER')
  async getAiMetrics(@Query('from') from?: string, @Query('to') to?: string) {
    return this.aiMetrics.getMetrics(
      from ? reportDayStart(from) : undefined,
      to ? reportAsOf(to) : undefined,
    );
  }

  @Post('ai/training-extract')
  @Roles('OWNER')
  async triggerTrainingExtract() {
    return this.trainingExtractCron.extractTrainingPairs();
  }

  @Post('ai/embedding-backfill')
  @Roles('OWNER')
  async triggerEmbeddingBackfill() {
    return this.embeddingBackfillCron.backfillEmbeddings();
  }
}
