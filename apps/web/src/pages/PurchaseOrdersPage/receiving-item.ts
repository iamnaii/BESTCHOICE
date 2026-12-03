import { shotAnglePhotos } from '@/constants/photo-angles';
import type { ReceivingUnitForm } from './types';
import { isAccessoryUnit, rejectReasonText } from './receiving-flow.util';

const checklistPayload = (i: ReceivingUnitForm) =>
  i.checklist.map(({ item, category, passed, note }) => ({
    item,
    category,
    passed,
    ...(note ? { note } : {}),
  }));

/**
 * One unit → GoodsReceivingItemDto / DirectReceiveItemDto (ตรวจรับเป็นตาราง — เจ้าของ 3/12):
 * - ไม่มีช่องประกันร้าน (มือสองระบบใส่ประกันเอง) · รูปแนบทีหลังที่ รอถ่ายรูป
 * - ไม่ผ่าน: เหตุ = ชื่อข้อที่ไม่ผ่าน + รายละเอียด · มือถือ/แท็บเล็ตส่งเช็กลิสต์ (ข้อที่เลือก = ไม่ผ่าน) ไปด้วย
 * - ผ่าน: 3 ราคา (เงินสด · ผ่อน BESTCHOICE · ผ่อน GFIN — GFIN ว่าง = ระบบเติมจากราคากลาง)
 */
export function buildReceivingItemData(i: ReceivingUnitForm) {
  const isUsed = i.category === 'PHONE_USED';
  const passed = i.status === 'PASS';
  const rejected = i.status === 'REJECT';
  return {
    deviceOrigin: i.deviceOrigin || null,
    imeiSerial: i.imeiSerial || undefined,
    serialNumber: i.serialNumber || undefined,
    status: i.status,
    rejectReason: rejected ? rejectReasonText(i) || undefined : undefined,
    defectReason: rejected ? i.defectReason || undefined : undefined,
    photos: i.photos.length ? i.photos : undefined,
    ...(isUsed && passed
      ? {
          anglePhotos: shotAnglePhotos(i.anglePhotos),
          batteryHealth: i.batteryHealth ? Number(i.batteryHealth) : undefined,
          warrantyExpired: i.warrantyExpired === true,
          warrantyExpireDate:
            i.warrantyExpired === false && i.warrantyExpireDate ? i.warrantyExpireDate : undefined,
          hasBox: i.hasBox,
          checklistResults: checklistPayload(i),
        }
      : {}),
    ...(rejected && !isAccessoryUnit(i) ? { checklistResults: checklistPayload(i) } : {}),
    ...(passed && i.sellingPrice ? { sellingPrice: Number(i.sellingPrice) } : {}),
    ...(passed && i.installmentPrice ? { installmentPrice: Number(i.installmentPrice) } : {}),
    ...(passed && !isAccessoryUnit(i) && Number(i.financePrice) > 0
      ? { financePrice: Number(i.financePrice) }
      : {}),
  };
}
