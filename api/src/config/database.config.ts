import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModuleOptions, TypeOrmOptionsFactory } from '@nestjs/typeorm';

@Injectable()
export class DatabaseConfig implements TypeOrmOptionsFactory {
    constructor(private configService: ConfigService) { }

    createTypeOrmOptions(): TypeOrmModuleOptions {
        return {
            type: 'postgres',
            url: this.configService.get<string>('DATABASE_URL'),
            entities: [__dirname + '/../**/*.entity{.ts,.js}'],
            migrations: [__dirname + '/../migrations/*{.ts,.js}'],
            synchronize: this.configService.get<boolean>('NODE_ENV') === 'development',
            logging: this.configService.get<boolean>('NODE_ENV') === 'development',
            ssl: this.configService.get<boolean>('NODE_ENV') === 'production' ? { rejectUnauthorized: false } : false,
            extra: {
                max: this.configService.get<number>('DATABASE_POOL_SIZE', 10),
                connectionTimeoutMillis: this.configService.get<number>('DATABASE_POOL_TIMEOUT', 30000),
            },
        };
    }
}
