import { chatLogoOf, chatSourceChannel, type ProspectSource } from '@installment/shared';

/**
 * ที่มาของลูกค้า — นิยามที่เดียว ใช้ทั้งคอลัมน์ "ที่มา" ของหน้า "ลูกค้า" และแถวของตาราง
 * "อัตราผ่านแต่ละช่วง" (CRM ก้อน 1B-2) ⇒ ลูกค้าคนเดียวกันอยู่แถวเดียวกันทั้งสองที่
 *
 * @param newestChannel ช่องทางของห้องแชทที่คุยล่าสุด (ไม่ถูกลบ · `lastMessageAt desc, id asc`)
 */
export function deriveSource(
  acquisitionSource: string | null,
  newestChannel: string | null,
  referredById: string | null,
): ProspectSource {
  if (acquisitionSource?.startsWith('AI_CHAT')) return 'BOT';
  const chatChannel = chatSourceChannel(acquisitionSource);
  if (chatChannel) return chatLogoOf(chatChannel);
  if (newestChannel) return chatLogoOf(newestChannel);
  if (referredById) return 'REFERRAL';
  return 'WALK_IN';
}
