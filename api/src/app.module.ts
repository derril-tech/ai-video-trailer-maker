import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule } from '@nestjs/throttler';
import { TerminusModule } from '@nestjs/terminus';
import { ScheduleModule } from '@nestjs/schedule';
import { EventEmitterModule } from '@nestjs/event-emitter';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { Logger } from './common/logger/logger.service';
import { DatabaseConfig } from './config/database.config';
import { RedisConfig } from './config/redis.config';
import { NatsConfig } from './config/nats.config';

// Feature modules
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { OrganizationsModule } from './modules/organizations/organizations.module';
import { WorkspacesModule } from './modules/workspaces/workspaces.module';
import { AssetsModule } from './modules/assets/assets.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { TimelinesModule } from './modules/timelines/timelines.module';
import { RendersModule } from './modules/renders/renders.module';
import { ExportsModule } from './modules/exports/exports.module';

@Module({
    imports: [
        // Configuration
        ConfigModule.forRoot({
            isGlobal: true,
            envFilePath: ['.env.local', '.env'],
        }),

        // Database
        TypeOrmModule.forRootAsync({
            useClass: DatabaseConfig,
        }),

        // Redis
        RedisConfig,

        // NATS
        NatsConfig,

        // Rate limiting
        ThrottlerModule.forRoot([
            {
                ttl: 60000,
                limit: 100,
            },
        ]),

        // Health checks
        TerminusModule,

        // Scheduling
        ScheduleModule.forRoot(),

        // Event emitter
        EventEmitterModule.forRoot(),

        // Feature modules
        AuthModule,
        UsersModule,
        OrganizationsModule,
        WorkspacesModule,
        AssetsModule,
        ProjectsModule,
        TimelinesModule,
        RendersModule,
        ExportsModule,
    ],
    controllers: [AppController],
    providers: [AppService, Logger],
})
export class AppModule { }
