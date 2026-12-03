"use client";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { SiGithub, SiGoogle } from "react-icons/si";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { signIn } from "@/lib/draft-sign-in";
import { useTranslations } from "next-intl";
import { useState } from "react";

export default function SignForm({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"div">) {
  const t = useTranslations();
  const [signingProvider, setSigningProvider] = useState<string | null>(null);

  return (
    <div className={cn("flex flex-col gap-6", className)} {...props}>
      <Card>
        <CardHeader className="text-center">
          <CardTitle className="text-xl">
            {t("sign_modal.sign_in_title")}
          </CardTitle>
          <CardDescription>
            {t("sign_modal.sign_in_description")}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-6">
            <div className="flex flex-col gap-4">
              <Button
                  variant="outline"
                  className="w-full"
                  disabled={Boolean(signingProvider)}
                  onClick={() => {
                    if (signingProvider) return;
                    setSigningProvider("google");
                    void signIn("google").finally(() => setSigningProvider(null));
                  }}
                >
                  <SiGoogle className="w-4 h-4" />
                  {signingProvider === "google"
                    ? t("sign_modal.signing_in")
                    : t("sign_modal.google_sign_in")}
              </Button>
              {process.env.NEXT_PUBLIC_AUTH_GITHUB_ENABLED === "true" && (
                <Button
                  variant="outline"
                  className="w-full"
                  disabled={Boolean(signingProvider)}
                  onClick={() => {
                    if (signingProvider) return;
                    setSigningProvider("github");
                    void signIn("github").finally(() => setSigningProvider(null));
                  }}
                >
                  <SiGithub className="w-4 h-4" />
                  {signingProvider === "github"
                    ? t("sign_modal.signing_in")
                    : t("sign_modal.github_sign_in")}
                </Button>
              )}
            </div>

            {false && (
              <>
                <div className="relative text-center text-sm after:absolute after:inset-0 after:top-1/2 after:z-0 after:flex after:items-center after:border-t after:border-border">
                  <span className="relative z-10 bg-background px-2 text-muted-foreground">
                    Or continue with
                  </span>
                </div>
                <div className="grid gap-6">
                  <div className="grid gap-2">
                    <Label htmlFor="email">Email</Label>
                    <Input
                      id="email"
                      type="email"
                      placeholder="m@example.com"
                      required
                    />
                  </div>
                  <div className="grid gap-2">
                    <div className="flex items-center">
                      <Label htmlFor="password">Password</Label>
                      <a
                        href="#"
                        className="ml-auto text-sm underline-offset-4 hover:underline"
                      >
                        <span>Forgot your password?</span>
                      </a>
                    </div>
                    <Input id="password" type="password" required />
                  </div>
                  <Button type="submit" className="w-full">
                    <span>Login</span>
                  </Button>
                </div>
                <div className="text-center text-sm">
                  Don&apos;t have an account?{" "}
                  <a href="#" className="underline underline-offset-4">
                    <span>Sign up</span>
                  </a>
                </div>
              </>
            )}
          </div>
        </CardContent>
      </Card>
      <div className="text-balance text-center text-xs text-muted-foreground [&_a]:underline [&_a]:underline-offset-4 [&_a]:hover:text-primary  ">
        By clicking continue, you agree to our{" "}
        <a href="/terms-of-service" target="_blank">
          <span>Terms of Service</span>
        </a>{" "}
        and{" "}
        <a href="/privacy-policy" target="_blank">
          <span>Privacy Policy</span>
        </a>
        .
      </div>
    </div>
  );
}
