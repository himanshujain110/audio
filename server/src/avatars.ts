/**
 * Emoji a user can pick as their profile picture. The server accepts only
 * these (so a profile picture is never arbitrary text), and the client
 * builds its picker from GET /api/profile/avatars, so this is the one list.
 */
export interface AvatarGroup {
  id: string;
  label: string;
  emojis: string[];
}

export const AVATAR_GROUPS: AvatarGroup[] = [
  {
    id: "smileys",
    label: "Smileys",
    emojis: [
      "😀", "😄", "😁", "😊", "😇", "🙂", "😉", "😍",
      "🥰", "😘", "😎", "🤓", "🥳", "🤩", "😜", "🤪",
      "🤗", "🤠", "😴", "🤔", "🙃", "😌", "🥸", "😺",
    ],
  },
  {
    id: "people",
    label: "People",
    emojis: [
      "👩", "👨", "🧑", "👧", "👦", "👶", "👵", "👴",
      "🧔", "👱", "👩‍💻", "👨‍💻", "👩‍🎤", "👨‍🎤", "👩‍🚀", "👨‍🚀",
      "👩‍🍳", "👨‍🍳", "👩‍🎨", "🦸", "🦹", "🧙", "🧚", "🥷",
    ],
  },
  {
    id: "animals",
    label: "Animals",
    emojis: [
      "🐶", "🐱", "🦊", "🐼", "🐨", "🐯", "🦁", "🐻",
      "🐸", "🐵", "🐧", "🦄", "🐙", "🦋", "🐢", "🐬",
      "🦉", "🐝", "🐰", "🐹", "🦒", "🐘", "🦜", "🐳",
    ],
  },
  {
    id: "food",
    label: "Food",
    emojis: [
      "🍕", "🍔", "🍟", "🌮", "🍣", "🍜", "🍩", "🍪",
      "🧁", "🍦", "🍫", "🍉", "🍓", "🍒", "🥑", "🥭",
      "☕", "🧋", "🍿", "🥐",
    ],
  },
  {
    id: "nature",
    label: "Nature",
    emojis: [
      "🌸", "🌻", "🌹", "🌵", "🍀", "🌴", "🍁", "🌈",
      "⭐", "🌙", "☀️", "🔥", "⚡", "❄️", "🌊", "🌍",
    ],
  },
  {
    id: "activities",
    label: "Activities",
    emojis: [
      "⚽", "🏀", "🏏", "🎾", "🎮", "🎸", "🎧", "🎤",
      "🎨", "📚", "🚀", "✈️", "🏆", "🎯", "🎲", "🧩",
    ],
  },
  {
    id: "symbols",
    label: "Symbols",
    emojis: [
      "❤️", "🧡", "💛", "💚", "💙", "💜", "🖤", "💎",
      "👑", "🎉", "✨", "💡", "🎵", "🌟", "🍭", "🪐",
    ],
  },
];

const ALLOWED = new Set(AVATAR_GROUPS.flatMap((group) => group.emojis));

/**
 * The avatar to store: an allowed emoji, or null to go back to initials.
 * Returns undefined when the value is not acceptable.
 */
export function parseAvatar(value: unknown): string | null | undefined {
  if (value === null || value === "") return null;
  if (typeof value === "string" && ALLOWED.has(value)) return value;
  return undefined;
}
