import {
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  type RawBodyRequest,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Public } from '../auth/public.decorator.js';
import { RazorpayService } from './razorpay.service.js';

@Controller({ path: 'webhooks/razorpay', version: '1' })
export class RazorpayWebhookController {
  constructor(private readonly razorpayService: RazorpayService) {}

  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post()
  @HttpCode(HttpStatus.OK)
  async receiveWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-razorpay-signature') signature?: string,
    @Headers('x-razorpay-event-id') eventId?: string,
  ) {
    return this.razorpayService.handleWebhook(req.rawBody, signature, eventId);
  }
}
