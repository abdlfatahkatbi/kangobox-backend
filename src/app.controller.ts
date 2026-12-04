import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppService } from './app.service';

@ApiTags('Health')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  @ApiOperation({
    summary: 'Check API health',
    description: 'Returns a short message to confirm that the API server is responding.',
  })
  getHello(): string {
    return this.appService.getHello();
  }
}
