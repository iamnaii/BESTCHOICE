import {
  IsString,
  IsIn,
  IsOptional,
  IsEnum,
  IsArray,
  IsDateString,
  IsUUID,
  IsInt,
  IsNotEmpty,
  IsBoolean,
  Min,
  Max,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { TodoStatus, TodoPriority } from '@prisma/client';

export class TodoScopeDto {
  @IsOptional() @Transform(({ value }) => typeof value === 'string' ? value.toUpperCase() : value)
  @IsIn(['SHOP', 'FINANCE']) company?: 'SHOP' | 'FINANCE';
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) expectedRevision?: number;
}
export class TodosQueryDto extends TodoScopeDto {
  @IsOptional()
  @IsString()
  @IsIn(['all', 'today', 'upcoming', 'priority', 'completed', 'cancelled'])
  view?: 'all' | 'today' | 'upcoming' | 'priority' | 'completed' | 'cancelled';

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsEnum(TodoStatus)
  status?: TodoStatus;

  @IsOptional()
  @IsEnum(TodoPriority)
  priority?: TodoPriority;

  @IsOptional()
  @IsString()
  assigneeId?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  branchId?: string;

  /** นัดของห้องแชท — กรองเฉพาะนัดของห้องนี้ */
  @IsOptional()
  @IsUUID()
  roomId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number = 50;
}

export class ChecklistItemDto {
  @IsString()
  id!: string;

  @IsString()
  text!: string;

  @IsOptional()
  @IsBoolean()
  done?: boolean;
}

export class AttachmentDto {
  @IsString()
  url!: string;

  @IsOptional()
  @IsString()
  key?: string;

  @IsString()
  name!: string;

  @IsInt()
  @Min(0)
  size!: number;

  @IsString()
  mimeType!: string;

  @IsOptional()
  @IsDateString()
  uploadedAt?: string;
}

export class CreateTodoDto {
  @IsOptional() @IsUUID() clientRequestId?: string;
  @IsString({ message: 'กรุณาระบุชื่องาน' })
  @MaxLength(255)
  title!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsEnum(TodoStatus, { message: 'สถานะไม่ถูกต้อง' })
  status?: TodoStatus;

  @IsOptional()
  @IsEnum(TodoPriority, { message: 'ระดับความสำคัญไม่ถูกต้อง' })
  priority?: TodoPriority;

  @IsOptional()
  @IsDateString({}, { message: 'รูปแบบวันที่ครบกำหนดไม่ถูกต้อง' })
  dueDate?: string;

  @IsOptional()
  @IsUUID(undefined, { message: 'รหัสผู้รับมอบหมายไม่ถูกต้อง' })
  assigneeId?: string;

  @IsOptional()
  @IsUUID()
  branchId?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  /** ผูกนัดกับห้องแชท (แผงขวา) */
  @IsOptional()
  @IsUUID()
  roomId?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ChecklistItemDto)
  checklist?: ChecklistItemDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AttachmentDto)
  attachments?: AttachmentDto[];
}

export class CreateTodoCommentDto {
  @IsString()
  @IsNotEmpty({ message: 'กรุณาระบุข้อความ' })
  content!: string;
}

export class UpdateTodoDto {
  @IsOptional() @IsInt() @Min(0) expectedRevision?: number;
  @IsOptional()
  @IsString()
  @MaxLength(255)
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsEnum(TodoStatus)
  status?: TodoStatus;

  @IsOptional()
  @IsEnum(TodoPriority)
  priority?: TodoPriority;

  @IsOptional()
  @IsDateString()
  dueDate?: string | null;

  @IsOptional()
  @IsUUID()
  assigneeId?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  /** ผูกนัดกับห้องแชท (แผงขวา) */
  @IsOptional()
  @IsUUID()
  roomId?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ChecklistItemDto)
  checklist?: ChecklistItemDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AttachmentDto)
  attachments?: AttachmentDto[];
}
