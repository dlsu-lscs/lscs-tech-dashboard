import type { Metadata } from 'next';
import Image from 'next/image';
import { SignIn } from './SignIn';

/** A transparent pixel. */
const NOTHING = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

export const metadata: Metadata = { title: 'Sign in · LSCS Tech Dashboard' };

/** Laid out like LSCS OMS's sign-in page, with the same picture. */
export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return (
    <div className="flex min-h-dvh">
      {/*
        Phones don't show the picture, so they get an empty one instead of downloading it.
        People who have asked their device for less motion get a still picture.
      */}
      <picture className="relative hidden w-1/2 lg:block">
        <source srcSet={NOTHING} media="(max-width: 1023.98px)" />
        <source srcSet="/sign-in-still.jpg" media="(prefers-reduced-motion: reduce)" />
        <Image src="/sign-in.gif" alt="" fill unoptimized className="object-cover" />
      </picture>
      <main className="flex w-full items-center justify-center p-8 lg:w-1/2">
        <div className="grid w-full max-w-sm gap-6">
          <div className="grid justify-items-center gap-2 text-center">
            <Image src="/lscs-logo.png" unoptimized alt="" width={56} height={56} priority />
            <h1 className="text-2xl font-bold">Welcome back</h1>
            <p className="text-muted-foreground">
              Sign in to the LSCS Tech Dashboard with your DLSU account.
            </p>
          </div>
          {error && (
            <p role="alert" className="text-sm font-medium text-destructive">
              We couldn’t sign you in. Use your DLSU account, and ask your head to check that you’re
              on the LSCS member list.
            </p>
          )}
          <SignIn />
        </div>
      </main>
    </div>
  );
}
