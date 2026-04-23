import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private client: Redis;

  onModuleInit() {
    this.client = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
      maxRetriesPerRequest: 0,
      showFriendlyErrorStack: true
    });
    
    this.client.on('error', (err) => {
      if (err.message.includes('ECONNREFUSED')) {
        // Silently log or ignore since we know Redis is optional/unavailable
      } else {
        console.error('Redis error:', err);
      }
    });
  }

  onModuleDestroy() {
    this.client.disconnect();
  }

  getRedisClient() {
    return this.client;
  }

  async set(key: string, value: string, ttl?: number) {
    if (ttl) {
      await this.client.set(key, value, 'EX', ttl);
    } else {
      await this.client.set(key, value);
    }
  }

  async get(key: string) {
    return await this.client.get(key);
  }

  async del(key: string) {
    await this.client.del(key);
  }

  async hset(key: string, field: string, value: string) {
    await this.client.hset(key, field, value);
  }

  async hget(key: string, field: string) {
    return await this.client.hget(key, field);
  }

  async hgetall(key: string) {
    return await this.client.hgetall(key);
  }

  async zadd(key: string, score: number, member: string) {
    await this.client.zadd(key, score, member);
  }

  async zrevrange(key: string, start: number, stop: number, withScores: boolean = false) {
    if (withScores) {
      return await this.client.zrevrange(key, start, stop, 'WITHSCORES');
    }
    return await this.client.zrevrange(key, start, stop);
  }
}
