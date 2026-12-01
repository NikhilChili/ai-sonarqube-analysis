import { finishLogin } from '@/server/auth/oauth';
import { apiRoute } from '@/server/http/route';

/** GitHub OAuth callback: verifies `state`, signs in and sets the session cookie. */
export const GET = apiRoute({ public: true }, ({ request }) => finishLogin(request));
