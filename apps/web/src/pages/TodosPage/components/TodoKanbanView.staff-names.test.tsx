import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Todo } from '../types';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u-me', name: 'ผู้ใช้ ทดสอบ', displayName: 'ผู้ใช้ ทดสอบ', role: 'SALES' } }),
}));

import { TodoKanbanView } from './TodoKanbanView';

const todo: Todo = {
  id: 't1',
  title: 'โทรหาลูกค้า',
  status: 'TODO',
  priority: 'MEDIUM',
  assigneeId: 'u1',
  assignee: { id: 'u1', name: 'สมชาย ใจดี', nickname: 'ชาย' },
  createdById: 'u2',
  createdBy: { id: 'u2', name: 'สมหญิง รักงาน', nickname: 'หญิง' },
  tags: [],
  createdAt: '2026-11-01T00:00:00.000Z',
};

const renderBoard = (todos: Todo[]) =>
  render(
    <TodoKanbanView
      todos={todos}
      isLoading={false}
      isError={false}
      error={null}
      onRefetch={vi.fn()}
      onCardClick={vi.fn()}
      onCardMove={vi.fn()}
      onToggle={vi.fn()}
      onDeleteRequest={vi.fn()}
    />,
  );

describe('TodoKanbanView — ชื่อพนักงาน "ชื่อ นามสกุล (ชื่อเล่น)" (2 ธ.ค. 2569)', () => {
  it('การ์ดแสดงผู้สร้างเป็นชื่อเต็ม + ชื่อเล่น และผู้รับงานอยู่ใน title ของวงกลม', () => {
    renderBoard([todo]);
    expect(screen.getByText(/โดย สมหญิง รักงาน \(หญิง\)/)).toBeInTheDocument();
    expect(screen.getByTitle('สร้างโดย สมหญิง รักงาน (หญิง)')).toBeInTheDocument();
    expect(screen.getByTitle('สมชาย ใจดี (ชาย)')).toBeInTheDocument();
  });

  it('ไม่มีชื่อเล่น → ชื่ออย่างเดียว ไม่มีวงเล็บว่าง', () => {
    renderBoard([{ ...todo, createdBy: { id: 'u2', name: 'สมหญิง รักงาน', nickname: null } }]);
    expect(screen.getByTitle('สร้างโดย สมหญิง รักงาน')).toBeInTheDocument();
  });
});
