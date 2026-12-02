import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, it, expect, vi } from 'vitest';
import { UserTable } from '../components/UserTable';

const baseUser = {
  id: 'u1', email: 'a@b.com', name: 'สมชาย', role: 'SALES', branchId: null, isActive: true,
  employeeId: 'EMP-001', nickname: null, phone: null, lineId: null, address: null,
  avatarUrl: null, startDate: null, nationalId: null, birthDate: null, lastLoginAt: null,
  createdAt: '2026-01-01', branch: null,
  employeeProfile: { id: 'p1', position: 'พนักงานขาย', employmentType: 'MONTHLY' as const, resignedDate: null },
};

describe('UserTable HR column', () => {
  it('shows HR position + employee badge', () => {
    render(
      <MemoryRouter>
        <UserTable users={[baseUser]} branches={[]} isLoading={false} isError={false} error={null}
          onRetry={() => {}} onEdit={vi.fn()} onResetPassword={vi.fn()}
          onToggleActive={() => {}} onBulkDeactivate={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.getAllByText('พนักงานขาย').length).toBeGreaterThan(0);
    expect(screen.getAllByText('ทำงาน').length).toBeGreaterThan(0);
  });
});

describe('UserTable — ชื่อ "ชื่อ นามสกุล (ชื่อเล่น)" (2 ธ.ค. 2569)', () => {
  it('ช่องชื่อแสดงชื่อเต็ม + ชื่อเล่น ผ่านตัวจัดรูปกลาง (มี title ชื่อเต็ม)', () => {
    render(
      <MemoryRouter>
        <UserTable users={[{ ...baseUser, name: 'สมชาย ใจดี', nickname: 'ชาย' }]} branches={[]} isLoading={false}
          isError={false} error={null} onRetry={() => {}} onEdit={vi.fn()} onResetPassword={vi.fn()}
          onToggleActive={() => {}} onBulkDeactivate={() => {}} />
      </MemoryRouter>,
    );
    const cells = screen.getAllByTitle('สมชาย ใจดี (ชาย)');
    expect(cells.length).toBeGreaterThan(0);
    expect(cells[0]).toHaveTextContent(/^สมชาย ใจดี \(ชาย\)$/);
  });
});
