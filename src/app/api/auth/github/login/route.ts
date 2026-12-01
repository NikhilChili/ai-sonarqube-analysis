import { startLogin } from '@/server/auth/oauth';
import { apiRoute } from '@/server/http/route';

/** Starts "Sign in with GitHub" (a full-page navigation; redirects to GitHub). */
export const GET = apiRoute({ public: true }, startLogin);
