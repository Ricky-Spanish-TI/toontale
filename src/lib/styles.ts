import type { AspectId, StyleId } from "@/lib/types";

export const STYLES: { id: StyleId; label: string; hint: string }[] = [
  { id: "storybook", label: "Storybook", hint: "Painted and gentle" },
  { id: "comic", label: "Comic", hint: "Bold ink lines" },
  { id: "clay", label: "Clay", hint: "Like clay models" },
];

export const ASPECTS: { id: AspectId; label: string; hint: string }[] = [
  { id: "9:16", label: "Phone", hint: "Tall, good for WhatsApp" },
  { id: "16:9", label: "Wide", hint: "Like a TV" },
];

export const STYLE_LOOK: Record<StyleId, string> = {
  storybook:
    "Flat 2D children's storybook cartoon, soft painted colours, thick black outlines, simple shapes, not a photograph",
  comic:
    "Flat 2D comic-book cartoon, thick ink outlines, flat bright colours, not a photograph, no speech bubbles",
  clay: "Stop-motion clay cartoon, handmade clay characters, soft studio light, not a photograph",
};

export function styleLabel(style: StyleId) {
  return STYLES.find((item) => item.id === style)?.label ?? "Storybook";
}
