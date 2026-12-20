import { SetMetadata } from '@nestjs/common';

export const USER_SCOPE_ONLY_KEY = 'userScopeOnly';
export const UserScopeOnly = () => SetMetadata(USER_SCOPE_ONLY_KEY, true);
