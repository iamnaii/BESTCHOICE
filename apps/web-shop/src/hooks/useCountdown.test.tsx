import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCountdown } from './useCountdown';

describe('useCountdown', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-30T03:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('นับถอยหลังทีละวินาทีจากเวลาจริง ไม่ติดลบ', () => {
    const deadline = Date.now() + 60_000;
    const { result } = renderHook(() => useCountdown(deadline));
    expect(result.current).toBe(60);
    act(() => vi.advanceTimersByTime(18_000));
    expect(result.current).toBe(42);
    act(() => vi.advanceTimersByTime(60_000));
    expect(result.current).toBe(0);
  });

  it('ไม่มี deadline = 0', () => {
    const { result } = renderHook(() => useCountdown(null));
    expect(result.current).toBe(0);
  });
});
