import { Body, Controller, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SignedAaFetchResponse } from '@autopayradar/adapters';
import { IngestionService } from './ingestion.service';

@ApiTags('M4 Data Ingestion & Webhooks')
@Controller('v1/webhooks')
export class IngestionController {
  constructor(private readonly ingestionService: IngestionService) {}

  @Post('aa')
  handleAaWebhook(@Body() body: SignedAaFetchResponse & { accountId: string }) {
    return this.ingestionService.processAaWebhook(body);
  }
}
