import { Logger } from '@nestjs/common';
import type { OwnerSection } from '@installment/shared';

const logger = new Logger('OwnerHome');

export async function readSection<T>(
  name: string,
  read: () => Promise<T>,
): Promise<OwnerSection<T>> {
  try {
    return { status: 'ready', data: await read() };
  } catch (error) {
    logger.warn(
      `อ่านข้อมูล ${name} ไม่สำเร็จ (${error instanceof Error ? error.name : 'unknown'})`,
    );
    return { status: 'unavailable' };
  }
}
