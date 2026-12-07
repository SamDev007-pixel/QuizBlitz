import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { Request } from 'express';

export interface JwtUserPayload {
  sub: string;
  email: string;
  username: string;
}

export interface AuthenticatedRequest extends Request {
  user: JwtUserPayload;
}

export function getJwtSecret(): string {
  return process.env.JWT_SECRET || 'quizblitz-dev-secret';
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException(
        'Missing or invalid Authorization header',
      );
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new UnauthorizedException('Missing access token');
    }

    try {
      const decoded = jwt.verify(token, getJwtSecret()) as JwtUserPayload;
      (req as AuthenticatedRequest).user = decoded;
      return true;
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }
}
