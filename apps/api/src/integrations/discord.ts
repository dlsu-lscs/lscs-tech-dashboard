import { z } from 'zod';
import type { Config } from '../config.ts';
import { withTimeout, type Fetch } from './http.ts';

const API = 'https://discord.com/api/v10';
const channel = z.object({ id: z.string() });

export interface Discord {
  /** `mention` is the only account that can be pinged, whatever the text contains. */
  toChannel(channelId: string, text: string, mention?: string): Promise<void>;
  toPerson(discordUserId: string, text: string): Promise<void>;
}

export function createDiscord(config: Config, fetchFn: Fetch = fetch): Discord {
  const call = async (path: string, body: unknown) => {
    const response = await withTimeout(fetchFn)(`${API}${path}`, {
      method: 'POST',
      headers: {
        authorization: `Bot ${config.DISCORD_BOT_TOKEN}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`Discord answered ${response.status}`);
    return response.json();
  };
  const toChannel: Discord['toChannel'] = async (channelId, text, mention) => {
    await call(`/channels/${encodeURIComponent(channelId)}/messages`, {
      content: text,
      allowed_mentions: { parse: [], users: mention ? [mention] : [] },
    });
  };
  return {
    toChannel,
    async toPerson(discordUserId, text) {
      const dm = channel.parse(await call('/users/@me/channels', { recipient_id: discordUserId }));
      await toChannel(dm.id, text);
    },
  };
}
