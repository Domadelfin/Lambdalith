import { Injectable } from '@nestjs/common';
import type { Event } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface CreateEventInput {
  title: string;
  startsAt: Date;
}

@Injectable()
export class EventsService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(): Promise<Event[]> {
    return this.prisma.event.findMany({ orderBy: { startsAt: 'asc' } });
  }

  create(input: CreateEventInput): Promise<Event> {
    return this.prisma.event.create({ data: input });
  }
}
