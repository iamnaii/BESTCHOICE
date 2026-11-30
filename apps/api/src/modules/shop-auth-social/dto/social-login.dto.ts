import { IsString } from 'class-validator';

export class LineLoginCallbackDto {
  @IsString()
  code!: string; // OAuth code from LINE
}
