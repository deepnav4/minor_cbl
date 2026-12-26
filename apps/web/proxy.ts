import { withAuth } from "next-auth/middleware";

/** Every page needs sign-in except /login. The api answers 401 by itself (pages/api/[...path].ts). */
export default withAuth({ pages: { signIn: "/login" } });

export const config = {
  matcher: ["/((?!api/|_next/|login$|favicon.ico).*)"],
};
