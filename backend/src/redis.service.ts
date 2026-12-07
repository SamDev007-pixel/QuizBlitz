import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private client: Redis;

  onModuleInit() {
    this.client = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
      maxRetriesPerRequest: 0,
      showFriendlyErrorStack: true,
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

  async del(...keys: string[]) {
    if (keys.length === 0) return 0;
    return await this.client.del(...keys);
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

  async hdel(key: string, ...fields: string[]) {
    if (fields.length === 0) return 0;
    return await this.client.hdel(key, ...fields);
  }

  async hexists(key: string, field: string): Promise<boolean> {
    return (await this.client.hexists(key, field)) === 1;
  }

  async hincrby(key: string, field: string, increment: number) {
    return await this.client.hincrby(key, field, increment);
  }

  async hlen(key: string) {
    return await this.client.hlen(key);
  }

  async zadd(key: string, score: number, member: string) {
    await this.client.zadd(key, score, member);
  }

  async zrem(key: string, ...members: string[]) {
    if (members.length === 0) return 0;
    return await this.client.zrem(key, ...members);
  }

  async zrevrank(key: string, member: string) {
    return await this.client.zrevrank(key, member);
  }

  async zrevrange(
    key: string,
    start: number,
    stop: number,
    withScores: boolean = false,
  ) {
    if (withScores) {
      return await this.client.zrevrange(key, start, stop, 'WITHSCORES');
    }
    return await this.client.zrevrange(key, start, stop);
  }
}
