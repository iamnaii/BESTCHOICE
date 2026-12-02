import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { MessageRole } from '@prisma/client';
import { staffDisplayName } from '@installment/shared';

/**
 * ChatAnalyticsService — aggregates chat metrics for the analytics dashboard.
 *
 * Metrics: response time, resolution rate, channel volume, AI vs human ratio.
 */
@Injectable()
export class ChatAnalyticsService {
  private readonly logger = new Logger(ChatAnalyticsService.name);

  constructor(private prisma: PrismaService) {}

  /** Overview stats for a date range */
  async getOverview(startDate: Date, endDate: Date) {
    const where = {
      createdAt: { gte: startDate, lte: endDate },
      deletedAt: null,
    };

    const [
      totalSessions,
      resolvedSessions,
      handoffSessions,
      totalMessages,
      botMessages,
      staffMessages,
    ] = await Promise.all([
      this.prisma.chatRoom.count({ where }),
      this.prisma.chatRoom.count({
        where: { ...where, resolvedAt: { not: null } },
      }),
      this.prisma.chatRoom.count({
        where: { ...where, handoffMode: true },
      }),
      this.prisma.chatMessage.count({
        where: { createdAt: { gte: startDate, lte: endDate }, deletedAt: null },
      }),
      this.prisma.chatMessage.count({
        where: {
          createdAt: { gte: startDate, lte: endDate },
          role: MessageRole.BOT,
          deletedAt: null,
        },
      }),
      this.prisma.chatMessage.count({
        where: {
          createdAt: { gte: startDate, lte: endDate },
          role: MessageRole.STAFF,
          deletedAt: null,
        },
      }),
    ]);

    const resolutionRate =
      totalSessions > 0 ? Math.round((resolvedSessions / totalSessions) * 100) : 0;
    const handoffRate =
      totalSessions > 0 ? Math.round((handoffSessions / totalSessions) * 100) : 0;
    const aiRatio =
      totalMessages > 0 ? Math.round((botMessages / totalMessages) * 100) : 0;

    return {
      totalSessions,
      resolvedSessions,
      handoffSessions,
      totalMessages,
      botMessages,
      staffMessages,
      resolutionRate,
      handoffRate,
      aiRatio,
    };
  }

  /** Volume per channel */
  async getChannelVolume(startDate: Date, endDate: Date) {
    const result = await this.prisma.chatRoom.groupBy({
      by: ['channel'],
      where: {
        createdAt: { gte: startDate, lte: endDate },
        deletedAt: null,
      },
      _count: { id: true },
    });

    return result.map((r) => ({
      channel: r.channel,
      count: r._count.id,
    }));
  }

  /** Staff performance: resolved sessions & avg response time per staff */
  async getStaffPerformance(startDate: Date, endDate: Date) {
    const sessions = await this.prisma.chatRoom.findMany({
      where: {
        createdAt: { gte: startDate, lte: endDate },
        assignedToId: { not: null },
        deletedAt: null,
      },
      select: {
        assignedToId: true,
        resolvedAt: true,
        createdAt: true,
        firstResponseAt: true,
        assignedTo: { select: { id: true, name: true, nickname: true } },
      },
    });

    const staffMap = new Map<
      string,
      { staffId: string; staffName: string; resolvedCount: number; responseTimes: number[] }
    >();

    for (const s of sessions) {
      const staffId = s.assignedToId!;
      if (!staffMap.has(staffId)) {
        staffMap.set(staffId, {
          staffId,
          staffName: staffDisplayName(s.assignedTo) || 'ไม่ทราบชื่อ',
          resolvedCount: 0,
          responseTimes: [],
        });
      }
      const entry = staffMap.get(staffId)!;

      if (s.resolvedAt !== null) {
        entry.resolvedCount++;
      }
      if (s.firstResponseAt) {
        const mins = (s.firstResponseAt.getTime() - s.createdAt.getTime()) / 60000;
        entry.responseTimes.push(mins);
      }
    }

    return Array.from(staffMap.values()).map((entry) => ({
      staffId: entry.staffId,
      staffName: entry.staffName,
      resolvedCount: entry.resolvedCount,
      avgResponseMinutes:
        entry.responseTimes.length > 0
          ? Math.round(
              entry.responseTimes.reduce((a, b) => a + b, 0) / entry.responseTimes.length,
            )
          : 0,
    }));
  }

  /** Average first response time (in minutes) */
  async getAvgFirstResponseTime(startDate: Date, endDate: Date) {
    const sessions = await this.prisma.chatRoom.findMany({
      where: {
        createdAt: { gte: startDate, lte: endDate },
        firstResponseAt: { not: null },
        deletedAt: null,
      },
      select: { createdAt: true, firstResponseAt: true },
    });

    if (sessions.length === 0) return { avgMinutes: 0, sampleSize: 0 };

    const totalMinutes = sessions.reduce((sum, s) => {
      const diff =
        (s.firstResponseAt!.getTime() - s.createdAt.getTime()) / 60000;
      return sum + diff;
    }, 0);

    return {
      avgMinutes: Math.round(totalMinutes / sessions.length),
      sampleSize: sessions.length,
    };
  }
}
