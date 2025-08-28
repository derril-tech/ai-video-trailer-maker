import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { HealthCheck, HealthCheckService, TypeOrmHealthIndicator } from '@nestjs/terminus';

import { AppService } from './app.service';

@ApiTags('health')
@Controller()
export class AppController {
    constructor(
        private readonly appService: AppService,
        private health: HealthCheckService,
        private db: TypeOrmHealthIndicator,
    ) { }

    @Get()
    @ApiOperation({ summary: 'Get application info' })
    @ApiResponse({ status: 200, description: 'Application information' })
    getHello(): string {
        return this.appService.getHello();
    }

    @Get('health')
    @HealthCheck()
    @ApiOperation({ summary: 'Health check endpoint' })
    @ApiResponse({ status: 200, description: 'Health check passed' })
    @ApiResponse({ status: 503, description: 'Health check failed' })
    check() {
        return this.health.check([
            () => this.db.pingCheck('database'),
        ]);
    }
}
