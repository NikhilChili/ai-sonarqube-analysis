import { sessionInfo } from '@/server/auth/oauth';
import { apiRoute } from '@/server/http/route';

/** Who is signed in, and whether / how sign-in is configured. */
export const GET = apiRoute({ public: true }, sessionInfo);
