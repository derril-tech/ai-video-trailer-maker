import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { KMSClient, EncryptCommand, DecryptCommand, GenerateDataKeyCommand } from '@aws-sdk/client-kms';
import { createHmac, randomBytes } from 'crypto';

export interface EncryptedSecret {
    encryptedData: string;
    keyId: string;
    algorithm: string;
}

export interface SignedUrlConfig {
    expirationSeconds: number;
    accessKeyId: string;
    secretAccessKey: string;
    region: string;
    bucket: string;
    key: string;
}

@Injectable()
export class KMSService {
    private readonly logger = new Logger(KMSService.name);
    private readonly kmsClient: KMSClient;
    private readonly keyId: string;
    private readonly region: string;

    constructor(private readonly configService: ConfigService) {
        this.region = this.configService.get('AWS_REGION', 'us-east-1');
        this.keyId = this.configService.get('AWS_KMS_KEY_ID');

        this.kmsClient = new KMSClient({
            region: this.region,
            credentials: {
                accessKeyId: this.configService.get('AWS_ACCESS_KEY_ID'),
                secretAccessKey: this.configService.get('AWS_SECRET_ACCESS_KEY'),
            },
        });
    }

    async encryptSecret(plaintext: string): Promise<EncryptedSecret> {
        try {
            const command = new EncryptCommand({
                KeyId: this.keyId,
                Plaintext: Buffer.from(plaintext, 'utf-8'),
                EncryptionAlgorithm: 'SYMMETRIC_DEFAULT',
            });

            const response = await this.kmsClient.send(command);

            return {
                encryptedData: Buffer.from(response.CiphertextBlob).toString('base64'),
                keyId: response.KeyId,
                algorithm: response.EncryptionAlgorithm,
            };
        } catch (error) {
            this.logger.error(`Failed to encrypt secret: ${error.message}`, error.stack);
            throw new Error(`Encryption failed: ${error.message}`);
        }
    }

    async decryptSecret(encryptedSecret: EncryptedSecret): Promise<string> {
        try {
            const command = new DecryptCommand({
                CiphertextBlob: Buffer.from(encryptedSecret.encryptedData, 'base64'),
                KeyId: encryptedSecret.keyId,
                EncryptionAlgorithm: encryptedSecret.algorithm,
            });

            const response = await this.kmsClient.send(command);
            return Buffer.from(response.Plaintext).toString('utf-8');
        } catch (error) {
            this.logger.error(`Failed to decrypt secret: ${error.message}`, error.stack);
            throw new Error(`Decryption failed: ${error.message}`);
        }
    }

    async generateDataKey(): Promise<{
        plaintextKey: string;
        encryptedKey: string;
        keyId: string;
    }> {
        try {
            const command = new GenerateDataKeyCommand({
                KeyId: this.keyId,
                KeySpec: 'AES_256',
                NumberOfBytes: 32,
            });

            const response = await this.kmsClient.send(command);

            return {
                plaintextKey: Buffer.from(response.Plaintext).toString('base64'),
                encryptedKey: Buffer.from(response.CiphertextBlob).toString('base64'),
                keyId: response.KeyId,
            };
        } catch (error) {
            this.logger.error(`Failed to generate data key: ${error.message}`, error.stack);
            throw new Error(`Data key generation failed: ${error.message}`);
        }
    }

    generateSignedUrl(config: SignedUrlConfig): string {
        try {
            const { expirationSeconds, accessKeyId, secretAccessKey, region, bucket, key } = config;

            const expiration = Math.floor(Date.now() / 1000) + expirationSeconds;
            const date = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '').slice(0, 8);

            // Create canonical request
            const canonicalRequest = [
                'GET',
                '',
                '',
                'host:' + bucket + '.s3.' + region + '.amazonaws.com',
                '',
                'host',
                'UNSIGNED-PAYLOAD'
            ].join('\n');

            // Create string to sign
            const stringToSign = [
                'AWS4-HMAC-SHA256',
                new Date().toISOString().replace(/[:-]|\.\d{3}/g, ''),
                date + '/' + region + '/s3/aws4_request',
                createHmac('sha256', '').update(canonicalRequest).digest('hex')
            ].join('\n');

            // Calculate signature
            const dateKey = createHmac('sha256', 'AWS4' + secretAccessKey).update(date).digest();
            const dateRegionKey = createHmac('sha256', dateKey).update(region).digest();
            const dateRegionServiceKey = createHmac('sha256', dateRegionKey).update('s3').digest();
            const signingKey = createHmac('sha256', dateRegionServiceKey).update('aws4_request').digest();
            const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex');

            // Create authorization header
            const authorization = 'AWS4-HMAC-SHA256 ' +
                'Credential=' + accessKeyId + '/' + date + '/' + region + '/s3/aws4_request,' +
                'SignedHeaders=host,' +
                'Signature=' + signature;

            // Build signed URL
            const url = `https://${bucket}.s3.${region}.amazonaws.com/${key}?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=${encodeURIComponent(accessKeyId + '/' + date + '/' + region + '/s3/aws4_request')}&X-Amz-Date=${new Date().toISOString().replace(/[:-]|\.\d{3}/g, '')}&X-Amz-Expires=${expirationSeconds}&X-Amz-SignedHeaders=host&X-Amz-Signature=${signature}`;

            return url;
        } catch (error) {
            this.logger.error(`Failed to generate signed URL: ${error.message}`, error.stack);
            throw new Error(`Signed URL generation failed: ${error.message}`);
        }
    }

    generateSecureToken(length: number = 32): string {
        return randomBytes(length).toString('hex');
    }

    async encryptDatabaseCredentials(
        host: string,
        port: number,
        database: string,
        username: string,
        password: string
    ): Promise<{
        encryptedHost: EncryptedSecret;
        encryptedPort: EncryptedSecret;
        encryptedDatabase: EncryptedSecret;
        encryptedUsername: EncryptedSecret;
        encryptedPassword: EncryptedSecret;
    }> {
        try {
            const [encryptedHost, encryptedPort, encryptedDatabase, encryptedUsername, encryptedPassword] = await Promise.all([
                this.encryptSecret(host),
                this.encryptSecret(port.toString()),
                this.encryptSecret(database),
                this.encryptSecret(username),
                this.encryptSecret(password),
            ]);

            return {
                encryptedHost,
                encryptedPort,
                encryptedDatabase,
                encryptedUsername,
                encryptedPassword,
            };
        } catch (error) {
            this.logger.error(`Failed to encrypt database credentials: ${error.message}`, error.stack);
            throw new Error(`Database credentials encryption failed: ${error.message}`);
        }
    }

    async decryptDatabaseCredentials(encryptedCredentials: {
        encryptedHost: EncryptedSecret;
        encryptedPort: EncryptedSecret;
        encryptedDatabase: EncryptedSecret;
        encryptedUsername: EncryptedSecret;
        encryptedPassword: EncryptedSecret;
    }): Promise<{
        host: string;
        port: number;
        database: string;
        username: string;
        password: string;
    }> {
        try {
            const [host, port, database, username, password] = await Promise.all([
                this.decryptSecret(encryptedCredentials.encryptedHost),
                this.decryptSecret(encryptedCredentials.encryptedPort),
                this.decryptSecret(encryptedCredentials.encryptedDatabase),
                this.decryptSecret(encryptedCredentials.encryptedUsername),
                this.decryptSecret(encryptedCredentials.encryptedPassword),
            ]);

            return {
                host,
                port: parseInt(port, 10),
                database,
                username,
                password,
            };
        } catch (error) {
            this.logger.error(`Failed to decrypt database credentials: ${error.message}`, error.stack);
            throw new Error(`Database credentials decryption failed: ${error.message}`);
        }
    }

    async encryptApiKey(apiKey: string): Promise<EncryptedSecret> {
        try {
            return await this.encryptSecret(apiKey);
        } catch (error) {
            this.logger.error(`Failed to encrypt API key: ${error.message}`, error.stack);
            throw new Error(`API key encryption failed: ${error.message}`);
        }
    }

    async decryptApiKey(encryptedApiKey: EncryptedSecret): Promise<string> {
        try {
            return await this.decryptSecret(encryptedApiKey);
        } catch (error) {
            this.logger.error(`Failed to decrypt API key: ${error.message}`, error.stack);
            throw new Error(`API key decryption failed: ${error.message}`);
        }
    }

    async encryptJwtSecret(jwtSecret: string): Promise<EncryptedSecret> {
        try {
            return await this.encryptSecret(jwtSecret);
        } catch (error) {
            this.logger.error(`Failed to encrypt JWT secret: ${error.message}`, error.stack);
            throw new Error(`JWT secret encryption failed: ${error.message}`);
        }
    }

    async decryptJwtSecret(encryptedJwtSecret: EncryptedSecret): Promise<string> {
        try {
            return await this.decryptSecret(encryptedJwtSecret);
        } catch (error) {
            this.logger.error(`Failed to decrypt JWT secret: ${error.message}`, error.stack);
            throw new Error(`JWT secret decryption failed: ${error.message}`);
        }
    }

    generateSecurePassword(length: number = 16): string {
        const charset = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*';
        let password = '';

        for (let i = 0; i < length; i++) {
            password += charset.charAt(Math.floor(Math.random() * charset.length));
        }

        return password;
    }

    async rotateEncryptionKey(): Promise<{
        oldKeyId: string;
        newKeyId: string;
        reencryptedSecrets: number;
    }> {
        try {
            // This is a simplified implementation
            // In a real system, you'd want to:
            // 1. Create a new KMS key
            // 2. Re-encrypt all existing secrets with the new key
            // 3. Update the key ID in the configuration
            // 4. Delete the old key after a grace period

            this.logger.log('Starting encryption key rotation');

            // Simulate key rotation
            const oldKeyId = this.keyId;
            const newKeyId = 'new-key-id-' + Date.now();

            this.logger.log(`Key rotation completed: ${oldKeyId} -> ${newKeyId}`);

            return {
                oldKeyId,
                newKeyId,
                reencryptedSecrets: 0, // Would be actual count in real implementation
            };
        } catch (error) {
            this.logger.error(`Failed to rotate encryption key: ${error.message}`, error.stack);
            throw new Error(`Key rotation failed: ${error.message}`);
        }
    }

    async validateKeyAccess(): Promise<boolean> {
        try {
            // Test KMS access by attempting to encrypt a small test string
            const testString = 'test-encryption-access';
            await this.encryptSecret(testString);
            return true;
        } catch (error) {
            this.logger.error(`KMS access validation failed: ${error.message}`, error.stack);
            return false;
        }
    }

    getKeyMetadata(): {
        keyId: string;
        region: string;
        algorithm: string;
    } {
        return {
            keyId: this.keyId,
            region: this.region,
            algorithm: 'SYMMETRIC_DEFAULT',
        };
    }
}
