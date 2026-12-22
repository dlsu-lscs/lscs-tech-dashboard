import { ApiError } from '../../lib/api';

export interface Line {
  name: string;
  email: string;
  githubLogin: string;
}

/** One person per line: name, email, and an optional GitHub username, separated by commas. */
export function parseMembers(text: string): Line[] {
  const lines = text.split('\n').map((line, i) => ({ line: line.trim(), number: i + 1 }));
  return lines
    .filter(({ line }) => line)
    .map(({ line, number }) => {
      const [name = '', email = '', githubLogin = '', ...extra] = line
        .split(',')
        .map((part) => part.trim());
      if (!name || !email.includes('@') || extra.length > 0) {
        throw new ApiError({
          title: `Line ${number} should be a name and an email, then a GitHub username if they have one.`,
          status: 400,
          requestId: '',
        });
      }
      return { name, email, githubLogin: githubLogin.replace(/^@/, '') };
    });
}
