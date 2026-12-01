import { logout } from '@/server/auth/oauth';
import { apiRoute } from '@/server/http/route';

export const POST = apiRoute({ public: true }, logout);
