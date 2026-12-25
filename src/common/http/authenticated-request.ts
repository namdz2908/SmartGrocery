import type { Request } from 'express';
import type { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface';

export type AuthenticatedRequest = Request & { user: AuthenticatedUser };
