import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@duang-ai/ui/components/avatar";
import type { CSSProperties } from "react";

const SIZES = { sm: "sm", md: "default", lg: "lg" } as const;

/**
 * The hues a mark may take. None is the hue of a tone (green, amber, red) or of the brand, so a
 * mark is never read as a status or as what is selected.
 */
const HUES = [195, 225, 290, 315, 340] as const;

/** The same name always has the same hue. */
function hueOf(name: string): number {
  let hash = 0;
  for (const char of name)
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return HUES[hash % HUES.length] ?? HUES[0];
}

/**
 * The mark of a provider, a person or anything else that has a name: its logo when it has one,
 * and otherwise, or when the logo cannot be loaded, its first letter on a pale ground that is the
 * same every time. It is an Avatar, given a square shape and a ground of the name's hue. A logo
 * fills the whole mark, with no margin of its own: a logo is an app icon that has its own margin,
 * and one on a solid ground would otherwise show as a square inside a frame.
 */
export function EntityMark({
  name,
  image,
  size = "md",
}: {
  name: string;
  /** The address of its logo, when it has one. */
  image?: string | undefined;
  size?: keyof typeof SIZES;
}) {
  const initial = [...name.trim()][0]?.toUpperCase() ?? "?";
  return (
    <Avatar
      // The name is written beside it, so it adds nothing for a screen reader to say: without
      // this the letter is read as part of the name of the button it is in.
      aria-hidden
      data-mark=""
      size={SIZES[size]}
      style={{ "--mark-hue": hueOf(name) } as CSSProperties}
      className="rounded-lg after:rounded-lg"
    >
      {image !== undefined && (
        <AvatarImage
          src={image}
          alt=""
          referrerPolicy="no-referrer"
          className="rounded-lg object-cover"
        />
      )}
      <AvatarFallback className="rounded-lg font-semibold">
        {initial}
      </AvatarFallback>
    </Avatar>
  );
}
