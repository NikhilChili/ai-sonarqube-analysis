import { apiRoute } from '@/server/http/route';
import { services } from '@/server/services';

/** Liveness and which integrations are configured (never their values). */
export const GET = apiRoute({ public: true }, () => services().health.check());
