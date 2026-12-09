import { BadRequestException, Body, Controller, Get, Post } from '@nestjs/common';
import { EventsService, type CreateEventInput } from './events.service.js';

/** Sample resource that shows the Nest → Prisma → Postgres path end to end. */
@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  findAll() {
    return this.events.findAll();
  }

  @Post()
  create(@Body() body: unknown) {
    return this.events.create(parseCreateEvent(body));
  }
}

// Minimal hand-rolled validation so the sample has no extra dependencies.
// For real endpoints, use Nest's validation pipes with Zod or class-validator:
// https://docs.nestjs.com/application/validation.md
export function parseCreateEvent(body: unknown): CreateEventInput {
  const { title, startsAt } = (body ?? {}) as Record<string, unknown>;
  if (typeof title !== 'string' || title.trim() === '') {
    throw new BadRequestException('title must be a non-empty string');
  }
  const date = typeof startsAt === 'string' ? new Date(startsAt) : undefined;
  if (!date || Number.isNaN(date.getTime())) {
    throw new BadRequestException('startsAt must be an ISO-8601 date string');
  }
  return { title: title.trim(), startsAt: date };
}
