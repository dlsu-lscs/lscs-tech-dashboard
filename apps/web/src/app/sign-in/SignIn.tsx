'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { FcGoogle } from 'react-icons/fc';
import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/auth-client';
import { meOptions } from '@/lib/queries';

export function SignIn() {
  const router = useRouter();
  const { isSuccess: isSignedIn } = useQuery(meOptions);
  useEffect(() => {
    if (isSignedIn) router.replace('/');
  }, [isSignedIn, router]);

  const signIn = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.signIn.social({
        provider: 'google',
        callbackURL: '/',
        errorCallbackURL: '/sign-in',
      });
      if (error) throw new Error('Sign-in did not start');
    },
  });
  return (
    <>
      <Button
        variant="outline"
        size="lg"
        className="w-full"
        onClick={() => signIn.mutate()}
        disabled={signIn.isPending}
      >
        <FcGoogle aria-hidden className="size-5" />
        Continue with Google
      </Button>
      {signIn.isError && (
        <p role="alert" className="text-sm text-destructive">
          We couldn’t reach the dashboard. Please try again.
        </p>
      )}
    </>
  );
}
