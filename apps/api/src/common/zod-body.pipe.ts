import { BadRequestException, Injectable, type PipeTransform } from '@nestjs/common';
import type { ZodType } from 'zod';

@Injectable()
export class ZodBodyPipe<T> implements PipeTransform {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    const parsed = this.schema.safeParse(value);
    if (!parsed.success) {
      const issue = parsed.error.issues[0]?.message;
      throw new BadRequestException({
        code: issue === 'INVITATION_EMAIL_LOCKED' ? issue : 'VALIDATION',
        message: issue === 'INVITATION_EMAIL_LOCKED'
          ? 'L’adresse e-mail est liée à l’invitation. Pour la changer, il faut renouveler l’invitation.'
          : issue ?? 'Invalid request',
      });
    }
    return parsed.data;
  }
}
