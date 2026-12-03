import NextAuth from "next-auth";
import { buildAuthOptions } from "./config";

export const { handlers, signIn, signOut, auth } = NextAuth(() =>
  buildAuthOptions()
);
